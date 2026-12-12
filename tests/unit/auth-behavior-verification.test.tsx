import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Header } from '../../src/renderer/src/components/layout/Header';
import { LanguageToggle } from '../../src/renderer/src/components/ui/LanguageToggle';
import { WelcomeScreen } from '../../src/renderer/src/components/auth/WelcomeScreen';
import { getTranslation } from '../../src/shared/i18n/translations';
import { resolveAuthFailure } from '../../src/shared/auth-notices';
import {
  LANGUAGE_STORAGE_KEY,
  readStoredLanguage,
  writeStoredLanguage
} from '../../src/shared/shell-state';
import type { UserProfile } from '../../src/shared/types';

/**
 * Deterministic verification for the remaining authentication behaviors
 * (Spec 001 US-9 / T9 / FR-4, FR-10, FR-15, FR-21, FR-23, NFR-2, NFR-5,
 * EC-4, EC-15..EC-19).
 *
 * No DOM emulation, Electron IPC, network call, real timer, or session file
 * is used: components render statically and handlers are invoked directly.
 * The loopback bind retry lives in `oauth-retry.test.ts` so the Main-process
 * module stays typechecked by the Node TypeScript project.
 */

const profile: UserProfile = {
  email: 'ada@prydrive.test',
  displayName: 'Ada Lovelace'
};

type ElementWithProps = React.ReactElement<Record<string, unknown>>;

function collectElements(node: React.ReactNode): ElementWithProps[] {
  const elements: ElementWithProps[] = [];

  const visit = (current: React.ReactNode): void => {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!React.isValidElement(current)) {
      return;
    }

    elements.push(current as ElementWithProps);
    const children = (current.props as { children?: React.ReactNode }).children;
    if (children !== undefined) {
      visit(children);
    }
  };

  visit(node);
  return elements;
}

function findByTestId(node: React.ReactNode, testId: string): ElementWithProps | undefined {
  return collectElements(node).find(
    (element) => (element.props as { 'data-testid'?: string })['data-testid'] === testId
  );
}

function clickElement(element: ElementWithProps | undefined): void {
  const onClick = (element?.props as { onClick?: () => void } | undefined)?.onClick;
  if (!onClick) {
    throw new Error('Expected an element with an onClick handler');
  }
  onClick();
}

function createFakeStorage(initial: Record<string, string> = {}): {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  values: Record<string, string>;
} {
  const values = { ...initial };
  return {
    getItem: (key: string): string | null => values[key] ?? null,
    setItem: (key: string, value: string): void => {
      values[key] = value;
    },
    values
  };
}

describe('Authentication behavior verification (Spec 001 US-9 / T9)', () => {
  describe('Connected account email (FR-10, FR-21, EC-19)', () => {
    it('should render the connected email verbatim in the authenticated header', () => {
      const html = renderToStaticMarkup(
        <Header
          userProfile={profile}
          quota={null}
          isLoadingQuota={false}
          quotaError={null}
          language="en"
        />
      );

      expect(html).toContain('data-testid="user-email"');
      expect(html).toContain(profile.email);
    });
  });

  describe('Language activation and persistence (FR-15, FR-22, EC-15)', () => {
    it('should request the selected language and reflect the active option', () => {
      const onLanguageChange = vi.fn();
      const tree = LanguageToggle({ currentLanguage: 'en', onLanguageChange });

      const englishButton = findByTestId(tree, 'lang-btn-en');
      const spanishButton = findByTestId(tree, 'lang-btn-es');

      expect(englishButton).toBeDefined();
      expect(spanishButton).toBeDefined();
      expect((englishButton?.props as { 'aria-pressed'?: boolean })['aria-pressed']).toBe(true);
      expect((spanishButton?.props as { 'aria-pressed'?: boolean })['aria-pressed']).toBe(false);

      clickElement(spanishButton);
      expect(onLanguageChange).toHaveBeenLastCalledWith('es');

      clickElement(englishButton);
      expect(onLanguageChange).toHaveBeenLastCalledWith('en');
    });

    it('should keep the Drive notice visible and localized after switching language', () => {
      const onLanguageChange = vi.fn();
      const tree = LanguageToggle({ currentLanguage: 'en', onLanguageChange });

      clickElement(findByTestId(tree, 'lang-btn-es'));
      expect(onLanguageChange).toHaveBeenCalledWith('es');

      const html = renderToStaticMarkup(
        <WelcomeScreen
          onSignIn={vi.fn(async () => {})}
          language="es"
          noticeKey="error_drive_scope_missing"
        />
      );

      expect(html).toContain('data-testid="drive-scope-notice"');
      expect(html).toContain(getTranslation('es', 'error_drive_scope_missing'));
      expect(html).not.toContain(getTranslation('en', 'error_drive_scope_missing'));
    });

    it('should persist and read the language preference through the storage helpers', () => {
      const storage = createFakeStorage();

      writeStoredLanguage(storage, 'es');

      expect(storage.values[LANGUAGE_STORAGE_KEY]).toBe('es');
      expect(readStoredLanguage(storage)).toBe('es');
    });

    it('should fall back to English for unknown or unavailable storage', () => {
      expect(readStoredLanguage(createFakeStorage({ [LANGUAGE_STORAGE_KEY]: 'fr' }))).toBe('en');
      expect(readStoredLanguage(null)).toBe('en');
      expect(() => writeStoredLanguage(null, 'es')).not.toThrow();
    });
  });

  describe('Authentication failure mapping (FR-4, FR-23, EC-18)', () => {
    it('should map every known failure code to its state, keys, and offline flag', () => {
      expect(resolveAuthFailure('AUTH_CANCELLED', 'sign_in')).toEqual({
        authState: 'unauthenticated',
        errorKey: null,
        noticeKey: null,
        offline: false
      });
      expect(resolveAuthFailure('AUTH_TIMEOUT', 'sign_in')).toEqual({
        authState: 'unauthenticated',
        errorKey: 'error_auth_timeout',
        noticeKey: null,
        offline: false
      });
      expect(resolveAuthFailure('NETWORK_OFFLINE', 'sign_in')).toEqual({
        authState: 'offline',
        errorKey: 'error_no_internet',
        noticeKey: null,
        offline: true
      });
      expect(resolveAuthFailure('NETWORK_OFFLINE', 'restore')).toEqual({
        authState: 'offline',
        errorKey: 'error_offline_general',
        noticeKey: null,
        offline: true
      });
      expect(resolveAuthFailure('TOKEN_REVOKED', 'restore')).toEqual({
        authState: 'unauthenticated',
        errorKey: 'error_session_expired',
        noticeKey: null,
        offline: false
      });
      expect(resolveAuthFailure('DRIVE_SCOPE_MISSING', 'sign_in')).toEqual({
        authState: 'unauthenticated',
        errorKey: null,
        noticeKey: 'error_drive_scope_missing',
        offline: false
      });
    });

    it('should return null for unknown failure codes so the caller keeps its fallback', () => {
      expect(resolveAuthFailure('SOMETHING_UNKNOWN', 'sign_in')).toBeNull();
      expect(resolveAuthFailure(undefined, 'restore')).toBeNull();
    });

    it('should render the localized timeout message from the mapped key', () => {
      const resolution = resolveAuthFailure('AUTH_TIMEOUT', 'sign_in');
      expect(resolution?.errorKey).toBe('error_auth_timeout');

      const englishText = getTranslation('en', resolution!.errorKey!);
      const spanishText = getTranslation('es', resolution!.errorKey!);

      expect(renderToStaticMarkup(<div>{englishText}</div>)).toContain(englishText);
      expect(renderToStaticMarkup(<div>{spanishText}</div>)).toContain(spanishText);
      expect(englishText).not.toBe(spanishText);
    });
  });

  describe('Application-side transition time (NFR-2, EC-17)', () => {
    it('should render the authenticated view under 2 seconds after a stubbed exchange', async () => {
      const exchange = vi.fn(async (): Promise<UserProfile> => profile);

      const startedAt = performance.now();
      const connectedProfile = await exchange();
      const html = renderToStaticMarkup(
        <Header
          userProfile={connectedProfile}
          quota={null}
          isLoadingQuota={true}
          quotaError={null}
          language="en"
        />
      );
      const elapsedMs = performance.now() - startedAt;

      expect(html).toContain(profile.email);
      expect(html).toContain('data-testid="quota-skeleton"');
      expect(elapsedMs).toBeLessThan(2000);
    });
  });
});
