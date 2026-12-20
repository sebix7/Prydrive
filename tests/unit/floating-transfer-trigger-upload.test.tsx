import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FloatingTransferTrigger } from '../../src/renderer/src/components/transfer/FloatingTransferTrigger';
import { getTranslation } from '../../src/shared/i18n/translations';
import {
  buildSharedInFlightSequence,
  isUploadCompletionForFolder
} from '../../src/shared/transfer-types';
import type {
  DownloadTransferItem,
  LanguageCode,
  UploadTransferItem
} from '../../src/shared/types';

/**
 * Rendered verification of the Floating Transfer Trigger extended for uploads
 * (Spec 016 T3 / US-2 / FR-14, FR-15, FR-53, FR-54, NFR-2).
 */

const downloadItem = (
  id: string,
  status: DownloadTransferItem['status'],
  extra: Partial<DownloadTransferItem> = {}
): DownloadTransferItem => ({
  id,
  driveItemId: `drive-${id}`,
  name: `download-${id}.pdf`,
  isDirectory: false,
  iconType: 'pdf',
  status,
  transferredBytes: 100,
  totalBytes: 1000,
  progressPercent: 10,
  destinationPath: `/downloads/download-${id}.pdf`,
  createdAt: 1_000,
  ...extra
});

const uploadItem = (
  id: string,
  status: UploadTransferItem['status'],
  extra: Partial<UploadTransferItem> = {}
): UploadTransferItem => ({
  id,
  direction: 'upload',
  sourcePath: `/source/${id}.txt`,
  name: `${id}.txt`,
  resolvedName: `${id}.txt`,
  nameReservationId: id,
  size: 1000,
  transferredBytes: 250,
  totalBytes: 1000,
  progressPercent: 25,
  status,
  destinationFolderId: 'folder-a',
  destinationFolderName: 'Folder A',
  createdAt: 2_000,
  ...extra
});

describe('Floating Transfer Trigger uploads (Spec 016 T3 / US-2 / FR-14, FR-15, FR-53)', () => {
  it('shows an upload direction indicator, progress, and shared queue position when an upload is active (FR-14, FR-53)', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const html = renderToStaticMarkup(
        <FloatingTransferTrigger
          transfers={[]}
          uploads={[uploadItem('active', 'downloading', { progressPercent: 42 })]}
          language={language}
        />
      );

      const triggerTag =
        html.match(/<button[^>]*data-testid="floating-transfer-trigger"[^>]*>/)?.[0] ?? '';
      expect(triggerTag).not.toBe('');
      expect(triggerTag).toContain('data-direction="upload"');
      expect(triggerTag).toContain(
        `aria-label="${getTranslation(language, 'transfer_floating_active_upload')}"`
      );
      // Upload direction uses the upward arrow instead of the download arrow.
      expect(html).toContain('lucide-arrow-up');
      expect(html).not.toContain('lucide-arrow-down');
      expect(html).toContain('data-testid="floating-transfer-filename"');
      expect(html).toContain('active.txt');
      expect(html).toContain('42%');
      expect(html).toContain(
        getTranslation(language, 'transfer_queue_count', { current: 1, total: 1 })
      );
    }
  });

  it('shares queue position and total count across downloads and uploads (FR-53, EC-69, EC-70)', () => {
    const html = renderToStaticMarkup(
      <FloatingTransferTrigger
        transfers={[downloadItem('down', 'downloading', { createdAt: 1_000 })]}
        uploads={[
          uploadItem('up-1', 'queued', { createdAt: 2_000 }),
          uploadItem('up-2', 'queued', { createdAt: 3_000 })
        ]}
        language="en"
      />
    );

    expect(html).toContain('data-direction="download"');
    expect(html).toContain('download-down.pdf');
    expect(html).toContain(getTranslation('en', 'transfer_queue_count', { current: 1, total: 3 }));

    const sequence = buildSharedInFlightSequence(
      [downloadItem('down', 'downloading', { createdAt: 1_000 })],
      [uploadItem('up-1', 'queued', { createdAt: 2_000 })]
    );
    expect(sequence.map((entry) => `${entry.direction}:${entry.id}`)).toEqual([
      'download:down',
      'upload:up-1'
    ]);
  });

  it('shows the first queued transfer and the shared waiting count when nothing is active (FR-53)', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const html = renderToStaticMarkup(
        <FloatingTransferTrigger
          transfers={[downloadItem('down', 'queued', { createdAt: 500 })]}
          uploads={[uploadItem('up', 'queued', { createdAt: 900 })]}
          language={language}
        />
      );
      expect(html).toContain('download-down.pdf');
      expect(html).toContain(getTranslation(language, 'transfer_waiting_count', { count: 2 }));
    }
  });

  it('stays hidden when only finished downloads and uploads exist (FR-15)', () => {
    const html = renderToStaticMarkup(
      <FloatingTransferTrigger
        transfers={[downloadItem('done', 'completed', { terminalAt: 3_000 })]}
        uploads={[uploadItem('up-done', 'completed', { terminalAt: 4_000 })]}
        language="en"
      />
    );
    expect(html).toBe('');
  });

  it('keeps download-only rendering unchanged (NFR-9)', () => {
    const html = renderToStaticMarkup(
      <FloatingTransferTrigger
        transfers={[downloadItem('down', 'downloading')]}
        language="en"
      />
    );
    expect(html).toContain(
      `aria-label="${getTranslation('en', 'transfer_floating_active')}"`
    );
    expect(html).toContain('lucide-arrow-down');
  });

  it('wires upload state to the renderer and refreshes the listing only for the visible destination (FR-11, FR-53)', () => {
    const downloadContextSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/context/DownloadContext.tsx'),
      'utf-8'
    );
    const explorerSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/components/explorer/FileExplorer.tsx'),
      'utf-8'
    );
    const hookSource = readFileSync(
      resolve(__dirname, '../../src/renderer/src/hooks/useDriveExplorer.ts'),
      'utf-8'
    );

    expect(downloadContextSource).toContain('uploadTransfers');
    expect(downloadContextSource).toContain('window.api?.upload?.onProgress');
    expect(explorerSource).toContain('uploads={uploadTransfers}');
    expect(hookSource).toContain('window.api?.upload?.onProgress');
    expect(hookSource).toContain('isUploadCompletionForFolder');
    expect(hookSource).toContain('reloadCurrentDirectory');

    const upload = uploadItem('done', 'completed', { destinationFolderId: 'folder-a' });
    expect(isUploadCompletionForFolder(upload, 'folder-a')).toBe(true);
    expect(isUploadCompletionForFolder(upload, 'folder-b')).toBe(false);
    expect(isUploadCompletionForFolder(uploadItem('active', 'downloading'), 'folder-a')).toBe(false);
  });
});
