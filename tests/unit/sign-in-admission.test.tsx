import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WelcomeScreen } from '../../src/renderer/src/components/auth/WelcomeScreen';
import { Header } from '../../src/renderer/src/components/layout/Header';
import { getTranslation } from '../../src/shared/i18n/translations';
import { resolveSignInPrecheck } from '../../src/shared/auth-notices';
import { canStartSignIn } from '../../src/shared/shell-state';
import type { UserProfile } from '../../src/shared/types';

/**
 * Pre-sign-in admission and application-side responsiveness verification
 * (Spec 001 US-10 / T10 / FR-1, FR-24, NFR-2, NFR-6, EC-2, EC-20..EC-23).
 *
 * No DOM emulation, Electron IPC, network call, real timer, or session file
 * is used: components render statically, admission rules are pure helpers,
 * and the provider response is stubbed.
 */

const profile: UserProfile = {
  email: 'ada@prydrive.test',
  displayName: 'Ada Lovelace'
};

/**
 * Extracts the opening tag of the primary sign-in control from rendered HTML
 * so the presence or absence of the `disabled` attribute can be asserted.
 */
function extractGoogleButtonTag(html: string): string {
  const match = html.match(/<button[^>]*data-testid="connect-btn-google-drive"[^>]*>/);
  if (!match) {
    throw new Error('Expected the Google sign-in control in the rendered markup');
  }
  return match[0];
}

function renderWelcome(disabled: boolean): string {
  return renderToStaticMarkup(
    <WelcomeScreen
      onSignIn={vi.fn(async () => {})}
      disabled={disabled}
      language="en"
    />
  );
}

describe('Pre-sign-in admission (Spec 001 US-10 / T10)', () => {
  describe('Sign-in control state (FR-1, FR-24, EC-20)', () => {
    it('should render the sign-in control enabled when no attempt is in flight', () => {
      const tag = extractGoogleButtonTag(renderWelcome(false));

      expect(tag).not.toMatch(/\sdisabled(=|\s|>)/);
    });

    it('should render the sign-in control disabled while an attempt is in flight', () => {
      const tag = extractGoogleButtonTag(renderWelcome(true));

      expect(tag).toMatch(/\sdisabled(=|\s|>)/);
    });

    it('should admit the first activation and reject a second in-flight activation', () => {
      expect(canStartSignIn({ disabled: false, isClicking: false })).toBe(true);
      expect(canStartSignIn({ disabled: false, isClicking: true })).toBe(false);
      expect(canStartSignIn({ disabled: true, isClicking: false })).toBe(false);
      expect(canStartSignIn({ disabled: true, isClicking: true })).toBe(false);
    });
  });

  describe('Click-time connectivity precheck (EC-2, EC-22)', () => {
    it('should allow the attempt when connectivity is available', () => {
      expect(resolveSignInPrecheck(true)).toBeNull();
    });

    it('should block the attempt and select the offline state when connectivity is unavailable', () => {
      expect(resolveSignInPrecheck(false)).toEqual({
        authState: 'offline',
        errorKey: 'error_no_internet',
        noticeKey: null,
        offline: true
      });
    });

    it('should render the blocked-attempt message in English and Spanish', () => {
      const resolution = resolveSignInPrecheck(false);
      expect(resolution?.errorKey).toBe('error_no_internet');

      const englishText = getTranslation('en', resolution!.errorKey!);
      const spanishText = getTranslation('es', resolution!.errorKey!);

      expect(renderToStaticMarkup(<div>{englishText}</div>)).toContain(englishText);
      expect(renderToStaticMarkup(<div>{spanishText}</div>)).toContain(spanishText);
      expect(englishText).not.toBe(spanishText);
    });
  });

  describe('Application-side responsiveness chain (NFR-2, NFR-6, EC-23)', () => {
    it('should reach the authenticated header under 2 seconds after a stubbed response', async () => {
      // Stand-in for `window.api.auth.initiateLogin()`: resolves without I/O.
      const initiateLogin = vi.fn(
        async (): Promise<{ success: true; data: UserProfile }> => ({
          success: true,
          data: profile
        })
      );

      const startedAt = performance.now();
      const result = await initiateLogin();
      if (!result.success) {
        throw new Error('The stubbed exchange must succeed');
      }
      const authenticatedProfile = result.data;
      const html = renderToStaticMarkup(
        <Header
          userProfile={authenticatedProfile}
          quota={null}
          isLoadingQuota={true}
          quotaError={null}
          language="en"
        />
      );
      const elapsedMs = performance.now() - startedAt;

      expect(initiateLogin).toHaveBeenCalledTimes(1);
      expect(html).toContain(profile.email);
      expect(elapsedMs).toBeLessThan(2000);
    });
  });
});
