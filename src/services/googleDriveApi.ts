export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLS_MIME = 'application/vnd.ms-excel';

export type DriveBrowseTab = 'my-drive' | 'shared' | 'search-all';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
}

export class DriveAuthError extends Error {
  constructor(message = 'Sesi akses Google Drive berakhir. Silakan masuk kembali dengan Google.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export function isFolderMimeType(mimeType: string): boolean {
  return mimeType === DRIVE_FOLDER_MIME;
}

export function isGoogleSheetMimeType(mimeType: string): boolean {
  return mimeType === GOOGLE_SHEET_MIME;
}

export function isSupportedLedgerFile(
  file: Pick<DriveFileItem, 'name' | 'mimeType'>,
): boolean {
  if (file.mimeType === DRIVE_FOLDER_MIME) return false;
  if (file.mimeType === GOOGLE_SHEET_MIME) return true;
  if (file.mimeType === XLSX_MIME || file.mimeType === XLS_MIME) return true;
  if (
    file.mimeType === 'text/csv' ||
    file.mimeType === 'application/csv' ||
    file.mimeType === 'text/comma-separated-values'
  ) {
    return true;
  }

  const lower = file.name.toLowerCase();
  if (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv')
  ) {
    return true;
  }

  // Mendukung file ekspor e-Rapor / dapodik tanpa ekstensi (mis. f_leger_XI_1)
  if (
    (file.mimeType === 'text/plain' ||
      file.mimeType === 'application/octet-stream') &&
    lower.includes('leger')
  ) {
    return true;
  }

  return false;
}

export function describeDriveFileType(
  file: Pick<DriveFileItem, 'name' | 'mimeType'>,
): string {
  if (file.mimeType === DRIVE_FOLDER_MIME) return 'Folder';
  if (file.mimeType === GOOGLE_SHEET_MIME) return 'Google Sheets';
  const lower = file.name.toLowerCase();
  if (file.mimeType === XLSX_MIME || lower.endsWith('.xlsx')) return 'Excel (.xlsx)';
  if (file.mimeType === XLS_MIME || lower.endsWith('.xls')) return 'Excel (.xls)';
  if (file.mimeType.includes('csv') || lower.endsWith('.csv')) return 'CSV';
  if (lower.includes('leger')) return 'Leger (CSV/Teks)';
  return 'File';
}

export function formatDriveFileSize(sizeStr?: string): string {
  if (!sizeStr) return '-';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeDriveQueryValue(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function dedupeDriveFiles(items: DriveFileItem[]): DriveFileItem[] {
  const seen = new Set<string>();
  const unique: DriveFileItem[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  return unique;
}

export interface BuildDriveListParams {
  tab: DriveBrowseTab;
  folderId?: string;
  searchQuery?: string;
  showAllFiles?: boolean;
  pageToken?: string;
}

export function buildDriveListUrl(params: BuildDriveListParams): string {
  const clauses: string[] = ['trashed = false'];
  const qText = params.searchQuery?.trim() ?? '';

  if (qText) {
    clauses.push(`name contains '${escapeDriveQueryValue(qText)}'`);
  }

  if (params.tab === 'my-drive' && !qText) {
    const parentId = params.folderId?.trim() || 'root';
    clauses.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  } else if (params.tab === 'shared') {
    clauses.push('sharedWithMe = true');
  }

  if (!params.showAllFiles) {
    const allowedClauses = [
      `mimeType = '${DRIVE_FOLDER_MIME}'`,
      `mimeType = '${GOOGLE_SHEET_MIME}'`,
      `mimeType = '${XLSX_MIME}'`,
      `mimeType = '${XLS_MIME}'`,
      "mimeType = 'text/csv'",
      "mimeType = 'application/csv'",
      "name contains '.xlsx'",
      "name contains '.xls'",
      "name contains '.csv'",
      "name contains 'leger'",
      "name contains 'Leger'",
      "name contains 'LEGER'",
    ];
    clauses.push(`(${allowedClauses.join(' or ')})`);
  }

  const sp = new URLSearchParams({
    q: clauses.join(' and '),
    fields:
      'nextPageToken, files(id, name, mimeType, size, modifiedTime, iconLink, owners(displayName, emailAddress))',
    orderBy: 'folder,modifiedTime desc,name',
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  if (params.pageToken) {
    sp.set('pageToken', params.pageToken);
  }

  return `https://www.googleapis.com/drive/v3/files?${sp.toString()}`;
}

export async function listDriveFiles(
  accessToken: string,
  params: BuildDriveListParams,
): Promise<{ files: DriveFileItem[]; nextPageToken?: string }> {
  const url = buildDriveListUrl(params);
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    let message = `Gagal mengambil daftar file Google Drive (HTTP ${res.status}).`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }

  const data = (await res.json()) as {
    files?: DriveFileItem[];
    nextPageToken?: string;
  };
  return {
    files: dedupeDriveFiles(data.files ?? []),
    nextPageToken: data.nextPageToken,
  };
}

export function filterLedgerFiles(
  items: DriveFileItem[],
  showAllFiles = false,
): DriveFileItem[] {
  return dedupeDriveFiles(items).filter(
    (item) =>
      !isFolderMimeType(item.mimeType) &&
      (showAllFiles || isSupportedLedgerFile(item)),
  );
}

export async function listAllLedgerFilesInFolder(
  accessToken: string,
  folderId: string,
  showAllFiles = false,
): Promise<DriveFileItem[]> {
  const collected: DriveFileItem[] = [];
  let pageToken: string | undefined = undefined;
  let guard = 0;

  do {
    const res = await listDriveFiles(accessToken, {
      tab: 'my-drive',
      folderId,
      showAllFiles,
      pageToken,
    });
    collected.push(...res.files);
    pageToken = res.nextPageToken;
    guard += 1;
  } while (pageToken && guard < 15);

  return filterLedgerFiles(collected, showAllFiles);
}

export async function downloadDriveLedgerFile(
  accessToken: string,
  file: Pick<DriveFileItem, 'id' | 'name' | 'mimeType'>,
): Promise<{ name: string; buffer: ArrayBuffer }> {
  const isSheet = isGoogleSheetMimeType(file.mimeType);
  const url = isSheet
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(XLSX_MIME)}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    let message = `Gagal mengunduh file "${file.name}" dari Google Drive (HTTP ${res.status}).`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        message = `${file.name}: ${errJson.error.message}`;
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const buffer = await res.arrayBuffer();
  const normalizedName =
    isSheet && !file.name.toLowerCase().endsWith('.xlsx')
      ? `${file.name}.xlsx`
      : file.name;

  return {
    name: normalizedName,
    buffer,
  };
}
