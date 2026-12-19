# Technical Plan: Spec 016 — Upload Transfers and Folder Creation

## 0. Preconditions and Scope

| Gate | Result |
| :--- | :--- |
| `specs/016-upload-transfers/spec.md` status | `approved`; no open questions; no `[NEEDS CLARIFICATION]` markers |
| Constitution alignment | Principle 1 satisfied by this approved spec; Principle 2 requires a new `StorageProvider`-boundary-compatible IPC contract with Drive SDK work isolated in Main Process; Principle 3 preserved with no new dependency; Principle 4 covered by red-first test plan in section 6; Principle 5 untouched; Principle 6 covered by English-only code and documentation |
| User stories | 7 stories: US-1 (upload triggers), US-2 (queue/progress), US-3 (collision-safe naming), US-4 (cancel/retry/clear), US-5 (tabbed modal), US-6 (session safety), US-7 (folder creation) |
| New IPC channels / preload methods | `UPLOAD_START`, `UPLOAD_CANCEL`, `UPLOAD_RETRY`, `UPLOAD_CLEAR_FINISHED`, `FOLDER_CREATE`, `UPLOAD_PROGRESS_EVENT`, `APP_CLOSE_REQUESTED`/`APP_CLOSE_CONFIRM`/`APP_CLOSE_CANCEL` extended to include uploads and folder creation |
| New storage-provider requests | `files.create` (folder), `files.create` (media upload with resumable/streaming), `files.list` for name reservation/revalidation |
| Persistence / Main-process APIs | None. Upload entries exist only in memory for the active session (FR-25, US-7 decision 8) |
| Renderer layout contracts | `ExplorerActionsMenu` replaces table header and sits in the right corner of the breadcrumb row; `TransferModal` gains Downloads/Uploads tabs; `FloatingTransferTrigger` extended with upload direction and shared queue positions; `FolderNameDialog` new modal |
| Configuration touch | `tsconfig.web.json` allowlist entries for new rendered `.tsx` test files |
| Operational note | Restart `pnpm run dev` after implementation because shared code consumed by Main, new IPC channels, and `tsconfig.web.json` change (AGENTS.md rule 10) |

This plan adds upload transfers and folder creation to Prydrive. Uploads stream local files to Google Drive in bounded chunks without loading a full file into memory. They join the existing sequential FIFO transfer queue shared with downloads. Name conflicts are resolved with collision-safe names; existing items are never overwritten. Folder creation adds a single empty folder in the current Drive folder. All state is session-only memory.

## 1. Files and Responsibilities

### A. Shared Domain Logic (`src/shared/`)

- `src/shared/types.ts`
  - Add `UploadTransferItem` interface mirroring `DownloadTransferItem` with `sourcePath`, `resolvedName`, `nameReservationId`, and `direction: 'upload'`.
  - Extend `TransferStatus` type unchanged (already covers `queued`, `downloading`, `completed`, `failed`, `cancelled`).
  - Add `TransferDirection = 'download' | 'upload'`.
  - Add `IpcResult` error-code constants: `UPLOAD_SOURCE_UNAVAILABLE`, `UPLOAD_FILE_TOO_LARGE`, `UPLOAD_DESTINATION_UNAVAILABLE`, `UPLOAD_NAME_CONFLICT`, `UPLOAD_SESSION_EXPIRED`, `UPLOAD_PERMISSION_DENIED`, `UPLOAD_QUOTA_EXCEEDED`, `UPLOAD_RATE_LIMITED`, `UPLOAD_NETWORK_ERROR`, `FOLDER_NAME_CONFLICT`, `FOLDER_NAME_INVALID`, `FOLDER_DESTINATION_UNAVAILABLE`, `FOLDER_SESSION_EXPIRED`, `FOLDER_PERMISSION_DENIED`, `FOLDER_QUOTA_EXCEEDED`, `FOLDER_RATE_LIMITED`, `FOLDER_NETWORK_ERROR`, `FOLDER_UNKNOWN`.
  - Add `UploadStartParams` interface: `{ sourcePath: string; name: string; size: number; destinationFolderId: string; destinationFolderName: string }`.
  - Add `FolderCreateParams` interface: `{ name: string; parentFolderId: string }`.
  - Add `FolderCreateResult` interface: `{ id: string; name: string }`.
- `src/shared/ipc-channels.ts`
  - Add `UPLOAD_START: 'upload:start'`, `UPLOAD_CANCEL: 'upload:cancel'`, `UPLOAD_RETRY: 'upload:retry'`, `UPLOAD_CLEAR_FINISHED: 'upload:clear-finished'`, `FOLDER_CREATE: 'folder:create'`, `UPLOAD_PROGRESS_EVENT: 'upload:progress-event'`.
  - Keep `APP_CLOSE_REQUESTED`, `APP_CLOSE_CONFIRM`, `APP_CLOSE_CANCEL` unchanged; their semantics are extended by the queue manager to include uploads and folder creation.
- `src/shared/upload-helpers.ts` (new)
  - `normalizeUploadName(desiredName: string): { baseName: string; extension: string }` — splits on the last dot; no-extension names keep the whole string as base and empty extension.
  - `resolveCollisionSafeName(existingNames: string[], reservedNames: string[], desiredName: string): string` — appends ` (n)` before the final extension (or at end for extensionless names), skipping all names in both sets.
  - `compareDriveNames(a: string, b: string): boolean` — strict full-string equality; no case folding or Unicode normalization (FR-56).
  - `calculateTransferPercent` reuse — existing helper from `download-helpers.ts`; reused for upload progress.
  - `mapUploadErrorToCategory(err: unknown): UploadErrorCategory` — classifies Drive/provider errors into `session_expired | permission_denied | quota_exceeded | rate_limited | destination_unavailable | source_unavailable | file_too_large | invalid_folder_name | network_error | unknown` (FR-62).
  - `folderNameValidationError(name: string): string | null` — returns localized validation message for empty/whitespace-only names only (FR-41, FR-45, FR-48, FR-68).
- `src/shared/transfer-types.ts` (new)
  - Unified `TransferEntry` discriminant union `{ kind: 'download', ...DownloadTransferItem } | { kind: 'upload', ...UploadTransferItem }`.
  - `TransferQueueSummary` extended with `activeDirection?: TransferDirection`.
  - `partitionTransfersByDirection(transfers: TransferEntry[])` — separates downloads and uploads while preserving global FIFO positions.

### B. Main Process Core (`src/main/core/`)

- `src/main/core/upload-stream.ts` (new)
  - `streamFileUpload(options: FileUploadOptions): Promise<void>` — streams a local file to Drive using `drive.files.create` with `uploadType: 'resumable'` and `responseType: 'stream'`; reads the local file via `fs.createReadStream` in bounded chunks; reports `onProgress(transferredBytes, totalBytes)`; zero-byte file handled without division by zero; supports `AbortSignal` for cancellation; validates file size against 5 TB before transfer (FR-54, EC-51).
- `src/main/core/upload-queue-manager.ts` (new)
  - `UploadQueueManager` class mirroring `DownloadQueueManager` structure:
    - `queue: UploadTransferItem[]`, `activeTransfer: UploadTransferItem | null`, abort controllers map, progress listeners, removed-transfer-ids set, monitor timer (5s, runs only when in-flight).
    - `enqueue(params: UploadStartParams, now: () => number): UploadTransferItem` — captures destination folder, resolves collision-safe name against existing folder items plus in-flight reservations, creates entry in `queued` status, emits progress, triggers `processQueue`.
    - `processQueue(): Promise<void>` — strictly sequential, one transfer at a time across downloads and uploads; loads session via `TokenStorage`, builds Drive client via `GoogleAuthClient`, calls `streamFileUpload`, handles completion/failure/cancellation, cleans up partial Drive file on failure/cancel, starts next queued transfer.
    - `cancel(transferId: string): void` — aborts active stream or removes queued entry, releases name reservation, cleans up incomplete Drive file, emits progress.
    - `retry(transferId: string): void` — revalidates source (size/content), re-resolves collision-safe name from original base name against fresh listing + current reservations, resets attempt counters, rejoins queue tail.
    - `clearFinished(): void` — removes only completed/failed/cancelled entries.
    - `cancelAllAndClear(): void` — aborts active, cancels queued, cleans partial files, empties queue (used on disconnect/window close).
    - `hasInFlightTransfers(): boolean`, `getQueue(): UploadTransferItem[]`, `getQueueSummary()`.
    - `reserveName(folderId: string, name: string): string` — tracks in-flight name reservations per folder.
    - `releaseNameReservation(folderId: string, name: string): void`.
    - `revalidateNameBeforeStart(item): string` — re-lists destination folder, re-resolves next available name if occupied (FR-57, FR-92).
    - `cleanupIncompleteDriveFile(drive, driveFileId): Promise<void>` — deletes incomplete file with retry on transient failure (FR-61).
- `src/main/core/folder-creation-manager.ts` (new)
  - `FolderCreationManager` class:
    - `createFolder(params: FolderCreateParams, now: () => number): Promise<FolderCreateResult>` — re-lists destination, checks active items + in-flight upload reservations, calls `drive.files.create` for folder MIME, inserts result, handles duplicate race by removing only the just-created folder (FR-69, EC-64).
    - `validateFolderName(name: string): { valid: boolean; error?: string }` — trim + non-empty only; no OS character rules (FR-45, FR-48, EC-62, EC-63).
    - `isNameReservedByUpload(folderId: string, name: string): boolean` — checks in-flight upload reservations (FR-42, EC-65).
    - `cancelInFlight(): void` — aborts any in-flight creation request (FR-30, FR-70).
- `src/main/core/error-evaluator.ts`
  - Extend existing error categorization to include upload-specific codes; reuse `isAuthInvalidationError` pattern.
- `src/main/core/download-queue-manager.ts`
  - Extend `hasInFlightTransfers` to consider upload queue (shared with UploadQueueManager via a shared `TransferQueueCoordinator` or by having both managers register with a shared registry). Actually simpler: `AppIpcController` checks both download and upload queue managers; `closeConfirmation` cancels both.

### C. Main Process IPC (`src/main/ipc/`)

- `src/main/ipc/upload-ipc.ts` (new)
  - `UploadIpcController` class:
    - Registers `UPLOAD_START`, `UPLOAD_CANCEL`, `UPLOAD_RETRY`, `UPLOAD_CLEAR_FINISHED`, `FOLDER_CREATE`.
    - Forwards `UPLOAD_PROGRESS_EVENT` to Renderer window via `webContents.send`.
    - Each handler wraps the queue manager call in try/catch returning `IpcResult`.
    - `setMainWindow(window)`, `setQueueManagers(downloadQueueManager, uploadQueueManager, folderCreationManager)`.
- `src/main/ipc/download-ipc.ts`
  - No functional change; may import shared queue coordinator for close-confirmation integration.
- `src/main/ipc/app-ipc.ts`
  - Extend `hasInFlightTransfers` check to include upload queue and folder creation in flight (FR-33, FR-35, FR-71).

### D. Preload Bridge (`src/preload/`)

- `src/preload/index.ts`
  - Add `upload` namespace: `startUpload`, `cancelUpload`, `retryUpload`, `clearFinishedUploads`, `onProgress`.
  - Add `folder` namespace: `createFolder`.
  - Import new types from `../../shared/types`.

### E. Renderer Components (`src/renderer/src/components/`)

- `src/renderer/src/components/explorer/ExplorerActionsMenu.tsx` (new)
  - Menu inside the right corner of the explorer breadcrumb row (no separate row); two options: Create Folder, Upload Files (FR-1, FR-49, FR-50).
  - Keyboard operable, visible focus states, menu semantics; visible in all explorer states; disabled only during sign-out/teardown.
- `src/renderer/src/components/explorer/ExplorerBreadcrumbBar.tsx` (modified)
  - Breadcrumb path shrinks or scrolls inside the shared row so the right-aligned `ExplorerActionsMenu` stays fully visible (FR-50).
- `src/renderer/src/components/explorer/UnsupportedFolderNotice.tsx` (new)
  - Dismissible inline `role="status"` banner directly below the breadcrumb row at the top of the explorer content area; localized message; clears on dismissal, navigation, or clean drop (FR-51, FR-70).
- `src/renderer/src/components/modals/FolderNameDialog.tsx` (new)
  - Modal with focus trap; input auto-focused; Create/Cancel; trims input; shows validation/conflict/error messages; preserves name across theme/language (FR-38, FR-41, FR-42, FR-43, FR-44, FR-45, FR-64, FR-65, FR-66, EC-29, EC-30, EC-31, EC-32, EC-33, EC-38).
- `src/renderer/src/components/transfer/TransferModal.tsx` (modified)
  - Extend existing `DownloadQueueModal` into tabbed `TransferModal` with Downloads and Uploads tabs (FR-26, FR-27, FR-28, FR-29, FR-30, FR-31, FR-64).
  - Each tab lists its direction's entries grouped by status; queue positions from shared FIFO; clear-finished per tab; empty state per tab.
- `src/renderer/src/components/transfer/FloatingTransferTrigger.tsx` (modified)
  - Show upload direction indicator and progress when active transfer is an upload (FR-14, FR-80, FR-81).
  - Show shared queue position and total count across downloads and uploads (FR-53).
- `src/renderer/src/components/shell/CloseConfirmationModal.tsx` (modified)
  - Extend description to mention uploads and folder creation (FR-33, FR-34, FR-71).
- `src/renderer/src/components/shell/AppShell.tsx` (modified)
  - Wire new menu actions and dialog; pass upload/folder-creation callbacks; render `FolderNameDialog`; render tabbed `TransferModal`.
- `src/renderer/src/components/explorer/FileExplorer.tsx` (modified)
  - Wrap `ExplorerBreadcrumbBar` and the right-aligned `ExplorerActionsMenu` in one breadcrumb row (`data-testid="explorer-breadcrumb-row"`); remove the separate actions row from the scroll area; render `UnsupportedFolderNotice` directly below the breadcrumb row; wire drop handler; pass upload/folder-creation callbacks.
- `src/renderer/src/components/shell/MenuBar.tsx` (modified)
  - No change needed; upload actions live in Explorer Actions Menu (FR-1).

### F. Renderer Context / Hooks (`src/renderer/src/context/`)

- `src/renderer/src/context/DownloadContext.tsx` (modified)
  - Rename to `TransferContext` or extend to handle both directions; add `startUpload`, `cancelUpload`, `retryUpload`, `clearFinishedUploads`, `createFolder`, `isFolderCreating`, `folderCreationError`, `unsupportedFolderNotice`, `setUnsupportedFolderNotice`.
  - Subscribe to `upload:progress-event` IPC; maintain immutable FIFO transfer state for uploads alongside downloads.

### G. Renderer Hooks (`src/renderer/src/hooks/`)

- `src/renderer/src/hooks/useDriveExplorer.ts` (modified)
  - Expose `currentFolder` and `currentFolderId` for upload destination capture (FR-5, FR-6).
  - Expose drop event handler for file enumeration and directory filtering (FR-3, FR-4, FR-51).

### H. Tests (`tests/unit/`)

- `tests/unit/upload-helpers.test.ts` — pure helpers: name normalization, collision-safe naming, Drive name comparison, error mapping, folder-name validation.
- `tests/unit/upload-queue-manager.test.ts` — enqueue, FIFO processing, collision reservation, cancel, retry revalidation, source-unavailable, clear finished, cancel all, partial file cleanup, zero-byte file, 5 TB pre-check.
- `tests/unit/folder-creation-manager.test.ts` — validation, conflict detection, race reconciliation, re-listing before create, disabled submit, Drive rejection.
- `tests/unit/error-mapping.test.ts` — upload/folder error category mapping for all categories in EN/ES.
- `tests/unit/explorer-actions-menu.test.tsx` — rendered markup, two options order, keyboard operability, visibility in all states, localization.
- `tests/unit/unsupported-folder-notice.test.tsx` — rendered banner, dismiss, replace-not-stack, clear conditions, directory-only vs mixed drop.
- `tests/unit/folder-name-dialog.test.tsx` — rendered dialog, focus trap, validation, conflict, error, trim, Escape, focus restore, theme/language preservation.
- `tests/unit/transfer-modal-tabs.test.tsx` — rendered tabs, per-direction entries, queue positions, empty states, clear-finished per tab, tab selection logic.
- `tests/unit/floating-transfer-trigger-upload.test.tsx` — upload direction indicator, shared queue position, visibility predicate.
- `tests/unit/close-confirmation-uploads.test.tsx` — close confirmation includes uploads/folder creation; cancel keeps running; accept cleans up.
- `tests/unit/readme-documentation.test.ts` — existing suite extended to cover upload/folder-creation bullets.

### I. Documentation

- `README.md` — fold upload/folder-creation into existing feature bullet (keeping exactly nine bullets); update `Last updated: YYYY-MM-DD`.
- `MEMORY.md` — update current status with spec 016 progress.

## 2. Business Logic and Decoupled Functions

### A. Pure Upload Name Functions (`src/shared/upload-helpers.ts`)

```ts
export interface UploadNameParts {
  readonly baseName: string;
  readonly extension: string; // includes leading dot, e.g. '.pdf' or ''
}

export function normalizeUploadName(desiredName: string): UploadNameParts;

export function resolveCollisionSafeName(
  existingNames: string[],
  reservedNames: string[],
  desiredName: string
): string;

export function compareDriveNames(a: string, b: string): boolean;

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

export function mapUploadErrorToCategory(err: unknown): UploadErrorCategory;

export type UploadErrorMessage = {
  readonly en: string;
  readonly es: string;
};

export function getUploadErrorMessage(category: UploadErrorCategory): UploadErrorMessage;

export function folderNameValidationError(name: string): string | null;

export type FolderNameConflictCheck = {
  readonly conflicts: boolean;
  readonly reason: 'active_item' | 'upload_reservation' | null;
};

export function checkFolderNameConflict(
  name: string,
  activeItems: string[],
  reservedUploadNames: string[]
): FolderNameConflictCheck;
```

These functions have no dependency on Electron, React, IPC, storage providers, locale, time, or DOM. They are deterministic for a fixed input.

### B. Upload Stream Contract (`src/main/core/upload-stream.ts`)

```ts
export interface FileUploadOptions {
  readonly drive: drive_v3.Drive;
  readonly sourcePath: string;
  readonly fileName: string;
  readonly destinationFolderId: string;
  readonly totalBytes: number;
  readonly mimeType?: string;
  readonly onProgress?: (transferredBytes: number, totalBytes: number | null) => void;
  readonly signal?: AbortSignal;
}

export async function streamFileUpload(options: FileUploadOptions): Promise<void>;
```

Decoupled from the queue manager; accepts an injected `drive` client and `AbortSignal` for testability with mocks.

### C. Upload Queue Manager Contract (`src/main/core/upload-queue-manager.ts`)

```ts
export interface UploadStartParams {
  readonly sourcePath: string;
  readonly name: string;
  readonly size: number;
  readonly destinationFolderId: string;
  readonly destinationFolderName: string;
}

export interface UploadTransferItem {
  readonly id: string;
  readonly sourcePath: string;
  readonly name: string;          // collision-safe resolved name
  readonly resolvedName: string; // same as name; kept for symmetry
  readonly size: number;
  readonly transferredBytes: number;
  readonly totalBytes: number | null;
  readonly progressPercent: number;
  readonly status: TransferStatus;
  readonly destinationFolderId: string;
  readonly error?: string;
  readonly createdAt?: number;
  readonly terminalAt?: number;
}

export class UploadQueueManager {
  constructor(tokenStorage, googleClient, now?: () => number);
  enqueue(params: UploadStartParams): UploadTransferItem;
  cancel(transferId: string): void;
  retry(transferId: string): void;
  clearFinished(): void;
  cancelAllAndClear(): void;
  hasInFlightTransfers(): boolean;
  getQueue(): UploadTransferItem[];
  getQueueSummary(): { active: UploadTransferItem | null; queuedCount: number; totalCount: number };
  onProgress(listener: (item: UploadTransferItem) => void): () => void;
}
```

### D. Folder Creation Manager Contract (`src/main/core/folder-creation-manager.ts`)

```ts
export interface FolderCreateParams {
  readonly name: string;
  readonly parentFolderId: string;
}

export interface FolderCreateResult {
  readonly id: string;
  readonly name: string;
}

export class FolderCreationManager {
  constructor(driveClientFactory, now?: () => number);
  createFolder(params: FolderCreateParams): Promise<FolderCreateResult>;
  validateFolderName(name: string): { valid: boolean; error?: string };
  isNameReservedByUpload(folderId: string, name: string): boolean;
  cancelInFlight(): void;
  isCreating(): boolean;
}
```

### E. IPC Contracts

| Channel | Input | Output | Responsibility |
| :--- | :--- | :--- | :--- |
| `upload:start` | `UploadStartParams` | `IpcResult<UploadTransferItem>` | Enqueue a new upload |
| `upload:cancel` | `transferId: string` | `IpcResult<void>` | Cancel active or queued upload |
| `upload:retry` | `transferId: string` | `IpcResult<void>` | Retry failed/cancelled upload |
| `upload:clear-finished` | none | `IpcResult<void>` | Remove terminal upload entries |
| `folder:create` | `FolderCreateParams` | `IpcResult<FolderCreateResult>` | Create empty folder in Drive |
| `upload:progress-event` | `UploadTransferItem` | event (fire-and-forget) | Stream progress to Renderer |

Preload `upload` namespace mirrors these as promise-based invokes plus `onProgress` event listener.

## 3. Algorithm in Pseudocode

### A. Enqueue Upload with Collision-Safe Name

```text
enqueueUpload(params, now):
  destinationFolder = params.destinationFolderId
  existingNames = listDriveFolderNames(destinationFolder)   // active, non-trashed items
  reservedNames = getReservedUploadNames(destinationFolder)  // in-flight upload reservations
  safeName = resolveCollisionSafeName(existingNames, reservedNames, params.name)
  reserveName(destinationFolder, safeName)

  item = {
    id: generateId(now()),
    sourcePath: params.sourcePath,
    name: safeName,
    size: params.size,
    transferredBytes: 0,
    totalBytes: params.size,
    progressPercent: 0,
    status: 'queued',
    destinationFolderId: destinationFolder,
    createdAt: now()
  }

  queue.push(item)
  emitProgress(item)
  ensureMonitoringTimer()
  processQueue()
  return item
```

### B. Process Queue (Sequential, One Transfer at a Time)

```text
processQueue():
  if activeTransfer !== null: return
  next = queue.find(item => item.status === 'queued')
  if !next: return

  activeTransfer = next
  next.status = 'downloading'
  next.startedAt = now()
  emitProgress(next)

  controller = new AbortController()
  try:
    session = tokenStorage.loadSession()
    if !session: throw 'No active session'
    drive = googleClient.getDriveClient(session.refreshToken)

    // Pre-flight source validation
    if !sourceReadable(params.sourcePath): throw source_unavailable
    if params.size > 5_TB: throw file_too_large

    // Revalidate name just before starting (FR-57)
    safeName = revalidateNameBeforeStart(next)
    if safeName !== next.name:
      releaseNameReservation(next.destinationFolderId, next.name)
      next.name = safeName
      reserveName(next.destinationFolderId, safeName)

    await streamFileUpload({
      drive, sourcePath: next.sourcePath, fileName: next.name,
      destinationFolderId: next.destinationFolderId,
      totalBytes: next.size,
      onProgress: (transferred, total) => updateProgress(next, transferred, total),
      signal: controller.signal
    })

    // Upload completed successfully
    if controller.signal.aborted or next.status === 'cancelled':
      markTerminal(next, 'cancelled')
      cleanupIncompleteDriveFile(drive, createdDriveFileId)
    else:
      markTerminal(next, 'completed')
      next.progressPercent = 100
      invalidateDestinationCache(next.destinationFolderId)
      if destinationFolderIsCurrentFolder():
        insertUploadedFileIntoListing(next.name)
  catch err:
    if err.name === 'AbortError':
      markTerminal(next, 'cancelled')
      cleanupIncompleteDriveFile(...)
    else if err is source_unavailable:
      markTerminal(next, 'cancelled'); next.error = localized('source_unavailable')
    else:
      markTerminal(next, 'failed'); next.error = mapErrorToLocalizedMessage(err)
      cleanupIncompleteDriveFile(...)
  finally:
    releaseNameReservation(next.destinationFolderId, next.name)
    abortControllers.delete(next.id)
    activeTransfer = null
    stopMonitoringIfIdle()
    processQueue()  // start next queued transfer
```

### C. Cancel Upload

```text
cancelUpload(transferId):
  item = queue.find(id === transferId)
  if !item: return

  if item.status === 'downloading':
    abortController = abortControllers.get(transferId)
    if abortController: abortController.abort()
    cleanupIncompleteDriveFile(item.destinationFolderId, createdDriveFileId)
    markTerminal(item, 'cancelled')
  else if item.status === 'queued':
    releaseNameReservation(item.destinationFolderId, item.name)
    markTerminal(item, 'cancelled')

  emitProgress(item)
  stopMonitoringIfIdle()
  processQueue()
```

### D. Retry Upload

```text
retryUpload(transferId):
  item = queue.find(id === transferId)
  if !item or (item.status !== 'failed' and item.status !== 'cancelled'): return
  if isRetryBlockedByActiveDuplicate(queue, item): return

  // Revalidate source (FR-60)
  if !sourceReadable(item.sourcePath):
    item.status = 'cancelled'
    item.error = localized('source_unavailable')
    emitProgress(item)
    return

  // Reset attempt counters (FR-22, EC-68)
  item.status = 'queued'
  item.terminalAt = undefined
  item.error = undefined
  item.transferredBytes = 0
  item.progressPercent = 0

  // Re-resolve collision-safe name from original base name (FR-23, EC-67)
  existingNames = listDriveFolderNames(item.destinationFolderId)
  reservedNames = getReservedUploadNames(item.destinationFolderId)
  safeName = resolveCollisionSafeName(existingNames, reservedNames, item.name)
  releaseNameReservation(item.destinationFolderId, item.name)
  reserveName(item.destinationFolderId, safeName)
  item.name = safeName

  // Rejoin queue tail (FR-13)
  moveItemToTail(queue, item)
  emitProgress(item)
  ensureMonitoringTimer()
  processQueue()
```

### E. Create Folder

```text
createFolder(params, now):
  // Local validation only: trim + non-empty (FR-41, FR-45, FR-68)
  trimmed = params.name.trim()
  if trimmed is empty: return error 'invalid_folder_name'

  // Re-list destination before creating (FR-69, EC-72)
  activeItems = listDriveFolderNames(params.parentFolderId)   // non-trashed only
  reservedNames = getReservedUploadNames(params.parentFolderId)  // in-flight uploads

  if trimmed in activeItems or trimmed in reservedNames:
    return error 'name_conflict'   // keep dialog open, preserve input

  result = drive.files.create({
    name: trimmed,
    mimeType: 'application/vnd.google-apps.folder',
    parents: [params.parentFolderId],
    fields: 'id, name'
  })

  // Reconcile race: if a concurrent item with same name appeared (EC-64)
  if activeItems now contains trimmed (fresh check):
    drive.files.delete(fileId: result.id)  // remove only our just-created folder
    return error 'name_conflict'

  invalidateDestinationCache(params.parentFolderId)
  insertFolderIntoListing(result)  // sorted position, dedup against pagination
  return result
```

### F. Source Availability Check (FR-59, EC-23, EC-45, EC-46)

```text
isSourceAvailable(sourcePath):
  try:
    stat = fs.statSync(sourcePath)
    return stat.isFile() and stat.size >= 0
  catch:
    return false
```

### G. Close Confirmation Integration

```text
handleCloseRequest():
  if hasInFlightDownloads() or hasInFlightUploads() or folderCreationManager.isCreating():
    event.preventDefault()
    renderer.send(APP_CLOSE_REQUESTED)

confirmClose():
  downloadQueueManager.cancelAllAndClear()
  uploadQueueManager.cancelAllAndClear()
  folderCreationManager.cancelInFlight()
  allowClose = true
  window.close()

cancelClose():
  // nothing changes; all transfers keep running
```

## 4. Interface Design / API Contracts

### A. TypeScript Types (`src/shared/types.ts`)

```ts
export type TransferDirection = 'download' | 'upload';

export interface UploadTransferItem {
  readonly id: string;
  readonly sourcePath: string;
  readonly name: string;
  readonly size: number;
  readonly transferredBytes: number;
  readonly totalBytes: number | null;
  readonly progressPercent: number;
  readonly status: TransferStatus;
  readonly destinationFolderId: string;
  readonly destinationFolderName: string;
  readonly error?: string;
  readonly createdAt?: number;
  readonly terminalAt?: number;
}

export interface UploadStartParams {
  readonly sourcePath: string;
  readonly name: string;
  readonly size: number;
  readonly destinationFolderId: string;
  readonly destinationFolderName: string;
}

export interface FolderCreateParams {
  readonly name: string;
  readonly parentFolderId: string;
}

export interface FolderCreateResult {
  readonly id: string;
  readonly name: string;
}

export interface TransferEntry {
  readonly kind: TransferDirection;
  readonly id: string;
  readonly name: string;
  readonly status: TransferStatus;
  readonly progressPercent: number;
  readonly totalBytes: number | null;
  readonly transferredBytes: number;
  readonly createdAt?: number;
  readonly terminalAt?: number;
  readonly error?: string;
  // direction-specific fields...
}
```

### B. Uploads Tab Row Contract (inside TransferModal)

```
<transfer-row data-testid="upload-row-{id}">
  <icon-tile> file/document icon </icon-tile>
  <meta>
    <filename> {name} </filename>
    <progress-bar> {progressPercent}% </progress-bar>   // when active
    <telemetry> {transferred} / {total} · Queued #{position} </telemetry>   // when queued
    <terminal-time> {HH:MM:SS} </terminal-time>          // when finished
    <error> {localized reason} </error>                  // when failed/cancelled
  </meta>
  <actions>
    <cancel-btn> when downloading or queued
    <retry-btn> when failed or cancelled (disabled if blocked)
  </actions>
</transfer-row>
```

### C. Explorer Actions Menu Contract

```
<explorer-breadcrumb-row data-testid="explorer-breadcrumb-row" class="flex items-center">
  <ExplorerBreadcrumbBar (shrinkable min-w-0) />
  <explorer-actions-menu data-testid="explorer-actions-menu" class="shrink-0">
    <button data-testid="create-folder-btn"> Create Folder / Crear carpeta </button>
    <button data-testid="upload-files-btn"> Upload Files / Subir archivos </button>
  </explorer-actions-menu>
</explorer-breadcrumb-row>
```

No separate actions row exists. The breadcrumb path shrinks or scrolls so the menu stays fully visible without horizontal overflow. Visible in normal, loading, empty, error, paginated, scrolled, compact-width states. Disabled only during sign-out/teardown. Keyboard operable with visible focus.

### D. Unsupported Folder Notice Contract

```
<div role="status" data-testid="unsupported-folder-notice">
  {localized message: "Folders are not supported. Only files were uploaded." / "Las carpetas no son compatibles. Solo se subieron los archivos."}
  <dismiss-btn> Dismiss / Descartar </dismiss-btn>
</div>
```

Replaces previous notice; clears on dismissal, navigation, or clean drop.

### E. Folder Name Dialog Contract

```
<dialog role="dialog" aria-modal="true" data-testid="folder-name-dialog">
  <label> Create folder in "{currentFolderName}" </label>
  <input data-testid="folder-name-input" autoFocus value={trimmedName} />
  <validation-msg>{localized error or ''}</validation-msg>
  <button data-testid="folder-create-btn" disabled={creating}> Create / Crear </button>
  <button data-testid="folder-cancel-btn"> Cancel / Cancelar </button>
</dialog>
```

Focus trapped; Escape closes; focus returns to Create Folder option; name preserved across theme/language.

### F. Floating Transfer Trigger Extensions

- When active transfer is upload: badge color changes (blue → upload accent), direction label shows "Uploading" / "Subiendo".
- Queue position and total count: `{current} of {total}` across downloads + uploads.
- When no active but queued exist: shows first queued transfer and shared waiting count.

### G. Tabbed Transfer Modal Contract

- Two tabs: Downloads / Uploads (FR-26).
- Tab selection: Uploads tab selected when an upload is active and no download is active; otherwise Downloads (FR-29).
- Each tab lists only its direction's entries; queue positions use shared global FIFO (FR-64).
- Each tab has its own clear-finished action (FR-30).
- Empty state per tab when no entries (FR-31).

### H. IPC Payload Contracts

All Main → Renderer progress events use `IpcResult`-shaped snapshots (immutable copies). Renderer → Main invokes return `IpcResult<T>`.

## 5. Justified Technical Decisions

1. **D1 — Separate `UploadQueueManager` class instead of merging into `DownloadQueueManager`.**
   - *Discarded alternative:* Add upload fields to `DownloadQueueManager` and `DownloadTransferItem`.
   - *Why:* Keeps download and upload concerns separate, avoids polluting the existing download type with upload-only fields (`sourcePath`, `destinationFolderId`), and mirrors the existing class structure for testability. Both managers are coordinated by `AppIpcController` for close confirmation. NFR-9 (no regressions) is easier to guarantee.

2. **D2 — Reuse `TransferStatus` type unchanged; add `direction` discriminator in a unified `TransferEntry`.**
   - *Discarded alternative:* New status values like `uploading`.
   - *Why:* `TransferStatus` already covers all needed lifecycle states (`queued`, `downloading`, `completed`, `failed`, `cancelled`). Reusing it avoids touching existing status-dependent code (`partitionTransfersByStatus`, `isTerminalTransferStatus`, `formatTransferBytes`, `calculateTransferPercent`). The `kind: 'download' | 'upload'` discriminator separates directions where needed.

3. **D3 — Resumable streaming upload via `drive.files.create` with `uploadType: 'resumable'`.**
   - *Discarded alternative:* Simple `uploadType: 'multipart'` or `drive.files.copy`.
   - *Why:* Resumable uploads support streaming via `fs.createReadStream` in bounded chunks (NFR-1, FR-55), handle files up to 5 TB (FR-54), and allow cancellation via `AbortSignal` aborting the HTTP request. Multipart loads the whole file into memory; copy doesn't apply to local sources.

4. **D4 — Collision-safe naming resolves against both active Drive items and in-flight upload reservations.**
   - *Discarded alternative:* Resolve only against Drive items at enqueue time.
   - *Why:* FR-17 and FR-58 require that two queued uploads to the same folder with the same name get distinct names even before either starts. Reservations prevent a later upload from claiming a name an earlier queued upload will use.

5. **D5 — Revalidate name at upload start and before finalization.**
   - *Discarded alternative:* Trust the enqueue-time resolved name until completion.
   - *Why:* FR-57 and EC-22 require handling the case where another client or a folder creation claimed the name between enqueue and start/finalize. Revalidation assigns the next available collision-safe name without overwriting.

6. **D6 — Folder creation validates only trim + non-empty locally; defers all other name rules to Drive.**
   - *Discarded alternative:* Apply OS filesystem character/reserved-name/length restrictions.
   - *Why:* FR-48 and EC-62/EC-63 explicitly defer to Google Drive's own validation. Local restrictions would reject names Drive accepts and accept names Drive rejects, creating inconsistency.

7. **D7 — Folder creation re-lists the destination immediately before the `files.create` call.**
   - *Discarded alternative:* Trust the folder listing captured when the dialog opened.
   - *Why:* FR-69 and EC-72 require detecting a destination that became unavailable or a name that was taken between dialog open and submit. Re-listing provides a fresh authoritative check.

8. **D8 — On folder-creation race (concurrent duplicate), delete only the just-created empty folder.**
   - *Discarded alternative:* Abort before create and tell the user to pick another name.
   - *Why:* FR-69 and EC-64 require removing only Prydrive's own folder, leaving the concurrent item untouched. This is safe because the folder is empty (just created) and no uploads target it yet.

9. **D9 — Upload entries are session-only memory; no persistence.**
   - *Discarded alternative:* Save upload queue to disk for restore on restart.
   - *Why:* FR-25, EC-24, and decision 8 in the spec explicitly scope uploads to the active session. Persistence adds migration, stale-source, and orphaned-file complexity out of scope.

10. **D10 — Close confirmation extends to uploads and folder creation via `AppIpcController`.**
    - *Discarded alternative:* Separate confirmation dialog for uploads.
    - *Why:* FR-33 and FR-71 require including uploads and folder creation in the existing close confirmation. Reusing `AppIpcController` avoids duplicate dialogs and keeps one source of truth for close gating.

11. **D11 — `ExplorerActionsMenu` replaces the table header row and sits in the right corner of the breadcrumb row (Change 36).**
    - *Discarded alternative:* Keep a separate sticky actions row above the listing.
    - *Why:* FR-1 explicitly replaces the table column header, and Change 36 removes the separate actions row to free vertical space. The menu shares the breadcrumb row, right-aligned; the breadcrumb path shrinks or scrolls so the menu stays visible without overlap. FR-49 ensures visibility in all explorer states. The unsupported-folder notice renders directly below the breadcrumb row.

12. **D12 — Tabbed `TransferModal` replaces the single-tab `DownloadQueueModal`.**
    - *Discarded alternative:* Separate modal for uploads.
    - *Why:* US-5 and FR-26 require one modal with Downloads and Uploads tabs. Reusing the existing modal component structure minimizes regression surface (NFR-9).

13. **D13 — Pure helper functions for naming and error mapping; tested without DOM or provider.**
    - *Discarded alternative:* Embed naming logic in the queue manager class.
    - *Why:* NFR-8 requires deterministic verification with fixed inputs and simulated outcomes, without a live Drive account. Pure functions are directly unit-testable.

14. **D14 — Use `react-dom/server` static rendering for UI tests; no jsdom/Testing Library.**
    - *Discarded alternative:* Add jsdom + @testing-library/react.
    - *Why:* Existing rendered tests (Spec 001, 014, 015) use `renderToStaticMarkup` under Vitest. NFR-9 forbids new dependencies; static rendering verifies DOM order, attributes, classes, and localization parity without a browser.

## 6. Automated Testing Strategy

Test runner: existing Vitest (`pnpm test`) with Node environment. TDD order: add failing tests first (red), implement minimal production code to pass (green), then run full suite and type check. No new dependencies, no jsdom, no fake timers, no CI workflow changes (NFR-9).

### A. New Test File: `tests/unit/upload-helpers.test.ts`

Pure helper tests (no renderer, no Electron, no Drive):

1. `normalizeUploadName`: splits `report.pdf` → `{baseName: 'report', extension: '.pdf'}`; `archive.tar.gz` → `{baseName: 'archive.tar', extension: '.gz'}`; `README` → `{baseName: 'README', extension: ''}`; `.hidden` → edge case.
2. `resolveCollisionSafeName`: no conflict returns desired name; conflict with `report.pdf` returns `report (1).pdf`; two conflicts return `report (1).pdf` and `report (2).pdf`; extensionless `README` returns `README (1)`; reserved names are also skipped; Drive name comparison is case-sensitive (`Report.pdf` ≠ `report.pdf`).
3. `compareDriveNames`: strict equality; no case folding; no Unicode normalization; trashed items not passed in (caller filters).
4. `mapUploadErrorToCategory`: 401/invalid_grant → `session_expired`; 403 insufficientPermissions → `permission_denied`; storageQuotaExceeded → `quota_exceeded`; rateLimitExceeded → `rate_limited`; 404 on destination → `destination_unavailable`; ENOENT on source → `source_unavailable`; file > 5 TB → `file_too_large`; ECONNRESET/timeout → `network_error`; unknown → `unknown`.
5. `getUploadErrorMessage`: EN/ES messages for all categories; distinct strings per category.
6. `folderNameValidationError`: null for valid names; localized message for empty/whitespace-only; no rejection of OS-forbidden characters.

### B. New Test File: `tests/unit/upload-queue-manager.test.ts`

Mocked `TokenStorage`, `GoogleAuthClient`, `drive` client, `fs`:

1. Enqueue creates a `queued` entry with collision-safe name; emits progress; `processQueue` starts it.
2. FIFO order: two uploads to same folder with same name → `report (1).pdf`, `report (2).pdf`; reservations prevent duplicate names.
3. Active upload completion → `completed`, progress 100%, next queued starts automatically.
4. Zero-byte file → completes without division by zero; progress 0% while active, 100% on completion.
5. Cancel active → stream aborted, incomplete Drive file cleaned up, status `cancelled`, next queued starts.
6. Cancel queued → removed from queue, reservation released, status `cancelled`, active unaffected.
7. Retry failed → new attempt from byte 0, current size, re-resolved name, queue tail.
8. Retry with deleted source → stays cancelled with `source_unavailable`, no Drive request, Retry still available.
9. Source unavailable mid-upload → cancelled, cleanup, queue continues.
10. Clear finished → removes only completed/failed/cancelled; active and queued untouched.
11. Cancel all and clear → aborts active, cancels queued, empties queue (disconnect/close).
12. 5 TB pre-check → fails before transfer with `file_too_large`, queue continues.
13. Name revalidation before start → if another item took the name, next collision-safe name assigned.
14. Incomplete file cleanup retry on transient failure → retried before terminal state (FR-61).
15. `hasInFlightTransfers` false when queue empty → monitoring timer stops.

### C. New Test File: `tests/unit/folder-creation-manager.test.ts`

Mocked `drive` client:

1. Valid name → `drive.files.create` called with folder MIME; result returned; cache invalidated.
2. Empty/whitespace name → validation error, no Drive request, dialog stays open.
3. Name matches active item → conflict error, no creation, dialog stays open.
4. Name matches in-flight upload reservation → conflict error (EC-65).
5. Drive rejects name → error returned, dialog stays open, input preserved.
6. Race: concurrent item with same name appears after create → just-created folder deleted, conflict error, other item untouched (EC-64).
7. Creation during loading/error/paginated/scrolled listing → succeeds; row inserted; stale responses ignored (EC-54).
8. Follow-up listing refresh fails → folder stays visible, non-blocking warning, creation not reported failed (EC-55).
9. Duplicate submit while creating → only one folder created (EC-39).
10. Cancel in-flight on disconnect → creation aborted or awaited before sign-out (FR-70).

### D. New Test File: `tests/unit/error-mapping.test.ts`

- All 10 error categories have distinct EN and ES messages.
- Raw provider payloads never leak as primary message.
- Same category maps consistently across uploads and folder creation.

### E. New Rendered Test Files (via `react-dom/server` `renderToStaticMarkup`)

1. `tests/unit/explorer-actions-menu.test.tsx`: two buttons in order (Create Folder, Upload Files); localized labels; visible in loading/empty/error/compact; keyboard operability attributes; no horizontal overflow.
2. `tests/unit/unsupported-folder-notice.test.tsx`: banner rendered for directory-only drop; cleared for file-only drop; dismiss removes it; navigation clears it; replaces rather than stacks.
3. `tests/unit/folder-name-dialog.test.tsx`: role=dialog, aria-modal=true, focus trap markers, auto-focused input, Create/Cancel buttons, validation message, conflict message, error message, name preserved, Escape closes, focus returns to Create Folder.
4. `tests/unit/transfer-modal-tabs.test.tsx`: two tabs; Uploads tab selected when upload active/no download active; Downloads tab otherwise; per-direction entries only; queue positions from shared FIFO; clear-finished per tab; empty state per tab.
5. `tests/unit/floating-transfer-trigger-upload.test.tsx`: upload direction indicator; shared queue count; shows first queued when no active; hidden when nothing in flight.
6. `tests/unit/close-confirmation-uploads.test.tsx`: confirmation description mentions uploads/folder creation; cancel keeps them running; accept cancels and cleans up.

### F. Source Contract / Regression Tests

- No new `window.api` calls in Renderer outside `upload` and `folder` namespaces.
- No new IPC channels outside those declared.
- No changes to `download-helpers.ts` existing exports.
- `pnpm test` full suite passes; `pnpm run typecheck` passes including new `tsconfig.web.json` allowlist entries.

## 7. Traceability Matrix & Story Dependencies

### A. Requirement → Artifact → Tests

| Requirement | Implementation artifact | Verifying tests |
| :--- | :--- | :--- |
| FR-1 (Explorer Actions Menu: Create Folder, Upload Files, right corner of breadcrumb row, no separate row) | `ExplorerActionsMenu.tsx`; `ExplorerBreadcrumbBar.tsx`; `FileExplorer.tsx` breadcrumb row | `explorer-actions-menu.test.tsx`; `explorer-breadcrumbs.test.ts` |
| FR-2 (Upload Files opens native file picker) | `FileExplorer.tsx` drop/picker handler → `upload:start` IPC | integration: picker cancelled → no entry (EC-7) |
| FR-3 (Drop files enqueue as independent uploads) | `useDriveExplorer.ts` drop handler; `UploadQueueManager.enqueue` | `upload-queue-manager.test.ts` |
| FR-4 (Drop directories ignored; files uploaded; notice shown) | `UnsupportedFolderNotice.tsx`; drop handler filters directories | `unsupported-folder-notice.test.tsx` |
| FR-5 (Upload bound to active folder at enqueue) | `useDriveExplorer.ts` `currentFolderId` capture | `upload-queue-manager.test.ts` |
| FR-6 (Navigation doesn't change upload destination) | Destination folderId captured at enqueue; immutable on item | `upload-queue-manager.test.ts` (EC-9, EC-10) |
| FR-7 (Multiple files, one entry each, no count cap) | `UploadQueueManager.enqueue` per file | `upload-queue-manager.test.ts` (EC-52) |
| FR-8 (One file failure doesn't block others) | Per-item error handling; `processQueue` continues | `upload-queue-manager.test.ts` (EC-53) |
| FR-9 (FIFO shared queue, one active at a time) | `UploadQueueManager.processQueue` sequential | `upload-queue-manager.test.ts` |
| FR-10 (Progress: name, bytes, total, percent; 0–100; zero-byte) | `streamFileUpload` `onProgress`; `calculateTransferPercent` | `upload-queue-manager.test.ts` (EC-1, EC-20) |
| FR-11 (Completion: mark completed, invalidate cache, insert into visible listing) | `UploadQueueManager` completion branch; `useDriveExplorer` invalidation | `upload-queue-manager.test.ts` |
| FR-12 (Failure: mark failed, localized reason, abort, cleanup partial, queue continues) | `UploadQueueManager` catch branch; `mapUploadErrorToCategory` | `upload-queue-manager.test.ts` (EC-11) |
| FR-13 (Completion/failure/cancellation starts next queued) | `processQueue` in `finally` | `upload-queue-manager.test.ts` |
| FR-14 (Floating trigger visible while active/queued) | `FloatingTransferTrigger` visibility predicate | `floating-transfer-trigger-upload.test.tsx` |
| FR-15 (Floating trigger hidden when idle) | Same predicate; no timer | `floating-transfer-trigger-upload.test.tsx` |
| FR-16 (Collision-safe name on enqueue) | `resolveCollisionSafeName` + reservation | `upload-helpers.test.ts`; `upload-queue-manager.test.ts` (EC-2, EC-3) |
| FR-17 (Distinct names for multiple same-name queued uploads) | Reservations tracked per folder | `upload-queue-manager.test.ts` |
| FR-18 (Never overwrite existing item) | New `files.create` only; no `files.update` | `upload-queue-manager.test.ts` |
| FR-19 (No extension → counter at end; multiple dots → before final ext) | `normalizeUploadName` + `resolveCollisionSafeName` | `upload-helpers.test.ts` (EC-4, EC-5) |
| FR-20 (Cancel active: stop, cleanup, cancelled, next starts) | `UploadQueueManager.cancel` | `upload-queue-manager.test.ts` (EC-12) |
| FR-21 (Cancel queued: remove, release reservation, cancelled) | `UploadQueueManager.cancel` queued branch | `upload-queue-manager.test.ts` (EC-13) |
| FR-22 (Retry: new attempt from byte 0, same source, current size) | `UploadQueueManager.retry` | `upload-queue-manager.test.ts` (EC-68) |
| FR-23 (Retry: revalidate source, re-resolve name, queue tail) | `UploadQueueManager.retry` | `upload-queue-manager.test.ts` (EC-67) |
| FR-24 (Clear finished: only terminal entries removed) | `UploadQueueManager.clearFinished` | `upload-queue-manager.test.ts` (EC-18) |
| FR-25 (Session-only memory) | No persistence; queue in memory | source-contract review; `upload-queue-manager.test.ts` |
| FR-26 (Tabbed modal: Downloads, Uploads) | `TransferModal.tsx` two tabs | `transfer-modal-tabs.test.tsx` |
| FR-27 (Grouped by status: active, queued, failed, cancelled, completed) | `partitionTransfersByStatus` per direction | `transfer-modal-tabs.test.tsx` |
| FR-28 (Upload row: name, size, status, progress, queue position, terminal time, reason) | `TransferModal` row markup | `transfer-modal-tabs.test.tsx` |
| FR-29 (Tab selection: Uploads when upload active/no download active) | `TransferModal` default tab logic | `transfer-modal-tabs.test.tsx` (EC-27) |
| FR-30 (Clear-finished per tab) | `TransferModal` per-tab clear action | `transfer-modal-tabs.test.tsx` |
| FR-31 (Empty state per tab) | `TransferModal` empty-state rendering | `transfer-modal-tabs.test.tsx` (EC-26) |
| FR-32 (Disconnect: cancel all uploads, cleanup, clear queue, close dialog) | `AppIpcController` + `UploadQueueManager.cancelAllAndClear` + `FolderCreationManager.cancelInFlight` | `close-confirmation-uploads.test.tsx` (EC-15) |
| FR-33 (Close confirmation includes uploads + folder creation) | `AppIpcController.hasInFlightTransfers` extended | `close-confirmation-uploads.test.tsx` (EC-16, EC-60) |
| FR-34 (Cancel close: keep running; accept: cancel and clean) | `AppIpcController.cancelClose` / `confirmClose` | `close-confirmation-uploads.test.tsx` |
| FR-35 (No confirmation when idle) | `AppIpcController` short-circuits | `close-confirmation-uploads.test.tsx` |
| FR-36 (EN/ES for all upload/folder strings) | `translations.ts` entries; rendered tests in both languages | all rendered test files |
| FR-37 (Create Folder opens Folder Name Dialog) | `FileExplorer.tsx` → `FolderNameDialog` | `folder-name-dialog.test.tsx` |
| FR-38 (Dialog identifies current folder; Create/Cancel) | `FolderNameDialog.tsx` | `folder-name-dialog.test.tsx` |
| FR-39 (Create in folder active at dialog open; navigation blocked) | Dialog modal blocks navigation; folderId captured at open | `folder-name-dialog.test.tsx` |
| FR-40 (Created folder inserted in listing; cache invalidated; dedup; selection/history preserved) | `FolderCreationManager.createFolder` + `useDriveExplorer` | `folder-creation-manager.test.ts` |
| FR-41 (Empty/whitespace name → validation message, dialog open) | `folderNameValidationError` | `folder-creation-manager.test.ts` (EC-29, EC-71) |
| FR-42 (Name conflict with active item or upload reservation → dialog open) | `checkFolderNameConflict` + upload reservations | `folder-creation-manager.test.ts` (EC-31, EC-65) |
| FR-43 (Drive rejection → dialog open, name preserved, localized error) | `FolderCreationManager.createFolder` catch | `folder-creation-manager.test.ts` (EC-32) |
| FR-44 (Cancel/Escape closes dialog; focus to Create Folder) | `FolderNameDialog.tsx` Escape handler | `folder-name-dialog.test.tsx` (EC-33) |
| FR-45 (Trim whitespace before validate/create) | `folderNameValidationError` + create trims | `folder-creation-manager.test.ts` (EC-30) |
| FR-46 (New folder openable as upload destination) | Folder appears in listing; `useDriveExplorer` navigation | `folder-creation-manager.test.ts` (EC-37) |
| FR-47 (Folder creation doesn't alter transfers) | Separate manager; no queue manager calls | `folder-creation-manager.test.ts` (EC-35) |
| FR-48 (Selection, navigation history unchanged) | `useDriveExplorer` state untouched by creation | `folder-creation-manager.test.ts` |
| FR-49 (Menu visible in all explorer states; disabled only on teardown) | `ExplorerActionsMenu.tsx` rendering | `explorer-actions-menu.test.tsx` |
| FR-50 (Menu in right corner of breadcrumb row, no overflow/overlap; localized; keyboard operable) | `ExplorerActionsMenu.tsx` + `ExplorerBreadcrumbBar.tsx` markup | `explorer-actions-menu.test.tsx`; `explorer-breadcrumbs.test.ts` |
| FR-51 (Directory-only drop: no entry; notice for directories; non-file unchanged) | Drop handler + `UnsupportedFolderNotice` | `unsupported-folder-notice.test.tsx` (EC-28, EC-42) |
| FR-52 (Notice: directly below breadcrumb row; dismissible role=status; localized; replace-not-stack; clears) | `UnsupportedFolderNotice.tsx`; `FileExplorer.tsx` placement | `unsupported-folder-notice.test.tsx` (EC-43, EC-44) |
| FR-53 (Floating trigger: direction, name, progress, queue position, total count) | `FloatingTransferTrigger.tsx` extensions | `floating-transfer-trigger-upload.test.tsx` (EC-69, EC-70) |
| FR-54 (Any batch count; 5 TB per-file limit; file-too-large before transfer) | `UploadQueueManager.enqueue` + size pre-check | `upload-queue-manager.test.ts` (EC-51, EC-52) |
| FR-55 (Bounded chunk streaming; 100 ms responsiveness) | `streamFileUpload` `fs.createReadStream` chunks | `upload-queue-manager.test.ts` (EC-20) |
| FR-56 (Drive name semantics: full string, no case fold/normalization; ignore trashed) | `compareDriveNames`; caller filters trashed | `upload-helpers.test.ts` |
| FR-57 (Revalidate at start and before finalize; next available name) | `revalidateNameBeforeStart` | `upload-queue-manager.test.ts` (EC-22, EC-67) |
| FR-58 (Reserve name for queued upload) | `reserveName` / `releaseNameReservation` | `upload-queue-manager.test.ts` (EC-65, EC-66) |
| FR-59 (Source unavailable: cancel before Drive request; localized; continue queue) | `isSourceAvailable` pre-check + mid-upload check | `upload-queue-manager.test.ts` (EC-23, EC-45, EC-46) |
| FR-60 (Retry with missing source: stays cancelled; no Drive request; Retry available) | `UploadQueueManager.retry` source check | `upload-queue-manager.test.ts` (EC-14) |
| FR-61 (Cleanup retry on transient failure; never expose incomplete as completed) | `cleanupIncompleteDriveFile` retry logic | `upload-queue-manager.test.ts` |
| FR-62 (Error taxonomy: 10 categories, EN/ES) | `mapUploadErrorToCategory` + `getUploadErrorMessage` | `error-mapping.test.ts` |
| FR-63 (Localized category as primary message; no raw payloads; Retry on failed/cancelled) | `TransferModal` error display + retry button | `transfer-modal-tabs.test.tsx` |
| FR-64 (Queue positions from shared FIFO; per-tab direction filtering) | `getTransferQueueSummary` extended + per-tab partition | `transfer-modal-tabs.test.tsx` |
| FR-65 (Folder Name Dialog: modal, focus trap, auto-focus, blocks explorer/drop/shortcuts/modal) | `FolderNameDialog.tsx` + `FileExplorer` modal gating | `folder-name-dialog.test.tsx` (EC-57, EC-58) |
| FR-66 (Duplicate submit protection; creating state; idempotent Create/Cancel) | `FolderCreationManager` isCreating flag | `folder-creation-manager.test.ts` (EC-39) |
| FR-67 (Create during loading/error/paginated/scrolled; stale response guard; success announcement; refresh failure warning) | `FolderCreationManager` + `useDriveExplorer` stale guards | `folder-creation-manager.test.ts` (EC-54, EC-55, EC-56) |
| FR-68 (Local validation: trim + non-empty only; no OS rules; Drive decides) | `folderNameValidationError` | `folder-creation-manager.test.ts` (EC-62, EC-63) |
| FR-69 (Re-list before create; check active + reservations; reconcile concurrent duplicate) | `FolderCreationManager.createFolder` | `folder-creation-manager.test.ts` (EC-64) |
| FR-70 (Disconnect with dialog open or creation in flight: close dialog, cancel/await) | `FolderCreationManager.cancelInFlight` + dialog close | `folder-creation-manager.test.ts` (EC-61) |
| FR-71 (Close with only dialog open: close without folder; close with creation in flight: confirmation) | `AppIpcController` + `FolderCreationManager.isCreating` | `close-confirmation-uploads.test.tsx` (EC-59, EC-60) |
| FR-72 (Open new folder; uploads bind to it) | `useDriveExplorer` navigation into new folder | `folder-creation-manager.test.ts` (EC-37) |

NFR-1: `streamFileUpload` bounded chunks; no whole-file buffering → `upload-queue-manager.test.ts` (EC-20).
NFR-2: Progress from actual bytes; 0–100; zero-byte no div-by-zero → `calculateTransferPercent` + `upload-queue-manager.test.ts` (EC-1).
NFR-3: Security boundary: Main-process only for SDK/fs; Renderer via typed IPC → source-contract review; `preload/index.ts` namespace boundaries.
NFR-4: Swiss Archive design tokens; no new visual system → `ExplorerActionsMenu`, `FolderNameDialog`, `TransferModal` reuse existing classes.
NFR-5: Keyboard operable, focus states, dialog/menu semantics, tab semantics → rendered tests with attributes.
NFR-6: EN/ES parity for all new labels/notices/statuses/errors → rendered tests in both languages.
NFR-7: No incomplete file visible; no overwrite; queue continues → `upload-queue-manager.test.ts` cancellation/failure paths.
NFR-8: Deterministic verifiability without live Drive → pure helpers + mocked Drive client tests.
NFR-9: No regressions; no new dependency; no CI change → full `pnpm test` + `pnpm run typecheck`; existing suites untouched.
NFR-10: Folder creation: exactly one folder or nothing → `folder-creation-manager.test.ts`.
NFR-11: Provider-agnostic boundary via typed IPC; Drive SDK isolated in Main → `upload-ipc.ts`, `upload-stream.ts`, `folder-creation-manager.ts` in `src/main/`.

### B. User Story → Task Mapping and Dependencies

| Task | User Story | Delivers | Depends on |
| :--- | :--- | :--- | :--- |
| **T1** | US-1, US-2, US-3 | Shared upload helpers (`upload-helpers.ts`); upload stream (`upload-stream.ts`); upload queue manager (`upload-queue-manager.ts`); upload IPC controller (`upload-ipc.ts`); new IPC channels + preload `upload` namespace; error mapping; unit tests for helpers, queue manager, error mapping | Approved Spec 016 |
| **T2** | US-5, US-6 | `ExplorerActionsMenu.tsx`; `UnsupportedFolderNotice.tsx`; tabbed `TransferModal.tsx`; `FloatingTransferTrigger.tsx` extensions; `CloseConfirmationModal.tsx` extensions; `FileExplorer.tsx` header replacement + drop wiring; unit tests for menu, notice, modal tabs, trigger, close confirmation | T1 |
| **T3** | US-7 | `FolderNameDialog.tsx`; `FolderCreationManager` (`folder-creation-manager.ts`); `folder:create` IPC + preload `folder` namespace; `AppShell.tsx` dialog wiring; unit tests for dialog, folder creation manager, error mapping for folder errors | T1 |
| **T4** | US-4, US-6 | `DownloadContext.tsx` → `TransferContext` extensions (startUpload, cancelUpload, retryUpload, clearFinishedUploads, createFolder, folder creation state); `AppShell.tsx` integration of upload + folder creation flows; disconnect/window-close integration; end-to-end render tests; README/MEMORY updates | T1, T2, T3 |

There are 7 User Stories mapped to 4 vertical-slice tasks. Technical dependencies: T1 (core upload machinery) has no dependencies. T2 (UI surfaces) depends on T1 for IPC channels and types. T3 (folder creation) depends on T1 for shared patterns (IPC, queue manager structure, error mapping). T4 (integration + context) depends on T1, T2, T3. Within each task, implementation order is: pure helper tests (red) → minimal production code (green) → queue manager tests (red) → implementation → UI tests (red) → component implementation → integration → full suite/typecheck/README. No task may start before this plan and `tasks.md` exist; no code is written during the planning phase.
