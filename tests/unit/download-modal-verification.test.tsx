import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DownloadQueueModal } from '../../src/renderer/src/components/transfer/DownloadQueueModal';
import { getTranslation } from '../../src/shared/i18n/translations';
import type { DownloadTransferItem, LanguageCode } from '../../src/shared/types';

const queueModalSource = readFileSync(
  resolve(__dirname, '../../src/renderer/src/components/transfer/DownloadQueueModal.tsx'),
  'utf-8'
);

/**
 * Rendered verification of the Download Queue Modal (Spec 014 US-1 / T5 / FR-13,
 * FR-24, NFR-5, NFR-7, EC-8, EC-15, EC-18).
 *
 * These tests deliberately render with `react-dom/server`: no DOM emulation,
 * no Testing Library, and no new dependency (NFR-7).
 */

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
  transferredBytes: 0,
  totalBytes: 1024,
  progressPercent: status === 'completed' ? 100 : 0,
  destinationPath: `/downloads/item-${id}.pdf`,
  createdAt: 1_000,
  ...extra
});

const noop = (): void => {};

const renderModal = (
  transfers: DownloadTransferItem[],
  language: LanguageCode
): string =>
  renderToStaticMarkup(
    <DownloadQueueModal
      isOpen
      transfers={transfers}
      onClose={noop}
      onCancel={noop}
      onRetry={noop}
      onOpenFolder={noop}
      onClearHistory={vi.fn()}
      language={language}
    />
  );

const extractClearButtonTag = (html: string): string => {
  const match = html.match(/<button[^>]*data-testid="download-queue-clear-btn"[^>]*>/);
  return match ? match[0] : '';
};

describe('Download Queue Modal Rendered Verification (Spec 014 US-1 / T5 / FR-13, FR-24, NFR-5, NFR-7, EC-8, EC-15, EC-18)', () => {
  const sectionTestIds = [
    'download-queue-section-transfers_section_active',
    'download-queue-section-transfers_section_failed',
    'download-queue-section-transfers_section_cancelled',
    'download-queue-section-transfers_section_completed'
  ];

  it('should render the localized empty state with a disabled Clear History action (FR-13, FR-22, EC-4, EC-21)', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const html = renderModal([], language);

      expect(html).toContain('data-testid="download-queue-empty"');
      expect(html).toContain(getTranslation(language, 'transfers_empty'));
      expect(html).toContain(getTranslation(language, 'transfers_modal_title'));
      expect(html).toContain(getTranslation(language, 'transfers_clear_history'));

      for (const testId of sectionTestIds) {
        expect(html).not.toContain(`data-testid="${testId}"`);
      }

      expect(extractClearButtonTag(html)).toContain('disabled');
    }
  });

  it('should render two separate rows after re-downloading the same item (FR-24, EC-18)', () => {
    const transfers = [
      makeItem('first', 'completed', {
        driveItemId: 'drive-shared',
        terminalAt: 1_700_000_000_000
      }),
      makeItem('second', 'completed', {
        driveItemId: 'drive-shared',
        terminalAt: 1_700_000_600_000
      })
    ];

    const html = renderModal(transfers, 'en');

    expect(html).toContain('data-testid="transfer-row-first"');
    expect(html).toContain('data-testid="transfer-row-second"');
    expect(html).toContain('data-testid="transfer-terminal-time-first"');
    expect(html).toContain('data-testid="transfer-terminal-time-second"');
    expect(html).toContain('transfer-row-first');
    expect(html).toContain('transfer-row-second');
    expect(html.match(/data-testid="transfer-row-/g) ?? []).toHaveLength(2);
  });

  it('should keep the section structure when the language changes (EC-8, NFR-5)', () => {
    const transfers = [
      makeItem('active', 'downloading', { createdAt: 10 }),
      makeItem('queued', 'queued', { createdAt: 11 }),
      makeItem('failed', 'failed', { terminalAt: 20, createdAt: 2 }),
      makeItem('completed', 'completed', { terminalAt: 30, createdAt: 3 })
    ];

    const english = renderModal(transfers, 'en');
    const spanish = renderModal(transfers, 'es');

    const sectionOrder = (html: string): string[] =>
      ['transfers_section_active', 'transfers_section_failed', 'transfers_section_cancelled', 'transfers_section_completed']
        .map((key) => ({ key, position: html.indexOf(`data-testid="download-queue-section-${key}"`) }))
        .filter((entry) => entry.position > -1)
        .sort((left, right) => left.position - right.position)
        .map((entry) => entry.key);

    expect(sectionOrder(english)).toEqual(sectionOrder(spanish));
    expect(sectionOrder(english)).toEqual([
      'transfers_section_active',
      'transfers_section_failed',
      'transfers_section_completed'
    ]);

    expect(english).toContain(getTranslation('en', 'transfers_section_active'));
    expect(spanish).toContain(getTranslation('es', 'transfers_section_active'));
    expect(english).toContain(getTranslation('en', 'transfers_status_completed'));
    expect(spanish).toContain(getTranslation('es', 'transfers_status_completed'));
    expect((english.match(/data-testid="transfer-row-/g) ?? []).length).toBe(
      (spanish.match(/data-testid="transfer-row-/g) ?? []).length
    );
  });

  it('should place every entry of a simultaneous multi-status update in its own section (EC-15, FR-3, FR-9)', () => {
    const transfers = [
      makeItem('completed', 'completed', { terminalAt: 50, createdAt: 5 }),
      makeItem('queued', 'queued', { createdAt: 2 }),
      makeItem('failed', 'failed', { terminalAt: 40, createdAt: 4 }),
      makeItem('cancelled', 'cancelled', { terminalAt: 30, createdAt: 3 }),
      makeItem('active', 'downloading', { createdAt: 1, progressPercent: 42 })
    ];

    const html = renderModal(transfers, 'en');

    for (const id of ['active', 'queued', 'failed', 'cancelled', 'completed']) {
      expect(html).toContain(`data-testid="transfer-row-${id}"`);
    }

    // The active section holds the downloading entry before the queued one (FR-4).
    const activeRow = html.indexOf('data-testid="transfer-row-active"');
    const queuedRow = html.indexOf('data-testid="transfer-row-queued"');
    expect(activeRow).toBeGreaterThan(-1);
    expect(queuedRow).toBeGreaterThan(activeRow);

    // Every populated section appears exactly once, in the canonical order (FR-3).
    const sectionPositions = sectionTestIds.map((testId) => html.indexOf(`data-testid="${testId}"`));
    expect(sectionPositions.every((position) => position > -1)).toBe(true);
    expect([...sectionPositions].sort((a, b) => a - b)).toEqual(sectionPositions);
    for (const testId of sectionTestIds) {
      expect(html.indexOf(`data-testid="${testId}"`)).toBe(
        html.lastIndexOf(`data-testid="${testId}"`)
      );
    }
  });

  it('should expose dialog semantics with a localized accessible name (FR-2, NFR-4, EC-29)', () => {
    for (const language of ['en', 'es'] as LanguageCode[]) {
      const html = renderModal([], language);
      const overlayTag =
        html.match(/<[a-z]+[^>]*data-testid="download-queue-modal-overlay"[^>]*>/)?.[0] ?? '';
      const dialogTag =
        html.match(/<[a-z]+[^>]*data-testid="download-queue-modal"[^>]*>/)?.[0] ?? '';

      expect(overlayTag).toContain('fixed');
      expect(overlayTag).toContain('inset-0');
      expect(dialogTag).toContain('role="dialog"');
      expect(dialogTag).toContain('aria-modal="true"');
      expect(dialogTag).toContain(
        `aria-label="${getTranslation(language, 'transfers_modal_title')}"`
      );
    }
  });

  it('should render its scrollable list while never writing the scroll offset (FR-9, NFR-2, EC-28)', () => {
    const html = renderModal(
      [makeItem('done', 'completed', { terminalAt: 1_700_000_000_000 })],
      'en'
    );

    expect(html).toMatch(/<div[^>]*class="[^"]*flex-1 min-h-0 overflow-y-auto[^"]*"[^>]*>/);
    expect(queueModalSource).not.toContain('scrollTop');
    expect(queueModalSource).not.toContain('scrollTo');
  });
});
