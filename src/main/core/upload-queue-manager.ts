import * as fs from 'fs';
import * as path from 'path';
import type { drive_v3 } from 'googleapis';
import type { UploadStartParams, UploadTransferItem } from '../../shared/types';
import {
  resolveCollisionSafeName,
  mapUploadErrorToCategory,
  getUploadErrorMessage,
  type UploadErrorCategory
} from '../../shared/upload-helpers';
import { calculateTransferPercent } from '../../shared/download-helpers';
import { TokenStorage } from './token-storage';
import { GoogleAuthClient } from './google-client';
import { TransferQueueCoordinator } from './transfer-queue-coordinator';
import { streamFileUpload, MAX_UPLOAD_BYTES } from './upload-stream';

const CLEANUP_MAX_ATTEMPTS = 3;

export interface UploadQueueManagerOptions {
  /** Injectable source size probe for deterministic tests; defaults to fs.statSync. */
  readonly statSource?: (sourcePath: string) => number | null;
}

export interface UploadQueueSummary {
  activeTransfer: UploadTransferItem | null;
  queuedCount: number;
  totalCount: number;
}

function defaultStatSource(sourcePath: string): number | null {
  try {
    const stat = fs.statSync(sourcePath);
    return stat.isFile() ? stat.size : null;
  } catch {
    return null;
  }
}

/**
 * In-memory upload queue for the active session (Spec 016 T2/T3 / US-1, US-2).
 * Uploads join the shared sequential transfer queue with downloads through the
 * TransferQueueCoordinator, stream in bounded chunks, report real progress,
 * clean up incomplete Drive files, and keep entries only in memory.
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
  private readonly statSource: (sourcePath: string) => number | null;

  constructor(
    tokenStorage?: TokenStorage,
    googleClient?: GoogleAuthClient,
    now: () => number = Date.now,
    coordinator?: TransferQueueCoordinator,
    options?: UploadQueueManagerOptions
  ) {
    this.tokenStorage = tokenStorage || new TokenStorage();
    this.googleClient = googleClient || new GoogleAuthClient();
    this.now = now;
    this.coordinator = coordinator;
    this.statSource = options?.statSource || defaultStatSource;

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

  getQueueSummary(): UploadQueueSummary {
    const active = this.queue.find((item) => item.status === 'downloading') || null;
    const queuedCount = this.queue.filter((item) => item.status === 'queued').length;
    return {
      activeTransfer: active ? { ...active } : null,
      queuedCount,
      totalCount: (active ? 1 : 0) + queuedCount
    };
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

  /**
   * Lists active destination names. Returns null when the listing is
   * unavailable so callers can keep the current reservation safely.
   */
  private async listDestinationNames(folderId: string): Promise<string[] | null> {
    try {
      const session = await this.tokenStorage.loadSession();
      if (!session) {
        return null;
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
      return null;
    }
  }

  /**
   * Binds the upload to the destination folder captured here and resolves a
   * collision-safe name against active Drive items plus in-flight reservations.
   */
  async enqueue(params: UploadStartParams): Promise<UploadTransferItem> {
    const existingNames = (await this.listDestinationNames(params.destinationFolderId)) ?? [];
    const reservedNames = this.getReservedNames(params.destinationFolderId);
    const safeName = resolveCollisionSafeName(existingNames, reservedNames, params.name);

    const createdAt = this.now();
    const id = `upload-${createdAt}-${Math.random().toString(36).substring(2, 7)}`;
    const item: UploadTransferItem = {
      id,
      direction: 'upload',
      sourcePath: params.sourcePath,
      name: safeName,
      resolvedName: safeName,
      originalName: params.name,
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

  private applyError(item: UploadTransferItem, category: UploadErrorCategory): void {
    item.errorCategory = category;
    item.error = getUploadErrorMessage(category).en;
  }

  /**
   * Deletes an incomplete Drive file, retrying transient failures before the
   * terminal state is reported to the user (FR-12, FR-20, FR-61).
   */
  private async cleanupIncompleteDriveFile(
    drive: drive_v3.Drive,
    fileId: string | null
  ): Promise<void> {
    if (!fileId) {
      return;
    }
    const deleteFile = drive.files?.delete as unknown as
      | ((params: { fileId: string; supportsAllDrives?: boolean }) => Promise<unknown>)
      | undefined;
    if (typeof deleteFile !== 'function') {
      return;
    }
    for (let attempt = 1; attempt <= CLEANUP_MAX_ATTEMPTS; attempt++) {
      try {
        await deleteFile({ fileId, supportsAllDrives: true });
        return;
      } catch {
        // Retry transient cleanup failures before giving up; never report the
        // incomplete file as completed (FR-61).
      }
    }
  }

  /**
   * Revalidates the reserved name against a fresh destination listing and all
   * other in-flight reservations right before the attempt starts (FR-57).
   */
  private async revalidateNameBeforeStart(item: UploadTransferItem): Promise<void> {
    const existingNames = await this.listDestinationNames(item.destinationFolderId);
    if (existingNames === null) {
      return;
    }
    const reservedNames = this.getReservedNames(item.destinationFolderId, item.id);
    const safeName = resolveCollisionSafeName(existingNames, reservedNames, item.name);
    if (safeName !== item.name) {
      item.name = safeName;
      item.resolvedName = safeName;
      this.emitProgress(item);
    }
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

    let drive: drive_v3.Drive | null = null;
    let createdDriveFileId: string | null = null;

    try {
      // FR-59 / EC-45: validate the local source before any Drive request.
      const currentSize = this.statSource(nextItem.sourcePath);
      if (currentSize === null) {
        this.markTerminal(nextItem, 'cancelled');
        this.applyError(nextItem, 'source_unavailable');
        nextItem.progressPercent = 0;
        return;
      }
      // FR-22 / EC-68: use the source file's current size for every attempt.
      nextItem.size = currentSize;
      nextItem.totalBytes = currentSize;
      if (currentSize > MAX_UPLOAD_BYTES) {
        this.markTerminal(nextItem, 'failed');
        this.applyError(nextItem, 'file_too_large');
        return;
      }

      const session = await this.tokenStorage.loadSession();
      if (!session) {
        throw new Error('No active session found.');
      }
      drive = this.googleClient.getDriveClient(session.refreshToken);

      // FR-57 / EC-22 / EC-66: revalidate the reserved name before transfer.
      await this.revalidateNameBeforeStart(nextItem);

      await streamFileUpload({
        drive,
        sourcePath: nextItem.sourcePath,
        fileName: nextItem.name,
        destinationFolderId: nextItem.destinationFolderId,
        totalBytes: nextItem.size,
        onFileCreated: (fileId) => {
          createdDriveFileId = fileId;
        },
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
        await this.cleanupIncompleteDriveFile(drive, createdDriveFileId);
        this.markTerminal(nextItem, 'cancelled');
      } else {
        // Completion: renderer refreshes the destination listing only when it
        // is the visible folder (FR-11); no folder cache exists in Main.
        this.markTerminal(nextItem, 'completed');
        nextItem.transferredBytes = nextItem.totalBytes ?? nextItem.size;
        nextItem.progressPercent = 100;
      }
    } catch (err) {
      const isAbort = (err as Error).name === 'AbortError';
      const category = mapUploadErrorToCategory(err);
      // FR-61: confirm cleanup before finalizing the terminal state.
      if (drive) {
        await this.cleanupIncompleteDriveFile(drive, createdDriveFileId);
      }
      if (isAbort || category === 'source_unavailable') {
        this.markTerminal(nextItem, 'cancelled');
      } else {
        this.markTerminal(nextItem, 'failed');
      }
      if (!isAbort) {
        this.applyError(nextItem, category);
      }
    } finally {
      this.abortControllers.delete(nextItem.id);
      // Entries removed by cancelAllAndClear must not resurface via a late snapshot.
      if (this.queue.includes(nextItem)) {
        this.emitProgress(nextItem);
      }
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
      // FR-20, FR-61: abort now; processQueue confirms cleanup and then emits
      // the terminal cancelled state.
      const controller = this.abortControllers.get(transferId);
      controller?.abort();
    } else if (item.status === 'queued') {
      this.markTerminal(item, 'cancelled');
      this.emitProgress(item);
    }
  }

  /**
   * Starts a new attempt from byte 0 after revalidating the local source and
   * re-resolving the collision-safe name from the original source base name
   * against a fresh listing and current reservations (FR-22, FR-23, FR-60).
   */
  async retry(transferId: string): Promise<void> {
    const item = this.queue.find((entry) => entry.id === transferId);
    if (!item) return;
    if (item.status !== 'failed' && item.status !== 'cancelled') return;

    const currentSize = this.statSource(item.sourcePath);
    if (currentSize === null) {
      item.status = 'cancelled';
      item.terminalAt = this.now();
      this.applyError(item, 'source_unavailable');
      this.emitProgress(item);
      return;
    }

    item.status = 'queued';
    item.terminalAt = undefined;
    item.error = undefined;
    item.errorCategory = undefined;
    item.startedAt = undefined;
    item.transferredBytes = 0;
    item.progressPercent = 0;
    item.size = currentSize;
    item.totalBytes = currentSize;

    const existingNames = (await this.listDestinationNames(item.destinationFolderId)) ?? [];
    const reservedNames = this.getReservedNames(item.destinationFolderId, item.id);
    const originalName = item.originalName || path.basename(item.sourcePath) || item.name;
    const safeName = resolveCollisionSafeName(existingNames, reservedNames, originalName);
    item.name = safeName;
    item.resolvedName = safeName;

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

  /**
   * Aborts the active upload, cancels queued ones, releases all reservations,
   * and empties the queue (disconnect / window close, FR-32).
   */
  cancelAllAndClear(): void {
    const active = this.queue.find((item) => item.status === 'downloading');
    if (active) {
      this.abortControllers.get(active.id)?.abort();
    }
    for (const item of this.queue) {
      if (item.status === 'downloading' || item.status === 'queued') {
        item.status = 'cancelled';
        item.terminalAt = this.now();
        this.emitProgress(item);
      }
    }
    this.abortControllers.clear();
    this.activeTransfer = null;
    this.queue = [];
  }

  /** Maximum size accepted per file is exposed for pre-start checks (FR-54). */
  static get maxUploadBytes(): number {
    return MAX_UPLOAD_BYTES;
  }
}
