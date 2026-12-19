import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Cloud,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CohortResponse, GradeRecord, RankedStudent, Semester } from '../types/snbp';
import {
  applySemesterOverride,
  downloadTemplateExcel,
  ExcelParseResult,
  parseMultipleWorkbooks,
  TargetSemesterOption,
} from '../utils/excel';
import { formatScore } from '../utils/ranking';
import { detectDuplicateSubjectGroups } from '../utils/subjects';
import { GoogleDriveModal } from './GoogleDriveModal';
import { StudentFormModal } from './StudentFormModal';
import { SubjectManagerModal } from './SubjectManagerModal';

interface InputLedgerViewProps {
  cohort: CohortResponse;
  onCreateStudent: (payload: {
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: GradeRecord[];
  }) => Promise<void>;
  onUpdateStudent: (
    id: number,
    payload: {
      nisn: string;
      nis?: string;
      name: string;
      className: string;
      grades: GradeRecord[];
    },
  ) => Promise<void>;
  onDeleteStudent: (id: number) => Promise<void>;
  onBulkImport: (payload: {
    replaceAll: boolean;
    rows: Array<{
      nisn: string;
      nis?: string;
      name: string;
      className: string;
      grades: Array<{ subjectName: string; semester: number; score: number }>;
    }>;
  }) => Promise<{ inserted: number; updated: number }>;
  onClearAllStudents: () => Promise<void>;
  onAddSubject: (payload: { code: string; name: string }) => Promise<void>;
  onUpdateSubject: (id: number, payload: { code: string; name: string }) => Promise<void>;
  onDeleteSubject: (id: number) => Promise<void>;
  onMergeSubjects: (sourceIds: number[], targetId: number) => Promise<{ movedGrades: number }>;
}

export function InputLedgerView({
  cohort,
  onCreateStudent,
  onUpdateStudent,
  onDeleteStudent,
  onBulkImport,
  onClearAllStudents,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onMergeSubjects,
}: InputLedgerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parseResult, setParseResult] = useState<ExcelParseResult | null>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [targetSemester, setTargetSemester] = useState<TargetSemesterOption>('AUTO');
  const [replaceAll, setReplaceAll] = useState(false);
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [search, setSearch] = useState('');
  const [editingStudent, setEditingStudent] = useState<RankedStudent | null>(null);
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cohort.rankedStudents;
    return cohort.rankedStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q),
    );
  }, [cohort.rankedStudents, search]);

  const gradeCountsBySubject = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const st of cohort.rankedStudents) {
      for (const g of st.grades) {
        counts[g.subjectId] = (counts[g.subjectId] ?? 0) + 1;
      }
    }
    return counts;
  }, [cohort.rankedStudents]);

  const duplicateGroups = useMemo(
    () => detectDuplicateSubjectGroups(cohort.subjects, gradeCountsBySubject),
    [cohort.subjects, gradeCountsBySubject],
  );

  const processLoadedWorkbooks = (
    loaded: Array<{ name: string; buffer: ArrayBuffer }>,
  ) => {
    if (loaded.length === 0) return;
    setFeedback(null);
    setFileNames(loaded.map((f) => f.name));
    try {
      const result = parseMultipleWorkbooks(loaded, cohort.subjects, targetSemester);
      setParseResult(result);
    } catch {
      setFeedback({
        type: 'error',
        text: 'File gagal dibaca. Pastikan formatnya adalah .xlsx, .xls, .csv, atau Google Sheets yang valid.',
      });
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFeedback(null);
    const filesArray = Array.from(fileList);
    try {
      const loaded = await Promise.all(
        filesArray.map(async (file) => ({
          name: file.name,
          buffer: await file.arrayBuffer(),
        })),
      );
      processLoadedWorkbooks(loaded);
    } catch {
      setFeedback({
        type: 'error',
        text: 'File gagal dibaca. Pastikan formatnya adalah .xlsx, .xls, atau .csv yang valid.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!parseResult) return;
    const validRows = parseResult.rows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Tidak ada baris data valid yang dapat disimpan.',
      });
      return;
    }

    setImporting(true);
    setFeedback(null);
    try {
      const res = await onBulkImport({
        replaceAll,
        rows: validRows.map((r) => ({
          nisn: r.nisn,
          nis: r.nis,
          name: r.name,
          className: r.className,
          grades: r.grades.map((g) => ({
            subjectName: g.subjectName,
            semester: g.semester,
            score: g.score,
          })),
        })),
      });
      setFeedback({
        type: 'success',
        text: `Berhasil menyimpan data leger ke database (${res.inserted} siswa baru, ${res.updated} siswa diperbarui).`,
      });
      setParseResult(null);
      setFileNames([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengimpor data ke database.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleSubmitStudentModal = async (payload: {
    id?: number;
    nisn: string;
    nis?: string;
    name: string;
    className: string;
    grades: GradeRecord[];
  }) => {
    if (payload.id) {
      await onUpdateStudent(payload.id, {
        nisn: payload.nisn,
        nis: payload.nis,
        name: payload.name,
        className: payload.className,
        grades: payload.grades,
      });
      setFeedback({
        type: 'success',
        text: `Data siswa ${payload.name} berhasil diperbarui di database.`,
      });
    } else {
      await onCreateStudent({
        nisn: payload.nisn,
        nis: payload.nis,
        name: payload.name,
        className: payload.className,
        grades: payload.grades,
      });
      setFeedback({
        type: 'success',
        text: `Siswa ${payload.name} berhasil ditambahkan ke database.`,
      });
    }
  };

  const handleDeleteConfirm = async (student: RankedStudent) => {
    try {
      await onDeleteStudent(student.id);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: `Data siswa ${student.name} telah dihapus dari database.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus siswa.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Section 1: Excel / CSV Importer */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Impor Nilai Leger via Excel (.xlsx) / CSV / Google Drive
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Unggah file lokal atau ambil langsung dari Google Drive (Excel, CSV, maupun Google Sheets) untuk format Leger Sekolah, Template 5-Sheet, atau 1-Sheet.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Target semester file leger"
              value={String(targetSemester)}
              onChange={(e) => {
                const v = e.target.value;
                setTargetSemester(v === 'AUTO' ? 'AUTO' : (Number(v) as Semester));
              }}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            >
              <option value="AUTO">Semester: Deteksi Otomatis</option>
              <option value="1">Target: Semester 1</option>
              <option value="2">Target: Semester 2</option>
              <option value="3">Target: Semester 3</option>
              <option value="4">Target: Semester 4</option>
              <option value="5">Target: Semester 5</option>
            </select>
            <button
              type="button"
              onClick={() => downloadTemplateExcel(cohort.subjects, 'multi')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Template 5 Sheet</span>
            </button>
            <button
              type="button"
              onClick={() => downloadTemplateExcel(cohort.subjects, 'single')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Template 1 Sheet</span>
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilesSelected(e.dataTransfer.files);
          }}
          className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50/70 hover:bg-slate-50 transition-colors"
        >
          <FileSpreadsheet className="w-9 h-9 text-blue-900 mx-auto mb-2.5" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-800">
            Pilih atau seret satu atau banyak file leger (.xlsx / .xls / .csv) sekaligus ke area ini
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Kode mapel ganda (mis. BI dan S) dipetakan otomatis dari Keterangan Mapel; kolom Ketidakhadiran dan Ekskul diabaikan
          </p>
          <input
            ref={fileInputRef}
            id="excel-file-input"
            type="file"
            multiple
            accept=".xlsx,.xls,.csv"
            onChange={(e) => handleFilesSelected(e.target.files)}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Pilih File Leger</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDriveModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Cloud className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <span>Ambil dari Google Drive</span>
            </button>
          </div>
          {fileNames.length > 0 && (
            <div className="mt-2.5 text-xs text-slate-600 font-medium">
              {fileNames.length === 1 ? (
                <>
                  File dipilih: <span className="font-mono">{fileNames[0]}</span>
                </>
              ) : (
                <>
                  {fileNames.length} file dipilih:{' '}
                  <span className="font-mono">
                    {fileNames.slice(0, 3).join(', ')}
                    {fileNames.length > 3 ? ` (+${fileNames.length - 3} lainnya)` : ''}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Excel Preview & Validation Results */}
        {parseResult && (
          <div className="mt-6 border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pratinjau & Validasi Data Impor
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Format:{' '}
                  <span className="font-semibold">
                    {parseResult.formatDetected === 'SCHOOL_LEGER'
                      ? 'Leger Nilai Rapor Sekolah'
                      : parseResult.formatDetected === 'MULTI_SHEET_SEMESTER'
                        ? 'Multi-Sheet Semester (1–5)'
                        : parseResult.formatDetected === 'SINGLE_SHEET_STRUCTURED'
                          ? '1-Sheet Terstruktur'
                          : 'Tidak Dikenali'}
                  </span>{' '}
                  {parseResult.detectedClasses.length > 0 && (
                    <>· {parseResult.detectedClasses.length} kelas ({parseResult.detectedClasses.slice(0, 4).join(', ')}{parseResult.detectedClasses.length > 4 ? ', ...' : ''}) </>
                  )}
                  · {parseResult.validCount} siswa valid · {parseResult.errorCount} bermasalah
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {parseResult.formatDetected === 'SCHOOL_LEGER' && (
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <span>Simpan ke:</span>
                    <select
                      aria-label="Semester tujuan batch impor"
                      value={parseResult.detectedSemester ?? 4}
                      onChange={(e) => {
                        const sem = Number(e.target.value) as Semester;
                        setParseResult((prev) =>
                          prev ? applySemesterOverride(prev, sem) : prev,
                        );
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                    >
                      <option value={1}>Semester 1</option>
                      <option value={2}>Semester 2</option>
                      <option value={3}>Semester 3</option>
                      <option value={4}>Semester 4</option>
                      <option value={5}>Semester 5</option>
                    </select>
                  </label>
                )}
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceAll}
                    onChange={(e) => setReplaceAll(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Reset data siswa lama</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setParseResult(null);
                    setFileNames([]);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Batalkan
                </button>
                <button
                  type="button"
                  disabled={importing || parseResult.validCount === 0}
                  onClick={handleConfirmImport}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
                >
                  {importing
                    ? 'Menyimpan...'
                    : `Simpan ${parseResult.validCount} Siswa Valid ke Database`}
                </button>
              </div>
            </div>

            {parseResult.globalErrors.length > 0 && (
              <div className="p-4 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 space-y-1">
                {parseResult.globalErrors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            {parseResult.newSubjectNames.length > 0 && (
              <div className="px-5 py-2.5 bg-blue-50 border-b border-blue-200 text-xs text-blue-900">
                Mata pelajaran terdeteksi yang akan ditambahkan otomatis:{' '}
                <span className="font-semibold">{parseResult.newSubjectNames.join(', ')}</span>
              </div>
            )}

            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-white sticky top-0 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">No</th>
                    <th className="py-2.5 px-3">NISN / NIS</th>
                    <th className="py-2.5 px-3">Nama Siswa</th>
                    <th className="py-2.5 px-3">Kelas</th>
                    <th className="py-2.5 px-3 text-right">Mapel Terbaca</th>
                    <th className="py-2.5 px-4">Status Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parseResult.rows.map((row, idx) => (
                    <tr
                      key={`${idx}-${row.rowIndex}-${row.nisn}`}
                      className={row.errors.length > 0 ? 'bg-rose-50/50' : 'bg-white'}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                        {row.rowIndex}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">
                        <div>{row.nisn || '-'}</div>
                        {row.nis && <div className="text-[11px] text-slate-500">NIS: {row.nis}</div>}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {row.name || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{row.className || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.grades.length}
                      </td>
                      <td className="py-2.5 px-4">
                        {row.errors.length > 0 ? (
                          <div className="text-rose-700 font-medium">
                            {row.errors.join('; ')}
                          </div>
                        ) : row.warnings.length > 0 ? (
                          <div className="text-amber-700">
                            Valid dengan catatan: {row.warnings.join('; ')}
                          </div>
                        ) : (
                          <span className="text-emerald-700 font-semibold">Valid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Manual Data Leger & Subject Management */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Data Siswa & Input Leger Manual
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {cohort.rankedStudents.length} siswa tersimpan di database · {cohort.subjects.length} mata pelajaran aktif
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsSubjectModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Kelola Mata Pelajaran
                {duplicateGroups.length > 0 ? ` (${duplicateGroups.length} duplikat)` : ''}
              </span>
            </button>

            {cohort.rankedStudents.length > 0 && (
              confirmClearAll ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onClearAllStudents();
                      setConfirmClearAll(false);
                      setFeedback({
                        type: 'success',
                        text: 'Seluruh data siswa berhasil dihapus dari database.',
                      });
                    }}
                    className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 cursor-pointer whitespace-nowrap"
                  >
                    Ya, Kosongkan Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hapus Semua Siswa</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setIsStudentModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah Siswa Manual</span>
            </button>
          </div>
        </div>

        {duplicateGroups.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Terdeteksi <span className="font-semibold">{duplicateGroups.length} kelompok mata pelajaran ganda</span>{' '}
                (mis. {duplicateGroups[0].subjects.map((s) => s.name).join(' / ')}). Gabungkan agar nilai siswa tidak terpisah.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsSubjectModalOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
            >
              Gabungkan Sekarang
            </button>
          </div>
        )}

        <div className="mb-4 max-w-sm relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, NISN, atau kelas..."
            aria-label="Cari siswa di data leger"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          />
        </div>

        {filteredStudents.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 border border-slate-200 rounded-lg">
            Tidak ada data siswa yang sesuai. Klik &ldquo;Tambah Siswa Manual&rdquo; atau impor Excel untuk menambahkan data.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">NISN</th>
                  <th className="py-3 px-3">Nama Siswa</th>
                  <th className="py-3 px-3">Kelas</th>
                  <th className="py-3 px-3 text-right">Rerata S1</th>
                  <th className="py-3 px-3 text-right">Rerata S2</th>
                  <th className="py-3 px-3 text-right">Rerata S3</th>
                  <th className="py-3 px-3 text-right">Rerata S4</th>
                  <th className="py-3 px-3 text-right">Rerata S5</th>
                  <th className="py-3 px-3 text-right">Rata-rata Akhir</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                      {st.nisn}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{st.name}</td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {st.className}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatScore(st.semesterAverages[1], 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatScore(st.semesterAverages[2], 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatScore(st.semesterAverages[3], 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatScore(st.semesterAverages[4], 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatScore(st.semesterAverages[5], 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatScore(st.finalAverage, 3)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {confirmDeleteId === st.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteConfirm(st)}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 rounded hover:bg-rose-700 cursor-pointer"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStudent(st);
                              setIsStudentModalOpen(true);
                            }}
                            aria-label={`Edit ${st.name}`}
                            className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(st.id)}
                            aria-label={`Hapus ${st.name}`}
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isStudentModalOpen && (
        <StudentFormModal
          subjects={cohort.subjects}
          initialStudent={editingStudent}
          onClose={() => setIsStudentModalOpen(false)}
          onSubmit={handleSubmitStudentModal}
        />
      )}

      {isSubjectModalOpen && (
        <SubjectManagerModal
          subjects={cohort.subjects}
          gradeCountsBySubject={gradeCountsBySubject}
          onClose={() => setIsSubjectModalOpen(false)}
          onAdd={onAddSubject}
          onUpdate={onUpdateSubject}
          onDelete={onDeleteSubject}
          onMerge={onMergeSubjects}
        />
      )}

      {isDriveModalOpen && (
        <GoogleDriveModal
          onClose={() => setIsDriveModalOpen(false)}
          onImportFiles={processLoadedWorkbooks}
        />
      )}
    </div>
  );
}
