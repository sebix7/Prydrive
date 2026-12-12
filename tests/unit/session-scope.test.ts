import { describe, it, expect } from 'vitest';
import {
  DRIVE_SCOPE,
  parseGrantedScopes,
  hasDriveScope,
  isInsufficientPermissionError
} from '../../src/main/core/session-scope';

describe('Granted Scope Verification (Spec 001 US-7 / T7 / FR-16, FR-17, FR-19, EC-10)', () => {
  describe('parseGrantedScopes (FR-16, EC-10)', () => {
    it('should split a space-separated scope string into individual scopes', () => {
      const scopes = parseGrantedScopes(
        `${DRIVE_SCOPE} https://www.googleapis.com/auth/userinfo.email openid`
      );

      expect(scopes).toEqual([
        DRIVE_SCOPE,
        'https://www.googleapis.com/auth/userinfo.email',
        'openid'
      ]);
    });

    it('should tolerate extra whitespace and remove duplicate entries', () => {
      const scopes = parseGrantedScopes(
        `  ${DRIVE_SCOPE}   email  ${DRIVE_SCOPE}  `
      );

      expect(scopes).toEqual([DRIVE_SCOPE, 'email']);
    });

    it('should return an empty array for empty or whitespace-only values', () => {
      expect(parseGrantedScopes('')).toEqual([]);
      expect(parseGrantedScopes('   ')).toEqual([]);
    });

    it('should fail closed for missing or non-string values (EC-10)', () => {
      expect(parseGrantedScopes(undefined)).toEqual([]);
      expect(parseGrantedScopes(null)).toEqual([]);
      expect(parseGrantedScopes(42)).toEqual([]);
      expect(parseGrantedScopes({ scope: DRIVE_SCOPE })).toEqual([]);
      expect(parseGrantedScopes([DRIVE_SCOPE])).toEqual([]);
    });
  });

  describe('hasDriveScope (FR-16, FR-17)', () => {
    it('should accept the full Drive scope', () => {
      expect(hasDriveScope([DRIVE_SCOPE])).toBe(true);
      expect(hasDriveScope(['email', DRIVE_SCOPE, 'openid'])).toBe(true);
    });

    it('should reject readonly, metadata-only and app-folder variants', () => {
      expect(hasDriveScope(['https://www.googleapis.com/auth/drive.readonly'])).toBe(false);
      expect(hasDriveScope(['https://www.googleapis.com/auth/drive.metadata.readonly'])).toBe(false);
      expect(hasDriveScope(['https://www.googleapis.com/auth/drive.file'])).toBe(false);
      expect(hasDriveScope(['https://www.googleapis.com/auth/drive.appdata'])).toBe(false);
    });

    it('should reject a Drive-less (email/profile only) scope set', () => {
      expect(
        hasDriveScope([
          'email',
          'profile',
          'openid',
          'https://www.googleapis.com/auth/userinfo.email',
          'https://www.googleapis.com/auth/userinfo.profile'
        ])
      ).toBe(false);
    });

    it('should reject an empty scope set', () => {
      expect(hasDriveScope([])).toBe(false);
    });
  });

  describe('isInsufficientPermissionError (FR-19, FR-20)', () => {
    it('should detect the googleapis 403 insufficientPermissions payload', () => {
      const error = Object.assign(new Error('Insufficient Permission'), {
        code: 403,
        response: {
          status: 403,
          data: { error: { code: 403, message: 'Insufficient Permission', errors: [{ reason: 'insufficientPermissions' }] } }
        }
      });

      expect(isInsufficientPermissionError(error)).toBe(true);
    });

    it('should detect a 403 with the canonical message even without a reason payload', () => {
      const error = Object.assign(new Error('Insufficient Permission'), { code: 403 });

      expect(isInsufficientPermissionError(error)).toBe(true);
    });

    it('should NOT classify unrelated 403 quota/rate-limit errors as missing permission', () => {
      const storageQuotaError = Object.assign(new Error('The user has exceeded their Drive storage quota'), {
        code: 403,
        response: {
          status: 403,
          data: { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }
        }
      });
      const rateLimitError = Object.assign(new Error('Rate Limit Exceeded'), {
        code: 403,
        response: { status: 403, data: { error: { errors: [{ reason: 'rateLimitExceeded' }] } } }
      });

      expect(isInsufficientPermissionError(storageQuotaError)).toBe(false);
      expect(isInsufficientPermissionError(rateLimitError)).toBe(false);
    });

    it('should NOT classify revocations, network failures or plain errors as missing permission', () => {
      expect(
        isInsufficientPermissionError(Object.assign(new Error('invalid_grant'), { code: 400 }))
      ).toBe(false);
      expect(
        isInsufficientPermissionError(Object.assign(new Error('invalid_grant'), { code: 401 }))
      ).toBe(false);
      expect(
        isInsufficientPermissionError(Object.assign(new Error('Not Found'), { code: 404 }))
      ).toBe(false);
      expect(
        isInsufficientPermissionError(Object.assign(new Error('Service Unavailable'), { code: 503 }))
      ).toBe(false);
      expect(
        isInsufficientPermissionError({ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' })
      ).toBe(false);
      expect(isInsufficientPermissionError(undefined)).toBe(false);
      expect(isInsufficientPermissionError('Insufficient Permission')).toBe(false);
    });
  });
});
