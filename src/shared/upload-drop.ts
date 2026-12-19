import type { UnsupportedFolderNoticeKind } from './types';

export interface DroppedEntryDescriptor {
  readonly kind: 'file' | 'directory' | 'other';
  readonly name?: string;
  readonly path?: string;
  readonly size?: number;
}

export interface DroppedUploadFile {
  readonly name: string;
  readonly path: string;
  readonly size: number;
}

export interface DropClassification {
  readonly files: DroppedUploadFile[];
  readonly notice: UnsupportedFolderNoticeKind | null;
  readonly clearNotice: boolean;
}

/**
 * Classifies dropped explorer entries (Spec 016 FR-3, FR-4, FR-51, EC-6, EC-28, EC-42).
 * Regular files become upload entries. Directories are ignored and produce a
 * notice. Non-file content (text, URL) changes nothing.
 */
export function classifyDroppedEntries(
  entries: readonly DroppedEntryDescriptor[]
): DropClassification {
  const files: DroppedUploadFile[] = [];
  let hasDirectories = false;

  for (const entry of entries) {
    if (entry.kind === 'directory') {
      hasDirectories = true;
    } else if (entry.kind === 'file' && entry.name && entry.path) {
      files.push({
        name: entry.name,
        path: entry.path,
        size: typeof entry.size === 'number' ? entry.size : 0
      });
    }
  }

  if (hasDirectories && files.length > 0) {
    return { files, notice: 'mixed', clearNotice: false };
  }
  if (hasDirectories) {
    return { files: [], notice: 'directories_only', clearNotice: false };
  }
  if (files.length > 0) {
    return { files, notice: null, clearNotice: true };
  }
  return { files: [], notice: null, clearNotice: false };
}
