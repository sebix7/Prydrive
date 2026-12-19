import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { LanguageCode, ThemeMode, UnsupportedFolderNoticeKind } from '../../../../shared/types';
import { getTranslation } from '../../../../shared/i18n/translations';

export interface UnsupportedFolderNoticeProps {
  kind: UnsupportedFolderNoticeKind;
  language?: LanguageCode;
  theme?: ThemeMode;
  onDismiss: () => void;
}

/**
 * Dismissible inline Unsupported-Folder Notice rendered directly below the
 * breadcrumb row at the top of the explorer content area
 * (Spec 016 FR-4, FR-51, FR-52, NFR-5, NFR-6).
 */
export const UnsupportedFolderNotice: React.FC<UnsupportedFolderNoticeProps> = ({
  kind,
  language = 'en',
  theme = 'light',
  onDismiss
}) => {
  const isDark = theme === 'dark';
  const messageKey =
    kind === 'mixed' ? 'upload_notice_mixed' : 'upload_notice_directories_only';

  return (
    <div
      role="status"
      data-testid="unsupported-folder-notice"
      className={[
        'flex items-center justify-between gap-2 px-3 py-1.5 border-b text-xs font-mono shrink-0',
        isDark
          ? 'border-[#F97316] bg-[rgba(249,115,22,0.14)] text-[#F3F4F6]'
          : 'border-[#D95D1E] bg-[rgba(217,93,30,0.08)] text-[#111315]'
      ].join(' ')}
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertTriangle
          className={`w-3.5 h-3.5 shrink-0 ${
            isDark ? 'text-[#F97316]' : 'text-[#D95D1E]'
          }`}
        />
        <span className="truncate">{getTranslation(language, messageKey)}</span>
      </div>
      <button
        type="button"
        data-testid="unsupported-folder-notice-dismiss"
        onClick={onDismiss}
        className={[
          'px-2 py-0.5 rounded-[4px] border font-mono text-[11px] font-semibold uppercase cursor-pointer shrink-0',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B44E8] dark:focus-visible:ring-[#3B66FF]',
          isDark
            ? 'border-[#F97316] text-[#F97316] hover:bg-[#F97316] hover:text-[#111315]'
            : 'border-[#D95D1E] text-[#D95D1E] hover:bg-[#D95D1E] hover:text-white'
        ].join(' ')}
      >
        [{getTranslation(language, 'transfer_notice_dismiss')}]
      </button>
    </div>
  );
};
