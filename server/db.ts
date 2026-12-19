import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  Accreditation,
  GradeRecord,
  ManualQuotaMode,
  SchoolSettings,
  Semester,
  StudentRecord,
  Subject,
} from '../src/types/snbp.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'snbp_eligible.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    school_name TEXT NOT NULL DEFAULT 'SMA Negeri 1 Nusantara',
    npsn TEXT NOT NULL DEFAULT '20104512',
    academic_year TEXT NOT NULL DEFAULT '2025/2026',
    principal_name TEXT NOT NULL DEFAULT 'Dr. Hendra Wijaya, M.Pd.',
    principal_nip TEXT NOT NULL DEFAULT '19720415 199802 1 002',
    accreditation TEXT NOT NULL DEFAULT 'A' CHECK (accreditation IN ('A', 'B', 'C', 'MANUAL')),
    manual_mode TEXT NOT NULL DEFAULT 'PERCENT' CHECK (manual_mode IN ('PERCENT', 'COUNT')),
    manual_percentage REAL NOT NULL DEFAULT 40,
    manual_count INTEGER NOT NULL DEFAULT 10,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nisn TEXT NOT NULL UNIQUE,
    nis TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    withdrawn INTEGER NOT NULL DEFAULT 0,
    withdrawn_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 5),
    score REAL NOT NULL CHECK (score >= 0 AND score <= 100),
    UNIQUE (student_id, subject_id, semester),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_id);
  CREATE INDEX IF NOT EXISTS idx_grades_subject ON grades(subject_id);
`);

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const DEFAULT_SUBJECTS = [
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

export function initializeDatabaseIfEmpty(): void {
  const cols = db.prepare('PRAGMA table_info(students)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'nis')) {
    db.exec("ALTER TABLE students ADD COLUMN nis TEXT NOT NULL DEFAULT ''");
  }

  const settingsRow = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (!settingsRow) {
    db.prepare(`
      INSERT INTO settings (
        id, school_name, npsn, academic_year, principal_name, principal_nip,
        accreditation, manual_mode, manual_percentage, manual_count
      ) VALUES (1, ?, ?, ?, ?, ?, 'A', 'PERCENT', 40, 10)
    `).run(
      'SMA Negeri 1 Nusantara',
      '20104512',
      '2025/2026',
      'Dr. Hendra Wijaya, M.Pd.',
      '19720415 199802 1 002',
    );
  }

  const subjectCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM subjects').get() as {
    cnt: number;
  };
  if (Number(subjectCountRow.cnt) === 0) {
    const insertSubj = db.prepare(
      'INSERT INTO subjects (code, name, sort_order, is_active) VALUES (?, ?, ?, 1)',
    );
    for (const s of DEFAULT_SUBJECTS) {
      insertSubj.run(s.code, s.name, s.sortOrder);
    }
  }
}

export function getSettings(): SchoolSettings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  return {
    id: Number(row.id),
    schoolName: String(row.school_name),
    npsn: String(row.npsn),
    academicYear: String(row.academic_year),
    principalName: String(row.principal_name),
    principalNip: String(row.principal_nip),
    accreditation: String(row.accreditation) as Accreditation,
    manualMode: String(row.manual_mode) as ManualQuotaMode,
    manualPercentage: Number(row.manual_percentage),
    manualCount: Number(row.manual_count),
    updatedAt: String(row.updated_at),
  };
}

export function getSubjects(): Subject[] {
  const rows = db
    .prepare('SELECT id, code, name, sort_order, is_active FROM subjects ORDER BY sort_order ASC, id ASC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    code: String(r.code),
    name: String(r.name),
    sortOrder: Number(r.sort_order),
    isActive: Number(r.is_active) === 1,
  }));
}

export function getAllStudentsWithGrades(): StudentRecord[] {
  const studentRows = db
    .prepare('SELECT id, nisn, nis, name, class_name, withdrawn, withdrawn_at FROM students ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;

  const gradeRows = db
    .prepare(
      `SELECT g.student_id, g.subject_id, g.semester, g.score
       FROM grades g
       JOIN subjects s ON s.id = g.subject_id
       WHERE s.is_active = 1`,
    )
    .all() as Array<Record<string, unknown>>;

  const gradeMap = new Map<number, GradeRecord[]>();
  for (const g of gradeRows) {
    const sid = Number(g.student_id);
    const list = gradeMap.get(sid) ?? [];
    list.push({
      subjectId: Number(g.subject_id),
      semester: Number(g.semester) as Semester,
      score: Number(g.score),
    });
    gradeMap.set(sid, list);
  }

  return studentRows.map((r) => ({
    id: Number(r.id),
    nisn: String(r.nisn),
    nis: r.nis ? String(r.nis) : '',
    name: String(r.name),
    className: String(r.class_name),
    withdrawn: Number(r.withdrawn) === 1,
    withdrawnAt: r.withdrawn_at ? String(r.withdrawn_at) : null,
    grades: gradeMap.get(Number(r.id)) ?? [],
  }));
}
