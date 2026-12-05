import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { LanguageCode } from '../../../../shared/types';
import { getTechnicalIndexStrip } from '../../../../shared/theme';
import { getTranslation } from '../../../../shared/i18n/translations';

export interface CloseConfirmationModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  language?: LanguageCode;
}

/**
 * Confirms closing the window while downloads are in flight (Spec 012 US-12 / FR-17).
 * Cancelling keeps every transfer untouched; confirming cancels them before closing.
 */
export const CloseConfirmationModal: React.FC<CloseConfirmationModalProps> = ({
  isOpen,
  onConfirm,
  onCancel,
  language = 'en'
}) => {
  // Capture-phase Escape so an underlying Download Queue Modal stays open (EC-26).
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const strip = getTechnicalIndexStrip('close_confirm');

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="close-confirm-title"
      data-testid="close-confirm-overlay"
      onClick={onCancel}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200 select-none"
    >
      <div
        data-testid="close-confirm-modal"
        onClick={(event) => event.stopPropagation()}
        className="rounded-[6px] border border-[#C9C6BD] dark:border-[#2C323D] bg-[#FFFFFF] dark:bg-[#181C23] text-[#111315] dark:text-[#F3F4F6] max-w-sm w-full overflow-hidden shadow-2xl flex flex-col transition-colors"
      >
        <div className="h-8 px-4 bg-[#F2F0EA] dark:bg-[#15181E] border-b border-[#C9C6BD] dark:border-[#2C323D] flex items-center justify-between font-mono text-[10.5px] text-[#7C8087] dark:text-[#6B7280] tracking-wider select-none shrink-0">
          <span>{strip.leftLabel}</span>
          <span>{strip.rightLabel}</span>
        </div>

        <div className="p-6 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-[6px] border border-[rgba(217,93,30,0.25)] dark:border-[rgba(249,115,22,0.32)] bg-[rgba(217,93,30,0.08)] dark:bg-[rgba(249,115,22,0.14)] text-[#D95D1E] dark:text-[#F97316] flex items-center justify-center mb-4 shadow-xs">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <h3
            id="close-confirm-title"
            className="font-display text-base font-bold mb-1.5 text-[#111315] dark:text-[#F3F4F6]"
          >
            {getTranslation(language, 'close_confirm_title')}
          </h3>
          <p className="font-sans text-xs mb-6 leading-relaxed text-[#4A4E54] dark:text-[#9CA3AF]">
            {getTranslation(language, 'close_confirm_desc')}
          </p>

          <div className="flex items-center gap-3 w-full">
            <button
              type="button"
              data-testid="close-confirm-cancel-btn"
              onClick={onCancel}
              className="flex-1 px-4 py-2 text-xs font-semibold rounded-[4px] border border-[#C9C6BD] dark:border-[#2C323D] bg-[#FFFFFF] dark:bg-[#181C23] hover:bg-[#ECEAE3] dark:hover:bg-[#1E232C] text-[#111315] dark:text-[#F3F4F6] font-display transition-colors active:scale-[0.99] shadow-xs"
            >
              {getTranslation(language, 'close_confirm_cancel')}
            </button>
            <button
              type="button"
              data-testid="close-confirm-accept-btn"
              onClick={onConfirm}
              className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] dark:bg-[#EF4444] hover:bg-[#B91C1C] dark:hover:bg-[#DC2626] border border-[#DC2626] dark:border-[#EF4444] rounded-[4px] font-display transition-colors shadow-xs active:scale-[0.99]"
            >
              {getTranslation(language, 'close_confirm_accept')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
