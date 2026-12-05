import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Mock } from 'vitest';
import { EventEmitter } from 'events';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { BrowserWindow } from 'electron';
import { AppIpcController } from '../../src/main/ipc/app-ipc';
import type { DownloadQueueManager } from '../../src/main/core/download-queue-manager';
import { IPC_CHANNELS } from '../../src/shared/ipc-channels';
import { getTechnicalIndexStrip } from '../../src/shared/theme';
import { translations, getTranslation } from '../../src/shared/i18n/translations';

type IpcHandler = (...args: unknown[]) => unknown;
const registeredHandlers = new Map<string, IpcHandler>();

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: IpcHandler) => {
      registeredHandlers.set(channel, handler);
    }
  }
}));

class FakeBrowserWindow extends EventEmitter {
  public readonly webContents = {
    send: vi.fn(),
    isDestroyed: vi.fn(() => false)
  };
  public readonly isDestroyed = vi.fn(() => false);
  public readonly close = vi.fn();
}

interface FakeQueue {
  hasInFlightTransfers: Mock<() => boolean>;
  cancelAllAndClear: Mock<() => void>;
}

function createQueue(hasInFlight = true): FakeQueue {
  return {
    hasInFlightTransfers: vi.fn(() => hasInFlight),
    cancelAllAndClear: vi.fn()
  };
}

function createCloseEvent(): { preventDefault: ReturnType<typeof vi.fn> } {
  return { preventDefault: vi.fn() };
}

describe('Close Window Guard (US-12 / T12 / FR-17)', () => {
  let queue: FakeQueue;
  let win: FakeBrowserWindow;
  let controller: AppIpcController;

  beforeEach(() => {
    registeredHandlers.clear();
    queue = createQueue(true);
    win = new FakeBrowserWindow();
    controller = new AppIpcController(queue as unknown as DownloadQueueManager);
    controller.register();
    controller.setMainWindow(win as unknown as BrowserWindow);
  });

  it('should close immediately without prompting when no transfers are in flight (FR-17.5)', () => {
    queue.hasInFlightTransfers.mockReturnValue(false);
    const event = createCloseEvent();

    win.emit('close', event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(win.webContents.send).not.toHaveBeenCalled();
  });

  it('should intercept the close and emit a single close request while downloads are in flight (FR-17, EC-28)', () => {
    const firstEvent = createCloseEvent();
    win.emit('close', firstEvent);

    expect(firstEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(win.webContents.send).toHaveBeenCalledTimes(1);
    expect(win.webContents.send).toHaveBeenCalledWith(IPC_CHANNELS.APP_CLOSE_REQUESTED);

    const secondEvent = createCloseEvent();
    win.emit('close', secondEvent);

    expect(secondEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(win.webContents.send).toHaveBeenCalledTimes(1);
  });

  it('should leave every transfer untouched when the confirmation is cancelled (FR-17.1)', () => {
    win.emit('close', createCloseEvent());

    const cancelHandler = registeredHandlers.get(IPC_CHANNELS.APP_CLOSE_CANCEL);
    expect(cancelHandler).toBeDefined();
    const result = cancelHandler!();

    expect(result).toEqual({ success: true });
    expect(queue.cancelAllAndClear).not.toHaveBeenCalled();
    expect(win.close).not.toHaveBeenCalled();

    // A later close attempt must prompt again.
    win.emit('close', createCloseEvent());
    expect(win.webContents.send).toHaveBeenCalledTimes(2);
  });

  it('should cancel in-flight downloads and close the window exactly once on accept (FR-17.2, EC-9)', () => {
    win.emit('close', createCloseEvent());

    const confirmHandler = registeredHandlers.get(IPC_CHANNELS.APP_CLOSE_CONFIRM);
    expect(confirmHandler).toBeDefined();
    const result = confirmHandler!();

    expect(result).toEqual({ success: true });
    expect(queue.cancelAllAndClear).toHaveBeenCalledTimes(1);
    expect(win.close).toHaveBeenCalledTimes(1);

    // The close emitted by the accepted request must not be intercepted again.
    const followUpEvent = createCloseEvent();
    win.emit('close', followUpEvent);
    expect(followUpEvent.preventDefault).not.toHaveBeenCalled();
    expect(win.webContents.send).toHaveBeenCalledTimes(1);
  });

  it('should never trap the app when the renderer cannot display the confirmation', () => {
    win.webContents.isDestroyed.mockReturnValue(true);
    const event = createCloseEvent();

    win.emit('close', event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(win.webContents.send).not.toHaveBeenCalled();
  });

  it('should treat an accept with no pending prompt as a safe no-op (EC-27)', () => {    const confirmHandler = registeredHandlers.get(IPC_CHANNELS.APP_CLOSE_CONFIRM);
    const result = confirmHandler!();

    expect(result).toEqual({ success: true });
    expect(queue.cancelAllAndClear).not.toHaveBeenCalled();
    expect(win.close).not.toHaveBeenCalled();
  });

  it('should reset the guard when a new window is attached', () => {
    win.emit('close', createCloseEvent());
    registeredHandlers.get(IPC_CHANNELS.APP_CLOSE_CONFIRM)!();

    const nextWindow = new FakeBrowserWindow();
    controller.setMainWindow(nextWindow as unknown as BrowserWindow);

    queue.hasInFlightTransfers.mockReturnValue(true);
    const event = createCloseEvent();
    nextWindow.emit('close', event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(nextWindow.webContents.send).toHaveBeenCalledWith(IPC_CHANNELS.APP_CLOSE_REQUESTED);
  });
});

describe('Close Window Guard wiring and presentation (US-12 / T12)', () => {
  const readSource = (relativePath: string): string =>
    readFileSync(resolve(__dirname, '../../', relativePath), 'utf-8');

  const appIpcSource = readSource('src/main/ipc/app-ipc.ts');
  const mainIndexSource = readSource('src/main/index.ts');
  const queueManagerSource = readSource('src/main/core/download-queue-manager.ts');
  const preloadSource = readSource('src/preload/index.ts');
  const preloadTypesSource = readSource('src/preload/index.d.ts');
  const appSource = readSource('src/renderer/src/App.tsx');
  const modalSource = readSource('src/renderer/src/components/shell/CloseConfirmationModal.tsx');

  it('should expose a public in-flight predicate on the queue manager (FR-17)', () => {
    expect(queueManagerSource).toContain('hasInFlightTransfers(): boolean');
    expect(queueManagerSource).not.toContain('private hasInFlightTransfers(): boolean');
  });

  it('should wire the close guard controller in the Main Process (FR-17)', () => {
    expect(appIpcSource).toContain('allowClose');
    expect(appIpcSource).toContain('closePending');
    expect(appIpcSource).toContain('APP_CLOSE_REQUESTED');
    expect(appIpcSource).toContain('APP_CLOSE_CONFIRM');
    expect(appIpcSource).toContain('APP_CLOSE_CANCEL');
    expect(appIpcSource).toContain('cancelAllAndClear');

    expect(mainIndexSource).toContain('new AppIpcController(sharedDownloadQueue)');
    expect(mainIndexSource).toContain('setMainWindow(mainWindow)');
  });

  it('should expose the typed close lifecycle bridge in preload (FR-17, NFR-3)', () => {
    expect(preloadSource).toContain('APP_CLOSE_REQUESTED');
    expect(preloadSource).toContain('APP_CLOSE_CONFIRM');
    expect(preloadSource).toContain('APP_CLOSE_CANCEL');
    expect(preloadSource).toContain('onCloseRequested');

    expect(preloadTypesSource).toContain('onCloseRequested');
    expect(preloadTypesSource).toContain('confirmClose');
    expect(preloadTypesSource).toContain('cancelClose');
  });

  it('should render the close confirmation above every other modal with capture-phase Escape (FR-17, EC-26)', () => {
    expect(modalSource).toContain('data-testid="close-confirm-modal"');
    expect(modalSource).toContain('data-testid="close-confirm-cancel-btn"');
    expect(modalSource).toContain('data-testid="close-confirm-accept-btn"');
    expect(modalSource).toContain('z-[70]');
    expect(modalSource).toContain("addEventListener('keydown', handleKeyDown, true)");
    expect(modalSource).toContain('close_confirm_title');
    expect(modalSource).toContain('close_confirm_desc');
    expect(modalSource).toContain('close_confirm_cancel');
    expect(modalSource).toContain('close_confirm_accept');
  });

  it('should subscribe the renderer root to close requests and render the dialog (FR-17)', () => {
    expect(appSource).toContain('onCloseRequested');
    expect(appSource).toContain('confirmClose');
    expect(appSource).toContain('cancelClose');
    expect(appSource).toContain('<CloseConfirmationModal');
  });

  it('should resolve the close confirmation technical strip (NFR-1)', () => {
    expect(getTechnicalIndexStrip('close_confirm')).toEqual({
      leftLabel: 'WORKSPACE // CLOSE GUARD',
      rightLabel: 'DOWNLOADS_IN_FLIGHT'
    });
  });

  it('should define bilingual close confirmation copy with parity (FR-12)', () => {
    expect(getTranslation('en', 'close_confirm_title')).toBe(
      'Close with downloads in progress?'
    );
    expect(getTranslation('es', 'close_confirm_title')).toBe(
      '¿Cerrar con descargas en curso?'
    );
    expect(getTranslation('en', 'close_confirm_cancel')).toBe('Keep downloading');
    expect(getTranslation('es', 'close_confirm_cancel')).toBe('Seguir descargando');
    expect(getTranslation('en', 'close_confirm_accept')).toBe('Close and cancel');
    expect(getTranslation('es', 'close_confirm_accept')).toBe('Cerrar y cancelar');

    const keys = [
      'close_confirm_title',
      'close_confirm_desc',
      'close_confirm_cancel',
      'close_confirm_accept'
    ] as const;
    keys.forEach((key) => {
      expect(translations.en[key].trim().length).toBeGreaterThan(0);
      expect(translations.es[key].trim().length).toBeGreaterThan(0);
    });
  });
});
