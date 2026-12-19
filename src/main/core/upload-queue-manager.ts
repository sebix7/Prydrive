import type { UploadStartParams, UploadTransferItem } from '../../shared/types';
import {
  resolveCollisionSafeName,
  mapUploadErrorToCategory,
  getUploadErrorMessage
} from '../../shared/upload-helpers';
import { calculateTransferPercent } from '../../shared/download-helpers';
import { TokenStorage } from './token-storage';
import { GoogleAuthClient } from './google-client';
import { TransferQueueCoordinator } from './transfer-queue-coordinator';
import { streamFileUpload, MAX_UPLOAD_BYTES } from './upload-stream';

/**
 * In-memory upload queue for the active session (Spec 016 T2 / US-1, FR-9, FR-25).
 * Uploads join the shared sequential transfer queue with downloads through the
 * TransferQueueCoordinator and resolve collision-safe names before upload.
 */
export class UploadQueueManager {
  private queue: UploadTransferItem[] = [];
  private activeTransfer: UploadTransferItem | null = null;
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly listeners: Array<(item: UploadTransferItem) => void> = [];

  private readonly tokenStorage: TokenStorage;
  private readonly googleClient: GoogleAuthClient;
  private readonly now: () => number;
  private readonly coordinator?: TransferQueueCoordinator;

  constructor(
    tokenStorage?: TokenStorage,
    googleClient?: GoogleAuthClient,
    now: () => number = Date.now,
    coordinator?: TransferQueueCoordinator
  ) {
    this.tokenStorage = tokenStorage || new TokenStorage();
    this.googleClient = googleClient || new GoogleAuthClient();
    this.now = now;
    this.coordinator = coordinator;

    if (this.coordinator) {
      this.coordinator.onReleased((releasedOwner) => {
        // Only the other direction needs a wake-up; the releasing queue
        // continues its own FIFO processing explicitly in `finally`.
        if (releasedOwner !== 'upload') {
          void this.processQueue();
        }
      });
    }
  }

  onProgress(listener: (item: UploadTransferItem) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index !== -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  private emitProgress(item: UploadTransferItem): void {
    const snapshot = { ...item };
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Suppress listener errors
      }
    }
  }

  hasInFlightTransfers(): boolean {
    return this.queue.some(
      (item) => item.status === 'downloading' || item.status === 'queued'
    );
  }

  getQueue(): UploadTransferItem[] {
    return this.queue.map((item) => ({ ...item }));
  }

  private getReservedNames(folderId: string, excludeId?: string): string[] {
    return this.queue
      .filter(
        (item) =>
          item.id !== excludeId &&
          item.destinationFolderId === folderId &&
          (item.status === 'downloading' || item.status === 'queued')
      )
      .map((item) => item.name);
  }

  private async listDestinationNames(folderId: string): Promise<string[]> {
    try {
      const session = await this.tokenStorage.loadSession();
      if (!session) {
        return [];
      }
      const result = await this.googleClient.listDirectory(
        session.refreshToken,
        folderId,
        undefined,
        1000
      );
      return (result.files || [])
        .filter((file) => !file.trashed)
        .map((file) => String(file.name ?? ''));
    } catch {
      return [];
    }
  }

  /**
   * Binds the upload to the destination folder captured here and resolves a
   * collision-safe name against active Drive items plus in-flight reservations.
   */
  async enqueue(params: UploadStartParams): Promise<UploadTransferItem> {
    const existingNames = await this.listDestinationNames(params.destinationFolderId);
    const reservedNames = this.getReservedNames(params.destinationFolderId);
    const safeName = resolveCollisionSafeName(
      existingNames,
      reservedNames,
      params.name
    );

    const createdAt = this.now();
    const id = `upload-${createdAt}-${Math.random().toString(36).substring(2, 7)}`;
    const item: UploadTransferItem = {
      id,
      direction: 'upload',
      sourcePath: params.sourcePath,
      name: safeName,
      resolvedName: safeName,
      nameReservationId: id,
      size: params.size,
      transferredBytes: 0,
      totalBytes: params.size,
      progressPercent: 0,
      status: 'queued',
      destinationFolderId: params.destinationFolderId,
      destinationFolderName: params.destinationFolderName,
      createdAt
    };

    this.queue.push(item);
    this.emitProgress(item);
    void this.processQueue();

    return { ...item };
  }

  private markTerminal(
    item: UploadTransferItem,
    status: 'completed' | 'failed' | 'cancelled'
  ): void {
    if (item.status === status && item.terminalAt !== undefined) {
      return;
    }
    item.status = status;
    item.terminalAt = this.now();
  }

  async processQueue(): Promise<void> {
    if (this.activeTransfer !== null) {
      return;
    }

    let acquired = false;
    if (this.coordinator) {
      if (!this.coordinator.tryAcquire('upload')) {
        return;
      }
      acquired = true;
    }

    const nextItem = this.queue.find((item) => item.status === 'queued');
    if (!nextItem) {
      if (acquired) {
        this.coordinator?.release('upload');
      }
      return;
    }

    this.activeTransfer = nextItem;
    nextItem.status = 'downloading';
    nextItem.startedAt = this.now();
    this.emitProgress(nextItem);

    const controller = new AbortController();
    this.abortControllers.set(nextItem.id, controller);

    try {
      const session = await this.tokenStorage.loadSession();
      if (!session) {
        throw new Error('No active session found.');
      }
      const drive = this.googleClient.getDriveClient(session.refreshToken);

      await streamFileUpload({
        drive,
        sourcePath: nextItem.sourcePath,
        fileName: nextItem.name,
        destinationFolderId: nextItem.destinationFolderId,
        totalBytes: nextItem.size,
        onProgress: (transferred, total) => {
          nextItem.transferredBytes = transferred;
          if (total !== null) {
            nextItem.totalBytes = total;
          }
          nextItem.progressPercent = Math.min(
            99,
            calculateTransferPercent(transferred, nextItem.totalBytes)
          );
          this.emitProgress(nextItem);
        },
        signal: controller.signal
      });

      const statusAfterStream = (nextItem as UploadTransferItem).status;
      if (controller.signal.aborted || statusAfterStream === 'cancelled') {
        this.markTerminal(nextItem, 'cancelled');
      } else {
        this.markTerminal(nextItem, 'completed');
        nextItem.progressPercent = 100;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        this.markTerminal(nextItem, 'cancelled');
      } else {
        this.markTerminal(nextItem, 'failed');
        const category = mapUploadErrorToCategory(err);
        nextItem.error = getUploadErrorMessage(category).en;
      }
    } finally {
      this.abortControllers.delete(nextItem.id);
      this.emitProgress(nextItem);
      if (this.activeTransfer === nextItem) {
        this.activeTransfer = null;
      }
      if (acquired) {
        this.coordinator?.release('upload');
      }
      void this.processQueue();
    }
  }

  cancel(transferId: string): void {
    const item = this.queue.find((entry) => entry.id === transferId);
    if (!item) return;

    if (item.status === 'downloading') {
      const controller = this.abortControllers.get(transferId);
      controller?.abort();
      this.markTerminal(item, 'cancelled');
      this.emitProgress(item);
    } else if (item.status === 'queued') {
      this.markTerminal(item, 'cancelled');
      this.emitProgress(item);
    }
  }

  retry(transferId: string): void {
    const item = this.queue.find((entry) => entry.id === transferId);
    if (!item) return;
    if (item.status !== 'failed' && item.status !== 'cancelled') return;

    item.status = 'queued';
    item.terminalAt = undefined;
    item.error = undefined;
    item.transferredBytes = 0;
    item.progressPercent = 0;

    const index = this.queue.indexOf(item);
    if (index !== -1 && index !== this.queue.length - 1) {
      this.queue.splice(index, 1);
      this.queue.push(item);
    }
    this.emitProgress(item);
    void this.processQueue();
  }

  clearFinished(): void {
    this.queue = this.queue.filter(
      (item) => item.status === 'downloading' || item.status === 'queued'
    );
  }

  /** Maximum size accepted per file is exposed for pre-start checks (FR-54). */
  static get maxUploadBytes(): number {
    return MAX_UPLOAD_BYTES;
  }
}
