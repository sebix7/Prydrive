import type { AuthState } from './types';
import type { TranslationKey } from './i18n/translations';

export type AuthFailurePhase = 'sign_in' | 'restore';

export interface AuthFailureResolution {
  authState: Extract<AuthState, 'unauthenticated' | 'offline'>;
  errorKey: TranslationKey | null;
  noticeKey: TranslationKey | null;
  offline: boolean;
}

/**
 * Single source of truth for authentication failure presentation (FR-23).
 *
 * Maps a failure code reported by the Main process to the auth state, the
 * localized banner key, the actionable Drive notice key, and the offline flag.
 * Returns `null` for codes this mapping does not own, so the caller keeps its
 * existing fallback behavior.
 */
export function resolveAuthFailure(
  code: string | undefined,
  phase: AuthFailurePhase = 'sign_in'
): AuthFailureResolution | null {
  switch (code) {
    case 'AUTH_CANCELLED':
      return {
        authState: 'unauthenticated',
        errorKey: null,
        noticeKey: null,
        offline: false
      };
    case 'AUTH_TIMEOUT':
      return {
        authState: 'unauthenticated',
        errorKey: 'error_auth_timeout',
        noticeKey: null,
        offline: false
      };
    case 'NETWORK_OFFLINE':
      return {
        authState: 'offline',
        errorKey: phase === 'restore' ? 'error_offline_general' : 'error_no_internet',
        noticeKey: null,
        offline: true
      };
    case 'TOKEN_REVOKED':
      return {
        authState: 'unauthenticated',
        errorKey: 'error_session_expired',
        noticeKey: null,
        offline: false
      };
    case 'DRIVE_SCOPE_MISSING':
      return {
        authState: 'unauthenticated',
        errorKey: null,
        noticeKey: 'error_drive_scope_missing',
        offline: false
      };
    default:
      return null;
  }
}

/**
 * Click-time connectivity precheck for the sign-in control (FR-24, EC-22).
 *
 * Returns `null` when the attempt may proceed, or the offline resolution
 * (offline state plus the localized no-internet message) when it must be
 * blocked before any authorization launch is requested.
 */
export function resolveSignInPrecheck(isOnline: boolean): AuthFailureResolution | null {
  return isOnline ? null : resolveAuthFailure('NETWORK_OFFLINE', 'sign_in');
}
