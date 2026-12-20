import type {
  DownloadTransferItem,
  TransferStatus,
  WorkspaceExportOption
} from './types';

export type { WorkspaceExportOption };

/**
 * Computes deterministic progress percentage between 0 and 100 (FR-3.4, FR-6.2).
 */
export function calculateTransferPercent(
  transferredBytes: number,
  totalBytes: number | null
): number {
  if (totalBytes === null || totalBytes <= 0) {
    return transferredBytes > 0 ? 100 : 0;
  }
  const ratio = (transferredBytes / totalBytes) * 100;
  return Math.min(100, Math.max(0, Math.round(ratio)));
}

/**
 * Automatically appends an incremental counter (e.g. 'file (1).txt') if target exists (EC-6).
 */
export function resolveNextAvailableFilename(
  existingFilenames: string[],
  desiredFilename: string
): string {
  if (!existingFilenames.includes(desiredFilename)) {
    return desiredFilename;
  }

  const lastDot = desiredFilename.lastIndexOf('.');
  const baseName = lastDot !== -1 ? desiredFilename.substring(0, lastDot) : desiredFilename;
  const ext = lastDot !== -1 ? desiredFilename.substring(lastDot) : '';

  let counter = 1;
  while (true) {
    const candidate = `${baseName} (${counter})${ext}`;
    if (!existingFilenames.includes(candidate)) {
      return candidate;
    }
    counter++;
  }
}

/**
 * Maps Google Docs, Sheets, and Slides MIME types to supported export options (FR-5).
 */
export function resolveWorkspaceExportOptions(mimeType: string): WorkspaceExportOption[] {
  switch (mimeType) {
    case 'application/vnd.google-apps.document':
      return [
        {
          format: 'pdf',
          extension: '.pdf',
          mimeType: 'application/pdf',
          labelKey: 'export_format_pdf'
        },
        {
          format: 'docx',
          extension: '.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          labelKey: 'export_format_docx'
        }
      ];
    case 'application/vnd.google-apps.spreadsheet':
      return [
        {
          format: 'xlsx',
          extension: '.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          labelKey: 'export_format_xlsx'
        },
        {
          format: 'pdf',
          extension: '.pdf',
          mimeType: 'application/pdf',
          labelKey: 'export_format_pdf'
        }
      ];
    case 'application/vnd.google-apps.presentation':
      return [
        {
          format: 'pptx',
          extension: '.pptx',
          mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          labelKey: 'export_format_pptx'
        },
        {
          format: 'pdf',
          extension: '.pdf',
          mimeType: 'application/pdf',
          labelKey: 'export_format_pdf'
        }
      ];
    default:
      return [];
  }
}

/**
 * Maps a target binary export MIME type to its corresponding file extension.
 */
export function resolveExportExtension(exportMimeType: string): string {
  switch (exportMimeType) {
    case 'application/pdf':
      return '.pdf';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return '.docx';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return '.xlsx';
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return '.pptx';
    default:
      return '.pdf';
  }
}

/**
 * Filters items that are in-flight (currently downloading or queued) (FR-6.1).
 */
export function filterActiveTransfers(transfers: DownloadTransferItem[]): DownloadTransferItem[] {
  return transfers.filter((t) => t.status === 'downloading' || t.status === 'queued');
}

/**
 * Checks whether any transfers are actively in flight (FR-6.1, FR-6.3).
 */
export function hasInFlightTransfers(
  transfers: ReadonlyArray<{ status: TransferStatus }>
): boolean {
  return transfers.some(
    (transfer) => transfer.status === 'downloading' || transfer.status === 'queued'
  );
}

/**
 * Finds an existing queued transfer matching (driveItemId, exportMimeType) to omit duplicate queued entries (FR-14.1, FR-14.2).
 */
export function findExistingQueuedTransfer(
  transfers: DownloadTransferItem[],
  driveItemId: string,
  exportMimeType?: string
): DownloadTransferItem | undefined {
  const targetExportMime = exportMimeType || undefined;
  return transfers.find(
    (item) =>
      item.status === 'queued' &&
      item.driveItemId === driveItemId &&
      (item.exportMimeType || undefined) === targetExportMime
  );
}

export interface QueueSummaryTransfer {
  id: string;
  name: string;
  status: TransferStatus;
  progressPercent: number;
  transferredBytes: number;
  totalBytes: number | null;
  createdAt?: number;
}

export interface TransferQueueSummary<
  T extends QueueSummaryTransfer = DownloadTransferItem
> {
  activeTransfer: T | null;
  currentIndex: number;
  totalCount: number;
  hasInFlight: boolean;
}

/**
 * Immutably upserts a transfer item into the FIFO list by id, preserving order and preventing duplicates (EC-7).
 */
export function upsertTransferItem<T extends { id: string }>(
  transfers: T[],
  incoming: T
): T[] {
  const existingIndex = transfers.findIndex((item) => item.id === incoming.id);
  if (existingIndex === -1) {
    return [...transfers, incoming];
  }
  const next = [...transfers];
  next[existingIndex] = incoming;
  return next;
}

/**
 * Computes the active item, 1-based queue index, and total count for the floating hover pill (FR-6.2, FR-6.3).
 */
export function getTransferQueueSummary<T extends QueueSummaryTransfer>(
  transfers: T[]
): TransferQueueSummary<T> {
  const hasInFlight = hasInFlightTransfers(transfers);
  if (transfers.length === 0) {
    return {
      activeTransfer: null,
      currentIndex: 0,
      totalCount: 0,
      hasInFlight: false
    };
  }

  const nonCancelled = transfers.filter((item) => item.status !== 'cancelled');
  const totalCount = nonCancelled.length;

  const downloading = nonCancelled.find((item) => item.status === 'downloading');
  if (downloading) {
    return {
      activeTransfer: downloading,
      currentIndex: nonCancelled.findIndex((item) => item.id === downloading.id) + 1,
      totalCount,
      hasInFlight
    };
  }

  const firstQueued = nonCancelled.find((item) => item.status === 'queued');
  if (firstQueued) {
    return {
      activeTransfer: firstQueued,
      currentIndex: nonCancelled.findIndex((item) => item.id === firstQueued.id) + 1,
      totalCount,
      hasInFlight
    };
  }

  if (nonCancelled.length > 0) {
    return {
      activeTransfer: nonCancelled[nonCancelled.length - 1],
      currentIndex: nonCancelled.length,
      totalCount,
      hasInFlight: false
    };
  }

  return {
    activeTransfer: transfers[transfers.length - 1],
    currentIndex: 0,
    totalCount: 0,
    hasInFlight: false
  };
}

export interface PartitionedTransfers {
  inFlight: DownloadTransferItem[];
  failed: DownloadTransferItem[];
  cancelled: DownloadTransferItem[];
  finished: DownloadTransferItem[];
  activeCount: number;
  completedCount: number;
  hasClearable: boolean;
}

/**
 * True when the status is terminal, meaning the entry belongs to download history
 * and is removed by the Clear History Action (Spec 014 FR-12).
 */
export function isTerminalTransferStatus(status: TransferStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/**
 * Ids of the entries that are terminal at this instant: the Clear History
 * removal set, fixed at activation and never recomputed (Spec 014 FR-12, EC-13).
 */
export function selectClearableTransferIds<
  T extends { id: string; status: TransferStatus }
>(transfers: T[]): string[] {
  return transfers
    .filter((item) => isTerminalTransferStatus(item.status))
    .map((item) => item.id);
}

/**
 * Removes exactly the given ids and keeps every other entry, including entries
 * that became terminal after the ids were captured (Spec 014 FR-12, EC-13).
 */
export function removeTransfersByIds<T extends { id: string }>(
  transfers: T[],
  ids: readonly string[]
): T[] {
  if (ids.length === 0) {
    return transfers.slice();
  }
  const removalIds = new Set(ids);
  return transfers.filter((item) => !removalIds.has(item.id));
}

/**
 * Resolves the ordering key of an entry: the Terminal Timestamp, its creation
 * time as a fallback, or null when neither exists (Spec 014 FR-8, FR-26).
 */
export function resolveTerminalTimestamp(item: DownloadTransferItem): number | null {
  if (typeof item.terminalAt === 'number' && Number.isFinite(item.terminalAt)) {
    return item.terminalAt;
  }
  if (typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)) {
    return item.createdAt;
  }
  return null;
}

/**
 * Active Group order: downloading entries first, then queued entries keeping
 * their queue order (Spec 014 FR-4). Stable and non-mutating.
 */
export function sortActiveGroup(entries: DownloadTransferItem[]): DownloadTransferItem[] {
  const downloading = entries.filter((entry) => entry.status === 'downloading');
  const queued = entries.filter((entry) => entry.status === 'queued');
  return [...downloading, ...queued];
}

/**
 * Terminal order: most recent first, nulls last, ties broken by creation time
 * and finally by original array position so the order is total and stable
 * (Spec 014 FR-5..FR-8, EC-1, EC-16, EC-17).
 */
export function sortByTerminalTimestampDesc(
  entries: DownloadTransferItem[]
): DownloadTransferItem[] {
  const position = new Map<string, number>();
  entries.forEach((entry, index) => position.set(entry.id, index));

  return [...entries].sort((a, b) => {
    const aTime = resolveTerminalTimestamp(a);
    const bTime = resolveTerminalTimestamp(b);

    if (aTime === null && bTime === null) {
      return (position.get(b.id) ?? 0) - (position.get(a.id) ?? 0);
    }
    if (aTime === null) {
      return 1;
    }
    if (bTime === null) {
      return -1;
    }
    if (aTime !== bTime) {
      return bTime - aTime;
    }

    const aCreated = typeof a.createdAt === 'number' ? a.createdAt : -Infinity;
    const bCreated = typeof b.createdAt === 'number' ? b.createdAt : -Infinity;
    if (aCreated !== bCreated) {
      return bCreated - aCreated;
    }

    return (position.get(b.id) ?? 0) - (position.get(a.id) ?? 0);
  });
}

/**
 * True when another entry for the same Drive item is downloading or queued,
 * which forbids retrying the target (Spec 014 FR-11, EC-14).
 */
export function isRetryBlockedByActiveDuplicate(
  transfers: DownloadTransferItem[],
  target: DownloadTransferItem
): boolean {
  return transfers.some(
    (entry) =>
      entry.id !== target.id &&
      entry.driveItemId === target.driveItemId &&
      (entry.status === 'downloading' || entry.status === 'queued')
  );
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/**
 * Local 24-hour HH:MM:SS, prefixed with YYYY-MM-DD when the instant falls on a
 * different local calendar day than `now`. Empty string for a missing or
 * non-finite timestamp (Spec 014 FR-21).
 */
export function formatTerminalTimestamp(
  timestamp: number | null | undefined,
  now: number = Date.now()
): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
    return '';
  }

  const date = new Date(timestamp);
  const current = new Date(now);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

  const sameDay =
    date.getFullYear() === current.getFullYear() &&
    date.getMonth() === current.getMonth() &&
    date.getDate() === current.getDate();

  if (sameDay) {
    return time;
  }

  const day = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day} ${time}`;
}

/**
 * Separates transfer entries into logical queue sections for DownloadQueueModal,
 * ordering each section deterministically (Spec 014 FR-3..FR-8).
 */
export function partitionTransfersByStatus(
  transfers: DownloadTransferItem[]
): PartitionedTransfers {
  const inFlight: DownloadTransferItem[] = [];
  const failed: DownloadTransferItem[] = [];
  const cancelled: DownloadTransferItem[] = [];
  const finished: DownloadTransferItem[] = [];
  let completedCount = 0;

  for (const item of transfers) {
    if (item.status === 'downloading' || item.status === 'queued') {
      inFlight.push(item);
    } else if (item.status === 'failed') {
      failed.push(item);
    } else if (item.status === 'cancelled') {
      // Cancelled transfers must never be presented under the "Completed" section.
      cancelled.push(item);
    } else {
      finished.push(item);
      if (item.status === 'completed') {
        completedCount++;
      }
    }
  }

  return {
    inFlight: sortActiveGroup(inFlight),
    failed: sortByTerminalTimestampDesc(failed),
    cancelled: sortByTerminalTimestampDesc(cancelled),
    finished: sortByTerminalTimestampDesc(finished),
    activeCount: inFlight.length,
    completedCount,
    hasClearable: failed.length + cancelled.length + finished.length > 0
  };
}

/**
 * Formats byte counts into compact human-readable units (B, KB, MB, GB) for transfer rows (FR-7.3, EC-2).
 */
export function formatTransferBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;

  if (bytes < kb) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < mb) {
    return `${(bytes / kb).toFixed(1)} KB`;
  }
  if (bytes < gb) {
    return `${(bytes / mb).toFixed(1)} MB`;
  }
  return `${(bytes / gb).toFixed(2)} GB`;
}
