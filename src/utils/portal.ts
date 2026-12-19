import type { GradeRecord, Semester, Subject } from '../types/snbp';
import { roundTo } from './ranking';

export interface PortalSubjectItem {
  id: number;
  code: string;
  name: string;
}

export interface PortalMeta {
  ownerId: string;
  portalCode: string;
  schoolName: string;
  npsn: string;
  academicYear: string;
  isOpen: boolean;
  note: string;
  subjects: PortalSubjectItem[];
  publishedCount: number;
  updatedAt: string;
}

export interface PortalStudentEntry {
  ownerId: string;
  nisn: string;
  nis: string;
  name: string;
  className: string;
  grades: GradeRecord[];
}

export interface StudentLedgerTableRow {
  subjectId: number;
  code: string;
  name: string;
  scores: Record<Semester, number | null>;
  average: number | null;
}

export interface StudentLedgerSummary {
  rows: StudentLedgerTableRow[];
  semesterAverages: Record<Semester, number | null>;
  semesterCounts: Record<Semester, number>;
  totalScore: number;
  finalAverage: number;
  missingPriorSemesters: Semester[];
}

/**
 * Computes a deterministic SHA-256 hex digest (64 lowercase hex chars)
 * for looking up a single student's portal ledger entry without exposing
 * plaintext NISN/NIS as document IDs or enabling enumeration.
 */
export async function computePortalEntryKey(
  portalCode: string,
  nisn: string,
  nis: string,
): Promise<string> {
  const normalized = `${portalCode.trim().toLowerCase()}::${nisn.trim()}::${nis.trim()}`;
  const data = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a short random URL-safe portal code (12 chars, alphanumeric).
 */
export function generatePortalCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/**
 * Sanitizes subject list stored in PortalMeta (max 60 subjects).
 */
export function compactPortalSubjects(subjects: Subject[]): PortalSubjectItem[] {
  return subjects
    .filter((s) => s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .slice(0, 60)
    .map((s) => ({
      id: Math.round(Number(s.id)),
      code: String(s.code).trim().slice(0, 24),
      name: String(s.name).trim().slice(0, 120),
    }));
}

/**
 * Builds the student's personal Semester 1–5 ledger table strictly WITHOUT
 * any ranking or eligibility status information.
 */
export function buildStudentLedgerSummary(
  grades: GradeRecord[],
  subjects: PortalSubjectItem[],
): StudentLedgerSummary {
  const bySubject = new Map<number, Record<Semester, number | null>>();
  const semesterSums: Record<Semester, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const semesterCounts: Record<Semester, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  let totalScore = 0;
  let totalCount = 0;

  for (const g of grades) {
    if (g.semester < 1 || g.semester > 5 || !Number.isFinite(g.score)) continue;
    const sem = g.semester as Semester;
    let map = bySubject.get(g.subjectId);
    if (!map) {
      map = { 1: null, 2: null, 3: null, 4: null, 5: null };
      bySubject.set(g.subjectId, map);
    }
    map[sem] = roundTo(g.score, 2);
    semesterSums[sem] += g.score;
    semesterCounts[sem] += 1;
    totalScore += g.score;
    totalCount += 1;
  }

  const subjectById = new Map<number, PortalSubjectItem>();
  for (const s of subjects) {
    subjectById.set(s.id, s);
  }

  const rows: StudentLedgerTableRow[] = [];
  for (const subj of subjects) {
    const scores = bySubject.get(subj.id);
    if (!scores) continue;
    const vals = ([1, 2, 3, 4, 5] as Semester[])
      .map((sem) => scores[sem])
      .filter((v): v is number => v !== null);
    const avg = vals.length > 0 ? roundTo(vals.reduce((a, b) => a + b, 0) / vals.length, 2) : null;
    rows.push({
      subjectId: subj.id,
      code: subj.code,
      name: subj.name,
      scores,
      average: avg,
    });
  }

  // Fallback for any grade referencing a subjectId absent from meta.subjects
  for (const [subjId, scores] of bySubject.entries()) {
    if (subjectById.has(subjId)) continue;
    const vals = ([1, 2, 3, 4, 5] as Semester[])
      .map((sem) => scores[sem])
      .filter((v): v is number => v !== null);
    const avg = vals.length > 0 ? roundTo(vals.reduce((a, b) => a + b, 0) / vals.length, 2) : null;
    rows.push({
      subjectId: subjId,
      code: `MP${subjId}`,
      name: `Mata Pelajaran #${subjId}`,
      scores,
      average: avg,
    });
  }

  const semesterAverages: Record<Semester, number | null> = {
    1: semesterCounts[1] > 0 ? roundTo(semesterSums[1] / semesterCounts[1], 2) : null,
    2: semesterCounts[2] > 0 ? roundTo(semesterSums[2] / semesterCounts[2], 2) : null,
    3: semesterCounts[3] > 0 ? roundTo(semesterSums[3] / semesterCounts[3], 2) : null,
    4: semesterCounts[4] > 0 ? roundTo(semesterSums[4] / semesterCounts[4], 2) : null,
    5: semesterCounts[5] > 0 ? roundTo(semesterSums[5] / semesterCounts[5], 2) : null,
  };

  const hasSem5 = semesterCounts[5] > 0;
  const missingPriorSemesters = hasSem5
    ? ([1, 2, 3, 4] as Semester[]).filter((sem) => semesterCounts[sem] === 0)
    : [];

  return {
    rows,
    semesterAverages,
    semesterCounts,
    totalScore: roundTo(totalScore, 2),
    finalAverage: totalCount > 0 ? roundTo(totalScore / totalCount, 3) : 0,
    missingPriorSemesters,
  };
}
