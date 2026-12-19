import React from 'react';
import { FolderPlus, Upload } from 'lucide-react';
import type { LanguageCode, ThemeMode } from '../../../../shared/types';
import { getTranslation } from '../../../../shared/i18n/translations';

export interface ExplorerActionsMenuProps {
  language?: LanguageCode;
  theme?: ThemeMode;
  disabled?: boolean;
  className?: string;
  onCreateFolder: () => void;
  onUploadFiles: () => void;
}

/**
 * Explorer Actions Menu replacing the old table column header and sitting in the
 * right corner of the breadcrumb row (Spec 016 US-1 / FR-1, FR-49, FR-50, NFR-4, NFR-5).
 */
export const ExplorerActionsMenu: React.FC<ExplorerActionsMenuProps> = ({
  language = 'en',
  theme = 'light',
  disabled = false,
  className = '',
  onCreateFolder,
  onUploadFiles
}) => {
  const isDark = theme === 'dark';
  const itemClasses = [
    'inline-flex items-center gap-1.5 px-2 h-7 rounded-[4px] border text-[11px] font-mono font-semibold uppercase tracking-wider',
    'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B44E8] dark:focus-visible:ring-[#3B66FF] focus-visible:ring-offset-1',
    'disabled:opacity-50 disabled:cursor-not-allowed',
    isDark
      ? 'border-[#2C323D] bg-[#181C23] text-[#F3F4F6] hover:border-[#3B66FF] hover:text-[#3B66FF]'
      : 'border-[#C9C6BD] bg-[#FFFFFF] text-[#111315] hover:border-[#1B44E8] hover:text-[#1B44E8]'
  ].join(' ');

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    event.preventDefault();
    const menu = event.currentTarget.closest('[role="menu"]');
    const items = Array.from(
      menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;
    const index = items.indexOf(event.currentTarget);
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (index + step + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  return (
    <div
      role="menu"
      data-testid="explorer-actions-menu"
      aria-label={getTranslation(language, 'explorer_action_upload_files')}
      className={`h-8 flex items-center gap-2 px-2 border-b border-[#C9C6BD] dark:border-[#2C323D] bg-[#F2F0EA] dark:bg-[#15181E] font-mono text-[11px] font-semibold uppercase tracking-wider shrink-0 overflow-hidden transition-colors ${className}`}
    >
      <button
        type="button"
        role="menuitem"
        data-testid="create-folder-btn"
        disabled={disabled}
        onClick={onCreateFolder}
        onKeyDown={handleKeyDown}
        className={itemClasses}
      >
        <FolderPlus className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">
          {getTranslation(language, 'explorer_action_create_folder')}
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        data-testid="upload-files-btn"
        disabled={disabled}
        onClick={onUploadFiles}
        onKeyDown={handleKeyDown}
        className={itemClasses}
      >
        <Upload className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">
          {getTranslation(language, 'explorer_action_upload_files')}
        </span>
      </button>
    </div>
  );
};
