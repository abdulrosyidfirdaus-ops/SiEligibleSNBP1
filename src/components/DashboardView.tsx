import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, CheckCircle2, Scale, Upload } from 'lucide-react';
import type { CohortResponse } from '../types/snbp';
import { formatScore } from '../utils/ranking';
import {
  computeEligiblePerClass,
  findIncompletePriorSemesterStudents,
  formatSemesterList,
} from '../utils/recap';
import { StatusTag } from './StatusTag';

interface DashboardViewProps {
  cohort: CohortResponse;
  onNavigate: (tab: 'dashboard' | 'input' | 'ranking' | 'settings') => void;
}

const PIE_COLORS: Record<string, string> = {
  ELIGIBLE: '#059669',
  ELIGIBLE_PENGGANTI: '#1D4ED8',
  CADANGAN: '#94A3B8',
  MENGUNDURKAN_DIRI: '#E11D48',
};

export function DashboardView({ cohort, onNavigate }: DashboardViewProps) {
  const { summary, settings, rankedStudents } = cohort;

  const classRecap = useMemo(
    () => computeEligiblePerClass(rankedStudents),
    [rankedStudents],
  );

  const incompletePrior = useMemo(
    () => findIncompletePriorSemesterStudents(rankedStudents),
    [rankedStudents],
  );

  if (summary.totalStudents === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto mt-6">
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          Belum Ada Data Leger Siswa
        </h2>
        <p className="text-sm text-slate-600 mb-6 leading-relaxed">
          Unggah file Excel atau CSV nilai leger Semester 1 hingga Semester 5, atau
          tambahkan data siswa secara manual untuk mulai menghitung pemeringkatan
          eligible SNBP angkatan ini.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('input')}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>Input atau Impor Data Leger</span>
        </button>
      </div>
    );
  }

  const accreditationLabel =
    settings.accreditation === 'MANUAL'
      ? settings.manualMode === 'COUNT'
        ? `Manual (${settings.manualCount} siswa)`
        : `Manual (${settings.manualPercentage}%)`
      : `Akreditasi ${settings.accreditation} (${summary.quotaPercentage}%)`;

  const topFive = rankedStudents.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Unified KPI Metric Strip */}
      <section
        aria-label="Ringkasan Statistik Angkatan"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Siswa Angkatan</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary.totalStudents}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Kurikulum Merdeka · Tanpa pemisahan jurusan
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Kuota Eligible SNBP</div>
          <div className="mt-2 text-2xl font-bold text-blue-900 font-mono tabular-nums">
            {summary.quotaCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {accreditationLabel} · Pembulatan atas
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Eligible Aktif</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {summary.activeEligibleCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary.promotedCount > 0
              ? `Termasuk ${summary.promotedCount} cadangan pengganti`
              : 'Memenuhi 100% kuota sekolah'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Mengundurkan Diri</div>
          <div className="mt-2 text-2xl font-bold text-rose-700 font-mono tabular-nums">
            {summary.withdrawnCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary.reserveCount} siswa pada daftar cadangan
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Rentang Rata-rata Akhir</div>
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-bold text-slate-900">
              {formatScore(summary.highestAverage, 2)}
            </span>
            <span className="text-xs text-slate-400">/</span>
            <span className="text-base font-semibold text-slate-600">
              {formatScore(summary.lowestAverage, 2)}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Tertinggi · Terendah (Rerata {formatScore(summary.cohortAverage, 2)})
          </div>
        </div>
      </section>

      {/* Primary Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* BarChart: Distribusi Nilai Angkatan */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Distribusi Rata-rata Nilai Angkatan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan jumlah seluruh siswa dan siswa berstatus Eligible per rentang nilai
              </p>
            </div>
          </div>
          <div className="h-72 w-full" data-testid="chart-distribution">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.gradeDistribution}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="range"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  formatter={(value) => (
                    <span className="text-slate-700 font-medium">{value}</span>
                  )}
                />
                <Bar
                  dataKey="count"
                  name="Total Siswa"
                  fill="#CBD5E1"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="eligibleCount"
                  name="Siswa Eligible"
                  fill="#1E3A8A"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Pie/Donut Chart: Proporsi Eligible vs Tidak Eligible */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-bold text-slate-900">
              Proporsi Penetapan Kuota SNBP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Komposisi status akhir seluruh siswa kelas XII dalam angkatan
            </p>
          </div>
          <div className="h-72 w-full" data-testid="chart-proportion">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={summary.statusBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="45%"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={2}
                >
                  {summary.statusBreakdown.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={PIE_COLORS[entry.key] ?? '#64748B'}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [`${Number(value ?? 0)} siswa`, 'Jumlah']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  wrapperStyle={{ fontSize: '12px' }}
                  formatter={(value) => (
                    <span className="text-slate-700 font-medium">{value}</span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom Row: Line Chart + Top 5 Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LineChart: Tren Rata-rata Semester 1-5 */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-bold text-slate-900">
              Tren Rata-rata Nilai Semester 1–5
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Perkembangan rerata capaian belajar angkatan tiap semester
            </p>
          </div>
          <div className="h-64 w-full" data-testid="chart-trend">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={summary.semesterTrend}
                margin={{ top: 8, right: 16, left: -10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="semester"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[
                    (dataMin: number) => Math.floor(dataMin - 1),
                    (dataMax: number) => Math.ceil(dataMax + 1),
                  ]}
                  tickFormatter={(v) => Number(v).toFixed(1)}
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [formatScore(Number(value ?? 0), 2), 'Rata-rata']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="average"
                  name="Rata-rata Angkatan"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#059669', strokeWidth: 2, stroke: '#FFFFFF' }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Top 5 Ranked Students */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Peringkat 5 Besar Sementara
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Berdasarkan Total Nilai keseluruhan terbanyak (Semester 1–5)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ranking')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Lihat Semua & Simulasi</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Peringkat</th>
                    <th className="py-2.5 px-3">Nama Siswa</th>
                    <th className="py-2.5 px-3">Kelas</th>
                    <th className="py-2.5 px-3 text-right">Total Nilai</th>
                    <th className="py-2.5 px-3 text-right">Rata-rata Akhir</th>
                    <th className="py-2.5 pl-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {topFive.map((student) => (
                    <tr key={student.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 pr-3 font-mono tabular-nums font-bold text-slate-900">
                        #{student.academicRank}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900">
                          <span>{student.name}</span>
                          {student.tieBreaker.hasTie && (
                            <span
                              title={student.tieBreaker.summary}
                              className="inline-flex items-center text-amber-600"
                            >
                              <Scale className="w-3.5 h-3.5" aria-label="Tie-breaker" />
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {student.nisn}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {student.className}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatScore(student.totalScore, 1)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatScore(student.finalAverage, 3)}
                      </td>
                      <td className="py-3 pl-3">
                        <StatusTag status={student.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Additional Recap Row: Eligible per Kelas & Sem 5 Incomplete Prior Semesters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Eligible per Kelas */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Jumlah Siswa Eligible per Kelas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sebaran siswa eligible utama dan pengganti di {classRecap.length} kelas
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-blue-900 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
              Total {summary.activeEligibleCount} Eligible
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Kelas</th>
                  <th className="py-2.5 px-2 text-right">Siswa</th>
                  <th className="py-2.5 px-2 text-right">Utama</th>
                  <th className="py-2.5 px-2 text-right">Pengganti</th>
                  <th className="py-2.5 px-2 text-right">Eligible</th>
                  <th className="py-2.5 px-3 text-right">Persen</th>
                  <th className="py-2.5 px-2 text-right">Cadangan</th>
                  <th className="py-2.5 px-3 text-right">Mundur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classRecap.map((row) => (
                  <tr key={row.className} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                      {row.className}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600">
                      {row.totalStudents}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                      {row.eligiblePrimaryCount}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-blue-700">
                      {row.eligiblePromotedCount}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {row.eligibleCount}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <div className="w-12 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                          <div
                            className="h-full bg-blue-900 rounded-full"
                            style={{ width: `${Math.min(100, row.eligiblePercentage)}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-slate-700 w-10 text-right">
                          {formatScore(row.eligiblePercentage, 1)}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500">
                      {row.reserveCount}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-600">
                      {row.withdrawnCount}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                  <td className="py-2.5 px-3">Total</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {summary.totalStudents}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {summary.activeEligibleCount - summary.promotedCount}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-blue-800">
                    {summary.promotedCount}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700">
                    {summary.activeEligibleCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {summary.totalStudents > 0
                      ? `${formatScore((summary.activeEligibleCount / summary.totalStudents) * 100, 1)}%`
                      : '0,0%'}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                    {summary.reserveCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                    {summary.withdrawnCount}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Incomplete Prior Semesters Check */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Nilai Sem 5 Ada, Sem 1–4 Belum Lengkap
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Siswa yang sudah memiliki rata-rata Semester 5 tetapi masih ada semester sebelumnya yang kosong
              </p>
            </div>
            <span
              className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg whitespace-nowrap border ${
                incompletePrior.length > 0
                  ? 'text-amber-900 bg-amber-50 border-amber-200'
                  : 'text-emerald-800 bg-emerald-50 border-emerald-200'
              }`}
            >
              {incompletePrior.length} siswa
            </span>
          </div>

          {incompletePrior.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 px-4 bg-emerald-50/60 border border-emerald-200 rounded-lg text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 mb-2" aria-hidden="true" />
              <p className="text-sm font-semibold text-emerald-900">
                Semua Nilai Semester 1–5 Lengkap
              </p>
              <p className="text-xs text-emerald-800 mt-1 max-w-sm">
                Seluruh siswa yang memiliki rata-rata Semester 5 juga sudah memiliki data nilai rata-rata Semester 1 hingga Semester 4.
              </p>
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0 gap-3">
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                <span>
                  Periksa data berikut sebelum menetapkan peringkat akhir, karena total nilai siswa dapat lebih rendah akibat semester yang belum terisi.
                </span>
              </div>

              <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Nama Siswa</th>
                      <th className="py-2 px-2">Kelas</th>
                      <th className="py-2 px-2 text-right">Rerata S5</th>
                      <th className="py-2 px-2">Sem Kosong</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {incompletePrior.map(({ student, missingSemesters }) => (
                      <tr key={student.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">{student.name}</div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            {student.nisn} · #{student.academicRank}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-slate-600 whitespace-nowrap">
                          {student.className}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatScore(student.semesterAverages[5], 2)}
                        </td>
                        <td className="py-2 px-2 font-semibold text-amber-800 whitespace-nowrap">
                          {formatSemesterList(missingSemesters)}
                        </td>
                        <td className="py-2 px-3">
                          <StatusTag status={student.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('input')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:text-blue-700 cursor-pointer"
                >
                  <span>Lengkapi Data di Menu Input & Leger</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
