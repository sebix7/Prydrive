import React, { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  UserProfile,
  StorageQuota,
  ThemeMode,
  RemovedDownloadNotice
} from '../../../../shared/types';
import { getTranslation } from '../../../../shared/i18n/translations';
import { useShellState } from '../../hooks/useShellState';
import { NavigationRail } from './NavigationRail';
import { DirectoryTreePanel } from '../tree/DirectoryTreePanel';
import { WorkspaceCanvas } from './WorkspaceCanvas';
import { MenuBar } from './MenuBar';
import { AboutModal } from './AboutModal';
import { TelemetrySidebar } from './TelemetrySidebar';
import { DriveExplorerProvider, useDriveExplorerContext } from '../../context/DriveExplorerContext';
import { DownloadProvider, useDownloadContext } from '../../context/DownloadContext';
import { DownloadQueueModal } from '../transfer/DownloadQueueModal';
import { DownloadSettingsModal } from '../settings/DownloadSettingsModal';

interface AppShellProps {
  userProfile: UserProfile | null;
  storageQuota: StorageQuota | null;
  isLoadingQuota?: boolean;
  quotaError?: string | null;
  language: 'en' | 'es';
  theme?: ThemeMode;
  onSetTheme?: (theme: ThemeMode) => void;
  onDisconnect: () => void;
  onSetLanguage: (lang: 'en' | 'es') => void;
  onRefreshQuota: () => void;
  renderMenuBar?: (props: {
    language: 'en' | 'es';
    userEmail: string;
    onDisconnectClick: () => void;
    onToggleSidebar: () => void;
    onOpenAbout: () => void;
    onOpenDownloadHistory?: () => void;
    onSetLanguage: (lang: 'en' | 'es') => void;
    theme?: ThemeMode;
    onSetTheme?: (theme: ThemeMode) => void;
    openMenu: string | null;
    menuBarRef: React.RefObject<HTMLDivElement>;
    dispatch: any;
  }) => React.ReactNode;
  renderNavigationRail?: (props: {
    activeNav: 'prydrive' | 'google-drive';
    onSelectNav: (nav: 'prydrive' | 'google-drive') => void;
    language: 'en' | 'es';
    theme?: ThemeMode;
    isTreeExpanded?: boolean;
    onToggleTree?: () => void;
  }) => React.ReactNode;
  renderTelemetrySidebar?: (props: {
    userEmail: string;
    storageQuota: StorageQuota | null;
    isLoadingQuota?: boolean;
    quotaError?: string | null;
    isExpanded: boolean;
    onToggle: () => void;
    onRefreshQuota: () => void;
    language: 'en' | 'es';
    theme?: ThemeMode;
  }) => React.ReactNode;
}

const AppShellContent: React.FC<AppShellProps> = ({
  userProfile,
  storageQuota,
  isLoadingQuota = false,
  quotaError = null,
  language,
  theme = 'dark',
  onSetTheme,
  onDisconnect,
  onSetLanguage,
  onRefreshQuota,
  renderMenuBar,
  renderNavigationRail,
  renderTelemetrySidebar
}) => {
  const {
    state,
    dispatch,
    menuBarRef,
    isCompactWidth,
    toggleRail,
    toggleTree,
    toggleSidebar
  } = useShellState();
  const { refreshDirectory, reloadCurrentDirectory, isLoading: isRefreshing } =
    useDriveExplorerContext();
  const {
    transfers,
    isQueueModalOpen,
    closeQueueModal,
    openQueueModal,
    cancelDownload,
    retryDownload,
    openContainingFolder,
    clearHistory,
    settings,
    isSettingsModalOpen,
    settingsError,
    openSettingsModal,
    closeSettingsModal,
    browseDownloadDirectory,
    resetDownloadDirectory,
    remoteDeletedNotice,
    dismissRemoteDeletedNotice
  } = useDownloadContext();
  const userEmail = userProfile?.email || 'user@example.com';
  const isDark = theme === 'dark';

  const lastHandledNoticeRef = useRef<RemovedDownloadNotice[] | null>(null);

  useEffect(() => {
    if (
      remoteDeletedNotice &&
      remoteDeletedNotice.length > 0 &&
      lastHandledNoticeRef.current !== remoteDeletedNotice
    ) {
      lastHandledNoticeRef.current = remoteDeletedNotice;
      // Reload the current folder in place. A full refreshDirectory() resets the
      // breadcrumb stack to root and invalidates the tree/quota, which caused the
      // visible tree + storage flicker and lost the user's current folder.
      void reloadCurrentDirectory();
    }
  }, [remoteDeletedNotice, reloadCurrentDirectory]);

  useEffect(() => {
    // Keep the notice visible while the queue modal is open so it is never
    // hidden behind the modal backdrop and auto-dismissed before being read.
    if (remoteDeletedNotice && remoteDeletedNotice.length > 0 && !isQueueModalOpen) {
      const timer = setTimeout(() => {
        dismissRemoteDeletedNotice();
      }, 6000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [remoteDeletedNotice, dismissRemoteDeletedNotice, isQueueModalOpen]);

  return (
    <div
      data-testid="app-shell-container"
      className={`flex flex-col w-full h-full overflow-hidden font-sans select-none transition-colors ${
        isDark ? 'bg-[#0D1117] text-slate-100' : 'bg-white text-slate-900'
      }`}
    >
      {/* Zone 1: Top Menu Bar */}
      {renderMenuBar ? (
        <div data-testid="shell-menu-bar-zone" className="h-10 border-b border-[#C9C6BD] dark:border-[#2C323D] bg-[#F2F0EA] dark:bg-[#15181E] flex items-center px-3 z-30 shrink-0">
          {renderMenuBar({
            language,
            userEmail,
            onDisconnectClick: onDisconnect,
            onToggleSidebar: toggleSidebar,
            onOpenAbout: () => dispatch({ type: 'OPEN_ABOUT_MODAL' }),
            onOpenDownloadHistory: openQueueModal,
            onSetLanguage,
            theme,
            onSetTheme,
            openMenu: state.openMenu,
            menuBarRef,
            dispatch
          })}
        </div>
      ) : (
        <MenuBar
          language={language}
          userEmail={userEmail}
          openMenu={state.openMenu}
          menuBarRef={menuBarRef}
          onToggleMenu={(menu) => dispatch({ type: 'OPEN_MENU', payload: menu })}
          onCloseMenus={() => dispatch({ type: 'CLOSE_MENUS' })}
          onDisconnectClick={onDisconnect}
          onToggleSidebar={toggleSidebar}
          onOpenSettings={openSettingsModal}
          onOpenDownloadHistory={openQueueModal}
          onOpenAbout={() => dispatch({ type: 'OPEN_ABOUT_MODAL' })}
          onSetLanguage={onSetLanguage}
          theme={theme}
          onSetTheme={onSetTheme}
          isSidebarExpanded={state.isSidebarExpanded}
          isTreeExpanded={state.isTreeExpanded}
          onToggleTree={toggleTree}
          isCompactWidth={isCompactWidth}
          isRailExpanded={state.isRailExpanded}
          onToggleRail={toggleRail}
          onRefresh={refreshDirectory}
          isRefreshing={isRefreshing}
        />
      )}

      {/* Remote Deletion Notification Banner (Spec 012 US-11 / FR-16.3) */}
      {remoteDeletedNotice && remoteDeletedNotice.length > 0 && (
        <div
          data-testid="remote-deletion-banner"
          role="status"
          className="border-b border-[#D95D1E] dark:border-[#F97316] bg-[rgba(217,93,30,0.08)] dark:bg-[rgba(249,115,22,0.14)] text-[#111315] dark:text-[#F3F4F6] px-3 py-2 flex items-center justify-between text-xs font-mono select-none z-20 shrink-0 animate-in fade-in duration-150"
        >
          <div className="flex items-center gap-2 overflow-hidden mr-2">
            <AlertTriangle className="w-4 h-4 text-[#D95D1E] dark:text-[#F97316] shrink-0" />
            <span className="truncate">
              {remoteDeletedNotice.length === 1
                ? getTranslation(language, 'transfer_deleted_remote_single', {
                    name: remoteDeletedNotice[0].name
                  })
                : getTranslation(language, 'transfer_deleted_remote_multiple', {
                    count: remoteDeletedNotice.length
                  })}
            </span>
          </div>
          <button
            type="button"
            data-testid="dismiss-remote-notice-btn"
            onClick={dismissRemoteDeletedNotice}
            aria-label={getTranslation(language, 'transfer_notice_dismiss')}
            className="px-2 py-0.5 rounded-[4px] border border-[#D95D1E] dark:border-[#F97316] text-[#D95D1E] dark:text-[#F97316] hover:bg-[#D95D1E] hover:text-white dark:hover:bg-[#F97316] dark:hover:text-[#111315] font-mono text-[11px] font-semibold transition-colors uppercase cursor-pointer shrink-0"
          >
            [{getTranslation(language, 'transfer_notice_dismiss')}]
          </button>
        </div>
      )}

      {/* Main Workspace Body: Left Rail + Center Canvas + Right Sidebar */}
      <div
        className="flex flex-1 overflow-hidden relative"
        onScroll={(e) => {
          if (e.currentTarget.scrollLeft !== 0) {
            e.currentTarget.scrollLeft = 0;
          }
        }}
      >
          {/* Zone 2: Left Navigation Rail */}
          {renderNavigationRail ? (
            renderNavigationRail({
              activeNav: state.activeNav,
              onSelectNav: (nav) => dispatch({ type: 'SET_ACTIVE_NAV', payload: nav }),
              language,
              theme,
              isTreeExpanded: state.isTreeExpanded,
              onToggleTree: toggleTree
            })
          ) : (
            <NavigationRail
              activeNav={state.activeNav}
              onSelectNav={(nav) => dispatch({ type: 'SET_ACTIVE_NAV', payload: nav })}
              language={language}
              theme={theme}
              isTreeExpanded={state.isTreeExpanded}
              onToggleTree={toggleTree}
              isRailExpanded={state.isRailExpanded}
              isCompactWidth={isCompactWidth}
              isOverlay={isCompactWidth}
            />
          )}

          {/* Directory Tree Navigation Panel (Spec 007 US-1, Overlay in compact mode per Spec 009 FR-8) */}
          <DirectoryTreePanel
            isExpanded={state.isTreeExpanded}
            theme={theme}
            language={language}
            isOverlay={isCompactWidth}
          />

          {/* Zone 3: Central Workspace Canvas */}
          <WorkspaceCanvas
            activeNav={state.activeNav}
            language={language}
            theme={theme}
            isCompactWidth={isCompactWidth}
            onSelectNav={(nav) => dispatch({ type: 'SET_ACTIVE_NAV', payload: nav })}
          />

          {/* Zone 4: Right Telemetry Sidebar (Overlay in compact mode per Spec 009 FR-8, FR-11) */}
          {renderTelemetrySidebar ? (
            renderTelemetrySidebar({
              userEmail,
              storageQuota,
              isLoadingQuota,
              quotaError,
              isExpanded: state.isSidebarExpanded,
              onToggle: toggleSidebar,
              onRefreshQuota,
              language,
              theme
            })
          ) : (
            <TelemetrySidebar
              userEmail={userEmail}
              storageQuota={storageQuota}
              isLoadingQuota={isLoadingQuota}
              quotaError={quotaError}
              isExpanded={state.isSidebarExpanded}
              onToggle={toggleSidebar}
              onRefreshQuota={onRefreshQuota}
              onDisconnect={onDisconnect}
              language={language}
              theme={theme}
              isOverlay={isCompactWidth}
              isCompactWidth={isCompactWidth}
            />
          )}
        </div>

      {/* About Modal (FR-6 / Help) */}
      <AboutModal
        isOpen={state.isAboutModalOpen}
        onClose={() => dispatch({ type: 'CLOSE_ABOUT_MODAL' })}
        language={language}
        theme={theme}
      />

      {/* Centered Download Queue Modal (Spec 012 US-5 / FR-7, FR-8, FR-9) */}
      <DownloadQueueModal
        isOpen={isQueueModalOpen}
        transfers={transfers}
        onClose={closeQueueModal}
        onCancel={(transferId) => {
          void cancelDownload(transferId);
        }}
        onRetry={(transferId) => {
          void retryDownload(transferId);
        }}
        onOpenFolder={(filePath) => {
          void openContainingFolder(filePath);
        }}
        onClearHistory={clearHistory}
        remoteDeletedNotice={remoteDeletedNotice}
        onDismissRemoteNotice={dismissRemoteDeletedNotice}
        language={language}
        theme={theme}
      />

      {/* Centered Download Settings Modal (Spec 012 US-6 / FR-10, EC-11) */}
      <DownloadSettingsModal
        isOpen={isSettingsModalOpen}
        settings={settings}
        errorMessage={settingsError}
        onBrowse={() => {
          void browseDownloadDirectory();
        }}
        onReset={() => {
          void resetDownloadDirectory();
        }}
        onClose={closeSettingsModal}
        language={language}
        theme={theme}
      />
    </div>
  );
};

export const AppShell: React.FC<AppShellProps> = (props) => {
  const { onRefreshQuota } = props;
  return (
    <DriveExplorerProvider onRefreshQuota={onRefreshQuota}>
      <DownloadProvider language={props.language}>
        <AppShellContent {...props} />
      </DownloadProvider>
    </DriveExplorerProvider>
  );
};
