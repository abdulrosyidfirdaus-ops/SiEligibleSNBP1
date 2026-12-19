import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, Loader2, Printer, X } from 'lucide-react';
import type { CohortResponse } from '../types/snbp';
import {
  downloadRankingPdf,
  filterReportStudents,
  formatIndonesianDate,
  ReportScope,
} from '../utils/pdfReport';
import { formatScore } from '../utils/ranking';
import {
  computeEligiblePerClass,
  findIncompletePriorSemesterStudents,
  formatSemesterList,
} from '../utils/recap';

interface PrintReportModalProps {
  cohort: CohortResponse;
  onClose: () => void;
}

const STATUS_TEXT: Record<string, string> = {
  ELIGIBLE: 'Eligible',
  ELIGIBLE_PENGGANTI: 'Eligible (Pengganti)',
  CADANGAN: 'Cadangan',
  MENGUNDURKAN_DIRI: 'Mengundurkan Diri',
};

export function PrintReportModal({ cohort, onClose }: PrintReportModalProps) {
  const { settings, summary, rankedStudents } = cohort;
  const [scope, setScope] = useState<ReportScope>('ALL');
  const [downloading, setDownloading] = useState(false);
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.add('printing-report');
    return () => {
      document.body.classList.remove('printing-report');
    };
  }, []);

  const visibleRows = useMemo(
    () => filterReportStudents(rankedStudents, scope),
    [rankedStudents, scope],
  );

  const classRecap = useMemo(
    () => computeEligiblePerClass(rankedStudents),
    [rankedStudents],
  );

  const incompletePrior = useMemo(
    () => findIncompletePriorSemesterStudents(rankedStudents),
    [rankedStudents],
  );

  const todayFormatted = useMemo(() => formatIndonesianDate(), []);

  const accreditationText =
    settings.accreditation === 'MANUAL'
      ? settings.manualMode === 'COUNT'
        ? `Manual (${settings.manualCount} siswa)`
        : `Manual (${settings.manualPercentage}%)`
      : `Akreditasi ${settings.accreditation} (${summary.quotaPercentage}%)`;

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setErrorMsg(null);
    setDownloadedFile(null);
    try {
      // Allow spinner paint before synchronous PDF build for large cohorts (400+ rows).
      await new Promise((resolve) => setTimeout(resolve, 30));
      const filename = downloadRankingPdf(cohort, scope);
      setDownloadedFile(filename);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membuat file PDF. Silakan coba lagi.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleBrowserPrint = () => {
    setErrorMsg(null);
    try {
      window.print();
    } catch {
      setErrorMsg(
        'Dialog cetak browser diblokir. Gunakan tombol Download PDF (.pdf) untuk mengunduh langsung.',
      );
    }
  };

  const modalContent = (
    <div
      className="print-portal-root fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-report-title"
    >
      <div className="print-portal-card bg-white rounded-xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl">
        {/* Modal Toolbar (hidden on print) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 no-print shrink-0">
          <div className="min-w-0">
            <h2 id="print-report-title" className="text-base font-bold text-slate-900">
              Pratinjau & Export PDF Laporan Resmi SNBP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik <strong>Download PDF (.pdf)</strong> untuk mengunduh file PDF siap cetak (A4 Landscape), atau gunakan Cetak Browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Pilih cakupan siswa laporan"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as ReportScope);
                setDownloadedFile(null);
              }}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            >
              <option value="ALL">Semua Siswa ({rankedStudents.length})</option>
              <option value="ELIGIBLE_ONLY">
                Hanya Eligible ({filterReportStudents(rankedStudents, 'ELIGIBLE_ONLY').length})
              </option>
            </select>

            <button
              type="button"
              disabled={downloading || visibleRows.length === 0}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{downloading ? 'Membuat PDF...' : 'Download PDF (.pdf)'}</span>
            </button>

            <button
              type="button"
              disabled={visibleRows.length === 0}
              onClick={handleBrowserPrint}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Cetak Browser</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau laporan"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {(downloadedFile || errorMsg) && (
          <div className="px-6 py-2.5 border-b border-slate-200 no-print shrink-0">
            {downloadedFile && (
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>
                  File PDF <span className="font-mono font-semibold">{downloadedFile}</span> berhasil diunduh.
                </span>
              </div>
            )}
            {errorMsg && (
              <div className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Printable Document Content */}
        <div className="print-portal-body p-8 flex-1 min-h-0 overflow-y-auto text-slate-900">
          {/* Kop Laporan */}
          <header className="text-center border-b-2 border-slate-900 pb-4 mb-5">
            <p className="text-xs font-semibold tracking-wide text-slate-600">
              {scope === 'ELIGIBLE_ONLY'
                ? 'DAFTAR PENETAPAN SISWA ELIGIBLE SELEKSI NASIONAL BERDASARKAN PRESTASI (SNBP)'
                : 'DAFTAR PEMERINGKATAN SISWA ELIGIBLE SELEKSI NASIONAL BERDASARKAN PRESTASI (SNBP)'}
            </p>
            <h1 className="text-xl font-bold text-slate-900 mt-1">
              {settings.schoolName}
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              NPSN: {settings.npsn || '-'} · Kurikulum Merdeka · Tahun Ajaran {settings.academicYear}
            </p>
          </header>

          {/* Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5 text-xs border border-slate-300 rounded-lg p-3.5 bg-slate-50 print:bg-white">
            <div>
              <div className="text-slate-500">Dasar Kuota Sekolah</div>
              <div className="font-semibold text-slate-900 mt-0.5">{accreditationText}</div>
            </div>
            <div>
              <div className="text-slate-500">Total Siswa Angkatan</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {summary.totalStudents} siswa
              </div>
            </div>
            <div>
              <div className="text-slate-500">Kuota Eligible (Pembulatan Atas)</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {summary.quotaCount} siswa
              </div>
            </div>
            <div>
              <div className="text-slate-500">
                {scope === 'ELIGIBLE_ONLY'
                  ? 'Siswa Tercantum'
                  : 'Eligible Aktif / Mengundurkan Diri'}
              </div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {scope === 'ELIGIBLE_ONLY'
                  ? `${visibleRows.length} siswa eligible`
                  : `${summary.activeEligibleCount} aktif / ${summary.withdrawnCount} mundur`}
              </div>
            </div>
          </div>

          {/* Ranked Table */}
          <table className="w-full text-left border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 font-semibold text-slate-800">
                <th className="py-2 px-2 border-r border-slate-300 text-center">Peringkat</th>
                <th className="py-2 px-2 border-r border-slate-300">NISN</th>
                <th className="py-2 px-2 border-r border-slate-300">Nama Siswa</th>
                <th className="py-2 px-2 border-r border-slate-300 text-center">Kelas</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Sem 1</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Sem 2</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Sem 3</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Sem 4</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Sem 5</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Total Nilai</th>
                <th className="py-2 px-2 border-r border-slate-300 text-right">Rata-rata</th>
                <th className="py-2 px-2">Status Penetapan</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((s) => (
                <tr key={s.id} className="border-b border-slate-200">
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center font-mono tabular-nums font-semibold">
                    {s.activeRank ?? `(${s.academicRank})`}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 font-mono tabular-nums">
                    {s.nisn}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 font-medium">
                    {s.name}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                    {s.className}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                    {formatScore(s.semesterAverages[1], 2)}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                    {formatScore(s.semesterAverages[2], 2)}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                    {formatScore(s.semesterAverages[3], 2)}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                    {formatScore(s.semesterAverages[4], 2)}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                    {formatScore(s.semesterAverages[5], 2)}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                    {formatScore(s.totalScore, 1)}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums font-bold">
                    {formatScore(s.finalAverage, 3)}
                  </td>
                  <td className="py-1.5 px-2 font-semibold">
                    {STATUS_TEXT[s.status] ?? s.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Rekap Tambahan: Eligible per Kelas & Sem 5 Incomplete */}
          <div className="mt-6 space-y-5">
            <div className="print-break-inside-avoid">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 mb-2">
                Rekap Jumlah Siswa Eligible per Kelas
              </h2>
              <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 font-semibold text-slate-800">
                    <th className="py-1.5 px-2.5 border-r border-slate-300">Kelas</th>
                    <th className="py-1.5 px-2 border-r border-slate-300 text-right">Total Siswa</th>
                    <th className="py-1.5 px-2 border-r border-slate-300 text-right">Eligible Utama</th>
                    <th className="py-1.5 px-2 border-r border-slate-300 text-right">Pengganti</th>
                    <th className="py-1.5 px-2 border-r border-slate-300 text-right">Total Eligible</th>
                    <th className="py-1.5 px-2 border-r border-slate-300 text-right">Persentase</th>
                    <th className="py-1.5 px-2 border-r border-slate-300 text-right">Cadangan</th>
                    <th className="py-1.5 px-2 text-right">Mengundurkan Diri</th>
                  </tr>
                </thead>
                <tbody>
                  {classRecap.map((row) => (
                    <tr key={row.className} className="border-b border-slate-200">
                      <td className="py-1.5 px-2.5 border-r border-slate-200 font-semibold">
                        {row.className}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                        {row.totalStudents}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                        {row.eligiblePrimaryCount}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                        {row.eligiblePromotedCount}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums font-bold">
                        {row.eligibleCount}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                        {formatScore(row.eligiblePercentage, 1)}%
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums">
                        {row.reserveCount}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                        {row.withdrawnCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-300 font-bold">
                    <td className="py-1.5 px-2.5 border-r border-slate-300">Total Angkatan</td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-right font-mono tabular-nums">
                      {summary.totalStudents}
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-right font-mono tabular-nums">
                      {summary.activeEligibleCount - summary.promotedCount}
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-right font-mono tabular-nums">
                      {summary.promotedCount}
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-right font-mono tabular-nums">
                      {summary.activeEligibleCount}
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-right font-mono tabular-nums">
                      {summary.totalStudents > 0
                        ? `${formatScore((summary.activeEligibleCount / summary.totalStudents) * 100, 1)}%`
                        : '0,0%'}
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-right font-mono tabular-nums">
                      {summary.reserveCount}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                      {summary.withdrawnCount}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="print-break-inside-avoid">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 mb-2">
                Siswa dengan Rata-rata Semester 5 Ada, Semester 1–4 Belum Lengkap ({incompletePrior.length} Siswa)
              </h2>
              {incompletePrior.length === 0 ? (
                <p className="text-xs text-slate-600 border border-slate-300 rounded px-3 py-2 bg-slate-50 print:bg-white">
                  Tidak ada — seluruh siswa yang memiliki nilai rata-rata Semester 5 sudah memiliki nilai rata-rata Semester 1 hingga Semester 4 lengkap.
                </p>
              ) : (
                <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 font-semibold text-slate-800">
                      <th className="py-1.5 px-2 border-r border-slate-300 text-center">Rank</th>
                      <th className="py-1.5 px-2 border-r border-slate-300">NISN</th>
                      <th className="py-1.5 px-2 border-r border-slate-300">Nama Siswa</th>
                      <th className="py-1.5 px-2 border-r border-slate-300 text-center">Kelas</th>
                      <th className="py-1.5 px-2 border-r border-slate-300 text-right">Rerata Sem 5</th>
                      <th className="py-1.5 px-2 border-r border-slate-300">Semester Belum Lengkap</th>
                      <th className="py-1.5 px-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incompletePrior.map(({ student, missingSemesters }) => (
                      <tr key={student.id} className="border-b border-slate-200">
                        <td className="py-1.5 px-2 border-r border-slate-200 text-center font-mono tabular-nums">
                          {student.activeRank ?? `(${student.academicRank})`}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 font-mono tabular-nums">
                          {student.nisn}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 font-medium">
                          {student.name}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                          {student.className}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono tabular-nums font-semibold">
                          {formatScore(student.semesterAverages[5], 2)}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 font-semibold text-amber-800 print:text-slate-900">
                          {formatSemesterList(missingSemesters)}
                        </td>
                        <td className="py-1.5 px-2">
                          {STATUS_TEXT[student.status] ?? student.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Signature Block */}
          <div className="mt-8 flex justify-end print-break-inside-avoid">
            <div className="w-72 text-xs text-slate-900">
              <p>Ditetapkan pada tanggal {todayFormatted}</p>
              <p className="font-semibold mt-0.5">Kepala {settings.schoolName},</p>
              <div className="h-20" />
              <p className="font-bold underline">{settings.principalName || '_________________________'}</p>
              <p className="font-mono mt-0.5">NIP. {settings.principalNip || '-'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
