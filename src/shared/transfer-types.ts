import type {
  DownloadTransferItem,
  TransferDirection,
  TransferStatus,
  UploadTransferItem
} from './types';

/**
 * Shared FIFO sequence entry across downloads and uploads
 * (Spec 016 T3 / US-2 / FR-9, FR-53, FR-64, EC-69, EC-70).
 */
export interface SharedTransferEntry {
  id: string;
  name: string;
  status: TransferStatus;
  progressPercent: number;
  transferredBytes: number;
  totalBytes: number | null;
  error?: string;
  createdAt?: number;
  direction: TransferDirection;
}

export function isInFlightTransferStatus(status: TransferStatus): boolean {
  return status === 'downloading' || status === 'queued';
}

/**
 * Builds the single shared in-flight sequence across downloads and uploads.
 * Both managers run one transfer at a time through the shared coordinator, so
 * ordering by creation time gives the global FIFO positions used by the
 * Floating Transfer Trigger and the Uploads tab (FR-53, FR-64).
 */
export function buildSharedInFlightSequence(
  downloads: readonly DownloadTransferItem[],
  uploads: readonly UploadTransferItem[]
): SharedTransferEntry[] {
  const downloadEntries: SharedTransferEntry[] = downloads
    .filter((item) => isInFlightTransferStatus(item.status))
    .map((item) => ({
      id: item.id,
      name: item.name,
      status: item.status,
      progressPercent: item.progressPercent,
      transferredBytes: item.transferredBytes,
      totalBytes: item.totalBytes ?? null,
      error: item.error,
      createdAt: item.createdAt,
      direction: 'download'
    }));

  const uploadEntries: SharedTransferEntry[] = uploads
    .filter((item) => isInFlightTransferStatus(item.status))
    .map((item) => ({
      id: item.id,
      name: item.name,
      status: item.status,
      progressPercent: item.progressPercent,
      transferredBytes: item.transferredBytes,
      totalBytes: item.totalBytes ?? null,
      error: item.error,
      createdAt: item.createdAt,
      direction: 'upload'
    }));

  return [...downloadEntries, ...uploadEntries]
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const aTime = a.entry.createdAt ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.entry.createdAt ?? Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) {
        return aTime - bTime;
      }
      return a.index - b.index;
    })
    .map(({ entry }) => entry);
}

/**
 * True only when a completed upload targets the folder currently shown in
 * the explorer; other folders keep the visible listing untouched (FR-11).
 */
export function isUploadCompletionForFolder(
  item: Pick<UploadTransferItem, 'status' | 'destinationFolderId'>,
  currentFolderId: string
): boolean {
  return item.status === 'completed' && item.destinationFolderId === currentFolderId;
}
