import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-channels';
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

export const api = {
  app: {
    onCloseRequested: (callback: () => void): (() => void) => {
      const listener = (): void => {
        callback();
      };
      ipcRenderer.on(IPC_CHANNELS.APP_CLOSE_REQUESTED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.APP_CLOSE_REQUESTED, listener);
      };
    },
    confirmClose: (): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.APP_CLOSE_CONFIRM);
    },
    cancelClose: (): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.APP_CLOSE_CANCEL);
    }
  },
  auth: {
    initiateLogin: (): Promise<IpcResult<UserProfile>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.AUTH_INITIATE);
    },
    cancelLogin: (): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.AUTH_CANCEL);
    },
    restoreSession: (): Promise<IpcResult<{ profile?: UserProfile; state: AuthState }>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    },
    disconnect: (): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.AUTH_DISCONNECT);
    }
  },
  storage: {
    getQuota: (): Promise<IpcResult<StorageQuota>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.STORAGE_GET_QUOTA);
    },
    listDirectory: (params?: ListDirectoryParams): Promise<IpcResult<ListDirectoryResult>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.STORAGE_LIST_DIRECTORY, params);
    }
  },
  upload: {
    startUpload: (params: UploadStartParams): Promise<IpcResult<UploadTransferItem>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.UPLOAD_START, params);
    },
    cancelUpload: (transferId: string): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.UPLOAD_CANCEL, transferId);
    },
    retryUpload: (transferId: string): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.UPLOAD_RETRY, transferId);
    },
    clearFinishedUploads: (): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.UPLOAD_CLEAR_FINISHED);
    },
    onProgress: (callback: (item: UploadTransferItem) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, item: UploadTransferItem): void => {
        callback(item);
      };
      ipcRenderer.on(IPC_CHANNELS.UPLOAD_PROGRESS_EVENT, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.UPLOAD_PROGRESS_EVENT, listener);
      };
    }
  },
  download: {
    startDownload: (params: DownloadStartParams): Promise<IpcResult<DownloadTransferItem>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_START, params);
    },
    cancelDownload: (transferId: string): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_CANCEL, transferId);
    },
    retryDownload: (transferId: string): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_RETRY, transferId);
    },
    openContainingFolder: (filePath: string): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_OPEN_FOLDER, filePath);
    },
    getSettings: (): Promise<IpcResult<DownloadSettings>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_GET_SETTINGS);
    },
    setSettings: (settings: DownloadSettings): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_SET_SETTINGS, settings);
    },
    selectDownloadDirectory: (): Promise<IpcResult<string | null>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_SELECT_DIRECTORY);
    },
    onProgress: (callback: (item: DownloadTransferItem) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, item: DownloadTransferItem): void => {
        callback(item);
      };
      ipcRenderer.on(IPC_CHANNELS.DOWNLOAD_PROGRESS_EVENT, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.DOWNLOAD_PROGRESS_EVENT, listener);
      };
    },
    verifyInFlightDownloads: (): Promise<IpcResult<void>> => {
      return ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_VERIFY_IN_FLIGHT);
    },
    onRemoteDeleted: (callback: (items: RemovedDownloadNotice[]) => void): (() => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        items: RemovedDownloadNotice[]
      ): void => {
        callback(items);
      };
      ipcRenderer.on(IPC_CHANNELS.DOWNLOAD_REMOTE_DELETED_EVENT, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.DOWNLOAD_REMOTE_DELETED_EVENT, listener);
      };
    }
  }
};

contextBridge.exposeInMainWorld('api', api);
