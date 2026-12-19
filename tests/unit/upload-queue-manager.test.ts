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
  onCreate?: (params: Record<string, unknown>) => Promise<void>;
} = {}): {
  drive: drive_v3.Drive;
  createCalls: Array<Record<string, unknown>>;
} {
  const createCalls: Array<Record<string, unknown>> = [];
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
      create: async (params: Record<string, unknown>) => {
        createCalls.push(params);
        if (options.onCreate) {
          await options.onCreate(params);
        } else {
          const media = params.media as { body: Readable };
          for await (const _chunk of media.body) {
            // Consume the stream like the real Drive client does.
          }
        }
        return { data: { id: `drive-${createCalls.length}`, name: 'uploaded' } };
      }
    }
  } as unknown as drive_v3.Drive;
  return { drive, createCalls };
}

function createManager(options: {
  drive?: drive_v3.Drive;
  existingNames?: string[];
  coordinator?: TransferQueueCoordinator;
  onCreate?: (params: Record<string, unknown>) => Promise<void>;
  now?: () => number;
} = {}): { manager: UploadQueueManager; createCalls: Array<Record<string, unknown>> } {
  const fake = options.drive
    ? { drive: options.drive, createCalls: [] as Array<Record<string, unknown>> }
    : createFakeDrive({ existingNames: options.existingNames, onCreate: options.onCreate });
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
    options.coordinator
  );
  return { manager, createCalls: fake.createCalls };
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
