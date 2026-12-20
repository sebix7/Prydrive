import { ipcMain, type BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import type {
  IpcResult,
  UploadStartParams,
  UploadTransferItem
} from '../../shared/types';
import { UploadQueueManager } from '../core/upload-queue-manager';

/**
 * IPC boundary for upload transfers (Spec 016 T2, NFR-3, NFR-11).
 * Keeps provider SDK work and local filesystem access in the Main Process.
 */
export class UploadIpcController {
  private readonly queueManager: UploadQueueManager;
  private mainWindow: BrowserWindow | null = null;
  private unsubscribeProgress: (() => void) | null = null;

  constructor(queueManager?: UploadQueueManager) {
    this.queueManager = queueManager || new UploadQueueManager();
  }

  setMainWindow(window: BrowserWindow | null): void {
    this.mainWindow = window;
  }

  register(): void {
    if (!this.unsubscribeProgress) {
      this.unsubscribeProgress = this.queueManager.onProgress(
        (item: UploadTransferItem) => {
          if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send(IPC_CHANNELS.UPLOAD_PROGRESS_EVENT, item);
          }
        }
      );
    }

    ipcMain.handle(
      IPC_CHANNELS.UPLOAD_START,
      async (_event, params: UploadStartParams): Promise<IpcResult<UploadTransferItem>> => {
        try {
          const item = await this.queueManager.enqueue(params);
          return { success: true, data: item };
        } catch (err) {
          return {
            success: false,
            error: {
              code: 'UPLOAD_ENQUEUE_FAILED',
              message: (err as Error).message || 'Failed to enqueue upload'
            }
          };
        }
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.UPLOAD_CANCEL,
      async (_event, transferId: string): Promise<IpcResult<void>> => {
        try {
          this.queueManager.cancel(transferId);
          return { success: true };
        } catch (err) {
          return {
            success: false,
            error: {
              code: 'UPLOAD_CANCEL_FAILED',
              message: (err as Error).message || 'Failed to cancel upload'
            }
          };
        }
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.UPLOAD_RETRY,
      async (_event, transferId: string): Promise<IpcResult<void>> => {
        try {
          await this.queueManager.retry(transferId);
          return { success: true };
        } catch (err) {
          return {
            success: false,
            error: {
              code: 'UPLOAD_RETRY_FAILED',
              message: (err as Error).message || 'Failed to retry upload'
            }
          };
        }
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.UPLOAD_CLEAR_FINISHED,
      async (): Promise<IpcResult<void>> => {
        try {
          this.queueManager.clearFinished();
          return { success: true };
        } catch (err) {
          return {
            success: false,
            error: {
              code: 'UPLOAD_CLEAR_FINISHED_FAILED',
              message: (err as Error).message || 'Failed to clear finished uploads'
            }
          };
        }
      }
    );
  }
}
