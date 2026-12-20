export type AuthState =
  | 'unauthenticated'
  | 'awaiting_authorization'
  | 'restoring_session'
  | 'authenticated'
  | 'offline';

export type LanguageCode = 'en' | 'es';

export type ThemeMode = 'light' | 'dark';

export interface UserProfile {
  email: string;
  displayName?: string;
  avatarUrl?: string;
}

export interface StorageQuota {
  usedBytes: number;
  totalBytes: number | null;
  formattedUsed: string;
  formattedTotal: string;
  percentage: number;
  isUnmetered: boolean;
}

export interface IpcResult<T = void> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface AuthSessionData {
  refreshToken: string;
  email: string;
  displayName?: string;
  savedAt: number;
  /**
   * Scopes Google actually granted at sign-in. Absent on sessions written by
   * earlier app versions, which are validated through a Drive probe instead.
   */
  scopes?: string[];
}

export type StorageItemType =
  | 'folder'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'archive'
  | 'shortcut'
  | 'file';

export interface StorageItem {
  id: string;
  name: string;
  mimeType: string;
  isDirectory: boolean;
  sizeBytes: number | null;
  formattedSize: string;
  createdAt: string;
  formattedCreatedAt: string;
  iconType: StorageItemType;
  isShortcut: boolean;
}

export interface ListDirectoryParams {
  folderId?: string;
  pageToken?: string;
  pageSize?: number;
  foldersOnly?: boolean;
}

export interface TreeNode {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  isExpanded: boolean;
  isLoading: boolean;
  hasLoadedChildren: boolean;
  isLeaf: boolean;
  childrenIds: string[];
  error?: string | null;
}

export type TreeStateMap = Record<string, TreeNode>;

export interface ListDirectoryResult {
  items: StorageItem[];
  nextPageToken: string | null;
  currentFolderId: string;
  parentFolderId?: string | null;
}

export interface FolderCrumb {
  id: string;
  name: string;
}

export interface FolderMetrics {
  folderCount: number;
  fileCount: number;
  totalSizeBytes: number;
  formattedTotalSize: string;
}

export type TransferStatus = 'queued' | 'downloading' | 'completed' | 'failed' | 'cancelled';

export interface DownloadTransferItem {
  id: string;
  driveItemId: string;
  name: string;
  isDirectory: boolean;
  iconType: StorageItemType;
  status: TransferStatus;
  transferredBytes: number;
  totalBytes: number | null;
  progressPercent: number;
  destinationPath: string;
  error?: string;
  warning?: string;
  startedAt?: number;
  /** Enqueue instant, used as creation-order key and ordering fallback (Spec 014 FR-8, FR-26). */
  createdAt?: number;
  /** Terminal Timestamp: set once when the entry completes, fails, or is cancelled (Spec 014 FR-8). */
  terminalAt?: number;
  exportMimeType?: string;
}

export type TransferDirection = 'download' | 'upload';

export interface UploadTransferItem {
  id: string;
  direction: 'upload';
  sourcePath: string;
  name: string;
  resolvedName: string;
  /** Original desired name captured at enqueue; retries re-resolve from it (FR-23). */
  originalName?: string;
  nameReservationId: string;
  size: number;
  transferredBytes: number;
  totalBytes: number | null;
  progressPercent: number;
  status: TransferStatus;
  destinationFolderId: string;
  destinationFolderName: string;
  error?: string;
  errorCategory?: import('./upload-helpers').UploadErrorCategory;
  startedAt?: number;
  createdAt?: number;
  terminalAt?: number;
}

export interface UploadStartParams {
  sourcePath: string;
  name: string;
  size: number;
  destinationFolderId: string;
  destinationFolderName: string;
}

export type UnsupportedFolderNoticeKind = 'mixed' | 'directories_only';

export interface FolderCreateParams {
  name: string;
  parentFolderId: string;
}

export interface FolderCreateResult {
  id: string;
  name: string;
}

export interface DownloadSettings {
  defaultDownloadPath: string;
  systemDefaultDownloadPath?: string;
}

export interface DownloadStartParams {
  driveItemId: string;
  name: string;
  isDirectory: boolean;
  iconType: StorageItemType;
  totalBytes?: number | null;
  exportMimeType?: string;
}

export interface WorkspaceExportOption {
  format: 'pdf' | 'docx' | 'xlsx' | 'pptx';
  extension: string;
  mimeType: string;
  labelKey: string;
}

export interface RemovedDownloadNotice {
  id: string;
  name: string;
  driveItemId: string;
}

