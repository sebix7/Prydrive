import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  normalizeSizeBytes,
  formatItemSize,
  resolveItemSizeLabel,
  mapGoogleDriveFileToStorageItem,
  initialExplorerState,
  explorerReducer,
  calculateFolderMetrics,
  type ExplorerAction,
  type ExplorerState
} from '../../src/shared/explorer-helpers';
import { isCompactPanelWidth } from '../../src/shared/shell-state';
import type { LanguageCode, StorageItem, ThemeMode } from '../../src/shared/types';
import {
  DriveExplorerContext,
  type DriveExplorerContextType
} from '../../src/renderer/src/context/DriveExplorerContext';
import { FileTableRow } from '../../src/renderer/src/components/explorer/FileTableRow';
import { FileExplorer } from '../../src/renderer/src/components/explorer/FileExplorer';
import { ParentNavRow } from '../../src/renderer/src/components/explorer/ParentNavRow';
import { WorkspaceCanvas } from '../../src/renderer/src/components/shell/WorkspaceCanvas';

const noop = (): void => {};
const asyncNoop = async (): Promise<void> => {};

const makeItem = (id: string, overrides: Partial<StorageItem> = {}): StorageItem => ({
  id,
  name: `${id}.pdf`,
  mimeType: 'application/pdf',
  isDirectory: false,
  sizeBytes: 1024,
  formattedSize: '1 KB',
  createdAt: '2026-01-01T00:00:00.000Z',
  formattedCreatedAt: '01/01/2026 00:00:00',
  iconType: 'pdf',
  isShortcut: false,
  ...overrides
});

const makeFolder = (id: string, overrides: Partial<StorageItem> = {}): StorageItem =>
  makeItem(id, {
    name: id,
    mimeType: 'application/vnd.google-apps.folder',
    isDirectory: true,
    sizeBytes: null,
    formattedSize: '--',
    iconType: 'folder',
    ...overrides
  });

const items: StorageItem[] = [
  makeFolder('folder-1', { name: 'Projects' }),
  makeItem('file-1', { name: 'Report.pdf', sizeBytes: 1280, formattedSize: '1.3 KB' }),
  makeItem('file-zero', {
    name: 'Empty.txt',
    mimeType: 'text/plain',
    sizeBytes: 0,
    formattedSize: '0 B',
    iconType: 'file'
  }),
  makeItem('doc-1', {
    name: 'Plan',
    mimeType: 'application/vnd.google-apps.document',
    sizeBytes: 339 * 1024,
    formattedSize: '339 KB',
    iconType: 'document'
  }),
  makeItem('shortcut-1', {
    name: 'Shared link',
    mimeType: 'application/vnd.google-apps.shortcut',
    sizeBytes: null,
    formattedSize: '--',
    iconType: 'shortcut',
    isShortcut: true
  }),
  makeItem('file-unknown', {
    name: 'Mystery.bin',
    mimeType: 'application/octet-stream',
    sizeBytes: null,
    formattedSize: '--',
    iconType: 'file'
  })
];

const createExplorerContext = (
  contextItems: StorageItem[],
  overrides: Partial<DriveExplorerContextType> = {}
): DriveExplorerContextType => ({
  folderHistory: [{ id: 'root', name: 'My Drive' }],
  currentFolder: { id: 'root', name: 'My Drive' },
  currentFolderId: 'root',
  unsupportedFolderNotice: null,
  dismissUnsupportedFolderNotice: noop,
  handleDrop: asyncNoop,
  handleFilesSelected: asyncNoop,
  atRoot: true,
  items: contextItems,
  selectedItemId: null,
  isLoading: false,
  isLoadingMore: false,
  nextPageToken: null,
  errorMessage: null,
  refreshCounter: 0,
  metrics: calculateFolderMetrics(contextItems),
  selectItem: noop,
  openItem: noop,
  navigateUp: noop,
  navigateToFolderStack: noop,
  refreshDirectory: noop,
  reloadCurrentDirectory: asyncNoop,
  retryCurrentDirectory: noop,
  loadMoreItems: asyncNoop,
  handleScroll: noop,
  ...overrides
});

interface RenderExplorerOptions {
  isCompactWidth?: boolean;
  language?: LanguageCode;
  theme?: ThemeMode;
}

const renderExplorer = (
  context: DriveExplorerContextType,
  options: RenderExplorerOptions = {}
): string => {
  const { isCompactWidth = false, language = 'en', theme = 'light' } = options;
  return renderToStaticMarkup(
    <DriveExplorerContext.Provider value={context}>
      <FileExplorer
        language={language}
        theme={theme}
        isCompactWidth={isCompactWidth}
      />
    </DriveExplorerContext.Provider>
  );
};

const renderWorkspace = (
  context: DriveExplorerContextType,
  isCompactWidth: boolean
): string =>
  renderToStaticMarkup(
    <DriveExplorerContext.Provider value={context}>
      <WorkspaceCanvas
        activeNav="google-drive"
        language="en"
        theme="light"
        isCompactWidth={isCompactWidth}
      />
    </DriveExplorerContext.Provider>
  );

const extractTag = (html: string, testId: string): string => {
  const marker = `data-testid="${testId}"`;
  const markerIndex = html.indexOf(marker);
  if (markerIndex === -1) {
    return '';
  }
  const start = html.lastIndexOf('<', markerIndex);
  const end = html.indexOf('>', markerIndex);
  return start >= 0 && end >= 0 ? html.slice(start, end + 1) : '';
};

const extractSizeLabelTexts = (html: string): string[] => {
  const labels: string[] = [];
  const pattern = /<span[^>]*data-testid="item-size-label"[^>]*>([^<]*)<\/span>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    labels.push(match[1]);
  }
  return labels;
};

const countOccurrences = (source: string, pattern: RegExp): number =>
  source.match(pattern)?.length ?? 0;

describe('Spec 015 file and folder size display (US-1 / T1)', () => {
  describe('normalizeSizeBytes (FR-2, FR-4, EC-5, EC-20)', () => {
    it('accepts finite, non-negative safe integers and trimmed decimal-digit strings', () => {
      expect(normalizeSizeBytes(0)).toBe(0);
      expect(normalizeSizeBytes(1024)).toBe(1024);
      expect(normalizeSizeBytes(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
      expect(normalizeSizeBytes('0')).toBe(0);
      expect(normalizeSizeBytes('1024')).toBe(1024);
      expect(normalizeSizeBytes(' 42 ')).toBe(42);
    });

    it('rejects missing, negative, non-finite, fractional, whitespace, non-numeric, and unsafe values', () => {
      const invalidValues: unknown[] = [
        null,
        undefined,
        NaN,
        Infinity,
        -Infinity,
        -1,
        -0.5,
        1.5,
        Number.MAX_SAFE_INTEGER + 1,
        '',
        '   ',
        '-1',
        '1.5',
        '+1',
        '1e3',
        '0x10',
        '1 024',
        '1024abc',
        true,
        false,
        {},
        [],
        BigInt(1024)
      ];

      for (const value of invalidValues) {
        expect(normalizeSizeBytes(value)).toBeNull();
      }
    });
  });

  describe('formatItemSize (FR-2, FR-5, NFR-1, EC-1, EC-6, EC-19, EC-20)', () => {
    it('formats known byte values with base 1024 and exact half-away-from-zero rounding', () => {
      expect(formatItemSize(0)).toBe('0 B');
      expect(formatItemSize(512)).toBe('512 B');
      expect(formatItemSize(1023)).toBe('1023 B');
      expect(formatItemSize(1024)).toBe('1 KB');
      expect(formatItemSize(1279)).toBe('1.2 KB');
      expect(formatItemSize(1280)).toBe('1.3 KB');
      expect(formatItemSize(1843)).toBe('1.8 KB');
      expect(formatItemSize(339 * 1024)).toBe('339 KB');
      expect(formatItemSize(1048474)).toBe('1023.9 KB');
      expect(formatItemSize(1048575)).toBe('1024 KB');
      expect(formatItemSize(1048576)).toBe('1 MB');
      expect(formatItemSize(Math.round(1.8 * 1024 * 1024))).toBe('1.8 MB');
      expect(formatItemSize(2.5 * 1024 * 1024 * 1024)).toBe('2.5 GB');
      expect(formatItemSize(2251799813685248)).toBe('2048 TB');
      expect(formatItemSize(Number.MAX_SAFE_INTEGER)).toBe('8192 TB');
    });

    it('omits trailing .0, uses a dot decimal separator, and adds no thousands grouping', () => {
      const samples = [
        formatItemSize(0),
        formatItemSize(1024),
        formatItemSize(1280),
        formatItemSize(1048575),
        formatItemSize(Number.MAX_SAFE_INTEGER)
      ];

      for (const sample of samples) {
        expect(sample).not.toMatch(/\.0 /);
        expect(sample).not.toContain(',');
      }
      expect(samples).toContain('1.3 KB');
    });

    it('returns "--" for invalid values and is deterministic for repeated calls', () => {
      const invalidValues = [
        null,
        undefined,
        -1,
        NaN,
        Infinity,
        -Infinity,
        1.5,
        Number.MAX_SAFE_INTEGER + 1
      ];

      for (const value of invalidValues) {
        expect(formatItemSize(value)).toBe('--');
      }
      expect(formatItemSize(1280)).toBe(formatItemSize(1280));
    });
  });

  describe('resolveItemSizeLabel (FR-2, FR-3, FR-4, FR-5, EC-2, EC-3, EC-4, EC-16)', () => {
    it('returns "--" for folders, shortcuts, and native Google Workspace documents', () => {
      expect(resolveItemSizeLabel(makeFolder('folder-stray', { sizeBytes: 4096 }))).toBe('--');
      expect(
        resolveItemSizeLabel(
          makeItem('folder-mime', {
            mimeType: 'application/vnd.google-apps.folder',
            isDirectory: false,
            sizeBytes: 4096
          })
        )
      ).toBe('--');
      expect(
        resolveItemSizeLabel(
          makeItem('shortcut-flag', { isShortcut: true, sizeBytes: 4096 })
        )
      ).toBe('--');
      expect(
        resolveItemSizeLabel(
          makeItem('shortcut-mime', {
            mimeType: 'application/vnd.google-apps.shortcut',
            isShortcut: false,
            sizeBytes: 4096
          })
        )
      ).toBe('--');

      for (const mimeType of [
        'application/vnd.google-apps.document',
        'application/vnd.google-apps.spreadsheet',
        'application/vnd.google-apps.presentation'
      ]) {
        expect(
          resolveItemSizeLabel(
            makeItem(`workspace-${mimeType}`, {
              mimeType,
              sizeBytes: 339 * 1024,
              formattedSize: '339 KB'
            })
          )
        ).toBe('--');
      }
    });

    it('formats known file sizes, preserves zero bytes, and returns "--" for unknown or invalid sizes', () => {
      expect(resolveItemSizeLabel(makeItem('known', { sizeBytes: 1024 }))).toBe('1 KB');
      expect(resolveItemSizeLabel(makeItem('zero', { sizeBytes: 0 }))).toBe('0 B');
      expect(resolveItemSizeLabel(makeItem('unknown', { sizeBytes: null }))).toBe('--');
      expect(resolveItemSizeLabel(makeItem('invalid', { sizeBytes: -1 }))).toBe('--');
      expect(resolveItemSizeLabel(makeItem('fractional', { sizeBytes: 1.5 }))).toBe('--');
      expect(
        resolveItemSizeLabel(
          makeItem('binary-export', {
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            sizeBytes: 2048
          })
        )
      ).toBe('2 KB');
    });
  });

  describe('mapGoogleDriveFileToStorageItem size validation (FR-2, FR-4, EC-5)', () => {
    it('normalizes valid sizes and preserves the existing quota fallback for details consumers', () => {
      const validFile = mapGoogleDriveFileToStorageItem({
        id: 'file-1',
        name: 'Report.pdf',
        mimeType: 'application/pdf',
        size: '1024'
      });
      expect(validFile.sizeBytes).toBe(1024);
      expect(validFile.formattedSize).toBe('1 KB');

      const zeroFile = mapGoogleDriveFileToStorageItem({
        id: 'file-zero',
        name: 'Empty.txt',
        mimeType: 'text/plain',
        size: '0'
      });
      expect(zeroFile.sizeBytes).toBe(0);
      expect(zeroFile.formattedSize).toBe('0 B');

      const quotaDoc = mapGoogleDriveFileToStorageItem({
        id: 'doc-1',
        name: 'Plan',
        mimeType: 'application/vnd.google-apps.document',
        quotaBytesUsed: String(339 * 1024)
      });
      expect(quotaDoc.sizeBytes).toBe(339 * 1024);
      expect(quotaDoc.formattedSize).toBe('339 KB');
      expect(resolveItemSizeLabel(quotaDoc)).toBe('--');
    });

    it('maps invalid provider sizes to unknown while keeping folders at "--"', () => {
      const invalidSizes: unknown[] = [
        '',
        '   ',
        '-1',
        '1.5',
        'Infinity',
        'not-a-number',
        Number.MAX_SAFE_INTEGER + 1
      ];

      for (const size of invalidSizes) {
        const item = mapGoogleDriveFileToStorageItem({
          id: 'invalid-file',
          name: 'Invalid.bin',
          mimeType: 'application/octet-stream',
          size
        });
        expect(item.sizeBytes).toBeNull();
        expect(item.formattedSize).toBe('--');
        expect(resolveItemSizeLabel(item)).toBe('--');
      }

      const folder = mapGoogleDriveFileToStorageItem({
        id: 'folder-1',
        name: 'Projects',
        mimeType: 'application/vnd.google-apps.folder',
        size: '1024'
      });
      expect(folder.sizeBytes).toBeNull();
      expect(folder.formattedSize).toBe('--');
    });
  });

  describe('folder-scoped explorerReducer (FR-12, EC-13, EC-14)', () => {
    const fileB = makeItem('file-b', { name: 'B.pdf', sizeBytes: 1024, formattedSize: '1 KB' });
    const fileA = makeItem('file-a', { name: 'A.pdf', sizeBytes: 2048, formattedSize: '2 KB' });
    const folderC = makeFolder('folder-c', { name: 'Folder C' });
    const stateInFolderB: ExplorerState = {
      ...initialExplorerState,
      folderHistory: [
        { id: 'root', name: 'My Drive' },
        { id: 'folder-b', name: 'Folder B' }
      ],
      items: [fileB],
      selectedItemId: fileB.id,
      isLoading: false,
      isLoadingMore: false,
      nextPageToken: 'token-b',
      errorMessage: null
    };

    it('ignores stale directory data, append, and error actions from a different folder', () => {
      const staleActions: ExplorerAction[] = [
        {
          type: 'SET_DIRECTORY_DATA',
          payload: { items: [fileA], nextPageToken: 'token-a' },
          folderId: 'folder-a'
        },
        {
          type: 'APPEND_DIRECTORY_PAGE',
          payload: { items: [fileA], nextPageToken: 'token-a' },
          folderId: 'folder-a'
        },
        {
          type: 'SET_DIRECTORY_ERROR',
          payload: 'Stale folder error',
          folderId: 'folder-a'
        }
      ];

      for (const action of staleActions) {
        expect(explorerReducer(stateInFolderB, action)).toBe(stateInFolderB);
      }
    });

    it('applies matching folder actions and legacy actions without a folderId', () => {
      const matchingData = explorerReducer(stateInFolderB, {
        type: 'SET_DIRECTORY_DATA',
        payload: { items: [fileA], nextPageToken: 'next-a' },
        folderId: 'folder-b'
      });
      expect(matchingData.items).toEqual([fileA]);
      expect(matchingData.nextPageToken).toBe('next-a');

      const loadingMoreState: ExplorerState = { ...stateInFolderB, isLoadingMore: true };
      const matchingAppend = explorerReducer(loadingMoreState, {
        type: 'APPEND_DIRECTORY_PAGE',
        payload: { items: [fileA], nextPageToken: null },
        folderId: 'folder-b'
      });
      expect(matchingAppend.items.map((item) => item.id)).toEqual(['file-a', 'file-b']);
      expect(matchingAppend.nextPageToken).toBeNull();
      expect(matchingAppend.isLoadingMore).toBe(false);

      const matchingError = explorerReducer(stateInFolderB, {
        type: 'SET_DIRECTORY_ERROR',
        payload: 'Folder B failed',
        folderId: 'folder-b'
      });
      expect(matchingError.errorMessage).toBe('Folder B failed');
      expect(matchingError.isLoading).toBe(false);
      expect(matchingError.isLoadingMore).toBe(false);

      const legacyData = explorerReducer(stateInFolderB, {
        type: 'SET_DIRECTORY_DATA',
        payload: { items: [fileA], nextPageToken: null }
      });
      expect(legacyData.items).toEqual([fileA]);

      const legacyAppend = explorerReducer(stateInFolderB, {
        type: 'APPEND_DIRECTORY_PAGE',
        payload: { items: [fileA], nextPageToken: null }
      });
      expect(legacyAppend.items).toHaveLength(2);

      const legacyError = explorerReducer(stateInFolderB, {
        type: 'SET_DIRECTORY_ERROR',
        payload: 'Legacy error'
      });
      expect(legacyError.errorMessage).toBe('Legacy error');
    });

    it('clears previous items immediately when navigating or refreshing', () => {
      const navigated = explorerReducer(stateInFolderB, {
        type: 'NAVIGATE_TO_FOLDER_STACK',
        payload: [
          { id: 'root', name: 'My Drive' },
          { id: 'folder-c', name: 'Folder C' }
        ]
      });
      expect(navigated.items).toEqual([]);

      const entered = explorerReducer(stateInFolderB, {
        type: 'DOUBLE_CLICK_ITEM',
        payload: folderC
      });
      expect(entered.items).toEqual([]);

      const refreshed = explorerReducer(stateInFolderB, { type: 'REFRESH_DIRECTORY' });
      expect(refreshed.items).toEqual([]);

      const navigatedUp = explorerReducer(stateInFolderB, { type: 'NAVIGATE_UP' });
      expect(navigatedUp.items).toEqual([]);
    });
  });

  describe('rendered FileTableRow indicator contract (FR-1, FR-6, FR-9, FR-10, NFR-3, NFR-4)', () => {
    const report = makeItem('report', {
      name: 'Report.pdf',
      sizeBytes: 1280,
      formattedSize: '1.3 KB'
    });

    it('renders the plain indicator after Download then Details in reading order', () => {
      const html = renderToStaticMarkup(
        <FileTableRow item={report} showSize theme="light" language="en" />
      );

      const namePos = html.indexOf('>Report.pdf<');
      const downloadPos = html.indexOf('data-testid="item-download-btn"');
      const detailsPos = html.indexOf('data-testid="item-details-btn"');
      const sizePos = html.indexOf('data-testid="item-size-label"');

      expect(namePos).toBeGreaterThan(-1);
      expect(downloadPos).toBeGreaterThan(namePos);
      expect(detailsPos).toBeGreaterThan(downloadPos);
      expect(sizePos).toBeGreaterThan(detailsPos);

      const sizeTag = extractTag(html, 'item-size-label');
      expect(sizeTag).not.toBe('');
      expect(sizeTag).not.toContain('aria-label');
      expect(sizeTag).not.toContain('title=');
      expect(sizeTag).not.toContain('tabindex');
      expect(sizeTag).not.toContain('role=');
      expect(sizeTag).toContain('ml-2');
      expect(sizeTag).toContain('min-w-[64px]');
      expect(sizeTag).toContain('shrink-0');
      expect(sizeTag).toContain('text-right');
      expect(sizeTag).toContain('whitespace-nowrap');
      expect(sizeTag).toContain('font-mono');
      expect(sizeTag).toContain('text-[11px]');
      expect(sizeTag).toContain('text-[#7C8087]');
      expect(sizeTag).toContain('dark:text-[#6B7280]');
      expect(sizeTag).toContain('tabular-nums');
      expect(sizeTag).not.toContain('truncate');
      expect(sizeTag).not.toContain('overflow-hidden');
      expect(sizeTag).not.toContain('cursor-pointer');
      expect(extractSizeLabelTexts(html)).toEqual(['1.3 KB']);
    });

    it('omits the size node entirely when showSize is false', () => {
      const html = renderToStaticMarkup(
        <FileTableRow item={report} showSize={false} theme="light" language="en" />
      );

      expect(html).not.toContain('item-size-label');
      expect(extractSizeLabelTexts(html)).toEqual([]);
      expect(countOccurrences(html, /data-testid="item-download-btn"/g)).toBe(1);
      expect(countOccurrences(html, /data-testid="item-details-btn"/g)).toBe(1);
    });

    it('keeps button order, lets long names truncate, and never clips the longest values', () => {
      const longName =
        'Quarterly financial statement with a very long descriptive filename.pdf';
      const html = renderToStaticMarkup(
        <FileTableRow
          item={makeItem('long-report', {
            name: longName,
            sizeBytes: 1048474,
            formattedSize: '1023.9 KB'
          })}
          showSize
          language="en"
        />
      );

      const nameTag =
        html.match(/<span[^>]*title="Quarterly financial statement[^"]*"[^>]*>/)?.[0] ?? '';
      expect(nameTag).toContain('flex-1');
      expect(nameTag).toContain('min-w-0');
      expect(nameTag).toContain('truncate');

      const downloadTag = extractTag(html, 'item-download-btn');
      const detailsTag = extractTag(html, 'item-details-btn');
      expect(downloadTag).toContain('w-[26px]');
      expect(downloadTag).toContain('h-[26px]');
      expect(detailsTag).toContain('w-[26px]');
      expect(detailsTag).toContain('h-[26px]');
      expect(html.indexOf('data-testid="item-download-btn"')).toBeLessThan(
        html.indexOf('data-testid="item-details-btn"')
      );
      expect(extractTag(html, 'item-size-label')).toContain('min-w-[64px]');
      expect(extractSizeLabelTexts(html)).toEqual(['1023.9 KB']);

      const maxValueHtml = renderToStaticMarkup(
        <FileTableRow
          item={makeItem('huge', {
            sizeBytes: Number.MAX_SAFE_INTEGER,
            formattedSize: '8192 TB'
          })}
          showSize
        />
      );
      expect(extractSizeLabelTexts(maxValueHtml)).toEqual(['8192 TB']);
    });

    it('uses the same secondary metadata treatment in light and dark themes without extra labels', () => {
      for (const theme of ['light', 'dark'] as ThemeMode[]) {
        const html = renderToStaticMarkup(
          <FileTableRow item={report} showSize theme={theme} language="en" />
        );
        const sizeTag = extractTag(html, 'item-size-label');

        expect(sizeTag).toContain('font-mono');
        expect(sizeTag).toContain('text-[11px]');
        expect(sizeTag).toContain('text-[#7C8087]');
        expect(sizeTag).toContain('dark:text-[#6B7280]');
        expect(sizeTag).not.toContain('aria-label');
        expect(sizeTag).not.toContain('title=');
        expect(sizeTag).not.toContain('tabindex');
      }
    });

    it('keeps size text identical across interface languages', () => {
      const english = renderToStaticMarkup(
        <FileTableRow item={report} showSize language="en" />
      );
      const spanish = renderToStaticMarkup(
        <FileTableRow item={report} showSize language="es" />
      );

      expect(extractSizeLabelTexts(english)).toEqual(['1.3 KB']);
      expect(extractSizeLabelTexts(spanish)).toEqual(extractSizeLabelTexts(english));
    });
  });

  describe('rendered FileExplorer, ParentNavRow, and WorkspaceCanvas contracts', () => {
    const expectedLabels = ['--', '1.3 KB', '0 B', '--', '--', '--'];

    it('renders one indicator per item row outside Compact Width and none inside it', () => {
      const context = createExplorerContext(items);
      const standard = renderExplorer(context, { isCompactWidth: false });
      const compact = renderExplorer(context, { isCompactWidth: true });

      expect(extractSizeLabelTexts(standard)).toEqual(expectedLabels);
      expect(countOccurrences(standard, /data-testid="item-download-btn"/g)).toBe(items.length);
      expect(countOccurrences(standard, /data-testid="item-details-btn"/g)).toBe(items.length);
      expect(countOccurrences(standard, /data-testid="explorer-row-/g)).toBe(items.length);

      expect(extractSizeLabelTexts(compact)).toEqual([]);
      expect(compact).not.toContain('item-size-label');
      expect(countOccurrences(compact, /data-testid="item-download-btn"/g)).toBe(items.length);
      expect(countOccurrences(compact, /data-testid="item-details-btn"/g)).toBe(items.length);
      expect(countOccurrences(compact, /data-testid="explorer-row-/g)).toBe(items.length);
    });

    it('keeps the Explorer Actions Menu with no size heading in both languages (Spec 016 FR-1)', () => {
      for (const language of ['en', 'es'] as LanguageCode[]) {
        const html = renderExplorer(createExplorerContext(items), { language });
        const headerStart = html.indexOf('data-testid="explorer-actions-menu"');
        const headerEnd = html.indexOf('data-testid="explorer-row-folder-1"', headerStart);

        expect(headerStart).toBeGreaterThan(-1);
        expect(headerEnd).toBeGreaterThan(headerStart);

        const header = html.slice(headerStart, headerEnd);
        expect(header).toContain(language === 'en' ? 'Create Folder' : 'Crear carpeta');
        expect(header).toContain(language === 'en' ? 'Upload Files' : 'Subir archivos');
        expect(header).not.toContain('>Size<');
        expect(header).not.toContain('>Tamaño<');
        expect(header).not.toContain('item-size-label');
        expect(header).not.toContain('explorer_col_size');
      }
    });

    it('renders no size in the parent-navigation row and one fewer indicator than parent plus items', () => {
      const context = createExplorerContext([items[1]], {
        folderHistory: [
          { id: 'root', name: 'My Drive' },
          { id: 'folder-1', name: 'Projects' }
        ],
        currentFolder: { id: 'folder-1', name: 'Projects' },
        atRoot: false
      });
      const html = renderExplorer(context);

      expect(html).toContain('data-testid="explorer-parent-row"');
      expect(extractSizeLabelTexts(html)).toEqual(['1.3 KB']);

      const parentHtml = renderToStaticMarkup(
        <ParentNavRow onNavigateUp={noop} language="en" theme="light" />
      );
      expect(parentHtml).not.toContain('item-size-label');
      expect(parentHtml).not.toContain('>--<');
    });

    it('keeps loading, error, and empty states free of size placeholders', () => {
      const loading = renderExplorer(
        createExplorerContext([items[1]], { isLoading: true })
      );
      expect(loading).toContain('data-testid="explorer-loading-spinner"');
      expect(loading).not.toContain('item-size-label');

      const error = renderExplorer(
        createExplorerContext([items[1]], { errorMessage: 'Could not load folder' })
      );
      expect(error).toContain('data-testid="explorer-error-banner"');
      expect(error).not.toContain('item-size-label');

      const empty = renderExplorer(createExplorerContext([]));
      expect(empty).toContain('data-testid="explorer-empty-state"');
      expect(empty).not.toContain('item-size-label');
    });

    it('keeps size labels identical when switching interface language', () => {
      const context = createExplorerContext(items);
      const english = extractSizeLabelTexts(renderExplorer(context, { language: 'en' }));
      const spanish = extractSizeLabelTexts(renderExplorer(context, { language: 'es' }));

      expect(english).toEqual(expectedLabels);
      expect(spanish).toEqual(english);
    });

    it('forwards isCompactWidth through WorkspaceCanvas to the explorer', () => {
      const context = createExplorerContext(items);
      const standard = renderWorkspace(context, false);
      const compact = renderWorkspace(context, true);

      expect(extractSizeLabelTexts(standard)).toEqual(expectedLabels);
      expect(extractSizeLabelTexts(compact)).toEqual([]);
      expect(compact).not.toContain('item-size-label');
    });
  });

  describe('compact-width threshold and wiring contracts (FR-13, FR-14, NFR-2, NFR-6)', () => {
    it('uses the existing Compact Width threshold at 804px', () => {
      expect(isCompactPanelWidth(803)).toBe(true);
      expect(isCompactPanelWidth(804)).toBe(false);
      expect(isCompactPanelWidth(undefined)).toBe(false);
    });

    it('threads the existing shell isCompactWidth to rows without a new listener or breakpoint', () => {
      const appShellSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
        'utf-8'
      );
      const workspaceSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/shell/WorkspaceCanvas.tsx'),
        'utf-8'
      );
      const explorerSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
        'utf-8'
      );
      const rowSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/explorer/FileTableRow.tsx'),
        'utf-8'
      );
      const shellHookSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/hooks/useShellState.ts'),
        'utf-8'
      );

      const workspaceStart = appShellSource.indexOf('<WorkspaceCanvas');
      const workspaceBlock = appShellSource.slice(
        workspaceStart,
        appShellSource.indexOf('/>', workspaceStart)
      );
      expect(workspaceStart).toBeGreaterThan(-1);
      expect(workspaceBlock).toContain('isCompactWidth={isCompactWidth}');

      expect(workspaceSource).toContain('isCompactWidth?: boolean');
      expect(workspaceSource).toContain('isCompactWidth={isCompactWidth}');
      expect(explorerSource).toContain('isCompactWidth?: boolean');
      expect(explorerSource).toContain('showSize={!isCompactWidth}');
      expect(rowSource).toContain('showSize?: boolean');
      expect(rowSource).toContain('resolveItemSizeLabel');

      expect(rowSource).not.toContain('isCompactPanelWidth');
      expect(rowSource).not.toContain('innerWidth');
      expect(rowSource).not.toContain('matchMedia');
      expect(rowSource).not.toContain('addEventListener');
      expect(explorerSource).not.toContain('isCompactPanelWidth');
      expect(explorerSource).not.toContain('innerWidth');
      expect(explorerSource).not.toContain('matchMedia');
      expect(shellHookSource).toContain('isCompactPanelWidth(window.innerWidth)');
    });

    it('derives row sizes from existing listing items without adding provider requests', () => {
      const rowSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/explorer/FileTableRow.tsx'),
        'utf-8'
      );
      const explorerSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
        'utf-8'
      );
      const hookSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/hooks/useDriveExplorer.ts'),
        'utf-8'
      );

      expect(rowSource).not.toContain('window.api');
      expect(rowSource).not.toContain('listDirectory');
      expect(explorerSource).not.toContain('window.api');
      expect(explorerSource).not.toContain('listDirectory');
      expect(countOccurrences(hookSource, /\.listDirectory\(\{/g)).toBe(3);
      expect(hookSource).toContain("type: 'SET_DIRECTORY_DATA'");
      expect(hookSource).toContain("type: 'APPEND_DIRECTORY_PAGE'");
      expect(hookSource).toContain("type: 'SET_DIRECTORY_ERROR'");
      expect(countOccurrences(hookSource, /folderId: targetFolderId/g)).toBeGreaterThanOrEqual(6);
    });
  });
});
