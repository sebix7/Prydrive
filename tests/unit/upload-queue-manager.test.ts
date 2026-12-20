import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { Readable } from 'stream';
import type { drive_v3 } from 'googleapis';
import {
  streamFileUpload,
  MAX_UPLOAD_BYTES
} from '../../src/main/core/upload-stream';
import { UploadQueueManager } from '../../src/main/core/upload-queue-manager';
import { TransferQueueCoordinator } from '../../src/main/core/transfer-queue-coordinator';
import type { TokenStorage } from '../../src/main/core/token-storage';
import type { GoogleAuthClient } from '../../src/main/core/google-client';
import type { UploadTransferItem, UploadStartParams } from '../../src/shared/types';

const tempFiles: string[] = [];

function createTempFile(name: string, content: Buffer): string {
  const filePath = path.join(
    os.tmpdir(),
    `prydrive-upload-test-${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`
  );
  fs.writeFileSync(filePath, content);
  tempFiles.push(filePath);
  return filePath;
}

afterEach(() => {
  for (const filePath of tempFiles) {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore cleanup errors
    }
  }
  tempFiles.length = 0;
});

function createFakeDrive(options: {
  existingNames?: string[];
  onCreate?: (params: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
  deleteFailures?: number;
} = {}): {
  drive: drive_v3.Drive;
  createCalls: Array<Record<string, unknown>>;
  deleteCalls: string[];
} {
  const createCalls: Array<Record<string, unknown>> = [];
  const deleteCalls: string[] = [];
  let deleteFailuresRemaining = options.deleteFailures ?? 0;
  const drive = {
    files: {
      list: async () => ({
        data: {
          files: (options.existingNames ?? []).map((name, index) => ({
            id: `existing-${index}`,
            name,
            mimeType: 'application/octet-stream'
          })),
          nextPageToken: null
        }
      }),
      create: async (params: Record<string, unknown>, callOptions?: { signal?: AbortSignal }) => {
        createCalls.push(params);
        if (options.onCreate) {
          const custom = await options.onCreate(params, callOptions?.signal);
          if (custom && typeof custom === 'object' && 'data' in (custom as object)) {
            return custom;
          }
        } else {
          const media = params.media as { body: Readable };
          for await (const _chunk of media.body) {
            // Consume the stream like the real Drive client does.
          }
        }
        return { data: { id: `drive-${createCalls.length}`, name: 'uploaded' } };
      },
      delete: async (params: { fileId: string }) => {
        deleteCalls.push(params.fileId);
        if (deleteFailuresRemaining > 0) {
          deleteFailuresRemaining--;
          const error = new Error('ECONNRESET');
          (error as Error & { code?: string }).code = 'ECONNRESET';
          throw error;
        }
        return { data: {} };
      }
    }
  } as unknown as drive_v3.Drive;
  return { drive, createCalls, deleteCalls };
}

function createManager(options: {
  drive?: drive_v3.Drive;
  existingNames?: string[];
  coordinator?: TransferQueueCoordinator;
  onCreate?: (params: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
  now?: () => number;
  deleteFailures?: number;
  statSource?: (sourcePath: string) => number | null;
} = {}): {
  manager: UploadQueueManager;
  createCalls: Array<Record<string, unknown>>;
  deleteCalls: string[];
} {
  const fake = options.drive
    ? {
        drive: options.drive,
        createCalls: [] as Array<Record<string, unknown>>,
        deleteCalls: [] as string[]
      }
    : createFakeDrive({
        existingNames: options.existingNames,
        onCreate: options.onCreate,
        deleteFailures: options.deleteFailures
      });
  const tokenStorage = {
    loadSession: async () => ({
      refreshToken: 'refresh-token',
      email: 'user@example.com',
      savedAt: 0
    })
  } as unknown as TokenStorage;
  const googleClient = {
    getDriveClient: () => fake.drive,
    listDirectory: async () => ({
      files: (options.existingNames ?? []).map((name, index) => ({
        id: `existing-${index}`,
        name,
        mimeType: 'application/octet-stream'
      })),
      nextPageToken: null
    })
  } as unknown as GoogleAuthClient;

  const manager = new UploadQueueManager(
    tokenStorage,
    googleClient,
    options.now ?? (() => 1_000),
    options.coordinator,
    options.statSource ? { statSource: options.statSource } : undefined
  );
  return { manager, createCalls: fake.createCalls, deleteCalls: fake.deleteCalls };
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
  }
};

const waitForIdle = async (manager: UploadQueueManager): Promise<void> => {
  for (let i = 0; i < 100; i++) {
    await flush();
    if (!manager.hasInFlightTransfers()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

function params(overrides: Partial<UploadStartParams> = {}): UploadStartParams {
  const sourcePath = overrides.sourcePath ?? createTempFile('report.pdf', Buffer.alloc(10, 'a'));
  return {
    sourcePath,
    name: 'report.pdf',
    size: fs.statSync(sourcePath).size,
    destinationFolderId: 'folder-a',
    destinationFolderName: 'Folder A',
    ...overrides
  };
}

describe('streamFileUpload (Spec 016 T2 / US-1 / FR-54, NFR-1, NFR-3)', () => {
  it('streams a local file through resumable drive.files.create in bounded chunks with progress', async () => {
    const content = Buffer.alloc(300 * 1024, 'x');
    const sourcePath = createTempFile('large.bin', content);
    const chunkSizes: number[] = [];
    const progress: Array<{ transferred: number; total: number }> = [];
    const { drive, createCalls } = createFakeDrive({
      onCreate: async (createParams) => {
        const media = createParams.media as { body: Readable };
        for await (const chunk of media.body) {
          chunkSizes.push((chunk as Buffer).length);
        }
      }
    });

    await streamFileUpload({
      drive,
      sourcePath,
      fileName: 'large.bin',
      destinationFolderId: 'folder-a',
      totalBytes: content.length,
      onProgress: (transferred, total) => {
        progress.push({ transferred, total: total ?? 0 });
      }
    });

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].uploadType).toBe('resumable');
    expect(createCalls[0].requestBody).toEqual({
      name: 'large.bin',
      parents: ['folder-a']
    });
    // Bounded chunks: more than one chunk and none larger than the stream buffer.
    expect(chunkSizes.length).toBeGreaterThan(1);
    expect(Math.max(...chunkSizes)).toBeLessThanOrEqual(256 * 1024);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1]).toEqual({
      transferred: content.length,
      total: content.length
    });
  });

  it('uploads a zero-byte file without division by zero and reports completion progress', async () => {
    const sourcePath = createTempFile('empty.txt', Buffer.alloc(0));
    const progress: Array<{ transferred: number; total: number | null }> = [];
    const { drive, createCalls } = createFakeDrive();

    await streamFileUpload({
      drive,
      sourcePath,
      fileName: 'empty.txt',
      destinationFolderId: 'folder-a',
      totalBytes: 0,
      onProgress: (transferred, total) => progress.push({ transferred, total })
    });

    expect(createCalls).toHaveLength(1);
    expect(progress.every((entry) => Number.isFinite(entry.transferred))).toBe(true);
    expect(progress[progress.length - 1].transferred).toBe(0);
  });

  it('fails before transfer when the file exceeds the 5 TB per-file limit', async () => {
    const sourcePath = createTempFile('huge.bin', Buffer.from('small'));
    const { drive, createCalls } = createFakeDrive();

    await expect(
      streamFileUpload({
        drive,
        sourcePath,
        fileName: 'huge.bin',
        destinationFolderId: 'folder-a',
        totalBytes: MAX_UPLOAD_BYTES + 1
      })
    ).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
    expect(createCalls).toHaveLength(0);
  });

  it('rejects with AbortError before any Drive request when the signal is already aborted', async () => {
    const sourcePath = createTempFile('aborted.txt', Buffer.from('data'));
    const { drive, createCalls } = createFakeDrive();
    const controller = new AbortController();
    controller.abort();

    await expect(
      streamFileUpload({
        drive,
        sourcePath,
        fileName: 'aborted.txt',
        destinationFolderId: 'folder-a',
        totalBytes: 4,
        signal: controller.signal
      })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(createCalls).toHaveLength(0);
  });
});

describe('UploadQueueManager foundation (Spec 016 T2 / US-1 / FR-1..FR-8, NFR-9)', () => {
  it('exposes enqueue, processQueue, hasInFlightTransfers, getQueue, and progress listeners', () => {
    const { manager } = createManager();
    expect(typeof manager.enqueue).toBe('function');
    expect(typeof manager.processQueue).toBe('function');
    expect(typeof manager.hasInFlightTransfers).toBe('function');
    expect(typeof manager.getQueue).toBe('function');
    expect(typeof manager.onProgress).toBe('function');
    expect(manager.hasInFlightTransfers()).toBe(false);
    expect(manager.getQueue()).toEqual([]);
  });

  it('captures the destination folder and resolves a collision-safe name at enqueue', async () => {
    const { manager, createCalls } = createManager({ existingNames: ['report.pdf'] });
    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));

    const item = await manager.enqueue(params({ destinationFolderId: 'folder-a' }));
    await flush();

    expect(item.name).toBe('report (1).pdf');
    expect(item.destinationFolderId).toBe('folder-a');
    expect(item.destinationFolderName).toBe('Folder A');
    // The first progress snapshot is queued before the upload starts.
    expect(snapshots[0].status).toBe('queued');
    expect(createCalls[0].requestBody).toMatchObject({
      name: 'report (1).pdf',
      parents: ['folder-a']
    });
    const stored = manager.getQueue()[0];
    expect(stored.destinationFolderId).toBe('folder-a');
    await waitForIdle(manager);
  });

  it('assigns distinct names to two queued uploads with the same name and uses reservations', async () => {
    const firstRelease: { resolve?: () => void } = {};
    const { manager, createCalls } = createManager({
      existingNames: ['report.pdf'],
      onCreate: () =>
        new Promise<void>((resolve) => {
          firstRelease.resolve = resolve;
        })
    });

    const first = await manager.enqueue(params());
    const second = await manager.enqueue(params());

    expect(first.name).toBe('report (1).pdf');
    expect(second.name).toBe('report (2).pdf');
    expect(second.status).toBe('queued');
    expect(createCalls).toHaveLength(1);

    firstRelease.resolve?.();
    await waitForIdle(manager);
    expect(createCalls).toHaveLength(2);
    expect(createCalls[1].requestBody).toMatchObject({ name: 'report (2).pdf' });
  });

  it('processes uploads one at a time in FIFO order and marks completion at 100%', async () => {
    let releaseFirst: (() => void) | undefined;
    let activeCalls = 0;
    let maxActiveCalls = 0;
    const names: string[] = [];
    const { manager } = createManager({
      onCreate: async (createParams) => {
        activeCalls++;
        maxActiveCalls = Math.max(maxActiveCalls, activeCalls);
        names.push((createParams.requestBody as { name: string }).name);
        try {
          if (!releaseFirst) {
            await new Promise<void>((resolve) => {
              releaseFirst = resolve;
            });
          } else {
            await Promise.resolve();
          }
        } finally {
          activeCalls--;
        }
      }
    });

    await manager.enqueue(params({ name: 'one.txt', sourcePath: createTempFile('one.txt', Buffer.from('one')) }));
    await manager.enqueue(params({ name: 'two.txt', sourcePath: createTempFile('two.txt', Buffer.from('two')) }));
    await flush();

    expect(names).toEqual(['one.txt']);
    expect(maxActiveCalls).toBe(1);

    releaseFirst?.();
    await waitForIdle(manager);

    expect(names).toEqual(['one.txt', 'two.txt']);
    expect(maxActiveCalls).toBe(1);
    const queue = manager.getQueue();
    expect(queue.every((entry) => entry.status === 'completed')).toBe(true);
    expect(queue.every((entry) => entry.progressPercent === 100)).toBe(true);
    expect(manager.hasInFlightTransfers()).toBe(false);
  });

  it('takes turns with downloads through the shared transfer coordinator', async () => {
    const coordinator = new TransferQueueCoordinator();
    expect(coordinator.tryAcquire('download')).toBe(true);

    const { manager, createCalls } = createManager({ coordinator });
    const item = await manager.enqueue(params());
    await flush();

    expect(item.destinationFolderId).toBe('folder-a');
    expect(createCalls).toHaveLength(0);
    expect(manager.getQueue()[0].status).toBe('queued');
    expect(coordinator.tryAcquire('upload')).toBe(false);

    coordinator.release('download');
    await flush();
    await flush();

    expect(createCalls).toHaveLength(1);
    expect(coordinator.tryAcquire('download')).toBe(false);
    await waitForIdle(manager);
    expect(manager.getQueue()[0].status).toBe('completed');
  });

  it('unsubscribe stops progress listeners and getQueue returns a copy', async () => {
    const { manager } = createManager();
    const seen: string[] = [];
    const unsubscribe = manager.onProgress((item) => seen.push(item.status));
    await manager.enqueue(params());
    await manager.enqueue(params());
    const count = seen.length;
    unsubscribe();
    await flush();
    expect(seen.length).toBe(count);
    const copy = manager.getQueue();
    copy.push(copy[0]);
    expect(manager.getQueue().length).toBe(2);
    await waitForIdle(manager);
  });

  it('registers upload IPC channels, forwards progress events, and exposes the preload upload namespace', () => {
    const ipcSource = readFileSync(
      resolve(__dirname, '../../src/main/ipc/upload-ipc.ts'),
      'utf-8'
    );
    const preloadSource = readFileSync(
      resolve(__dirname, '../../src/preload/index.ts'),
      'utf-8'
    );
    const preloadTypes = readFileSync(
      resolve(__dirname, '../../src/preload/index.d.ts'),
      'utf-8'
    );
    const channelsSource = readFileSync(
      resolve(__dirname, '../../src/shared/ipc-channels.ts'),
      'utf-8'
    );

    expect(ipcSource).toContain('IPC_CHANNELS.UPLOAD_START');
    expect(ipcSource).toContain('IPC_CHANNELS.UPLOAD_CANCEL');
    expect(ipcSource).toContain('IPC_CHANNELS.UPLOAD_RETRY');
    expect(ipcSource).toContain('IPC_CHANNELS.UPLOAD_CLEAR_FINISHED');
    expect(ipcSource).toContain('IPC_CHANNELS.UPLOAD_PROGRESS_EVENT');

    expect(channelsSource).toContain("UPLOAD_START: 'upload:start'");
    expect(channelsSource).toContain("UPLOAD_PROGRESS_EVENT: 'upload:progress-event'");

    expect(preloadSource).toContain('upload: {');
    expect(preloadSource).toContain('startUpload:');
    expect(preloadSource).toContain('cancelUpload:');
    expect(preloadSource).toContain('retryUpload:');
    expect(preloadSource).toContain('clearFinishedUploads:');
    expect(preloadSource).toContain('onProgress:');

    expect(preloadTypes).toContain('upload: {');
    expect(preloadTypes).toContain('startUpload');
    expect(preloadTypes).toContain('clearFinishedUploads');
  });
});

describe('UploadQueueManager processing, progress, cancel, retry, cleanup (Spec 016 T3 / US-2 / FR-9..FR-15, FR-53..FR-55, NFR-1, NFR-2, NFR-7)', () => {
  it('marks a failed upload with a localized reason and starts the next queued transfer (FR-12, FR-13)', async () => {
    let attempts = 0;
    const { manager } = createManager({
      onCreate: async (createParams) => {
        attempts++;
        const name = (createParams.requestBody as { name: string }).name;
        if (name === 'fails.txt') {
          const error = new Error('storageQuotaExceeded');
          (error as Error & { response?: unknown }).response = { status: 403, message: 'storageQuotaExceeded' };
          throw error;
        }
      }
    });

    const first = await manager.enqueue(
      params({ name: 'fails.txt', sourcePath: createTempFile('fails.txt', Buffer.from('data')) })
    );
    const second = await manager.enqueue(
      params({ name: 'next.txt', sourcePath: createTempFile('next.txt', Buffer.from('data')) })
    );
    await waitForIdle(manager);

    expect(attempts).toBe(2);
    const failing = manager.getQueue().find((item) => item.id === first.id)!;
    const next = manager.getQueue().find((item) => item.id === second.id)!;
    expect(failing.status).toBe('failed');
    expect(failing.errorCategory).toBe('quota_exceeded');
    expect(failing.error).toBe('Storage or upload quota exceeded.');
    expect(failing.terminalAt).toBeDefined();
    expect(next.status).toBe('completed');
  });

  it('cancels an active upload, cleans up its incomplete Drive file with retry, and starts the next transfer (FR-20, FR-61, EC-12)', async () => {
    let releaseFirst: (() => void) | undefined;
    const firstStarted = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstSignal: AbortSignal | undefined;
    let createCount = 0;
    const { manager, createCalls, deleteCalls } = createManager({
      deleteFailures: 1,
      onCreate: async (createParams, signal) => {
        createCount++;
        const name = (createParams.requestBody as { name: string }).name;
        if (createCount === 1) {
          firstSignal = signal;
          releaseFirst?.();
          // Wait until cancellation aborts the request, then confirm the partial file id.
          await new Promise<void>((resolve) => {
            if (signal?.aborted) {
              resolve();
              return;
            }
            signal?.addEventListener('abort', () => resolve(), { once: true });
          });
          return { data: { id: 'drive-incomplete', name } };
        }
        return undefined;
      }
    });

    const first = await manager.enqueue(
      params({ name: 'active.txt', sourcePath: createTempFile('active.txt', Buffer.from('active')) })
    );
    await firstStarted;
    const second = await manager.enqueue(
      params({ name: 'waiting.txt', sourcePath: createTempFile('waiting.txt', Buffer.from('waiting')) })
    );
    await flush();
    expect(manager.getQueue().find((item) => item.id === first.id)!.status).toBe('downloading');

    manager.cancel(first.id);
    expect(firstSignal?.aborted).toBe(true);
    await waitForIdle(manager);

    const cancelled = manager.getQueue().find((item) => item.id === first.id)!;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.terminalAt).toBeDefined();
    // Cleanup is retried after a transient failure and finally confirmed.
    expect(deleteCalls).toEqual(['drive-incomplete', 'drive-incomplete']);
    const next = manager.getQueue().find((item) => item.id === second.id)!;
    expect(next.status).toBe('completed');
    expect(createCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('cancels a queued upload, releases its name reservation, and leaves the active upload untouched (FR-21, EC-13)', async () => {
    let releaseActive: (() => void) | undefined;
    const { manager, createCalls } = createManager({
      existingNames: ['report.pdf'],
      onCreate: async (createParams) => {
        const name = (createParams.requestBody as { name: string }).name;
        if (name === 'report (1).pdf' && !releaseActive) {
          await new Promise<void>((resolve) => {
            releaseActive = resolve;
          });
        }
      }
    });

    const active = await manager.enqueue(params());
    const queued = await manager.enqueue(params());
    await flush();
    expect(active.name).toBe('report (1).pdf');
    expect(queued.name).toBe('report (2).pdf');

    manager.cancel(queued.id);
    const afterCancel = manager.getQueue();
    expect(afterCancel.find((item) => item.id === queued.id)!.status).toBe('cancelled');
    expect(afterCancel.find((item) => item.id === active.id)!.status).toBe('downloading');
    expect(createCalls).toHaveLength(1);

    // The released reservation lets a new upload claim the freed name again.
    const reclaimed = await manager.enqueue(params());
    expect(reclaimed.name).toBe('report (2).pdf');
    manager.cancel(reclaimed.id);
    releaseActive?.();
    await waitForIdle(manager);
    expect(manager.getQueue().find((item) => item.id === active.id)!.status).toBe('completed');
  });

  it('reports actual transferred bytes within 0-100 and completes a zero-byte file at 100 without division by zero (FR-10, EC-1, EC-20, NFR-2)', async () => {
    const content = Buffer.alloc(300 * 1024, 'z');
    const sourcePath = createTempFile('measured.bin', content);
    const { manager } = createManager();
    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));

    await manager.enqueue(params({ name: 'measured.bin', sourcePath }));
    await waitForIdle(manager);

    const finished = manager.getQueue()[0];
    expect(finished.status).toBe('completed');
    expect(finished.progressPercent).toBe(100);
    expect(finished.transferredBytes).toBe(content.length);
    expect(finished.totalBytes).toBe(content.length);

    const activeSnapshots = snapshots.filter(
      (item) => item.name === 'measured.bin' && item.status === 'downloading'
    );
    for (const snapshot of activeSnapshots) {
      expect(snapshot.transferredBytes).toBeGreaterThanOrEqual(0);
      expect(snapshot.transferredBytes).toBeLessThanOrEqual(content.length);
      expect(snapshot.progressPercent).toBeGreaterThanOrEqual(0);
      expect(snapshot.progressPercent).toBeLessThanOrEqual(99);
    }

    const emptyPath = createTempFile('empty.txt', Buffer.alloc(0));
    const emptySnapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => emptySnapshots.push(item));
    const empty = await manager.enqueue(params({ name: 'empty.txt', sourcePath: emptyPath }));
    await waitForIdle(manager);
    const emptyItem = manager.getQueue().find((item) => item.id === empty.id)!;
    expect(emptyItem.status).toBe('completed');
    expect(emptyItem.progressPercent).toBe(100);
    expect(emptyItem.totalBytes).toBe(0);
    const emptyActive = emptySnapshots.filter(
      (item) => item.id === empty.id && item.status === 'downloading'
    );
    expect(emptyActive.length).toBeGreaterThan(0);
    for (const snapshot of emptyActive) {
      expect(snapshot.progressPercent).toBe(0);
      expect(Number.isFinite(snapshot.progressPercent)).toBe(true);
    }
  });

  it('revalidates the reserved name before start and uses the next collision-safe name when occupied (FR-57, EC-22, EC-66)', async () => {
    const coordinator = new TransferQueueCoordinator();
    coordinator.tryAcquire('download');
    const existingNames: string[] = [];
    const { manager, createCalls } = createManager({ coordinator, existingNames });

    const item = await manager.enqueue(params({ name: 'report.pdf' }));
    expect(item.name).toBe('report.pdf');
    // Another client claims the name before this upload starts.
    existingNames.push('report.pdf');

    coordinator.release('download');
    await waitForIdle(manager);

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].requestBody).toMatchObject({ name: 'report (1).pdf' });
    expect(manager.getQueue()[0].name).toBe('report (1).pdf');
    expect(manager.getQueue()[0].status).toBe('completed');
  });

  it('retries from byte 0 with current size, re-resolved name, and rejoins the queue tail (FR-22, FR-23, EC-67, EC-68)', async () => {
    const sourcePath = createTempFile('report.pdf', Buffer.from('v1'));
    let failFirst = true;
    const { manager, createCalls } = createManager({
      existingNames: [],
      onCreate: async (createParams) => {
        const name = (createParams.requestBody as { name: string }).name;
        if (name === 'report.pdf' && failFirst) {
          failFirst = false;
          const error = new Error('Rate Limit Exceeded');
          (error as Error & { response?: unknown }).response = { status: 403, message: 'rateLimitExceeded' };
          throw error;
        }
      }
    });

    const failed = await manager.enqueue(params({ name: 'report.pdf', sourcePath }));
    await waitForIdle(manager);
    expect(manager.getQueue().find((item) => item.id === failed.id)!.status).toBe('failed');

    // Source changes size and the old name gets occupied by another item.
    fs.writeFileSync(sourcePath, Buffer.alloc(25, 'w'));
    // A fresh listing sees both the original name and the earlier failed attempt's name taken.
    (manager as unknown as { listDestinationNames: (id: string) => Promise<string[]> }).listDestinationNames = async () => [
      'report.pdf',
      'report (1).pdf'
    ];

    const other = await manager.enqueue(
      params({ name: 'other.txt', sourcePath: createTempFile('other.txt', Buffer.from('other')) })
    );
    manager.cancel(other.id);

    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));
    await manager.retry(failed.id);
    await waitForIdle(manager);

    const retried = manager.getQueue().find((item) => item.id === failed.id)!;
    expect(retried.status).toBe('completed');
    expect(retried.name).toBe('report (2).pdf');
    expect(retried.totalBytes).toBe(25);
    expect(retried.transferredBytes).toBe(25);
    expect(retried.progressPercent).toBe(100);
    const retriedSnapshots = snapshots.filter((item) => item.id === failed.id);
    expect(retriedSnapshots.some((item) => item.status === 'queued' && item.progressPercent === 0)).toBe(
      true
    );
    const lastCreate = createCalls[createCalls.length - 1];
    expect(lastCreate.requestBody).toMatchObject({ name: 'report (2).pdf' });
    // The retried attempt rejoins after entries already in the queue.
    const queueIds = manager.getQueue().map((item) => item.id);
    expect(queueIds.indexOf(failed.id)).toBeGreaterThan(queueIds.indexOf(other.id));
  });

  it('keeps a retry cancelled with source_unavailable when the source is missing and sends no Drive request (FR-59, FR-60, EC-14)', async () => {
    const sourcePath = createTempFile('report.pdf', Buffer.from('data'));
    let failFirst = true;
    const { manager, createCalls } = createManager({
      onCreate: async () => {
        if (failFirst) {
          failFirst = false;
          throw new Error('ECONNRESET');
        }
      }
    });

    const item = await manager.enqueue(params({ name: 'report.pdf', sourcePath }));
    await waitForIdle(manager);
    expect(manager.getQueue()[0].status).toBe('failed');
    const createCountAfterFailure = createCalls.length;

    fs.unlinkSync(sourcePath);
    const listingSpy: string[] = [];
    (manager as unknown as { listDestinationNames: (id: string) => Promise<string[]> }).listDestinationNames = async (
      folderId: string
    ) => {
      listingSpy.push(folderId);
      return [];
    };

    await manager.retry(item.id);
    await flush();

    const kept = manager.getQueue()[0];
    expect(kept.status).toBe('cancelled');
    expect(kept.errorCategory).toBe('source_unavailable');
    expect(kept.error).toBe('The source file is unavailable.');
    expect(createCalls).toHaveLength(createCountAfterFailure);
    expect(listingSpy).toHaveLength(0);

    // Retry stays available once the source is restored.
    fs.writeFileSync(sourcePath, Buffer.from('restored'));
    await manager.retry(item.id);
    await waitForIdle(manager);
    expect(manager.getQueue()[0].status).toBe('completed');
  });

  it('cancels a queued upload whose source vanished before start without any Drive request (FR-59, EC-45)', async () => {
    let releaseFirst: (() => void) | undefined;
    const { manager, createCalls } = createManager({
      onCreate: async () => {
        if (!releaseFirst) {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
        }
      }
    });

    const first = await manager.enqueue(
      params({ name: 'first.txt', sourcePath: createTempFile('first.txt', Buffer.from('first')) })
    );
    const vanishedPath = createTempFile('vanished.txt', Buffer.from('vanished'));
    const second = await manager.enqueue(params({ name: 'vanished.txt', sourcePath: vanishedPath }));
    await flush();
    fs.unlinkSync(vanishedPath);

    releaseFirst?.();
    await waitForIdle(manager);

    const queue = manager.getQueue();
    expect(queue.find((item) => item.id === first.id)!.status).toBe('completed');
    const vanished = queue.find((item) => item.id === second.id)!;
    expect(vanished.status).toBe('cancelled');
    expect(vanished.errorCategory).toBe('source_unavailable');
    expect(vanished.error).toBe('The source file is unavailable.');
    expect(createCalls).toHaveLength(1);
  });

  it('cancels an active upload whose source becomes unavailable mid-upload, cleans up, and continues the queue (FR-59, EC-23, EC-46)', async () => {
    let failSource = true;
    const { manager, createCalls, deleteCalls } = createManager({
      onCreate: async (createParams) => {
        const name = (createParams.requestBody as { name: string }).name;
        if (name === 'locked.txt' && failSource) {
          failSource = false;
          const error = new Error('ENOENT: no such file or directory');
          (error as Error & { code?: string }).code = 'ENOENT';
          throw error;
        }
      }
    });

    const first = await manager.enqueue(
      params({ name: 'locked.txt', sourcePath: createTempFile('locked.txt', Buffer.from('locked')) })
    );
    const second = await manager.enqueue(
      params({ name: 'after.txt', sourcePath: createTempFile('after.txt', Buffer.from('after')) })
    );
    await waitForIdle(manager);

    const queue = manager.getQueue();
    const cancelled = queue.find((item) => item.id === first.id)!;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.errorCategory).toBe('source_unavailable');
    expect(cancelled.error).toBe('The source file is unavailable.');
    expect(deleteCalls).toHaveLength(0);
    expect(createCalls).toHaveLength(2);
    expect(queue.find((item) => item.id === second.id)!.status).toBe('completed');
  });

  it('fails before transfer when the source exceeds 5 TB and continues with the next queued upload (FR-54, EC-51)', async () => {
    const hugePath = createTempFile('huge.bin', Buffer.from('tiny'));
    const normalPath = createTempFile('normal.txt', Buffer.from('normal'));
    const { manager, createCalls } = createManager({
      statSource: (sourcePath) => {
        if (sourcePath === hugePath) {
          return MAX_UPLOAD_BYTES + 1;
        }
        return fs.statSync(sourcePath).size;
      }
    });

    const huge = await manager.enqueue(params({ name: 'huge.bin', sourcePath: hugePath, size: 4 }));
    const normal = await manager.enqueue(params({ name: 'normal.txt', sourcePath: normalPath, size: 6 }));
    await waitForIdle(manager);

    const queue = manager.getQueue();
    const failed = queue.find((item) => item.id === huge.id)!;
    expect(failed.status).toBe('failed');
    expect(failed.errorCategory).toBe('file_too_large');
    expect(failed.error).toBe("The file exceeds Google Drive's 5 TB per-file limit.");
    expect(queue.find((item) => item.id === normal.id)!.status).toBe('completed');
    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].requestBody).toMatchObject({ name: 'normal.txt' });
  });

  it('clears only terminal entries and leaves active and queued uploads in place (FR-24, EC-18)', async () => {
    let releaseActive: (() => void) | undefined;
    let holdNext = false;
    const { manager } = createManager({
      onCreate: async (createParams) => {
        const name = (createParams.requestBody as { name: string }).name;
        if (name === 'active.txt' && holdNext) {
          await new Promise<void>((resolve) => {
            releaseActive = resolve;
          });
        }
        if (name === 'fails.txt') {
          throw new Error('ECONNRESET');
        }
      }
    });

    const completed = await manager.enqueue(
      params({ name: 'done.txt', sourcePath: createTempFile('done.txt', Buffer.from('done')) })
    );
    await waitForIdle(manager);
    expect(manager.getQueue().find((item) => item.id === completed.id)!.status).toBe('completed');

    holdNext = true;
    const active = await manager.enqueue(
      params({ name: 'active.txt', sourcePath: createTempFile('active.txt', Buffer.from('active')) })
    );
    const queued = await manager.enqueue(
      params({ name: 'queued.txt', sourcePath: createTempFile('queued.txt', Buffer.from('queued')) })
    );
    await flush();

    manager.clearFinished();
    const remaining = manager.getQueue();
    expect(remaining.map((item) => item.id).sort()).toEqual([active.id, queued.id].sort());
    expect(remaining.find((item) => item.id === active.id)!.status).toBe('downloading');
    expect(remaining.find((item) => item.id === queued.id)!.status).toBe('queued');
    releaseActive?.();
    await waitForIdle(manager);
  });

  it('cancels all and clears the queue on demand without leaving entries behind (FR-32, T3 test list)', async () => {
    let releaseActive: (() => void) | undefined;
    const { manager, deleteCalls } = createManager({
      onCreate: async (createParams, signal) => {
        const name = (createParams.requestBody as { name: string }).name;
        if (name === 'active.txt') {
          await new Promise<void>((resolve) => {
            releaseActive = resolve;
            signal?.addEventListener('abort', () => resolve(), { once: true });
          });
          return { data: { id: 'drive-active', name } };
        }
      }
    });

    await manager.enqueue(
      params({ name: 'active.txt', sourcePath: createTempFile('active.txt', Buffer.from('active')) })
    );
    await manager.enqueue(
      params({ name: 'queued.txt', sourcePath: createTempFile('queued.txt', Buffer.from('queued')) })
    );
    await flush();

    manager.cancelAllAndClear();
    expect(manager.getQueue()).toEqual([]);
    expect(manager.hasInFlightTransfers()).toBe(false);
    releaseActive?.();
    await flush();
    await flush();
    expect(deleteCalls).toContain('drive-active');
  });

  it('retries incomplete-file cleanup before emitting the terminal cancelled state (FR-20, FR-61, EC-12)', async () => {
    let firstSignal: AbortSignal | undefined;
    const { manager, deleteCalls } = createManager({
      deleteFailures: 1,
      onCreate: async (createParams, signal) => {
        const name = (createParams.requestBody as { name: string }).name;
        firstSignal = signal;
        await new Promise<void>((resolve) => {
          if (signal?.aborted) {
            resolve();
            return;
          }
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
        return { data: { id: 'drive-partial', name } };
      }
    });
    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));

    const item = await manager.enqueue(
      params({ name: 'partial.txt', sourcePath: createTempFile('partial.txt', Buffer.from('partial')) })
    );
    await flush();
    expect(manager.getQueue().find((entry) => entry.id === item.id)!.status).toBe('downloading');

    manager.cancel(item.id);
    expect(firstSignal?.aborted).toBe(true);
    // FR-61: the terminal cancelled state is not emitted before cleanup is confirmed.
    expect(snapshots.filter((entry) => entry.status === 'cancelled')).toHaveLength(0);
    expect(deleteCalls).toHaveLength(0);

    await waitForIdle(manager);
    expect(deleteCalls).toEqual(['drive-partial', 'drive-partial']);
    const cancelledSnapshots = snapshots.filter((entry) => entry.id === item.id && entry.status === 'cancelled');
    expect(cancelledSnapshots).toHaveLength(1);
    expect(cancelledSnapshots[0].terminalAt).toBeDefined();
  });

  it('keeps an upload cancelled and never completed when cleanup fails repeatedly (FR-61, NFR-7)', async () => {
    const { manager, deleteCalls } = createManager({
      deleteFailures: 10,
      onCreate: async (createParams, signal) => {
        const name = (createParams.requestBody as { name: string }).name;
        await new Promise<void>((resolve) => {
          if (signal?.aborted) {
            resolve();
            return;
          }
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
        return { data: { id: 'drive-stuck', name } };
      }
    });
    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));

    const item = await manager.enqueue(
      params({ name: 'stuck.txt', sourcePath: createTempFile('stuck.txt', Buffer.from('stuck')) })
    );
    await flush();
    manager.cancel(item.id);
    await waitForIdle(manager);

    expect(deleteCalls).toEqual(['drive-stuck', 'drive-stuck', 'drive-stuck']);
    const finished = manager.getQueue().find((entry) => entry.id === item.id)!;
    expect(finished.status).toBe('cancelled');
    expect(finished.terminalAt).toBeDefined();
    expect(snapshots.some((entry) => entry.id === item.id && entry.status === 'completed')).toBe(false);
  });

  it('cancelAllAndClear removes the queue and emits no resurfacing snapshot after clearing (FR-32, FR-25)', async () => {
    const { manager, deleteCalls } = createManager({
      onCreate: async (createParams, signal) => {
        const name = (createParams.requestBody as { name: string }).name;
        await new Promise<void>((resolve) => {
          if (signal?.aborted) {
            resolve();
            return;
          }
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
        return { data: { id: 'drive-active', name } };
      }
    });
    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));

    await manager.enqueue(
      params({ name: 'active.txt', sourcePath: createTempFile('active.txt', Buffer.from('active')) })
    );
    await manager.enqueue(
      params({ name: 'queued.txt', sourcePath: createTempFile('queued.txt', Buffer.from('queued')) })
    );
    await flush();
    expect(snapshots.length).toBeGreaterThan(0);

    manager.cancelAllAndClear();
    const snapshotsAfterClear = snapshots.length;
    await flush();
    await flush();

    expect(deleteCalls).toContain('drive-active');
    expect(manager.getQueue()).toEqual([]);
    expect(manager.hasInFlightTransfers()).toBe(false);
    expect(snapshots.slice(snapshotsAfterClear)).toEqual([]);
  });

  it('keeps upload entries session-only in memory with no persistence API (FR-25, EC-24)', async () => {
    const { manager } = createManager();
    await manager.enqueue(
      params({ name: 'session.txt', sourcePath: createTempFile('session.txt', Buffer.from('session')) })
    );
    await waitForIdle(manager);
    expect(manager.getQueue()).toHaveLength(1);

    const { manager: freshManager } = createManager();
    expect(freshManager.getQueue()).toEqual([]);
    expect(freshManager.hasInFlightTransfers()).toBe(false);

    const managerSource = readFileSync(
      resolve(__dirname, '../../src/main/core/upload-queue-manager.ts'),
      'utf8'
    );
    expect(managerSource).not.toMatch(/localStorage|safeStorage|writeFile|electron-store/);
  });

  it('emits completion snapshots carrying the destination folder and name, and exposes the queue summary (FR-10, FR-11, FR-53)', async () => {
    const { manager } = createManager();
    const snapshots: UploadTransferItem[] = [];
    manager.onProgress((item) => snapshots.push(item));

    const item = await manager.enqueue(params({ name: 'visible.pdf', destinationFolderId: 'folder-a' }));
    await waitForIdle(manager);

    const completed = snapshots.find(
      (entry) => entry.id === item.id && entry.status === 'completed'
    );
    expect(completed).toBeDefined();
    expect(completed!.destinationFolderId).toBe('folder-a');
    expect(completed!.name).toBe('visible.pdf');
    expect(completed!.progressPercent).toBe(100);
    expect(manager.getQueueSummary()).toMatchObject({ queuedCount: 0, totalCount: 0 });
  });
});
