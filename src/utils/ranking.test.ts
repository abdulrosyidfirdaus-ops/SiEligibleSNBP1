import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuota, rankCohort } from './ranking';
import { SchoolSettings, Semester, StudentRecord } from '../types/snbp';

function makeSettings(overrides: Partial<SchoolSettings> = {}): SchoolSettings {
  return {
    id: 1,
    schoolName: 'SMA Negeri 1 Nusantara',
    npsn: '20100101',
    academicYear: '2025/2026',
    principalName: 'Dr. Hendra Wijaya, M.Pd.',
    principalNip: '197001011998021001',
    accreditation: 'A',
    manualMode: 'PERCENT',
    manualPercentage: 40,
    manualCount: 10,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeStudent(
  id: number,
  nisn: string,
  name: string,
  semScores: Record<Semester, number[]>,
  withdrawn = false,
): StudentRecord {
  const grades = [];
  for (const sem of [1, 2, 3, 4, 5] as Semester[]) {
    const scores = semScores[sem];
    for (let i = 0; i < scores.length; i += 1) {
      grades.push({ subjectId: i + 1, semester: sem, score: scores[i] });
    }
  }
  return {
    id,
    nisn,
    nis: '',
    name,
    className: 'XII-A',
    withdrawn,
    withdrawnAt: withdrawn ? '2026-01-10T00:00:00Z' : null,
    grades,
  };
}

test('calculateQuota rounds up fractional percentages for Accreditation A/B/C and Manual', () => {
  assert.deepEqual(
    calculateQuota(10, makeSettings({ accreditation: 'A' })),
    { quotaCount: 4, quotaPercentage: 40 },
  );
  // 11 * 40% = 4.4 -> ceil = 5
  assert.deepEqual(
    calculateQuota(11, makeSettings({ accreditation: 'A' })),
    { quotaCount: 5, quotaPercentage: 40 },
  );
  // 11 * 25% = 2.75 -> ceil = 3
  assert.deepEqual(
    calculateQuota(11, makeSettings({ accreditation: 'B' })),
    { quotaCount: 3, quotaPercentage: 25 },
  );
  // 11 * 5% = 0.55 -> ceil = 1
  assert.deepEqual(
    calculateQuota(11, makeSettings({ accreditation: 'C' })),
    { quotaCount: 1, quotaPercentage: 5 },
  );
  // Manual count capped at totalStudents
  assert.deepEqual(
    calculateQuota(5, makeSettings({ accreditation: 'MANUAL', manualMode: 'COUNT', manualCount: 12 })),
    { quotaCount: 5, quotaPercentage: 100 },
  );
});

test('rankCohort ranks primarily by highest totalScore, then finalAverage and Sem 5 down to Sem 1', () => {
  // Citra has highest Total Nilai (12 subjects * 85 = 1020, avg 85.0)
  // Even though Dewi has higher finalAverage (90.0 across 10 subjects = 900 total), Citra ranks #1 by Total Nilai!
  const citra = makeStudent(3, '003', 'Citra', {
    1: [85, 85, 85],
    2: [85, 85],
    3: [85, 85],
    4: [85, 85],
    5: [85, 85, 85],
  });
  const dewi = makeStudent(4, '004', 'Dewi', {
    1: [90, 90],
    2: [90, 90],
    3: [90, 90],
    4: [90, 90],
    5: [90, 90],
  });

  // Andi & Budi both have Total Nilai = 850 (avg 85.0); Sem 5 breaks the tie: Andi 89 > Budi 85
  const andi = makeStudent(1, '001', 'Andi', {
    1: [84, 84],
    2: [84, 84],
    3: [84, 84],
    4: [84, 84],
    5: [89, 89],
  });
  const budi = makeStudent(2, '002', 'Budi', {
    1: [85, 85],
    2: [85, 85],
    3: [85, 85],
    4: [85, 85],
    5: [85, 85],
  });

  const { rankedStudents } = rankCohort([budi, andi, dewi, citra], makeSettings({ accreditation: 'A' }));
  assert.equal(rankedStudents[0].name, 'Citra');
  assert.equal(rankedStudents[1].name, 'Dewi');
  assert.equal(rankedStudents[2].name, 'Andi');
  assert.equal(rankedStudents[2].tieBreaker.hasTie, true);
  assert.equal(rankedStudents[2].tieBreaker.resolvedBy, 'SEM_5');
  assert.equal(rankedStudents[3].name, 'Budi');
});

test('withdrawn eligible student triggers auto-promotion of top reserve student', () => {
  // 5 students, Accreditation A (40%) -> quota = ceil(2) = 2
  const students = [
    makeStudent(1, '001', 'Siswa 1', { 1: [95], 2: [95], 3: [95], 4: [95], 5: [95] }, true), // withdrawn!
    makeStudent(2, '002', 'Siswa 2', { 1: [92], 2: [92], 3: [92], 4: [92], 5: [92] }),
    makeStudent(3, '003', 'Siswa 3', { 1: [88], 2: [88], 3: [88], 4: [88], 5: [88] }),
    makeStudent(4, '004', 'Siswa 4', { 1: [84], 2: [84], 3: [84], 4: [84], 5: [84] }),
    makeStudent(5, '005', 'Siswa 5', { 1: [80], 2: [80], 3: [80], 4: [80], 5: [80] }),
  ];

  const { rankedStudents, summary } = rankCohort(students, makeSettings({ accreditation: 'A' }));
  assert.equal(summary.quotaCount, 2);
  assert.equal(summary.activeEligibleCount, 2);
  assert.equal(summary.withdrawnCount, 1);
  assert.equal(summary.promotedCount, 1);

  assert.equal(rankedStudents[0].status, 'MENGUNDURKAN_DIRI');
  assert.equal(rankedStudents[0].activeRank, null);
  assert.equal(rankedStudents[1].status, 'ELIGIBLE');
  assert.equal(rankedStudents[1].activeRank, 1);
  assert.equal(rankedStudents[2].status, 'ELIGIBLE_PENGGANTI');
  assert.equal(rankedStudents[2].activeRank, 2);
  assert.equal(rankedStudents[3].status, 'CADANGAN');
});
