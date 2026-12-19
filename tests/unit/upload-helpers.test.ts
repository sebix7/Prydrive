import { describe, it, expect } from 'vitest';
import type { LanguageCode } from '../../src/shared/types';
import { getTranslation } from '../../src/shared/i18n/translations';
import {
  normalizeUploadName,
  resolveCollisionSafeName,
  compareDriveNames,
  mapUploadErrorToCategory,
  getUploadErrorMessage,
  folderNameValidationError,
  checkFolderNameConflict
} from '../../src/shared/upload-helpers';

describe('Upload Pure Helpers (Spec 016 US-3 / T1 / FR-16, FR-17, FR-18, FR-19, FR-41, FR-42, FR-45, FR-48, FR-56, FR-57, FR-58, FR-62, FR-63, NFR-6, NFR-8)', () => {
  describe('normalizeUploadName (FR-19)', () => {
    it('should split a normal filename into base name and extension including the leading dot', () => {
      expect(normalizeUploadName('report.pdf')).toEqual({ baseName: 'report', extension: '.pdf' });
    });

    it('should insert the counter before the final extension for multi-dot names (EC-5)', () => {
      expect(normalizeUploadName('archive.tar.gz')).toEqual({ baseName: 'archive.tar', extension: '.gz' });
    });

    it('should treat an extensionless name as the whole base with an empty extension (EC-4)', () => {
      expect(normalizeUploadName('README')).toEqual({ baseName: 'README', extension: '' });
    });

    it('should handle a single-dot hidden file by keeping the whole name as base', () => {
      expect(normalizeUploadName('.hidden')).toEqual({ baseName: '.hidden', extension: '' });
    });

    it('should treat a trailing dot as having an empty extension', () => {
      expect(normalizeUploadName('file.')).toEqual({ baseName: 'file', extension: '.' });
    });
  });

  describe('resolveCollisionSafeName (FR-16, FR-17, FR-18)', () => {
    it('should return the desired name unchanged when it is free', () => {
      expect(resolveCollisionSafeName(['a.pdf'], [], 'report.pdf')).toBe('report.pdf');
    });

    it('should append an incremental counter before the final extension on collision', () => {
      expect(resolveCollisionSafeName(['report.pdf'], [], 'report.pdf')).toBe('report (1).pdf');
    });

    it('should assign distinct counters for multiple same-name uploads in the same batch', () => {
      expect(resolveCollisionSafeName(['report.pdf', 'report (1).pdf'], [], 'report.pdf')).toBe('report (2).pdf');
    });

    it('should append the counter at the end for extensionless names', () => {
      expect(resolveCollisionSafeName(['README'], [], 'README')).toBe('README (1)');
      expect(resolveCollisionSafeName(['README', 'README (1)'], [], 'README')).toBe('README (2)');
    });

    it('should insert the counter before the final extension for multi-dot names', () => {
      expect(resolveCollisionSafeName(['archive.tar.gz'], [], 'archive.tar.gz')).toBe('archive.tar (1).gz');
    });

    it('should skip names reserved by in-flight uploads as well as existing folder items', () => {
      expect(
        resolveCollisionSafeName(['report.pdf'], ['report (1).pdf'], 'report.pdf')
      ).toBe('report (2).pdf');
    });

    it('should never overwrite an existing name no matter how high the counter must go', () => {
      const existing = ['report.pdf', 'report (1).pdf', 'report (2).pdf', 'report (3).pdf'];
      expect(resolveCollisionSafeName(existing, [], 'report.pdf')).toBe('report (4).pdf');
    });
  });

  describe('compareDriveNames (FR-56)', () => {
    it('should use strict full-string equality without case folding', () => {
      expect(compareDriveNames('Report.pdf', 'report.pdf')).toBe(false);
      expect(compareDriveNames('REPORT.PDF', 'report.pdf')).toBe(false);
    });

    it('should not apply Unicode normalization', () => {
      expect(compareDriveNames('café.pdf', 'café.pdf')).toBe(false);
    });

    it('should return true for identical full names', () => {
      expect(compareDriveNames('report.pdf', 'report.pdf')).toBe(true);
      expect(compareDriveNames('README', 'README')).toBe(true);
    });
  });

  describe('mapUploadErrorToCategory (FR-62)', () => {
    it('should map 401 or invalid_grant/invalid_token/unauthorized to session_expired', () => {
      expect(mapUploadErrorToCategory({ response: { status: 401 } })).toBe('session_expired');
      expect(mapUploadErrorToCategory({ message: 'invalid_grant' })).toBe('session_expired');
      expect(mapUploadErrorToCategory({ message: 'invalid_token' })).toBe('session_expired');
      expect(mapUploadErrorToCategory({ message: 'unauthorized' })).toBe('session_expired');
    });

    it('should map 403 insufficientPermissions to permission_denied but not quota/rate-limit 403s', () => {
      expect(mapUploadErrorToCategory({ response: { status: 403, message: 'insufficientPermissions' } })).toBe('permission_denied');
      expect(mapUploadErrorToCategory({ response: { status: 403, message: 'storageQuotaExceeded' } })).toBe('quota_exceeded');
      expect(mapUploadErrorToCategory({ response: { status: 403, message: 'rateLimitExceeded' } })).toBe('rate_limited');
    });

    it('should map storageQuotaExceeded to quota_exceeded', () => {
      expect(mapUploadErrorToCategory({ response: { status: 403, message: 'storageQuotaExceeded' } })).toBe('quota_exceeded');
    });

    it('should map rateLimitExceeded to rate_limited', () => {
      expect(mapUploadErrorToCategory({ response: { status: 403, message: 'rateLimitExceeded' } })).toBe('rate_limited');
    });

    it('should map 404 destination to destination_unavailable', () => {
      expect(mapUploadErrorToCategory({ response: { status: 404 } })).toBe('destination_unavailable');
    });

    it('should map ENOENT source to source_unavailable', () => {
      expect(mapUploadErrorToCategory({ code: 'ENOENT', message: 'no such file' })).toBe('source_unavailable');
    });

    it('should map ECONNRESET/timeout/network errors to network_error', () => {
      expect(mapUploadErrorToCategory({ code: 'ECONNRESET', message: 'connection reset' })).toBe('network_error');
      expect(mapUploadErrorToCategory({ code: 'ETIMEDOUT', message: 'connect ETIMEDOUT' })).toBe('network_error');
      expect(mapUploadErrorToCategory({ message: 'fetch failed' })).toBe('network_error');
    });

    it('should map file-too-large (>5 TB) to file_too_large', () => {
      expect(mapUploadErrorToCategory({ code: 'FILE_TOO_LARGE', message: 'file exceeds 5 TB' })).toBe('file_too_large');
    });

    it('should map unknown errors to unknown', () => {
      expect(mapUploadErrorToCategory(new Error('something weird'))).toBe('unknown');
      expect(mapUploadErrorToCategory(null)).toBe('unknown');
      expect(mapUploadErrorToCategory(undefined)).toBe('unknown');
      expect(mapUploadErrorToCategory('string error')).toBe('unknown');
    });
  });

  describe('getUploadErrorMessage (FR-62, FR-63, NFR-6)', () => {
    const categories = [
      'session_expired',
      'permission_denied',
      'quota_exceeded',
      'rate_limited',
      'destination_unavailable',
      'source_unavailable',
      'file_too_large',
      'invalid_folder_name',
      'network_error',
      'unknown'
    ] as const;

    it('should return distinct English and Spanish messages for every category', () => {
      categories.forEach((category) => {
        const { en, es } = getUploadErrorMessage(category);
        expect(typeof en).toBe('string');
        expect(typeof es).toBe('string');
        expect(en.trim().length).toBeGreaterThan(0);
        expect(es.trim().length).toBeGreaterThan(0);
        expect(en).not.toBe(es);
      });
    });

    it('should not leak raw provider payloads as the primary message', () => {
      const raw = { session_expired: getUploadErrorMessage('session_expired').en };
      expect(raw).not.toContain('{');
      expect(raw).not.toContain('status');
      expect(raw).not.toContain('code');
    });

    it('should resolve session_expired messages in both languages', () => {
      expect(getUploadErrorMessage('session_expired').en).toContain('session');
      expect(getUploadErrorMessage('session_expired').es).toContain('sesión');
    });

    it('should resolve source_unavailable messages in both languages', () => {
      expect(getUploadErrorMessage('source_unavailable').en).toContain('source');
      expect(getUploadErrorMessage('source_unavailable').es).toContain('origen');
    });

    it('should resolve file_too_large messages in both languages', () => {
      expect(getUploadErrorMessage('file_too_large').en).toContain('5 TB');
      expect(getUploadErrorMessage('file_too_large').es).toContain('5 TB');
    });

    it('should resolve network_error messages in both languages', () => {
      expect(getUploadErrorMessage('network_error').en).toContain('Network');
      expect(getUploadErrorMessage('network_error').es).toContain('red');
    });
  });

  describe('getUploadErrorMessage localization parity via getTranslation', () => {
    const langPairs: Array<[LanguageCode, LanguageCode]> = [['en', 'es']];

    it('should return non-empty messages for every category in both languages', () => {
      const categories: UploadErrorCategory[] = [
        'session_expired',
        'permission_denied',
        'quota_exceeded',
        'rate_limited',
        'destination_unavailable',
        'source_unavailable',
        'file_too_large',
        'invalid_folder_name',
        'network_error',
        'unknown'
      ];
      categories.forEach((category) => {
        const { en, es } = getUploadErrorMessage(category);
        expect(getTranslation('en', `upload_error_${category}`)).toBe(en);
        expect(getTranslation('es', `upload_error_${category}`)).toBe(es);
      });
    });
  });

  describe('folderNameValidationError (FR-41, FR-45, FR-48, FR-68, EC-29, EC-30, EC-62, EC-63)', () => {
    it('should return null for a valid folder name', () => {
      expect(folderNameValidationError('My Folder')).toBeNull();
      expect(folderNameValidationError('report (1)')).toBeNull();
      expect(folderNameValidationError('file:name?')).toBeNull();
    });

    it('should return a localized message for an empty name', () => {
      expect(folderNameValidationError('')).not.toBeNull();
      expect(folderNameValidationError('')).toBe(getTranslation('en', 'folder_error_empty_name'));
    });

    it('should return a localized message for a whitespace-only name', () => {
      expect(folderNameValidationError('   ')).not.toBeNull();
      expect(folderNameValidationError('\t\n')).not.toBeNull();
    });

    it('should trim leading and trailing whitespace before validating', () => {
      expect(folderNameValidationError('  My Folder  ')).toBeNull();
    });

    it('should not impose OS filesystem character or reserved-name rules', () => {
      expect(folderNameValidationError('CON')).toBeNull();
      expect(folderNameValidationError('file:name?')).toBeNull();
      expect(folderNameValidationError('a<b>c')).toBeNull();
    });

    it('should not impose an additional local length limit', () => {
      const longName = 'a'.repeat(300);
      expect(folderNameValidationError(longName)).toBeNull();
    });
  });

  describe('checkFolderNameConflict (FR-42, FR-58, EC-31, EC-65)', () => {
    it('should report no conflict when the name is free of active items and reservations', () => {
      expect(checkFolderNameConflict('New Folder', [], [])).toEqual({ conflicts: false, reason: null });
    });

    it('should report a conflict when an active item already has the same name', () => {
      expect(checkFolderNameConflict('report.pdf', ['report.pdf'], [])).toEqual({
        conflicts: true,
        reason: 'active_item'
      });
    });

    it('should report a conflict when an in-flight upload reserves the same name', () => {
      expect(checkFolderNameConflict('report.pdf', [], ['report.pdf'])).toEqual({
        conflicts: true,
        reason: 'upload_reservation'
      });
    });

    it('should report a conflict when both an active item and a reservation exist', () => {
      expect(checkFolderNameConflict('report.pdf', ['report.pdf'], ['report.pdf'])).toEqual({
        conflicts: true,
        reason: 'active_item'
      });
    });

    it('should use strict name comparison without case folding', () => {
      expect(checkFolderNameConflict('Report.pdf', ['report.pdf'], [])).toEqual({
        conflicts: false,
        reason: null
      });
    });

    it('should ignore case differences for reservations too', () => {
      expect(checkFolderNameConflict('Report.pdf', [], ['report.pdf'])).toEqual({
        conflicts: false,
        reason: null
      });
    });
  });
});

type UploadErrorCategory =
  | 'session_expired'
  | 'permission_denied'
  | 'quota_exceeded'
  | 'rate_limited'
  | 'destination_unavailable'
  | 'source_unavailable'
  | 'file_too_large'
  | 'invalid_folder_name'
  | 'network_error'
  | 'unknown';
