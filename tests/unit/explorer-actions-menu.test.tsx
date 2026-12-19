import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ExplorerActionsMenu } from '../../src/renderer/src/components/explorer/ExplorerActionsMenu';
import { getTranslation } from '../../src/shared/i18n/translations';
import type { LanguageCode } from '../../src/shared/types';

const noop = (): void => {};

const renderMenu = (
  language: LanguageCode,
  options: { disabled?: boolean; theme?: 'light' | 'dark' } = {}
): string =>
  renderToStaticMarkup(
    <ExplorerActionsMenu
      language={language}
      theme={options.theme ?? 'light'}
      disabled={options.disabled}
      onCreateFolder={noop}
      onUploadFiles={noop}
    />
  );

describe('ExplorerActionsMenu (Spec 016 T2 / US-1 / FR-1, FR-49, FR-50, NFR-5, NFR-6, EC-41)', () => {
  it('renders exactly Create Folder then Upload Files in both languages', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const html = renderMenu(language);
      const createPos = html.indexOf('data-testid="create-folder-btn"');
      const uploadPos = html.indexOf('data-testid="upload-files-btn"');

      expect(createPos).toBeGreaterThan(-1);
      expect(uploadPos).toBeGreaterThan(createPos);
      expect(html).toContain(getTranslation(language, 'explorer_action_create_folder'));
      expect(html).toContain(getTranslation(language, 'explorer_action_upload_files'));
    }

    expect(getTranslation('en', 'explorer_action_create_folder')).toBe('Create Folder');
    expect(getTranslation('es', 'explorer_action_create_folder')).toBe('Crear carpeta');
    expect(getTranslation('en', 'explorer_action_upload_files')).toBe('Upload Files');
    expect(getTranslation('es', 'explorer_action_upload_files')).toBe('Subir archivos');
  });

  it('exposes menu semantics, keyboard-operable items, visible focus, and right-aligned breadcrumb-row surface', () => {
    const html = renderMenu('en');
    const menuTag = html.match(/<div[^>]*data-testid="explorer-actions-menu"[^>]*>/)?.[0] ?? '';

    expect(menuTag).toContain('role="menu"');
    expect(menuTag).toContain('shrink-0');
    expect(menuTag).toContain('h-8');
    expect(menuTag).toContain('font-mono');
    expect(menuTag).toContain('bg-[#F2F0EA]');
    expect(menuTag).toContain('dark:bg-[#15181E]');
    expect(menuTag).toContain('border-[#C9C6BD]');
    expect(menuTag).toContain('dark:border-[#2C323D]');
    // Change 36: the menu has no own sticky row anymore.
    expect(menuTag).not.toContain('sticky');
    expect(menuTag).not.toContain('h-9');

    expect(html.match(/role="menuitem"/g)?.length).toBe(2);
    expect(html).toContain('type="button"');
    expect(html).toContain('focus-visible:ring');
  });

  it('is enabled in normal states and disabled only during sign-out or teardown', () => {
    const enabled = renderMenu('en');
    const enabledCreate = enabled.match(/<button[^>]*data-testid="create-folder-btn"[^>]*>/)?.[0] ?? '';
    const enabledUpload = enabled.match(/<button[^>]*data-testid="upload-files-btn"[^>]*>/)?.[0] ?? '';
    expect(enabledCreate).not.toContain('disabled=""');
    expect(enabledUpload).not.toContain('disabled=""');

    const disabled = renderMenu('en', { disabled: true });
    const disabledCreate = disabled.match(/<button[^>]*data-testid="create-folder-btn"[^>]*>/)?.[0] ?? '';
    const disabledUpload = disabled.match(/<button[^>]*data-testid="upload-files-btn"[^>]*>/)?.[0] ?? '';
    expect(disabledCreate).toContain('disabled=""');
    expect(disabledUpload).toContain('disabled=""');
  });

  it('replaces the old Type/Name column header in FileExplorer, sits in the right corner of the breadcrumb row, and renders no separate actions row', () => {
    const explorerSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
      'utf-8'
    );
    expect(explorerSource).toContain('<ExplorerActionsMenu');
    expect(explorerSource).not.toContain('data-testid="explorer-table-header"');
    expect(explorerSource).not.toContain('explorer_col_type');
    expect(explorerSource).not.toContain('explorer_col_name');
    expect(explorerSource.indexOf('<ExplorerActionsMenu')).toBeLessThan(
      explorerSource.indexOf('explorer-loading-spinner')
    );

    // Change 36: both components share the breadcrumb row, in order, once each.
    const rowStart = explorerSource.indexOf('data-testid="explorer-breadcrumb-row"');
    const breadcrumbPos = explorerSource.indexOf('<ExplorerBreadcrumbBar');
    const menuPos = explorerSource.indexOf('<ExplorerActionsMenu');
    expect(rowStart).toBeGreaterThan(-1);
    expect(breadcrumbPos).toBeGreaterThan(rowStart);
    expect(menuPos).toBeGreaterThan(breadcrumbPos);
    expect(explorerSource.match(/<ExplorerActionsMenu/g)?.length).toBe(1);
    expect(explorerSource.match(/<ExplorerBreadcrumbBar/g)?.length).toBe(1);
    // The menu must be outside the scrollable table body.
    const tableBodyPos = explorerSource.indexOf('data-testid="explorer-table-body"');
    expect(tableBodyPos).toBeGreaterThan(menuPos);
  });
});
