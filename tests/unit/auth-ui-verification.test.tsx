import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WelcomeScreen } from '../../src/renderer/src/components/auth/WelcomeScreen';
import { AwaitingAuthModal } from '../../src/renderer/src/components/auth/AwaitingAuthModal';
import { QuotaBar } from '../../src/renderer/src/components/storage/QuotaBar';
import { getTranslation } from '../../src/shared/i18n/translations';
import type { StorageQuota } from '../../src/shared/types';

/**
 * Static component verification for the authentication UI states (Spec 001 US-8 / T8).
 *
 * These tests deliberately render with `react-dom/server`: no DOM emulation,
 * no Electron IPC, no session file, and no network access (FR-21, NFR-4, EC-11).
 */

const loadedQuota: StorageQuota = {
  usedBytes: 5 * 1024 ** 3,
  totalBytes: 15 * 1024 ** 3,
  formattedUsed: '5 GB',
  formattedTotal: '15 GB',
  percentage: 33.3,
  isUnmetered: false
};

describe('Authentication UI verification (Spec 001 US-8 / T8 / FR-21, FR-22, NFR-4)', () => {
  describe('Drive-access notice (FR-21, FR-22, EC-11, EC-12)', () => {
    it('should render the actionable notice in English with the shared dictionary text', () => {
      const onSignIn = vi.fn(async () => {});
      const html = renderToStaticMarkup(
        <WelcomeScreen
          onSignIn={onSignIn}
          language="en"
          noticeKey="error_drive_scope_missing"
        />
      );

      expect(html).toContain('data-testid="drive-scope-notice"');
      expect(html).toContain(getTranslation('en', 'error_drive_scope_missing'));
      expect(onSignIn).not.toHaveBeenCalled();
    });

    it('should render the same notice in Spanish when the language is Spanish (EC-12)', () => {
      const onSignIn = vi.fn(async () => {});
      const html = renderToStaticMarkup(
        <WelcomeScreen
          onSignIn={onSignIn}
          language="es"
          noticeKey="error_drive_scope_missing"
        />
      );

      expect(html).toContain('data-testid="drive-scope-notice"');
      expect(html).toContain(getTranslation('es', 'error_drive_scope_missing'));
      expect(html).not.toContain(getTranslation('en', 'error_drive_scope_missing'));
      expect(onSignIn).not.toHaveBeenCalled();
    });

    it('should not render the notice when no rejected attempt is recorded', () => {
      const html = renderToStaticMarkup(
        <WelcomeScreen onSignIn={vi.fn(async () => {})} language="en" />
      );

      expect(html).not.toContain('data-testid="drive-scope-notice"');
    });
  });

  describe('Storage quota states (FR-9, FR-10, FR-11, EC-13)', () => {
    it('should render the skeleton only on the initial load', () => {
      const html = renderToStaticMarkup(
        <QuotaBar quota={null} isLoading error={null} />
      );

      expect(html).toContain('data-testid="quota-skeleton"');
      expect(html).not.toContain('data-testid="quota-bar"');
    });

    it('should render the usage bar with formatted values when data is loaded', () => {
      const html = renderToStaticMarkup(
        <QuotaBar quota={loadedQuota} isLoading={false} error={null} language="en" />
      );

      expect(html).toContain('data-testid="quota-bar"');
      expect(html).toContain('5 GB / 15 GB');
      expect(html).toContain('33.3%');
      expect(html).not.toContain('data-testid="quota-skeleton"');
    });

    it('should keep the last known bar during a background refresh instead of flashing the skeleton', () => {
      const html = renderToStaticMarkup(
        <QuotaBar quota={loadedQuota} isLoading error={null} language="en" />
      );

      expect(html).toContain('data-testid="quota-bar"');
      expect(html).not.toContain('data-testid="quota-skeleton"');
    });

    it('should render the localized fallback with a retry control when loading fails', () => {
      const onRetry = vi.fn();
      const html = renderToStaticMarkup(
        <QuotaBar
          quota={null}
          isLoading={false}
          error="quota_request_failed"
          language="es"
          onRetry={onRetry}
        />
      );

      expect(html).toContain('data-testid="quota-error"');
      expect(html).toContain(getTranslation('es', 'quota_unavailable'));
      expect(html).toContain(getTranslation('es', 'quota_retry_tooltip'));
      expect(onRetry).not.toHaveBeenCalled();
    });
  });

  describe('Awaiting-authorization modal (FR-2, EC-14)', () => {
    it('should render the explanatory message, countdown, and an enabled Cancel action', () => {
      const html = renderToStaticMarkup(
        <AwaitingAuthModal isOpen onCancel={vi.fn(async () => {})} language="en" />
      );

      expect(html).toContain('data-testid="awaiting-auth-modal"');
      expect(html).toContain(getTranslation('en', 'awaiting_title'));
      expect(html).toContain(getTranslation('en', 'awaiting_desc'));
      expect(html).toContain('60s');
      expect(html).toContain(getTranslation('en', 'awaiting_cancel'));
      expect(html).not.toContain('disabled=""');
    });

    it('should render nothing while the modal is closed', () => {
      const html = renderToStaticMarkup(
        <AwaitingAuthModal isOpen={false} onCancel={vi.fn(async () => {})} />
      );

      expect(html).toBe('');
    });
  });
});
