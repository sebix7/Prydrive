import React, { useState, useEffect, useMemo } from 'react';
import { ArrowDown, ArrowUp, Check, AlertCircle } from 'lucide-react';
import type {
  DownloadTransferItem,
  LanguageCode,
  ThemeMode,
  UploadTransferItem
} from '../../../../shared/types';
import {
  getTransferQueueSummary,
  hasInFlightTransfers
} from '../../../../shared/download-helpers';
import { buildSharedInFlightSequence } from '../../../../shared/transfer-types';
import { getTranslation } from '../../../../shared/i18n/translations';
import { GoogleDriveLogo } from '../ui/GoogleDriveLogo';

export interface FloatingTransferTriggerProps {
  transfers: DownloadTransferItem[];
  uploads?: UploadTransferItem[];
  onClick?: () => void;
  language?: LanguageCode;
  theme?: ThemeMode;
}

/**
 * Floating Transfer Trigger & Hover Progress Pill (Spec 012 US-4 / T4 / FR-6, NFR-1, EC-7;
 * visibility redefined by Spec 014 US-2 / T2 / FR-17, FR-18, FR-19, FR-20;
 * extended for uploads and shared queue positions by Spec 016 T3 / US-2 / FR-14, FR-15, FR-53).
 * Anchored at bottom-3 right-3 inside the FileExplorer canvas.
 * Renders as a 40px x 40px card at rest and expands smoothly to the left to 260px on hover.
 * Visibility is derived from the current transfer statuses on every render, so the widget
 * disappears in the same update that empties the Active Group and needs no timer (NFR-6).
 */
export const FloatingTransferTrigger: React.FC<FloatingTransferTriggerProps> = ({
  transfers,
  uploads = [],
  onClick,
  language = 'en'
}) => {
  const [isHovered, setIsHovered] = useState(false);

  // Shared FIFO sequence across downloads and uploads (FR-53, FR-64, EC-69, EC-70).
  const combinedInFlight = useMemo(
    () => buildSharedInFlightSequence(transfers, uploads),
    [transfers, uploads]
  );
  const summary = useMemo(
    () => getTransferQueueSummary(combinedInFlight),
    [combinedInFlight]
  );
  const { activeTransfer, currentIndex, totalCount, hasInFlight } = summary;

  const isVisible = hasInFlightTransfers(transfers) || hasInFlightTransfers(uploads);

  // Keep a reappearing widget in its resting presentation (FR-19, EC-11).
  useEffect(() => {
    if (!isVisible && isHovered) {
      setIsHovered(false);
    }
  }, [isVisible, isHovered]);

  if (!isVisible || !activeTransfer) {
    return null;
  }

  const isUpload = activeTransfer.direction === 'upload';
  const progressPercent = activeTransfer.progressPercent;
  const isCompletedState = !hasInFlight && activeTransfer.status === 'completed';
  const isFailedState = !hasInFlight && activeTransfer.status === 'failed';
  const activeLabel = getTranslation(
    language,
    isUpload ? 'transfer_floating_active_upload' : 'transfer_floating_active'
  );
  const isQueuedOnly = activeTransfer.status === 'queued';
  const queueLabel =
    totalCount > 0
      ? isQueuedOnly
        ? getTranslation(language, 'transfer_waiting_count', { count: totalCount })
        : getTranslation(language, 'transfer_queue_count', {
            current: currentIndex,
            total: totalCount
          })
      : '';

  return (
    <button
      type="button"
      data-testid="floating-transfer-trigger"
      data-direction={activeTransfer.direction}
      data-expanded={isHovered ? 'true' : 'false'}
      aria-label={activeLabel}
      title={isFailedState && activeTransfer.error ? activeTransfer.error : activeLabel}
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
      className={`absolute bottom-3 right-3 z-30 h-10 ${
        isHovered ? 'w-[260px]' : 'w-10'
      } rounded-[6px] border border-[#C9C6BD] dark:border-[#2C323D] bg-[#FFFFFF] dark:bg-[#181C23] hover:border-[#1B44E8] dark:hover:border-[#3B66FF] shadow-md flex items-center overflow-hidden transition-all duration-200 ease-out cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#1B44E8] dark:focus-visible:ring-[#3B66FF] text-left`}
    >
      {/* Left 40px Icon Tile: Google Drive Emblem + Direction Indicator Badge */}
      <div className="w-10 h-10 shrink-0 flex items-center justify-center relative">
        <GoogleDriveLogo className="w-5 h-5" />
        <span
          data-testid="floating-transfer-badge"
          className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full flex items-center justify-center text-white shadow-xs ring-1 ring-[#FFFFFF] dark:ring-[#181C23] ${
            isFailedState
              ? 'bg-[#DC2626] dark:bg-[#EF4444]'
              : isCompletedState
                ? 'bg-[#0D8A52] dark:bg-[#10B981]'
                : isUpload
                  ? 'bg-[#7C3AED] dark:bg-[#8B5CF6]'
                  : 'bg-[#1B44E8] dark:bg-[#3B66FF]'
          }`}
        >
          {isFailedState ? (
            <AlertCircle className="w-2.5 h-2.5 stroke-[2.75]" />
          ) : isCompletedState ? (
            <Check className="w-2.5 h-2.5 stroke-[2.75]" />
          ) : isUpload ? (
            <ArrowUp className="w-2.5 h-2.5 stroke-[2.75]" />
          ) : (
            <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
          )}
        </span>
      </div>

      {/* Expanded Horizontal Transfer Pill Content (260px total width) (FR-6.2) */}
      <div
        className={`flex-1 min-w-0 pr-3 flex flex-col justify-center gap-1 transition-opacity duration-150 ${
          isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Upper Row: Active Filename + Queue Index + Percentage */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span
            data-testid="floating-transfer-filename"
            className="flex-1 min-w-0 truncate font-sans font-medium text-[11px] text-[#111315] dark:text-[#F3F4F6]"
          >
            {activeTransfer.name}
          </span>
          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
            {queueLabel && (
              <span
                data-testid="floating-transfer-queue-count"
                className="text-[#7C8087] dark:text-[#6B7280]"
              >
                {queueLabel}
              </span>
            )}
            <span
              data-testid="floating-transfer-percent"
              className={`font-semibold ${
                isFailedState
                  ? 'text-[#DC2626] dark:text-[#EF4444]'
                  : isCompletedState
                    ? 'text-[#0D8A52] dark:text-[#10B981]'
                    : isUpload
                      ? 'text-[#7C3AED] dark:text-[#8B5CF6]'
                      : 'text-[#1B44E8] dark:text-[#3B66FF]'
              }`}
            >
              {isFailedState ? 'ERR' : `${progressPercent}%`}
            </span>
          </div>
        </div>

        {/* Lower Row: Animated Progress Bar */}
        <div className="h-1 w-full bg-[#ECEAE3] dark:bg-[#2C323D] rounded-full overflow-hidden">
          <div
            data-testid="floating-transfer-progress-bar"
            className={`h-full transition-all duration-200 ${
              isFailedState
                ? 'bg-[#DC2626] dark:bg-[#EF4444]'
                : isCompletedState
                  ? 'bg-[#0D8A52] dark:bg-[#10B981]'
                  : isUpload
                    ? 'bg-[#7C3AED] dark:bg-[#8B5CF6]'
                    : 'bg-[#1B44E8] dark:bg-[#3B66FF]'
            }`}
            style={{ width: `${isFailedState ? 100 : progressPercent}%` }}
          />
        </div>
      </div>
    </button>
  );
};
