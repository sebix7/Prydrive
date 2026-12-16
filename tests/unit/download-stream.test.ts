import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough, Readable } from 'stream';
import type { drive_v3 } from 'googleapis';
import { streamFolderArchiveDownload } from '../../src/main/operations/download-stream';
import { DownloadQueueManager } from '../../src/main/core/download-queue-manager';
import {
  calculateTransferPercent,
  partitionTransfersByStatus
} from '../../src/shared/download-helpers';
import type { DownloadTransferItem } from '../../src/shared/types';

describe('Folder Archive Streaming Progress & Resilience (Spec 012 US-2 / FR-4, EC-5, EC-10)', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    for (const filePath of tempFiles) {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    tempFiles.length = 0;
  });

  function createTempZipPath(name: string): string {
    const zipPath = path.join(os.tmpdir(), `prydrive-test-${Date.now()}-${Math.random().toString(36).slice(2)}-${name}.zip`);
    tempFiles.push(zipPath);
    return zipPath;
  }

  it('should emit incremental byte progress and exact summed totalBytes while zipping nested files (not 0% -> 100%)', async () => {
    const chunkA1 = Buffer.alloc(1000, 'a');
    const chunkA2 = Buffer.alloc(1000, 'b');
    const chunkB1 = Buffer.alloc(2000, 'c');

    const mockDrive = {
      files: {
        list: async ({ q }: { q: string }) => {
          if (q.includes("'root-folder'")) {
            return {
              data: {
                files: [
                  { id: 'file-1', name: 'part1.bin', mimeType: 'application/octet-stream', size: '2000' },
                  { id: 'sub-folder', name: 'nested', mimeType: 'application/vnd.google-apps.folder' }
                ],
                nextPageToken: null
              }
            };
          }
          return {
            data: {
              files: [
                { id: 'file-2', name: 'part2.bin', mimeType: 'application/octet-stream', size: '2000' }
              ],
              nextPageToken: null
            }
          };
        },
        get: async ({ fileId }: { fileId: string }) => {
          if (fileId === 'file-1') {
            return { data: Readable.from([chunkA1, chunkA2]) };
          }
          return { data: Readable.from([chunkB1]) };
        }
      }
    } as unknown as drive_v3.Drive;

    const progressSnapshots: Array<{ transferred: number; total: number | null | undefined; percent: number }> = [];
    const destinationPath = createTempZipPath('incremental');

    const result = await streamFolderArchiveDownload({
      drive: mockDrive,
      folderId: 'root-folder',
      folderName: 'incremental',
      destinationPath,
      onProgress: (transferred, total) => {
        progressSnapshots.push({
          transferred,
          total,
          percent: calculateTransferPercent(transferred, total ?? null)
        });
      }
    });

    expect(result.warnings).toBeUndefined();
    expect(fs.existsSync(destinationPath)).toBe(true);
    expect(fs.statSync(destinationPath).size).toBeGreaterThan(0);

    // Must report total summed size of 4000 bytes
    expect(progressSnapshots.some((s) => s.total === 4000)).toBe(true);
    // Must emit intermediate percentages strictly between 0 and 100 (e.g., 25%, 50%)
    const intermediatePercents = progressSnapshots
      .map((s) => s.percent)
      .filter((p) => p > 0 && p < 100);
    expect(intermediatePercents.length).toBeGreaterThanOrEqual(2);
    expect(intermediatePercents).toContain(25);
    expect(intermediatePercents).toContain(50);
  });

  it('should create a valid empty zip archive when downloading an empty folder (EC-5)', async () => {
    const mockDrive = {
      files: {
        list: async () => ({
          data: { files: [], nextPageToken: null }
        })
      }
    } as unknown as drive_v3.Drive;

    const destinationPath = createTempZipPath('empty');
    const result = await streamFolderArchiveDownload({
      drive: mockDrive,
      folderId: 'empty-folder',
      folderName: 'empty',
      destinationPath
    });

    expect(result.warnings).toBeUndefined();
    expect(fs.existsSync(destinationPath)).toBe(true);
    expect(fs.statSync(destinationPath).size).toBeGreaterThan(0);
  });

  it('should skip restricted files, record warnings, and complete the remaining archive (EC-10)', async () => {
    const mockDrive = {
      files: {
        list: async () => ({
          data: {
            files: [
              { id: 'ok-file', name: 'ok.txt', mimeType: 'text/plain', size: '500' },
              { id: 'denied-file', name: 'secret.txt', mimeType: 'text/plain', size: '500' }
            ],
            nextPageToken: null
          }
        }),
        get: async ({ fileId }: { fileId: string }) => {
          if (fileId === 'denied-file') {
            throw new Error('403 Permission denied');
          }
          return { data: Readable.from([Buffer.alloc(500, 'x')]) };
        }
      }
    } as unknown as drive_v3.Drive;

    const destinationPath = createTempZipPath('partial-warning');
    const result = await streamFolderArchiveDownload({
      drive: mockDrive,
      folderId: 'mixed-folder',
      folderName: 'mixed',
      destinationPath
    });

    expect(result.warnings).toContain('[Skipped] secret.txt');
    expect(result.warnings).toContain('403 Permission denied');
    expect(fs.existsSync(destinationPath)).toBe(true);
    expect(fs.statSync(destinationPath).size).toBeGreaterThan(0);
  });

  it('should emit intermediate progressPercent steps through DownloadQueueManager for a 4-file async folder download', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-qm-test-'));

    async function* asyncChunks(count: number, chunkSize: number): AsyncGenerator<Buffer> {
      for (let i = 0; i < count; i++) {
        await new Promise((r) => setTimeout(r, 5));
        yield Buffer.alloc(chunkSize, i + 1);
      }
    }

    const mockDrive = {
      files: {
        list: async () => ({
          data: {
            files: [
              { id: 'f1', name: 'vol1.cbz', mimeType: 'application/x-cbz', size: '40000' },
              { id: 'f2', name: 'vol2.cbz', mimeType: 'application/x-cbz', size: '40000' },
              { id: 'f3', name: 'vol3.cbz', mimeType: 'application/x-cbz', size: '40000' },
              { id: 'f4', name: 'vol4.cbz', mimeType: 'application/x-cbz', size: '40000' }
            ],
            nextPageToken: null
          }
        }),
        get: async () => ({
          data: Readable.from(asyncChunks(4, 10000))
        })
      }
    } as unknown as drive_v3.Drive;

    const fakeSettings = {
      getSettings: () => ({ defaultDownloadPath: tempDir })
    };
    const fakeTokenStorage = {
      loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
    };
    const fakeGoogleClient = {
      getDriveClient: () => mockDrive
    };

    const manager = new DownloadQueueManager(
      fakeSettings as never,
      fakeTokenStorage as never,
      fakeGoogleClient as never
    );

    const emitted: DownloadTransferItem[] = [];
    const donePromise = new Promise<void>((resolve) => {
      manager.onProgress((item) => {
        emitted.push(item);
        if (item.status === 'completed' || item.status === 'failed') {
          resolve();
        }
      });
    });

    manager.enqueue({
      driveItemId: 'persepolis-id',
      name: 'Persepolis',
      isDirectory: true,
      iconType: 'folder',
      totalBytes: null
    });

    await donePromise;

    const finalItem = emitted[emitted.length - 1];
    tempFiles.push(finalItem.destinationPath);

    expect(finalItem.status).toBe('completed');
    expect(finalItem.progressPercent).toBe(100);
    expect(finalItem.totalBytes).toBe(160000);

    const intermediatePercents = emitted
      .filter((e) => e.status === 'downloading')
      .map((e) => e.progressPercent)
      .filter((p) => p > 0 && p < 100);

    expect(intermediatePercents.length).toBeGreaterThanOrEqual(4);
    expect(intermediatePercents.some((p) => p >= 20 && p <= 35)).toBe(true);
    expect(intermediatePercents.some((p) => p >= 45 && p <= 60)).toBe(true);
    expect(intermediatePercents.some((p) => p >= 70 && p <= 85)).toBe(true);

    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe('Queue Deduplication & Collision-Safe Re-Enqueuing (Spec 012 US-9 / T9 / FR-14, EC-15, EC-16, EC-17)', () => {
    it('should omit duplicate queued requests, allow at most one queued re-download while downloading with non-overwriting filename, and distinguish Workspace export formats', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-dedup-test-'));

      let releaseFirstDownload!: () => void;
      const firstDownloadGate = new Promise<void>((resolve) => {
        releaseFirstDownload = resolve;
      });
      let firstDownloadStarted!: () => void;
      const firstStartedPromise = new Promise<void>((resolve) => {
        firstDownloadStarted = resolve;
      });
      let getCallCount = 0;

      const mockDrive = {
        files: {
          get: async ({ fileId }: { fileId: string }) => {
            getCallCount++;
            if (getCallCount === 1) {
              firstDownloadStarted();
              await firstDownloadGate;
            }
            return {
              data: Readable.from([Buffer.from(`content-${fileId}-${getCallCount}`)])
            };
          },
          export: async ({ fileId, mimeType }: { fileId: string; mimeType: string }) => ({
            data: Readable.from([Buffer.from(`export-${fileId}-${mimeType}`)])
          })
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = {
        getSettings: () => ({ defaultDownloadPath: tempDir })
      };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = {
        getDriveClient: () => mockDrive
      };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      // 1. Start downloading report.pdf (remains actively downloading while gated before disk write)
      const firstActive = manager.enqueue({
        driveItemId: 'file-a',
        name: 'report.pdf',
        isDirectory: false,
        iconType: 'pdf',
        totalBytes: 20
      });
      await firstStartedPromise;

      // 2. Re-enqueue the actively downloading file once -> ALLOWED with collision-safe name 'report (1).pdf' (FR-14.2, FR-14.3, EC-15)
      const reQueuedA1 = manager.enqueue({
        driveItemId: 'file-a',
        name: 'report.pdf',
        isDirectory: false,
        iconType: 'pdf',
        totalBytes: 20
      });
      expect(reQueuedA1.id).not.toBe(firstActive.id);
      expect(reQueuedA1.status).toBe('queued');
      expect(reQueuedA1.name).toBe('report (1).pdf');
      expect(reQueuedA1.destinationPath).not.toBe(firstActive.destinationPath);

      // 3. Click the same file AGAIN while its queued copy already exists -> OMITTED (FR-14.1, FR-14.2)
      const reQueuedA2 = manager.enqueue({
        driveItemId: 'file-a',
        name: 'report.pdf',
        isDirectory: false,
        iconType: 'pdf',
        totalBytes: 20
      });
      expect(reQueuedA2.id).toBe(reQueuedA1.id);

      // 4. Enqueue another file twice while queued -> OMITTED on second click (FR-14.1)
      const queuedB1 = manager.enqueue({
        driveItemId: 'file-b',
        name: 'notes.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 15
      });
      const queuedB2 = manager.enqueue({
        driveItemId: 'file-b',
        name: 'notes.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 15
      });
      expect(queuedB2.id).toBe(queuedB1.id);

      // 5. Enqueue same Google Doc in two distinct export formats -> BOTH allowed; repeating PDF -> OMITTED (EC-16)
      const docPdf1 = manager.enqueue({
        driveItemId: 'doc-1',
        name: 'Proposal',
        isDirectory: false,
        iconType: 'document',
        totalBytes: null,
        exportMimeType: 'application/pdf'
      });
      const docDocx = manager.enqueue({
        driveItemId: 'doc-1',
        name: 'Proposal',
        isDirectory: false,
        iconType: 'document',
        totalBytes: null,
        exportMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      });
      const docPdf2 = manager.enqueue({
        driveItemId: 'doc-1',
        name: 'Proposal',
        isDirectory: false,
        iconType: 'document',
        totalBytes: null,
        exportMimeType: 'application/pdf'
      });
      expect(docDocx.id).not.toBe(docPdf1.id);
      expect(docPdf2.id).toBe(docPdf1.id);

      // Total queue must have exactly 5 entries: active A, queued A(1), queued B, queued Doc PDF, queued Doc DOCX
      expect(manager.getQueue()).toHaveLength(5);

      // Release downloads and verify both report.pdf and report (1).pdf coexist on disk without overwrite
      const allDone = new Promise<void>((resolve) => {
        manager.onProgress(() => {
          const allFinished = manager
            .getQueue()
            .every((item) => item.status === 'completed' || item.status === 'failed');
          if (allFinished) resolve();
        });
      });
      releaseFirstDownload();
      await allDone;

      expect(fs.existsSync(path.join(tempDir, 'report.pdf'))).toBe(true);
      expect(fs.existsSync(path.join(tempDir, 'report (1).pdf'))).toBe(true);
      expect(fs.readFileSync(path.join(tempDir, 'report.pdf'), 'utf-8')).not.toBe(
        fs.readFileSync(path.join(tempDir, 'report (1).pdf'), 'utf-8')
      );

      // 6. Once completed, clicking download again enqueues cleanly as 'report (2).pdf' (EC-17)
      const afterDone = new Promise<void>((resolve) => {
        manager.onProgress((item) => {
          if (item.name === 'report (2).pdf' && item.status === 'completed') {
            resolve();
          }
        });
      });
      const freshAfterComplete = manager.enqueue({
        driveItemId: 'file-a',
        name: 'report.pdf',
        isDirectory: false,
        iconType: 'pdf',
        totalBytes: 20
      });
      expect(freshAfterComplete.name).toBe('report (2).pdf');
      await afterDone;

      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    });
  });

  describe('Cancel Active & Queued Downloads on Disconnect (Spec 012 US-10 / T10 / FR-15, EC-18, EC-19, EC-20)', () => {
    it('should abort active stream, delete partial file, cancel queued items, and empty queue on cancelAllAndClear (FR-15, EC-18, EC-19)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-disconnect-test-'));
      const fetchedIds: string[] = [];

      let chunkWrittenResolve!: () => void;
      const chunkWrittenPromise = new Promise<void>((resolve) => {
        chunkWrittenResolve = resolve;
      });
      let streamClosed = false;
      const openStreams: PassThrough[] = [];

      const mockDrive = {
        files: {
          get: async ({ fileId }: { fileId: string }) => {
            fetchedIds.push(fileId);
            const slowStream = new PassThrough();
            slowStream.on('close', () => {
              streamClosed = true;
            });
            openStreams.push(slowStream);
            slowStream.write(Buffer.from('partial-bytes-written-to-disk'));
            setTimeout(() => chunkWrittenResolve(), 30);
            return { data: slowStream };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = {
        getSettings: () => ({ defaultDownloadPath: tempDir })
      };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = {
        getDriveClient: () => mockDrive
      };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      try {
        const activeItem = manager.enqueue({
          driveItemId: 'file-a',
          name: 'movie.bin',
          isDirectory: false,
          iconType: 'video',
          totalBytes: 10000
        });
        manager.enqueue({
          driveItemId: 'file-b',
          name: 'queued-1.pdf',
          isDirectory: false,
          iconType: 'pdf',
          totalBytes: 500
        });
        manager.enqueue({
          driveItemId: 'file-c',
          name: 'queued-2.pdf',
          isDirectory: false,
          iconType: 'pdf',
          totalBytes: 500
        });

        // Wait until active download has actually written partial bytes to disk
        await chunkWrittenPromise;
        expect(fs.existsSync(activeItem.destinationPath)).toBe(true);
        expect(manager.getQueue()).toHaveLength(3);

        // Simulate disconnect: abort active stream, cancel queued items, and clear queue
        manager.cancelAllAndClear();

        expect(manager.getQueue()).toEqual([]);

        // Allow aborted stream teardown & cleanup to settle
        await new Promise((r) => setTimeout(r, 80));

        expect(streamClosed).toBe(true);
        expect(fs.existsSync(activeItem.destinationPath)).toBe(false);
        // Queued items must never have been requested from Google Drive
        expect(fetchedIds).toEqual(['file-a']);

        // Calling cancelAllAndClear again on an idle/empty queue must be a safe no-op (EC-20)
        expect(() => manager.cancelAllAndClear()).not.toThrow();
        expect(manager.getQueue()).toEqual([]);
      } finally {
        openStreams.forEach((s) => s.destroy());
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });
  });

  describe('Remote Deletion Monitoring & Auto-Refresh (Spec 012 US-11 / T11 / FR-16, EC-21..EC-25)', () => {
    it('should start 5-second monitoring timer on enqueue and stop when idle or cleared (FR-16.1, EC-21)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-timer-test-'));
      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = {
        getDriveClient: () =>
          ({
            files: {
              get: async () => {
                const stream = new PassThrough();
                stream.end();
                return { data: stream };
              }
            }
          }) as unknown as drive_v3.Drive
      };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      // Initially idle: timer must be null
      expect((manager as unknown as { isMonitoring: boolean }).isMonitoring).toBe(false);

      const item = manager.enqueue({
        driveItemId: 'item-timer',
        name: 'timer-file.bin',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 100
      });

      // Active item enqueued: timer must be started
      expect((manager as unknown as { isMonitoring: boolean }).isMonitoring).toBe(true);

      // Cancelling/clearing: timer must stop immediately
      manager.cancelAllAndClear();
      expect((manager as unknown as { isMonitoring: boolean }).isMonitoring).toBe(false);

      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    });

    it('should abort active stream, delete partial file, remove from queue, and emit remote-deleted event when remote file is trashed (FR-16.2, EC-22)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-trash-test-'));
      let chunkWrittenResolve!: () => void;
      const chunkWrittenPromise = new Promise<void>((resolve) => {
        chunkWrittenResolve = resolve;
      });

      const openStreams: PassThrough[] = [];
      let isFileTrashed = false;

      const mockDrive = {
        files: {
          get: async ({ fileId, alt, fields }: { fileId: string; alt?: string; fields?: string }) => {
            if (fields?.includes('trashed')) {
              return { data: { id: fileId, trashed: isFileTrashed } };
            }
            const slowStream = new PassThrough();
            openStreams.push(slowStream);
            slowStream.write(Buffer.from('some-data-stream-bytes'));
            setTimeout(() => chunkWrittenResolve(), 30);
            return { data: slowStream };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      const removedEvents: Array<Array<{ id: string; name: string; driveItemId: string }>> = [];
      manager.onRemoteDeleted((items) => {
        removedEvents.push(items);
      });

      try {
        const item = manager.enqueue({
          driveItemId: 'file-to-trash',
          name: 'trashed-doc.pdf',
          isDirectory: false,
          iconType: 'pdf',
          totalBytes: 50000
        });

        await chunkWrittenPromise;
        expect(fs.existsSync(item.destinationPath)).toBe(true);
        expect(manager.getQueue()).toHaveLength(1);

        // Remote deletion happens on Drive
        isFileTrashed = true;

        // Run verification tick
        await manager.verifyInFlightTransfers();

        // Must emit remote deleted notice
        expect(removedEvents).toHaveLength(1);
        expect(removedEvents[0]).toEqual([
          { id: item.id, name: item.name, driveItemId: 'file-to-trash' }
        ]);

        // Item must be removed from queue
        expect(manager.getQueue()).toEqual([]);

        // Allow writeStream close & disk unlink to settle
        await new Promise((r) => setTimeout(r, 60));

        // Partial file on disk must be cleanly deleted
        expect(fs.existsSync(item.destinationPath)).toBe(false);
      } finally {
        openStreams.forEach((s) => s.destroy());
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });

    it('should abort active stream, remove from queue, and emit event when remote file returns 404 Not Found (FR-16.2, EC-22)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-404-test-'));
      let chunkWrittenResolve!: () => void;
      const chunkWrittenPromise = new Promise<void>((resolve) => {
        chunkWrittenResolve = resolve;
      });

      const openStreams: PassThrough[] = [];
      let return404 = false;

      const mockDrive = {
        files: {
          get: async ({ fileId, fields }: { fileId: string; fields?: string }) => {
            if (fields?.includes('trashed')) {
              if (return404) {
                const err = new Error('File not found') as Error & { status?: number };
                err.status = 404;
                throw err;
              }
              return { data: { id: fileId, trashed: false } };
            }
            const slowStream = new PassThrough();
            openStreams.push(slowStream);
            slowStream.write(Buffer.from('stream-data-bytes'));
            setTimeout(() => chunkWrittenResolve(), 30);
            return { data: slowStream };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      const removedEvents: Array<Array<{ id: string; name: string; driveItemId: string }>> = [];
      manager.onRemoteDeleted((items) => {
        removedEvents.push(items);
      });

      try {
        const item = manager.enqueue({
          driveItemId: 'file-deleted-permanently',
          name: 'deleted.zip',
          isDirectory: false,
          iconType: 'archive',
          totalBytes: 20000
        });

        await chunkWrittenPromise;
        expect(fs.existsSync(item.destinationPath)).toBe(true);

        return404 = true;
        await manager.verifyInFlightTransfers();

        expect(removedEvents).toHaveLength(1);
        expect(removedEvents[0][0].driveItemId).toBe('file-deleted-permanently');
        expect(manager.getQueue()).toEqual([]);

        await new Promise((r) => setTimeout(r, 60));
        expect(fs.existsSync(item.destinationPath)).toBe(false);
      } finally {
        openStreams.forEach((s) => s.destroy());
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });

    it('should ignore transient errors (HTTP 500, 503, timeout) during verification and keep download active (EC-23)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-transient-test-'));
      let chunkWrittenResolve!: () => void;
      const chunkWrittenPromise = new Promise<void>((resolve) => {
        chunkWrittenResolve = resolve;
      });

      const openStreams: PassThrough[] = [];

      const mockDrive = {
        files: {
          get: async ({ fileId, fields }: { fileId: string; fields?: string }) => {
            if (fields?.includes('trashed')) {
              const err = new Error('Backend error: 503 Service Unavailable') as Error & { status?: number };
              err.status = 503;
              throw err;
            }
            const slowStream = new PassThrough();
            openStreams.push(slowStream);
            slowStream.write(Buffer.from('slow-stream-bytes'));
            setTimeout(() => chunkWrittenResolve(), 30);
            return { data: slowStream };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      const removedEvents: unknown[] = [];
      manager.onRemoteDeleted((items) => removedEvents.push(items));

      try {
        const item = manager.enqueue({
          driveItemId: 'file-resilient',
          name: 'resilient.bin',
          isDirectory: false,
          iconType: 'file',
          totalBytes: 10000
        });

        await chunkWrittenPromise;
        expect(manager.getQueue()).toHaveLength(1);

        // Verification fails with 503
        await manager.verifyInFlightTransfers();

        // Download must NOT be aborted, no removed events, transfer remains downloading
        expect(removedEvents).toHaveLength(0);
        expect(manager.getQueue()).toHaveLength(1);
        expect(manager.getQueue()[0].status).toBe('downloading');
      } finally {
        openStreams.forEach((s) => s.destroy());
        manager.cancelAllAndClear();
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });

    it('should guard against overlapping concurrent verifyInFlightTransfers runs (EC-25)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-overlap-test-'));
      let verifyCalls = 0;

      const mockDrive = {
        files: {
          get: async ({ fields }: { fields?: string }) => {
            if (fields?.includes('trashed')) {
              verifyCalls++;
              await new Promise((r) => setTimeout(r, 60));
              return { data: { trashed: false } };
            }
            const slowStream = new PassThrough();
            return { data: slowStream };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      try {
        manager.enqueue({
          driveItemId: 'item-concurrency',
          name: 'file.bin',
          isDirectory: false,
          iconType: 'file',
          totalBytes: 100
        });

        // Trigger two verify passes simultaneously
        const p1 = manager.verifyInFlightTransfers();
        const p2 = manager.verifyInFlightTransfers();
        await Promise.all([p1, p2]);

        // Second call should return immediately without issuing extra drive calls
        expect(verifyCalls).toBe(1);
      } finally {
        manager.cancelAllAndClear();
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });
    it('should never re-emit progress snapshots for a transfer removed by remote deletion (FR-16.2)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-ghost-test-'));
      let chunkWrittenResolve!: () => void;
      const chunkWrittenPromise = new Promise<void>((resolve) => {
        chunkWrittenResolve = resolve;
      });

      const openStreams: PassThrough[] = [];
      let isFileTrashed = false;

      const mockDrive = {
        files: {
          get: async ({ fileId, fields }: { fileId: string; fields?: string }) => {
            if (fields?.includes('trashed')) {
              return { data: { id: fileId, trashed: isFileTrashed } };
            }
            const stream = new PassThrough();
            openStreams.push(stream);
            stream.write(Buffer.from('late-progress-payload'));
            setTimeout(() => chunkWrittenResolve(), 20);
            return { data: stream };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never
      );

      const progressIds: string[] = [];
      manager.onProgress((item) => progressIds.push(item.id));
      const removedEvents: unknown[] = [];
      manager.onRemoteDeleted((items) => removedEvents.push(items));

      try {
        const item = manager.enqueue({
          driveItemId: 'file-vanishing',
          name: 'vanishing.bin',
          isDirectory: false,
          iconType: 'file',
          totalBytes: 40000
        });

        await chunkWrittenPromise;
        isFileTrashed = true;
        await manager.verifyInFlightTransfers();
        expect(removedEvents).toHaveLength(1);

        const emittedBeforeRemoval = progressIds.filter((id) => id === item.id).length;

        // Simulate a late snapshot produced while the aborted stream was closing.
        // It must be swallowed so the Renderer never resurrects the removed row.
        (
          manager as unknown as { emitProgress: (transfer: DownloadTransferItem) => void }
        ).emitProgress({ ...item, status: 'completed', progressPercent: 100 });

        await new Promise((r) => setTimeout(r, 30));

        expect(progressIds.filter((id) => id === item.id).length).toBe(emittedBeforeRemoval);
      } finally {
        openStreams.forEach((s) => s.destroy());
        manager.cancelAllAndClear();
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    });
  });
});

describe('Queued Transfer Retargeting on Folder Change (Spec 012 US-13 / T13 / FR-18, EC-30..EC-36)', () => {
  interface RetargetHarness {
    manager: DownloadQueueManager;
    releaseActive: () => void;
    activeStarted: Promise<void>;
    activeItem: DownloadTransferItem;
    getCallCount: () => number;
  }

  async function createHarness(
    activeDirectory: string,
    activeName: string
  ): Promise<RetargetHarness> {
    let releaseActive!: () => void;
    const activeGate = new Promise<void>((resolve) => {
      releaseActive = resolve;
    });
    let markStarted!: () => void;
    const activeStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    let calls = 0;

    const mockDrive = {
      files: {
        get: async ({ fileId }: { fileId: string }) => {
          calls++;
          if (calls === 1) {
            markStarted();
            await activeGate;
          }
          return {
            data: Readable.from([Buffer.from(`content-${fileId}-${calls}`)])
          };
        }
      }
    } as unknown as drive_v3.Drive;

    const fakeSettings = {
      getSettings: () => ({ defaultDownloadPath: activeDirectory })
    };
    const fakeTokenStorage = {
      loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
    };
    const fakeGoogleClient = {
      getDriveClient: () => mockDrive
    };

    const manager = new DownloadQueueManager(
      fakeSettings as never,
      fakeTokenStorage as never,
      fakeGoogleClient as never
    );

    const activeItem = manager.enqueue({
      driveItemId: 'active-file',
      name: activeName,
      isDirectory: false,
      iconType: 'file',
      totalBytes: 20
    });
    await activeStarted;

    return {
      manager,
      releaseActive,
      activeStarted,
      activeItem,
      getCallCount: () => calls
    };
  }

  async function waitForAllFinished(manager: DownloadQueueManager): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Downloads did not finish')), 5000);
      const unsubscribe = manager.onProgress(() => {
        const queue = manager.getQueue();
        if (
          queue.length > 0 &&
          queue.every((item) => item.status === 'completed' || item.status === 'failed')
        ) {
          clearTimeout(timeout);
          unsubscribe();
          resolve();
        }
      });
    });
  }

  it('should move only queued transfers, keep the active stream in place, follow repeated changes, and make zero Drive calls (FR-18.1, FR-18.2, FR-18.5, FR-18.6, EC-30, EC-33, EC-34)', async () => {
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-a-'));
    const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-b-'));
    const dirC = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-c-'));

    const harness = await createHarness(dirA, 'active.bin');
    const { manager } = harness;

    try {
      const notes = manager.enqueue({
        driveItemId: 'file-notes',
        name: 'notes.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 10
      });
      const photo = manager.enqueue({
        driveItemId: 'file-photo',
        name: 'photo.jpg',
        isDirectory: false,
        iconType: 'image',
        totalBytes: 10
      });
      expect(notes.status).toBe('queued');
      expect(photo.status).toBe('queued');

      const emitted: DownloadTransferItem[] = [];
      manager.onProgress((item) => emitted.push(item));

      const callsBefore = harness.getCallCount();
      const firstRetarget = manager.retargetQueuedTransfers(dirB);

      expect(firstRetarget.success).toBe(true);
      expect(firstRetarget.data).toHaveLength(2);
      expect(harness.getCallCount()).toBe(callsBefore);

      const activeAfter = manager.getQueue().find((item) => item.id === harness.activeItem.id)!;
      expect(activeAfter.status).toBe('downloading');
      expect(path.resolve(path.dirname(activeAfter.destinationPath))).toBe(path.resolve(dirA));

      const notesAfter = manager.getQueue().find((item) => item.id === notes.id)!;
      expect(notesAfter.status).toBe('queued');
      expect(path.resolve(path.dirname(notesAfter.destinationPath))).toBe(path.resolve(dirB));
      expect(emitted.some((item) => item.id === notes.id && item.destinationPath === notesAfter.destinationPath)).toBe(true);

      const secondRetarget = manager.retargetQueuedTransfers(dirC);
      expect(secondRetarget.success).toBe(true);
      expect(
        path.resolve(path.dirname(manager.getQueue().find((item) => item.id === notes.id)!.destinationPath))
      ).toBe(path.resolve(dirC));
      expect(
        path.resolve(path.dirname(manager.getQueue().find((item) => item.id === photo.id)!.destinationPath))
      ).toBe(path.resolve(dirC));
      expect(manager.getQueue().find((item) => item.id === harness.activeItem.id)!.destinationPath).toBe(
        activeAfter.destinationPath
      );

      harness.releaseActive();
      await waitForAllFinished(manager);

      expect(fs.existsSync(path.join(dirA, 'active.bin'))).toBe(true);
      expect(fs.existsSync(path.join(dirC, 'notes.txt'))).toBe(true);
      expect(fs.existsSync(path.join(dirC, 'photo.jpg'))).toBe(true);

      // Finished transfers are never moved by a later folder change (FR-18.2, EC-36).
      const finishedPaths = manager.getQueue().map((item) => item.destinationPath);
      const finishedRetarget = manager.retargetQueuedTransfers(dirB);
      expect(finishedRetarget.success).toBe(true);
      expect(finishedRetarget.data).toHaveLength(0);
      expect(manager.getQueue().map((item) => item.destinationPath)).toEqual(finishedPaths);
    } finally {
      harness.releaseActive();
      manager.cancelAllAndClear();
      for (const dir of [dirA, dirB, dirC]) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  });

  it('should resolve collision-safe filenames against existing files and other retargeted transfers (FR-18.3, EC-31, EC-32)', async () => {
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-coll-a-'));
    const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-coll-b-'));
    fs.writeFileSync(path.join(dirB, 'report.pdf'), 'existing');
    fs.writeFileSync(path.join(dirB, 'notes.txt'), 'existing');

    const harness = await createHarness(dirA, 'active.bin');
    const { manager } = harness;

    try {
      const report = manager.enqueue({
        driveItemId: 'file-report',
        name: 'report.pdf',
        isDirectory: false,
        iconType: 'pdf',
        totalBytes: 10
      });
      const notesFirst = manager.enqueue({
        driveItemId: 'file-notes-1',
        name: 'notes.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 10
      });
      const notesSecond = manager.enqueue({
        driveItemId: 'file-notes-2',
        name: 'notes.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 10
      });

      const result = manager.retargetQueuedTransfers(dirB);
      expect(result.success).toBe(true);

      const queue = manager.getQueue();
      expect(queue.find((item) => item.id === report.id)!.name).toBe('report (1).pdf');
      expect(queue.find((item) => item.id === notesFirst.id)!.name).toBe('notes (1).txt');
      expect(queue.find((item) => item.id === notesSecond.id)!.name).toBe('notes (2).txt');

      // FIFO order and identity are preserved.
      const queuedIds = queue.filter((item) => item.status === 'queued').map((item) => item.id);
      expect(queuedIds).toEqual([report.id, notesFirst.id, notesSecond.id]);
    } finally {
      harness.releaseActive();
      manager.cancelAllAndClear();
      for (const dir of [dirA, dirB]) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  });

  it('should reject an unavailable destination without mutating the queue (FR-18.4, EC-35)', async () => {
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-fail-a-'));
    const blockerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-blocker-'));
    const blockerFile = path.join(blockerDir, 'not-a-directory');
    fs.writeFileSync(blockerFile, 'x');

    const harness = await createHarness(dirA, 'active.bin');
    const { manager } = harness;

    try {
      const queued = manager.enqueue({
        driveItemId: 'file-queued',
        name: 'queued.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 10
      });
      const originalPath = queued.destinationPath;

      const result = manager.retargetQueuedTransfers(path.join(blockerFile, 'nested'));

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('DESTINATION_UNAVAILABLE');
      expect(manager.getQueue().find((item) => item.id === queued.id)!.destinationPath).toBe(
        originalPath
      );
    } finally {
      harness.releaseActive();
      manager.cancelAllAndClear();
      try {
        fs.rmSync(dirA, { recursive: true, force: true });
        fs.rmSync(blockerDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  it('should treat the current directory as a no-op and emit no retarget snapshots (FR-18.7, EC-36)', async () => {
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-retarget-noop-'));

    const harness = await createHarness(dirA, 'active.bin');
    const { manager } = harness;

    try {
      const queued = manager.enqueue({
        driveItemId: 'file-queued',
        name: 'queued.txt',
        isDirectory: false,
        iconType: 'file',
        totalBytes: 10
      });
      const originalPath = queued.destinationPath;
      const emitted: DownloadTransferItem[] = [];
      manager.onProgress((item) => emitted.push(item));

      const result = manager.retargetQueuedTransfers(dirA);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
      expect(emitted).toHaveLength(0);
      expect(manager.getQueue().find((item) => item.id === queued.id)!.destinationPath).toBe(
        originalPath
      );
    } finally {
      harness.releaseActive();
      manager.cancelAllAndClear();
      try {
        fs.rmSync(dirA, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  describe('Terminal Timestamps, Ordering Metadata & Retry Admission (Spec 014 US-1 / T1 / FR-8, FR-10, FR-11, FR-12)', () => {
    interface ClockHarnessOptions {
      failing?: string[];
      gateDriveItemId?: string;
      gateRef?: { current: boolean };
      initialClock?: number;
    }

    interface ClockHarness {
      manager: DownloadQueueManager;
      advance: (value: number) => void;
      releaseActive: () => void;
      activeStarted: Promise<void>;
    }

    function createClockHarness(
      directory: string,
      options: ClockHarnessOptions = {}
    ): ClockHarness {
      let clock = options.initialClock ?? 1000;
      const failingIds = new Set(options.failing ?? []);
      const gatedId = options.gateDriveItemId;
      let handledGate = false;

      let releaseActive = (): void => {};
      let activeGate = Promise.resolve();
      if (gatedId) {
        activeGate = new Promise<void>((resolve) => {
          releaseActive = resolve;
        });
      }
      let markActiveStarted = (): void => {};
      const activeStarted = new Promise<void>((resolve) => {
        markActiveStarted = resolve;
      });

      const mockDrive = {
        files: {
          get: async ({ fileId }: { fileId: string }) => {
            const shouldGate =
              gatedId !== undefined &&
              fileId === gatedId &&
              !handledGate &&
              (!options.gateRef || options.gateRef.current);
            if (shouldGate) {
              handledGate = true;
              markActiveStarted();
              await activeGate;
            }
            if (failingIds.has(fileId)) {
              throw new Error(`Simulated failure for ${fileId}`);
            }
            return { data: Readable.from([Buffer.from(`data-${fileId}`)]) };
          }
        }
      } as unknown as drive_v3.Drive;

      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: directory }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never,
        () => clock
      );

      return {
        manager,
        advance: (value: number) => {
          clock = value;
        },
        releaseActive,
        activeStarted
      };
    }

    function waitForNextStatus(
      manager: DownloadQueueManager,
      status: DownloadTransferItem['status']
    ): Promise<DownloadTransferItem> {
      return new Promise((resolve) => {
        const unsubscribe = manager.onProgress((item) => {
          if (item.status === status) {
            unsubscribe();
            resolve(item);
          }
        });
      });
    }

    function enqueueFile(
      manager: DownloadQueueManager,
      driveItemId: string,
      name = `${driveItemId}.bin`
    ): DownloadTransferItem {
      return manager.enqueue({
        driveItemId,
        name,
        isDirectory: false,
        iconType: 'file',
        totalBytes: 20
      });
    }

    it('stamps createdAt on enqueue and keeps it stable across progress emissions (FR-8)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-created-'));
      const harness = createClockHarness(tempDir);
      try {
        const completed = waitForNextStatus(harness.manager, 'completed');
        const item = enqueueFile(harness.manager, 'created-file');

        expect(item.createdAt).toBe(1000);

        harness.advance(2000);
        const snapshot = await completed;

        expect(snapshot.createdAt).toBe(1000);
        expect(item.createdAt).toBe(1000);
      } finally {
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('stamps terminalAt when a transfer completes (FR-8)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-completed-'));
      const harness = createClockHarness(tempDir);
      try {
        const completed = waitForNextStatus(harness.manager, 'completed');
        enqueueFile(harness.manager, 'completed-file');
        harness.advance(2000);

        const snapshot = await completed;
        expect(snapshot.terminalAt).toBe(2000);
      } finally {
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('stamps terminalAt when a transfer fails (FR-8)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-failed-'));
      const harness = createClockHarness(tempDir, { failing: ['failing-file'] });
      try {
        const failed = waitForNextStatus(harness.manager, 'failed');
        enqueueFile(harness.manager, 'failing-file');
        harness.advance(2500);

        const snapshot = await failed;
        expect(snapshot.terminalAt).toBe(2500);
      } finally {
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('stamps terminalAt when a queued transfer and an active transfer are cancelled (FR-8)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-cancelled-'));
      const harness = createClockHarness(tempDir, { gateDriveItemId: 'active-file' });
      try {
        const active = enqueueFile(harness.manager, 'active-file');
        await harness.activeStarted;
        const queued = enqueueFile(harness.manager, 'queued-file');

        harness.advance(3000);
        harness.manager.cancel(queued.id);
        expect(queued.status).toBe('cancelled');
        expect(queued.terminalAt).toBe(3000);

        harness.manager.cancel(active.id);
        expect(active.status).toBe('cancelled');
        expect(active.terminalAt).toBe(3000);
      } finally {
        harness.releaseActive();
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('does not stamp a terminal timestamp on transfers removed for remote deletion (FR-25, EC-23)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-remote-'));
      let isTrashed = false;
      const openStream = new PassThrough();
      openStream.write(Buffer.from('partial-bytes'));

      const mockDrive = {
        files: {
          get: async ({ fileId, fields }: { fileId: string; fields?: string }) => {
            if (fields?.includes('trashed')) {
              return { data: { id: fileId, trashed: isTrashed } };
            }
            return { data: openStream };
          }
        }
      } as unknown as drive_v3.Drive;
      const fakeSettings = { getSettings: () => ({ defaultDownloadPath: tempDir }) };
      const fakeTokenStorage = {
        loadSession: async () => ({ refreshToken: 'mock-rt', email: 'a@b.com', savedAt: Date.now() })
      };
      const fakeGoogleClient = { getDriveClient: () => mockDrive };

      const manager = new DownloadQueueManager(
        fakeSettings as never,
        fakeTokenStorage as never,
        fakeGoogleClient as never,
        () => 1000
      );

      try {
        const item = enqueueFile(manager, 'remote-deleted-file');
        await new Promise((r) => setTimeout(r, 20));

        isTrashed = true;
        await manager.verifyInFlightTransfers();

        expect(manager.getQueue()).toEqual([]);
        await new Promise((r) => setTimeout(r, 30));
        expect(item.terminalAt).toBeUndefined();
      } finally {
        openStream.destroy();
        manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('clears terminalAt on retry while preserving id and createdAt (FR-10, EC-2)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-retry-'));
      const harness = createClockHarness(tempDir, { failing: ['retry-file'] });
      try {
        const firstFailure = waitForNextStatus(harness.manager, 'failed');
        const item = enqueueFile(harness.manager, 'retry-file');
        harness.advance(2000);
        await firstFailure;
        expect(item.terminalAt).toBe(2000);

        const originalId = item.id;
        harness.advance(3000);
        const secondFailure = waitForNextStatus(harness.manager, 'failed');

        harness.manager.retry(item.id);

        expect(item.id).toBe(originalId);
        expect(item.createdAt).toBe(1000);
        expect(item.terminalAt).toBeUndefined();

        const secondSnapshot = await secondFailure;
        expect(secondSnapshot.id).toBe(originalId);
        expect(secondSnapshot.createdAt).toBe(1000);
        expect(secondSnapshot.terminalAt).toBe(3000);
      } finally {
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('rejects a retry when another entry for the same Drive item is queued or downloading (FR-11, EC-14)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-blocked-'));
      const gateRef = { current: false };
      const harness = createClockHarness(tempDir, {
        failing: ['shared-item'],
        gateDriveItemId: 'shared-item',
        gateRef
      });
      try {
        const firstFailure = waitForNextStatus(harness.manager, 'failed');
        const failedItem = enqueueFile(harness.manager, 'shared-item', 'shared (1).bin');
        harness.advance(2000);
        await firstFailure;
        expect(failedItem.terminalAt).toBe(2000);

        // A fresh attempt for the same Drive item is now active and must block the retry.
        gateRef.current = true;
        enqueueFile(harness.manager, 'shared-item', 'shared (2).bin');
        await harness.activeStarted;

        harness.manager.retry(failedItem.id);

        expect(failedItem.status).toBe('failed');
        expect(failedItem.terminalAt).toBe(2000);
        expect(harness.manager.getQueue()).toHaveLength(2);
      } finally {
        harness.releaseActive();
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('places a retried entry after every entry that was already queued (FR-10, EC-24, CR-1)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-retry-order-'));
      const gateRef = { current: false };
      const harness = createClockHarness(tempDir, {
        failing: ['a-file'],
        gateDriveItemId: 'b-file',
        gateRef
      });
      try {
        // A fails while it still sits at the head of the internal list.
        const firstFailure = waitForNextStatus(harness.manager, 'failed');
        const a = enqueueFile(harness.manager, 'a-file');
        harness.advance(2000);
        await firstFailure;
        expect(a.status).toBe('failed');

        // B starts downloading and C queues behind it.
        gateRef.current = true;
        const b = enqueueFile(harness.manager, 'b-file');
        await harness.activeStarted;
        const c = enqueueFile(harness.manager, 'c-file');

        expect(harness.manager.getQueue().map((item) => item.id)).toEqual([a.id, b.id, c.id]);

        harness.advance(3000);
        const secondFailure = waitForNextStatus(harness.manager, 'failed');
        harness.manager.retry(a.id);

        // The retried attempt rejoins after every entry that was already queued.
        expect(harness.manager.getQueue().map((item) => item.id)).toEqual([b.id, c.id, a.id]);
        expect(a.status).toBe('queued');
        expect(a.createdAt).toBe(1000);
        expect(a.terminalAt).toBeUndefined();

        // Execution order and the modal's Active Group agree on the placement.
        const activeGroup = partitionTransfersByStatus(harness.manager.getQueue()).inFlight;
        expect(activeGroup.map((item) => item.id)).toEqual([b.id, c.id, a.id]);

        // The moved entry keeps its identity and is re-stamped when it fails again.
        harness.releaseActive();
        const secondSnapshot = await secondFailure;
        expect(secondSnapshot.id).toBe(a.id);
        expect(secondSnapshot.createdAt).toBe(1000);
        expect(secondSnapshot.terminalAt).toBe(3000);
      } finally {
        harness.releaseActive();
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('leaves queue order untouched when a retry is rejected or does not apply (FR-10, FR-11)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-retry-noop-'));
      const gateRef = { current: false };
      const harness = createClockHarness(tempDir, {
        failing: ['dup-file'],
        gateDriveItemId: 'dup-file',
        gateRef
      });
      try {
        const firstFailure = waitForNextStatus(harness.manager, 'failed');
        const failedItem = enqueueFile(harness.manager, 'dup-file', 'dup (1).bin');
        harness.advance(2000);
        await firstFailure;

        // A fresh attempt for the same Drive item is active and must block the retry.
        gateRef.current = true;
        const activeItem = enqueueFile(harness.manager, 'dup-file', 'dup (2).bin');
        await harness.activeStarted;

        const before = harness.manager.getQueue().map((item) => item.id);

        harness.manager.retry(failedItem.id); // rejected by the duplicate guard
        harness.manager.retry('missing-transfer-id'); // unknown entry
        harness.manager.retry(activeItem.id); // still downloading

        expect(harness.manager.getQueue().map((item) => item.id)).toEqual(before);
        expect(failedItem.status).toBe('failed');
        expect(failedItem.terminalAt).toBe(2000);
        expect(activeItem.status).toBe('downloading');
      } finally {
        harness.releaseActive();
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('keeps hundreds of queued transfers without truncation (FR-23, EC-25)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prydrive-clock-bulk-'));
      const harness = createClockHarness(tempDir, { gateDriveItemId: 'bulk-0' });
      try {
        const active = enqueueFile(harness.manager, 'bulk-0');
        await harness.activeStarted;

        const queued: DownloadTransferItem[] = [];
        for (let index = 1; index <= 120; index += 1) {
          queued.push(enqueueFile(harness.manager, `bulk-${index}`));
        }

        const snapshot = harness.manager.getQueue();
        expect(snapshot).toHaveLength(121);
        expect(snapshot.map((item) => item.id)).toEqual([
          active.id,
          ...queued.map((item) => item.id)
        ]);
        expect(snapshot.filter((item) => item.status === 'queued')).toHaveLength(120);
      } finally {
        harness.releaseActive();
        harness.manager.cancelAllAndClear();
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });
});
