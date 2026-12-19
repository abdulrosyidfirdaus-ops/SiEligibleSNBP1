import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FileSpreadsheet,
  Info,
  Printer,
  RotateCcw,
  Scale,
  Search,
  UserMinus,
} from 'lucide-react';
import type { CohortResponse, EligibleStatus, RankedStudent } from '../types/snbp';
import { exportRankingWorkbook } from '../utils/excel';
import { formatScore } from '../utils/ranking';
import { PrintReportModal } from './PrintReportModal';
import { StatusTag } from './StatusTag';

interface RankingViewProps {
  cohort: CohortResponse;
  onToggleWithdraw: (studentId: number, withdrawn: boolean) => Promise<void>;
}

type SortKey =
  | 'academicRank'
  | 'name'
  | 'className'
  | 'sem1'
  | 'sem2'
  | 'sem3'
  | 'sem4'
  | 'sem5'
  | 'totalScore'
  | 'finalAverage';

export function RankingView({ cohort, onToggleWithdraw }: RankingViewProps) {
  const { rankedStudents, summary, settings } = cohort;
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('academicRank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [openTieId, setOpenTieId] = useState<number | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  const classes = useMemo(() => {
    const set = new Set(rankedStudents.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rankedStudents]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'academicRank' || key === 'name' || key === 'className' ? 'asc' : 'desc');
    }
  };

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rankedStudents.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'ELIGIBLE_ALL') {
          if (s.status !== 'ELIGIBLE' && s.status !== 'ELIGIBLE_PENGGANTI') return false;
        } else if (s.status !== (statusFilter as EligibleStatus)) {
          return false;
        }
      }
      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const getVal = (s: RankedStudent, key: SortKey): number | string => {
      switch (key) {
        case 'academicRank':
          return s.academicRank;
        case 'name':
          return s.name;
        case 'className':
          return s.className;
        case 'sem1':
          return s.semesterAverages[1];
        case 'sem2':
          return s.semesterAverages[2];
        case 'sem3':
          return s.semesterAverages[3];
        case 'sem4':
          return s.semesterAverages[4];
        case 'sem5':
          return s.semesterAverages[5];
        case 'totalScore':
          return s.totalScore;
        case 'finalAverage':
          return s.finalAverage;
      }
    };

    const sorted = [...filtered].sort((a, b) => {
      const va = getVal(a, sortKey);
      const vb = getVal(b, sortKey);
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const diff = Number(va) - Number(vb);
      return sortDir === 'asc' ? diff : -diff;
    });

    return sorted;
  }, [rankedStudents, search, classFilter, statusFilter, sortKey, sortDir]);

  const handleWithdrawClick = async (student: RankedStudent) => {
    setBusyId(student.id);
    try {
      await onToggleWithdraw(student.id, !student.withdrawn);
    } finally {
      setBusyId(null);
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-blue-900" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-blue-900" />
    );
  };

  const tieCount = rankedStudents.filter((s) => s.tieBreaker.hasTie).length;

  return (
    <div className="space-y-5">
      {/* Contextual Quota & Simulation Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
            <span>Pemeringkatan Gabungan Angkatan (Kurikulum Merdeka)</span>
          </div>
          <p className="text-xs text-slate-600">
            Kuota ditetapkan{' '}
            <span className="font-mono font-bold text-blue-900">{summary.quotaCount} siswa</span>{' '}
            ({summary.quotaPercentage}% dari {summary.totalStudents} siswa) ·{' '}
            <span className="font-semibold text-emerald-700">
              {summary.activeEligibleCount} Eligible aktif
            </span>{' '}
            ·{' '}
            <span className="font-semibold text-blue-800">
              {summary.promotedCount} cadangan dipromosikan
            </span>{' '}
            ·{' '}
            <span className="font-semibold text-rose-700">
              {summary.withdrawnCount} mengundurkan diri
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={rankedStudents.length === 0}
            onClick={() => exportRankingWorkbook(rankedStudents, settings, summary)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>Export Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            disabled={rankedStudents.length === 0}
            onClick={() => setShowPrintModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Cetak / Export PDF</span>
          </button>
        </div>
      </div>

      {/* Tie-Breaker Notice if any ties exist */}
      {tieCount > 0 && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
          <Scale className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">
              Deteksi Nilai Seri (Tie-Breaker Aktif pada {tieCount} siswa):
            </span>{' '}
            Apabila Total Nilai sama persis, sistem mengurutkan berdasarkan Rata-rata Akhir lebih tinggi, lalu Rata-rata Semester 5 hingga Semester 1. Klik ikon timbangan pada nama siswa untuk melihat detail penentuan peringkat.
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari berdasarkan nama atau NISN..."
            aria-label="Cari siswa dalam peringkat"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter berdasarkan kelas"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          >
            <option value="ALL">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c} value={c}>
                Kelas {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter berdasarkan status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          >
            <option value="ALL">Semua Status</option>
            <option value="ELIGIBLE_ALL">Semua Eligible (Utama & Pengganti)</option>
            <option value="ELIGIBLE">Eligible Utama</option>
            <option value="ELIGIBLE_PENGGANTI">Eligible (Pengganti)</option>
            <option value="CADANGAN">Cadangan / Tidak Eligible</option>
            <option value="MENGUNDURKAN_DIRI">Mengundurkan Diri</option>
          </select>
        </div>
      </div>

      {/* Main Ranking Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {rankedStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada data siswa di database. Silakan impor file Excel/CSV atau tambahkan siswa secara manual melalui menu Input & Data Leger.
          </div>
        ) : visibleStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Tidak ada siswa yang sesuai dengan kriteria pencarian atau filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-2">
                    <button
                      type="button"
                      onClick={() => handleSort('academicRank')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      <span>Peringkat</span>
                      {renderSortIcon('academicRank')}
                    </button>
                  </th>
                  <th className="py-3 px-2.5">
                    <button
                      type="button"
                      onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      <span>Siswa & NISN</span>
                      {renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-3 px-2">
                    <button
                      type="button"
                      onClick={() => handleSort('className')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      <span>Kelas</span>
                      {renderSortIcon('className')}
                    </button>
                  </th>
                  {(['sem1', 'sem2', 'sem3', 'sem4', 'sem5'] as const).map((k, idx) => (
                    <th key={k} className="py-3 px-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort(k)}
                        className="inline-flex items-center justify-end gap-0.5 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                      >
                        <span>S{idx + 1}</span>
                        {renderSortIcon(k)}
                      </button>
                    </th>
                  ))}
                  <th className="py-3 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('totalScore')}
                      className="inline-flex items-center justify-end gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      <span>Total</span>
                      {renderSortIcon('totalScore')}
                    </button>
                  </th>
                  <th className="py-3 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('finalAverage')}
                      className="inline-flex items-center justify-end gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      <span>Rata-rata</span>
                      {renderSortIcon('finalAverage')}
                    </button>
                  </th>
                  <th className="py-3 px-2 whitespace-nowrap">Status</th>
                  <th className="py-3 pl-2 pr-4 text-right whitespace-nowrap">Aksi Simulasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleStudents.map((s) => {
                  const isEligible =
                    s.status === 'ELIGIBLE' || s.status === 'ELIGIBLE_PENGGANTI';
                  const isWithdrawn = s.status === 'MENGUNDURKAN_DIRI';

                  return (
                    <tr
                      key={s.id}
                      className={`transition-colors ${
                        isWithdrawn
                          ? 'bg-rose-50/30 text-slate-500'
                          : s.status === 'ELIGIBLE_PENGGANTI'
                            ? 'bg-blue-50/30 hover:bg-blue-50/60'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums whitespace-nowrap text-xs">
                        {s.activeRank !== null ? (
                          <div className="flex items-center gap-1">
                            <span className="font-bold text-slate-900 text-sm">#{s.activeRank}</span>
                            {s.activeRank !== s.academicRank && (
                              <span
                                className="text-[11px] text-slate-400"
                                title={`Peringkat akademik awal: #${s.academicRank}`}
                              >
                                (#{s.academicRank})
                              </span>
                            )}
                          </div>
                        ) : (
                          <span
                            className="text-xs text-rose-600 line-through"
                            title={`Peringkat akademik awal: #${s.academicRank}`}
                          >
                            #{s.academicRank}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-2.5 min-w-[170px]">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-medium text-[13px] leading-snug ${
                              isWithdrawn ? 'line-through text-slate-500' : 'text-slate-900'
                            }`}
                          >
                            {s.name}
                          </span>
                          {s.tieBreaker.hasTie && (
                            <div className="relative shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenTieId((prev) => (prev === s.id ? null : s.id))
                                }
                                title={s.tieBreaker.summary}
                                aria-label={`Info tie-breaker untuk ${s.name}`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-100 rounded hover:bg-amber-200 cursor-pointer"
                              >
                                <Scale className="w-3 h-3" aria-hidden="true" />
                                <Info className="w-3 h-3" aria-hidden="true" />
                              </button>
                              {openTieId === s.id && (
                                <div className="absolute left-0 top-6 z-30 w-72 p-3 bg-slate-900 text-white text-xs rounded-lg shadow-lg">
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <p className="font-semibold">Penentuan Tie-Breaker</p>
                                    <button
                                      type="button"
                                      onClick={() => setOpenTieId(null)}
                                      className="text-slate-400 hover:text-white text-[11px] cursor-pointer"
                                    >
                                      Tutup
                                    </button>
                                  </div>
                                  <p className="text-slate-200 leading-relaxed">
                                    {s.tieBreaker.summary}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {s.nisn}
                          {s.nis ? ` · NIS ${s.nis}` : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-2 text-xs text-slate-600 whitespace-nowrap">
                        {s.className}
                      </td>

                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatScore(s.semesterAverages[1], 2)}
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatScore(s.semesterAverages[2], 2)}
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatScore(s.semesterAverages[3], 2)}
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatScore(s.semesterAverages[4], 2)}
                      </td>
                      <td className="py-2.5 px-1.5 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatScore(s.semesterAverages[5], 2)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[13px] font-bold text-slate-900">
                        {formatScore(s.totalScore, 1)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-xs font-medium text-slate-700">
                        {formatScore(s.finalAverage, 3)}
                      </td>

                      <td className="py-2.5 px-2">
                        <StatusTag status={s.status} />
                      </td>

                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        {isEligible && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleWithdrawClick(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <UserMinus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {busyId === s.id
                                ? 'Memproses...'
                                : 'Tandai Mengundurkan Diri'}
                            </span>
                          </button>
                        )}
                        {isWithdrawn && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleWithdrawClick(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{busyId === s.id ? 'Memproses...' : 'Batalkan'}</span>
                          </button>
                        )}
                        {s.status === 'CADANGAN' && (
                          <span className="text-[11px] text-slate-400">Menunggu kuota</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showPrintModal && (
        <PrintReportModal cohort={cohort} onClose={() => setShowPrintModal(false)} />
      )}
    </div>
  );
}
