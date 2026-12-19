import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  GradeRecord,
  RankedStudent,
  SEMESTERS,
  Semester,
  Subject,
} from '../types/snbp';
import { computeStudentMetrics, formatScore } from '../utils/ranking';

interface StudentFormModalProps {
  subjects: Subject[];
  initialStudent: RankedStudent | null;
  onClose: () => void;
  onSubmit: (payload: {
    id?: number;
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: GradeRecord[];
  }) => Promise<void>;
}

export function StudentFormModal({
  subjects,
  initialStudent,
  onClose,
  onSubmit,
}: StudentFormModalProps) {
  const [nisn, setNisn] = useState(initialStudent?.nisn ?? '');
  const [nis, setNis] = useState(initialStudent?.nis ?? '');
  const [name, setName] = useState(initialStudent?.name ?? '');
  const [className, setClassName] = useState(initialStudent?.className ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [scoreGrid, setScoreGrid] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initialStudent) {
      for (const g of initialStudent.grades) {
        map[`${g.subjectId}_${g.semester}`] = String(g.score);
      }
    }
    return map;
  });

  const handleScoreChange = (subjectId: number, sem: Semester, val: string) => {
    setScoreGrid((prev) => ({
      ...prev,
      [`${subjectId}_${sem}`]: val,
    }));
  };

  const handleFillDefault = (defaultVal: string) => {
    const next: Record<string, string> = { ...scoreGrid };
    for (const subj of subjects) {
      for (const sem of SEMESTERS) {
        const key = `${subj.id}_${sem}`;
        if (!next[key] || next[key].trim() === '') {
          next[key] = defaultVal;
        }
      }
    }
    setScoreGrid(next);
  };

  const { parsedGrades, validationError, previewMetrics } = useMemo(() => {
    const list: GradeRecord[] = [];
    let err: string | null = null;
    for (const subj of subjects) {
      for (const sem of SEMESTERS) {
        const raw = (scoreGrid[`${subj.id}_${sem}`] ?? '').trim();
        if (raw === '') continue;
        const num = Number(raw.replace(',', '.'));
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          err = `Nilai ${subj.name} Semester ${sem} harus berupa angka antara 0 dan 100.`;
        } else {
          list.push({
            subjectId: subj.id,
            semester: sem,
            score: Math.round(num * 100) / 100,
          });
        }
      }
    }
    const metrics = computeStudentMetrics({
      id: initialStudent?.id ?? 0,
      nisn,
      nis,
      name,
      className,
      withdrawn: false,
      withdrawnAt: null,
      grades: list,
    });
    return { parsedGrades: list, validationError: err, previewMetrics: metrics };
  }, [scoreGrid, subjects, initialStudent, nisn, nis, name, className]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!nisn.trim() || !name.trim() || !className.trim()) {
      setError('NISN, Nama Siswa, dan Kelas wajib diisi.');
      return;
    }
    if (validationError) {
      setError(validationError);
      return;
    }
    if (parsedGrades.length === 0) {
      setError('Masukkan minimal satu nilai mata pelajaran.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        id: initialStudent?.id,
        nisn: nisn.trim(),
        nis: nis.trim(),
        name: name.trim(),
        className: className.trim(),
        grades: parsedGrades,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data siswa.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="student-modal-title" className="text-lg font-bold text-slate-900">
              {initialStudent ? 'Edit Data & Nilai Leger Siswa' : 'Tambah Siswa & Nilai Leger'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Input nilai rapor Semester 1 sampai Semester 5 (skala 0–100)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form siswa"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-6">
            {error && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label htmlFor="student-nisn" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  NISN
                </label>
                <input
                  id="student-nisn"
                  type="text"
                  value={nisn}
                  onChange={(e) => setNisn(e.target.value)}
                  placeholder="0081001026"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 font-mono"
                  required
                />
              </div>

              <div>
                <label htmlFor="student-nis" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  NIS (Opsional)
                </label>
                <input
                  id="student-nis"
                  type="text"
                  value={nis}
                  onChange={(e) => setNis(e.target.value)}
                  placeholder="242510007"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 font-mono"
                />
              </div>

              <div>
                <label htmlFor="student-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap Siswa
                </label>
                <input
                  id="student-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Zahra Aulia Putri"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  required
                />
              </div>

              <div>
                <label htmlFor="student-class" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kelas (Kurikulum Merdeka)
                </label>
                <input
                  id="student-class"
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Contoh: XI. 10"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  required
                />
              </div>
            </div>

            {/* Live Calculation Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
              {SEMESTERS.map((sem) => (
                <div key={sem}>
                  <div className="text-slate-500">Rerata Sem {sem}</div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
                    {formatScore(previewMetrics.semesterAverages[sem], 2)}
                  </div>
                </div>
              ))}
              <div>
                <div className="text-slate-500">Total Nilai</div>
                <div className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
                  {formatScore(previewMetrics.totalScore, 1)}
                </div>
              </div>
              <div>
                <div className="text-blue-900 font-semibold">Rata-rata Akhir</div>
                <div className="font-mono tabular-nums font-bold text-blue-900 text-sm mt-0.5">
                  {formatScore(previewMetrics.finalAverage, 3)}
                </div>
              </div>
            </div>

            {/* Subject Matrix Table */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Nilai Mata Pelajaran per Semester
                </h3>
                <button
                  type="button"
                  onClick={() => handleFillDefault('85')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  Isi Sel Kosong dengan 85
                </button>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-3 min-w-[210px]">Mata Pelajaran</th>
                      {SEMESTERS.map((sem) => (
                        <th key={sem} className="py-2.5 px-2 text-center w-24">
                          Sem {sem}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {subjects.map((subj) => (
                      <tr key={subj.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">{subj.name}</div>
                          <div className="text-xs text-slate-400 font-mono">{subj.code}</div>
                        </td>
                        {SEMESTERS.map((sem) => (
                          <td key={sem} className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.01"
                              aria-label={`${subj.name} Semester ${sem}`}
                              value={scoreGrid[`${subj.id}_${sem}`] ?? ''}
                              onChange={(e) => handleScoreChange(subj.id, sem, e.target.value)}
                              placeholder="0–100"
                              className="w-full px-2 py-1.5 text-sm text-right font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 shrink-0 rounded-b-xl">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Data Siswa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
