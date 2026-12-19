import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  RefreshCw,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  deleteStudentPortal,
  fetchOperatorPortal,
  publishStudentPortal,
  updatePortalMetaStatus,
} from '../services/firestorePortal';
import type { CohortResponse } from '../types/snbp';
import type { PortalMeta } from '../utils/portal';

interface PortalManagerViewProps {
  cohort: CohortResponse;
}

type ConfirmAction = 'rotate' | 'delete' | null;

function formatPublishedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}

function isPrivatePreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-') ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

function buildShareUrl(portalCode: string, customBaseUrl?: string): string {
  const encodedCode = encodeURIComponent(portalCode);
  const trimmedCustom = (customBaseUrl ?? '').trim();
  if (trimmedCustom) {
    try {
      const normalized = trimmedCustom.startsWith('http://') || trimmedCustom.startsWith('https://')
        ? trimmedCustom
        : `https://${trimmedCustom}`;
      const parsed = new URL(normalized);
      return `${parsed.origin}${parsed.pathname}?portal=${encodedCode}`;
    } catch {
      // Fallback to current origin if custom URL is incomplete while typing
    }
  }
  if (typeof window === 'undefined') return `?portal=${encodedCode}`;
  return `${window.location.origin}${window.location.pathname}?portal=${encodedCode}`;
}

export function PortalManagerView({ cohort }: PortalManagerViewProps) {
  const [portal, setPortal] = useState<PortalMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isOpenDraft, setIsOpenDraft] = useState(true);
  const [noteDraft, setNoteDraft] = useState(
    'Silakan periksa kesesuaian nilai rapor Semester 1–5 Anda. Jika ada ketidaksesuaian, segera hubungi Wali Kelas atau Operator Sekolah.',
  );

  const [busyAction, setBusyAction] = useState<
    'publish' | 'save-meta' | 'toggle' | 'rotate' | 'delete' | null
  >(null);
  const [customPublicUrl, setCustomPublicUrl] = useState('');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const onPrivatePreview = useMemo(() => isPrivatePreviewHost(), []);

  const studentStats = useMemo(() => {
    let valid = 0;
    let skippedNoNis = 0;
    let skippedIncompleteIdentity = 0;
    for (const st of cohort.rankedStudents) {
      const nisn = st.nisn?.trim() ?? '';
      const nis = st.nis?.trim() ?? '';
      const name = st.name?.trim() ?? '';
      const className = st.className?.trim() ?? '';
      if (!nisn || !name || !className) {
        skippedIncompleteIdentity += 1;
        continue;
      }
      if (!nis) {
        skippedNoNis += 1;
        continue;
      }
      valid += 1;
    }
    return {
      total: cohort.rankedStudents.length,
      valid,
      skippedNoNis,
      skippedIncompleteIdentity,
    };
  }, [cohort.rankedStudents]);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchOperatorPortal();
      setPortal(data);
      if (data) {
        setIsOpenDraft(data.isOpen);
        setNoteDraft(data.note);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat status portal siswa dari database.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const shareUrl = useMemo(() => {
    return portal ? buildShareUrl(portal.portalCode, customPublicUrl) : '';
  }, [portal, customPublicUrl]);

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Tidak dapat menyalin tautan otomatis. Silakan blok dan salin tautan secara manual.',
      });
    }
  };

  const handlePublish = async () => {
    setFeedback(null);
    setConfirmAction(null);
    if (studentStats.valid === 0) {
      setFeedback({
        type: 'warning',
        text: 'Belum ada siswa dengan NISN dan NIS lengkap untuk dipublikasikan ke portal.',
      });
      return;
    }

    setBusyAction('publish');
    try {
      const res = await publishStudentPortal(cohort, {
        portalCode: portal?.portalCode,
        isOpen: isOpenDraft,
        note: noteDraft,
      });
      setPortal(res.portal);
      setIsOpenDraft(res.portal.isOpen);
      setNoteDraft(res.portal.note);
      const extraNote =
        res.skippedNoNis > 0
          ? ` ${res.skippedNoNis} siswa dilewati karena kolom NIS masih kosong.`
          : '';
      setFeedback({
        type: res.skippedNoNis > 0 ? 'warning' : 'success',
        text: `${res.publishedCount} siswa berhasil dipublikasikan ke Portal Cek Leger.${extraNote}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memublikasikan data ke portal siswa.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleStatus = async () => {
    if (!portal) return;
    const nextOpen = !portal.isOpen;
    setFeedback(null);
    setBusyAction('toggle');
    try {
      await updatePortalMetaStatus(portal.portalCode, nextOpen, noteDraft);
      setPortal({
        ...portal,
        isOpen: nextOpen,
        note: noteDraft.trim().slice(0, 300),
        updatedAt: new Date().toISOString(),
      });
      setIsOpenDraft(nextOpen);
      setFeedback({
        type: 'success',
        text: nextOpen
          ? 'Portal cek leger siswa sekarang DIBUKA dan dapat diakses melalui tautan.'
          : 'Portal cek leger siswa sekarang DITUTUP sementara. Siswa tidak dapat membuka nilai rapor.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Gagal mengubah status buka/tutup portal.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveMeta = async () => {
    if (!portal) return;
    setFeedback(null);
    setBusyAction('save-meta');
    try {
      await updatePortalMetaStatus(portal.portalCode, isOpenDraft, noteDraft);
      setPortal({
        ...portal,
        isOpen: isOpenDraft,
        note: noteDraft.trim().slice(0, 300),
        updatedAt: new Date().toISOString(),
      });
      setFeedback({
        type: 'success',
        text: 'Catatan pengumuman dan status portal berhasil diperbarui.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Gagal menyimpan catatan portal.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotateCode = async () => {
    if (!portal) return;
    setFeedback(null);
    setBusyAction('rotate');
    try {
      const oldCode = portal.portalCode;
      const res = await publishStudentPortal(cohort, {
        isOpen: isOpenDraft,
        note: noteDraft,
      });
      await deleteStudentPortal(oldCode);
      setPortal(res.portal);
      setIsOpenDraft(res.portal.isOpen);
      setNoteDraft(res.portal.note);
      setConfirmAction(null);
      setFeedback({
        type: 'success',
        text: `Kode tautan baru berhasil dibuat. Tautan lama sudah tidak berlaku (${res.publishedCount} siswa aktif).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Gagal mengganti kode tautan portal.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePortal = async () => {
    if (!portal) return;
    setFeedback(null);
    setBusyAction('delete');
    try {
      await deleteStudentPortal(portal.portalCode);
      setPortal(null);
      setConfirmAction(null);
      setFeedback({
        type: 'success',
        text: 'Portal siswa dan seluruh salinan publik berhasil dihapus.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus portal siswa.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 max-w-4xl">
        <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 max-w-2xl space-y-3">
        <h2 className="text-base font-bold text-rose-900">
          Gagal Memuat Portal Siswa
        </h2>
        <p className="text-sm text-rose-700">{loadError}</p>
        <button
          type="button"
          onClick={loadPortal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Muat Ulang</span>
        </button>
      </div>
    );
  }

  const isBusy = busyAction !== null;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Privacy & Security Guarantee Banner */}
      <section className="bg-blue-50/70 border border-blue-200 rounded-xl p-5 flex flex-col sm:flex-row gap-4 items-start">
        <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
          <EyeOff className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 text-sm text-slate-800">
          <h2 className="font-bold text-slate-900">
            Privasi Terjaga: Peringkat &amp; Status Eligible Disembunyikan
          </h2>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            Peringkat &amp; status eligible otomatis disembunyikan — siswa hanya melihat
            nilai rapor pribadinya melalui verifikasi ganda{' '}
            <strong className="font-semibold text-slate-900">NISN + NIS</strong> tanpa
            perlu login akun Google.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-xs text-blue-900">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Tidak bisa melihat daftar / nilai siswa lain
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Tutup portal kapan saja dari halaman ini
            </span>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Readiness Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Siswa di Leger</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {studentStats.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Siap Dipublikasikan</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-700">
            {studentStats.valid}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Memiliki NISN &amp; NIS lengkap
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Dilewati (NIS Kosong)</div>
          <div
            className={`mt-1 font-mono tabular-nums text-2xl font-bold ${
              studentStats.skippedNoNis > 0 ? 'text-amber-600' : 'text-slate-400'
            }`}
          >
            {studentStats.skippedNoNis}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Lengkapi kolom NIS di menu Input
          </div>
        </div>
      </section>

      {studentStats.skippedNoNis > 0 && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-xs sm:text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Terdapat <strong>{studentStats.skippedNoNis} siswa</strong> yang belum memiliki
            nomor <strong>NIS</strong>. Siswa tersebut akan dilewati saat publikasi agar
            keamanan verifikasi ganda tetap terjaga. Lengkapi NIS di menu{' '}
            <strong>Input &amp; Data Leger</strong> lalu perbarui data portal.
          </span>
        </div>
      )}

      {/* Active Portal Status & Shareable Link */}
      {portal && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-blue-900 shrink-0" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">
                  Tautan Portal Cek Leger Siswa
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    portal.isOpen
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {portal.isOpen ? 'Dibuka' : 'Ditutup'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Terakhir diperbarui: {formatPublishedTime(portal.updatedAt)} ·{' '}
                <strong className="font-semibold text-slate-700">
                  {portal.publishedCount} siswa
                </strong>{' '}
                tersedia di portal
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleStatus}
              disabled={isBusy}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                portal.isOpen
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
              }`}
            >
              {busyAction === 'toggle' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : portal.isOpen ? (
                <Lock className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Unlock className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{portal.isOpen ? 'Tutup Portal' : 'Buka Portal'}</span>
            </button>
          </div>

          {onPrivatePreview && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 text-xs sm:text-sm text-amber-950"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
              <div className="space-y-1.5">
                <p className="font-semibold text-amber-900">
                  Anda sedang membuka mode pratinjau privat — tautan di bawah belum bisa dibuka siswa (error 403).
                </p>
                <p className="text-xs text-amber-900/90 leading-relaxed">
                  <strong>Publish / publikasikan aplikasi</strong> terlebih dahulu agar mendapat alamat publik, lalu buka aplikasi dari alamat publik tersebut untuk menyalin tautan portal siswa — atau tempel alamat publik aplikasi pada kolom di bawah.
                </p>
              </div>
            </div>
          )}

          {onPrivatePreview && (
            <div className="space-y-1.5">
              <label
                htmlFor="portal-public-origin"
                className="block text-xs font-semibold text-slate-700"
              >
                Alamat Publik Aplikasi Hasil Publish (opsional)
              </label>
              <input
                id="portal-public-origin"
                type="url"
                value={customPublicUrl}
                onChange={(e) => setCustomPublicUrl(e.target.value)}
                placeholder="Contoh: https://sieligible-sekolah.web.app"
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-blue-700"
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="portal-share-url"
                className="block text-xs font-semibold text-slate-700"
              >
                Tautan untuk Dibagikan ke Siswa / Grup Kelas
              </label>
              <span className="font-mono text-[11px] text-slate-500">
                Kode Portal: <strong className="text-slate-800">{portal.portalCode}</strong>
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="portal-share-url"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-blue-700"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700">Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Salin Tautan</span>
                    </>
                  )}
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  <span>Buka Portal</span>
                </a>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Bagikan tautan ini bersama imbauan agar siswa menyiapkan NISN dan NIS mereka.
            </p>
          </div>
        </section>
      )}

      {/* Publish & Announcement Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {portal ? 'Perbarui Data & Pengumuman Portal' : 'Aktifkan Portal Cek Leger Siswa'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Setiap kali nilai rapor diubah di menu Input &amp; Data Leger, klik tombol
            publikasi ulang agar perubahan tampil di portal siswa.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="portal-note"
              className="block text-xs font-semibold text-slate-700"
            >
              Catatan / Pengumuman untuk Siswa (opsional)
            </label>
            <span className="font-mono text-[11px] text-slate-400">
              {noteDraft.length}/300
            </span>
          </div>
          <textarea
            id="portal-note"
            rows={3}
            maxLength={300}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Contoh: Batas konfirmasi perbaikan nilai rapor sampai Jumat pukul 15.00 WIB melalui Wali Kelas."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          />
        </div>

        {!portal && (
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isOpenDraft}
              onChange={(e) => setIsOpenDraft(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
            />
            <span>Langsung buka akses portal setelah data dipublikasikan</span>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handlePublish}
            disabled={isBusy || studentStats.valid === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {busyAction === 'publish' ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Globe className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {busyAction === 'publish'
                ? 'Memublikasikan...'
                : portal
                  ? 'Perbarui Data Portal'
                  : 'Publikasikan Data ke Portal'}
            </span>
          </button>

          {portal && (
            <button
              type="button"
              onClick={handleSaveMeta}
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {busyAction === 'save-meta' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Simpan Catatan Saja</span>
            </button>
          )}
        </div>
      </section>

      {/* Link Rotation & Deletion Controls */}
      {portal && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Keamanan &amp; Kelola Tautan</h2>
            <p className="text-xs text-slate-500 mt-1">
              Jika tautan tersebar ke luar lingkungan sekolah, Anda dapat membuat kode
              tautan baru atau menghapus portal sepenuhnya. Data induk siswa di menu Input
              tetap aman.
            </p>
          </div>

          {confirmAction === null ? (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setConfirmAction('rotate')}
                disabled={isBusy}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
                <span>Ganti Kode Tautan Baru</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction('delete')}
                disabled={isBusy}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Hapus Portal</span>
              </button>
            </div>
          ) : (
            <div
              className={`p-4 rounded-xl border space-y-3 ${
                confirmAction === 'delete'
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <p
                className={`text-xs sm:text-sm font-medium ${
                  confirmAction === 'delete' ? 'text-rose-900' : 'text-amber-900'
                }`}
              >
                {confirmAction === 'delete'
                  ? 'Hapus portal cek leger beserta seluruh data publiknya? Tautan yang sudah dibagikan tidak akan bisa diakses lagi.'
                  : 'Buat kode tautan baru? Tautan lama akan langsung dinonaktifkan dan Anda perlu membagikan tautan yang baru ke siswa.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={
                    confirmAction === 'delete' ? handleDeletePortal : handleRotateCode
                  }
                  disabled={isBusy}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer ${
                    confirmAction === 'delete'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-amber-700 hover:bg-amber-800'
                  }`}
                >
                  {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {confirmAction === 'delete'
                      ? 'Ya, Hapus Portal'
                      : 'Ya, Ganti Tautan Baru'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  disabled={isBusy}
                  className="px-4 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
