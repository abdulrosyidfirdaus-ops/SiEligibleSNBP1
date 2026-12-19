import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriveListUrl,
  dedupeDriveFiles,
  describeDriveFileType,
  DRIVE_FOLDER_MIME,
  filterLedgerFiles,
  formatDriveFileSize,
  GOOGLE_SHEET_MIME,
  isSupportedLedgerFile,
  XLSX_MIME,
} from './googleDriveApi';

test('buildDriveListUrl scopes My Drive queries to current folder and escapes search terms', () => {
  const rootUrl = buildDriveListUrl({ tab: 'my-drive' });
  const rootParsed = new URL(rootUrl);
  const qRoot = rootParsed.searchParams.get('q') ?? '';
  assert.ok(qRoot.includes("'root' in parents"));
  assert.ok(qRoot.includes('trashed = false'));
  assert.equal(rootParsed.searchParams.get('supportsAllDrives'), 'true');

  const searchUrl = buildDriveListUrl({
    tab: 'search-all',
    searchQuery: "leger 'XI' 2025",
  });
  const searchParsed = new URL(searchUrl);
  const qSearch = searchParsed.searchParams.get('q') ?? '';
  assert.ok(qSearch.includes("name contains 'leger \\'XI\\' 2025'"));
  assert.ok(!qSearch.includes("'root' in parents"));
});

test('isSupportedLedgerFile accepts Google Sheets, Excel, CSV, and extensionless leger files while rejecting folders/images', () => {
  assert.equal(
    isSupportedLedgerFile({ name: 'Leger XI 10', mimeType: GOOGLE_SHEET_MIME }),
    true,
  );
  assert.equal(
    isSupportedLedgerFile({ name: 'nilai.xlsx', mimeType: XLSX_MIME }),
    true,
  );
  assert.equal(
    isSupportedLedgerFile({
      name: 'f_leger_XI_1',
      mimeType: 'application/octet-stream',
    }),
    true,
  );
  assert.equal(
    isSupportedLedgerFile({ name: 'Folder Leger', mimeType: DRIVE_FOLDER_MIME }),
    false,
  );
  assert.equal(
    isSupportedLedgerFile({ name: 'foto_rapor.png', mimeType: 'image/png' }),
    false,
  );
});

test('describeDriveFileType and formatDriveFileSize return clean Indonesian/readable metadata', () => {
  assert.equal(
    describeDriveFileType({ name: 'Leger Kelas', mimeType: GOOGLE_SHEET_MIME }),
    'Google Sheets',
  );
  assert.equal(
    describeDriveFileType({ name: 'f_leger_XI_10.csv', mimeType: 'text/csv' }),
    'CSV',
  );
  assert.equal(formatDriveFileSize('2048'), '2.0 KB');
  assert.equal(formatDriveFileSize(undefined), '-');
});

test('dedupeDriveFiles preserves order and removes duplicate file IDs', () => {
  const deduped = dedupeDriveFiles([
    { id: 'abc', name: 'File A', mimeType: XLSX_MIME },
    { id: 'def', name: 'File B', mimeType: GOOGLE_SHEET_MIME },
    { id: 'abc', name: 'File A Duplicate', mimeType: XLSX_MIME },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].name, 'File A');
  assert.equal(deduped[1].id, 'def');
});

test('filterLedgerFiles omits folders and non-ledger files while deduplicating', () => {
  const filtered = filterLedgerFiles([
    { id: 'f1', name: 'Kelas XII', mimeType: DRIVE_FOLDER_MIME },
    { id: 'x1', name: 'f_leger_XII 1.xlsx', mimeType: XLSX_MIME },
    { id: 'x1', name: 'f_leger_XII 1.xlsx', mimeType: XLSX_MIME },
    { id: 'img1', name: 'foto.jpg', mimeType: 'image/jpeg' },
  ]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'x1');
});
