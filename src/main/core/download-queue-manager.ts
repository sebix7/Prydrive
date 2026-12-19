import * as fs from 'fs';
import * as path from 'path';
import type {
  DownloadTransferItem,
  DownloadStartParams,
  IpcResult,
  RemovedDownloadNotice
} from '../../shared/types';
import {
  calculateTransferPercent,
  resolveNextAvailableFilename,
  resolveExportExtension,
  findExistingQueuedTransfer,
  isRetryBlockedByActiveDuplicate
} from '../../shared/download-helpers';
import { DownloadSettingsStorage } from './download-settings-storage';
import { TokenStorage } from './token-storage';
import { GoogleAuthClient } from './google-client';
import {
  streamFileDownload,
  streamFolderArchiveDownload
} from '../operations/download-stream';
import { TransferQueueCoordinator } from './transfer-queue-coordinator';

export class DownloadQueueManager {
  private queue: DownloadTransferItem[] = [];
  private activeTransfer: DownloadTransferItem | null = null;
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly listeners: Array<(item: DownloadTransferItem) => void> = [];
  private readonly remoteDeletedListeners: Array<(items: RemovedDownloadNotice[]) => void> = [];
  /**
   * Transfer IDs removed because their Drive item was deleted/trashed remotely.
   * Progress snapshots for these IDs must never be emitted again: a late snapshot
   * arriving after the removal event would resurrect the transfer in the Renderer
   * and could surface it as a stale "completed" entry.
   */
  private readonly removedTransferIds = new Set<string>();
  private monitorTimer: NodeJS.Timeout | null = null;
  private isVerifyingInFlight = false;

  private readonly settingsStorage: DownloadSettingsStorage;
  private readonly tokenStorage: TokenStorage;
  private readonly googleClient: GoogleAuthClient;
  private readonly now: () => number;
  private readonly coordinator?: TransferQueueCoordinator;

  constructor(
    settingsStorage?: DownloadSettingsStorage,
    tokenStorage?: TokenStorage,
    googleClient?: GoogleAuthClient,
    now: () => number = Date.now,
    coordinator?: TransferQueueCoordinator
  ) {
    this.settingsStorage = settingsStorage || new DownloadSettingsStorage();
    this.tokenStorage = tokenStorage || new TokenStorage();
    this.googleClient = googleClient || new GoogleAuthClient();
    this.now = now;
    this.coordinator = coordinator;

    if (this.coordinator) {
      this.coordinator.onReleased((releasedOwner) => {
        if (releasedOwner !== 'download') {
          void this.processQueue();
        }
      });
    }
  }

  get isMonitoring(): boolean {
    return this.monitorTimer !== null;
  }

  onProgress(listener: (item: DownloadTransferItem) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx !== -1) {
        this.listeners.splice(idx, 1);
      }
    };
  }

  onRemoteDeleted(listener: (items: RemovedDownloadNotice[]) => void): () => void {
    this.remoteDeletedListeners.push(listener);
    return () => {
      const idx = this.remoteDeletedListeners.indexOf(listener);
      if (idx !== -1) {
        this.remoteDeletedListeners.splice(idx, 1);
      }
    };
  }

  private emitProgress(item: DownloadTransferItem): void {
    // Never broadcast snapshots for transfers already removed by remote deletion.
    if (this.removedTransferIds.has(item.id)) {
      return;
    }
    const snapshot = { ...item };
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Suppress listener errors
      }
    }
  }

  private emitRemoteDeleted(items: RemovedDownloadNotice[]): void {
    const snapshot = [...items];
    for (const listener of this.remoteDeletedListeners) {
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

  private ensureMonitoringTimer(): void {
    if (this.monitorTimer === null && this.hasInFlightTransfers()) {
      this.monitorTimer = setInterval(() => {
        void this.verifyInFlightTransfers();
      }, 5000);
    }
  }

  private stopMonitoringTimer(): void {
    if (this.monitorTimer !== null) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
  }

  getQueue(): DownloadTransferItem[] {
    return [...this.queue];
  }

  enqueue(params: DownloadStartParams): DownloadTransferItem {
    // Omit duplicate requests for items already waiting in queued status (FR-14.1, FR-14.2)
    const existingQueued = findExistingQueuedTransfer(
      this.queue,
      params.driveItemId,
      params.exportMimeType
    );
    if (existingQueued) {
      return existingQueued;
    }

    const settings = this.settingsStorage.getSettings();
    const destDir = settings.defaultDownloadPath;

    try {
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }
    } catch {
      // Ignore if directory creation cannot be completed here; will fail during write stream
    }

    let desiredFilename = params.name;
    if (params.isDirectory) {
      desiredFilename = `${params.name}.zip`;
    } else if (params.exportMimeType) {
      const ext = resolveExportExtension(params.exportMimeType);
      if (!desiredFilename.toLowerCase().endsWith(ext)) {
        desiredFilename = `${params.name}${ext}`;
      }
    }

    let existingFiles: string[] = [];
    try {
      existingFiles = fs.readdirSync(destDir);
    } catch {
      existingFiles = [];
    }

    // Include filenames reserved by in-flight transfers targeting the same directory so active downloads are never overwritten (FR-14.3)
    const normalizedDestDir = path.resolve(destDir);
    const reservedInFlightNames = this.queue
      .filter(
        (entry) =>
          (entry.status === 'downloading' || entry.status === 'queued') &&
          path.resolve(path.dirname(entry.destinationPath)) === normalizedDestDir
      )
      .map((entry) => path.basename(entry.destinationPath));

    const finalFilename = resolveNextAvailableFilename(
      [...existingFiles, ...reservedInFlightNames],
      desiredFilename
    );
    const destinationPath = path.join(destDir, finalFilename);

    const createdAt = this.now();
    const item: DownloadTransferItem = {
      id: `transfer-${createdAt}-${Math.random().toString(36).substring(2, 7)}`,
      driveItemId: params.driveItemId,
      name: finalFilename,
      isDirectory: params.isDirectory,
      iconType: params.iconType,
      status: 'queued',
      transferredBytes: 0,
      totalBytes: params.totalBytes ?? null,
      progressPercent: 0,
      destinationPath,
      exportMimeType: params.exportMimeType,
      createdAt
    };

    this.queue.push(item);
    this.emitProgress(item);
    this.ensureMonitoringTimer();

    // Trigger queue processing asynchronously
    void this.processQueue();

    return item;
  }

  /**
   * Resolves a retargeted filename, reusing the original base counter when the current
   * name is an incremented copy (e.g. `notes (1).txt` -> `notes (2).txt`) (EC-31, EC-32).
   */
  private resolveRetargetFilename(existingFilenames: string[], desiredFilename: string): string {
    if (!existingFilenames.includes(desiredFilename)) {
      return desiredFilename;
    }

    const numbered = desiredFilename.match(/^(.*) \(\d+\)(\.[^.]*)?$/);
    if (numbered) {
      const rootName = `${numbered[1]}${numbered[2] ?? ''}`;
      if (existingFilenames.includes(rootName)) {
        return resolveNextAvailableFilename(existingFilenames, rootName);
      }
    }

    return resolveNextAvailableFilename(existingFilenames, desiredFilename);
  }

  /**
   * Retargets only transfers still waiting in the queue to a new directory (FR-18, EC-30..EC-36).
   * The active stream and finished transfers are never touched. Filenames are re-resolved
   * against existing files plus names reserved by other in-flight transfers in the target folder.
   */
  retargetQueuedTransfers(destinationDirectory: string): IpcResult<DownloadTransferItem[]> {
    const requestedDirectory = (destinationDirectory || '').trim();
    const fallbackDirectory = this.settingsStorage.getSettings().defaultDownloadPath;
    const targetDirectory = requestedDirectory || fallbackDirectory;

    if (!targetDirectory) {
      return {
        success: false,
        error: {
          code: 'DESTINATION_UNAVAILABLE',
          message: 'The destination directory is not available.'
        }
      };
    }

    try {
      if (!fs.existsSync(targetDirectory)) {
        fs.mkdirSync(targetDirectory, { recursive: true });
      }
    } catch (err) {
      return {
        success: false,
        error: {
          code: 'DESTINATION_UNAVAILABLE',
          message:
            (err as Error).message || 'The destination directory could not be created.'
        }
      };
    }

    let existingFiles: string[] = [];
    try {
      existingFiles = fs.readdirSync(targetDirectory);
    } catch {
      existingFiles = [];
    }

    const normalizedTarget = path.resolve(targetDirectory);
    const updated: DownloadTransferItem[] = [];

    for (const item of this.queue) {
      if (item.status !== 'queued') {
        continue;
      }
      if (path.resolve(path.dirname(item.destinationPath)) === normalizedTarget) {
        continue;
      }

      // Names already reserved by other in-flight transfers heading to the target folder.
      const reservedNames = this.queue
        .filter(
          (entry) =>
            entry !== item &&
            (entry.status === 'downloading' || entry.status === 'queued') &&
            path.resolve(path.dirname(entry.destinationPath)) === normalizedTarget
        )
        .map((entry) => path.basename(entry.destinationPath));

      const desiredFilename = path.basename(item.destinationPath) || item.name;
      const finalFilename = this.resolveRetargetFilename(
        [...existingFiles, ...reservedNames],
        desiredFilename
      );

      item.name = finalFilename;
      item.destinationPath = path.join(targetDirectory, finalFilename);
      updated.push(item);
    }

    for (const item of updated) {
      this.emitProgress(item);
    }

    return {
      success: true,
      data: updated.map((item) => ({ ...item }))
    };
  }

  /**
   * Applies a terminal transition and stamps the Terminal Timestamp exactly once
   * per attempt (Spec 014 FR-8). Entries removed for remote deletion never receive
   * a timestamp because they must not reach download history (FR-25).
   */
  private markTerminal(
    item: DownloadTransferItem,
    status: 'completed' | 'failed' | 'cancelled'
  ): void {
    if (item.status === status && item.terminalAt !== undefined) {
      return;
    }
    item.status = status;
    if (this.removedTransferIds.has(item.id)) {
      return;
    }
    item.terminalAt = this.now();
  }

  async processQueue(): Promise<void> {
    if (this.activeTransfer !== null) {
      // Strictly sequential: 1 download at a time (FR-3.3)
      return;
    }

    let acquired = false;
    if (this.coordinator) {
      if (!this.coordinator.tryAcquire('download')) {
        return;
      }
      acquired = true;
    }

    const nextItem = this.queue.find((item) => item.status === 'queued');
    if (!nextItem) {
      if (acquired) {
        this.coordinator?.release('download');
      }
      return;
    }

    this.activeTransfer = nextItem;
    nextItem.status = 'downloading';
    nextItem.startedAt = Date.now();
    this.emitProgress(nextItem);

    const controller = new AbortController();
    this.abortControllers.set(nextItem.id, controller);

    try {
      const session = await this.tokenStorage.loadSession();
      if (!session) {
        throw new Error('No active session found.');
      }

      const drive = this.googleClient.getDriveClient(session.refreshToken);

      let lastEmitAt = 0;
      let lastEmittedPercent = -1;

      const onProgress = (transferred: number, resolvedTotalBytes?: number | null): void => {
        if (resolvedTotalBytes !== undefined && resolvedTotalBytes !== null) {
          nextItem.totalBytes = resolvedTotalBytes;
        }
        nextItem.transferredBytes = transferred;
        const computedPercent = calculateTransferPercent(transferred, nextItem.totalBytes);
        // Keep active progress capped at 99% until stream & disk flush completely finalize
        const livePercent =
          nextItem.totalBytes && nextItem.totalBytes > 0
            ? Math.min(99, computedPercent)
            : computedPercent;
        nextItem.progressPercent = livePercent;

        const now = Date.now();
        if (livePercent !== lastEmittedPercent || now - lastEmitAt >= 150) {
          lastEmittedPercent = livePercent;
          lastEmitAt = now;
          this.emitProgress(nextItem);
        }
      };

      if (nextItem.isDirectory) {
        const result = await streamFolderArchiveDownload({
          drive,
          folderId: nextItem.driveItemId,
          folderName: nextItem.name,
          destinationPath: nextItem.destinationPath,
          onProgress,
          signal: controller.signal
        });
        if (result.warnings) {
          nextItem.warning = result.warnings;
        }
      } else {
        await streamFileDownload({
          drive,
          fileId: nextItem.driveItemId,
          destinationPath: nextItem.destinationPath,
          totalBytes: nextItem.totalBytes,
          exportMimeType: nextItem.exportMimeType,
          onProgress,
          signal: controller.signal
        });
      }

      // Read through the declared type: TypeScript narrows `status` to the
      // literal assigned above, but it may have been mutated asynchronously
      // by verifyInFlightTransfers() while the stream was running.
      const statusAfterStream = (nextItem as DownloadTransferItem).status;
      if (
        controller.signal.aborted ||
        statusAfterStream === 'cancelled' ||
        !this.queue.includes(nextItem)
      ) {
        this.markTerminal(nextItem, 'cancelled');
        try {
          if (fs.existsSync(nextItem.destinationPath)) {
            fs.unlinkSync(nextItem.destinationPath);
          }
        } catch {
          // Ignore partial file cleanup failures
        }
      } else {
        this.markTerminal(nextItem, 'completed');
        nextItem.progressPercent = 100;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        this.markTerminal(nextItem, 'cancelled');
        try {
          if (fs.existsSync(nextItem.destinationPath)) {
            fs.unlinkSync(nextItem.destinationPath);
          }
        } catch {
          // Ignore partial file cleanup failures
        }
      } else {
        console.error('[DownloadQueueManager] Download failed:', (err as Error).message || err);
        this.markTerminal(nextItem, 'failed');
        nextItem.error = (err as Error).message || 'Download failed';
        try {
          if (fs.existsSync(nextItem.destinationPath)) {
            fs.unlinkSync(nextItem.destinationPath);
          }
        } catch {
          // Ignore partial file cleanup failures
        }
      }
    } finally {
      this.abortControllers.delete(nextItem.id);
      if (this.queue.includes(nextItem)) {
        this.emitProgress(nextItem);
      }
      if (this.activeTransfer === nextItem) {
        this.activeTransfer = null;
      }
      if (acquired) {
        this.coordinator?.release('download');
      }
      if (!this.hasInFlightTransfers()) {
        this.stopMonitoringTimer();
      }
      // Continue next queued item in FIFO order
      void this.processQueue();
    }
  }

  cancel(transferId: string): void {
    const item = this.queue.find((i) => i.id === transferId);
    if (!item) return;

    if (item.status === 'downloading') {
      const controller = this.abortControllers.get(transferId);
      if (controller) {
        controller.abort();
      }
      try {
        if (fs.existsSync(item.destinationPath)) {
          fs.unlinkSync(item.destinationPath);
        }
      } catch {
        // Ignore partial file unlink failures
      }
      this.markTerminal(item, 'cancelled');
      this.emitProgress(item);
    } else if (item.status === 'queued') {
      this.markTerminal(item, 'cancelled');
      this.emitProgress(item);
    }

    if (!this.hasInFlightTransfers()) {
      this.stopMonitoringTimer();
    }
  }

  retry(transferId: string): void {
    const item = this.queue.find((i) => i.id === transferId);
    if (!item) return;

    if (item.status === 'failed' || item.status === 'cancelled') {
      // FR-11: reject retries while the same Drive item is downloading or queued.
      if (isRetryBlockedByActiveDuplicate(this.queue, item)) {
        return;
      }
      item.status = 'queued';
      item.terminalAt = undefined;
      item.error = undefined;
      item.warning = undefined;
      item.transferredBytes = 0;
      item.progressPercent = 0;
      // FR-10 / CR-1 (EC-24): an accepted retry rejoins Queue Order after every entry
      // that is already queued, so execution order and the Active Group agree.
      const currentIndex = this.queue.indexOf(item);
      if (currentIndex !== -1 && currentIndex !== this.queue.length - 1) {
        this.queue.splice(currentIndex, 1);
        this.queue.push(item);
      }
      this.emitProgress(item);
      this.ensureMonitoringTimer();
      void this.processQueue();
    }
  }

  clearCompleted(): void {
    this.queue = this.queue.filter(
      (item) => item.status === 'downloading' || item.status === 'queued'
    );
  }

  /**
   * Checks Google Drive status for all unique in-flight driveItemId items (FR-16, EC-21..EC-25).
   * If an item is trashed (trashed === true) or deleted (404/403), cancels stream, cleans up partial files,
   * removes item from queue, and emits onRemoteDeleted notice.
   */
  async verifyInFlightTransfers(): Promise<void> {
    if (this.isVerifyingInFlight) {
      return;
    }

    const inFlightItems = this.queue.filter(
      (item) => item.status === 'downloading' || item.status === 'queued'
    );
    if (inFlightItems.length === 0) {
      this.stopMonitoringTimer();
      return;
    }

    this.isVerifyingInFlight = true;

    try {
      const session = await this.tokenStorage.loadSession();
      if (!session) {
        return;
      }

      const drive = this.googleClient.getDriveClient(session.refreshToken);
      const uniqueDriveItemIds = Array.from(
        new Set(inFlightItems.map((item) => item.driveItemId))
      );
      const deletedDriveItemIds = new Set<string>();

      for (const driveItemId of uniqueDriveItemIds) {
        try {
          const res = await drive.files.get({
            fileId: driveItemId,
            fields: 'id, trashed',
            supportsAllDrives: true
          });
          if (res.data?.trashed) {
            deletedDriveItemIds.add(driveItemId);
          }
        } catch (err: unknown) {
          const errorStatus =
            (err as { status?: number; code?: number })?.status ||
            (err as { status?: number; code?: number })?.code;
          if (errorStatus === 404 || errorStatus === 403) {
            deletedDriveItemIds.add(driveItemId);
          }
          // Transient errors (500, 503, ECONNRESET, timeout) are ignored (EC-23)
        }
      }

      if (deletedDriveItemIds.size > 0) {
        const removedNotices: RemovedDownloadNotice[] = [];
        const affectedItems = this.queue.filter(
          (item) =>
            (item.status === 'downloading' || item.status === 'queued') &&
            deletedDriveItemIds.has(item.driveItemId)
        );

        for (const item of affectedItems) {
          // Register the removal before aborting so any synchronous progress
          // callback fired during stream teardown is suppressed.
          this.removedTransferIds.add(item.id);
          if (item.status === 'downloading') {
            const controller = this.abortControllers.get(item.id);
            if (controller) {
              controller.abort();
            }
            item.status = 'cancelled';
            try {
              if (fs.existsSync(item.destinationPath)) {
                fs.unlinkSync(item.destinationPath);
              }
            } catch {
              // File descriptor may be closing; processQueue catch handles unlink on close
            }
            if (this.activeTransfer?.id === item.id) {
              this.activeTransfer = null;
            }
          } else if (item.status === 'queued') {
            item.status = 'cancelled';
          }
          removedNotices.push({
            id: item.id,
            name: item.name,
            driveItemId: item.driveItemId
          });
        }

        const affectedIds = new Set(affectedItems.map((i) => i.id));
        this.queue = this.queue.filter((item) => !affectedIds.has(item.id));

        this.emitRemoteDeleted(removedNotices);

        if (this.activeTransfer === null) {
          void this.processQueue();
        }

        if (!this.hasInFlightTransfers()) {
          this.stopMonitoringTimer();
        }
      }
    } finally {
      this.isVerifyingInFlight = false;
    }
  }

  /**
   * Immediately aborts any active transfer, removes partial files, cancels queued items,
   * and empties the in-memory queue (e.g. on account disconnect) (FR-15, EC-18, EC-19, EC-20).
   */
  cancelAllAndClear(): void {
    this.stopMonitoringTimer();
    for (const item of this.queue) {
      if (item.status === 'downloading') {
        const controller = this.abortControllers.get(item.id);
        if (controller) {
          controller.abort();
        }
        item.status = 'cancelled';
        try {
          if (fs.existsSync(item.destinationPath)) {
            fs.unlinkSync(item.destinationPath);
          }
        } catch {
          // File descriptor may still be closing; processQueue catch block cleans up after close
        }
      } else if (item.status === 'queued') {
        item.status = 'cancelled';
      }
    }
    this.abortControllers.clear();
    this.removedTransferIds.clear();
    this.activeTransfer = null;
    this.queue = [];
  }
}
