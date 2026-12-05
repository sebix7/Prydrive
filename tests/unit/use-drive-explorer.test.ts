import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  initialExplorerState,
  explorerReducer,
  getRowSelectionClasses
} from '../../src/shared/explorer-helpers';
import { resolveWorkspaceView } from '../../src/shared/shell-state';
import type { StorageItem } from '../../src/shared/types';

const sampleFolder: StorageItem = {
  id: 'folder-projects',
  name: 'Projects 2026',
  mimeType: 'application/vnd.google-apps.folder',
  isDirectory: true,
  sizeBytes: null,
  formattedSize: '--',
  createdAt: '2026-01-10T10:00:00.000Z',
  formattedCreatedAt: '10/01/2026 07:00:00',
  iconType: 'folder',
  isShortcut: false
};

const sampleFile: StorageItem = {
  id: 'file-budget',
  name: 'Budget.xlsx',
  mimeType: 'application/vnd.google-apps.spreadsheet',
  isDirectory: false,
  sizeBytes: 347136,
  formattedSize: '339 KB',
  createdAt: '2026-01-12T14:30:00.000Z',
  formattedCreatedAt: '12/01/2026 11:30:00',
  iconType: 'spreadsheet',
  isShortcut: false
};

const sampleShortcut: StorageItem = {
  id: 'shortcut-shared',
  name: 'Shared Roadmap Shortcut',
  mimeType: 'application/vnd.google-apps.shortcut',
  isDirectory: false,
  sizeBytes: null,
  formattedSize: '--',
  createdAt: '2026-01-15T09:00:00.000Z',
  formattedCreatedAt: '15/01/2026 06:00:00',
  iconType: 'shortcut',
  isShortcut: true
};

describe('Drive Explorer State, Selection & Unified Rail Access (US-3 / T3)', () => {
  it('should highlight a file or folder row when single-clicked (FR-11)', () => {
    expect(initialExplorerState.selectedItemId).toBeNull();

    // Select a file row
    const afterFileClick = explorerReducer(initialExplorerState, {
      type: 'SELECT_ITEM',
      payload: sampleFile.id
    });
    expect(afterFileClick.selectedItemId).toBe('file-budget');

    // Switch selection to a folder row
    const afterFolderClick = explorerReducer(afterFileClick, {
      type: 'SELECT_ITEM',
      payload: sampleFolder.id
    });
    expect(afterFolderClick.selectedItemId).toBe('folder-projects');
  });

  it('should return distinct visual classes for selected vs unselected rows (Spec 006 FR-12, FR-13, NFR-3)', () => {
    const selectedClasses = getRowSelectionClasses(true);
    const unselectedClasses = getRowSelectionClasses(false);

    expect(selectedClasses).toContain('bg-[#1C2D52]');
    expect(selectedClasses).toContain('text-[#3B66FF]');
    expect(selectedClasses).toContain('border-l-[3px]');
    expect(unselectedClasses).toContain('text-[#F3F4F6]');
    expect(unselectedClasses).not.toContain('bg-[#1C2D52]');
  });

  it('should clear active selection when double-clicking a folder to navigate inside (FR-6)', () => {
    const stateWithSelection = {
      ...initialExplorerState,
      items: [sampleFolder, sampleFile],
      selectedItemId: sampleFolder.id,
      isLoading: false
    };

    const nextState = explorerReducer(stateWithSelection, {
      type: 'DOUBLE_CLICK_ITEM',
      payload: sampleFolder
    });

    expect(nextState.selectedItemId).toBeNull();
    expect(nextState.folderHistory).toHaveLength(2);
    expect(nextState.folderHistory[1]).toEqual({
      id: 'folder-projects',
      name: 'Projects 2026'
    });
    expect(nextState.isLoading).toBe(true);
    expect(nextState.items).toEqual([]);
  });

  it('should clear active selection when ascending to parent folder via "..." (FR-9)', () => {
    const stateInSubfolder = {
      ...initialExplorerState,
      folderHistory: [
        { id: 'root', name: 'My Drive' },
        { id: 'folder-projects', name: 'Projects 2026' }
      ],
      items: [sampleFile],
      selectedItemId: sampleFile.id,
      isLoading: false
    };

    const nextState = explorerReducer(stateInSubfolder, {
      type: 'NAVIGATE_UP'
    });

    expect(nextState.selectedItemId).toBeNull();
    expect(nextState.folderHistory).toHaveLength(1);
    expect(nextState.folderHistory[0].id).toBe('root');
    expect(nextState.isLoading).toBe(true);
    expect(nextState.items).toEqual([]);
  });

  it('should perform a safe no-op when double-clicking a regular file or shortcut (FR-7, EC-5)', () => {
    const populatedState = {
      ...initialExplorerState,
      items: [sampleFolder, sampleFile, sampleShortcut],
      selectedItemId: sampleFile.id,
      isLoading: false
    };

    // Double-clicking a regular file does nothing
    const afterFileDoubleClick = explorerReducer(populatedState, {
      type: 'DOUBLE_CLICK_ITEM',
      payload: sampleFile
    });
    expect(afterFileDoubleClick).toEqual(populatedState);
    expect(afterFileDoubleClick.folderHistory).toHaveLength(1);
    expect(afterFileDoubleClick.selectedItemId).toBe(sampleFile.id);
    expect(afterFileDoubleClick.isLoading).toBe(false);

    // Double-clicking a shortcut does nothing (EC-5)
    const afterShortcutDoubleClick = explorerReducer(populatedState, {
      type: 'DOUBLE_CLICK_ITEM',
      payload: sampleShortcut
    });
    expect(afterShortcutDoubleClick).toEqual(populatedState);
    expect(afterShortcutDoubleClick.folderHistory).toHaveLength(1);
    expect(afterShortcutDoubleClick.isLoading).toBe(false);
  });

  it('should display the unified Google Drive file explorer for both Prydrive and Google Drive navigation rail buttons (FR-4)', () => {
    expect(resolveWorkspaceView('prydrive')).toBe('google-drive');
    expect(resolveWorkspaceView('google-drive')).toBe('google-drive');
  });

  it('should verify AppShell passes onRefreshQuota to DriveExplorerProvider and useDriveExplorer invokes it on refresh', () => {
    const appShellSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
      'utf-8'
    );
    expect(appShellSource).toContain('<DriveExplorerProvider onRefreshQuota={onRefreshQuota}>');

    const hookSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/hooks/useDriveExplorer.ts'),
      'utf-8'
    );
    expect(hookSource).toContain('onRefreshQuotaRef.current = options?.onRefreshQuota');
    expect(hookSource).toContain('onRefreshQuotaRef.current()');
  });
});
