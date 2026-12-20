import * as fs from 'fs';
import { Transform, type Readable } from 'stream';
import type { drive_v3 } from 'googleapis';

/** Google Drive per-file upload limit: 5 TB (FR-54). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024 * 1024;

/** Bounded read chunk size so large files are never loaded into memory (NFR-1). */
export const UPLOAD_CHUNK_SIZE = 256 * 1024;

export interface FileUploadOptions {
  readonly drive: drive_v3.Drive;
  readonly sourcePath: string;
  readonly fileName: string;
  readonly destinationFolderId: string;
  readonly totalBytes: number;
  readonly mimeType?: string;
  readonly onProgress?: (transferredBytes: number, totalBytes: number | null) => void;
  /** Called with the Drive file id as soon as the resumable create confirms it. */
  readonly onFileCreated?: (fileId: string) => void;
  readonly signal?: AbortSignal;
  readonly chunkSize?: number;
}

export interface FileUploadResult {
  readonly id: string;
  readonly name?: string;
}

function createAbortError(): Error {
  const error = new Error('Upload cancelled');
  error.name = 'AbortError';
  return error;
}

/**
 * Streams one local file to Google Drive through a resumable upload
 * (Spec 016 T2 / US-1 / FR-54, FR-55, NFR-1, NFR-3).
 * Reads the source in bounded chunks, reports transferred bytes, supports
 * cancellation through AbortSignal, and rejects oversized files before any
 * Drive request. Returns the created Drive file id so the queue manager can
 * clean up an incomplete file on failure or cancellation (FR-12, FR-20, FR-61).
 */
export async function streamFileUpload(options: FileUploadOptions): Promise<FileUploadResult> {
  const {
    drive,
    sourcePath,
    fileName,
    destinationFolderId,
    totalBytes,
    mimeType,
    onProgress,
    onFileCreated,
    signal,
    chunkSize = UPLOAD_CHUNK_SIZE
  } = options;

  if (totalBytes > MAX_UPLOAD_BYTES) {
    const error = new Error('The file exceeds the 5 TB per-file limit.');
    (error as Error & { code?: string }).code = 'FILE_TOO_LARGE';
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  let transferred = 0;
  const readStream = fs.createReadStream(sourcePath, { highWaterMark: chunkSize });

  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      transferred += chunk.length;
      onProgress?.(transferred, totalBytes);
      callback(null, chunk);
    }
  });

  const abortHandler = (): void => {
    const error = createAbortError();
    readStream.destroy(error);
    counter.destroy(error);
  };

  signal?.addEventListener('abort', abortHandler, { once: true });
  readStream.on('error', (error) => {
    counter.destroy(error);
  });
  // The Drive client consumes the counter as a stream body; a late destroy
  // during cancellation must not surface as an unhandled 'error' event.
  counter.on('error', () => {
    // Handled through the consumed upload stream.
  });
  readStream.pipe(counter);

  try {
    onProgress?.(0, totalBytes);

    const createParams: Record<string, unknown> = {
      requestBody: {
        name: fileName,
        parents: [destinationFolderId]
      },
      media: {
        mimeType: mimeType || 'application/octet-stream',
        body: counter as Readable
      },
      uploadType: 'resumable',
      supportsAllDrives: true,
      fields: 'id, name'
    };

    const createFile = drive.files.create as unknown as (
      params: Record<string, unknown>,
      options?: { signal?: AbortSignal }
    ) => Promise<{ data?: { id?: string; name?: string } } | undefined>;
    const response = await createFile(createParams, { signal });
    const fileId = response?.data?.id ? String(response.data.id) : '';
    if (fileId) {
      onFileCreated?.(fileId);
    }

    if (signal?.aborted) {
      throw createAbortError();
    }
    onProgress?.(transferred, totalBytes);
    return { id: fileId, name: response?.data?.name };
  } finally {
    signal?.removeEventListener('abort', abortHandler);
    readStream.destroy();
    counter.destroy();
  }
}
