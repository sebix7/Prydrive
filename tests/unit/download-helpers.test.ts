import { describe, it, expect } from 'vitest';
import {
  calculateTransferPercent,
  resolveNextAvailableFilename,
  resolveWorkspaceExportOptions,
  resolveExportExtension,
  filterActiveTransfers,
  hasInFlightTransfers,
  findExistingQueuedTransfer,
  upsertTransferItem,
  getTransferQueueSummary,
  partitionTransfersByStatus,
  formatTransferBytes,
  resolveTerminalTimestamp,
  sortActiveGroup,
  sortByTerminalTimestampDesc,
  isRetryBlockedByActiveDuplicate,
  formatTerminalTimestamp,
  selectClearableTransferIds,
  removeTransfersByIds
} from '../../src/shared/download-helpers';
import * as downloadHelpers from '../../src/shared/download-helpers';
import type { DownloadTransferItem } from '../../src/shared/types';

describe('Download Pure Helpers (Spec 012 US-2 / T2 / FR-3.4, FR-4, FR-5, EC-2, EC-6)', () => {
  describe('calculateTransferPercent (FR-3.4, FR-6.2)', () => {
    it('should compute deterministic integer progress percentage between 0 and 100', () => {
      expect(calculateTransferPercent(0, 1000)).toBe(0);
      expect(calculateTransferPercent(250, 1000)).toBe(25);
      expect(calculateTransferPercent(500, 1000)).toBe(50);
      expect(calculateTransferPercent(999, 1000)).toBe(100);
      expect(calculateTransferPercent(1000, 1000)).toBe(100);
    });

    it('should clamp values at 100% even if transferred bytes exceed total bytes', () => {
      expect(calculateTransferPercent(1500, 1000)).toBe(100);
    });

    it('should safely handle 0-byte files or null total bytes (EC-2)', () => {
      expect(calculateTransferPercent(0, 0)).toBe(0);
      expect(calculateTransferPercent(100, 0)).toBe(100);
      expect(calculateTransferPercent(0, null)).toBe(0);
      expect(calculateTransferPercent(500, null)).toBe(100);
    });
  });

  describe('resolveNextAvailableFilename (EC-6)', () => {
    it('should return original filename when no collision exists in target folder', () => {
      const existing = ['document.pdf', 'notes.txt'];
      expect(resolveNextAvailableFilename(existing, 'report.docx')).toBe('report.docx');
    });

    it('should append incremental counter in parentheses before extension when collision occurs', () => {
      const existing = ['report.docx', 'report (1).docx'];
      expect(resolveNextAvailableFilename(existing, 'report.docx')).toBe('report (2).docx');
    });

    it('should handle filenames without extension correctly', () => {
      const existing = ['Archive', 'Archive (1)'];
      expect(resolveNextAvailableFilename(existing, 'Archive')).toBe('Archive (2)');
    });

    it('should handle filenames with multiple dots correctly', () => {
      const existing = ['archive.tar.gz'];
      expect(resolveNextAvailableFilename(existing, 'archive.tar.gz')).toBe('archive.tar (1).gz');
    });
  });

  describe('resolveWorkspaceExportOptions (FR-5)', () => {
    it('should map Google Docs MIME type to PDF and DOCX options', () => {
      const options = resolveWorkspaceExportOptions('application/vnd.google-apps.document');
      expect(options).toHaveLength(2);
      expect(options[0]).toEqual({
        format: 'pdf',
        extension: '.pdf',
        mimeType: 'application/pdf',
        labelKey: 'export_format_pdf'
      });
      expect(options[1]).toEqual({
        format: 'docx',
        extension: '.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        labelKey: 'export_format_docx'
      });
    });

    it('should map Google Sheets MIME type to XLSX and PDF options', () => {
      const options = resolveWorkspaceExportOptions('application/vnd.google-apps.spreadsheet');
      expect(options).toHaveLength(2);
      expect(options[0].format).toBe('xlsx');
      expect(options[1].format).toBe('pdf');
    });

    it('should map Google Slides MIME type to PPTX and PDF options', () => {
      const options = resolveWorkspaceExportOptions('application/vnd.google-apps.presentation');
      expect(options).toHaveLength(2);
      expect(options[0].format).toBe('pptx');
      expect(options[1].format).toBe('pdf');
    });

    it('should return empty array for non-workspace standard MIME types', () => {
      expect(resolveWorkspaceExportOptions('image/png')).toEqual([]);
      expect(resolveWorkspaceExportOptions('application/zip')).toEqual([]);
    });

    it('should map target export MIME types back to their binary file extensions', () => {
      expect(resolveExportExtension('application/pdf')).toBe('.pdf');
      expect(
        resolveExportExtension(
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
      ).toBe('.docx');
      expect(
        resolveExportExtension(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
      ).toBe('.xlsx');
      expect(
        resolveExportExtension(
          'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        )
      ).toBe('.pptx');
    });
  });

  describe('filterActiveTransfers & hasInFlightTransfers (FR-6.1, FR-6.3)', () => {
    const mockTransfers: DownloadTransferItem[] = [
      {
        id: 't-1',
        driveItemId: 'item-1',
        name: 'completed.pdf',
        isDirectory: false,
        iconType: 'pdf',
        status: 'completed',
        transferredBytes: 100,
        totalBytes: 100,
        progressPercent: 100,
        destinationPath: '/downloads/completed.pdf'
      },
      {
        id: 't-2',
        driveItemId: 'item-2',
        name: 'active.zip',
        isDirectory: true,
        iconType: 'folder',
        status: 'downloading',
        transferredBytes: 50,
        totalBytes: 100,
        progressPercent: 50,
        destinationPath: '/downloads/active.zip'
      },
      {
        id: 't-3',
        driveItemId: 'item-3',
        name: 'queued.docx',
        isDirectory: false,
        iconType: 'document',
        status: 'queued',
        transferredBytes: 0,
        totalBytes: 200,
        progressPercent: 0,
        destinationPath: '/downloads/queued.docx'
      }
    ];

    it('should filter items that are currently downloading or queued', () => {
      const active = filterActiveTransfers(mockTransfers);
      expect(active).toHaveLength(2);
      expect(active.map((t) => t.id)).toEqual(['t-2', 't-3']);
    });

    it('should detect when in-flight transfers exist', () => {
      expect(hasInFlightTransfers(mockTransfers)).toBe(true);
      expect(hasInFlightTransfers([mockTransfers[0]])).toBe(false);
      expect(hasInFlightTransfers([])).toBe(false);
    });
  });

  describe('Floating Transfer Trigger Helpers (Spec 012 US-4 / T4 / FR-6, EC-7)', () => {
    const baseItem = (
      id: string,
      status: DownloadTransferItem['status'],
      progressPercent = 0
    ): DownloadTransferItem => ({
      id,
      driveItemId: `drive-${id}`,
      name: `file-${id}.bin`,
      isDirectory: false,
      iconType: 'file',
      status,
      transferredBytes: progressPercent * 10,
      totalBytes: 1000,
      progressPercent,
      destinationPath: `/downloads/file-${id}.bin`
    });

    it('should expose no completion grace period constant after immediate hiding (Spec 014 FR-17, NFR-6)', () => {
      expect('FLOATING_TRIGGER_GRACE_MS' in downloadHelpers).toBe(false);
    });

    it('should derive widget visibility from transfer statuses alone (Spec 014 FR-17, FR-19, FR-20, NFR-6)', () => {
      const activeStatuses: DownloadTransferItem['status'][] = ['downloading', 'queued'];
      const terminalStatuses: DownloadTransferItem['status'][] = [
        'completed',
        'failed',
        'cancelled'
      ];

      activeStatuses.forEach((status) => {
        expect(hasInFlightTransfers([baseItem(`active-${status}`, status)])).toBe(true);
      });
      terminalStatuses.forEach((status) => {
        expect(hasInFlightTransfers([baseItem(`terminal-${status}`, status)])).toBe(false);
      });
      expect(hasInFlightTransfers([])).toBe(false);

      // A non-null active transfer alone must never reveal the widget: the
      // terminal fallback of getTransferQueueSummary would leak a stale pill.
      const terminalOnly = [baseItem('done', 'completed')];
      expect(getTransferQueueSummary(terminalOnly).activeTransfer).not.toBeNull();
      expect(hasInFlightTransfers(terminalOnly)).toBe(false);
    });

    it('should upsert transfer items immutably preserving FIFO order without duplicates (EC-7)', () => {
      const t1 = baseItem('1', 'queued', 0);
      const t2 = baseItem('2', 'queued', 0);
      let list = upsertTransferItem([], t1);
      list = upsertTransferItem(list, t2);
      expect(list).toHaveLength(2);
      expect(list.map((t) => t.id)).toEqual(['1', '2']);

      const t1Updated = baseItem('1', 'downloading', 45);
      const nextList = upsertTransferItem(list, t1Updated);
      expect(nextList).toHaveLength(2);
      expect(nextList[0].status).toBe('downloading');
      expect(nextList[0].progressPercent).toBe(45);
      // Original array remains unmutated
      expect(list[0].progressPercent).toBe(0);
    });

    it('should select the actively downloading item and compute queue position (1 of 3, 2 of 3) (FR-6.2)', () => {
      const batch1 = [
        baseItem('1', 'downloading', 30),
        baseItem('2', 'queued', 0),
        baseItem('3', 'queued', 0)
      ];
      const summary1 = getTransferQueueSummary(batch1);
      expect(summary1.hasInFlight).toBe(true);
      expect(summary1.activeTransfer?.id).toBe('1');
      expect(summary1.currentIndex).toBe(1);
      expect(summary1.totalCount).toBe(3);

      const batch2 = [
        baseItem('1', 'completed', 100),
        baseItem('2', 'downloading', 60),
        baseItem('3', 'queued', 0)
      ];
      const summary2 = getTransferQueueSummary(batch2);
      expect(summary2.hasInFlight).toBe(true);
      expect(summary2.activeTransfer?.id).toBe('2');
      expect(summary2.currentIndex).toBe(2);
      expect(summary2.totalCount).toBe(3);
    });

    it('should report the finished item as the queue summary fallback without making it visible (Spec 012 FR-6.2; visibility superseded by Spec 014 FR-17)', () => {
      const doneBatch = [
        baseItem('1', 'completed', 100),
        baseItem('2', 'completed', 100)
      ];
      const summary = getTransferQueueSummary(doneBatch);
      expect(summary.hasInFlight).toBe(false);
      expect(summary.activeTransfer?.id).toBe('2');
      expect(summary.currentIndex).toBe(2);
      expect(summary.totalCount).toBe(2);
    });

    it('should handle empty transfer list safely', () => {
      const summary = getTransferQueueSummary([]);
      expect(summary.hasInFlight).toBe(false);
      expect(summary.activeTransfer).toBeNull();
      expect(summary.currentIndex).toBe(0);
      expect(summary.totalCount).toBe(0);
    });
  });

  describe('Download Queue Modal Partitioning & Byte Formatting (Spec 012 US-5 / T5 / FR-7)', () => {
    const makeItem = (
      id: string,
      status: DownloadTransferItem['status']
    ): DownloadTransferItem => ({
      id,
      driveItemId: `d-${id}`,
      name: `item-${id}.pdf`,
      isDirectory: false,
      iconType: 'pdf',
      status,
      transferredBytes: 0,
      totalBytes: 1024,
      progressPercent: status === 'completed' ? 100 : 0,
      destinationPath: `/downloads/item-${id}.pdf`
    });

    it('should partition transfers into active/queued, failed, cancelled, and completed sections', () => {
      const list = [
        makeItem('1', 'completed'),
        makeItem('2', 'downloading'),
        makeItem('3', 'queued'),
        makeItem('4', 'failed'),
        makeItem('5', 'cancelled')
      ];

      const partitioned = partitionTransfersByStatus(list);
      expect(partitioned.inFlight.map((i) => i.id)).toEqual(['2', '3']);
      expect(partitioned.failed.map((i) => i.id)).toEqual(['4']);
      // Cancelled transfers must not be presented under the "Completed" section.
      expect(partitioned.cancelled.map((i) => i.id)).toEqual(['5']);
      expect(partitioned.finished.map((i) => i.id)).toEqual(['1']);
      expect(partitioned.completedCount).toBe(1);
      expect(partitioned.activeCount).toBe(2);
      expect(partitioned.hasClearable).toBe(true);
    });

    it('should format transfer byte sizes cleanly from 0 B up to GB', () => {
      expect(formatTransferBytes(0)).toBe('0 B');
      expect(formatTransferBytes(512)).toBe('512 B');
      expect(formatTransferBytes(1024)).toBe('1.0 KB');
      expect(formatTransferBytes(1024 * 1024 * 14.2)).toBe('14.2 MB');
      expect(formatTransferBytes(1024 * 1024 * 1024 * 2.5)).toBe('2.50 GB');
    });
  });

  describe('findExistingQueuedTransfer (Spec 012 US-9 / T9 / FR-14, EC-15, EC-16, EC-17)', () => {
    const makeTransfer = (
      id: string,
      driveItemId: string,
      status: DownloadTransferItem['status'],
      exportMimeType?: string
    ): DownloadTransferItem => ({
      id,
      driveItemId,
      name: `file-${id}.pdf`,
      isDirectory: false,
      iconType: 'pdf',
      status,
      transferredBytes: 0,
      totalBytes: 1024,
      progressPercent: 0,
      destinationPath: `/downloads/file-${id}.pdf`,
      exportMimeType
    });

    it('should return the existing queued transfer when driveItemId and exportMimeType match (FR-14.1)', () => {
      const queuedItem = makeTransfer('t-2', 'drive-1', 'queued');
      const queue = [makeTransfer('t-1', 'drive-0', 'downloading'), queuedItem];

      expect(findExistingQueuedTransfer(queue, 'drive-1')).toBe(queuedItem);
    });

    it('should return undefined when matching item is downloading, completed, failed, or cancelled (FR-14.2, EC-17)', () => {
      const queue = [
        makeTransfer('t-1', 'drive-downloading', 'downloading'),
        makeTransfer('t-2', 'drive-completed', 'completed'),
        makeTransfer('t-3', 'drive-failed', 'failed'),
        makeTransfer('t-4', 'drive-cancelled', 'cancelled')
      ];

      expect(findExistingQueuedTransfer(queue, 'drive-downloading')).toBeUndefined();
      expect(findExistingQueuedTransfer(queue, 'drive-completed')).toBeUndefined();
      expect(findExistingQueuedTransfer(queue, 'drive-failed')).toBeUndefined();
      expect(findExistingQueuedTransfer(queue, 'drive-cancelled')).toBeUndefined();
    });

    it('should distinguish Google Workspace exports by exportMimeType (EC-16)', () => {
      const queuedPdf = makeTransfer('t-pdf', 'doc-1', 'queued', 'application/pdf');
      const queue = [queuedPdf];

      expect(findExistingQueuedTransfer(queue, 'doc-1', 'application/pdf')).toBe(queuedPdf);
      expect(
        findExistingQueuedTransfer(
          queue,
          'doc-1',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
      ).toBeUndefined();
    });
  });

  describe('Download History Ordering & Terminal Timestamps (Spec 014 US-1 / T1 / FR-4..FR-8, FR-11, FR-21, FR-26)', () => {
    const makeItem = (
      id: string,
      status: DownloadTransferItem['status'],
      extra: Partial<DownloadTransferItem> = {}
    ): DownloadTransferItem => ({
      id,
      driveItemId: `drive-${id}`,
      name: `item-${id}.pdf`,
      isDirectory: false,
      iconType: 'pdf',
      status,
      transferredBytes: 0,
      totalBytes: 1024,
      progressPercent: status === 'completed' ? 100 : 0,
      destinationPath: `/downloads/item-${id}.pdf`,
      ...extra
    });

    it('should resolve the terminal timestamp from terminalAt, then createdAt, then null (FR-8, FR-26)', () => {
      expect(resolveTerminalTimestamp(makeItem('a', 'completed', { terminalAt: 500, createdAt: 100 }))).toBe(500);
      expect(resolveTerminalTimestamp(makeItem('b', 'completed', { createdAt: 100 }))).toBe(100);
      expect(resolveTerminalTimestamp(makeItem('c', 'completed'))).toBeNull();
    });

    it('should order the active group with the downloading entry first and queued entries in queue order (FR-4)', () => {
      const queuedA = makeItem('q-a', 'queued', { createdAt: 10 });
      const queuedB = makeItem('q-b', 'queued', { createdAt: 20 });
      const downloading = makeItem('d', 'downloading', { createdAt: 30, startedAt: 31 });

      const sorted = sortActiveGroup([queuedA, queuedB, downloading]);
      expect(sorted.map((i) => i.id)).toEqual(['d', 'q-a', 'q-b']);
    });

    it('should order completed entries from most recent to least recent (FR-5)', () => {
      const partitioned = partitionTransfersByStatus([
        makeItem('c-old', 'completed', { terminalAt: 100 }),
        makeItem('c-new', 'completed', { terminalAt: 300 }),
        makeItem('c-mid', 'completed', { terminalAt: 200 })
      ]);
      expect(partitioned.finished.map((i) => i.id)).toEqual(['c-new', 'c-mid', 'c-old']);
    });

    it('should order failed entries from most recent to least recent (FR-6)', () => {
      const partitioned = partitionTransfersByStatus([
        makeItem('f-old', 'failed', { terminalAt: 100 }),
        makeItem('f-new', 'failed', { terminalAt: 300 })
      ]);
      expect(partitioned.failed.map((i) => i.id)).toEqual(['f-new', 'f-old']);
    });

    it('should order cancelled entries from most recent to least recent (FR-7)', () => {
      const partitioned = partitionTransfersByStatus([
        makeItem('x-old', 'cancelled', { terminalAt: 100 }),
        makeItem('x-new', 'cancelled', { terminalAt: 300 })
      ]);
      expect(partitioned.cancelled.map((i) => i.id)).toEqual(['x-new', 'x-old']);
    });

    it('should break equal timestamps by placing the entry created later first (FR-8, EC-1)', () => {
      const earlier = makeItem('earlier', 'completed', { terminalAt: 500, createdAt: 100 });
      const later = makeItem('later', 'completed', { terminalAt: 500, createdAt: 200 });

      expect(
        sortByTerminalTimestampDesc([earlier, later]).map((i) => i.id)
      ).toEqual(['later', 'earlier']);
    });

    it('should fall back to creation time when the terminal timestamp is missing (FR-26, EC-16)', () => {
      const withStamp = makeItem('stamped', 'failed', { terminalAt: 300, createdAt: 100 });
      const withoutStamp = makeItem('created-late', 'failed', { createdAt: 400 });

      expect(
        sortByTerminalTimestampDesc([withStamp, withoutStamp]).map((i) => i.id)
      ).toEqual(['created-late', 'stamped']);
    });

    it('should place an entry with neither timestamp after every timestamped entry in its section (FR-26, EC-16)', () => {
      const timestamped = makeItem('timestamped', 'cancelled', { terminalAt: 100 });
      const untimed = makeItem('untimed', 'cancelled');

      expect(
        sortByTerminalTimestampDesc([untimed, timestamped]).map((i) => i.id)
      ).toEqual(['timestamped', 'untimed']);
    });

    it('should keep the recorded order when the system clock moves backward (EC-17)', () => {
      const partitioned = partitionTransfersByStatus([
        makeItem('recorded-first', 'completed', { terminalAt: 900 }),
        makeItem('recorded-second', 'completed', { terminalAt: 100 })
      ]);
      expect(partitioned.finished.map((i) => i.id)).toEqual([
        'recorded-first',
        'recorded-second'
      ]);
    });

    it('should not mutate the input array when sorting (FR-8)', () => {
      const items = [
        makeItem('one', 'completed', { terminalAt: 100 }),
        makeItem('two', 'completed', { terminalAt: 300 })
      ];
      const snapshot = items.map((i) => i.id);

      sortByTerminalTimestampDesc(items);
      sortActiveGroup(items);

      expect(items.map((i) => i.id)).toEqual(snapshot);
    });

    it('should return empty sections for statuses with no entries (FR-3, EC-20)', () => {
      const partitioned = partitionTransfersByStatus([
        makeItem('only-active', 'downloading', { createdAt: 10 })
      ]);

      expect(partitioned.failed).toEqual([]);
      expect(partitioned.cancelled).toEqual([]);
      expect(partitioned.finished).toEqual([]);
      expect(partitioned.inFlight.map((i) => i.id)).toEqual(['only-active']);
    });

    it('should report hasClearable true when only failed entries exist and false for active-only input (FR-12, FR-22, EC-21)', () => {
      const failedOnly = partitionTransfersByStatus([makeItem('f', 'failed', { terminalAt: 100 })]);
      expect(failedOnly.hasClearable).toBe(true);

      const activeOnly = partitionTransfersByStatus([
        makeItem('d', 'downloading', { createdAt: 10 }),
        makeItem('q', 'queued', { createdAt: 20 })
      ]);
      expect(activeOnly.hasClearable).toBe(false);
    });

    it('should block a retry only when another entry for the same Drive item is downloading or queued (FR-11, EC-14)', () => {
      const target = makeItem('target', 'failed', {
        driveItemId: 'shared',
        terminalAt: 100
      });

      const withQueuedDuplicate = [
        target,
        makeItem('dup-queued', 'queued', { driveItemId: 'shared', createdAt: 200 })
      ];
      const withDownloadingDuplicate = [
        target,
        makeItem('dup-active', 'downloading', { driveItemId: 'shared', createdAt: 200 })
      ];
      const withoutDuplicate = [
        target,
        makeItem('other', 'queued', { driveItemId: 'different', createdAt: 200 }),
        makeItem('same-terminal', 'completed', { driveItemId: 'shared', terminalAt: 300 })
      ];

      expect(isRetryBlockedByActiveDuplicate(withQueuedDuplicate, target)).toBe(true);
      expect(isRetryBlockedByActiveDuplicate(withDownloadingDuplicate, target)).toBe(true);
      expect(isRetryBlockedByActiveDuplicate(withoutDuplicate, target)).toBe(false);
    });

    it('should format same-day timestamps as HH:MM:SS and other-day timestamps with a YYYY-MM-DD prefix (FR-21)', () => {
      const sameDay = new Date(2026, 5, 15, 14, 3, 9).getTime();
      const nowSameDay = new Date(2026, 5, 15, 20, 0, 0).getTime();
      const previousDay = new Date(2026, 5, 14, 9, 5, 1).getTime();

      expect(formatTerminalTimestamp(sameDay, nowSameDay)).toBe('14:03:09');
      expect(formatTerminalTimestamp(previousDay, nowSameDay)).toBe('2026-06-14 09:05:01');
    });

    it('should return an empty string for a missing or non-finite timestamp (FR-21)', () => {
      expect(formatTerminalTimestamp(undefined)).toBe('');
      expect(formatTerminalTimestamp(null)).toBe('');
      expect(formatTerminalTimestamp(Number.NaN)).toBe('');
    });

    it('should keep partition grouping unchanged while sorting each group (012 FR-7.2)', () => {
      const partitioned = partitionTransfersByStatus([
        makeItem('1', 'completed', { terminalAt: 100 }),
        makeItem('2', 'downloading', { createdAt: 10 }),
        makeItem('3', 'queued', { createdAt: 20 }),
        makeItem('4', 'failed', { terminalAt: 200 }),
        makeItem('5', 'cancelled', { terminalAt: 300 })
      ]);

      expect(partitioned.inFlight.map((i) => i.id)).toEqual(['2', '3']);
      expect(partitioned.failed.map((i) => i.id)).toEqual(['4']);
      expect(partitioned.cancelled.map((i) => i.id)).toEqual(['5']);
      expect(partitioned.finished.map((i) => i.id)).toEqual(['1']);
      expect(partitioned.completedCount).toBe(1);
      expect(partitioned.activeCount).toBe(2);
      expect(partitioned.hasClearable).toBe(true);
    });
  });
});

describe('Coverage Closure — Clear History Snapshot & Retention (Spec 014 US-1 / T4 / FR-12, FR-23, EC-13, EC-25)', () => {
  const makeItem = (
    id: string,
    status: DownloadTransferItem['status'],
    extra: Partial<DownloadTransferItem> = {}
  ): DownloadTransferItem => ({
    id,
    driveItemId: `drive-${id}`,
    name: `item-${id}.pdf`,
    isDirectory: false,
    iconType: 'pdf',
    status,
    transferredBytes: 0,
    totalBytes: 1024,
    progressPercent: status === 'completed' ? 100 : 0,
    destinationPath: `/downloads/item-${id}.pdf`,
    ...extra
  });

  it('should capture only terminal ids at activation (FR-12)', () => {
    const transfers = [
      makeItem('completed', 'completed', { terminalAt: 10, createdAt: 1 }),
      makeItem('failed', 'failed', { terminalAt: 20, createdAt: 2 }),
      makeItem('cancelled', 'cancelled', { terminalAt: 30, createdAt: 3 }),
      makeItem('downloading', 'downloading', { createdAt: 4 }),
      makeItem('queued', 'queued', { createdAt: 5 })
    ];

    expect(selectClearableTransferIds(transfers)).toEqual(['completed', 'failed', 'cancelled']);
  });

  it('should keep an entry that becomes terminal after the ids were captured (FR-12, EC-13)', () => {
    const transfers = [
      makeItem('done', 'completed', { terminalAt: 10, createdAt: 1 }),
      makeItem('active', 'downloading', { createdAt: 2 })
    ];

    const capturedIds = selectClearableTransferIds(transfers);
    expect(capturedIds).toEqual(['done']);

    // The downloading entry finishes before the removal is applied.
    const afterTransition = [
      makeItem('done', 'completed', { terminalAt: 10, createdAt: 1 }),
      makeItem('active', 'completed', { terminalAt: 20, createdAt: 2 })
    ];

    const remaining = removeTransfersByIds(afterTransition, capturedIds);
    expect(remaining.map((item) => item.id)).toEqual(['active']);
  });

  it('should remove nothing when the snapshot has no terminal entries (FR-22, EC-21)', () => {
    const transfers = [
      makeItem('downloading', 'downloading'),
      makeItem('queued', 'queued')
    ];

    const capturedIds = selectClearableTransferIds(transfers);
    expect(capturedIds).toEqual([]);
    expect(removeTransfersByIds(transfers, capturedIds).map((item) => item.id)).toEqual([
      'downloading',
      'queued'
    ]);
  });

  it('should retain every entry of a large history (FR-23, EC-25)', () => {
    const transfers = Array.from({ length: 250 }, (_, index) =>
      makeItem(`item-${index}`, index % 2 === 0 ? 'completed' : 'failed', {
        createdAt: index,
        terminalAt: index + 1
      })
    );

    const partitioned = partitionTransfersByStatus(transfers);
    expect(partitioned.finished).toHaveLength(125);
    expect(partitioned.failed).toHaveLength(125);
    expect(partitioned.inFlight).toHaveLength(0);

    const retainedIds = [
      ...partitioned.inFlight,
      ...partitioned.failed,
      ...partitioned.cancelled,
      ...partitioned.finished
    ].map((item) => item.id);

    expect(retainedIds).toHaveLength(250);
    expect(new Set(retainedIds).size).toBe(250);
    expect(partitioned.hasClearable).toBe(true);
  });
});
