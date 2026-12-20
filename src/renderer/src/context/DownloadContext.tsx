import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type {
  DownloadTransferItem,
  DownloadStartParams,
  DownloadSettings,
  LanguageCode,
  RemovedDownloadNotice,
  UploadTransferItem
} from '../../../shared/types';
import { upsertTransferItem, selectClearableTransferIds, removeTransfersByIds } from '../../../shared/download-helpers';
import { getTranslation } from '../../../shared/i18n/translations';

export interface DownloadContextType {
  transfers: DownloadTransferItem[];
  uploadTransfers: UploadTransferItem[];
  isQueueModalOpen: boolean;
  settings: DownloadSettings | null;
  isSettingsModalOpen: boolean;
  settingsError: string | null;
  remoteDeletedNotice: RemovedDownloadNotice[] | null;
  startDownload: (params: DownloadStartParams) => Promise<void>;
  cancelDownload: (transferId: string) => Promise<void>;
  retryDownload: (transferId: string) => Promise<void>;
  cancelUpload: (transferId: string) => Promise<void>;
  retryUpload: (transferId: string) => Promise<void>;
  clearFinishedUploads: () => Promise<void>;
  openContainingFolder: (filePath: string) => Promise<void>;
  clearHistory: () => void;
  setQueueModalOpen: (isOpen: boolean) => void;
  openQueueModal: () => void;
  closeQueueModal: () => void;
  openSettingsModal: () => void;
  closeSettingsModal: () => void;
  refreshSettings: () => Promise<void>;
  browseDownloadDirectory: () => Promise<void>;
  resetDownloadDirectory: () => Promise<void>;
  dismissRemoteDeletedNotice: () => void;
}

const defaultDownloadContext: DownloadContextType = {
  transfers: [],
  uploadTransfers: [],
  isQueueModalOpen: false,
  settings: null,
  isSettingsModalOpen: false,
  settingsError: null,
  remoteDeletedNotice: null,
  startDownload: async () => {},
  cancelDownload: async () => {},
  retryDownload: async () => {},
  cancelUpload: async () => {},
  retryUpload: async () => {},
  clearFinishedUploads: async () => {},
  openContainingFolder: async () => {},
  clearHistory: () => {},
  setQueueModalOpen: () => {},
  openQueueModal: () => {},
  closeQueueModal: () => {},
  openSettingsModal: () => {},
  closeSettingsModal: () => {},
  refreshSettings: async () => {},
  browseDownloadDirectory: async () => {},
  resetDownloadDirectory: async () => {},
  dismissRemoteDeletedNotice: () => {}
};

export const DownloadContext = createContext<DownloadContextType>(defaultDownloadContext);

export interface DownloadProviderProps {
  children: React.ReactNode;
  language?: LanguageCode;
}

/**
 * Global Download Transfers Context Provider (Spec 012 US-4, US-5 / FR-6, FR-7, EC-7).
 * Subscribes to Main Process IPC progress events and maintains immutable FIFO transfer state.
 */
export const DownloadProvider: React.FC<DownloadProviderProps> = ({
  children,
  language = 'en'
}) => {
  const [transfers, setTransfers] = useState<DownloadTransferItem[]>([]);
  const [uploadTransfers, setUploadTransfers] = useState<UploadTransferItem[]>([]);
  const [isQueueModalOpen, setIsQueueModalOpen] = useState(false);
  const [settings, setSettings] = useState<DownloadSettings | null>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [remoteDeletedNotice, setRemoteDeletedNotice] = useState<RemovedDownloadNotice[] | null>(null);
  // Transfers removed because their Drive item disappeared remotely. Late IPC
  // progress snapshots or an unresolved startDownload invoke must never re-add them.
  const removedTransferIdsRef = useRef<Set<string>>(new Set());

  const refreshSettings = useCallback(async (): Promise<void> => {
    if (!window.api?.download?.getSettings) {
      return;
    }
    try {
      const result = await window.api.download.getSettings();
      if (result.success && result.data) {
        setSettings(result.data);
        setSettingsError(null);
      } else if (result.error) {
        setSettingsError(result.error.message);
      }
    } catch (err) {
      setSettingsError((err as Error).message || 'Failed to read download settings');
    }
  }, []);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    if (!window.api?.download?.onProgress) {
      return;
    }

    const unsubscribe = window.api.download.onProgress((incoming: DownloadTransferItem) => {
      if (removedTransferIdsRef.current.has(incoming.id)) {
        return;
      }
      setTransfers((prev) => upsertTransferItem(prev, incoming));
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!window.api?.upload?.onProgress) {
      return;
    }

    const unsubscribe = window.api.upload.onProgress((incoming: UploadTransferItem) => {
      setUploadTransfers((prev) => upsertTransferItem(prev, incoming));
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!window.api?.download?.onRemoteDeleted) {
      return;
    }

    const unsubscribe = window.api.download.onRemoteDeleted((items: RemovedDownloadNotice[]) => {
      if (!items || items.length === 0) return;
      const removedIds = new Set(items.map((i) => i.id));
      removedIds.forEach((id) => removedTransferIdsRef.current.add(id));
      setTransfers((prev) => prev.filter((t) => !removedIds.has(t.id)));
      setRemoteDeletedNotice(items);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const dismissRemoteDeletedNotice = useCallback((): void => {
    setRemoteDeletedNotice(null);
  }, []);

  const startDownload = useCallback(async (params: DownloadStartParams): Promise<void> => {
    if (!window.api?.download?.startDownload) {
      return;
    }

    const result = await window.api.download.startDownload(params);
    if (result.success && result.data) {
      const initialItem = result.data;
      // The item may have been removed remotely before the invoke resolved.
      if (removedTransferIdsRef.current.has(initialItem.id)) {
        return;
      }
      setTransfers((prev) => {
        // Avoid overwriting newer progress events that may have arrived before invoke resolved
        if (prev.some((t) => t.id === initialItem.id)) {
          return prev;
        }
        return upsertTransferItem(prev, initialItem);
      });
    }
  }, []);

  const cancelDownload = useCallback(async (transferId: string): Promise<void> => {
    if (!window.api?.download?.cancelDownload) {
      return;
    }
    await window.api.download.cancelDownload(transferId);
  }, []);

  const retryDownload = useCallback(async (transferId: string): Promise<void> => {
    if (!window.api?.download?.retryDownload) {
      return;
    }
    await window.api.download.retryDownload(transferId);
  }, []);

  const cancelUpload = useCallback(async (transferId: string): Promise<void> => {
    if (!window.api?.upload?.cancelUpload) {
      return;
    }
    await window.api.upload.cancelUpload(transferId);
  }, []);

  const retryUpload = useCallback(async (transferId: string): Promise<void> => {
    if (!window.api?.upload?.retryUpload) {
      return;
    }
    await window.api.upload.retryUpload(transferId);
  }, []);

  const clearFinishedUploads = useCallback(async (): Promise<void> => {
    if (!window.api?.upload?.clearFinishedUploads) {
      return;
    }
    // Removal set fixed at activation: only entries terminal at this instant
    // leave renderer state after Main clears its queue (FR-24, EC-18).
    const removalIds = selectClearableTransferIds(uploadTransfers);
    await window.api.upload.clearFinishedUploads();
    if (removalIds.length > 0) {
      setUploadTransfers((prev) => removeTransfersByIds(prev, removalIds));
    }
  }, [uploadTransfers]);

  const openContainingFolder = useCallback(async (filePath: string): Promise<void> => {
    if (!window.api?.download?.openContainingFolder) {
      return;
    }
    await window.api.download.openContainingFolder(filePath);
  }, []);

  const clearHistory = useCallback((): void => {
    // FR-12 / EC-13: the removal set is fixed at activation, so an entry that
    // becomes terminal afterwards survives even if the updater runs later.
    const removalIds = selectClearableTransferIds(transfers);
    if (removalIds.length === 0) {
      return;
    }
    setTransfers((prev) => removeTransfersByIds(prev, removalIds));
  }, [transfers]);

  const openQueueModal = useCallback((): void => {
    setIsQueueModalOpen(true);
  }, []);

  const closeQueueModal = useCallback((): void => {
    setIsQueueModalOpen(false);
  }, []);

  const openSettingsModal = useCallback((): void => {
    setSettingsError(null);
    setIsSettingsModalOpen(true);
    void refreshSettings();
  }, [refreshSettings]);

  const closeSettingsModal = useCallback((): void => {
    setIsSettingsModalOpen(false);
    setSettingsError(null);
  }, []);

  const resolveSettingsErrorMessage = useCallback(
    (error: { code: string; message: string } | undefined, fallback: string): string => {
      if (error?.code === 'DESTINATION_UNAVAILABLE') {
        return getTranslation(language, 'settings_error_destination');
      }
      return error?.message || fallback;
    },
    [language]
  );

  const browseDownloadDirectory = useCallback(async (): Promise<void> => {
    if (!window.api?.download?.selectDownloadDirectory || !window.api?.download?.setSettings) {
      return;
    }
    try {
      const pickResult = await window.api.download.selectDownloadDirectory();
      if (!pickResult.success) {
        setSettingsError(pickResult.error?.message || 'Failed to select directory');
        return;
      }
      if (!pickResult.data) {
        return;
      }
      const saveResult = await window.api.download.setSettings({
        defaultDownloadPath: pickResult.data
      });
      if (!saveResult.success) {
        setSettingsError(
          resolveSettingsErrorMessage(saveResult.error, 'Failed to save download settings')
        );
        return;
      }
      await refreshSettings();
    } catch (err) {
      setSettingsError((err as Error).message || 'Failed to update download folder');
    }
  }, [refreshSettings, resolveSettingsErrorMessage]);

  const resetDownloadDirectory = useCallback(async (): Promise<void> => {
    if (!window.api?.download?.setSettings) {
      return;
    }
    try {
      const saveResult = await window.api.download.setSettings({
        defaultDownloadPath: settings?.systemDefaultDownloadPath || ''
      });
      if (!saveResult.success) {
        setSettingsError(
          resolveSettingsErrorMessage(saveResult.error, 'Failed to reset download folder')
        );
        return;
      }
      await refreshSettings();
    } catch (err) {
      setSettingsError((err as Error).message || 'Failed to reset download folder');
    }
  }, [refreshSettings, resolveSettingsErrorMessage, settings?.systemDefaultDownloadPath]);

  return (
    <DownloadContext.Provider
      value={{
        transfers,
        uploadTransfers,
        isQueueModalOpen,
        settings,
        isSettingsModalOpen,
        settingsError,
        startDownload,
        cancelDownload,
        retryDownload,
        cancelUpload,
        retryUpload,
        clearFinishedUploads,
        openContainingFolder,
        clearHistory,
        setQueueModalOpen: setIsQueueModalOpen,
        openQueueModal,
        closeQueueModal,
        openSettingsModal,
        closeSettingsModal,
        refreshSettings,
        browseDownloadDirectory,
        resetDownloadDirectory,
        remoteDeletedNotice,
        dismissRemoteDeletedNotice
      }}
    >
      {children}
    </DownloadContext.Provider>
  );
};

export function useDownloadContext(): DownloadContextType {
  return useContext(DownloadContext);
}
