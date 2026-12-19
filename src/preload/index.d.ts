import type {
  IpcResult,
  UserProfile,
  AuthState,
  StorageQuota,
  ListDirectoryParams,
  ListDirectoryResult,
  DownloadStartParams,
  DownloadTransferItem,
  DownloadSettings,
  RemovedDownloadNotice,
  UploadStartParams,
  UploadTransferItem
} from '../shared/types';

export interface ElectronApi {
  app: {
    onCloseRequested: (callback: () => void) => () => void;
    confirmClose: () => Promise<IpcResult<void>>;
    cancelClose: () => Promise<IpcResult<void>>;
  };
  auth: {
    initiateLogin: () => Promise<IpcResult<UserProfile>>;
    cancelLogin: () => Promise<IpcResult<void>>;
    restoreSession: () => Promise<IpcResult<{ profile?: UserProfile; state: AuthState }>>;
    disconnect: () => Promise<IpcResult<void>>;
  };
  storage: {
    getQuota: () => Promise<IpcResult<StorageQuota>>;
    listDirectory: (params?: ListDirectoryParams) => Promise<IpcResult<ListDirectoryResult>>;
  };
  upload: {
    startUpload: (params: UploadStartParams) => Promise<IpcResult<UploadTransferItem>>;
    cancelUpload: (transferId: string) => Promise<IpcResult<void>>;
    retryUpload: (transferId: string) => Promise<IpcResult<void>>;
    clearFinishedUploads: () => Promise<IpcResult<void>>;
    onProgress: (callback: (item: UploadTransferItem) => void) => () => void;
  };
  download: {
    startDownload: (params: DownloadStartParams) => Promise<IpcResult<DownloadTransferItem>>;
    cancelDownload: (transferId: string) => Promise<IpcResult<void>>;
    retryDownload: (transferId: string) => Promise<IpcResult<void>>;
    openContainingFolder: (filePath: string) => Promise<IpcResult<void>>;
    getSettings: () => Promise<IpcResult<DownloadSettings>>;
    setSettings: (settings: DownloadSettings) => Promise<IpcResult<void>>;
    selectDownloadDirectory: () => Promise<IpcResult<string | null>>;
    onProgress: (callback: (item: DownloadTransferItem) => void) => () => void;
    verifyInFlightDownloads: () => Promise<IpcResult<void>>;
    onRemoteDeleted: (callback: (items: RemovedDownloadNotice[]) => void) => () => void;
  };
}

declare global {
  interface Window {
    api: ElectronApi;
  }
}
