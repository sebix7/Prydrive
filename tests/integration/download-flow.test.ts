import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, sep as pathSep } from 'node:path';
import { getTranslation } from '../../src/shared/i18n/translations';
import {
  getTransferQueueSummary,
  hasInFlightTransfers,
  partitionTransfersByStatus
} from '../../src/shared/download-helpers';
import type { DownloadTransferItem } from '../../src/shared/types';

describe('Download Action Button & Row Clearance Flow (Spec 012 US-1 / T1 / FR-1, FR-2, FR-3.1, FR-11, EC-1)', () => {
  const fileRowSource = readFileSync(
    resolve(__dirname, '../../src/renderer/src/components/explorer/FileTableRow.tsx'),
    'utf-8'
  );
  const parentRowSource = readFileSync(
    resolve(__dirname, '../../src/renderer/src/components/explorer/ParentNavRow.tsx'),
    'utf-8'
  );
  const explorerSource = readFileSync(
    resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
    'utf-8'
  );

  describe('Download Action Button DOM & Swiss Archive Geometry (FR-1, FR-2, NFR-1)', () => {
    it('should render a 26px x 26px geometric button with 4px border radius and Download icon (FR-1)', () => {
      expect(fileRowSource).toContain('data-testid="item-download-btn"');
      expect(fileRowSource).toContain('w-[26px]');
      expect(fileRowSource).toContain('h-[26px]');
      expect(fileRowSource).toContain('rounded-[4px]');
      expect(fileRowSource).toContain('Download');
      expect(fileRowSource).toContain('w-3.5 h-3.5');
      expect(fileRowSource).toContain('gap-1.5');
      expect(fileRowSource).toContain('pr-16');
    });

    it('should apply Swiss Archive structural borders, elevated surfaces, and Klein Blue hover transitions (FR-1, FR-2, NFR-1)', () => {
      expect(fileRowSource).toContain('border-[#C9C6BD]');
      expect(fileRowSource).toContain('dark:border-[#2C323D]');
      expect(fileRowSource).toContain('bg-[#FFFFFF]');
      expect(fileRowSource).toContain('dark:bg-[#181C23]');
      expect(fileRowSource).toContain('hover:border-[#1B44E8]');
      expect(fileRowSource).toContain('dark:hover:border-[#3B66FF]');
      expect(fileRowSource).toContain('hover:bg-[#ECEAE3]');
      expect(fileRowSource).toContain('dark:hover:bg-[#1E232C]');
      expect(fileRowSource).toContain('text-[#7C8087]');
      expect(fileRowSource).toContain('dark:text-[#6B7280]');
      expect(fileRowSource).toContain('hover:text-[#1B44E8]');
      expect(fileRowSource).toContain('dark:hover:text-[#3B66FF]');
    });
  });

  describe('Bilingual Native Tooltip & Accessibility Attributes (FR-2, FR-12, NFR-3)', () => {
    it('should retrieve localized tooltip strings in English and Spanish (FR-12)', () => {
      expect(getTranslation('en', 'download_tooltip')).toBe('Download');
      expect(getTranslation('es', 'download_tooltip')).toBe('Descargar');
    });

    it('should bind native title, aria-label, and keyboard focusability tabIndex={0} (FR-2, NFR-3)', () => {
      expect(fileRowSource).toContain("title={getTranslation(language, 'download_tooltip')}");
      expect(fileRowSource).toContain("aria-label={getTranslation(language, 'download_tooltip')}");
      expect(fileRowSource).toContain('tabIndex={0}');
      expect(fileRowSource).toContain('type="button"');
    });
  });

  describe('Event Propagation & Selection Decoupling (FR-3.1, EC-1)', () => {
    it('should stop event propagation on click and delegate to onDownload (FR-3.1)', () => {
      expect(fileRowSource).toContain('e.stopPropagation()');
      expect(fileRowSource).toContain('onDownload?.(item, e.currentTarget)');
    });

    it('should stop event propagation on double-click preventing navigation or selection reset (EC-1)', () => {
      expect(fileRowSource).toContain('onDoubleClick={(e) => {');
      expect(fileRowSource).toContain('e.stopPropagation();');
    });

    it('should activate via Enter and Space keydown stopping propagation and preventing scroll (FR-3.1, EC-1)', () => {
      expect(fileRowSource).toContain("e.key === 'Enter' || e.key === ' '");
      expect(fileRowSource).toContain('e.preventDefault()');
      expect(fileRowSource).toContain('onDownload?.(item, e.currentTarget)');
    });
  });

  describe('Parent Navigation Row Exclusion (FR-11)', () => {
    it('should ensure virtual parent row ("...") never renders any download action button', () => {
      expect(parentRowSource).not.toContain('item-download-btn');
      expect(parentRowSource).not.toContain('download_tooltip');
    });
  });

  describe('FileExplorer Wiring (US-1)', () => {
    it('should pass onDownload handler down to FileTableRow', () => {
      expect(explorerSource).toContain('onDownload=');
    });

    it('should apply pr-16 clearance to table header and parent nav row', () => {
      expect(explorerSource).toContain('pr-16');
      expect(parentRowSource).toContain('pr-16');
    });
  });

  describe('Main Process Sequential Streaming Pipeline & Queue Manager (Spec 012 US-2 / T2 / FR-3.2, FR-3.3, FR-3.4, FR-4, NFR-2, NFR-3, EC-2, EC-5, EC-6, EC-10)', () => {
    const queueManagerSource = (() => {
      try {
        return readFileSync(resolve(__dirname, '../../src/main/core/download-queue-manager.ts'), 'utf-8');
      } catch {
        return '';
      }
    })();
    const streamSource = (() => {
      try {
        return readFileSync(resolve(__dirname, '../../src/main/operations/download-stream.ts'), 'utf-8');
      } catch {
        return '';
      }
    })();
    const ipcSource = (() => {
      try {
        return readFileSync(resolve(__dirname, '../../src/main/ipc/download-ipc.ts'), 'utf-8');
      } catch {
        return '';
      }
    })();
    const preloadSource = readFileSync(
      resolve(__dirname, '../../src/preload/index.ts'),
      'utf-8'
    );
    const preloadDtsSource = readFileSync(
      resolve(__dirname, '../../src/preload/index.d.ts'),
      'utf-8'
    );
    const ipcChannelsSource = readFileSync(
      resolve(__dirname, '../../src/shared/ipc-channels.ts'),
      'utf-8'
    );

    it('should define strongly typed download IPC channels in ipc-channels.ts', () => {
      expect(ipcChannelsSource).toContain('DOWNLOAD_START');
      expect(ipcChannelsSource).toContain('DOWNLOAD_CANCEL');
      expect(ipcChannelsSource).toContain('DOWNLOAD_RETRY');
      expect(ipcChannelsSource).toContain('DOWNLOAD_OPEN_FOLDER');
      expect(ipcChannelsSource).toContain('DOWNLOAD_GET_SETTINGS');
      expect(ipcChannelsSource).toContain('DOWNLOAD_SET_SETTINGS');
      expect(ipcChannelsSource).toContain('DOWNLOAD_SELECT_DIRECTORY');
      expect(ipcChannelsSource).toContain('DOWNLOAD_PROGRESS_EVENT');
    });

    it('should expose typed window.api.download bridge in preload', () => {
      expect(preloadSource).toContain('download:');
      expect(preloadSource).toContain('startDownload:');
      expect(preloadSource).toContain('cancelDownload:');
      expect(preloadSource).toContain('retryDownload:');
      expect(preloadSource).toContain('openContainingFolder:');
      expect(preloadSource).toContain('getSettings:');
      expect(preloadSource).toContain('setSettings:');
      expect(preloadSource).toContain('selectDownloadDirectory:');
      expect(preloadSource).toContain('onProgress:');

      expect(preloadDtsSource).toContain('download: {');
      expect(preloadDtsSource).toContain('startDownload:');
      expect(preloadDtsSource).toContain('cancelDownload:');
      expect(preloadDtsSource).toContain('retryDownload:');
    });

    it('should enforce sequential FIFO execution with 1 active download at a time in DownloadQueueManager (FR-3.3)', () => {
      expect(queueManagerSource).toContain('class DownloadQueueManager');
      expect(queueManagerSource).toContain('activeTransfer');
      expect(queueManagerSource).toContain('status === \'queued\'');
      expect(queueManagerSource).toContain('processQueue');
    });

    it('should handle cancellation by aborting active streams and cleaning up partial files (EC-3)', () => {
      expect(queueManagerSource).toContain('cancel(');
      expect(queueManagerSource).toContain('abort(');
      expect(queueManagerSource).toContain('unlinkSync');
    });

    it('should implement folder streaming compression via archiver with error resilience logging (FR-4, EC-5, EC-10)', () => {
      expect(streamSource).toContain('archiver');
      expect(streamSource).toContain('createWriteStream');
      expect(streamSource).toContain('_descarga_advertencias.txt');
    });

    it('should implement filename collision resolution in queue manager (EC-6)', () => {
      expect(queueManagerSource).toContain('resolveNextAvailableFilename');
    });

    it('should register IPC handlers for all download operations in download-ipc.ts', () => {
      expect(ipcSource).toContain('IPC_CHANNELS.DOWNLOAD_START');
      expect(ipcSource).toContain('IPC_CHANNELS.DOWNLOAD_CANCEL');
      expect(ipcSource).toContain('IPC_CHANNELS.DOWNLOAD_RETRY');
      expect(ipcSource).toContain('IPC_CHANNELS.DOWNLOAD_OPEN_FOLDER');
    });
  });

  describe('Google Workspace Export Format Selection Menu (Spec 012 US-3 / T3 / FR-5, FR-12)', () => {
    const exportMenuSource = (() => {
      try {
        return readFileSync(resolve(__dirname, '../../src/renderer/src/components/explorer/WorkspaceExportMenu.tsx'), 'utf-8');
      } catch {
        return '';
      }
    })();

    it('should render WorkspaceExportMenu component with Swiss Archive styling and data-testid attributes (FR-5, NFR-1)', () => {
      expect(exportMenuSource).toContain('data-testid="workspace-export-menu"');
      expect(exportMenuSource).toContain('export-option-');
      expect(exportMenuSource).toContain('resolveWorkspaceExportOptions');
      expect(exportMenuSource).toContain('calculatePopoverPosition');
    });

    it('should declare bilingual translations for all export formats in English and Spanish (FR-12)', () => {
      expect(getTranslation('en', 'export_menu_title')).toBe('Format');
      expect(getTranslation('es', 'export_menu_title')).toBe('Formato');
      expect(getTranslation('en', 'export_format_pdf')).toContain('PDF');
      expect(getTranslation('es', 'export_format_pdf')).toContain('PDF');
      expect(getTranslation('en', 'export_format_docx')).toContain('Word');
      expect(getTranslation('es', 'export_format_docx')).toContain('Word');
      expect(getTranslation('en', 'export_format_xlsx')).toContain('Excel');
      expect(getTranslation('es', 'export_format_xlsx')).toContain('Excel');
      expect(getTranslation('en', 'export_format_pptx')).toContain('PowerPoint');
      expect(getTranslation('es', 'export_format_pptx')).toContain('PowerPoint');
    });

    it('should wire WorkspaceExportMenu in FileExplorer on Google Workspace document rows (FR-5)', () => {
      expect(explorerSource).toContain('WorkspaceExportMenu');
      expect(explorerSource).toContain('exportMenuTarget');
      expect(explorerSource).toContain('resolveWorkspaceExportOptions');
    });

    it('should dynamically re-anchor WorkspaceExportMenu on window resize, maximize, and table layout changes', () => {
      expect(explorerSource).toContain('exportTriggerRef.current.getBoundingClientRect()');
      expect(explorerSource).toContain('triggerElement={exportTriggerRef.current}');
    });

    it('should use localized close aria-label in WorkspaceExportMenu instead of hardcoded English (FR-12)', () => {
      expect(exportMenuSource).not.toContain('aria-label="Close"');
      expect(exportMenuSource).toContain("aria-label={getTranslation(language, 'about_close')}");
    });
  });

  describe('Floating Transfer Trigger & Hover Expansion (Spec 012 US-4 / T4 / FR-6, NFR-1, EC-7)', () => {
    const floatingTriggerSource = (() => {
      try {
        return readFileSync(
          resolve(__dirname, '../../src/renderer/src/components/transfer/FloatingTransferTrigger.tsx'),
          'utf-8'
        );
      } catch {
        return '';
      }
    })();

    const downloadContextSource = (() => {
      try {
        return readFileSync(
          resolve(__dirname, '../../src/renderer/src/context/DownloadContext.tsx'),
          'utf-8'
        );
      } catch {
        return '';
      }
    })();

    const appShellSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
      'utf-8'
    );

    it('should render FloatingTransferTrigger at bottom-3 right-3 in resting 40px x 40px state with Drive emblem and download badge (FR-6.1, NFR-1)', () => {
      expect(floatingTriggerSource).toContain('data-testid="floating-transfer-trigger"');
      expect(floatingTriggerSource).toContain('bottom-3');
      expect(floatingTriggerSource).toContain('right-3');
      expect(floatingTriggerSource).toContain('w-10');
      expect(floatingTriggerSource).toContain('h-10');
      expect(floatingTriggerSource).toContain('rounded-[6px]');
      expect(floatingTriggerSource).toContain('GoogleDriveLogo');
      expect(floatingTriggerSource).toContain('border-[#C9C6BD]');
      expect(floatingTriggerSource).toContain('dark:border-[#2C323D]');
      expect(floatingTriggerSource).toContain('bg-[#FFFFFF]');
      expect(floatingTriggerSource).toContain('dark:bg-[#181C23]');
    });

    it('should expand horizontally to the left to 260px on hover displaying active filename, progress bar, percentage, and queue counter (FR-6.2)', () => {
      expect(floatingTriggerSource).toContain('w-[260px]');
      expect(floatingTriggerSource).toContain('onMouseEnter');
      expect(floatingTriggerSource).toContain('onMouseLeave');
      expect(floatingTriggerSource).toContain('data-testid="floating-transfer-progress-bar"');
      expect(floatingTriggerSource).toContain('bg-[#1B44E8]');
      expect(floatingTriggerSource).toContain('dark:bg-[#3B66FF]');
      expect(floatingTriggerSource).toContain('transfer_queue_count');
      expect(floatingTriggerSource).toContain('progressPercent');
    });

    it('should hide immediately when the last transfer leaves the active group and never use a timer (Spec 014 FR-17, FR-18, NFR-6)', () => {
      expect(floatingTriggerSource).not.toContain('FLOATING_TRIGGER_GRACE_MS');
      expect(floatingTriggerSource).not.toContain('setTimeout');
      expect(floatingTriggerSource).not.toContain('clearTimeout');
      expect(floatingTriggerSource).not.toContain('graceTimeoutRef');
      expect(floatingTriggerSource).not.toContain('isModalOpen');
      expect(floatingTriggerSource).toContain('hasInFlightTransfers');
      expect(floatingTriggerSource).toContain('getTransferQueueSummary');
    });

    it('should declare bilingual translations for floating transfer trigger and queue counter (FR-6.2, FR-12)', () => {
      expect(getTranslation('en', 'transfer_floating_active')).toBe('Active downloads');
      expect(getTranslation('es', 'transfer_floating_active')).toBe('Descargas activas');
      expect(getTranslation('en', 'transfer_queue_count', { current: 1, total: 3 })).toBe('1 of 3');
      expect(getTranslation('es', 'transfer_queue_count', { current: 1, total: 3 })).toBe('1 de 3');
    });

    it('should provide DownloadContext subscribing to window.api.download.onProgress and wrap AppShell (FR-6, EC-7)', () => {
      expect(downloadContextSource).toContain('DownloadProvider');
      expect(downloadContextSource).toContain('useDownloadContext');
      expect(downloadContextSource).toContain('onProgress');
      expect(downloadContextSource).toContain('upsertTransferItem');
      expect(appShellSource).toContain('DownloadProvider');
    });

    it('should mount FloatingTransferTrigger inside FileExplorer canvas and connect download actions to DownloadContext (FR-6)', () => {
      expect(explorerSource).toContain('FloatingTransferTrigger');
      expect(explorerSource).toContain('useDownloadContext');
    });
  });

  describe('Immediate Floating Widget Hiding (Spec 014 US-2 / T2 / FR-15, FR-17, FR-18, FR-19, FR-20, NFR-6)', () => {
    const floatingTriggerSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/transfer/FloatingTransferTrigger.tsx'),
      'utf-8'
    );
    const explorerSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
      'utf-8'
    );
    const queueModalSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/transfer/DownloadQueueModal.tsx'),
      'utf-8'
    );

    const transfer = (
      id: string,
      status: DownloadTransferItem['status'],
      terminalAt?: number
    ): DownloadTransferItem => ({
      id,
      driveItemId: `drive-${id}`,
      name: `${id}.bin`,
      isDirectory: false,
      iconType: 'file',
      status,
      transferredBytes: 0,
      totalBytes: 100,
      progressPercent: 0,
      destinationPath: `/downloads/${id}.bin`,
      terminalAt
    });

    it('should derive visibility from the active group with no visibility state or timer (FR-17, NFR-6)', () => {
      expect(floatingTriggerSource).toContain('const isVisible = hasInFlightTransfers(transfers)');
      expect(floatingTriggerSource).not.toContain('setIsVisible');
      expect(floatingTriggerSource).not.toContain('prevTransferCountRef');
      expect(floatingTriggerSource).not.toContain('useRef');
      expect(floatingTriggerSource).not.toContain('setInterval');
      expect(floatingTriggerSource).not.toContain('requestAnimationFrame');
      expect(floatingTriggerSource).toContain('if (!isVisible || !activeTransfer)');
      expect(floatingTriggerSource).toContain('return null;');
    });

    it('should stay hidden with no transfers and with terminal-only history while the history action remains (FR-20, EC-22)', () => {
      expect(hasInFlightTransfers([])).toBe(false);

      const terminalOnly = [transfer('done', 'completed', 2000), transfer('broken', 'failed', 1000)];
      expect(hasInFlightTransfers(terminalOnly)).toBe(false);
      expect(partitionTransfersByStatus(terminalOnly).activeCount).toBe(0);

      // The summary still resolves a fallback item, which is exactly why the
      // widget must also require the Active Group predicate.
      expect(getTransferQueueSummary(terminalOnly).activeTransfer).not.toBeNull();

      expect(readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/shell/MenuBar.tsx'),
        'utf-8'
      )).toContain('download-history-btn');
    });

    it('should reset the hover state so a reappearing widget is always resting (FR-19, EC-11)', () => {
      expect(floatingTriggerSource).toContain('if (!isVisible && isHovered)');
      expect(floatingTriggerSource).toContain('setIsHovered(false)');
      expect(floatingTriggerSource).toContain('}, [isVisible, isHovered]);');

      const queued = transfer('queued', 'queued');
      expect(hasInFlightTransfers([queued])).toBe(true);
      expect(getTransferQueueSummary([queued]).activeTransfer?.id).toBe('queued');
    });

    it('should never couple widget hiding to the modal lifecycle (FR-18, EC-9, EC-10, EC-12)', () => {
      expect(floatingTriggerSource).not.toContain('isQueueModalOpen');
      expect(floatingTriggerSource).not.toContain('closeQueueModal');
      expect(floatingTriggerSource).not.toContain('openQueueModal');
      expect(queueModalSource).not.toContain('hasInFlightTransfers');
      expect(queueModalSource).not.toContain('isVisible');
      expect(explorerSource).not.toContain('isModalOpen');
      expect(explorerSource).not.toContain('isQueueModalOpen');
      expect(explorerSource).toContain('onClick={openQueueModal}');
    });

    it('should preserve the resting card, 260px expansion, Drive emblem, and activation behavior (FR-15, NFR-4)', () => {
      expect(floatingTriggerSource).toContain('bottom-3 right-3');
      expect(floatingTriggerSource).toContain('h-10');
      expect(floatingTriggerSource).toContain("isHovered ? 'w-[260px]' : 'w-10'");
      expect(floatingTriggerSource).toContain('GoogleDriveLogo');
      expect(floatingTriggerSource).toContain('data-testid="floating-transfer-progress-bar"');
      expect(floatingTriggerSource).toContain('data-testid="floating-transfer-queue-count"');
      expect(floatingTriggerSource).toContain('onMouseEnter');
      expect(floatingTriggerSource).toContain('onMouseLeave');
      expect(floatingTriggerSource).toContain('onClick={onClick}');
    });

    it('should keep mounting the widget inside the explorer canvas without modal props (FR-15, FR-18)', () => {
      expect(explorerSource).toContain('<FloatingTransferTrigger');
      expect(explorerSource).toContain('transfers={transfers}');
      expect(explorerSource).toContain('onClick={openQueueModal}');
    });
  });

  describe('Centered Download Queue Modal & Lifecycle Controls (Spec 012 US-5 / T5 / FR-7, FR-8, FR-9, EC-3, EC-4, EC-8, EC-12)', () => {
    const queueModalSource = (() => {
      try {
        return readFileSync(
          resolve(__dirname, '../../src/renderer/src/components/transfer/DownloadQueueModal.tsx'),
          'utf-8'
        );
      } catch {
        return '';
      }
    })();

    const appShellSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
      'utf-8'
    );

    it('should render centered Swiss Archive DownloadQueueModal with technical strip [ESC] and backdrop dismissal (FR-7.1, FR-9, NFR-1, EC-8)', () => {
      expect(queueModalSource).toContain('data-testid="download-queue-modal-overlay"');
      expect(queueModalSource).toContain('data-testid="download-queue-modal"');
      expect(queueModalSource).toContain('data-testid="download-queue-close-btn"');
      expect(queueModalSource).toContain('w-[480px]');
      expect(queueModalSource).toContain('max-h-[540px]');
      expect(queueModalSource).toContain('[ESC]');
      expect(queueModalSource).toContain("e.key === 'Escape'");
      expect(queueModalSource).toContain('border-[#C9C6BD]');
      expect(queueModalSource).toContain('dark:border-[#2C323D]');
      expect(queueModalSource).toContain('bg-[#FFFFFF]');
      expect(queueModalSource).toContain('dark:bg-[#181C23]');
    });

    it('should provide individual Cancel, Retry, Open Containing Folder, and global Clear Completed controls (FR-7.3 - FR-7.7, EC-3, EC-4)', () => {
      expect(queueModalSource).toContain('transfer-cancel-btn-');
      expect(queueModalSource).toContain('transfer-retry-btn-');
      expect(queueModalSource).toContain('transfer-open-folder-btn-');
      expect(queueModalSource).toContain('data-testid="download-queue-clear-btn"');
      expect(queueModalSource).toContain('partitionTransfersByStatus');
      expect(queueModalSource).toContain('formatTransferBytes');
    });

    it('should declare bilingual modal titles, status badges, and action labels in English and Spanish (FR-7, FR-12)', () => {
      expect(getTranslation('en', 'transfers_modal_title')).toBe('TRANSFERS // DOWNLOADS');
      expect(getTranslation('es', 'transfers_modal_title')).toBe('TRANSFERENCIAS // DESCARGAS');
      expect(getTranslation('en', 'transfers_cancel')).toBe('Cancel');
      expect(getTranslation('es', 'transfers_cancel')).toBe('Cancelar');
      expect(getTranslation('en', 'transfers_retry')).toBe('Retry');
      expect(getTranslation('es', 'transfers_retry')).toBe('Reintentar');
      expect(getTranslation('en', 'transfers_open_folder')).toBe('Show in folder');
      expect(getTranslation('es', 'transfers_open_folder')).toBe('Mostrar en carpeta');
      expect(getTranslation('en', 'transfers_clear_history')).toBe('Clear history');
      expect(getTranslation('es', 'transfers_clear_history')).toBe('Limpiar historial');
    });

    it('should mount DownloadQueueModal in AppShell wired to DownloadContext (FR-7, FR-8)', () => {
      expect(appShellSource).toContain('DownloadQueueModal');
      expect(appShellSource).toContain('useDownloadContext');
      expect(appShellSource).toContain('isQueueModalOpen');
      expect(appShellSource).toContain('closeQueueModal');
    });
  });

  describe('Configurable Default Download Directory & MenuBar Settings (Spec 012 US-6 / T6 / FR-10, NFR-3, EC-11)', () => {
    const settingsModalSource = (() => {
      try {
        return readFileSync(
          resolve(__dirname, '../../src/renderer/src/components/settings/DownloadSettingsModal.tsx'),
          'utf-8'
        );
      } catch {
        return '';
      }
    })();

    const menuBarSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/MenuBar.tsx'),
      'utf-8'
    );

    const appShellSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
      'utf-8'
    );

    const downloadContextSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/context/DownloadContext.tsx'),
      'utf-8'
    );

    const settingsStorageSource = readFileSync(
      resolve(__dirname, '../../src/main/core/download-settings-storage.ts'),
      'utf-8'
    );

    it('should render Settings gear button in MenuBar strictly between ThemeToggle and About (FR-10)', () => {
      const themePos = menuBarSource.indexOf('<ThemeToggle');
      const settingsPos = menuBarSource.indexOf('data-testid="settings-btn"');
      const aboutPos = menuBarSource.indexOf('data-testid="about-btn"');

      expect(menuBarSource).toContain('Settings');
      expect(settingsPos).toBeGreaterThan(-1);
      expect(themePos).toBeLessThan(settingsPos);
      expect(settingsPos).toBeLessThan(aboutPos);
    });

    it('should render centered Swiss Archive DownloadSettingsModal with monospace path input, Browse, and Reset controls (FR-10.1 - FR-10.4, NFR-1)', () => {
      expect(settingsModalSource).toContain('data-testid="download-settings-modal-overlay"');
      expect(settingsModalSource).toContain('data-testid="download-settings-modal"');
      expect(settingsModalSource).toContain('w-[440px]');
      expect(settingsModalSource).toContain('data-testid="settings-download-path-input"');
      expect(settingsModalSource).toContain('font-mono');
      expect(settingsModalSource).toContain('select-text');
      expect(settingsModalSource).toContain('data-testid="settings-browse-btn"');
      expect(settingsModalSource).toContain('data-testid="settings-reset-btn"');
      expect(settingsModalSource).toContain('[ESC]');
      expect(settingsModalSource).toContain("e.key === 'Escape'");
    });

    it('should expose settings state and native directory picker actions in DownloadContext and wire DownloadSettingsModal in AppShell (FR-10, NFR-3)', () => {
      expect(downloadContextSource).toContain('isSettingsModalOpen');
      expect(downloadContextSource).toContain('openSettingsModal');
      expect(downloadContextSource).toContain('closeSettingsModal');
      expect(downloadContextSource).toContain('browseDownloadDirectory');
      expect(downloadContextSource).toContain('resetDownloadDirectory');
      expect(downloadContextSource).toContain('selectDownloadDirectory');

      expect(appShellSource).toContain('DownloadSettingsModal');
      expect(appShellSource).toContain('onOpenSettings={openSettingsModal}');
      expect(settingsStorageSource).toContain('systemDefaultDownloadPath');
    });

    it('should declare bilingual translations for settings button and DownloadSettingsModal (FR-10, FR-12)', () => {
      expect(getTranslation('en', 'menu_settings')).toBe('Settings');
      expect(getTranslation('es', 'menu_settings')).toBe('Ajustes');
      expect(getTranslation('en', 'settings_modal_title')).toBe('SETTINGS // DOWNLOADS');
      expect(getTranslation('es', 'settings_modal_title')).toBe('AJUSTES // DESCARGAS');
      expect(getTranslation('en', 'settings_browse_button')).toBe('Browse...');
      expect(getTranslation('es', 'settings_browse_button')).toBe('Examinar...');
      expect(getTranslation('en', 'settings_reset_button')).toBe('Reset');
      expect(getTranslation('es', 'settings_reset_button')).toBe('Restablecer');
    });

    it('should resolve the download directory only from persisted settings and never from DEFAULT_DOWNLOAD_DIR (FR-10.5, EC-29)', () => {
      const envExampleSource = readFileSync(resolve(__dirname, '../../.env.example'), 'utf-8');
      expect(envExampleSource).not.toContain('DEFAULT_DOWNLOAD_DIR');

      const collectSourceText = (directory: string): string =>
        readdirSync(directory, { withFileTypes: true })
          .map((entry) => {
            const fullPath = resolve(directory, entry.name);
            return entry.isDirectory()
              ? collectSourceText(fullPath)
              : readFileSync(fullPath, 'utf-8');
          })
          .join('\n');

      expect(collectSourceText(resolve(__dirname, '../../src'))).not.toContain(
        'DEFAULT_DOWNLOAD_DIR'
      );

      expect(settingsStorageSource).toContain('download-settings.json');
      expect(settingsStorageSource).toContain("app.getPath('downloads')");
    });
  });

  describe('In-Flight Remote Deletion Monitoring, Auto-Refresh & Notification (Spec 012 US-11 / T11 / FR-16, EC-21..EC-25)', () => {
    const menuBarSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/MenuBar.tsx'),
      'utf-8'
    );
    const appShellSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
      'utf-8'
    );
    const downloadContextSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/context/DownloadContext.tsx'),
      'utf-8'
    );
    const preloadSource = readFileSync(
      resolve(__dirname, '../../src/preload/index.ts'),
      'utf-8'
    );
    const queueManagerSource = readFileSync(
      resolve(__dirname, '../../src/main/core/download-queue-manager.ts'),
      'utf-8'
    );

    it('should trigger in-flight verification on top header Refresh button click (FR-16.4)', () => {
      expect(menuBarSource).toContain('data-testid="header-refresh-btn"');
      expect(menuBarSource).toContain('verifyInFlightDownloads');
    });

    it('should wire zero-idle 5s monitoring loop and remote deletion verification in DownloadQueueManager (FR-16.1, FR-16.2, EC-21..EC-25)', () => {
      expect(queueManagerSource).toContain('ensureMonitoringTimer');
      expect(queueManagerSource).toContain('stopMonitoringTimer');
      expect(queueManagerSource).toContain('verifyInFlightTransfers');
      expect(queueManagerSource).toContain('isVerifyingInFlight');
      expect(queueManagerSource).toContain('onRemoteDeleted');
      expect(queueManagerSource).toContain('5000');
    });

    it('should expose verifyInFlightDownloads and onRemoteDeleted in preload security bridge (NFR-3)', () => {
      expect(preloadSource).toContain('verifyInFlightDownloads');
      expect(preloadSource).toContain('onRemoteDeleted');
      expect(preloadSource).toContain('DOWNLOAD_VERIFY_IN_FLIGHT');
      expect(preloadSource).toContain('DOWNLOAD_REMOTE_DELETED_EVENT');
    });

    it('should maintain remoteDeletedNotice state, filter deleted transfers, and expose dismissal in DownloadContext (FR-16.3)', () => {
      expect(downloadContextSource).toContain('remoteDeletedNotice');
      expect(downloadContextSource).toContain('dismissRemoteDeletedNotice');
      expect(downloadContextSource).toContain('onRemoteDeleted');
    });

    it('should render dismissible Swiss Archive banner and reload the active directory in place in AppShell (FR-16.3, FR-12)', () => {
      expect(appShellSource).toContain('data-testid="remote-deletion-banner"');
      expect(appShellSource).toContain('data-testid="dismiss-remote-notice-btn"');
      expect(appShellSource).toContain('transfer_deleted_remote_single');
      expect(appShellSource).toContain('transfer_deleted_remote_multiple');
      expect(appShellSource).toContain('transfer_notice_dismiss');
      expect(appShellSource).toContain('6000');
      expect(appShellSource).toContain('reloadCurrentDirectory');

      // A full refreshDirectory() resets the breadcrumb stack to root and wipes
      // the tree/quota, which caused visible flicker and lost the current folder.
      const noticeEffect = appShellSource.slice(
        appShellSource.indexOf('lastHandledNoticeRef.current = remoteDeletedNotice;'),
        appShellSource.indexOf('}, [remoteDeletedNotice, reloadCurrentDirectory]);')
      );
      expect(noticeEffect).toContain('void reloadCurrentDirectory()');
      expect(noticeEffect).not.toContain('refreshDirectory();');
    });

    it('should mirror the remote deletion notice inside the Download Queue Modal and keep it visible while open (FR-16.3, FR-12)', () => {
      const queueModalSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/transfer/DownloadQueueModal.tsx'),
        'utf-8'
      );

      expect(queueModalSource).toContain('data-testid="download-queue-remote-deleted-notice"');
      expect(queueModalSource).toContain('data-testid="download-queue-dismiss-notice-btn"');
      expect(queueModalSource).toContain('transfer_deleted_remote_single');
      expect(queueModalSource).toContain('transfer_deleted_remote_multiple');
      expect(queueModalSource).toContain('onDismissRemoteNotice');

      // AppShell feeds the same notice into the modal
      expect(appShellSource).toContain('remoteDeletedNotice={remoteDeletedNotice}');
      expect(appShellSource).toContain('onDismissRemoteNotice={dismissRemoteDeletedNotice}');

      // Auto-dismiss must pause while the queue modal is open
      const autoDismissEffect = appShellSource.slice(
        appShellSource.indexOf('// Keep the notice visible while the queue modal is open'),
        appShellSource.indexOf('}, [remoteDeletedNotice, dismissRemoteDeletedNotice, isQueueModalOpen]);')
      );
      expect(autoDismissEffect).toContain('!isQueueModalOpen');
    });

    it('should reload the active folder without a navigation reset or stale-response overwrite (FR-16.3)', () => {
      const useDriveExplorerSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/hooks/useDriveExplorer.ts'),
        'utf-8'
      );

      expect(useDriveExplorerSource).toContain('reloadCurrentDirectory');
      expect(useDriveExplorerSource).toContain("type: 'SET_DIRECTORY_DATA'");
      // Silent reload must never dispatch REFRESH_DIRECTORY (which resets navigation)
      const reloadBlock = useDriveExplorerSource.slice(
        useDriveExplorerSource.indexOf('const reloadCurrentDirectory'),
        useDriveExplorerSource.indexOf('}, [currentFolder.id]);')
      );
      expect(reloadBlock).not.toContain('REFRESH_DIRECTORY');
      // A response arriving after the user navigated away must be discarded
      expect(reloadBlock).toContain('activeFolderIdRef.current !== targetFolderId');
    });

    it('should present cancelled transfers in their own section instead of the Completed section (FR-7.2)', () => {
      const queueModalSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/transfer/DownloadQueueModal.tsx'),
        'utf-8'
      );

      expect(queueModalSource).toContain("renderSection('transfers_section_cancelled', partitioned.cancelled)");
      expect(getTranslation('en', 'transfers_section_cancelled')).toBe('Cancelled');
      expect(getTranslation('es', 'transfers_section_cancelled')).toBe('Canceladas');
    });

    it('should suppress progress snapshots for transfers already removed by remote deletion (FR-16.2)', () => {
      expect(queueManagerSource).toContain('removedTransferIds');
      const emitBlock = queueManagerSource.slice(
        queueManagerSource.indexOf('private emitProgress'),
        queueManagerSource.indexOf('private emitRemoteDeleted')
      );
      expect(emitBlock).toContain('this.removedTransferIds.has(item.id)');
    });

    it('should keep the last known quota visible during background refreshes instead of flashing the skeleton (FR-9)', () => {
      const quotaBarSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/storage/QuotaBar.tsx'),
        'utf-8'
      );

      // Skeleton only for the very first load; a refresh with existing data keeps the bar
      expect(quotaBarSource).toContain('if (isLoading && !quota)');
    });

    it('should stabilize refreshDirectory & loadQuota callbacks and guard single-shot refresh per remote deletion notice to prevent API quota loops', () => {
      const appSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/App.tsx'),
        'utf-8'
      );
      const useDriveExplorerSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/hooks/useDriveExplorer.ts'),
        'utf-8'
      );
      const triggerSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/components/transfer/FloatingTransferTrigger.tsx'),
        'utf-8'
      );

      expect(appSource).toContain('const loadQuota = useCallback(async () => {');
      expect(useDriveExplorerSource).toContain('onRefreshQuotaRef');
      expect(useDriveExplorerSource.replace(/\r\n/g, '\n')).toContain(
        "dispatch({ type: 'REFRESH_DIRECTORY' });\n    if (onRefreshQuotaRef.current) {\n      onRefreshQuotaRef.current();\n    }\n  }, []);"
      );
      expect(appShellSource).toContain('lastHandledNoticeRef');
      expect(triggerSource).toContain('hasInFlightTransfers');
      expect(queueManagerSource).toContain('controller.signal.aborted ||');
    });
  });

  describe('Queued Transfer Retargeting on Folder Change (Spec 012 US-13 / T13 / FR-18, EC-30..EC-36)', () => {
    const queueManagerSource = readFileSync(
      resolve(__dirname, '../../src/main/core/download-queue-manager.ts'),
      'utf-8'
    );
    const downloadIpcSource = readFileSync(
      resolve(__dirname, '../../src/main/ipc/download-ipc.ts'),
      'utf-8'
    );
    const downloadContextSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/context/DownloadContext.tsx'),
      'utf-8'
    );
    const settingsModalSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/settings/DownloadSettingsModal.tsx'),
      'utf-8'
    );

    it('should expose a queue retargeting routine that only touches queued transfers (FR-18.1, FR-18.2, FR-18.3)', () => {
      expect(queueManagerSource).toContain('retargetQueuedTransfers');
      expect(queueManagerSource).toContain("item.status === 'queued'");
      expect(queueManagerSource).toContain('resolveNextAvailableFilename');
      expect(queueManagerSource).toContain('DESTINATION_UNAVAILABLE');
    });

    it('should validate and retarget before persisting the new download folder (FR-18.4, EC-35)', () => {
      expect(downloadIpcSource).toContain('retargetQueuedTransfers');
      expect(downloadIpcSource).toContain('DESTINATION_UNAVAILABLE');

      const retargetIndex = downloadIpcSource.indexOf('retargetQueuedTransfers');
      const saveIndex = downloadIpcSource.indexOf('saveSettings');
      expect(retargetIndex).toBeGreaterThan(-1);
      expect(saveIndex).toBeGreaterThan(-1);
      expect(retargetIndex).toBeLessThan(saveIndex);
    });

    it('should surface the bilingual destination error in the renderer (FR-18.4, FR-12)', () => {
      expect(downloadContextSource).toContain('settings_error_destination');
      expect(downloadContextSource).toContain('DESTINATION_UNAVAILABLE');

      expect(getTranslation('en', 'settings_error_destination')).toBe(
        'The selected folder could not be created. The download folder was not changed and queued downloads keep their previous location.'
      );
      expect(getTranslation('es', 'settings_error_destination')).toBe(
        'No se pudo crear la carpeta seleccionada. La carpeta de descargas no se cambió y las descargas en cola mantienen su ubicación anterior.'
      );
    });

    it('should clarify in the settings modal that queued downloads follow the new folder (FR-10.6, EC-37)', () => {
      expect(settingsModalSource).toContain('settings_queue_hint');

      expect(getTranslation('en', 'settings_queue_hint')).toBe(
        'Downloads already in the queue will move to this folder. The download in progress finishes in its previous folder.'
      );
      expect(getTranslation('es', 'settings_queue_hint')).toBe(
        'Las descargas que ya están en cola se moverán a esta carpeta. La descarga en curso termina en su carpeta anterior.'
      );
    });
  });

  describe('Download History Access, Ordering & Clear (Spec 014 US-1 / T1 / FR-1, FR-2, FR-3, FR-9, FR-12, FR-16, FR-21, FR-22)', () => {
    const menuBarSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/MenuBar.tsx'),
      'utf-8'
    );
    const appShellSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/shell/AppShell.tsx'),
      'utf-8'
    );
    const queueModalSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/transfer/DownloadQueueModal.tsx'),
      'utf-8'
    );
    const downloadContextSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/context/DownloadContext.tsx'),
      'utf-8'
    );

    it('should render the Download History action between Settings and About with a clock-arrow glyph (FR-1)', () => {
      const settingsPos = menuBarSource.indexOf('data-testid="settings-btn"');
      const historyPos = menuBarSource.indexOf('data-testid="download-history-btn"');
      const aboutPos = menuBarSource.indexOf('data-testid="about-btn"');

      expect(historyPos).toBeGreaterThan(-1);
      expect(settingsPos).toBeLessThan(historyPos);
      expect(historyPos).toBeLessThan(aboutPos);
      expect(menuBarSource).toContain('ClockArrowDown');
      expect(menuBarSource).toContain('menu_download_history');
      expect(menuBarSource).toContain('w-[30px] h-[30px]');
      expect(menuBarSource).toContain('w-3.5 h-3.5');
    });

    it('should open the existing queue modal from the shell action and wire Clear History (FR-2, FR-12)', () => {
      expect(appShellSource).toContain('onOpenDownloadHistory={openQueueModal}');
      expect(appShellSource).toContain('onClearHistory={clearHistory}');
    });

    it('should render sections in Active, Failed, Cancelled, Completed order with stable test ids (FR-3)', () => {
      const activePos = queueModalSource.indexOf("renderSection('transfers_section_active'");
      const failedPos = queueModalSource.indexOf("renderSection('transfers_section_failed'");
      const cancelledPos = queueModalSource.indexOf("renderSection('transfers_section_cancelled'");
      const completedPos = queueModalSource.indexOf("renderSection('transfers_section_completed'");

      expect(activePos).toBeGreaterThan(-1);
      expect(activePos).toBeLessThan(failedPos);
      expect(failedPos).toBeLessThan(cancelledPos);
      expect(cancelledPos).toBeLessThan(completedPos);
      expect(queueModalSource).toContain('download-queue-section-');
    });

    it('should display terminal timestamps for every terminal row and disable blocked retries (FR-9, FR-11, FR-21)', () => {
      expect(queueModalSource).toContain('formatTerminalTimestamp');
      expect(queueModalSource).toContain('transfer-terminal-time-');
      expect(queueModalSource).toContain('isRetryBlockedByActiveDuplicate');
      expect(queueModalSource).toContain('aria-disabled');
      expect(queueModalSource).not.toContain('scrollTop');
      expect(queueModalSource).not.toContain('scrollTo');
    });

    it('should keep the Clear History action visible and use the canonical label (FR-16, FR-22)', () => {
      expect(queueModalSource).toContain('transfers_clear_history');
      expect(queueModalSource).toContain('disabled={!partitioned.hasClearable}');

      expect(getTranslation('en', 'transfers_clear_history')).toBe('Clear history');
      expect(getTranslation('es', 'transfers_clear_history')).toBe('Limpiar historial');
    });

    it('should remove only terminal entries in Clear History with no persistence call (FR-12, FR-14)', () => {
      const clearStart = downloadContextSource.indexOf('const clearHistory');
      expect(clearStart).toBeGreaterThan(-1);
      const clearBlock = downloadContextSource.slice(clearStart, clearStart + 600);

      expect(clearBlock).toContain('selectClearableTransferIds');
      expect(clearBlock).toContain('removeTransfersByIds');
      expect(clearBlock).not.toContain('isTerminalTransferStatus');
      expect(clearBlock).not.toContain('window.api');
      expect(downloadContextSource).not.toContain('localStorage');
      expect(downloadContextSource).not.toContain('fileWrite');
    });

    it('should expose the canonical section and empty-state strings in both languages (FR-16)', () => {
      expect(getTranslation('en', 'transfers_section_active')).toBe('In progress');
      expect(getTranslation('es', 'transfers_section_active')).toBe('En curso');
      expect(getTranslation('en', 'transfers_section_failed')).toBe('Failed');
      expect(getTranslation('es', 'transfers_section_failed')).toBe('Fallidas');
      expect(getTranslation('en', 'transfers_section_cancelled')).toBe('Cancelled');
      expect(getTranslation('es', 'transfers_section_cancelled')).toBe('Canceladas');
      expect(getTranslation('en', 'transfers_section_completed')).toBe('Completed');
      expect(getTranslation('es', 'transfers_section_completed')).toBe('Terminadas');
      expect(getTranslation('en', 'transfers_empty')).toBe('No downloads yet.');
      expect(getTranslation('es', 'transfers_empty')).toBe('Aún no hay descargas.');
    });

    it('should mount the modal inside AppShell and render AppShell only for the shell view (FR-14, EC-19)', () => {
      const appSource = readFileSync(
        resolve(__dirname, '../../src/renderer/src/App.tsx'),
        'utf-8'
      );

      // The view decision is delegated to the pure resolver exercised in shell-state.test.ts.
      expect(appSource).toContain('resolveAppView');
      expect(appSource).not.toContain('DownloadQueueModal');
      expect((appSource.match(/<AppShell/g) ?? []).length).toBe(1);

      // AppShell is the only renderer file that imports or renders the modal.
      const rendererRoot = resolve(__dirname, '../../src/renderer/src');
      const modalConsumers = readdirSync(rendererRoot, { recursive: true })
        .map((entry) => String(entry))
        .filter((entry) => entry.endsWith('.tsx') || entry.endsWith('.ts'))
        .map((entry) => resolve(rendererRoot, entry))
        .filter((filePath) => filePath.includes(`${pathSep}transfer${pathSep}DownloadQueueModal.tsx`) === false)
        .filter((filePath) => readFileSync(filePath, 'utf-8').includes('DownloadQueueModal'));

      expect(modalConsumers.map((filePath) => filePath.replace(`${rendererRoot}${pathSep}`, ''))).toEqual([
        `components${pathSep}shell${pathSep}AppShell.tsx`
      ]);
    });

    it('should make opening the modal a visibility toggle that mutates no transfer (FR-2, EC-26)', () => {
      const openStart = downloadContextSource.indexOf('const openQueueModal');
      expect(openStart).toBeGreaterThan(-1);
      const openBlock = downloadContextSource.slice(openStart, openStart + 220);

      expect(openBlock).toContain('setIsQueueModalOpen(true)');
      expect(openBlock).not.toContain('setTransfers');
      expect(openBlock).not.toContain('cancel');
      expect(openBlock).not.toContain('retry');
      expect(openBlock).not.toContain('transfers');
      expect(openBlock).not.toContain('window.api');
    });

    it('should block background pointer interaction and keep its dismissal wiring (FR-2, EC-27, NFR-4)', () => {
      expect(queueModalSource).toContain('onClick={onClose}');
      expect(queueModalSource).toContain('onClick={(e) => e.stopPropagation()}');
      expect(queueModalSource).toContain('fixed inset-0');
      expect(queueModalSource).toContain('aria-modal="true"');
      expect(queueModalSource).toContain('role="dialog"');
      expect(queueModalSource).toContain("e.key === 'Escape'");
    });
  });
});
