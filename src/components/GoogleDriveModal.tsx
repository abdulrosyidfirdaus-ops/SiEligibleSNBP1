import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckSquare,
  ChevronRight,
  Cloud,
  FileSpreadsheet,
  Folder,
  FolderDown,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Square,
  X,
} from 'lucide-react';
import {
  dedupeDriveFiles,
  describeDriveFileType,
  downloadDriveLedgerFile,
  DriveAuthError,
  DriveBrowseTab,
  DriveFileItem,
  formatDriveFileSize,
  isFolderMimeType,
  isSupportedLedgerFile,
  listAllLedgerFilesInFolder,
  listDriveFiles,
} from '../services/googleDriveApi';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../services/googleDriveAuth';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleDriveModalProps {
  onClose: () => void;
  onImportFiles: (files: Array<{ name: string; buffer: ArrayBuffer }>) => void;
}

interface BreadcrumbFolder {
  id: string;
  name: string;
}

export function GoogleDriveModal({
  onClose,
  onImportFiles,
}: GoogleDriveModalProps) {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [tab, setTab] = useState<DriveBrowseTab>('my-drive');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbFolder[]>([
    { id: 'root', name: 'Drive Saya' },
  ]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [showAllFiles, setShowAllFiles] = useState(false);

  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  const [selectedMap, setSelectedMap] = useState<Record<string, DriveFileItem>>({});
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    done: number;
    total: number;
    label?: string;
  } | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] ?? {
    id: 'root',
    name: 'Drive Saya',
  };
  const currentFolderId = currentFolder.id;

  const loadFiles = useCallback(
    async (
      activeToken: string,
      options?: { append?: boolean; pageToken?: string },
    ) => {
      const seq = ++requestSeqRef.current;
      setLoadingFiles(true);
      setFilesError(null);
      try {
        const res = await listDriveFiles(activeToken, {
          tab,
          folderId: currentFolderId,
          searchQuery: appliedSearch,
          showAllFiles,
          pageToken: options?.pageToken,
        });
        if (seq !== requestSeqRef.current) return;
        setFiles((prev) =>
          options?.append
            ? dedupeDriveFiles([...prev, ...res.files])
            : dedupeDriveFiles(res.files),
        );
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        if (err instanceof DriveAuthError) {
          clearAccessToken();
          setToken(null);
          setNeedsAuth(true);
          setAuthNotice(err.message);
        } else {
          setFilesError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat file dari Google Drive.',
          );
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoadingFiles(false);
        }
      }
    },
    [tab, currentFolderId, appliedSearch, showAllFiles],
  );

  useEffect(() => {
    if (!needsAuth && token) {
      loadFiles(token);
    }
  }, [needsAuth, token, loadFiles]);

  const handleLogin = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthNotice('Jendela masuk Google ditutup sebelum selesai. Silakan coba lagi.');
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice('Pop-up diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba kembali.');
      } else {
        setAuthNotice(
          err instanceof Error
            ? err.message
            : 'Gagal masuk dengan Google. Silakan coba kembali.',
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setFiles([]);
    setSelectedMap({});
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  const selectableFiles = useMemo(
    () =>
      files.filter(
        (f) => !isFolderMimeType(f.mimeType) && (showAllFiles || isSupportedLedgerFile(f)),
      ),
    [files, showAllFiles],
  );

  const selectedList = useMemo(() => Object.values(selectedMap), [selectedMap]);

  const allVisibleSelected =
    selectableFiles.length > 0 &&
    selectableFiles.every((f) => Boolean(selectedMap[f.id]));

  const toggleSelectFile = (file: DriveFileItem) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[file.id]) {
        delete next[file.id];
      } else {
        next[file.id] = file;
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (allVisibleSelected) {
        for (const f of selectableFiles) {
          delete next[f.id];
        }
      } else {
        for (const f of selectableFiles) {
          next[f.id] = f;
        }
      }
      return next;
    });
  };

  const handleOpenFolder = (folder: DriveFileItem) => {
    setTab('my-drive');
    setSearchInput('');
    setAppliedSearch('');
    setBreadcrumbs((prev) => {
      const existingIdx = prev.findIndex((c) => c.id === folder.id);
      if (existingIdx !== -1) {
        return prev.slice(0, existingIdx + 1);
      }
      return [...prev, { id: folder.id, name: folder.name }];
    });
  };

  const downloadAndImportBatch = async (
    items: DriveFileItem[],
    activeToken: string,
    label?: string,
  ) => {
    if (items.length === 0) return;
    setDownloadProgress({ done: 0, total: items.length, label });
    const results: Array<{ name: string; buffer: ArrayBuffer }> = [];
    for (let i = 0; i < items.length; i++) {
      const downloaded = await downloadDriveLedgerFile(activeToken, items[i]);
      results.push(downloaded);
      setDownloadProgress({ done: i + 1, total: items.length, label });
    }
    onImportFiles(results);
    onClose();
  };

  const handleImportSelected = async () => {
    const activeToken = getAccessToken() ?? token;
    if (!activeToken || selectedList.length === 0) return;

    setDownloading(true);
    setFilesError(null);

    try {
      await downloadAndImportBatch(selectedList, activeToken);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        setAuthNotice(err.message);
      } else {
        setFilesError(
          err instanceof Error
            ? err.message
            : 'Gagal mengunduh file terpilih dari Google Drive.',
        );
      }
    } finally {
      setDownloading(false);
      setDownloadProgress(null);
    }
  };

  const handleImportFolder = async (folder: BreadcrumbFolder) => {
    const activeToken = getAccessToken() ?? token;
    if (!activeToken) return;

    setDownloading(true);
    setFilesError(null);
    setDownloadProgress({
      done: 0,
      total: 1,
      label: `Memindai folder "${folder.name}"...`,
    });

    try {
      const folderFiles = await listAllLedgerFilesInFolder(
        activeToken,
        folder.id,
        showAllFiles,
      );
      if (folderFiles.length === 0) {
        setFilesError(
          `Folder "${folder.name}" belum memiliki file leger (.xlsx, .xls, .csv, atau Google Sheets). Buka folder untuk melihat subfolder di dalamnya.`,
        );
        return;
      }
      await downloadAndImportBatch(
        folderFiles,
        activeToken,
        `Folder "${folder.name}"`,
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        setAuthNotice(err.message);
      } else {
        setFilesError(
          err instanceof Error
            ? err.message
            : `Gagal mengimpor isi folder "${folder.name}".`,
        );
      }
    } finally {
      setDownloading(false);
      setDownloadProgress(null);
    }
  };

  // Ringkas breadcrumb jika sangat dalam agar tidak memunculkan scrollbar horizontal yang memakan ruang vertikal
  const visibleBreadcrumbs = useMemo(() => {
    if (breadcrumbs.length <= 3) {
      return breadcrumbs.map((b, idx) => ({ ...b, originalIndex: idx, ellipsis: false }));
    }
    return [
      { ...breadcrumbs[0], originalIndex: 0, ellipsis: false },
      { id: '__ellipsis__', name: '...', originalIndex: -1, ellipsis: true },
      ...breadcrumbs.slice(-2).map((b, idx) => ({
        ...b,
        originalIndex: breadcrumbs.length - 2 + idx,
        ellipsis: false,
      })),
    ];
  }, [breadcrumbs]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdrive-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl h-[calc(100dvh-1rem)] sm:h-[min(90dvh,740px)] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-900 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="gdrive-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Ambil File Leger dari Google Drive
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Pilih file atau langsung impor seluruh folder (Excel, CSV, Google Sheets)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela Google Drive"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {isCheckingAuth ? (
          <div className="flex-1 min-h-0 p-10 flex flex-col items-center justify-center text-center gap-3">
            <Loader2 className="w-7 h-7 text-blue-900 animate-spin" />
            <p className="text-sm text-slate-600">
              Memeriksa status koneksi Google Drive...
            </p>
          </div>
        ) : needsAuth ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-10 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-900 flex items-center justify-center mb-4">
              <Cloud className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Hubungkan Akun Google Drive
            </h3>
            <p className="text-sm text-slate-600 max-w-md mt-2 mb-6 leading-relaxed">
              Masuk dengan akun Google Anda untuk menelusuri folder Google Drive dan membaca file leger nilai siswa (.xlsx, .xls, .csv, atau Google Sheets) dengan akses hanya-baca.
            </p>

            {authNotice && (
              <div className="mb-5 max-w-md w-full flex items-start gap-2.5 text-left px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-700 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            <GoogleSignInButton
              onClick={handleLogin}
              disabled={isSigningIn}
              label={isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />

            <p className="text-[11px] text-slate-500 mt-5 max-w-sm">
              Aplikasi hanya meminta izin baca file Google Drive dan tidak akan mengubah atau menghapus file di Drive Anda.
            </p>
          </div>
        ) : (
          <>
            {/* Connected User Bar & Tabs */}
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'my-drive', label: 'Drive Saya' },
                    { id: 'shared', label: 'Dibagikan ke Saya' },
                    { id: 'search-all', label: 'Semua Leger' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      if (t.id === 'my-drive') {
                        setBreadcrumbs([{ id: 'root', name: 'Drive Saya' }]);
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      tab === t.id
                        ? 'bg-blue-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5 text-xs text-slate-600">
                <span className="truncate max-w-[220px]">
                  {user?.email ?? user?.displayName ?? 'Akun Google Terhubung'}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ganti Akun</span>
                </button>
              </div>
            </div>

            {/* Search, Breadcrumbs & Direct Folder Import Bar */}
            <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-1 text-xs text-slate-600 min-w-0">
                {tab === 'my-drive' && !appliedSearch ? (
                  <div className="flex items-center gap-1 flex-wrap">
                    {visibleBreadcrumbs.map((crumb, idx) => (
                      <div
                        key={crumb.ellipsis ? 'ellipsis' : crumb.id}
                        className="inline-flex items-center gap-1"
                      >
                        {idx > 0 && (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        {crumb.ellipsis ? (
                          <span
                            className="px-1 text-slate-400"
                            title={breadcrumbs.map((b) => b.name).join(' > ')}
                          >
                            ...
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setBreadcrumbs((prev) =>
                                prev.slice(0, crumb.originalIndex + 1),
                              )
                            }
                            className={`px-1.5 py-0.5 rounded hover:bg-slate-100 cursor-pointer truncate max-w-[160px] ${
                              crumb.originalIndex === breadcrumbs.length - 1
                                ? 'font-bold text-slate-900'
                                : 'text-slate-600'
                            }`}
                            title={crumb.name}
                          >
                            {crumb.name}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="font-semibold text-slate-700 truncate">
                    {appliedSearch
                      ? `Hasil pencarian "${appliedSearch}"`
                      : tab === 'shared'
                        ? 'File & folder yang dibagikan kepada Anda'
                        : 'Semua file spreadsheet & leger yang dapat diakses'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {tab === 'my-drive' &&
                  !appliedSearch &&
                  currentFolderId !== 'root' && (
                    <button
                      type="button"
                      disabled={downloading || loadingFiles}
                      onClick={() => handleImportFolder(currentFolder)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <FolderDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Impor Folder Ini</span>
                    </button>
                  )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setAppliedSearch(searchInput.trim());
                  }}
                  className="relative flex items-center"
                >
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchInput(val);
                      if (val === '' && appliedSearch !== '') {
                        setAppliedSearch('');
                      }
                    }}
                    placeholder="Cari nama file leger..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-44 focus:outline-none focus:border-blue-700"
                  />
                </form>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showAllFiles}
                    onChange={(e) => setShowAllFiles(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Semua file</span>
                </label>

                <button
                  type="button"
                  onClick={() => token && loadFiles(token)}
                  disabled={loadingFiles}
                  aria-label="Muat ulang daftar file"
                  className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>

            {/* File List — min-h-0 penting agar footer eksekusi selalu tampil pada layar pendek */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              {filesError && (
                <div className="m-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
                    <span>{filesError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => token && loadFiles(token)}
                    className="px-2.5 py-1 font-semibold bg-white border border-rose-300 rounded hover:bg-rose-100 cursor-pointer shrink-0"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              {loadingFiles && files.length === 0 ? (
                <div className="p-5 space-y-2.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-10 bg-slate-100 rounded-lg animate-pulse"
                    />
                  ))}
                </div>
              ) : files.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Tidak ada folder atau file leger yang ditemukan pada lokasi ini.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600 font-semibold z-10">
                    <tr>
                      <th className="py-2.5 pl-5 pr-2 w-9">
                        {selectableFiles.length > 0 && (
                          <button
                            type="button"
                            onClick={toggleSelectAllVisible}
                            aria-label="Pilih semua file di daftar ini"
                            className="text-slate-600 hover:text-blue-900 cursor-pointer align-middle"
                          >
                            {allVisibleSelected ? (
                              <CheckSquare className="w-4 h-4 text-blue-900" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </th>
                      <th className="py-2.5 px-3">Nama File / Folder</th>
                      <th className="py-2.5 px-3">Format</th>
                      <th className="py-2.5 px-3 text-right">Ukuran</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Diubah / Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {files.map((item) => {
                      const isFolder = isFolderMimeType(item.mimeType);
                      const selectable =
                        !isFolder && (showAllFiles || isSupportedLedgerFile(item));
                      const checked = Boolean(selectedMap[item.id]);

                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            if (isFolder) {
                              handleOpenFolder(item);
                            } else if (selectable) {
                              toggleSelectFile(item);
                            }
                          }}
                          className={`transition-colors ${
                            isFolder || selectable
                              ? 'cursor-pointer hover:bg-slate-50'
                              : 'opacity-50'
                          } ${checked ? 'bg-blue-50/60' : ''}`}
                        >
                          <td
                            className="py-2.5 pl-5 pr-2"
                            onClick={(e) => {
                              if (selectable) {
                                e.stopPropagation();
                                toggleSelectFile(item);
                              }
                            }}
                          >
                            {selectable ? (
                              checked ? (
                                <CheckSquare className="w-4 h-4 text-blue-900" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                              )
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2.5">
                              {isFolder ? (
                                <Folder
                                  className="w-4 h-4 text-amber-600 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <FileSpreadsheet
                                  className="w-4 h-4 text-emerald-700 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate max-w-[340px]">
                                {item.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {describeDriveFileType(item)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {isFolder ? '-' : formatDriveFileSize(item.size)}
                          </td>
                          <td className="py-2.5 pl-3 pr-5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {isFolder ? (
                              <button
                                type="button"
                                disabled={downloading}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleImportFolder({
                                    id: item.id,
                                    name: item.name,
                                  });
                                }}
                                className="font-sans inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                              >
                                <FolderDown className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Impor Isi Folder</span>
                              </button>
                            ) : item.modifiedTime ? (
                              new Date(item.modifiedTime).toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            ) : (
                              '-'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {nextPageToken && (
                <div className="p-3.5 text-center border-t border-slate-100">
                  <button
                    type="button"
                    disabled={loadingFiles}
                    onClick={() =>
                      token &&
                      loadFiles(token, {
                        append: true,
                        pageToken: nextPageToken,
                      })
                    }
                    className="px-4 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                  >
                    {loadingFiles ? 'Memuat...' : 'Muat Lebih Banyak'}
                  </button>
                </div>
              )}
            </div>

            {/* Pinned Footer Execute Bar */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-600">
                {downloadProgress ? (
                  <span className="font-semibold text-blue-900">
                    {downloadProgress.label
                      ? `${downloadProgress.label} · `
                      : ''}
                    Mengunduh {downloadProgress.done} dari {downloadProgress.total} file...
                  </span>
                ) : selectedList.length > 0 ? (
                  <span>
                    <strong className="text-slate-900">{selectedList.length} file</strong>{' '}
                    siap dimuat dari Google Drive
                  </span>
                ) : (
                  <span>
                    Centang file di atas atau klik{' '}
                    <strong className="text-slate-800">Impor Isi Folder</strong> pada folder pilihan.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedList.length > 0 && !downloading && (
                  <button
                    type="button"
                    onClick={() => setSelectedMap({})}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Kosongkan
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  disabled={downloading}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                {selectedList.length === 0 &&
                tab === 'my-drive' &&
                !appliedSearch &&
                selectableFiles.length > 0 ? (
                  <button
                    type="button"
                    disabled={downloading || loadingFiles}
                    onClick={() => handleImportFolder(currentFolder)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
                  >
                    <FolderDown className="w-4 h-4" aria-hidden="true" />
                    <span>Impor Semua File di Folder Ini</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={selectedList.length === 0 || downloading}
                    onClick={handleImportSelected}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {downloading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {downloading
                        ? 'Mengunduh...'
                        : `Muat ${selectedList.length || ''} File ke Pratinjau`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
