import React, { useReducer, useEffect, useCallback, useMemo, useRef } from 'react';
import type { StorageItem, FolderCrumb, FolderMetrics } from '../../../shared/types';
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
  activeFolderIdRef.current = currentFolder.id;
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

  return {
    folderHistory: state.folderHistory,
    currentFolder,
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
