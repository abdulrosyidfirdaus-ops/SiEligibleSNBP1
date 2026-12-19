import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Award,
  CloudCheck,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { InputLedgerView } from './components/InputLedgerView';
import { PortalManagerView } from './components/PortalManagerView';
import { RankingView } from './components/RankingView';
import { SettingsView } from './components/SettingsView';
import { StudentPortalView } from './components/StudentPortalView';
import {
  bulkImportStudents,
  clearAllStudents,
  createStudent,
  createSubject,
  deleteStudent,
  deleteSubject,
  fetchCohort,
  mergeSubjects,
  toggleStudentWithdraw,
  updateSettings,
  updateStudent,
  updateSubject,
} from './services/api';
import { resetWorkspaceCache } from './services/firestoreCohort';
import type { FirestoreErrorInfo } from './services/firestoreError';
import {
  logout,
  signInWithGoogleAccount,
  subscribeAppAuth,
} from './services/googleDriveAuth';
import type {
  Accreditation,
  CohortResponse,
  GradeRecord,
  ManualQuotaMode,
} from './types/snbp';

type NavTab = 'dashboard' | 'input' | 'ranking' | 'portal' | 'settings';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  title: string;
  subtitle: string;
  Icon: typeof LayoutDashboard;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Dashboard Ringkasan Angkatan',
    subtitle: 'Statistik kuota eligible, distribusi nilai, dan perkembangan Semester 1–5',
    Icon: LayoutDashboard,
  },
  {
    id: 'input',
    label: 'Input & Data Leger',
    title: 'Input & Pengelolaan Data Leger',
    subtitle: 'Impor Excel/CSV atau kelola nilai rapor Semester 1–5 secara manual',
    Icon: FileSpreadsheet,
  },
  {
    id: 'ranking',
    label: 'Peringkat & Simulasi',
    title: 'Pemeringkatan & Simulasi Pengunduran Diri',
    subtitle: 'Peringkat gabungan Kurikulum Merdeka, tie-breaker berjenjang, dan promosi cadangan',
    Icon: Award,
  },
  {
    id: 'portal',
    label: 'Portal Siswa',
    title: 'Portal Cek Leger Siswa',
    subtitle: 'Tautan publik verifikasi nilai rapor via NISN + NIS (tanpa peringkat & status eligible)',
    Icon: Globe,
  },
  {
    id: 'settings',
    label: 'Pengaturan Kuota',
    title: 'Pengaturan Kuota & Identitas Sekolah',
    subtitle: 'Konfigurasi akreditasi SNBP, kuota manual, dan data kop laporan resmi',
    Icon: SlidersHorizontal,
  },
];

function formatDatabaseError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      const inner = parsed.error;
      if (
        inner.includes('Quota exceeded') ||
        inner.includes('resource-exhausted') ||
        inner.includes('Free daily')
      ) {
        return 'Kuota harian gratis database Cloud Firestore telah tercapai. Kuota akan otomatis pulih keesokan hari.';
      }
      if (inner.includes('Missing or insufficient permissions')) {
        return 'Akses ke database Cloud Firestore ditolak. Pastikan Anda masuk dengan akun Google yang emailnya terverifikasi.';
      }
      return inner;
    }
  } catch {
    // Plain error message
  }
  return raw || 'Gagal memuat data dari database Cloud Firestore.';
}

function formatAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return 'Proses masuk dibatalkan. Silakan klik tombol masuk Google untuk melanjutkan.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host =
      typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
    return `Domain "${host}" belum diizinkan untuk login Google. Tambahkan "${host}" di Firebase Console → Authentication → Settings → Authorized domains, lalu coba masuk kembali.`;
  }
  return err instanceof Error
    ? err.message
    : 'Gagal masuk dengan akun Google. Silakan coba lagi.';
}

export default function App() {
  const [portalCode, setPortalCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('portal')?.trim();
    return raw ? raw : null;
  });

  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cohort, setCohort] = useState<CohortResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (portalCode) return;
    const unsubscribe = subscribeAppAuth((user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        resetWorkspaceCache();
        setCohort(null);
        setError(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [portalCode]);

  const loadCohort = useCallback(async () => {
    if (portalCode || !authUser) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCohort();
      setCohort(data);
    } catch (err) {
      setError(formatDatabaseError(err));
    } finally {
      setLoading(false);
    }
  }, [portalCode, authUser]);

  useEffect(() => {
    if (!portalCode && authReady && authUser) {
      loadCohort();
    }
  }, [portalCode, authReady, authUser, loadCohort]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setMobileMenuOpen(false);
    resetWorkspaceCache();
    setCohort(null);
    await logout();
  };

  const activeNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleGoToOperator = () => {
    window.history.replaceState({}, '', window.location.pathname);
    setPortalCode(null);
  };

  if (portalCode) {
    return (
      <StudentPortalView
        portalCode={portalCode}
        onGoToOperator={handleGoToOperator}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-900">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-7 flex flex-col items-center gap-3 text-center max-w-sm w-full shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-blue-900 text-white flex items-center justify-center">
            <GraduationCap className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Loader2 className="w-4 h-4 animate-spin text-blue-900" aria-hidden="true" />
            <span>Memeriksa sesi akun Google...</span>
          </div>
          <p className="text-xs text-slate-500">
            Menyiapkan koneksi database Cloud Firestore SiEligible SNBP.
          </p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-6 text-slate-900">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 leading-tight">
                SiEligible SNBP
              </h1>
              <p className="text-xs text-slate-500">
                Kurikulum Merdeka · Pemeringkatan & Pengelolaan Leger
              </p>
            </div>
          </div>

          <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
            <p>
              Masuk dengan akun Google operator sekolah agar seluruh data siswa, nilai rapor,
              mata pelajaran, dan pengaturan kuota tersimpan permanen di database awan.
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs text-slate-600">
              <div className="flex items-start gap-2.5">
                <CloudCheck className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Data tersinkronisasi aman antar perangkat, sesi preview, maupun tautan Share.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Setiap akun memiliki ruang data privat yang terlindungi aturan keamanan server.
                </span>
              </div>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              {authError}
            </div>
          )}

          <div className="flex flex-col items-center gap-2 pt-1">
            <GoogleSignInButton
              onClick={handleSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Menghubungkan akun...' : 'Sign in with Google'}
            />
            <span className="text-[11px] text-slate-400">
              Gunakan akun Google sekolah atau operator kurikulum
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-150 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Navigasi Utama"
      >
        <div>
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="leading-tight">
                <div className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                  SiEligible SNBP
                </div>
                <div className="text-[11px] text-slate-500 whitespace-nowrap">
                  Kurikulum Merdeka
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu navigasi"
              className="p-1.5 text-slate-500 hover:text-slate-900 lg:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-600 space-y-3">
          {cohort && (
            <div className="space-y-1">
              <div className="font-semibold text-slate-900 truncate">
                {cohort.settings.schoolName}
              </div>
              <div>
                TA {cohort.settings.academicYear} · Kuota {cohort.summary.quotaCount} siswa
              </div>
              <div className="text-slate-500">
                {cohort.summary.totalStudents} siswa · {cohort.subjects.length} mapel
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="truncate text-[11px] text-slate-500" title={authUser.email ?? ''}>
              {authUser.email ?? authUser.displayName ?? 'Akun Operator'}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Keluar Akun</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg lg:hidden cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {activeNav.title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 truncate">
                {activeNav.subtitle}
              </p>
            </div>
          </div>

          {cohort && (
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 shrink-0">
              <span className="font-medium text-slate-900">
                {cohort.settings.schoolName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{cohort.settings.academicYear}</span>
            </div>
          )}
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {loading && !cohort ? (
            <div className="space-y-4">
              <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
                <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
              </div>
            </div>
          ) : error && !cohort ? (
            <div className="bg-white border border-rose-200 rounded-xl p-8 text-center max-w-lg mx-auto">
              <h2 className="text-base font-bold text-rose-900 mb-2">
                Gagal Terhubung ke Database
              </h2>
              <p className="text-sm text-rose-700 mb-4">{error}</p>
              <button
                type="button"
                onClick={loadCohort}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                Coba Muat Ulang
              </button>
            </div>
          ) : cohort ? (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView cohort={cohort} onNavigate={handleSelectTab} />
              )}

              {activeTab === 'input' && (
                <InputLedgerView
                  cohort={cohort}
                  onCreateStudent={async (payload: {
                    nisn: string;
                    nis?: string;
                    name: string;
                    className: string;
                    grades: GradeRecord[];
                  }) => {
                    const res = await createStudent(payload);
                    setCohort(res.cohort);
                  }}
                  onUpdateStudent={async (id, payload) => {
                    const res = await updateStudent(id, payload);
                    setCohort(res.cohort);
                  }}
                  onDeleteStudent={async (id) => {
                    const res = await deleteStudent(id);
                    setCohort(res.cohort);
                  }}
                  onBulkImport={async (payload) => {
                    const res = await bulkImportStudents(payload);
                    setCohort(res.cohort);
                    return { inserted: res.inserted, updated: res.updated };
                  }}
                  onClearAllStudents={async () => {
                    const res = await clearAllStudents();
                    setCohort(res.cohort);
                  }}
                  onAddSubject={async (payload) => {
                    const res = await createSubject(payload);
                    setCohort(res.cohort);
                  }}
                  onUpdateSubject={async (id, payload) => {
                    const res = await updateSubject(id, payload);
                    setCohort(res.cohort);
                  }}
                  onDeleteSubject={async (id) => {
                    const res = await deleteSubject(id);
                    setCohort(res.cohort);
                  }}
                  onMergeSubjects={async (sourceIds, targetId) => {
                    const res = await mergeSubjects(sourceIds, targetId);
                    setCohort(res.cohort);
                    return { movedGrades: res.movedGrades };
                  }}
                />
              )}

              {activeTab === 'ranking' && (
                <RankingView
                  cohort={cohort}
                  onToggleWithdraw={async (studentId, withdrawn) => {
                    const res = await toggleStudentWithdraw(studentId, withdrawn);
                    setCohort(res.cohort);
                  }}
                />
              )}

              {activeTab === 'portal' && <PortalManagerView cohort={cohort} />}

              {activeTab === 'settings' && (
                <SettingsView
                  cohort={cohort}
                  onSaveSettings={async (payload: {
                    schoolName: string;
                    npsn: string;
                    academicYear: string;
                    principalName: string;
                    principalNip: string;
                    accreditation: Accreditation;
                    manualMode: ManualQuotaMode;
                    manualPercentage: number;
                    manualCount: number;
                  }) => {
                    const res = await updateSettings(payload);
                    setCohort(res.cohort);
                  }}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
