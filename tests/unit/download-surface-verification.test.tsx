import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MenuBar } from '../../src/renderer/src/components/shell/MenuBar';
import { FloatingTransferTrigger } from '../../src/renderer/src/components/transfer/FloatingTransferTrigger';
import { getTranslation } from '../../src/shared/i18n/translations';
import type { DownloadTransferItem, LanguageCode } from '../../src/shared/types';

/**
 * Rendered verification of the Download History entry point and the floating
 * transfer widget presentations (Spec 014 US-1 / T6 / FR-1, FR-15, FR-17,
 * FR-20, NFR-4, NFR-6, NFR-7, EC-22).
 *
 * These tests deliberately render with `react-dom/server`: no DOM emulation,
 * no Testing Library, and no new dependency (NFR-7).
 */

const noop = (): void => {};

const makeItem = (
  id: string,
  status: DownloadTransferItem['status'],
  extra: Partial<DownloadTransferItem> = {}
): DownloadTransferItem => ({
  id,
  driveItemId: `drive-${id}`,
  name: `item-${id}.pdf`,
  isDirectory: false,
  iconType: 'pdf',
  status,
  transferredBytes: 256,
  totalBytes: 1024,
  progressPercent: 40,
  destinationPath: `/downloads/item-${id}.pdf`,
  createdAt: 1_000,
  ...extra
});

const renderMenuBar = (language: LanguageCode): string =>
  renderToStaticMarkup(
    <MenuBar
      language={language}
      userEmail="user@example.com"
      onDisconnectClick={noop}
      onOpenSettings={noop}
      onOpenDownloadHistory={noop}
      onOpenAbout={noop}
      onSetLanguage={noop}
    />
  );

describe('Download Surface Rendered Verification (Spec 014 US-1 / T6 / FR-1, FR-15, FR-17, FR-20, NFR-4, NFR-6, NFR-7, EC-22)', () => {
  it('should render the Download History action between Settings and About with no transfer input (FR-1, NFR-4, EC-22)', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const html = renderMenuBar(language);
      const buttonTag =
        html.match(/<button[^>]*data-testid="download-history-btn"[^>]*>/)?.[0] ?? '';

      expect(buttonTag).not.toBe('');
      expect(buttonTag).toContain(
        `aria-label="${getTranslation(language, 'menu_download_history')}"`
      );

      const settingsPos = html.indexOf('data-testid="settings-btn"');
      const historyPos = html.indexOf('data-testid="download-history-btn"');
      const aboutPos = html.indexOf('data-testid="about-btn"');

      expect(settingsPos).toBeGreaterThan(-1);
      expect(historyPos).toBeGreaterThan(settingsPos);
      expect(aboutPos).toBeGreaterThan(historyPos);
    }
  });

  it('should render the floating widget resting with an active entry and nothing without one (FR-15, FR-17, FR-20, NFR-6, EC-22)', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const active = renderToStaticMarkup(
        <FloatingTransferTrigger
          transfers={[makeItem('active', 'downloading')]}
          language={language}
        />
      );
      const triggerTag =
        active.match(/<button[^>]*data-testid="floating-transfer-trigger"[^>]*>/)?.[0] ?? '';

      expect(triggerTag).not.toBe('');
      expect(triggerTag).toContain('data-expanded="false"');
      expect(triggerTag).toContain('bottom-3 right-3');
      expect(triggerTag).toContain('h-10');
      expect(triggerTag).toContain('w-10');
      expect(triggerTag).toContain(
        `aria-label="${getTranslation(language, 'transfer_floating_active')}"`
      );
    }

    const empty = renderToStaticMarkup(<FloatingTransferTrigger transfers={[]} language="en" />);
    expect(empty).toBe('');

    const terminalOnly = renderToStaticMarkup(
      <FloatingTransferTrigger
        transfers={[
          makeItem('done', 'completed', { terminalAt: 2_000 }),
          makeItem('broken', 'failed', { terminalAt: 1_500 })
        ]}
        language="en"
      />
    );
    expect(terminalOnly).toBe('');
  });
});
