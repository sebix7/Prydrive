import { ipcMain, type BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import type { IpcResult } from '../../shared/types';
import type { DownloadQueueManager } from '../core/download-queue-manager';

/**
 * Guards window close requests while downloads are in flight (Spec 012 US-12 / FR-17).
 * The Main Process decides whether a confirmation is required, while the Renderer renders it.
 */
export class AppIpcController {
  private window: BrowserWindow | null = null;
  private attachedWindow: BrowserWindow | null = null;
  private allowClose = false;
  private closePending = false;

  constructor(private readonly queueManager: DownloadQueueManager) {}

  register(): void {
    ipcMain.handle(IPC_CHANNELS.APP_CLOSE_CONFIRM, (): IpcResult<void> => this.confirmClose());
    ipcMain.handle(IPC_CHANNELS.APP_CLOSE_CANCEL, (): IpcResult<void> => this.cancelClose());
  }

  setMainWindow(window: BrowserWindow | null): void {
    this.detachCloseHandler();
    this.window = window;
    this.allowClose = false;
    this.closePending = false;

    if (!window) return;

    this.attachedWindow = window;
    window.on('close', this.handleCloseRequest);
    window.once('closed', this.handleWindowClosed);
  }

  /**
   * Prevents the close and asks the Renderer for confirmation while transfers are pending (FR-17).
   */
  private handleCloseRequest = (event: Electron.Event): void => {
    if (this.allowClose) return;
    if (!this.queueManager.hasInFlightTransfers()) return;

    const window = this.window;
    // A destroyed or unresponsive renderer cannot display the confirmation: never trap the app.
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) {
      this.allowClose = true;
      return;
    }

    event.preventDefault();

    if (this.closePending) return;

    this.closePending = true;
    window.webContents.send(IPC_CHANNELS.APP_CLOSE_REQUESTED);
  };

  /**
   * Cancels every in-flight transfer and closes the window exactly once (FR-17.2).
   */
  private confirmClose(): IpcResult<void> {
    if (!this.closePending) return { success: true };

    this.closePending = false;
    try {
      this.queueManager.cancelAllAndClear();
    } catch {
      // Cleanup errors must never block an explicitly accepted close.
    }

    this.allowClose = true;
    const window = this.window;
    if (window && !window.isDestroyed()) {
      window.close();
    }

    return { success: true };
  }

  /**
   * Dismisses the pending confirmation without touching any transfer (FR-17.1).
   */
  private cancelClose(): IpcResult<void> {
    this.closePending = false;
    return { success: true };
  }

  private handleWindowClosed = (): void => {
    this.detachCloseHandler();
    this.window = null;
  };

  private detachCloseHandler(): void {
    if (!this.attachedWindow) return;
    this.attachedWindow.removeListener('close', this.handleCloseRequest);
    this.attachedWindow.removeListener('closed', this.handleWindowClosed);
    this.attachedWindow = null;
  }
}
