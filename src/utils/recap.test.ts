import assert from 'node:assert/strict';
import test from 'node:test';
import type { RankedStudent, Semester } from '../types/snbp';
import {
  computeEligiblePerClass,
  findIncompletePriorSemesterStudents,
  formatSemesterList,
} from './recap';

function makeStudent(
  id: number,
  className: string,
  status: RankedStudent['status'],
  presentSemesters: Semester[],
): RankedStudent {
  const semesterCounts: Record<Semester, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const semesterAverages: Record<Semester, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const sem of presentSemesters) {
    semesterCounts[sem] = 10;
    semesterAverages[sem] = 88;
  }
  return {
    id,
    nisn: `009000000${id}`,
    nis: `100${id}`,
    name: `Siswa ${id}`,
    className,
    withdrawn: status === 'MENGUNDURKAN_DIRI',
    withdrawnAt: null,
    semesterAverages,
    semesterCounts,
    totalScore: presentSemesters.length * 880,
    finalAverage: presentSemesters.length > 0 ? 88 : 0,
    subjectCount: presentSemesters.length * 10,
    academicRank: id,
    activeRank: status === 'MENGUNDURKAN_DIRI' ? null : id,
    status,
    tieBreaker: { hasTie: false, resolvedBy: null, summary: '', tiedWithNames: [] },
    grades: [],
  };
}

test('computeEligiblePerClass groups students by class with natural sorting and accurate counts', () => {
  const students = [
    makeStudent(1, 'XII. 10', 'ELIGIBLE', [1, 2, 3, 4, 5]),
    makeStudent(2, 'XII. 2', 'ELIGIBLE', [1, 2, 3, 4, 5]),
    makeStudent(3, 'XII. 2', 'ELIGIBLE_PENGGANTI', [1, 2, 3, 4, 5]),
    makeStudent(4, 'XII. 2', 'MENGUNDURKAN_DIRI', [1, 2, 3, 4, 5]),
    makeStudent(5, 'XII. 10', 'CADANGAN', [1, 2, 3, 4, 5]),
  ];

  const recap = computeEligiblePerClass(students);
  assert.deepEqual(
    recap.map((r) => r.className),
    ['XII. 2', 'XII. 10'],
  );

  const xii2 = recap[0];
  assert.equal(xii2.totalStudents, 3);
  assert.equal(xii2.eligiblePrimaryCount, 1);
  assert.equal(xii2.eligiblePromotedCount, 1);
  assert.equal(xii2.eligibleCount, 2);
  assert.equal(xii2.withdrawnCount, 1);
  assert.equal(xii2.reserveCount, 0);
  assert.equal(xii2.eligiblePercentage, 66.7);

  const xii10 = recap[1];
  assert.equal(xii10.totalStudents, 2);
  assert.equal(xii10.eligibleCount, 1);
  assert.equal(xii10.reserveCount, 1);
  assert.equal(xii10.eligiblePercentage, 50);
});

test('findIncompletePriorSemesterStudents catches only students with Sem 5 present and at least one of Sem 1–4 missing', () => {
  const students = [
    makeStudent(1, 'XII. 1', 'ELIGIBLE', [1, 2, 3, 4, 5]), // complete -> excluded
    makeStudent(2, 'XII. 1', 'CADANGAN', [3, 4, 5]), // missing Sem 1, 2 -> included
    makeStudent(3, 'XII. 2', 'CADANGAN', [5]), // missing Sem 1, 2, 3, 4 -> included
    makeStudent(4, 'XII. 2', 'CADANGAN', [1, 2, 3, 4]), // missing Sem 5 -> excluded
    makeStudent(5, 'XII. 3', 'ELIGIBLE', [1, 2, 4, 5]), // missing Sem 3 -> included
  ];

  const incomplete = findIncompletePriorSemesterStudents(students);
  assert.deepEqual(
    incomplete.map((item) => item.student.id),
    [2, 3, 5],
  );
  assert.deepEqual(incomplete[0].missingSemesters, [1, 2]);
  assert.equal(formatSemesterList(incomplete[0].missingSemesters), 'Sem 1, Sem 2');
  assert.deepEqual(incomplete[1].missingSemesters, [1, 2, 3, 4]);
  assert.deepEqual(incomplete[2].missingSemesters, [3]);
});
