import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  buildTemplateWorkbook,
  parseMultipleWorkbooks,
  parseWorkbookBuffer,
} from './excel';
import { Subject } from '../types/snbp';

const SUBJECTS: Subject[] = [
  { id: 1, code: 'MTK', name: 'Matematika', sortOrder: 1, isActive: true },
  { id: 2, code: 'BIN', name: 'Bahasa Indonesia', sortOrder: 2, isActive: true },
];

test('parseWorkbookBuffer reads 5-sheet semester template accurately', () => {
  const wb = buildTemplateWorkbook(SUBJECTS, 'multi');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const result = parseWorkbookBuffer(buf, SUBJECTS);
  assert.equal(result.formatDetected, 'MULTI_SHEET_SEMESTER');
  assert.equal(result.errorCount, 0);
  assert.equal(result.validCount, 2);
  assert.equal(result.rows[0].grades.length, 10);
});

test('parseWorkbookBuffer reads 1-sheet structured template and flags invalid scores', () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['NISN', 'Nama Siswa', 'Kelas', 'S1_Matematika', 'S5_Bahasa Indonesia'],
    ['0089991111', 'Dewi Lestari', 'XII-1', 91, 88],
    ['0089992222', 'Rian Saputra', 'XII-2', 105, 85],
  ]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Leger');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const result = parseWorkbookBuffer(buf, SUBJECTS);
  assert.equal(result.formatDetected, 'SINGLE_SHEET_STRUCTURED');
  assert.equal(result.validCount, 1);
  assert.equal(result.errorCount, 1);
  assert.equal(result.rows[1].errors.length, 1);
});

test('parseWorkbookBuffer parses real SMAN 1 Cililin XI.10 CSV leger with duplicate BI/S codes and preserves leading zeros', () => {
  const realCsvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/f_leger_XI_169dcae1._10',
  );
  const rawBuf = fs.readFileSync(realCsvPath);
  const result = parseWorkbookBuffer(rawBuf, [], 4, 'f_leger_XI_10.csv');

  assert.equal(result.formatDetected, 'SCHOOL_LEGER');
  assert.equal(result.detectedSemester, 4);
  assert.deepEqual(result.detectedClasses, ['XI. 10']);
  assert.equal(result.errorCount, 0);
  assert.equal(result.validCount, 36);

  // Verify duplicate BI and S codes resolved cleanly via KETERANGAN MAPEL
  assert.equal(result.detectedSubjects.length, 14);
  assert.equal(result.detectedSubjects[2], 'Bahasa Indonesia');
  assert.equal(result.detectedSubjects[4], 'Bahasa Inggris');
  assert.equal(result.detectedSubjects[6], 'Sejarah');
  assert.equal(result.detectedSubjects[9], 'Sosiologi');
  assert.equal(result.detectedSubjects[10], 'Bahasa Korea');

  // Verify leading zeros preserved in NISN and NIS extracted
  const aditya = result.rows.find((r) => r.name === 'ADITYA HAIKAL FIRMANSYAH');
  assert.ok(aditya);
  assert.equal(aditya.nisn, '0095370112');
  assert.equal(aditya.nis, '242510009');
  assert.equal(aditya.grades.length, 14);
  // Make sure Ekstra Kurikuler / Ketidakhadiran columns are NOT included
  assert.equal(
    aditya.grades.some((g) => g.subjectName.toLowerCase().includes('badminton')),
    false,
  );
});

test('parseMultipleWorkbooks merges all 12 real class leger files seamlessly', () => {
  const dir = path.resolve(process.cwd(), 'public/assets/aistudio');
  const fileNames = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('f_leger_XI_'));
  const files = fileNames.map((name) => ({
    name,
    buffer: fs.readFileSync(path.join(dir, name)),
  }));

  const merged = parseMultipleWorkbooks(files, [], 4);
  assert.equal(merged.formatDetected, 'SCHOOL_LEGER');
  assert.equal(merged.detectedClasses.length, 12);
  assert.equal(merged.errorCount, 0);
  assert.ok(merged.validCount > 400);
});

test('parseWorkbookBuffer maps PAIBP and Pendidikan Agama Islam dan Budi Pekerti to existing PABP subject', () => {
  const existing: Subject[] = [
    {
      id: 1,
      code: 'PABP',
      name: 'Pendidikan Agama & Budi Pekerti',
      sortOrder: 1,
      isActive: true,
    },
  ];

  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['NISN', 'Nama Siswa', 'Kelas', 'S1_PAIBP', 'S2_Pendidikan Agama Islam dan Budi Pekerti'],
    ['0081112222', 'Budi Santoso', 'XII-1', 88, 90],
  ]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Leger');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const result = parseWorkbookBuffer(buf, existing);
  assert.equal(result.errorCount, 0);
  assert.deepEqual(result.newSubjectNames, []);
  assert.equal(result.rows[0].grades.length, 2);
  assert.equal(result.rows[0].grades[0].subjectId, 1);
  assert.equal(result.rows[0].grades[0].subjectName, 'Pendidikan Agama & Budi Pekerti');
  assert.equal(result.rows[0].grades[1].subjectId, 1);
  assert.equal(result.rows[0].grades[1].subjectName, 'Pendidikan Agama & Budi Pekerti');
});
