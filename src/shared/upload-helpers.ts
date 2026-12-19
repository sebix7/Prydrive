import type { LanguageCode } from './types';
import { getTranslation } from './i18n/translations';

export type UploadErrorCategory =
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

export interface UploadNameParts {
  readonly baseName: string;
  readonly extension: string;
}

export interface UploadErrorMessage {
  readonly en: string;
  readonly es: string;
}

export interface FolderNameConflictCheck {
  readonly conflicts: boolean;
  readonly reason: 'active_item' | 'upload_reservation' | null;
}

const UPLOAD_ERROR_MESSAGES: Record<UploadErrorCategory, UploadErrorMessage> = {
  session_expired: {
    en: 'Your session has expired or been revoked. Please sign in again.',
    es: 'Tu sesión ha expirado o fue revocada. Inicia sesión nuevamente.'
  },
  permission_denied: {
    en: 'Permission denied or the folder is read-only.',
    es: 'Permiso denegado o la carpeta es de solo lectura.'
  },
  quota_exceeded: {
    en: 'Storage or upload quota exceeded.',
    es: 'Cuota de almacenamiento o carga excedida.'
  },
  rate_limited: {
    en: 'Rate limited or too many requests. Please try again later.',
    es: 'Límite de velocidad o demasiadas solicitudes. Inténtalo nuevamente más tarde.'
  },
  destination_unavailable: {
    en: 'The destination folder is unavailable.',
    es: 'La carpeta de destino no está disponible.'
  },
  source_unavailable: {
    en: 'The source file is unavailable.',
    es: 'El archivo de origen no está disponible.'
  },
  file_too_large: {
    en: "The file exceeds Google Drive's 5 TB per-file limit.",
    es: 'El archivo excede el límite de 5 TB por archivo de Google Drive.'
  },
  invalid_folder_name: {
    en: 'Invalid folder name.',
    es: 'Nombre de carpeta no válido.'
  },
  network_error: {
    en: 'Network or server failure.',
    es: 'Falla de red o del servidor.'
  },
  unknown: {
    en: 'An unknown error occurred.',
    es: 'Ocurrió un error desconocido.'
  }
};

const FOLDER_NAME_VALIDATION_MESSAGES: Record<LanguageCode, string> = {
  en: 'Folder name cannot be empty.',
  es: 'El nombre de la carpeta no puede estar vacío.'
};

/**
 * Splits a file name into its base name and extension using the last dot.
 * Extensionless names keep the whole string as the base with an empty extension.
 * Hidden files (leading dot) keep the whole name as the base (EC-4).
 */
export function normalizeUploadName(desiredName: string): UploadNameParts {
  const lastDot = desiredName.lastIndexOf('.');
  if (lastDot === -1 || lastDot === 0) {
    return { baseName: desiredName, extension: '' };
  }
  return {
    baseName: desiredName.substring(0, lastDot),
    extension: desiredName.substring(lastDot)
  };
}

/**
 * Resolves a Collision-Safe Name by appending an incremental counter before the
 * final extension (or at the end for extensionless names), skipping all names in
 * both the existing folder items and the in-flight upload reservations.
 * Never overwrites an existing or reserved name.
 */
export function resolveCollisionSafeName(
  existingNames: string[],
  reservedNames: string[],
  desiredName: string
): string {
  const allTaken = new Set([...existingNames, ...reservedNames]);

  if (!allTaken.has(desiredName)) {
    return desiredName;
  }

  const { baseName, extension } = normalizeUploadName(desiredName);
  let counter = 1;

  while (true) {
    const candidate = `${baseName} (${counter})${extension}`;
    if (!allTaken.has(candidate)) {
      return candidate;
    }
    counter++;
  }
}

/**
 * Compares two Drive names using strict full-string equality.
 * No case folding or Unicode normalization is applied, matching Drive's
 * permissive opaque name model (FR-56).
 */
export function compareDriveNames(a: string, b: string): boolean {
  return a === b;
}

/**
 * Classifies an upload or folder-creation failure into a localized error
 * category. Raw provider payloads are never exposed as the primary message.
 */
export function mapUploadErrorToCategory(err: unknown): UploadErrorCategory {
  if (!err || typeof err !== 'object') {
    return 'unknown';
  }

  const candidate = err as {
    code?: string | number;
    message?: string;
    response?: { status?: number; message?: string; data?: unknown };
  };

  const code = String(candidate.code || '');
  const status = candidate.response?.status;
  const topMessage = (candidate.message || '').toLowerCase();
  const responseMessage = (candidate.response?.message || '').toLowerCase();
  const message = `${topMessage} ${responseMessage}`;

  // Session expiration / revocation takes priority.
  if (
    status === 401 ||
    code === '401' ||
    message.includes('invalid_grant') ||
    message.includes('invalid_token') ||
    message.includes('unauthorized')
  ) {
    return 'session_expired';
  }

  // Quota and rate-limit are also 403, so check them before permission_denied.
  if (message.includes('storagequotaexceeded')) {
    return 'quota_exceeded';
  }
  if (message.includes('ratelimitexceeded')) {
    return 'rate_limited';
  }

  if (status === 403 || code === '403' || message.includes('insufficientpermissions')) {
    return 'permission_denied';
  }

  if (status === 404 || code === '404') {
    return 'destination_unavailable';
  }

  if (code === 'ENOENT' || message.includes('enoent') || message.includes('no such file')) {
    return 'source_unavailable';
  }

  if (
    code === 'FILE_TOO_LARGE' ||
    message.includes('file_too_large') ||
    message.includes('exceeds 5 tb') ||
    message.includes('5 tb')
  ) {
    return 'file_too_large';
  }

  if (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNREFUSED' ||
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('enotfound') ||
    message.includes('econnrefused') ||
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('offline')
  ) {
    return 'network_error';
  }

  return 'unknown';
}

/**
 * Returns the localized English and Spanish message for an upload/folder error
 * category. The localized category is the primary user-facing message.
 */
export function getUploadErrorMessage(category: UploadErrorCategory): UploadErrorMessage {
  return UPLOAD_ERROR_MESSAGES[category];
}

/**
 * Local folder-name validation: only trimming and non-emptiness.
 * No OS filesystem character, reserved-name, trailing-dot, or length limits.
 * Drive accepts or rejects everything else (FR-48, EC-62, EC-63).
 */
export function folderNameValidationError(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return FOLDER_NAME_VALIDATION_MESSAGES.en;
  }
  return null;
}

/**
 * Checks whether a requested folder name conflicts with an active Drive item or
 * an in-flight upload name reservation. Uses strict Drive name semantics.
 */
export function checkFolderNameConflict(
  name: string,
  activeItems: string[],
  reservedUploadNames: string[]
): FolderNameConflictCheck {
  if (activeItems.some((existing) => compareDriveNames(existing, name))) {
    return { conflicts: true, reason: 'active_item' };
  }
  if (reservedUploadNames.some((reserved) => compareDriveNames(reserved, name))) {
    return { conflicts: true, reason: 'upload_reservation' };
  }
  return { conflicts: false, reason: null };
}
