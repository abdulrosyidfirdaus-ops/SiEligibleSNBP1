import * as XLSX from 'xlsx';
import {
  RankedStudent,
  SchoolSettings,
  SEMESTERS,
  Semester,
  Subject,
} from '../types/snbp';
import { roundTo } from './ranking';
import {
  computeEligiblePerClass,
  findIncompletePriorSemesterStudents,
  formatSemesterList,
} from './recap';
import { findMatchingSubject } from './subjects';

export interface ParsedStudentRow {
  rowIndex: number;
  sourceLabel?: string;
  nisn: string;
  nis: string;
  name: string;
  className: string;
  grades: Array<{
    subjectName: string;
    subjectId: number | null;
    semester: Semester;
    score: number;
  }>;
  errors: string[];
  warnings: string[];
}

export type TargetSemesterOption = 'AUTO' | Semester;

export interface ExcelParseResult {
  formatDetected:
    | 'SCHOOL_LEGER'
    | 'MULTI_SHEET_SEMESTER'
    | 'SINGLE_SHEET_STRUCTURED'
    | 'UNKNOWN';
  detectedSemester: Semester | null;
  detectedClasses: string[];
  detectedSubjects: string[];
  newSubjectNames: string[];
  rows: ParsedStudentRow[];
  validCount: number;
  errorCount: number;
  globalErrors: string[];
}

const FALLBACK_ABBR_SINGLE: Record<string, string> = {
  PAIBP: 'Pendidikan Agama Islam dan Budi Pekerti',
  PAIDBP: 'Pendidikan Agama Islam dan Budi Pekerti',
  PABP: 'Pendidikan Agama Islam dan Budi Pekerti',
  PAI: 'Pendidikan Agama Islam dan Budi Pekerti',
  PP: 'Pendidikan Pancasila',
  PKN: 'Pendidikan Pancasila',
  MU: 'Matematika (Umum)',
  MTK: 'Matematika (Umum)',
  PJODK: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
  PJOK: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
  SDB: 'Seni dan Budaya',
  SB: 'Seni dan Budaya',
  B: 'Biologi',
  BIO: 'Biologi',
  K: 'Kimia',
  KIM: 'Kimia',
  F: 'Fisika',
  FIS: 'Fisika',
  E: 'Ekonomi',
  EKO: 'Ekonomi',
  G: 'Geografi',
  GEO: 'Geografi',
  MTL: 'Matematika Tingkat Lanjut',
  BITL: 'Bahasa Inggris Tingkat Lanjut',
  BK: 'Bahasa Korea',
  BJ: 'Bahasa Jerman',
  I: 'Informatika',
  INF: 'Informatika',
  PDK: 'Prakarya dan Kewirausahaan',
  PKWU: 'Prakarya dan Kewirausahaan',
  MLBD: 'Muatan Lokal Bahasa Daerah',
  SOS: 'Sosiologi',
  SEJ: 'Sejarah',
  BIN: 'Bahasa Indonesia',
  BIG: 'Bahasa Inggris',
};

function normalizeHeader(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeKey(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cleanClassLabel(raw: string): string {
  return raw
    .replace(/^[:\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => normalizeKey(h));
  for (const candidate of candidates) {
    const idx = normalized.indexOf(normalizeKey(candidate));
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectSemesterFromSheetName(sheetName: string): Semester | null {
  const lower = sheetName.toLowerCase().trim();
  const match = lower.match(/(?:semester|sem|smt|s)\s*[-_.]?\s*([1-5])\b/i);
  if (match) {
    return Number(match[1]) as Semester;
  }
  if (/^[1-5]$/.test(lower)) {
    return Number(lower) as Semester;
  }
  return null;
}

function inferSemesterFromLegerMetadata(
  titleText: string,
  classLabel: string,
): Semester {
  const explicitMatch = titleText.match(/(?:semester|sem|smt)\s*([1-5])\b/i);
  if (explicitMatch) {
    return Number(explicitMatch[1]) as Semester;
  }

  const isGenap = /\bGENAP\b/i.test(titleText);
  const isGanjil = /\bGANJIL\b/i.test(titleText);
  const upperClass = classLabel.toUpperCase();

  if (/\bXII\b|^XII/i.test(upperClass)) {
    return 5;
  }
  if (/\bXI\b|^XI/i.test(upperClass)) {
    if (isGenap) return 4;
    if (isGanjil) return 3;
    return 3;
  }
  if (/\bX\b|^X(?![I])/i.test(upperClass)) {
    if (isGenap) return 2;
    return 1;
  }
  return isGenap ? 2 : 1;
}

function parseSingleSheetSubjectHeader(
  header: string,
): { semester: Semester; subjectName: string } | null {
  const trimmed = header.trim();
  const prefixMatch = trimmed.match(
    /^(?:semester|sem|smt|s)\s*([1-5])\s*[-_:|]\s*(.+)$/i,
  );
  if (prefixMatch) {
    return {
      semester: Number(prefixMatch[1]) as Semester,
      subjectName: prefixMatch[2].trim(),
    };
  }
  const suffixMatch = trimmed.match(
    /^(.+?)\s*(?:\(|\[|_|-)\s*(?:semester|sem|smt|s)\s*([1-5])\s*(?:\)|\])?$/i,
  );
  if (suffixMatch) {
    return {
      semester: Number(suffixMatch[2]) as Semester,
      subjectName: suffixMatch[1].trim(),
    };
  }
  return null;
}

function parseScoreValue(raw: unknown): { value: number | null; error: string | null } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { value: null, error: null };
  }
  const str = String(raw).trim().replace(',', '.');
  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { value: null, error: `Nilai "${raw}" bukan angka valid` };
  }
  if (num < 0 || num > 100) {
    return { value: null, error: `Nilai ${num} di luar rentang 0–100` };
  }
  return { value: roundTo(num, 2), error: null };
}

function isSchoolLegerMatrix(matrix: unknown[][]): boolean {
  const topRows = matrix.slice(0, 12);
  let hasNama = false;
  let hasNisn = false;
  let hasMapelOrLeger = false;

  for (const row of topRows) {
    const joined = row.map((c) => String(c ?? '').toUpperCase()).join(' | ');
    if (joined.includes('LEGER NILAI') || joined.includes('MATA PELAJARAN')) {
      hasMapelOrLeger = true;
    }
    if (row.some((c) => /^(NAMA|NAMA SISWA)$/i.test(String(c ?? '').trim()))) {
      hasNama = true;
    }
    if (row.some((c) => /^NISN$/i.test(String(c ?? '').trim()))) {
      hasNisn = true;
    }
  }
  return hasNama && hasNisn && hasMapelOrLeger;
}

function parseLegendFromMatrix(matrix: unknown[][]): Map<string, string[]> {
  const legendMap = new Map<string, string[]>();
  const legendStartIdx = matrix.findIndex((row) =>
    row.some((c) => /KETERANGAN\s+MAPEL/i.test(String(c ?? ''))),
  );
  if (legendStartIdx === -1) return legendMap;

  for (let r = legendStartIdx + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    for (const cell of row) {
      const text = String(cell ?? '').trim();
      if (!text) continue;
      const match = text.match(/^([A-Za-z0-9]+)\s*:\s*(.+)$/);
      if (match) {
        const code = match[1].trim().toUpperCase();
        const name = match[2].trim();
        const queue = legendMap.get(code) ?? [];
        queue.push(name);
        legendMap.set(code, queue);
      }
    }
  }
  return legendMap;
}

function resolveSchoolSubjectColumns(
  codeRow: unknown[],
  startCol: number,
  endColExclusive: number,
  legendMap: Map<string, string[]>,
): Array<{ colIdx: number; code: string; subjectName: string }> {
  const consumedCount = new Map<string, number>();
  const result: Array<{ colIdx: number; code: string; subjectName: string }> = [];

  for (let c = startCol; c < endColExclusive; c += 1) {
    const rawCode = normalizeHeader(codeRow[c]);
    if (!rawCode) break;

    const upperCode = rawCode.toUpperCase();
    const seen = consumedCount.get(upperCode) ?? 0;
    consumedCount.set(upperCode, seen + 1);

    let resolvedName: string | undefined;
    const legendList = legendMap.get(upperCode);
    if (legendList && legendList.length > 0) {
      resolvedName = legendList[Math.min(seen, legendList.length - 1)];
    }

    if (!resolvedName) {
      if (upperCode === 'BI') {
        resolvedName = seen === 0 ? 'Bahasa Indonesia' : 'Bahasa Inggris';
      } else if (upperCode === 'S') {
        resolvedName = seen === 0 ? 'Sejarah' : 'Sosiologi';
      } else {
        resolvedName = FALLBACK_ABBR_SINGLE[upperCode] ?? rawCode;
      }
    }

    result.push({
      colIdx: c,
      code: upperCode,
      subjectName: resolvedName,
    });
  }

  return result;
}

function parseSchoolLegerSheet(
  matrix: unknown[][],
  sheetName: string,
  fileLabel: string,
  targetSemester: TargetSemesterOption,
  existingSubjects: Subject[],
): {
  semester: Semester;
  className: string;
  rows: ParsedStudentRow[];
  detectedSubjects: string[];
  newSubjects: string[];
  errors: string[];
} {
  let titleText = '';
  let classLabel = '';

  for (let r = 0; r < Math.min(10, matrix.length); r += 1) {
    const row = matrix[r] ?? [];
    const firstNonEmpty = row.find((c) => String(c ?? '').trim() !== '');
    if (r === 0 && firstNonEmpty) {
      titleText = String(firstNonEmpty).trim();
    }
    const kelasCellIdx = row.findIndex((c) =>
      /^KELAS$/i.test(String(c ?? '').replace(/[:\s]/g, '')),
    );
    if (kelasCellIdx !== -1) {
      for (let c = kelasCellIdx + 1; c < row.length; c += 1) {
        const val = String(row[c] ?? '').trim();
        if (val) {
          classLabel = cleanClassLabel(val);
          break;
        }
      }
    }
  }

  if (!classLabel) {
    classLabel = cleanClassLabel(sheetName) || 'Umum';
  }

  const headerRowIdx = matrix.findIndex(
    (row) =>
      row.some((c) => /^(NAMA|NAMA SISWA)$/i.test(String(c ?? '').trim())) &&
      row.some((c) => /^NISN$/i.test(String(c ?? '').trim())),
  );

  if (headerRowIdx === -1) {
    return {
      semester: targetSemester === 'AUTO' ? 1 : targetSemester,
      className: classLabel,
      rows: [],
      detectedSubjects: [],
      newSubjects: [],
      errors: [`[${fileLabel} / ${sheetName}] Header tabel NAMA SISWA dan NISN tidak ditemukan.`],
    };
  }

  const mainHeaders = (matrix[headerRowIdx] ?? []).map(normalizeHeader);
  const nisnIdx = findColumnIndex(mainHeaders, ['NISN']);
  const nisIdx = findColumnIndex(mainHeaders, ['NIS']);
  const nameIdx = findColumnIndex(mainHeaders, ['NAMA SISWA', 'NAMA']);
  const mapelHeaderIdx = mainHeaders.findIndex((h) =>
    /^MATA\s*PELAJARAN$/i.test(h),
  );

  const subHeaderRow = matrix[headerRowIdx + 1] ?? [];
  const startSubjectCol =
    mapelHeaderIdx !== -1
      ? mapelHeaderIdx
      : Math.max(nisnIdx, nisIdx, nameIdx) + 1;

  // Find boundary where Ketidakhadiran or Ekstra Kurikuler starts
  let endSubjectCol = mainHeaders.length;
  for (let c = startSubjectCol; c < mainHeaders.length; c += 1) {
    const h = mainHeaders[c].toLowerCase();
    if (
      h.includes('ketidakhadiran') ||
      h.includes('ekstra') ||
      h.includes('jumlah') ||
      h.includes('total') ||
      h.includes('rata')
    ) {
      endSubjectCol = c;
      break;
    }
  }

  const legendMap = parseLegendFromMatrix(matrix);
  const subjectCols = resolveSchoolSubjectColumns(
    subHeaderRow,
    startSubjectCol,
    endSubjectCol,
    legendMap,
  );

  if (subjectCols.length === 0) {
    return {
      semester: targetSemester === 'AUTO' ? 1 : targetSemester,
      className: classLabel,
      rows: [],
      detectedSubjects: [],
      newSubjects: [],
      errors: [
        `[${fileLabel} / ${sheetName}] Tidak ditemukan kolom kode mata pelajaran di bawah MATA PELAJARAN.`,
      ],
    };
  }

  const sheetSem =
    targetSemester === 'AUTO'
      ? detectSemesterFromSheetName(sheetName) ??
        inferSemesterFromLegerMetadata(titleText, classLabel)
      : targetSemester;

  const detectedSubjects: string[] = [];
  const newSubjects: string[] = [];
  for (const col of subjectCols) {
    const matched = findMatchingSubject(col.subjectName, existingSubjects);
    const resolvedDisplay = matched ? matched.name : col.subjectName;
    detectedSubjects.push(resolvedDisplay);
    if (!matched) {
      newSubjects.push(col.subjectName);
    }
  }

  // Find first student row (skip blank / Sakit-Izin-Alpa subheader rows)
  let dataStartIdx = headerRowIdx + 2;
  while (dataStartIdx < matrix.length) {
    const row = matrix[dataStartIdx] ?? [];
    const nameVal = String(row[nameIdx] ?? '').trim();
    const nisnVal = String(row[nisnIdx] ?? '').trim();
    if (nameVal && nisnVal) break;
    // Also stop if we reached legend
    if (row.some((c) => /KETERANGAN\s+MAPEL/i.test(String(c ?? '')))) {
      break;
    }
    dataStartIdx += 1;
  }

  const rows: ParsedStudentRow[] = [];
  const seenNisn = new Set<string>();

  for (let r = dataStartIdx; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (row.some((c) => /KETERANGAN\s+MAPEL/i.test(String(c ?? '')))) {
      break;
    }
    const isEmpty = row.every((c) => String(c ?? '').trim() === '');
    if (isEmpty) continue;

    const nisn = String(row[nisnIdx] ?? '').trim();
    const nis = nisIdx !== -1 ? String(row[nisIdx] ?? '').trim() : '';
    const name = String(row[nameIdx] ?? '').trim();

    // Ignore trailing footer notes
    if (!nisn && !name) continue;
    if (!nisn && name.includes(':')) continue;

    const entry: ParsedStudentRow = {
      rowIndex: rows.length + 1,
      sourceLabel: `${fileLabel}${sheetName !== 'Sheet1' ? ` (${sheetName})` : ''}`,
      nisn,
      nis,
      name,
      className: classLabel,
      grades: [],
      errors: [],
      warnings: [],
    };

    if (!nisn) {
      entry.errors.push(`[${classLabel} Baris ${r + 1}] NISN wajib diisi`);
    } else {
      if (seenNisn.has(nisn)) {
        entry.errors.push(`[${classLabel}] NISN ${nisn} duplikat`);
      }
      seenNisn.add(nisn);
      if (!/^\d{8,12}$/.test(nisn)) {
        entry.warnings.push(`NISN "${nisn}" tidak standar (umumnya 10 digit angka)`);
      }
    }
    if (!name) {
      entry.errors.push(`[${classLabel} Baris ${r + 1}] Nama Siswa wajib diisi`);
    }

    for (const col of subjectCols) {
      const parsed = parseScoreValue(row[col.colIdx]);
      if (parsed.error) {
        entry.errors.push(`[${col.subjectName}] ${parsed.error}`);
      } else if (parsed.value !== null) {
        const matched = findMatchingSubject(col.subjectName, existingSubjects);
        entry.grades.push({
          subjectName: matched ? matched.name : col.subjectName,
          subjectId: matched ? matched.id : null,
          semester: sheetSem,
          score: parsed.value,
        });
      }
    }

    if (entry.grades.length === 0 && entry.errors.length === 0) {
      entry.warnings.push('Belum ada nilai angka pada baris ini');
    }

    rows.push(entry);
  }

  return {
    semester: sheetSem,
    className: classLabel,
    rows,
    detectedSubjects,
    newSubjects,
    errors: [],
  };
}

export function parseWorkbookBuffer(
  buffer: ArrayBuffer | Uint8Array,
  existingSubjects: Subject[],
  targetSemester: TargetSemesterOption = 'AUTO',
  fileLabel = 'File',
): ExcelParseResult {
  // raw: true preserves leading zeros in CSV NISN values like "0096011977"
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return {
      formatDetected: 'UNKNOWN',
      detectedSemester: null,
      detectedClasses: [],
      detectedSubjects: [],
      newSubjectNames: [],
      rows: [],
      validCount: 0,
      errorCount: 0,
      globalErrors: ['File tidak memiliki sheet yang dapat dibaca.'],
    };
  }

  // Match existing subjects using exact name, code, and Kurikulum Merdeka canonical aliases.

  // Check if sheets use School Leger format
  const schoolSheets: Array<{ sheetName: string; matrix: unknown[][] }> = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });
    if (isSchoolLegerMatrix(matrix)) {
      schoolSheets.push({ sheetName, matrix });
    }
  }

  if (schoolSheets.length > 0) {
    const allRows: ParsedStudentRow[] = [];
    const classSet = new Set<string>();
    const subjectSet = new Set<string>();
    const newSubjectSet = new Set<string>();
    const globalErrors: string[] = [];
    let detectedSemester: Semester | null = null;

    for (const { sheetName, matrix } of schoolSheets) {
      const parsed = parseSchoolLegerSheet(
        matrix,
        sheetName,
        fileLabel,
        targetSemester,
        existingSubjects,
      );
      detectedSemester = detectedSemester ?? parsed.semester;
      classSet.add(parsed.className);
      parsed.detectedSubjects.forEach((s) => subjectSet.add(s));
      parsed.newSubjects.forEach((s) => newSubjectSet.add(s));
      globalErrors.push(...parsed.errors);
      for (const row of parsed.rows) {
        allRows.push({
          ...row,
          rowIndex: allRows.length + 1,
        });
      }
    }

    const errorCount = allRows.filter((r) => r.errors.length > 0).length;
    return {
      formatDetected: 'SCHOOL_LEGER',
      detectedSemester,
      detectedClasses: Array.from(classSet),
      detectedSubjects: Array.from(subjectSet),
      newSubjectNames: Array.from(newSubjectSet),
      rows: allRows,
      validCount: allRows.length - errorCount,
      errorCount,
      globalErrors,
    };
  }

  // Check Multi-Sheet Semester format (Semester 1..5)
  const semesterSheets: Array<{ sheetName: string; semester: Semester }> = [];
  for (const name of workbook.SheetNames) {
    const sem = detectSemesterFromSheetName(name);
    if (sem !== null) {
      semesterSheets.push({ sheetName: name, semester: sem });
    }
  }

  const studentMap = new Map<string, ParsedStudentRow>();
  const detectedSubjectSet = new Set<string>();
  const newSubjectSet = new Set<string>();
  const classSet = new Set<string>();
  const globalErrors: string[] = [];

  if (semesterSheets.length >= 1) {
    let rowCounter = 0;
    for (const { sheetName, semester } of semesterSheets) {
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: true,
      });
      if (matrix.length < 2) continue;

      const headers = (matrix[0] ?? []).map(normalizeHeader);
      const nisnIdx = findColumnIndex(headers, ['NISN', 'No NISN', 'ID Siswa']);
      const nisIdx = findColumnIndex(headers, ['NIS']);
      const nameIdx = findColumnIndex(headers, ['Nama Siswa', 'Nama', 'Nama Lengkap']);
      const classIdx = findColumnIndex(headers, ['Kelas', 'Rombel']);

      if (nisnIdx === -1 || nameIdx === -1 || classIdx === -1) {
        globalErrors.push(
          `Sheet "${sheetName}" harus memiliki kolom NISN, Nama Siswa, dan Kelas.`,
        );
        continue;
      }

      const subjectCols: Array<{ idx: number; name: string }> = [];
      for (let c = 0; c < headers.length; c += 1) {
        if (c === nisnIdx || c === nisIdx || c === nameIdx || c === classIdx) continue;
        const headerName = headers[c];
        if (!headerName) continue;
        subjectCols.push({ idx: c, name: headerName });
        const matchedSubj = findMatchingSubject(headerName, existingSubjects);
        detectedSubjectSet.add(matchedSubj ? matchedSubj.name : headerName);
        if (!matchedSubj) {
          newSubjectSet.add(headerName);
        }
      }

      const seenInSheet = new Set<string>();
      for (let r = 1; r < matrix.length; r += 1) {
        const row = matrix[r] ?? [];
        const isEmptyRow = row.every((cell) => String(cell ?? '').trim() === '');
        if (isEmptyRow) continue;

        const nisn = String(row[nisnIdx] ?? '').trim();
        const nis = nisIdx !== -1 ? String(row[nisIdx] ?? '').trim() : '';
        const name = String(row[nameIdx] ?? '').trim();
        const className = String(row[classIdx] ?? '').trim();
        if (className) classSet.add(className);
        const key = nisn || `__row_${r}`;

        let entry = studentMap.get(key);
        if (!entry) {
          rowCounter += 1;
          entry = {
            rowIndex: rowCounter,
            nisn,
            nis,
            name,
            className,
            grades: [],
            errors: [],
            warnings: [],
          };
          studentMap.set(key, entry);
        }

        if (!nisn) {
          entry.errors.push(`[${sheetName} Baris ${r + 1}] NISN wajib diisi`);
        } else {
          if (seenInSheet.has(nisn)) {
            entry.errors.push(`[${sheetName}] NISN ${nisn} duplikat di sheet ini`);
          }
          seenInSheet.add(nisn);
          if (!/^\d{8,12}$/.test(nisn)) {
            entry.warnings.push(`NISN "${nisn}" tidak standar (umumnya 10 digit angka)`);
          }
        }
        if (!name) entry.errors.push(`[${sheetName} Baris ${r + 1}] Nama Siswa wajib diisi`);
        if (!className) entry.errors.push(`[${sheetName} Baris ${r + 1}] Kelas wajib diisi`);

        for (const col of subjectCols) {
          const parsed = parseScoreValue(row[col.idx]);
          if (parsed.error) {
            entry.errors.push(`[${sheetName} - ${col.name}] ${parsed.error}`);
          } else if (parsed.value !== null) {
            const matched = findMatchingSubject(col.name, existingSubjects);
            entry.grades.push({
              subjectName: matched ? matched.name : col.name,
              subjectId: matched ? matched.id : null,
              semester,
              score: parsed.value,
            });
          }
        }
      }
    }

    const rows = Array.from(studentMap.values()).map((row) => ({
      ...row,
      errors: Array.from(new Set(row.errors)),
      warnings: Array.from(new Set(row.warnings)),
    }));
    const errorCount = rows.filter((r) => r.errors.length > 0).length;

    return {
      formatDetected: 'MULTI_SHEET_SEMESTER',
      detectedSemester: null,
      detectedClasses: Array.from(classSet),
      detectedSubjects: Array.from(detectedSubjectSet),
      newSubjectNames: Array.from(newSubjectSet),
      rows,
      validCount: rows.length - errorCount,
      errorCount,
      globalErrors,
    };
  }

  // Fallback: Single structured sheet (S1_Mapel .. S5_Mapel)
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  if (matrix.length < 2) {
    return {
      formatDetected: 'UNKNOWN',
      detectedSemester: null,
      detectedClasses: [],
      detectedSubjects: [],
      newSubjectNames: [],
      rows: [],
      validCount: 0,
      errorCount: 0,
      globalErrors: ['Sheet tidak berisi data siswa (minimal baris header dan 1 baris data).'],
    };
  }

  const headers = (matrix[0] ?? []).map(normalizeHeader);
  const nisnIdx = findColumnIndex(headers, ['NISN', 'No NISN', 'ID Siswa']);
  const nisIdx = findColumnIndex(headers, ['NIS']);
  const nameIdx = findColumnIndex(headers, ['Nama Siswa', 'Nama', 'Nama Lengkap']);
  const classIdx = findColumnIndex(headers, ['Kelas', 'Rombel']);

  if (nisnIdx === -1 || nameIdx === -1 || classIdx === -1) {
    return {
      formatDetected: 'UNKNOWN',
      detectedSemester: null,
      detectedClasses: [],
      detectedSubjects: [],
      newSubjectNames: [],
      rows: [],
      validCount: 0,
      errorCount: 0,
      globalErrors: [
        'Format kolom tidak dikenali. Unggah file Leger Sekolah (berisi header SEKOLAH, Kelas, NAMA SISWA, NISN, MATA PELAJARAN), atau gunakan template Excel 5-Sheet / 1-Sheet.',
      ],
    };
  }

  const gradeCols: Array<{ idx: number; semester: Semester; subjectName: string }> = [];
  for (let c = 0; c < headers.length; c += 1) {
    if (c === nisnIdx || c === nisIdx || c === nameIdx || c === classIdx) continue;
    const parsedCol = parseSingleSheetSubjectHeader(headers[c]);
    if (parsedCol) {
      gradeCols.push({ idx: c, ...parsedCol });
      const matchedSubj = findMatchingSubject(parsedCol.subjectName, existingSubjects);
      detectedSubjectSet.add(matchedSubj ? matchedSubj.name : parsedCol.subjectName);
      if (!matchedSubj) {
        newSubjectSet.add(parsedCol.subjectName);
      }
    }
  }

  if (gradeCols.length === 0) {
    globalErrors.push(
      'Tidak ada kolom nilai semester yang dikenali. Gunakan format Leger Sekolah atau awalan "S1_Matematika" s.d. "S5_Matematika".',
    );
  }

  const rows: ParsedStudentRow[] = [];
  const seenNisn = new Set<string>();
  for (let r = 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (row.every((cell) => String(cell ?? '').trim() === '')) continue;

    const nisn = String(row[nisnIdx] ?? '').trim();
    const nis = nisIdx !== -1 ? String(row[nisIdx] ?? '').trim() : '';
    const name = String(row[nameIdx] ?? '').trim();
    const className = String(row[classIdx] ?? '').trim();
    if (className) classSet.add(className);

    const entry: ParsedStudentRow = {
      rowIndex: rows.length + 1,
      nisn,
      nis,
      name,
      className,
      grades: [],
      errors: [],
      warnings: [],
    };

    if (!nisn) {
      entry.errors.push(`Baris ${r + 1}: NISN wajib diisi`);
    } else {
      if (seenNisn.has(nisn)) {
        entry.errors.push(`NISN ${nisn} duplikat di dalam file`);
      }
      seenNisn.add(nisn);
      if (!/^\d{8,12}$/.test(nisn)) {
        entry.warnings.push(`NISN "${nisn}" tidak standar (umumnya 10 digit angka)`);
      }
    }
    if (!name) entry.errors.push(`Baris ${r + 1}: Nama Siswa wajib diisi`);
    if (!className) entry.errors.push(`Baris ${r + 1}: Kelas wajib diisi`);

    for (const col of gradeCols) {
      const parsed = parseScoreValue(row[col.idx]);
      if (parsed.error) {
        entry.errors.push(`[S${col.semester} ${col.subjectName}] ${parsed.error}`);
      } else if (parsed.value !== null) {
        const matched = findMatchingSubject(col.subjectName, existingSubjects);
        entry.grades.push({
          subjectName: matched ? matched.name : col.subjectName,
          subjectId: matched ? matched.id : null,
          semester: col.semester,
          score: parsed.value,
        });
      }
    }

    rows.push(entry);
  }

  const errorCount = rows.filter((r) => r.errors.length > 0).length;
  return {
    formatDetected: 'SINGLE_SHEET_STRUCTURED',
    detectedSemester: null,
    detectedClasses: Array.from(classSet),
    detectedSubjects: Array.from(detectedSubjectSet),
    newSubjectNames: Array.from(newSubjectSet),
    rows,
    validCount: rows.length - errorCount,
    errorCount,
    globalErrors,
  };
}

export function parseMultipleWorkbooks(
  files: Array<{ name: string; buffer: ArrayBuffer | Uint8Array }>,
  existingSubjects: Subject[],
  targetSemester: TargetSemesterOption = 'AUTO',
): ExcelParseResult {
  if (files.length === 1) {
    return parseWorkbookBuffer(
      files[0].buffer,
      existingSubjects,
      targetSemester,
      files[0].name,
    );
  }

  const mergedByNisn = new Map<string, ParsedStudentRow>();
  const classSet = new Set<string>();
  const subjectSet = new Set<string>();
  const newSubjectSet = new Set<string>();
  const globalErrors: string[] = [];
  let detectedFormat: ExcelParseResult['formatDetected'] = 'UNKNOWN';
  let detectedSemester: Semester | null = null;
  let counter = 0;

  for (const file of files) {
    const res = parseWorkbookBuffer(
      file.buffer,
      existingSubjects,
      targetSemester,
      file.name,
    );
    if (res.formatDetected !== 'UNKNOWN') {
      detectedFormat = res.formatDetected;
    }
    if (res.detectedSemester && !detectedSemester) {
      detectedSemester = res.detectedSemester;
    }
    res.detectedClasses.forEach((c) => classSet.add(c));
    res.detectedSubjects.forEach((s) => subjectSet.add(s));
    res.newSubjectNames.forEach((s) => newSubjectSet.add(s));
    globalErrors.push(...res.globalErrors);

    for (const row of res.rows) {
      const key = row.nisn || `__file_${file.name}_${row.rowIndex}`;
      const existing = mergedByNisn.get(key);
      if (existing) {
        existing.grades.push(...row.grades);
        existing.errors = Array.from(new Set([...existing.errors, ...row.errors]));
        existing.warnings = Array.from(new Set([...existing.warnings, ...row.warnings]));
      } else {
        counter += 1;
        mergedByNisn.set(key, {
          ...row,
          rowIndex: counter,
        });
      }
    }
  }

  const rows = Array.from(mergedByNisn.values());
  const errorCount = rows.filter((r) => r.errors.length > 0).length;

  return {
    formatDetected: detectedFormat,
    detectedSemester,
    detectedClasses: Array.from(classSet),
    detectedSubjects: Array.from(subjectSet),
    newSubjectNames: Array.from(newSubjectSet),
    rows,
    validCount: rows.length - errorCount,
    errorCount,
    globalErrors,
  };
}

export function applySemesterOverride(
  result: ExcelParseResult,
  semester: Semester,
): ExcelParseResult {
  return {
    ...result,
    detectedSemester: semester,
    rows: result.rows.map((row) => ({
      ...row,
      grades: row.grades.map((g) => ({
        ...g,
        semester,
      })),
    })),
  };
}

export function buildTemplateWorkbook(
  subjects: Subject[],
  mode: 'multi' | 'single' = 'multi',
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const sampleStudents = [
    { nisn: '0081234501', name: 'Contoh Siswa 1', className: 'XII-1', base: 90 },
    { nisn: '0081234502', name: 'Contoh Siswa 2', className: 'XII-2', base: 86 },
  ];

  if (mode === 'multi') {
    for (const sem of SEMESTERS) {
      const headers = ['NISN', 'Nama Siswa', 'Kelas', ...subjects.map((s) => s.name)];
      const rows = sampleStudents.map((st, idx) => [
        st.nisn,
        st.name,
        st.className,
        ...subjects.map((_, sIdx) => Math.min(99, st.base + ((sem + idx + sIdx) % 5))),
      ]);
      const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      sheet['!cols'] = [
        { wch: 15 },
        { wch: 26 },
        { wch: 10 },
        ...subjects.map(() => ({ wch: 18 })),
      ];
      XLSX.utils.book_append_sheet(wb, sheet, `Semester ${sem}`);
    }
  } else {
    const headers = ['NISN', 'Nama Siswa', 'Kelas'];
    for (const sem of SEMESTERS) {
      for (const subj of subjects) {
        headers.push(`S${sem}_${subj.name}`);
      }
    }
    const rows = sampleStudents.map((st, idx) => {
      const vals: Array<string | number> = [st.nisn, st.name, st.className];
      for (const sem of SEMESTERS) {
        for (let sIdx = 0; sIdx < subjects.length; sIdx += 1) {
          vals.push(Math.min(99, st.base + ((sem + idx + sIdx) % 5)));
        }
      }
      return vals;
    });
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    XLSX.utils.book_append_sheet(wb, sheet, 'Leger Sem 1-5');
  }

  return wb;
}

export function downloadTemplateExcel(
  subjects: Subject[],
  mode: 'multi' | 'single' = 'multi',
): void {
  const wb = buildTemplateWorkbook(subjects, mode);
  const filename =
    mode === 'multi'
      ? 'Template_Leger_SNBP_5_Sheet.xlsx'
      : 'Template_Leger_SNBP_1_Sheet.xlsx';
  XLSX.writeFile(wb, filename);
}

const STATUS_LABEL: Record<string, string> = {
  ELIGIBLE: 'Eligible',
  ELIGIBLE_PENGGANTI: 'Eligible (Pengganti)',
  CADANGAN: 'Cadangan',
  MENGUNDURKAN_DIRI: 'Mengundurkan Diri',
};

export function exportRankingWorkbook(
  rankedStudents: RankedStudent[],
  settings: SchoolSettings,
  summary: {
    totalStudents: number;
    quotaPercentage: number;
    quotaCount: number;
    activeEligibleCount: number;
    promotedCount: number;
    withdrawnCount: number;
  },
): void {
  const wb = XLSX.utils.book_new();

  const headers = [
    'Peringkat Akademik',
    'Peringkat Aktif',
    'NISN',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Rata-rata Sem 1',
    'Rata-rata Sem 2',
    'Rata-rata Sem 3',
    'Rata-rata Sem 4',
    'Rata-rata Sem 5',
    'Total Nilai',
    'Rata-rata Akhir',
    'Status Eligible',
    'Catatan Tie-Breaker',
  ];

  const dataRows = rankedStudents.map((s) => [
    s.academicRank,
    s.activeRank ?? '-',
    s.nisn,
    s.nis || '-',
    s.name,
    s.className,
    roundTo(s.semesterAverages[1], 2),
    roundTo(s.semesterAverages[2], 2),
    roundTo(s.semesterAverages[3], 2),
    roundTo(s.semesterAverages[4], 2),
    roundTo(s.semesterAverages[5], 2),
    roundTo(s.totalScore, 2),
    roundTo(s.finalAverage, 3),
    STATUS_LABEL[s.status] ?? s.status,
    s.tieBreaker.hasTie ? s.tieBreaker.summary : '-',
  ]);

  const sheet1 = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  sheet1['!cols'] = [
    { wch: 18 },
    { wch: 15 },
    { wch: 14 },
    { wch: 12 },
    { wch: 28 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 13 },
    { wch: 15 },
    { wch: 20 },
    { wch: 45 },
  ];
  XLSX.utils.book_append_sheet(wb, sheet1, 'Peringkat Eligible SNBP');

  const metaRows = [
    ['LAPORAN PENETAPAN SISWA ELIGIBLE SNBP - KURIKULUM MERDEKA'],
    [],
    ['Nama Sekolah', settings.schoolName],
    ['NPSN', settings.npsn],
    ['Tahun Ajaran', settings.academicYear],
    ['Kepala Sekolah', settings.principalName],
    ['NIP Kepala Sekolah', settings.principalNip],
    [
      'Akreditasi / Mode Kuota',
      settings.accreditation === 'MANUAL'
        ? `Manual (${settings.manualMode === 'COUNT' ? `${settings.manualCount} siswa` : `${settings.manualPercentage}%`})`
        : `Akreditasi ${settings.accreditation} (${summary.quotaPercentage}%)`,
    ],
    ['Total Siswa Angkatan', summary.totalStudents],
    ['Kuota Eligible (Pembulatan Atas)', summary.quotaCount],
    ['Jumlah Eligible Aktif', summary.activeEligibleCount],
    ['Eligible Pengganti (Promosi Cadangan)', summary.promotedCount],
    ['Mengundurkan Diri', summary.withdrawnCount],
  ];
  const sheet2 = XLSX.utils.aoa_to_sheet(metaRows);
  sheet2['!cols'] = [{ wch: 36 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, sheet2, 'Ringkasan Kuota');

  // Sheet 3: Rekap Eligible per Kelas
  const classRecap = computeEligiblePerClass(rankedStudents);
  const classHeaders = [
    'Kelas',
    'Total Siswa',
    'Eligible Utama',
    'Eligible Pengganti',
    'Total Eligible',
    'Persentase Eligible (%)',
    'Cadangan',
    'Mengundurkan Diri',
  ];
  const classRows = classRecap.map((r) => [
    r.className,
    r.totalStudents,
    r.eligiblePrimaryCount,
    r.eligiblePromotedCount,
    r.eligibleCount,
    r.eligiblePercentage,
    r.reserveCount,
    r.withdrawnCount,
  ]);
  classRows.push([
    'Total Angkatan',
    summary.totalStudents,
    summary.activeEligibleCount - summary.promotedCount,
    summary.promotedCount,
    summary.activeEligibleCount,
    summary.totalStudents > 0
      ? roundTo((summary.activeEligibleCount / summary.totalStudents) * 100, 1)
      : 0,
    summary.totalStudents - summary.activeEligibleCount - summary.withdrawnCount,
    summary.withdrawnCount,
  ]);
  const sheet3 = XLSX.utils.aoa_to_sheet([classHeaders, ...classRows]);
  sheet3['!cols'] = [
    { wch: 16 },
    { wch: 13 },
    { wch: 15 },
    { wch: 18 },
    { wch: 14 },
    { wch: 22 },
    { wch: 12 },
    { wch: 19 },
  ];
  XLSX.utils.book_append_sheet(wb, sheet3, 'Eligible per Kelas');

  // Sheet 4: Siswa Sem 5 Ada, Sem 1-4 Belum Lengkap
  const incompletePrior = findIncompletePriorSemesterStudents(rankedStudents);
  const incompleteHeaders = [
    'Peringkat Akademik',
    'NISN',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Rata-rata Sem 1',
    'Rata-rata Sem 2',
    'Rata-rata Sem 3',
    'Rata-rata Sem 4',
    'Rata-rata Sem 5',
    'Semester Belum Lengkap',
    'Status Eligible',
  ];
  const incompleteRows = incompletePrior.map(({ student, missingSemesters }) => [
    student.academicRank,
    student.nisn,
    student.nis || '-',
    student.name,
    student.className,
    student.semesterCounts[1] > 0 ? roundTo(student.semesterAverages[1], 2) : '-',
    student.semesterCounts[2] > 0 ? roundTo(student.semesterAverages[2], 2) : '-',
    student.semesterCounts[3] > 0 ? roundTo(student.semesterAverages[3], 2) : '-',
    student.semesterCounts[4] > 0 ? roundTo(student.semesterAverages[4], 2) : '-',
    roundTo(student.semesterAverages[5], 2),
    formatSemesterList(missingSemesters),
    STATUS_LABEL[student.status] ?? student.status,
  ]);
  const sheet4 = XLSX.utils.aoa_to_sheet(
    incompleteRows.length > 0
      ? [incompleteHeaders, ...incompleteRows]
      : [
          ['STATUS KELENGKAPAN NILAI SEMESTER 1-5'],
          [
            'Semua siswa yang memiliki rata-rata Semester 5 sudah memiliki nilai rata-rata Semester 1 hingga Semester 4 lengkap.',
          ],
        ],
  );
  sheet4['!cols'] = [
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 28 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 26 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, sheet4, 'Sem 5 Belum Lengkap');

  const safeYear = settings.academicYear.replace(/[^a-zA-Z0-9]/g, '-');
  XLSX.writeFile(wb, `Peringkat_SNBP_Eligible_${safeYear}.xlsx`);
}
