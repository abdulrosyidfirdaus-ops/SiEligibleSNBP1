import assert from 'node:assert/strict';
import test from 'node:test';
import type { CohortResponse } from '../types/snbp';
import { buildRankingPdfDoc, filterReportStudents } from './pdfReport';

const sampleCohort: CohortResponse = {
  settings: {
    id: 1,
    schoolName: 'SMA Negeri 1 Cililin',
    npsn: '20206214',
    academicYear: '2025/2026',
    principalName: 'Dr. Contoh Kepala, M.Pd.',
    principalNip: '19700101 199501 1 001',
    accreditation: 'A',
    manualMode: 'PERCENT',
    manualPercentage: 40,
    manualCount: 10,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  subjects: [],
  summary: {
    totalStudents: 3,
    quotaPercentage: 40,
    quotaCount: 2,
    activeEligibleCount: 2,
    promotedCount: 1,
    withdrawnCount: 1,
    reserveCount: 0,
    highestAverage: 92,
    lowestAverage: 85,
    cohortAverage: 88.5,
    semesterTrend: [],
    gradeDistribution: [],
    statusBreakdown: [],
  },
  rankedStudents: [
    {
      id: 1,
      nisn: '0091111111',
      nis: '1001',
      name: 'Siswa Pertama',
      className: 'XII-1',
      withdrawn: false,
      withdrawnAt: null,
      semesterAverages: { 1: 90, 2: 91, 3: 92, 4: 93, 5: 94 },
      semesterCounts: { 1: 10, 2: 10, 3: 10, 4: 10, 5: 10 },
      totalScore: 4600,
      finalAverage: 92,
      subjectCount: 10,
      academicRank: 1,
      activeRank: 1,
      status: 'ELIGIBLE',
      tieBreaker: { hasTie: false, resolvedBy: null, summary: '', tiedWithNames: [] },
      grades: [],
    },
    {
      id: 2,
      nisn: '0092222222',
      nis: '1002',
      name: 'Siswa Mundur',
      className: 'XII-2',
      withdrawn: true,
      withdrawnAt: '2026-01-02T00:00:00.000Z',
      semesterAverages: { 1: 89, 2: 89, 3: 89, 4: 89, 5: 89 },
      semesterCounts: { 1: 10, 2: 10, 3: 10, 4: 10, 5: 10 },
      totalScore: 4450,
      finalAverage: 89,
      subjectCount: 10,
      academicRank: 2,
      activeRank: null,
      status: 'MENGUNDURKAN_DIRI',
      tieBreaker: { hasTie: false, resolvedBy: null, summary: '', tiedWithNames: [] },
      grades: [],
    },
    {
      id: 3,
      nisn: '0093333333',
      nis: '1003',
      name: 'Siswa Pengganti',
      className: 'XII-3',
      withdrawn: false,
      withdrawnAt: null,
      semesterAverages: { 1: 85, 2: 85, 3: 85, 4: 85, 5: 85 },
      semesterCounts: { 1: 10, 2: 10, 3: 10, 4: 10, 5: 10 },
      totalScore: 4250,
      finalAverage: 85,
      subjectCount: 10,
      academicRank: 3,
      activeRank: 2,
      status: 'ELIGIBLE_PENGGANTI',
      tieBreaker: { hasTie: false, resolvedBy: null, summary: '', tiedWithNames: [] },
      grades: [],
    },
  ],
};

test('filterReportStudents separates ALL and ELIGIBLE_ONLY accurately', () => {
  assert.equal(filterReportStudents(sampleCohort.rankedStudents, 'ALL').length, 3);
  const eligible = filterReportStudents(sampleCohort.rankedStudents, 'ELIGIBLE_ONLY');
  assert.equal(eligible.length, 2);
  assert.deepEqual(
    eligible.map((s) => s.id),
    [1, 3],
  );
});

test('buildRankingPdfDoc produces a valid non-empty PDF document', () => {
  const doc = buildRankingPdfDoc(sampleCohort, 'ALL');
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const header = new TextDecoder().decode(bytes.slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(bytes.length > 1500);
});
