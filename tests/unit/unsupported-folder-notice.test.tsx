import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { UnsupportedFolderNotice } from '../../src/renderer/src/components/explorer/UnsupportedFolderNotice';
import { classifyDroppedEntries } from '../../src/shared/upload-drop';
import { getTranslation } from '../../src/shared/i18n/translations';
import type { LanguageCode } from '../../src/shared/types';

const noop = (): void => {};

const renderNotice = (language: LanguageCode, kind: 'mixed' | 'directories_only'): string =>
  renderToStaticMarkup(
    <UnsupportedFolderNotice kind={kind} language={language} onDismiss={noop} />
  );

describe('UnsupportedFolderNotice (Spec 016 T2 / US-3? US-1 / FR-4, FR-51, FR-52, NFR-5, NFR-6)', () => {
  it('renders a dismissible role=status banner localized in English and Spanish', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      for (const kind of ['mixed', 'directories_only'] as const) {
        const html = renderNotice(language, kind);
        const banner = html.match(/<div[^>]*data-testid="unsupported-folder-notice"[^>]*>/)?.[0] ?? '';
        expect(banner).toContain('role="status"');
        expect(html).toContain(getTranslation(language, `upload_notice_${kind}`));
        expect(html).toContain('data-testid="unsupported-folder-notice-dismiss"');
        expect(html).toContain(getTranslation(language, 'transfer_notice_dismiss'));
      }
    }

    expect(getTranslation('en', 'upload_notice_mixed')).toContain('Folders are not supported');
    expect(getTranslation('es', 'upload_notice_mixed')).toContain('Las carpetas no son compatibles');
    expect(getTranslation('en', 'upload_notice_directories_only')).not.toBe(
      getTranslation('en', 'upload_notice_mixed')
    );
  });

  it('sits directly below the breadcrumb row at the top of the explorer content area (Change 36)', () => {
    const explorerSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
      'utf-8'
    );
    const menuPos = explorerSource.indexOf('<ExplorerActionsMenu');
    const noticePos = explorerSource.indexOf('<UnsupportedFolderNotice');
    expect(menuPos).toBeGreaterThan(-1);
    expect(noticePos).toBeGreaterThan(menuPos);
    expect(noticePos).toBeLessThan(explorerSource.indexOf('explorer-loading-spinner'));
    // The notice sits above the scrollable table body, not inside it.
    expect(noticePos).toBeLessThan(explorerSource.indexOf('data-testid="explorer-table-body"'));
  });

  it('classifies dropped entries: files enqueue, directories are ignored with a notice, non-files change nothing', () => {
    const fileOnly = classifyDroppedEntries([
      { kind: 'file', name: 'a.pdf', path: '/tmp/a.pdf', size: 10 }
    ]);
    expect(fileOnly.files).toHaveLength(1);
    expect(fileOnly.notice).toBeNull();
    expect(fileOnly.clearNotice).toBe(true);

    const mixed = classifyDroppedEntries([
      { kind: 'directory' },
      { kind: 'file', name: 'a.pdf', path: '/tmp/a.pdf', size: 10 }
    ]);
    expect(mixed.files).toHaveLength(1);
    expect(mixed.notice).toBe('mixed');
    expect(mixed.clearNotice).toBe(false);

    const directoryOnly = classifyDroppedEntries([{ kind: 'directory' }]);
    expect(directoryOnly.files).toEqual([]);
    expect(directoryOnly.notice).toBe('directories_only');

    const nonFile = classifyDroppedEntries([{ kind: 'other' }]);
    expect(nonFile.files).toEqual([]);
    expect(nonFile.notice).toBeNull();
    expect(nonFile.clearNotice).toBe(false);
  });

  it('clears the notice on dismissal, navigation, and a clean drop in useDriveExplorer', () => {
    const hookSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/hooks/useDriveExplorer.ts'),
      'utf-8'
    );
    expect(hookSource).toContain('currentFolderId');
    expect(hookSource).toContain('unsupportedFolderNotice');
    expect(hookSource).toContain('dismissUnsupportedFolderNotice');
    expect(hookSource).toContain('handleDrop');
    expect(hookSource).toContain('setUnsupportedFolderNotice(null)');
    expect(hookSource).toContain('window.api.upload.startUpload');
  });
});
