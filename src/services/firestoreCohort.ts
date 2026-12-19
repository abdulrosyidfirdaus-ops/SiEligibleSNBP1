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
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { firebaseAuth, firestoreDb } from '../firebase';
import type {
  Accreditation,
  CohortResponse,
  GradeRecord,
  ManualQuotaMode,
  SchoolSettings,
  Semester,
  StudentRecord,
  Subject,
} from '../types/snbp';
import { rankCohort, roundTo } from '../utils/ranking';
import { findMatchingSubject, generateSubjectCode } from '../utils/subjects';
import { handleFirestoreError, OperationType } from './firestoreError';

const DEFAULT_SUBJECTS: Array<{ code: string; name: string; sortOrder: number }> = [
  { code: 'PABP', name: 'Pendidikan Agama & Budi Pekerti', sortOrder: 1 },
  { code: 'PP', name: 'Pendidikan Pancasila', sortOrder: 2 },
  { code: 'BIN', name: 'Bahasa Indonesia', sortOrder: 3 },
  { code: 'MTK', name: 'Matematika', sortOrder: 4 },
  { code: 'BIG', name: 'Bahasa Inggris', sortOrder: 5 },
  { code: 'SEJ', name: 'Sejarah', sortOrder: 6 },
  { code: 'FIS', name: 'Fisika', sortOrder: 7 },
  { code: 'KIM', name: 'Kimia', sortOrder: 8 },
  { code: 'BIO', name: 'Biologi', sortOrder: 9 },
  { code: 'EKO', name: 'Ekonomi', sortOrder: 10 },
];

const BATCH_LIMIT = 400;

interface CachedWorkspace {
  uid: string;
  settings: SchoolSettings;
  subjects: Subject[];
  students: StudentRecord[];
}

let workspaceCache: CachedWorkspace | null = null;

export function resetWorkspaceCache(): void {
  workspaceCache = null;
}

function requireUid(): string {
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new Error('Anda harus masuk dengan akun Google terlebih dahulu.');
  }
  return user.uid;
}

function clampStr(raw: unknown, maxLen: number, fallback = ''): string {
  const s = String(raw ?? fallback).trim();
  return s.slice(0, maxLen);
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

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function buildPayload(cache: CachedWorkspace): CohortResponse {
  const activeSubjects = cache.subjects
    .filter((s) => s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const { rankedStudents, summary } = rankCohort(cache.students, cache.settings);
  return {
    settings: cache.settings,
    subjects: activeSubjects,
    rankedStudents,
    summary,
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

export async function fetchCohortFromFirestore(): Promise<CohortResponse> {
  const uid = requireUid();
  const settingsPath = `users/${uid}/config/settings`;
  const subjectsPath = `users/${uid}/subjects`;
  const studentsPath = `users/${uid}/students`;

  let settingsSnap;
  try {
    settingsSnap = await getDoc(doc(firestoreDb, 'users', uid, 'config', 'settings'));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }

  let settings: SchoolSettings;
  let initializedDefaults = false;

  if (!settingsSnap.exists()) {
    const defaultSettingsPayload = {
      ownerId: uid,
      schoolName: 'SMA Negeri 1 Nusantara',
      npsn: '20104512',
      academicYear: '2025/2026',
      principalName: 'Dr. Hendra Wijaya, M.Pd.',
      principalNip: '19720415 199802 1 002',
      accreditation: 'A' as Accreditation,
      manualMode: 'PERCENT' as ManualQuotaMode,
      manualPercentage: 40,
      manualCount: 10,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(firestoreDb);
    batch.set(
      doc(firestoreDb, 'users', uid, 'config', 'settings'),
      defaultSettingsPayload,
    );
    for (let i = 0; i < DEFAULT_SUBJECTS.length; i++) {
      const subjId = i + 1;
      const item = DEFAULT_SUBJECTS[i];
      batch.set(doc(firestoreDb, 'users', uid, 'subjects', String(subjId)), {
        id: subjId,
        ownerId: uid,
        code: item.code,
        name: item.name,
        sortOrder: item.sortOrder,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      initializedDefaults = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, settingsPath);
    }

    settings = {
      id: 1,
      schoolName: defaultSettingsPayload.schoolName,
      npsn: defaultSettingsPayload.npsn,
      academicYear: defaultSettingsPayload.academicYear,
      principalName: defaultSettingsPayload.principalName,
      principalNip: defaultSettingsPayload.principalNip,
      accreditation: defaultSettingsPayload.accreditation,
      manualMode: defaultSettingsPayload.manualMode,
      manualPercentage: defaultSettingsPayload.manualPercentage,
      manualCount: defaultSettingsPayload.manualCount,
      updatedAt: new Date().toISOString(),
    };
  } else {
    const d = settingsSnap.data();
    settings = {
      id: 1,
      schoolName: String(d.schoolName ?? 'SMA Negeri 1 Nusantara'),
      npsn: String(d.npsn ?? ''),
      academicYear: String(d.academicYear ?? '2025/2026'),
      principalName: String(d.principalName ?? ''),
      principalNip: String(d.principalNip ?? ''),
      accreditation: (d.accreditation ?? 'A') as Accreditation,
      manualMode: (d.manualMode ?? 'PERCENT') as ManualQuotaMode,
      manualPercentage: Number(d.manualPercentage ?? 40),
      manualCount: Number(d.manualCount ?? 10),
      updatedAt: tsToIso(d.updatedAt),
    };
  }

  let subjects: Subject[];
  if (initializedDefaults) {
    subjects = DEFAULT_SUBJECTS.map((s, idx) => ({
      id: idx + 1,
      code: s.code,
      name: s.name,
      sortOrder: s.sortOrder,
      isActive: true,
    }));
  } else {
    let subjSnap;
    try {
      subjSnap = await getDocs(
        query(
          collection(firestoreDb, 'users', uid, 'subjects'),
          where('ownerId', '==', uid),
          limit(200),
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, subjectsPath);
    }
    subjects = subjSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: Number(d.id),
        code: String(d.code),
        name: String(d.name),
        sortOrder: Number(d.sortOrder ?? 0),
        isActive: Boolean(d.isActive),
      };
    });
  }

  let students: StudentRecord[] = [];
  if (!initializedDefaults) {
    let studSnap;
    try {
      studSnap = await getDocs(
        query(
          collection(firestoreDb, 'users', uid, 'students'),
          where('ownerId', '==', uid),
          limit(2000),
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, studentsPath);
    }
    students = studSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      const rawGrades = Array.isArray(d.grades) ? d.grades : [];
      return {
        id: Number(d.id),
        nisn: String(d.nisn),
        nis: d.nis ? String(d.nis) : '',
        name: String(d.name),
        className: String(d.className),
        withdrawn: Boolean(d.withdrawn),
        withdrawnAt: d.withdrawnAt ? String(d.withdrawnAt) : null,
        grades: rawGrades.map((g: Record<string, unknown>) => ({
          subjectId: Number(g.subjectId),
          semester: Number(g.semester) as Semester,
          score: Number(g.score),
        })),
      };
    });
  }

  workspaceCache = { uid, settings, subjects, students };
  return buildPayload(workspaceCache);
}

async function ensureCache(uid: string): Promise<CachedWorkspace> {
  if (!workspaceCache || workspaceCache.uid !== uid) {
    await fetchCohortFromFirestore();
  }
  return workspaceCache!;
}

export async function createStudentInFirestore(payload: {
  nisn: string;
  nis?: string;
  name: string;
  className: string;
  grades: GradeRecord[];
}): Promise<{ id: number; cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const nisn = clampStr(payload.nisn, 32);
  const nis = clampStr(payload.nis ?? '', 32);
  const name = clampStr(payload.name, 160);
  const className = clampStr(payload.className, 48);

  if (!nisn || !name || !className) {
    throw new Error('NISN, Nama Siswa, dan Kelas wajib diisi.');
  }
  if (cache.students.some((s) => s.nisn === nisn)) {
    throw new Error(`NISN ${nisn} sudah terdaftar di database.`);
  }

  const nextId =
    cache.students.reduce((max, s) => Math.max(max, s.id), 0) + 1;
  const grades = sanitizeGrades(payload.grades);
  const docPath = `users/${uid}/students/${nextId}`;

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'students', String(nextId)), {
      id: nextId,
      ownerId: uid,
      nisn,
      nis,
      name,
      className,
      withdrawn: false,
      withdrawnAt: '',
      grades,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  cache.students = [
    ...cache.students,
    {
      id: nextId,
      nisn,
      nis,
      name,
      className,
      withdrawn: false,
      withdrawnAt: null,
      grades,
    },
  ];

  return { id: nextId, cohort: buildPayload(cache) };
}

export async function updateStudentInFirestore(
  id: number,
  payload: {
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: GradeRecord[];
  },
): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const existing = cache.students.find((s) => s.id === id);
  if (!existing) {
    throw new Error('Data siswa tidak ditemukan.');
  }

  const nisn = clampStr(payload.nisn, 32);
  const nis = clampStr(payload.nis ?? '', 32);
  const name = clampStr(payload.name, 160);
  const className = clampStr(payload.className, 48);

  if (!nisn || !name || !className) {
    throw new Error('NISN, Nama Siswa, dan Kelas wajib diisi.');
  }
  if (cache.students.some((s) => s.nisn === nisn && s.id !== id)) {
    throw new Error(`NISN ${nisn} sudah digunakan oleh siswa lain.`);
  }

  const grades = sanitizeGrades(payload.grades);
  const docPath = `users/${uid}/students/${id}`;

  try {
    await updateDoc(doc(firestoreDb, 'users', uid, 'students', String(id)), {
      nisn,
      nis,
      name,
      className,
      grades,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }

  cache.students = cache.students.map((s) =>
    s.id === id ? { ...s, nisn, nis, name, className, grades } : s,
  );

  return { cohort: buildPayload(cache) };
}

export async function toggleStudentWithdrawInFirestore(
  id: number,
  withdrawn: boolean,
): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const existing = cache.students.find((s) => s.id === id);
  if (!existing) {
    throw new Error('Data siswa tidak ditemukan.');
  }

  const withdrawnAt = withdrawn ? new Date().toISOString().slice(0, 64) : '';
  const docPath = `users/${uid}/students/${id}`;

  try {
    await updateDoc(doc(firestoreDb, 'users', uid, 'students', String(id)), {
      withdrawn,
      withdrawnAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }

  cache.students = cache.students.map((s) =>
    s.id === id
      ? { ...s, withdrawn, withdrawnAt: withdrawn ? withdrawnAt : null }
      : s,
  );

  return { cohort: buildPayload(cache) };
}

export async function deleteStudentInFirestore(
  id: number,
): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);
  const docPath = `users/${uid}/students/${id}`;

  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'students', String(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }

  cache.students = cache.students.filter((s) => s.id !== id);
  return { cohort: buildPayload(cache) };
}

export async function clearAllStudentsInFirestore(): Promise<{
  cohort: CohortResponse;
}> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const ops = cache.students.map(
    (s) => (batch: ReturnType<typeof writeBatch>) => {
      batch.delete(doc(firestoreDb, 'users', uid, 'students', String(s.id)));
    },
  );
  await commitBatchedWrites(ops, `users/${uid}/students`);

  cache.students = [];
  return { cohort: buildPayload(cache) };
}

export async function bulkImportStudentsInFirestore(payload: {
  replaceAll: boolean;
  rows: Array<{
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: Array<{ subjectName: string; semester: number; score: number }>;
  }>;
}): Promise<{ inserted: number; updated: number; cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  if (!Array.isArray(payload.rows) || payload.rows.length === 0) {
    throw new Error('Tidak ada baris data valid untuk diimpor.');
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  if (payload.replaceAll) {
    for (const st of cache.students) {
      ops.push((batch) => {
        batch.delete(doc(firestoreDb, 'users', uid, 'students', String(st.id)));
      });
    }
    cache.students = [];
  }

  const subjByName = new Map<string, Subject>();
  const usedCodes = new Set<string>();
  let maxSubjId = 0;
  let maxSortOrder = 0;

  for (const s of cache.subjects) {
    subjByName.set(s.name.trim().toLowerCase(), s);
    usedCodes.add(s.code.trim().toUpperCase());
    if (s.id > maxSubjId) maxSubjId = s.id;
    if (s.sortOrder > maxSortOrder) maxSortOrder = s.sortOrder;
  }

  const ensureSubject = (rawName: string): Subject => {
    const cleanName = clampStr(rawName, 120);
    const key = cleanName.toLowerCase();
    const existing =
      subjByName.get(key) ?? findMatchingSubject(cleanName, cache.subjects);
    if (existing) {
      subjByName.set(key, existing);
      if (!existing.isActive) {
        existing.isActive = true;
        ops.push((batch) => {
          batch.update(
            doc(firestoreDb, 'users', uid, 'subjects', String(existing.id)),
            {
              isActive: true,
              updatedAt: serverTimestamp(),
            },
          );
        });
      }
      return existing;
    }

    maxSubjId += 1;
    maxSortOrder += 1;
    const codeCandidate = clampStr(
      generateSubjectCode(cleanName, usedCodes, maxSortOrder),
      24,
      `MP${maxSortOrder}`,
    );
    usedCodes.add(codeCandidate);

    const newSubj: Subject = {
      id: maxSubjId,
      code: codeCandidate,
      name: cleanName,
      sortOrder: maxSortOrder,
      isActive: true,
    };
    subjByName.set(key, newSubj);
    cache.subjects = [...cache.subjects, newSubj];

    ops.push((batch) => {
      batch.set(doc(firestoreDb, 'users', uid, 'subjects', String(newSubj.id)), {
        id: newSubj.id,
        ownerId: uid,
        code: newSubj.code,
        name: newSubj.name,
        sortOrder: newSubj.sortOrder,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return newSubj;
  };

  const studentByNisn = new Map<string, StudentRecord>();
  let maxStudId = 0;
  for (const st of cache.students) {
    studentByNisn.set(st.nisn, st);
    if (st.id > maxStudId) maxStudId = st.id;
  }

  let inserted = 0;
  let updated = 0;

  for (const row of payload.rows) {
    const nisn = clampStr(row.nisn, 32);
    const nis = clampStr(row.nis ?? '', 32);
    const name = clampStr(row.name, 160);
    const className = clampStr(row.className, 48);
    if (!nisn || !name || !className) continue;

    const existing = studentByNisn.get(nisn);
    const incomingGrades: GradeRecord[] = [];
    for (const g of row.grades) {
      const subj = ensureSubject(g.subjectName);
      incomingGrades.push({
        subjectId: subj.id,
        semester: Number(g.semester) as Semester,
        score: roundTo(Number(g.score), 2),
      });
    }

    if (existing) {
      const mergedMap = new Map<string, GradeRecord>();
      for (const oldG of existing.grades) {
        mergedMap.set(`${oldG.subjectId}_${oldG.semester}`, oldG);
      }
      for (const newG of incomingGrades) {
        mergedMap.set(`${newG.subjectId}_${newG.semester}`, newG);
      }
      const mergedGrades = sanitizeGrades(Array.from(mergedMap.values()));
      const finalNis = nis || existing.nis;

      existing.nis = finalNis;
      existing.name = name;
      existing.className = className;
      existing.grades = mergedGrades;

      updated += 1;
      ops.push((batch) => {
        batch.update(
          doc(firestoreDb, 'users', uid, 'students', String(existing.id)),
          {
            nisn,
            nis: finalNis,
            name,
            className,
            grades: mergedGrades,
            updatedAt: serverTimestamp(),
          },
        );
      });
    } else {
      maxStudId += 1;
      const cleanGrades = sanitizeGrades(incomingGrades);
      const newStudent: StudentRecord = {
        id: maxStudId,
        nisn,
        nis,
        name,
        className,
        withdrawn: false,
        withdrawnAt: null,
        grades: cleanGrades,
      };
      studentByNisn.set(nisn, newStudent);
      cache.students = [...cache.students, newStudent];
      inserted += 1;

      ops.push((batch) => {
        batch.set(
          doc(firestoreDb, 'users', uid, 'students', String(newStudent.id)),
          {
            id: newStudent.id,
            ownerId: uid,
            nisn,
            nis,
            name,
            className,
            withdrawn: false,
            withdrawnAt: '',
            grades: cleanGrades,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        );
      });
    }
  }

  await commitBatchedWrites(ops, `users/${uid}/students`);

  return { inserted, updated, cohort: buildPayload(cache) };
}

export async function createSubjectInFirestore(payload: {
  code: string;
  name: string;
}): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const code = clampStr(payload.code.toUpperCase(), 24);
  const name = clampStr(payload.name, 120);
  if (!code || !name) {
    throw new Error('Kode dan nama mata pelajaran wajib diisi.');
  }

  const dup = cache.subjects.find(
    (s) =>
      s.code.toLowerCase() === code.toLowerCase() ||
      s.name.toLowerCase() === name.toLowerCase(),
  );
  if (dup) {
    throw new Error('Kode atau nama mata pelajaran sudah ada.');
  }

  const nextId =
    cache.subjects.reduce((max, s) => Math.max(max, s.id), 0) + 1;
  const nextOrder =
    cache.subjects.reduce((max, s) => Math.max(max, s.sortOrder), 0) + 1;

  try {
    await setDoc(doc(firestoreDb, 'users', uid, 'subjects', String(nextId)), {
      id: nextId,
      ownerId: uid,
      code,
      name,
      sortOrder: nextOrder,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/subjects/${nextId}`);
  }

  cache.subjects = [
    ...cache.subjects,
    { id: nextId, code, name, sortOrder: nextOrder, isActive: true },
  ];

  return { cohort: buildPayload(cache) };
}

export async function updateSubjectInFirestore(
  id: number,
  payload: { code: string; name: string },
): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const existing = cache.subjects.find((s) => s.id === id);
  if (!existing) {
    throw new Error('Mata pelajaran tidak ditemukan.');
  }

  const code = clampStr(payload.code.toUpperCase(), 24);
  const name = clampStr(payload.name, 120);
  if (!code || !name) {
    throw new Error('Kode dan nama mata pelajaran wajib diisi.');
  }

  const dup = cache.subjects.find(
    (s) =>
      s.id !== id &&
      (s.code.toLowerCase() === code.toLowerCase() ||
        s.name.toLowerCase() === name.toLowerCase()),
  );
  if (dup) {
    throw new Error('Kode atau nama mata pelajaran sudah digunakan.');
  }

  try {
    await updateDoc(doc(firestoreDb, 'users', uid, 'subjects', String(id)), {
      code,
      name,
      sortOrder: existing.sortOrder,
      isActive: existing.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/subjects/${id}`);
  }

  cache.subjects = cache.subjects.map((s) =>
    s.id === id ? { ...s, code, name } : s,
  );

  return { cohort: buildPayload(cache) };
}

export async function deleteSubjectInFirestore(
  id: number,
): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const activeCount = cache.subjects.filter((s) => s.isActive).length;
  if (activeCount <= 1) {
    throw new Error('Minimal harus tersisa satu mata pelajaran aktif.');
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
    (batch) => {
      batch.delete(doc(firestoreDb, 'users', uid, 'subjects', String(id)));
    },
  ];

  const updatedStudents: StudentRecord[] = [];
  for (const st of cache.students) {
    if (st.grades.some((g) => g.subjectId === id)) {
      const nextGrades = st.grades.filter((g) => g.subjectId !== id);
      updatedStudents.push({ ...st, grades: nextGrades });
      ops.push((batch) => {
        batch.update(doc(firestoreDb, 'users', uid, 'students', String(st.id)), {
          nisn: st.nisn,
          nis: st.nis,
          name: st.name,
          className: st.className,
          grades: nextGrades,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      updatedStudents.push(st);
    }
  }

  await commitBatchedWrites(ops, `users/${uid}/subjects/${id}`);

  cache.subjects = cache.subjects.filter((s) => s.id !== id);
  cache.students = updatedStudents;

  return { cohort: buildPayload(cache) };
}

export async function mergeSubjectsInFirestore(
  sourceIds: number[],
  targetId: number,
): Promise<{ movedGrades: number; cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const target = cache.subjects.find((s) => s.id === targetId);
  if (!target) {
    throw new Error('Mata pelajaran tujuan tidak ditemukan.');
  }

  const uniqueSources = Array.from(
    new Set(
      sourceIds.filter(
        (id) => id !== targetId && cache.subjects.some((s) => s.id === id),
      ),
    ),
  );
  if (uniqueSources.length === 0) {
    throw new Error('Pilih minimal satu mata pelajaran asal yang berbeda dari tujuan.');
  }

  const sourceIdSet = new Set(uniqueSources);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  let movedGrades = 0;

  const updatedStudents: StudentRecord[] = [];
  for (const st of cache.students) {
    const hasSourceGrade = st.grades.some((g) => sourceIdSet.has(g.subjectId));
    if (!hasSourceGrade) {
      updatedStudents.push(st);
      continue;
    }

    const gradeByKey = new Map<string, GradeRecord>();
    // First keep all non-source grades (including existing target grades so target wins on conflict).
    for (const g of st.grades) {
      if (!sourceIdSet.has(g.subjectId)) {
        gradeByKey.set(`${g.subjectId}_${g.semester}`, g);
      }
    }
    // Then remap source grades to targetId for any semester not already populated on target.
    for (const g of st.grades) {
      if (sourceIdSet.has(g.subjectId)) {
        const targetKey = `${targetId}_${g.semester}`;
        if (!gradeByKey.has(targetKey)) {
          gradeByKey.set(targetKey, {
            subjectId: targetId,
            semester: g.semester,
            score: g.score,
          });
          movedGrades += 1;
        }
      }
    }

    const nextGrades = sanitizeGrades(Array.from(gradeByKey.values()));
    updatedStudents.push({ ...st, grades: nextGrades });
    ops.push((batch) => {
      batch.update(doc(firestoreDb, 'users', uid, 'students', String(st.id)), {
        nisn: st.nisn,
        nis: st.nis,
        name: st.name,
        className: st.className,
        grades: nextGrades,
        updatedAt: serverTimestamp(),
      });
    });
  }

  for (const srcId of uniqueSources) {
    ops.push((batch) => {
      batch.delete(doc(firestoreDb, 'users', uid, 'subjects', String(srcId)));
    });
  }

  await commitBatchedWrites(ops, `users/${uid}/subjects`);

  cache.subjects = cache.subjects.filter((s) => !sourceIdSet.has(s.id));
  cache.students = updatedStudents;

  return { movedGrades, cohort: buildPayload(cache) };
}

export async function updateSettingsInFirestore(payload: {
  schoolName: string;
  npsn: string;
  academicYear: string;
  principalName: string;
  principalNip: string;
  accreditation: Accreditation;
  manualMode: ManualQuotaMode;
  manualPercentage: number;
  manualCount: number;
}): Promise<{ cohort: CohortResponse }> {
  const uid = requireUid();
  const cache = await ensureCache(uid);

  const schoolName = clampStr(payload.schoolName, 160);
  const npsn = clampStr(payload.npsn, 24);
  const academicYear = clampStr(payload.academicYear, 32);
  const principalName = clampStr(payload.principalName, 160);
  const principalNip = clampStr(payload.principalNip, 48);

  if (!schoolName || !academicYear) {
    throw new Error('Nama sekolah dan tahun ajaran wajib diisi.');
  }

  const manualPercentage = Math.max(
    0,
    Math.min(100, Number(payload.manualPercentage) || 0),
  );
  const manualCount = Math.max(
    0,
    Math.min(5000, Math.round(Number(payload.manualCount) || 0)),
  );

  const settingsPath = `users/${uid}/config/settings`;
  try {
    await updateDoc(doc(firestoreDb, 'users', uid, 'config', 'settings'), {
      schoolName,
      npsn,
      academicYear,
      principalName,
      principalNip,
      accreditation: payload.accreditation,
      manualMode: payload.manualMode,
      manualPercentage,
      manualCount,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, settingsPath);
  }

  cache.settings = {
    id: 1,
    schoolName,
    npsn,
    academicYear,
    principalName,
    principalNip,
    accreditation: payload.accreditation,
    manualMode: payload.manualMode,
    manualPercentage,
    manualCount,
    updatedAt: new Date().toISOString(),
  };

  return { cohort: buildPayload(cache) };
}
