import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  fetchPublicPortalMeta,
  lookupStudentPortalEntry,
} from '../services/firestorePortal';
import type { Semester } from '../types/snbp';
import {
  buildStudentLedgerSummary,
  PortalMeta,
  PortalStudentEntry,
} from '../utils/portal';
import { formatScore } from '../utils/ranking';
import { downloadStudentLedgerPdf } from '../utils/studentPdf';

interface StudentPortalViewProps {
  portalCode: string;
  onGoToOperator: () => void;
}

const SEMESTERS: Semester[] = [1, 2, 3, 4, 5];

export function StudentPortalView({
  portalCode,
  onGoToOperator,
}: StudentPortalViewProps) {
  const [meta, setMeta] = useState<PortalMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [nisn, setNisn] = useState('');
  const [nis, setNis] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [entry, setEntry] = useState<PortalStudentEntry | null>(null);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadMeta = async () => {
      setMetaLoading(true);
      setMetaError(null);
      try {
        const result = await fetchPublicPortalMeta(portalCode);
        if (!active) return;
        setMeta(result);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.includes('permission-denied') ||
          msg.includes('Missing or insufficient permissions')
        ) {
          setMeta(null);
        } else {
          setMetaError('Tidak dapat memuat informasi portal saat ini. Coba beberapa saat lagi.');
        }
      } finally {
        if (active) setMetaLoading(false);
      }
    };
    loadMeta();
    return () => {
      active = false;
    };
  }, [portalCode]);

  const ledgerSummary = useMemo(() => {
    if (!meta || !entry) return null;
    return buildStudentLedgerSummary(entry.grades, meta.subjects);
  }, [meta, entry]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setPdfMessage(null);

    const cleanNisn = nisn.trim();
    const cleanNis = nis.trim();
    if (!cleanNisn || !cleanNis) {
      setLookupError('NISN dan NIS wajib diisi lengkap.');
      return;
    }

    setSearching(true);
    try {
      const found = await lookupStudentPortalEntry(portalCode, cleanNisn, cleanNis);
      if (!found) {
        setLookupError(
          'Data tidak ditemukan. Pastikan NISN dan NIS sudah benar serta sesuai data sekolah.',
        );
        return;
      }
      setEntry(found);
    } catch (err) {
      setLookupError(
        err instanceof Error
          ? err.message
          : 'Gagal mencari data nilai rapor. Silakan coba lagi.',
      );
    } finally {
      setSearching(false);
    }
  };

  const handleResetLookup = () => {
    setEntry(null);
    setNisn('');
    setNis('');
    setLookupError(null);
    setPdfMessage(null);
  };

  const handleDownloadPdf = () => {
    if (!meta || !entry) return;
    const filename = downloadStudentLedgerPdf(meta, entry);
    setPdfMessage(`Bukti leger berhasil diunduh (${filename}).`);
  };

  if (metaLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900">
        <div className="bg-white border border-slate-200 rounded-2xl px-8 py-8 flex flex-col items-center gap-3 text-center max-w-sm w-full shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-blue-900 text-white flex items-center justify-center">
            <GraduationCap className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Loader2 className="w-4 h-4 animate-spin text-blue-900" aria-hidden="true" />
            <span>Memuat Portal Cek Leger...</span>
          </div>
          <p className="text-xs text-slate-500">
            Menghubungkan ke data verifikasi nilai sekolah.
          </p>
        </div>
      </div>
    );
  }

  if (metaError || !meta) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-bold text-slate-900">
              Portal Tidak Ditemukan
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {metaError ??
                'Tautan portal cek leger tidak valid atau sudah dinonaktifkan oleh operator sekolah. Silakan minta tautan terbaru dari sekolah Anda.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToOperator}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Kembali ke Login Operator</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-900">
                Portal Cek Leger Nilai Siswa
              </div>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {meta.schoolName}
              </h1>
              <p className="text-xs text-slate-500 truncate">
                {meta.npsn ? `NPSN ${meta.npsn} · ` : ''}
                Kurikulum Merdeka · TA {meta.academicYear}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Closed State */}
        {!meta.isOpen ? (
          <section className="bg-white border border-amber-200 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-4 shadow-xs">
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Portal Sedang Ditutup
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Portal Cek Leger sedang ditutup oleh operator sekolah. Silakan coba
                kembali sesuai jadwal yang diinformasikan sekolah.
              </p>
            </div>
            {meta.note && (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 text-left leading-relaxed">
                {meta.note}
              </div>
            )}
          </section>
        ) : !entry || !ledgerSummary ? (
          /* Lookup Form */
          <section className="max-w-lg mx-auto space-y-5">
            {meta.note && (
              <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 text-xs sm:text-sm text-blue-950 leading-relaxed">
                {meta.note}
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Verifikasi Nilai Rapor Semester 1–5
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Masukkan <strong>NISN</strong> dan <strong>NIS</strong> Anda untuk
                  melihat leger nilai rapor pribadi.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="lookup-nisn"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    NISN (Nomor Induk Siswa Nasional)
                  </label>
                  <input
                    id="lookup-nisn"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    placeholder="Contoh: 0081234567"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="lookup-nis"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    NIS (Nomor Induk Sekolah)
                  </label>
                  <input
                    id="lookup-nis"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                    placeholder="Masukkan NIS sesuai kartu pelajar / rapor"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    required
                  />
                </div>

                {lookupError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{lookupError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={searching}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {searching ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Mencari Data...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" aria-hidden="true" />
                      <span>Cek Leger Nilai Saya</span>
                    </>
                  )}
                </button>
              </form>

              <div className="flex items-start gap-2 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                <EyeOff className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                <span>
                  Portal ini hanya menampilkan nilai rapor pribadi untuk keperluan
                  verifikasi. Peringkat dan status eligible tidak ditampilkan.
                </span>
              </div>
            </div>
          </section>
        ) : (
          /* Student Personal Ledger Result */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleResetLookup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Cek Siswa Lain</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh Bukti Leger (PDF)</span>
              </button>
            </div>

            {pdfMessage && (
              <div
                role="status"
                className="px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs sm:text-sm text-emerald-900"
              >
                {pdfMessage}
              </div>
            )}

            {/* Student Identity Card */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      {entry.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        Kelas: <strong className="text-slate-900">{entry.className}</strong>
                      </span>
                      <span className="font-mono">
                        NISN: <strong className="text-slate-900">{entry.nisn}</strong>
                      </span>
                      <span className="font-mono">
                        NIS: <strong className="text-slate-900">{entry.nis}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {ledgerSummary.missingPriorSemesters.length > 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Nilai{' '}
                    <strong>
                      {ledgerSummary.missingPriorSemesters
                        .map((s) => `Sem ${s}`)
                        .join(', ')}
                    </strong>{' '}
                    belum tercatat pada data sekolah. Segera lapor ke Wali Kelas atau
                    Operator untuk pengecekan rapor.
                  </span>
                </div>
              )}

              {/* Compact Semester Average Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {SEMESTERS.map((sem) => {
                  const avg = ledgerSummary.semesterAverages[sem];
                  return (
                    <div
                      key={sem}
                      className={`rounded-xl border p-3 text-center ${
                        avg === null
                          ? 'bg-slate-50 border-dashed border-slate-300'
                          : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-slate-500">
                        Semester {sem}
                      </div>
                      <div className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900">
                        {avg !== null ? formatScore(avg, 2) : '-'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Per-Subject Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-blue-900 text-white text-xs">
                      <th className="py-2.5 px-3 text-left font-semibold">Mata Pelajaran</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold w-16">S1</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold w-16">S2</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold w-16">S3</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold w-16">S4</th>
                      <th className="py-2.5 px-2.5 text-right font-semibold w-16">S5</th>
                      <th className="py-2.5 px-3 text-right font-semibold w-20">Rerata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {ledgerSummary.rows.map((row) => (
                      <tr key={row.subjectId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {row.name}
                        </td>
                        {SEMESTERS.map((sem) => (
                          <td
                            key={sem}
                            className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700"
                          >
                            {row.scores[sem] !== null
                              ? formatScore(row.scores[sem]!, 1)
                              : '-'}
                          </td>
                        ))}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {row.average !== null ? formatScore(row.average, 2) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t border-slate-300 font-bold text-slate-900">
                      <td className="py-3 px-3 text-xs sm:text-sm" colSpan={3}>
                        Total Nilai:{' '}
                        <span className="font-mono tabular-nums">
                          {formatScore(ledgerSummary.totalScore, 1)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-xs sm:text-sm" colSpan={4}>
                        Rata-rata Akhir:{' '}
                        <span className="font-mono tabular-nums text-blue-900">
                          {formatScore(ledgerSummary.finalAverage, 3)}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="flex items-start gap-2 pt-1 text-xs text-slate-500">
                <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                <span>
                  Halaman ini hanya menampilkan rincian nilai rapor pribadi Anda.
                  Peringkat dan status eligible SNBP tidak ditampilkan pada portal siswa.
                </span>
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="py-5 px-4 text-center border-t border-slate-200 bg-white">
        <button
          type="button"
          onClick={onGoToOperator}
          className="text-xs font-medium text-slate-500 hover:text-blue-900 cursor-pointer"
        >
          Login Operator Sekolah
        </button>
      </footer>
    </div>
  );
}
