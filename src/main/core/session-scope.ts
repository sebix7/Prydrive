/**
 * Scope helpers for the Google OAuth session (Spec 001 / US-7).
 *
 * Google's granular consent screen lets a user keep only part of the requested
 * permissions, so the requested scope list is not proof of what was granted.
 * Everything here works from the granted scopes returned in the token response.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

/**
 * Parses the `scope` value returned by Google's token endpoint.
 *
 * Fail-closed: anything that is not a non-empty string of space-separated
 * scopes yields an empty array, which is then rejected by `hasDriveScope`.
 */
export function parseGrantedScopes(value: unknown): string[] {
  if (typeof value !== 'string') {
    return [];
  }

  const unique = new Set<string>();
  for (const scope of value.split(/\s+/)) {
    if (scope.length > 0) {
      unique.add(scope);
    }
  }

  return Array.from(unique);
}

/**
 * Requires the full Drive scope exactly; readonly, metadata-only and app-folder
 * variants do not qualify for listing, export and download operations.
 */
export function hasDriveScope(scopes: readonly string[]): boolean {
  return scopes.includes(DRIVE_SCOPE);
}

/**
 * Detects Google's 403 `insufficientPermissions` response, which is what a
 * token without Drive access receives from every Drive endpoint.
 *
 * Only explicit insufficient-permission signals qualify: other 403 reasons
 * (quota exceeded, rate limiting) must never trigger a credential purge.
 */
export function isInsufficientPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as {
    code?: number | string;
    status?: number;
    message?: string;
    errors?: Array<{ reason?: string }>;
    response?: {
      status?: number;
      data?: { error?: { errors?: Array<{ reason?: string }> } };
    };
  };

  const status =
    candidate.response?.status ??
    candidate.status ??
    (typeof candidate.code === 'number' ? candidate.code : Number(candidate.code));

  if (status !== 403) {
    return false;
  }

  if ((candidate.message || '').toLowerCase().includes('insufficient')) {
    return true;
  }

  const reasons = [
    ...(candidate.errors || []),
    ...(candidate.response?.data?.error?.errors || [])
  ];

  return reasons.some((entry) => entry?.reason === 'insufficientPermissions');
}
