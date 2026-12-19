import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { firebaseAuth, firestoreDb } from '../firebase';
import type { CohortResponse, GradeRecord, Semester } from '../types/snbp';
import {
  compactPortalSubjects,
  computePortalEntryKey,
  generatePortalCode,
  PortalMeta,
  PortalStudentEntry,
  PortalSubjectItem,
} from '../utils/portal';
import { roundTo } from '../utils/ranking';
import { handleFirestoreError, OperationType } from './firestoreError';

const BATCH_LIMIT = 400;

function requireUid(): string {
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new Error('Anda harus masuk dengan akun Google terlebih dahulu.');
  }
  return user.uid;
}

function clampStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function sanitizeGrades(rawGrades: GradeRecord[]): GradeRecord[] {
  const dedup = new Map<string, GradeRecord>();
  for (const g of rawGrades) {
    const subjectId = Math.round(Number(g.subjectId));
    const semester = Math.round(Number(g.semester));
    const score = Number(g.score);
    if (
      !Number.isInteger(subjectId) ||
      subjectId < 1 ||
      subjectId > 100000 ||
      !Number.isInteger(semester) ||
      semester < 1 ||
      semester > 5 ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100
    ) {
      continue;
    }
    dedup.set(`${subjectId}_${semester}`, {
      subjectId,
      semester: semester as Semester,
      score: roundTo(score, 2),
    });
  }
  return Array.from(dedup.values()).slice(0, 200);
}

function mapPortalMeta(data: Record<string, unknown>, fallbackCode: string): PortalMeta {
  const rawSubjects = Array.isArray(data.subjects) ? data.subjects : [];
  const subjects: PortalSubjectItem[] = rawSubjects
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      id: Number(item.id),
      code: String(item.code ?? ''),
      name: String(item.name ?? ''),
    }));

  return {
    ownerId: String(data.ownerId ?? ''),
    portalCode: String(data.portalCode ?? fallbackCode),
    schoolName: String(data.schoolName ?? ''),
    npsn: String(data.npsn ?? ''),
    academicYear: String(data.academicYear ?? ''),
    isOpen: Boolean(data.isOpen),
    note: String(data.note ?? ''),
    subjects,
    publishedCount: Number(data.publishedCount ?? 0),
    updatedAt: tsToIso(data.updatedAt),
  };
}

async function commitBatchedWrites(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  pathForError: string,
): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const slice = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(firestoreDb);
    for (const apply of slice) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathForError);
    }
  }
}

export async function fetchOperatorPortal(): Promise<PortalMeta | null> {
  const uid = requireUid();
  let snap;
  try {
    snap = await getDocs(
      query(
        collection(firestoreDb, 'portals'),
        where('ownerId', '==', uid),
        limit(5),
      ),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'portals');
  }

  if (snap.empty) return null;
  const docSnap = snap.docs[0];
  return mapPortalMeta(docSnap.data(), docSnap.id);
}

export async function publishStudentPortal(
  cohort: CohortResponse,
  options: {
    portalCode?: string;
    isOpen: boolean;
    note: string;
  },
): Promise<{
  portal: PortalMeta;
  publishedCount: number;
  skippedNoNis: number;
}> {
  const uid = requireUid();
  const portalCode = options.portalCode
    ? options.portalCode.trim().toLowerCase()
    : generatePortalCode();
  const portalRef = doc(firestoreDb, 'portals', portalCode);

  let existingPortalSnap;
  try {
    existingPortalSnap = await getDoc(portalRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `portals/${portalCode}`);
  }

  const portalExists = existingPortalSnap.exists();
  const existingEntryIds = new Set<string>();

  if (portalExists) {
    let entriesSnap;
    try {
      entriesSnap = await getDocs(
        query(
          collection(firestoreDb, 'portals', portalCode, 'entries'),
          where('ownerId', '==', uid),
          limit(2000),
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `portals/${portalCode}/entries`);
    }
    for (const d of entriesSnap.docs) {
      existingEntryIds.add(d.id);
    }
  }

  const subjects = compactPortalSubjects(cohort.subjects);
  const schoolName = clampStr(cohort.settings.schoolName || 'Sekolah', 160);
  const npsn = clampStr(cohort.settings.npsn, 24);
  const academicYear = clampStr(cohort.settings.academicYear || '2025/2026', 32);
  const note = clampStr(options.note, 300);

  const desiredEntries = new Map<
    string,
    { nisn: string; nis: string; name: string; className: string; grades: GradeRecord[] }
  >();
  let skippedNoNis = 0;

  for (const st of cohort.rankedStudents) {
    const nisn = clampStr(st.nisn, 32);
    const nis = clampStr(st.nis, 32);
    const name = clampStr(st.name, 160);
    const className = clampStr(st.className, 48);
    if (!nisn || !name || !className) continue;
    if (!nis) {
      skippedNoNis += 1;
      continue;
    }
    const key = await computePortalEntryKey(portalCode, nisn, nis);
    desiredEntries.set(key, {
      nisn,
      nis,
      name,
      className,
      grades: sanitizeGrades(st.grades),
    });
  }

  const publishedCount = desiredEntries.size;
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  // Put PortalMeta write first so getAfter() passes for newly created portal batches.
  if (portalExists) {
    ops.push((batch) => {
      batch.update(portalRef, {
        schoolName,
        npsn,
        academicYear,
        isOpen: options.isOpen,
        note,
        subjects,
        publishedCount,
        updatedAt: serverTimestamp(),
      });
    });
  } else {
    ops.push((batch) => {
      batch.set(portalRef, {
        ownerId: uid,
        portalCode,
        schoolName,
        npsn,
        academicYear,
        isOpen: options.isOpen,
        note,
        subjects,
        publishedCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  // Upsert student portal entries (strictly WITHOUT rank or eligibility status).
  for (const [entryKey, payload] of desiredEntries.entries()) {
    const entryRef = doc(firestoreDb, 'portals', portalCode, 'entries', entryKey);
    if (existingEntryIds.has(entryKey)) {
      ops.push((batch) => {
        batch.update(entryRef, {
          nisn: payload.nisn,
          nis: payload.nis,
          name: payload.name,
          className: payload.className,
          grades: payload.grades,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      ops.push((batch) => {
        batch.set(entryRef, {
          ownerId: uid,
          nisn: payload.nisn,
          nis: payload.nis,
          name: payload.name,
          className: payload.className,
          grades: payload.grades,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  // Clean up stale entries that no longer match current students.
  for (const oldId of existingEntryIds) {
    if (!desiredEntries.has(oldId)) {
      ops.push((batch) => {
        batch.delete(doc(firestoreDb, 'portals', portalCode, 'entries', oldId));
      });
    }
  }

  await commitBatchedWrites(ops, `portals/${portalCode}`);

  return {
    portal: {
      ownerId: uid,
      portalCode,
      schoolName,
      npsn,
      academicYear,
      isOpen: options.isOpen,
      note,
      subjects,
      publishedCount,
      updatedAt: new Date().toISOString(),
    },
    publishedCount,
    skippedNoNis,
  };
}

export async function updatePortalMetaStatus(
  portalCode: string,
  isOpen: boolean,
  note: string,
): Promise<void> {
  requireUid();
  const cleanNote = clampStr(note, 300);
  const path = `portals/${portalCode}`;
  try {
    await updateDoc(doc(firestoreDb, 'portals', portalCode), {
      isOpen,
      note: cleanNote,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudentPortal(portalCode: string): Promise<void> {
  const uid = requireUid();
  let entriesSnap;
  try {
    entriesSnap = await getDocs(
      query(
        collection(firestoreDb, 'portals', portalCode, 'entries'),
        where('ownerId', '==', uid),
        limit(2000),
      ),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `portals/${portalCode}/entries`);
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const d of entriesSnap.docs) {
    ops.push((batch) => {
      batch.delete(doc(firestoreDb, 'portals', portalCode, 'entries', d.id));
    });
  }
  ops.push((batch) => {
    batch.delete(doc(firestoreDb, 'portals', portalCode));
  });

  await commitBatchedWrites(ops, `portals/${portalCode}`);
}

/**
 * Public (unauthenticated) read of school portal header metadata.
 */
export async function fetchPublicPortalMeta(
  portalCode: string,
): Promise<PortalMeta | null> {
  const cleanCode = portalCode.trim();
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(cleanCode)) {
    return null;
  }

  const snap = await getDoc(doc(firestoreDb, 'portals', cleanCode));
  if (!snap.exists()) return null;
  return mapPortalMeta(snap.data(), snap.id);
}

/**
 * Public (unauthenticated) single-student lookup by SHA-256(portalCode::nisn::nis).
 * Throws a friendly Indonesian message if portal was closed by the operator.
 */
export async function lookupStudentPortalEntry(
  portalCode: string,
  nisn: string,
  nis: string,
): Promise<PortalStudentEntry | null> {
  const cleanCode = portalCode.trim();
  const cleanNisn = nisn.trim();
  const cleanNis = nis.trim();
  if (!cleanCode || !cleanNisn || !cleanNis) {
    return null;
  }

  const entryKey = await computePortalEntryKey(cleanCode, cleanNisn, cleanNis);
  try {
    const snap = await getDoc(
      doc(firestoreDb, 'portals', cleanCode, 'entries', entryKey),
    );
    if (!snap.exists()) return null;
    const d = snap.data();
    const rawGrades = Array.isArray(d.grades) ? d.grades : [];
    return {
      ownerId: String(d.ownerId ?? ''),
      nisn: String(d.nisn ?? ''),
      nis: String(d.nis ?? ''),
      name: String(d.name ?? ''),
      className: String(d.className ?? ''),
      grades: rawGrades.map((g: Record<string, unknown>) => ({
        subjectId: Number(g.subjectId),
        semester: Number(g.semester) as Semester,
        score: Number(g.score),
      })),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      throw new Error('Portal cek leger sedang ditutup oleh operator sekolah.');
    }
    throw err;
  }
}
