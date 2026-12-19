import { useMemo, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import type { Accreditation, CohortResponse, ManualQuotaMode } from '../types/snbp';
import { calculateQuota } from '../utils/ranking';

interface SettingsViewProps {
  cohort: CohortResponse;
  onSaveSettings: (payload: {
    schoolName: string;
    npsn: string;
    academicYear: string;
    principalName: string;
    principalNip: string;
    accreditation: Accreditation;
    manualMode: ManualQuotaMode;
    manualPercentage: number;
    manualCount: number;
  }) => Promise<void>;
}

const ACCREDITATION_OPTIONS: Array<{
  value: Accreditation;
  title: string;
  desc: string;
  badge: string;
}> = [
  {
    value: 'A',
    title: 'Akreditasi A',
    desc: 'Kuota 40% terbaik di sekolah sesuai ketentuan SNBP',
    badge: '40%',
  },
  {
    value: 'B',
    title: 'Akreditasi B',
    desc: 'Kuota 25% terbaik di sekolah sesuai ketentuan SNBP',
    badge: '25%',
  },
  {
    value: 'C',
    title: 'Akreditasi C / Lainnya',
    desc: 'Kuota 5% terbaik di sekolah sesuai ketentuan SNBP',
    badge: '5%',
  },
  {
    value: 'MANUAL',
    title: 'Kuota Manual',
    desc: 'Atur persentase khusus atau jumlah pasti siswa eligible',
    badge: 'Custom',
  },
];

export function SettingsView({ cohort, onSaveSettings }: SettingsViewProps) {
  const { settings, summary } = cohort;

  const [schoolName, setSchoolName] = useState(settings.schoolName);
  const [npsn, setNpsn] = useState(settings.npsn);
  const [academicYear, setAcademicYear] = useState(settings.academicYear);
  const [principalName, setPrincipalName] = useState(settings.principalName);
  const [principalNip, setPrincipalNip] = useState(settings.principalNip);
  const [accreditation, setAccreditation] = useState<Accreditation>(settings.accreditation);
  const [manualMode, setManualMode] = useState<ManualQuotaMode>(settings.manualMode);
  const [manualPercentage, setManualPercentage] = useState<string>(
    String(settings.manualPercentage),
  );
  const [manualCount, setManualCount] = useState<string>(String(settings.manualCount));

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const previewQuota = useMemo(() => {
    return calculateQuota(summary.totalStudents, {
      accreditation,
      manualMode,
      manualPercentage: Number(manualPercentage) || 0,
      manualCount: Number(manualCount) || 0,
    });
  }, [summary.totalStudents, accreditation, manualMode, manualPercentage, manualCount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!schoolName.trim() || !academicYear.trim()) {
      setFeedback({ type: 'error', text: 'Nama Sekolah dan Tahun Ajaran wajib diisi.' });
      return;
    }

    setSaving(true);
    try {
      await onSaveSettings({
        schoolName: schoolName.trim(),
        npsn: npsn.trim(),
        academicYear: academicYear.trim(),
        principalName: principalName.trim(),
        principalNip: principalNip.trim(),
        accreditation,
        manualMode,
        manualPercentage: Math.max(0, Math.min(100, Number(manualPercentage) || 0)),
        manualCount: Math.max(0, Math.round(Number(manualCount) || 0)),
      });
      setFeedback({
        type: 'success',
        text: 'Pengaturan kuota dan identitas sekolah berhasil disimpan ke database.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Quota Configuration */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Konfigurasi Akreditasi & Kuota Eligible SNBP
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Jika hasil perkalian persentase bernilai desimal, kuota dibulatkan ke atas sesuai aturan resmi SNBP.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {ACCREDITATION_OPTIONS.map((opt) => {
            const active = accreditation === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setAccreditation(opt.value)}
                aria-pressed={active}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50/70 border-blue-800 ring-1 ring-blue-800'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-sm font-bold text-slate-900">{opt.title}</span>
                  <span
                    className={`font-mono text-xs font-bold ${
                      active ? 'text-blue-900' : 'text-slate-500'
                    }`}
                  >
                    {opt.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {accreditation === 'MANUAL' && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-700">Metode Kuota Manual:</span>
              <div className="inline-flex p-1 bg-white border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setManualMode('PERCENT')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    manualMode === 'PERCENT'
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Persentase Custom (%)
                </button>
                <button
                  type="button"
                  onClick={() => setManualMode('COUNT')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    manualMode === 'COUNT'
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Jumlah Pasti Siswa
                </button>
              </div>
            </div>

            {manualMode === 'PERCENT' ? (
              <div className="max-w-xs">
                <label
                  htmlFor="manual-pct-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Persentase Kuota (%)
                </label>
                <input
                  id="manual-pct-input"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={manualPercentage}
                  onChange={(e) => setManualPercentage(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            ) : (
              <div className="max-w-xs">
                <label
                  htmlFor="manual-count-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Jumlah Pasti Siswa Eligible
                </label>
                <input
                  id="manual-count-input"
                  type="number"
                  min={0}
                  max={Math.max(1, summary.totalStudents)}
                  step="1"
                  value={manualCount}
                  onChange={(e) => setManualCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            )}
          </div>
        )}

        {/* Live Calculation Preview */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 bg-blue-50/60 border border-blue-200 rounded-xl text-xs">
          <div className="text-slate-700">
            Simulasi hasil kuota untuk{' '}
            <span className="font-mono font-bold text-slate-900">
              {summary.totalStudents} siswa
            </span>{' '}
            saat ini ({previewQuota.quotaPercentage}%):
          </div>
          <div className="font-mono tabular-nums text-base font-bold text-blue-900">
            {previewQuota.quotaCount} Siswa Eligible
          </div>
        </div>
      </section>

      {/* School Metadata for Official PDF Report */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Identitas Sekolah & Penandatangan Laporan
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Informasi ini digunakan pada kop laporan resmi dan area tanda tangan Kepala Sekolah saat cetak PDF
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="school-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Satuan Pendidikan / Sekolah
            </label>
            <input
              id="school-name"
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              required
            />
          </div>

          <div>
            <label htmlFor="school-npsn" className="block text-xs font-semibold text-slate-700 mb-1.5">
              NPSN
            </label>
            <input
              id="school-npsn"
              type="text"
              value={npsn}
              onChange={(e) => setNpsn(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label htmlFor="academic-year" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Tahun Ajaran
            </label>
            <input
              id="academic-year"
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2025/2026"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              required
            />
          </div>

          <div>
            <label htmlFor="principal-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Kepala Sekolah
            </label>
            <input
              id="principal-name"
              type="text"
              value={principalName}
              onChange={(e) => setPrincipalName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="sm:col-span-2 max-w-md">
            <label htmlFor="principal-nip" className="block text-xs font-semibold text-slate-700 mb-1.5">
              NIP Kepala Sekolah
            </label>
            <input
              id="principal-nip"
              type="text"
              value={principalNip}
              onChange={(e) => setPrincipalNip(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" aria-hidden="true" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
        </button>
      </div>
    </form>
  );
}
