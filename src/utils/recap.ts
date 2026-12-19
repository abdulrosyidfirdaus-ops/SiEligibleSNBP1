import type { RankedStudent, Semester } from '../types/snbp';
import { roundTo } from './ranking';

export interface ClassEligibilityRecap {
  className: string;
  totalStudents: number;
  eligiblePrimaryCount: number;
  eligiblePromotedCount: number;
  eligibleCount: number;
  reserveCount: number;
  withdrawnCount: number;
  eligiblePercentage: number;
}

export interface IncompletePriorSemesterStudent {
  student: RankedStudent;
  missingSemesters: Semester[];
  presentSemesters: Semester[];
}

const PRIOR_SEMESTERS: Semester[] = [1, 2, 3, 4];

const classCollator = new Intl.Collator('id-ID', {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Computes eligibility counts grouped by class, sorted naturally (e.g. XII. 1, XII. 2, ..., XII. 10).
 */
export function computeEligiblePerClass(
  rankedStudents: RankedStudent[],
): ClassEligibilityRecap[] {
  const map = new Map<string, ClassEligibilityRecap>();

  for (const s of rankedStudents) {
    const key = (s.className || 'Tanpa Kelas').trim();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        className: key,
        totalStudents: 0,
        eligiblePrimaryCount: 0,
        eligiblePromotedCount: 0,
        eligibleCount: 0,
        reserveCount: 0,
        withdrawnCount: 0,
        eligiblePercentage: 0,
      };
      map.set(key, entry);
    }

    entry.totalStudents += 1;
    if (s.status === 'ELIGIBLE') {
      entry.eligiblePrimaryCount += 1;
      entry.eligibleCount += 1;
    } else if (s.status === 'ELIGIBLE_PENGGANTI') {
      entry.eligiblePromotedCount += 1;
      entry.eligibleCount += 1;
    } else if (s.status === 'MENGUNDURKAN_DIRI') {
      entry.withdrawnCount += 1;
    } else {
      entry.reserveCount += 1;
    }
  }

  const rows = Array.from(map.values()).map((row) => ({
    ...row,
    eligiblePercentage:
      row.totalStudents > 0
        ? roundTo((row.eligibleCount / row.totalStudents) * 100, 1)
        : 0,
  }));

  rows.sort((a, b) => classCollator.compare(a.className, b.className));
  return rows;
}

/**
 * Finds students who have a Semester 5 average present (> 0 grades/score)
 * but are missing one or more prior semester averages (Semester 1–4).
 */
export function findIncompletePriorSemesterStudents(
  rankedStudents: RankedStudent[],
): IncompletePriorSemesterStudent[] {
  const result: IncompletePriorSemesterStudent[] = [];

  for (const s of rankedStudents) {
    const hasSem5 = s.semesterCounts[5] > 0 && s.semesterAverages[5] > 0;
    if (!hasSem5) continue;

    const missingSemesters = PRIOR_SEMESTERS.filter(
      (sem) => s.semesterCounts[sem] === 0 || s.semesterAverages[sem] <= 0,
    );
    if (missingSemesters.length === 0) continue;

    const presentSemesters = ([1, 2, 3, 4, 5] as Semester[]).filter(
      (sem) => s.semesterCounts[sem] > 0 && s.semesterAverages[sem] > 0,
    );

    result.push({
      student: s,
      missingSemesters,
      presentSemesters,
    });
  }

  result.sort((a, b) => a.student.academicRank - b.student.academicRank);
  return result;
}

export function formatSemesterList(semesters: Semester[]): string {
  return semesters.map((sem) => `Sem ${sem}`).join(', ');
}
