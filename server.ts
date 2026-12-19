import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  db,
  getAllStudentsWithGrades,
  getSettings,
  getSubjects,
  initializeDatabaseIfEmpty,
  withTransaction,
} from './server/db.ts';
import { rankCohort } from './src/utils/ranking.ts';
import type { Accreditation, ManualQuotaMode, Semester } from './src/types/snbp.ts';

initializeDatabaseIfEmpty();

const app = express();
app.use(express.json({ limit: '10mb' }));

function buildCohortPayload() {
  const settings = getSettings();
  const subjects = getSubjects().filter((s) => s.isActive);
  const students = getAllStudentsWithGrades();
  const { rankedStudents, summary } = rankCohort(students, settings);
  return { settings, subjects, rankedStudents, summary };
}

function validateGradesInput(
  rawGrades: unknown,
): { ok: true; grades: Array<{ subjectId: number; semester: Semester; score: number }> } | { ok: false; error: string } {
  if (!Array.isArray(rawGrades)) {
    return { ok: false, error: 'Format data nilai tidak valid.' };
  }
  const parsed: Array<{ subjectId: number; semester: Semester; score: number }> = [];
  for (const item of rawGrades) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Item nilai tidak valid.' };
    }
    const obj = item as Record<string, unknown>;
    const subjectId = Number(obj.subjectId);
    const semester = Number(obj.semester);
    const score = Number(obj.score);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      return { ok: false, error: 'ID mata pelajaran tidak valid.' };
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 5) {
      return { ok: false, error: 'Semester harus bernilai 1 sampai 5.' };
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      return { ok: false, error: 'Nilai mata pelajaran harus berada di antara 0 dan 100.' };
    }
    parsed.push({
      subjectId,
      semester: semester as Semester,
      score: Math.round(score * 100) / 100,
    });
  }
  return { ok: true, grades: parsed };
}

// Cohort & dashboard summary
app.get('/api/cohort', (_req, res) => {
  try {
    res.json(buildCohortPayload());
  } catch (err) {
    console.error('GET /api/cohort error:', err);
    res.status(500).json({ error: 'Gagal memuat data angkatan dari database.' });
  }
});

// Students CRUD
app.get('/api/students', (_req, res) => {
  try {
    res.json({ students: getAllStudentsWithGrades() });
  } catch (err) {
    console.error('GET /api/students error:', err);
    res.status(500).json({ error: 'Gagal mengambil daftar siswa.' });
  }
});

app.post('/api/students', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const nisn = String(body?.nisn ?? '').trim();
    const nis = String(body?.nis ?? '').trim();
    const name = String(body?.name ?? '').trim();
    const className = String(body?.className ?? '').trim();

    if (!nisn || !name || !className) {
      res.status(400).json({ error: 'NISN, Nama Siswa, dan Kelas wajib diisi.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM students WHERE nisn = ?').get(nisn);
    if (existing) {
      res.status(409).json({ error: `NISN ${nisn} sudah terdaftar di database.` });
      return;
    }

    const gradesCheck = validateGradesInput(body?.grades ?? []);
    if (!gradesCheck.ok) {
      res.status(400).json({ error: gradesCheck.error });
      return;
    }

    const studentId = withTransaction(() => {
      const insertStudent = db.prepare(
        'INSERT INTO students (nisn, nis, name, class_name, withdrawn) VALUES (?, ?, ?, ?, 0)',
      );
      const info = insertStudent.run(nisn, nis, name, className);
      const newId = Number(info.lastInsertRowid);

      const insertGrade = db.prepare(
        'INSERT OR REPLACE INTO grades (student_id, subject_id, semester, score) VALUES (?, ?, ?, ?)',
      );
      for (const g of gradesCheck.grades) {
        insertGrade.run(newId, g.subjectId, g.semester, g.score);
      }
      return newId;
    });

    res.status(201).json({ id: studentId, cohort: buildCohortPayload() });
  } catch (err) {
    console.error('POST /api/students error:', err);
    res.status(500).json({ error: 'Gagal menyimpan data siswa baru.' });
  }
});

app.put('/api/students/:id', (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'ID siswa tidak valid.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const nisn = String(body?.nisn ?? '').trim();
    const nis = String(body?.nis ?? '').trim();
    const name = String(body?.name ?? '').trim();
    const className = String(body?.className ?? '').trim();

    if (!nisn || !name || !className) {
      res.status(400).json({ error: 'NISN, Nama Siswa, dan Kelas wajib diisi.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }

    const duplicate = db
      .prepare('SELECT id FROM students WHERE nisn = ? AND id != ?')
      .get(nisn, studentId);
    if (duplicate) {
      res.status(409).json({ error: `NISN ${nisn} sudah digunakan oleh siswa lain.` });
      return;
    }

    const gradesCheck = validateGradesInput(body?.grades ?? []);
    if (!gradesCheck.ok) {
      res.status(400).json({ error: gradesCheck.error });
      return;
    }

    withTransaction(() => {
      db.prepare(
        `UPDATE students
         SET nisn = ?, nis = ?, name = ?, class_name = ?, updated_at = datetime('now')
         WHERE id = ?`,
      ).run(nisn, nis, name, className, studentId);

      db.prepare('DELETE FROM grades WHERE student_id = ?').run(studentId);
      const insertGrade = db.prepare(
        'INSERT INTO grades (student_id, subject_id, semester, score) VALUES (?, ?, ?, ?)',
      );
      for (const g of gradesCheck.grades) {
        insertGrade.run(studentId, g.subjectId, g.semester, g.score);
      }
    });

    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('PUT /api/students/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui data siswa.' });
  }
});

app.patch('/api/students/:id/withdraw', (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'ID siswa tidak valid.' });
      return;
    }

    const existing = db.prepare('SELECT id, withdrawn FROM students WHERE id = ?').get(studentId) as
      | { id: number; withdrawn: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const nextWithdrawn =
      typeof body?.withdrawn === 'boolean'
        ? body.withdrawn
        : Number(existing.withdrawn) === 0;

    db.prepare(
      `UPDATE students
       SET withdrawn = ?, withdrawn_at = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(nextWithdrawn ? 1 : 0, nextWithdrawn ? new Date().toISOString() : null, studentId);

    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('PATCH /api/students/:id/withdraw error:', err);
    res.status(500).json({ error: 'Gagal mengubah status pengunduran diri siswa.' });
  }
});

app.delete('/api/students/:id', (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: 'ID siswa tidak valid.' });
      return;
    }
    const info = db.prepare('DELETE FROM students WHERE id = ?').run(studentId);
    if (Number(info.changes) === 0) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }
    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('DELETE /api/students/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus data siswa.' });
  }
});

app.post('/api/students/bulk', (req, res) => {
  try {
    const body = req.body as {
      replaceAll?: boolean;
      rows?: Array<{
        nisn: string;
        nis?: string;
        name: string;
        className: string;
        grades: Array<{ subjectName: string; semester: Semester; score: number }>;
      }>;
    };

    if (!Array.isArray(body?.rows) || body.rows.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris data valid untuk diimpor.' });
      return;
    }

    for (const row of body.rows) {
      if (!row.nisn?.trim() || !row.name?.trim() || !row.className?.trim()) {
        res.status(400).json({ error: 'Setiap baris impor wajib memiliki NISN, Nama, dan Kelas.' });
        return;
      }
      if (!Array.isArray(row.grades)) {
        res.status(400).json({ error: 'Format nilai impor tidak valid.' });
        return;
      }
      for (const g of row.grades) {
        if (
          !g.subjectName?.trim() ||
          !Number.isInteger(Number(g.semester)) ||
          Number(g.semester) < 1 ||
          Number(g.semester) > 5 ||
          !Number.isFinite(Number(g.score)) ||
          Number(g.score) < 0 ||
          Number(g.score) > 100
        ) {
          res.status(400).json({
            error: `Data nilai tidak valid untuk siswa ${row.name} (${g.subjectName}).`,
          });
          return;
        }
      }
    }

    const stats = withTransaction(() => {
      if (body.replaceAll) {
        db.prepare('DELETE FROM grades').run();
        db.prepare('DELETE FROM students').run();
      }

      const existingSubjects = getSubjects();
      const subjByName = new Map<string, number>();
      const usedCodes = new Set<string>();
      let maxOrder = existingSubjects.reduce((m, s) => Math.max(m, s.sortOrder), 0);

      for (const s of existingSubjects) {
        subjByName.set(s.name.trim().toLowerCase(), s.id);
        usedCodes.add(s.code.trim().toUpperCase());
      }

      const insertSubj = db.prepare(
        'INSERT INTO subjects (code, name, sort_order, is_active) VALUES (?, ?, ?, 1)',
      );
      const activateSubj = db.prepare('UPDATE subjects SET is_active = 1 WHERE id = ?');

      const ensureSubjectId = (rawName: string): number => {
        const cleanName = rawName.trim();
        const key = cleanName.toLowerCase();
        const found = subjByName.get(key);
        if (found) {
          activateSubj.run(found);
          return found;
        }
        maxOrder += 1;
        const initials = cleanName
          .split(/\s+/)
          .filter((w) => w.length > 0 && w.toLowerCase() !== 'dan')
          .map((w) => w[0].toUpperCase())
          .join('')
          .slice(0, 6);
        let codeCandidate = initials || cleanName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'MP';
        if (usedCodes.has(codeCandidate)) {
          codeCandidate = `${codeCandidate}${maxOrder}`;
        }
        usedCodes.add(codeCandidate);
        const info = insertSubj.run(codeCandidate, cleanName, maxOrder);
        const newId = Number(info.lastInsertRowid);
        subjByName.set(key, newId);
        return newId;
      };

      const findStudent = db.prepare('SELECT id, nis FROM students WHERE nisn = ?');
      const insertStudent = db.prepare(
        'INSERT INTO students (nisn, nis, name, class_name, withdrawn) VALUES (?, ?, ?, ?, 0)',
      );
      const updateStudent = db.prepare(
        `UPDATE students SET nis = ?, name = ?, class_name = ?, updated_at = datetime('now') WHERE id = ?`,
      );
      const upsertGrade = db.prepare(
        'INSERT OR REPLACE INTO grades (student_id, subject_id, semester, score) VALUES (?, ?, ?, ?)',
      );

      let inserted = 0;
      let updated = 0;

      for (const row of body.rows!) {
        const nisn = row.nisn.trim();
        const nis = (row.nis ?? '').trim();
        const name = row.name.trim();
        const className = row.className.trim();

        const found = findStudent.get(nisn) as { id: number; nis: string } | undefined;
        let studentId: number;
        if (found) {
          studentId = found.id;
          updateStudent.run(nis || found.nis || '', name, className, studentId);
          updated += 1;
        } else {
          const info = insertStudent.run(nisn, nis, name, className);
          studentId = Number(info.lastInsertRowid);
          inserted += 1;
        }

        for (const g of row.grades) {
          const subjectId = ensureSubjectId(g.subjectName);
          upsertGrade.run(
            studentId,
            subjectId,
            Number(g.semester),
            Math.round(Number(g.score) * 100) / 100,
          );
        }
      }

      return { inserted, updated };
    });

    res.json({ ...stats, cohort: buildCohortPayload() });
  } catch (err) {
    console.error('POST /api/students/bulk error:', err);
    res.status(500).json({ error: 'Gagal menyimpan data impor massal ke database.' });
  }
});

// Clear all students endpoint

app.delete('/api/students', (_req, res) => {
  try {
    withTransaction(() => {
      db.prepare('DELETE FROM grades').run();
      db.prepare('DELETE FROM students').run();
    });
    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('DELETE /api/students error:', err);
    res.status(500).json({ error: 'Gagal mengosongkan data siswa.' });
  }
});

// Subjects CRUD
app.get('/api/subjects', (_req, res) => {
  try {
    res.json({ subjects: getSubjects() });
  } catch (err) {
    console.error('GET /api/subjects error:', err);
    res.status(500).json({ error: 'Gagal mengambil daftar mata pelajaran.' });
  }
});

app.post('/api/subjects', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const name = String(body?.name ?? '').trim();
    const codeInput = String(body?.code ?? '').trim().toUpperCase();

    if (!name) {
      res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, is_active FROM subjects WHERE LOWER(name) = LOWER(?)')
      .get(name) as { id: number; is_active: number } | undefined;

    if (existing) {
      if (Number(existing.is_active) === 0) {
        db.prepare('UPDATE subjects SET is_active = 1 WHERE id = ?').run(existing.id);
        res.json({ cohort: buildCohortPayload() });
        return;
      }
      res.status(409).json({ error: `Mata pelajaran "${name}" sudah terdaftar.` });
      return;
    }

    const countRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM subjects').get() as {
      m: number;
    };
    const nextOrder = Number(countRow.m) + 1;
    const code =
      codeInput ||
      `${name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'MP'}${nextOrder}`;

    db.prepare('INSERT INTO subjects (code, name, sort_order, is_active) VALUES (?, ?, ?, 1)').run(
      code,
      name,
      nextOrder,
    );

    res.status(201).json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('POST /api/subjects error:', err);
    res.status(500).json({ error: 'Gagal menambahkan mata pelajaran.' });
  }
});

app.put('/api/subjects/:id', (req, res) => {
  try {
    const subjectId = Number(req.params.id);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      res.status(400).json({ error: 'ID mata pelajaran tidak valid.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const name = String(body?.name ?? '').trim();
    const code = String(body?.code ?? '').trim().toUpperCase();

    if (!name || !code) {
      res.status(400).json({ error: 'Kode dan Nama mata pelajaran wajib diisi.' });
      return;
    }

    const dup = db
      .prepare('SELECT id FROM subjects WHERE (LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?)) AND id != ?')
      .get(name, code, subjectId);
    if (dup) {
      res.status(409).json({ error: 'Kode atau nama mata pelajaran sudah digunakan.' });
      return;
    }

    db.prepare('UPDATE subjects SET code = ?, name = ? WHERE id = ?').run(code, name, subjectId);
    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('PUT /api/subjects/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui mata pelajaran.' });
  }
});

app.delete('/api/subjects/:id', (req, res) => {
  try {
    const subjectId = Number(req.params.id);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      res.status(400).json({ error: 'ID mata pelajaran tidak valid.' });
      return;
    }
    const activeCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM subjects WHERE is_active = 1')
      .get() as { cnt: number };
    if (Number(activeCount.cnt) <= 1) {
      res.status(400).json({ error: 'Minimal harus terdapat 1 mata pelajaran aktif.' });
      return;
    }

    db.prepare('DELETE FROM subjects WHERE id = ?').run(subjectId);
    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('DELETE /api/subjects/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus mata pelajaran.' });
  }
});

// Settings CRUD
app.get('/api/settings', (_req, res) => {
  try {
    res.json({ settings: getSettings() });
  } catch (err) {
    console.error('GET /api/settings error:', err);
    res.status(500).json({ error: 'Gagal memuat pengaturan sekolah.' });
  }
});

app.put('/api/settings', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const schoolName = String(body?.schoolName ?? '').trim();
    const npsn = String(body?.npsn ?? '').trim();
    const academicYear = String(body?.academicYear ?? '').trim();
    const principalName = String(body?.principalName ?? '').trim();
    const principalNip = String(body?.principalNip ?? '').trim();
    const accreditation = String(body?.accreditation ?? 'A') as Accreditation;
    const manualMode = String(body?.manualMode ?? 'PERCENT') as ManualQuotaMode;
    const manualPercentage = Number(body?.manualPercentage ?? 40);
    const manualCount = Number(body?.manualCount ?? 10);

    if (!schoolName || !academicYear) {
      res.status(400).json({ error: 'Nama Sekolah dan Tahun Ajaran wajib diisi.' });
      return;
    }
    if (!['A', 'B', 'C', 'MANUAL'].includes(accreditation)) {
      res.status(400).json({ error: 'Pilihan akreditasi tidak valid.' });
      return;
    }
    if (!['PERCENT', 'COUNT'].includes(manualMode)) {
      res.status(400).json({ error: 'Mode kuota manual tidak valid.' });
      return;
    }
    if (!Number.isFinite(manualPercentage) || manualPercentage < 0 || manualPercentage > 100) {
      res.status(400).json({ error: 'Persentase kuota manual harus antara 0% dan 100%.' });
      return;
    }
    if (!Number.isFinite(manualCount) || manualCount < 0) {
      res.status(400).json({ error: 'Jumlah siswa kuota manual tidak boleh negatif.' });
      return;
    }

    db.prepare(
      `UPDATE settings
       SET school_name = ?,
           npsn = ?,
           academic_year = ?,
           principal_name = ?,
           principal_nip = ?,
           accreditation = ?,
           manual_mode = ?,
           manual_percentage = ?,
           manual_count = ?,
           updated_at = datetime('now')
       WHERE id = 1`,
    ).run(
      schoolName,
      npsn,
      academicYear,
      principalName,
      principalNip,
      accreditation,
      manualMode,
      Math.round(manualPercentage * 100) / 100,
      Math.round(manualCount),
    );

    res.json({ cohort: buildCohortPayload() });
  } catch (err) {
    console.error('PUT /api/settings error:', err);
    res.status(500).json({ error: 'Gagal menyimpan pengaturan kuota dan sekolah.' });
  }
});

async function startServer() {
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server SiEligible SNBP berjalan di http://0.0.0.0:${PORT}`);
  });
}

startServer();
