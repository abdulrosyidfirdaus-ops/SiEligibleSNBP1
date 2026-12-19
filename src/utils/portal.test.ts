import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStudentLedgerSummary,
  computePortalEntryKey,
  generatePortalCode,
} from './portal';
import { buildStudentLedgerPdfDoc } from './studentPdf';

test('computePortalEntryKey produces deterministic 64-char SHA-256 hex digest sensitive to portalCode, NISN, and NIS', async () => {
  const k1 = await computePortalEntryKey('sman1cililin', '0095370112', '242510009');
  const k2 = await computePortalEntryKey('SMAN1CILILIN', ' 0095370112 ', ' 242510009 ');
  const kWrongNis = await computePortalEntryKey('sman1cililin', '0095370112', '242510010');
  const kOtherPortal = await computePortalEntryKey('sekolah2', '0095370112', '242510009');

  assert.match(k1, /^[a-f0-9]{64}$/);
  assert.equal(k1, k2);
  assert.notEqual(k1, kWrongNis);
  assert.notEqual(k1, kOtherPortal);
});

test('generatePortalCode creates URL-safe 12-char alphanumeric code', () => {
  const code = generatePortalCode();
  assert.match(code, /^[a-z0-9]{12}$/);
});

test('buildStudentLedgerSummary builds per-subject Sem 1–5 table and flags missing prior semesters', () => {
  const summary = buildStudentLedgerSummary(
    [
      { subjectId: 1, semester: 3, score: 85 },
      { subjectId: 1, semester: 4, score: 87 },
      { subjectId: 1, semester: 5, score: 90 },
      { subjectId: 2, semester: 5, score: 92 },
    ],
    [
      { id: 1, code: 'BIN', name: 'Bahasa Indonesia' },
      { id: 2, code: 'MTK', name: 'Matematika' },
      { id: 3, code: 'FIS', name: 'Fisika' },
    ],
  );

  assert.equal(summary.rows.length, 2);
  assert.equal(summary.rows[0].name, 'Bahasa Indonesia');
  assert.equal(summary.rows[0].scores[1], null);
  assert.equal(summary.rows[0].scores[5], 90);
  assert.equal(summary.semesterAverages[5], 91);
  assert.equal(summary.totalScore, 354);
  assert.equal(summary.finalAverage, 88.5);
  assert.deepEqual(summary.missingPriorSemesters, [1, 2]);
});

test('buildStudentLedgerPdfDoc returns valid PDF bytes for personal verification', () => {
  const doc = buildStudentLedgerPdfDoc(
    {
      ownerId: 'owner-1',
      portalCode: 'sman1cililin',
      schoolName: 'SMAN 1 Cililin',
      npsn: '20206210',
      academicYear: '2025/2026',
      isOpen: true,
      note: '',
      subjects: [
        { id: 1, code: 'BIN', name: 'Bahasa Indonesia' },
        { id: 2, code: 'MTK', name: 'Matematika' },
      ],
      publishedCount: 1,
      updatedAt: '2026-12-19T00:00:00.000Z',
    },
    {
      ownerId: 'owner-1',
      nisn: '0095370112',
      nis: '242510009',
      name: 'Budi Santoso',
      className: 'XII-1',
      grades: [
        { subjectId: 1, semester: 5, score: 90 },
        { subjectId: 2, semester: 5, score: 92 },
      ],
    },
  );
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const header = new TextDecoder().decode(bytes.slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(bytes.length > 1000);
});
