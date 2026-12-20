import React, { useReducer, useEffect, useCallback, useMemo, useRef, useState } from 'react';
import type {
  StorageItem,
  FolderCrumb,
  FolderMetrics,
  UnsupportedFolderNoticeKind
} from '../../../shared/types';
import {
  classifyDroppedEntries,
  type DroppedEntryDescriptor,
  type DroppedUploadFile
} from '../../../shared/upload-drop';
import { isUploadCompletionForFolder } from '../../../shared/transfer-types';
import {
  type ExplorerState,
  type ExplorerAction,
  initialExplorerState,
  explorerReducer,
  isAtRootDirectory,
  getCurrentFolder,
  getRowSelectionClasses,
  calculateFolderMetrics,
  formatStatusCounts,
  shouldTriggerScrollPagination
} from '../../../shared/explorer-helpers';

export type { ExplorerState, ExplorerAction, FolderCrumb, FolderMetrics };
export {
  initialExplorerState,
  explorerReducer,
  isAtRootDirectory,
  getCurrentFolder,
  getRowSelectionClasses,
  calculateFolderMetrics,
  formatStatusCounts,
  shouldTriggerScrollPagination
};

export interface UseDriveExplorerOptions {
  onRefreshQuota?: () => void;
}

export function useDriveExplorer(options?: UseDriveExplorerOptions) {
  const [state, dispatch] = useReducer(explorerReducer, initialExplorerState);
  const onRefreshQuotaRef = useRef(options?.onRefreshQuota);
  onRefreshQuotaRef.current = options?.onRefreshQuota;
  // Tracks the folder currently rendered so background reloads can discard a
  // response that arrives after the user navigated somewhere else.
  const activeFolderIdRef = useRef<string>(initialExplorerState.folderHistory[0].id);

  const currentFolder = getCurrentFolder(state.folderHistory);
  const currentFolderId = currentFolder.id;
  activeFolderIdRef.current = currentFolder.id;
  const [unsupportedFolderNotice, setUnsupportedFolderNotice] =
    useState<UnsupportedFolderNoticeKind | null>(null);
  const atRoot = isAtRootDirectory(state.folderHistory);
  const metrics = useMemo(
    () => calculateFolderMetrics(state.items),
    [state.items]
  );

  useEffect(() => {
    let isMounted = true;
    dispatch({ type: 'SET_LOADING', payload: true });

    async function loadDirectory() {
      if (!window.api?.storage?.listDirectory) {
        if (isMounted) {
          dispatch({ type: 'SET_LOADING', payload: false });
        }
        return;
      }

      const targetFolderId = currentFolder.id;
      const result = await window.api.storage.listDirectory({
        folderId: targetFolderId,
        pageSize: 50
      });

      if (isMounted) {
        if (result.success && result.data) {
          dispatch({
            type: 'SET_DIRECTORY_DATA',
            payload: {
              items: result.data.items,
              nextPageToken: result.data.nextPageToken
            },
            folderId: targetFolderId
          });
        } else {
          dispatch({
            type: 'SET_DIRECTORY_ERROR',
            payload: result.error?.message || 'Failed to load directory contents',
            folderId: targetFolderId
          });
        }
      }
    }

    loadDirectory();
    return () => {
      isMounted = false;
    };
  }, [currentFolder.id, state.refreshCounter]);

  // A newer navigation always clears a pending unsupported-folder notice (FR-52).
  useEffect(() => {
    setUnsupportedFolderNotice(null);
  }, [currentFolderId]);

  const dismissUnsupportedFolderNotice = useCallback((): void => {
    setUnsupportedFolderNotice(null);
  }, []);

  const enqueueFiles = useCallback(
    async (
      files: DroppedUploadFile[],
      destinationFolderId: string,
      destinationFolderName: string
    ): Promise<void> => {
      for (const file of files) {
        if (!window.api?.upload?.startUpload) {
          return;
        }
        await window.api.upload.startUpload({
          sourcePath: file.path,
          name: file.name,
          size: file.size,
          destinationFolderId,
          destinationFolderName
        });
      }
    },
    []
  );

  /**
   * Handles a native drop on the explorer (FR-3, FR-4, FR-51, FR-52).
   * The destination folder is captured synchronously before any await so
   * later navigation cannot change where the files are uploaded (FR-5, FR-6).
   */
  const handleDrop = useCallback(
    async (dataTransfer: DataTransfer | null): Promise<void> => {
      if (!dataTransfer) {
        return;
      }
      const descriptors: DroppedEntryDescriptor[] = [];
      const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];

      if (items.length > 0) {
        for (const item of items) {
          if (item.kind !== 'file') {
            descriptors.push({ kind: 'other' });
            continue;
          }
          const entry = item.webkitGetAsEntry?.();
          if (entry?.isDirectory) {
            descriptors.push({ kind: 'directory' });
            continue;
          }
          const file = item.getAsFile();
          if (!file) {
            descriptors.push({ kind: 'other' });
            continue;
          }
          const filePath = (file as File & { path?: string }).path || '';
          descriptors.push({
            kind: filePath ? 'file' : 'other',
            name: file.name,
            path: filePath,
            size: file.size
          });
        }
      } else if (dataTransfer.files) {
        for (const file of Array.from(dataTransfer.files)) {
          const filePath = (file as File & { path?: string }).path || '';
          descriptors.push({
            kind: filePath ? 'file' : 'other',
            name: file.name,
            path: filePath,
            size: file.size
          });
        }
      }

      const decision = classifyDroppedEntries(descriptors);
      if (decision.notice) {
        setUnsupportedFolderNotice(decision.notice);
      } else if (decision.clearNotice) {
        setUnsupportedFolderNotice(null);
      }
      if (decision.files.length === 0) {
        return;
      }

      const destinationFolderId = currentFolderId;
      const destinationFolderName = currentFolder.name;
      await enqueueFiles(decision.files, destinationFolderId, destinationFolderName);
    },
    [currentFolderId, currentFolder.name, enqueueFiles]
  );

  /**
   * Enqueues files chosen with the native files-only picker (FR-2, EC-7).
   * Cancelling the picker yields no files and creates no entry.
   */
  const handleFilesSelected = useCallback(
    async (fileList: ArrayLike<File> | null): Promise<void> => {
      if (!fileList || fileList.length === 0) {
        return;
      }
      const files: DroppedUploadFile[] = [];
      for (const file of Array.from(fileList)) {
        const filePath = (file as File & { path?: string }).path || '';
        if (filePath) {
          files.push({ name: file.name, path: filePath, size: file.size });
        }
      }
      if (files.length === 0) {
        return;
      }
      const destinationFolderId = currentFolderId;
      const destinationFolderName = currentFolder.name;
      await enqueueFiles(files, destinationFolderId, destinationFolderName);
    },
    [currentFolderId, currentFolder.name, enqueueFiles]
  );

  const loadMoreItems = useCallback(async () => {
    if (
      !state.nextPageToken ||
      state.isLoading ||
      state.isLoadingMore ||
      !window.api?.storage?.listDirectory
    ) {
      return;
    }

    const targetFolderId = currentFolder.id;
    dispatch({ type: 'SET_LOADING_MORE', payload: true });
    const result = await window.api.storage.listDirectory({
      folderId: targetFolderId,
      pageToken: state.nextPageToken,
      pageSize: 50
    });

    if (result.success && result.data) {
      dispatch({
        type: 'APPEND_DIRECTORY_PAGE',
        payload: {
          items: result.data.items,
          nextPageToken: result.data.nextPageToken
        },
        folderId: targetFolderId
      });
    } else {
      dispatch({
        type: 'SET_DIRECTORY_ERROR',
        payload: result.error?.message || 'Failed to load additional items',
        folderId: targetFolderId
      });
    }
  }, [
    currentFolder.id,
    state.nextPageToken,
    state.isLoading,
    state.isLoadingMore
  ]);

  const handleScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const target = event.currentTarget;
      if (
        shouldTriggerScrollPagination(
          target.scrollHeight,
          target.scrollTop,
          target.clientHeight,
          state.nextPageToken,
          state.isLoading,
          state.isLoadingMore
        )
      ) {
        loadMoreItems();
      }
    },
    [
      state.nextPageToken,
      state.isLoading,
      state.isLoadingMore,
      loadMoreItems
    ]
  );

  const selectItem = useCallback((id: string) => {
    dispatch({ type: 'SELECT_ITEM', payload: id });
  }, []);

  const openItem = useCallback((item: StorageItem) => {
    dispatch({ type: 'DOUBLE_CLICK_ITEM', payload: item });
  }, []);

  const navigateUp = useCallback(() => {
    dispatch({ type: 'NAVIGATE_UP' });
  }, []);

  const navigateToFolderStack = useCallback((stack: FolderCrumb[]) => {
    dispatch({ type: 'NAVIGATE_TO_FOLDER_STACK', payload: stack });
  }, []);

  const refreshDirectory = useCallback(() => {
    dispatch({ type: 'REFRESH_DIRECTORY' });
    if (onRefreshQuotaRef.current) {
      onRefreshQuotaRef.current();
    }
  }, []);

  const retryCurrentDirectory = useCallback(() => {
    dispatch({ type: 'RETRY_CURRENT_DIRECTORY' });
  }, []);

  /**
   * Silently re-fetches the active directory contents without resetting the
   * navigation stack, the folder tree cache, or the storage quota widget.
   * Used by background events (e.g. remote deletion detection) so the list
   * reflects the change in place without any visible flicker.
   */
  const reloadCurrentDirectory = useCallback(async (): Promise<void> => {
    if (!window.api?.storage?.listDirectory) {
      return;
    }
    const targetFolderId = currentFolder.id;
    try {
      const result = await window.api.storage.listDirectory({
        folderId: targetFolderId,
        pageSize: 50
      });
      // Drop the response if the user navigated away while it was in flight;
      // otherwise it would overwrite the newly opened folder's contents.
      if (activeFolderIdRef.current !== targetFolderId) {
        return;
      }
      if (result.success && result.data) {
        dispatch({
          type: 'SET_DIRECTORY_DATA',
          payload: {
            items: result.data.items,
            nextPageToken: result.data.nextPageToken
          },
          folderId: targetFolderId
        });
      }
    } catch {
      // Silent refresh: keep the currently rendered items on transient errors.
    }
  }, [currentFolder.id]);

  // FR-11: a completed upload refreshes the visible listing only when the
  // destination folder is the one currently displayed. The fresh listing call
  // also acts as the destination cache invalidation. Viewing another folder
  // stays untouched and shows the file the next time that folder is opened.
  const reloadCurrentDirectoryRef = useRef(reloadCurrentDirectory);
  reloadCurrentDirectoryRef.current = reloadCurrentDirectory;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.api?.upload?.onProgress) {
      return;
    }
    const unsubscribe = window.api.upload.onProgress((item) => {
      if (!isUploadCompletionForFolder(item, activeFolderIdRef.current)) {
        return;
      }
      void reloadCurrentDirectoryRef.current();
    });
    return () => {
      unsubscribe();
    };
  }, []);

  return {
    folderHistory: state.folderHistory,
    currentFolder,
    currentFolderId,
    unsupportedFolderNotice,
    dismissUnsupportedFolderNotice,
    handleDrop,
    handleFilesSelected,
    atRoot,
    items: state.items,
    selectedItemId: state.selectedItemId,
    isLoading: state.isLoading,
    isLoadingMore: state.isLoadingMore,
    nextPageToken: state.nextPageToken,
    errorMessage: state.errorMessage,
    refreshCounter: state.refreshCounter,
    metrics,
    selectItem,
    openItem,
    navigateUp,
    navigateToFolderStack,
    refreshDirectory,
    reloadCurrentDirectory,
    retryCurrentDirectory,
    loadMoreItems,
    handleScroll
  };
}
