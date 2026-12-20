import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  selectClearableTransferIds,
  removeTransfersByIds
} from '../../src/shared/download-helpers';
import type { UploadTransferItem, TransferStatus } from '../../src/shared/types';

/**
 * Spec 016 T4 / US-4 / FR-20..FR-25, NFR-7:
 * Renderer lifecycle wiring for upload cancel, retry, and clear-finished.
 * Kept as a plain source-contract test: no DOM emulation and no new dependency.
 */

const repoRoot = resolve(__dirname, '../..');

const makeUpload = (id: string, status: TransferStatus): UploadTransferItem => ({
  id,
  direction: 'upload',
  sourcePath: `/tmp/${id}.txt`,
  name: `${id}.txt`,
  resolvedName: `${id}.txt`,
  originalName: `${id}.txt`,
  nameReservationId: id,
  size: 10,
  transferredBytes: status === 'completed' ? 10 : 0,
  totalBytes: 10,
  progressPercent: status === 'completed' ? 100 : 0,
  status,
  destinationFolderId: 'folder-a',
  destinationFolderName: 'Folder A',
  createdAt: 1_000
});

describe('Upload clear-finished helpers (Spec 016 T4 / FR-24, EC-18)', () => {
  it('selects only terminal upload entries and leaves active and queued entries untouched', () => {
    const uploads = [
      makeUpload('active', 'downloading'),
      makeUpload('queued', 'queued'),
      makeUpload('done', 'completed'),
      makeUpload('failed', 'failed'),
      makeUpload('cancelled', 'cancelled')
    ];

    const clearable = selectClearableTransferIds(uploads);
    expect(clearable.sort()).toEqual(['cancelled', 'done', 'failed']);

    const remaining = removeTransfersByIds(uploads, clearable);
    expect(remaining.map((item) => item.id).sort()).toEqual(['active', 'queued']);
  });
});

describe('Renderer upload lifecycle wiring (Spec 016 T4 / US-4 / FR-20..FR-25)', () => {
  const contextSource = readFileSync(
    resolve(repoRoot, 'src/renderer/src/context/DownloadContext.tsx'),
    'utf8'
  );

  it('exposes cancelUpload, retryUpload, and clearFinishedUploads in the context contract and default value', () => {
    expect(contextSource).toMatch(/cancelUpload:\s*\(transferId: string\) => Promise<void>/);
    expect(contextSource).toMatch(/retryUpload:\s*\(transferId: string\) => Promise<void>/);
    expect(contextSource).toMatch(/clearFinishedUploads:\s*\(\) => Promise<void>/);
    expect(contextSource).toContain('cancelUpload: async () => {}');
    expect(contextSource).toContain('retryUpload: async () => {}');
    expect(contextSource).toContain('clearFinishedUploads: async () => {}');
    expect(contextSource).toContain('cancelUpload,');
    expect(contextSource).toContain('retryUpload,');
    expect(contextSource).toContain('clearFinishedUploads');
  });

  it('routes cancel and retry through the typed preload upload bridge', () => {
    expect(contextSource).toContain('window.api.upload.cancelUpload(transferId)');
    expect(contextSource).toContain('window.api.upload.retryUpload(transferId)');
  });

  it('clears only terminal upload entries from renderer state after the Main queue clears them', () => {
    expect(contextSource).toContain('window.api.upload.clearFinishedUploads()');
    expect(contextSource).toContain('selectClearableTransferIds(uploadTransfers)');
    expect(contextSource).toContain('removeTransfersByIds(prev, removalIds)');
  });
});
