# Spec 012 — Download Transfers Manager and Row Action Controls
Status: approved

## Context and Goal
While users can explore Google Drive cloud assets and inspect detailed metadata, downloading files and folders to local disk currently requires manual actions or lacks native streaming visibility. Furthermore, users cannot easily monitor concurrent transfer progress, cancel active downloads, or open downloaded files without navigating away from the workspace.

This specification defines a comprehensive **Download Transfers Manager** for Prydrive. Every real file and folder row receives a dedicated `26px × 26px` **Download Action Button** at its trailing end (alongside the Details button). When downloading begins, a persistent **Floating Transfer Trigger** appears in the bottom-right corner of the explorer canvas: in resting state, it displays a compact Drive icon with a download arrow badge; upon hovering, it expands horizontally to the left as an archival `260px` progress pill displaying the active file name and live progress bar; upon clicking, it opens a centered **Download Queue Modal** with full lifecycle controls (cancel, retry, open containing folder, clear completed). Additionally, a new **Settings Action Button** in the top navigation bar enables users to configure their default local download folder, Google Workspace files provide standard export format choices, and folder downloads automatically stream all contents into an on-the-fly compressed archive.

## Users
- **Desktop File Manager:** An authenticated user who frequently retrieves individual files, workspace documents, and complete directory structures from Google Drive directly to local disk with immediate feedback.
- **Power Downloader:** A user initiating batch or multi-item downloads who requires a centralized queue to inspect progress, cancel stalled operations, or access finished downloads in their local file explorer.

## User Stories
- **US-1 (Row Download Action Button & Clearance):** As an authenticated user, I want every file and folder row in the explorer table to display a compact, accessible download button at its trailing end (alongside the details button with adequate right clearance) so that I can initiate downloads with a single click without selecting rows or opening context menus.
- **US-2 (Folder Archive Streaming Download):** As an authenticated user, I want clicking download on a folder row to recursively retrieve all nested files and subdirectories and save them locally as a compressed archive (`.zip`) with resilience against individual file errors so that directory structures are preserved.
- **US-3 (Google Workspace Export Formats):** As an authenticated user, I want clicking download on a Google Docs, Sheets, or Slides file to open a format menu so that I can choose whether to download it as PDF, Word, Excel, or PowerPoint.
- **US-4 (Floating Transfer Trigger & Hover Expansion):** As an authenticated user, I want a floating widget in the bottom-right corner of the explorer canvas that only appears when downloads are active or in queue, shows a compact Drive icon in resting state, and expands horizontally to the left on hover (`260px`) showing the active item's name and progress bar so that I have subtle, non-intrusive transfer awareness.
- **US-5 (Centered Download Queue Modal):** As a user, I want clicking the floating transfer widget to open a Swiss Archive modal listing all active, queued, completed, and failed downloads with individual control actions (cancel, retry, open folder) and a clear completed action, pausing any auto-hide timers while open.
- **US-6 (Configurable Default Download Directory):** As a user, I want a settings button in the top bar to inspect and modify my default download directory so that files land in my preferred folder without prompting on every download.
- **US-7 (Bilingual Localization Parity):** As an international user, I want all download button tooltips, transfer state badges, progress indicators, modal controls, export menus, and settings dialogs to be fully localized in English (`en`) and Spanish (`es`).
- **US-8 (Cached OAuth Client & Folder Navigation Performance):** As an authenticated user navigating directories and initiating downloads, I want Google API requests to reuse an in-memory authenticated OAuth client and access token so that folder listings and downloads avoid redundant token exchange round-trips on every click.
- **US-9 (Queue Deduplication & Collision-Safe Re-Enqueuing):** As a user clicking download across files and folders while transfers are running, I want duplicate clicks on items already waiting in the queue to be omitted while still allowing at most one queued re-download of an item that is currently downloading, without ever overwriting files on disk.
- **US-10 (Cancel Active & Queued Downloads on Disconnect):** As an authenticated user disconnecting my Google account, I want any in-flight download stream to be immediately aborted with partial files cleaned up and all pending queued transfers cancelled and cleared so that no background transfers continue or leak across account sessions.
- **US-11 (Remote Deletion Detection, In-Flight Monitoring & Auto-Refresh):** As an authenticated user downloading files or folders, I want Prydrive to monitor in-flight transfers automatically while downloads are running (and on manual Refresh) so that if an item is trashed or deleted on Google Drive, its download is immediately aborted and removed (cleaning up partial files), a clear bilingual notification is shown, and the explorer refreshes automatically.
- **US-12 (Close-Window Confirmation with In-Flight Downloads):** As an authenticated user with downloads in progress, I want Prydrive to warn me before closing the window so that an accidental close does not silently interrupt transfers, while still letting me explicitly confirm and cancel everything before exiting.
- **US-13 (Queued Transfer Retargeting on Folder Change):** As an authenticated user changing my default download directory while multiple downloads are queued, I want transfers still waiting in the queue to follow the new folder so that they land in my newly chosen location without restarting the app or re-adding them.

## Definitions
- **Download Action Button:** A `26px × 26px` square button with visible 1px structural border and download icon (`Download`) positioned at the trailing end of every real file and folder row immediately preceding the details button.
- **Floating Transfer Trigger:** A floating UI control anchored to the bottom-right corner of the explorer canvas (`bottom-3 right-3`), visible strictly when one or more transfers are active or queued.
- **Transfer Hover Pill:** An expanded horizontal state of the floating trigger (`260px` width) that slides open to the left on mouse hover, presenting the active filename, percentage, and visual progress bar.
- **Download Queue Modal:** An elevated Swiss Archive modal dialog opened by clicking the floating trigger, providing granular visibility and lifecycle management for all current and recent transfers.
- **Folder Archive Streaming:** The automated process of recursively fetching a cloud directory's hierarchy and streaming its contents into a standard `.zip` file on disk.
- **Sequential Queue:** Execution mode where downloads run strictly one at a time (FIFO); subsequent requests remain in queued status until the active item completes or cancels.
- **In-Flight Transfer:** Any transfer whose status is `downloading` or `queued`; entries already `completed`, `failed`, or `cancelled` are not considered in flight.

## Functional Requirements
- **FR-1:** THE SYSTEM SHALL render a persistent `26px × 26px` Download Action Button with a 1px structural border (`border-[#C9C6BD] dark:border-[#2C323D]`) and surface background (`bg-[#FFFFFF] dark:bg-[#181C23]`) matching top utility controls at the trailing end of each real file and folder row, placed immediately to the left of the Details Action Button, maintaining a combined trailing clearance (`pr-16`, 64px) from the right edge to avoid obstruction by lateral panel toggle chevrons.
- **FR-2:** WHILE hovering over the Download Action Button of any row, THE SYSTEM SHALL visually emphasize the button with Swiss Archive hover border and accent color transitions (`hover:border-[#1B44E8] dark:hover:border-[#3B66FF] hover:bg-[#ECEAE3] dark:hover:bg-[#1E232C] hover:text-[#1B44E8] dark:hover:text-[#3B66FF]`) displaying a localized native tooltip (`Descargar` in `es` / `Download` in `en`).
- **FR-3:** WHEN the user clicks or activates the Download Action Button (via `Enter` or `Space` key), THE SYSTEM SHALL:
  1. Prevent event propagation (`stopPropagation`) so that table row selection and double-click navigation states are not altered.
  2. For standard binary files: immediately enqueue the item into the download queue.
  3. Execute transfers strictly sequentially (one active download at a time, without parallel concurrency); subsequent items remain in `queued` status and start automatically when the active transfer completes or is cancelled.
  4. Emit real-time progress events tracking transferred bytes, total size, and completion status.
- **FR-4:** IF the item initiated for download is a folder, THEN THE SYSTEM SHALL recursively traverse all nested subdirectories and files, streaming them into a compressed `.zip` archive named after the folder, saved directly to the user's default download directory.
- **FR-5:** IF the item initiated for download is a Google Workspace proprietary file (Google Docs, Sheets, Slides), THEN clicking the download button SHALL open a compact format export menu anchored to the button:
  1. For Google Docs: options to download as `PDF (.pdf)` or `Word (.docx)`.
  2. For Google Sheets: options to download as `Excel (.xlsx)` or `PDF (.pdf)`.
  3. For Google Slides: options to download as `PowerPoint (.pptx)` or `PDF (.pdf)`.
  4. Upon selecting an export format, the system enqueues the item and exports it in the chosen binary format.
- **FR-6:** WHILE one or more downloads are active or in queue, THE SYSTEM SHALL display a Floating Transfer Trigger in the bottom-right corner of the explorer canvas (`bottom-3 right-3`):
  1. In resting state, THE SYSTEM SHALL render the trigger as a compact geometric card (`40px × 40px`, `rounded-[6px]`) displaying the Google Drive emblem accompanied by a download indicator badge in its bottom-right corner.
  2. WHILE the user hovers over the Floating Transfer Trigger, THE SYSTEM SHALL expand the trigger smoothly to the left into a horizontal transfer pill of exactly `260px` width displaying the actively downloading item's name, visual progress bar, and queue index (e.g. `1 de 3` / `1 of 3`).
  3. WHEN all downloads complete or are cancelled, THE SYSTEM SHALL hide the Floating Transfer Trigger after a 4-second completion grace period, UNLESS the Download Queue Modal is open. *(Superseded by Spec 014 FR-17 and FR-18: hide immediately with no timer, never disturbing the open modal.)*
- **FR-7:** WHEN the user clicks the Floating Transfer Trigger, THE SYSTEM SHALL open the centered **Download Queue Modal** displaying:
  1. A technical index header strip (`TRANSFERENCIAS // DESCARGAS` in `es` / `TRANSFERS // DOWNLOADS` in `en`) with a close action `[ESC]`.
  2. A scrollable transfer items list separated into active, queued, failed, cancelled, and completed entries (cancelled transfers SHALL NOT be presented under the completed section).
  3. For the active item: filename, localized category, live transfer progress bar, transferred bytes vs total bytes, and a **Cancel** action button.
  4. For queued items: filename, localized category, formatted file size, queue position, and a **Cancel** action button.
  5. For completed items: filename, formatted file size, completion timestamp, and an **Open Containing Folder** action button (`Mostrar en carpeta`).
  6. For failed items: filename, failure error summary, and a **Retry** action button.
  7. A global action to **Clear Completed** transfers from the list.
- **FR-8:** WHILE the Download Queue Modal is open, THE SYSTEM SHALL freeze the 4-second auto-hide grace period, keeping the floating trigger and modal visible until the user closes the modal. *(Superseded by Spec 014 FR-17 and FR-18: no timer exists to freeze.)*
- **FR-9:** THE SYSTEM SHALL close the Download Queue Modal upon pressing `Escape`, clicking the close button in the header strip, or clicking anywhere outside the modal dialog.
- **FR-10:** THE SYSTEM SHALL render a dedicated **Settings Action Button** within the top menu bar utility cluster positioned between Theme and About (`[Refresh] -> [Language] -> [Theme] -> [Settings] -> [About] -> [Disconnect]`) using a `Settings` gear icon (`w-3.5 h-3.5`): *(Extended by Spec 014 FR-1: a Download History action is inserted between Settings and About.)*
  1. Clicking Settings opens a centered Swiss Archive `DownloadSettingsModal` dialog.
  2. The dialog displays the current default download directory in a selectable monospace input.
  3. The dialog provides an **Examine / Change Folder** button (`Examinar...` / `Browse...`) that opens the native OS directory picker dialog (`dialog.showOpenDialog`) to select a new destination path.
  4. The dialog provides a **Restore Default** button (`Restablecer` / `Reset`) to revert to the system `Downloads` folder.
  5. THE SYSTEM SHALL resolve the default download directory exclusively from the persisted `download-settings.json` value or the operating-system `Downloads` folder, and SHALL NOT read it from environment variables (e.g. `DEFAULT_DOWNLOAD_DIR`).
  6. THE SYSTEM SHALL display a secondary bilingual clarification inside the dialog stating that changing the folder also moves downloads still waiting in the queue to the new location, while the download already in progress finishes in its previous folder, using the existing hint typography (FR-12, FR-18, NFR-1).
- **FR-11:** WHILE the user is viewing the virtual parent directory row (`"..."`), THE SYSTEM SHALL NOT render any Download Action Button.
- **FR-12:** THE SYSTEM SHALL ensure all button tooltips, status badges, modal titles, progress text, export menu labels, and folder selection dialogs maintain 100% bilingual parity across English (`en`) and Spanish (`es`).
- **FR-13:** WHILE a user session is active in the Electron Main Process, THE SYSTEM SHALL reuse an in-memory authenticated `OAuth2Client` instance keyed by the active `refreshToken` across all Google Drive API operations (`listDirectory`, `fetchStorageQuota`, `fetchUserProfile`, and download streams):
  1. WHEN a Drive API operation is requested using the same `refreshToken`, THE SYSTEM SHALL reuse the cached `OAuth2Client` and its valid in-memory `access_token`, avoiding redundant OAuth token exchange round-trips on every folder navigation or download request.
  2. WHEN the user disconnects or initiates a request with a different `refreshToken`, THE SYSTEM SHALL immediately clear and replace the cached `OAuth2Client` instance.
  3. IF a Drive API request using the cached client fails with an authentication or revocation error (`401` / `invalid_grant`), THEN THE SYSTEM SHALL clear the cached `OAuth2Client` so subsequent operations re-authenticate cleanly.
- **FR-14:** THE SYSTEM SHALL deduplicate pending download requests by item identity (`driveItemId` + `exportMimeType`) while preserving collision-safe filenames across active and queued transfers:
  1. IF a download request targets an item (`driveItemId` + `exportMimeType`) that already has an entry in `queued` status, THEN THE SYSTEM SHALL omit creating a duplicate entry and return the existing `queued` transfer record without altering queue order.
  2. WHEN a download request targets an item (`driveItemId` + `exportMimeType`) that is currently in `downloading` status and has no existing `queued` entry, THE SYSTEM SHALL allow enqueuing exactly one additional `queued` transfer for that item; any further requests for the same item while that `queued` entry remains pending SHALL be omitted.
  3. THE SYSTEM SHALL include reserved filenames of all in-flight (`downloading` and `queued`) transfers targeting the same destination directory alongside existing disk files when resolving `resolveNextAvailableFilename`, ensuring a re-enqueued copy receives an incremented filename (e.g., `file (1).ext` / `folder (1).zip`) and never overwrites an active download.
- **FR-15:** WHEN the user disconnects their Google account (`AUTH_DISCONNECT`), THE SYSTEM SHALL immediately terminate and reset the download queue in the Electron Main Process before completing sign-out:
  1. THE SYSTEM SHALL abort any currently active (`downloading`) file, Workspace export, or folder `.zip` archive stream via its `AbortController` and delete any partial file on disk cleanly.
  2. THE SYSTEM SHALL cancel all pending (`queued`) transfers so none are started after sign-out.
  3. THE SYSTEM SHALL clear the in-memory transfer queue so prior session entries never leak into a subsequent sign-in session.
- **FR-16:** WHILE one or more downloads are in flight (`downloading` or `queued`), THE SYSTEM SHALL monitor remote item availability in the Electron Main Process (`files.get` with `fields: 'id, trashed'`) via a non-overlapping periodic check every 5 seconds AND immediately whenever the user triggers a manual workspace Refresh (`header-refresh-btn`):
  1. IF Google Drive reports an in-flight item as trashed (`trashed === true`), permanently deleted (`404`), or inaccessible (`403`), THEN THE SYSTEM SHALL immediately abort its active stream (if `downloading`), delete any partial file on disk, remove the entry from both the Main Process queue and Renderer transfer list, advance the queue to the next valid queued item, and emit a remote-deletion event to the Renderer.
  2. WHEN one or more in-flight transfers are removed due to remote deletion (whether detected by the in-flight monitor or manual Refresh), THE SYSTEM SHALL display a dismissible, bilingual Swiss Archive notification banner/toast (`en` / `es`) informing the user which transfer(s) were removed — inside both the workspace shell and the Download Queue Modal (the modal SHALL render the same notice and SHALL NOT auto-dismiss it while open) — AND automatically reload the active directory contents in place (`reloadCurrentDirectory`, without resetting the breadcrumb navigation stack, clearing the directory tree cache, or flashing the storage quota widget) so the explorer reflects the deletion immediately without visible flicker; a directory response that resolves after the user navigated to a different folder SHALL be discarded.
  3. WHEN no downloads are in flight (all transfers completed, failed, cancelled, or user disconnected), THE SYSTEM SHALL immediately stop the background availability monitor so zero polling requests are made while idle.
  4. IF a remote availability check encounters a transient server or network error (e.g., `500`, `503`, timeout), THEN THE SYSTEM SHALL leave in-flight transfers untouched without false-positive cancellation or spurious refresh.
- **FR-17:** WHEN the user attempts to close the application window while one or more transfers are in flight (`downloading` or `queued`), THE SYSTEM SHALL intercept the close request, keep the window open, and display a centered, bilingual Swiss Archive confirmation dialog (`en` / `es`) warning that closing will cancel in-flight downloads and delete their partial files:
  1. IF the user cancels or dismisses the confirmation (Cancel action, `Escape`, or close action), THEN THE SYSTEM SHALL keep the window open and leave all transfers, active streams, queue order, progress, and partial files completely unchanged; no download is cancelled, paused, or restarted.
  2. WHEN the user accepts the confirmation, THE SYSTEM SHALL cancel every in-flight transfer using the same cancellation routine as account disconnect (abort the active stream, delete partial files, cancel and clear queued entries, and stop the 5-second availability monitor) and then close the window.
  3. WHILE the confirmation dialog is open, THE SYSTEM SHALL keep the active download running and SHALL keep the dialog visible even if the queue becomes idle, until the user explicitly cancels or accepts.
  4. WHILE the confirmation dialog is open, THE SYSTEM SHALL suppress additional close requests so a second confirmation dialog is never stacked.
  5. IF no transfers are in flight (idle queue, or only `completed` / `failed` / `cancelled` entries), THEN THE SYSTEM SHALL close the window immediately without prompting.
  6. WHEN the window is closed after the user accepts, THE SYSTEM SHALL NOT re-trigger the confirmation for the same close request (no close loop).
- **FR-18:** WHEN the default download directory is changed through the Settings dialog (Browse selection or Restore Default) while one or more transfers are in `queued` status, THE SYSTEM SHALL retarget only those `queued` transfers to the new directory, preserving their queue order, identity, and status:
  1. The currently `downloading` transfer SHALL keep its original destination path and finish there; it SHALL NOT be paused, cancelled, restarted, or moved.
  2. Transfers already `completed`, `failed`, or `cancelled` SHALL NOT be modified, moved, or re-pointed to the new directory.
  3. For each retargeted transfer, THE SYSTEM SHALL re-resolve a collision-safe filename in the new directory using the same rules as enqueue (existing disk files plus filenames reserved by other in-flight transfers targeting that directory), so no existing local file is overwritten.
  4. THE SYSTEM SHALL ensure the new directory exists before retargeting; IF it cannot be created, THEN THE SYSTEM SHALL reject the settings change with a bilingual error, keep the previous setting persisted, and leave every queued transfer on its prior destination.
  5. WHEN retargeting completes, THE SYSTEM SHALL emit updated transfer snapshots so the Renderer reflects the new destination path, and subsequent queue processing SHALL start each retargeted transfer in the new directory.
  6. Retargeting SHALL execute entirely in the Main Process as an in-memory operation with zero Google Drive API requests.
  7. IF the selected directory matches the current destination, THEN THE SYSTEM SHALL treat the change as a no-op for all transfers.

## Non-Functional Requirements
- **NFR-1 (Archival Visual Alignment):** All newly introduced controls (row download button, floating trigger, expanded hover pill, export menu, queue modal, and settings modal) must strictly adhere to Swiss Archive design tokens (`1px` structural borders, `4px` button radius, `6px` modal/trigger card radius, `#C9C6BD`/`#2C323D` borders, `#FFFFFF`/`#181C23` surfaces, and monospace data typography).
- **NFR-2 (High-Performance Streaming):** File and folder downloads must use native Node.js streams directly writing to local storage (`fs.createWriteStream`) without buffering entire file contents into memory (RAM), preserving responsiveness and 60 FPS table rendering.
- **NFR-3 (Process Isolation & IPC Security):** The renderer process must never perform direct local filesystem I/O. All download orchestration, path management, folder picking, and stream pipelines must execute strictly in the Electron Main process via strongly typed IPC channels.

## Edge Cases
- **EC-1:** Double-clicking the row Download Action Button $\rightarrow$ Event propagation is stopped (`stopPropagation`), preventing accidental folder navigation or selection disruption.
- **EC-2:** Downloading a zero-byte file $\rightarrow$ The download stream creates an empty local file of 0 bytes, immediately flags status as completed, and displays `0 B` in the queue.
- **EC-3:** User cancels an active download $\rightarrow$ The download stream is immediately aborted, open file descriptors are closed, partial files on disk are cleaned up, and status is updated to cancelled.
- **EC-4:** Network disconnection during a download stream $\rightarrow$ The item transitions to error state, emits an error status to the renderer, and offers a Retry action button in the queue modal.
- **EC-5:** Downloading an empty Google Drive folder $\rightarrow$ An empty `.zip` archive containing the folder name is created and marked complete.
- **EC-6:** Downloading a file with identical name to an existing local file $\rightarrow$ The system automatically appends an incremental counter (e.g., `archivo (1).txt`) to avoid overwriting existing user data without confirmation.
- **EC-7:** Rapid clicking of row download buttons across multiple items $\rightarrow$ Items are sequentially queued without UI freezing or race conditions, updating the queue counter cleanly.
- **EC-8:** Toggling Theme Mode (`light` $\leftrightarrow$ `dark`) while downloads are in flight or queue modal is open $\rightarrow$ Colors, borders, progress bars, and surfaces update instantaneously without interrupting streams or resetting transfer state.
- **EC-9:** Closing the application window while transfers are in flight $\rightarrow$ A bilingual Swiss Archive confirmation dialog is shown before closing; cancelling the close leaves every transfer running untouched, while accepting the close aborts active streams, deletes partial files, cancels queued entries, and closes the window. Closing with an idle queue (or only finished transfers) closes immediately without a prompt.
- **EC-10:** Partial failure during recursive folder zipping $\rightarrow$ If an individual file fails (e.g. permission error 403), it is skipped, a log entry is written into `_descarga_advertencias.txt` inside the `.zip`, and the archive completes with a warning notice in the queue.
- **EC-11:** Destination directory unavailable or disk full (`ENOSPC`) $\rightarrow$ If destination folder is non-writable or disk runs out of space, the stream halts cleanly, partial files are deleted, and the queue flags the item as failed with an action to modify destination folder.
- **EC-12:** Queue state lifecycle $\rightarrow$ Transfer queue entries are maintained in-memory for the active session and cleanly reset upon application restart.
- **EC-13:** User disconnects and signs in with a different Google account $\rightarrow$ The cached `OAuth2Client` is immediately invalidated on disconnect and whenever a different `refreshToken` is provided, preventing cross-account credential leakage.
- **EC-14:** Cached in-memory `access_token` expires after ~1 hour of session activity $\rightarrow$ The reused `OAuth2Client` detects expiration transparently and refreshes the `access_token` automatically via its bound `refresh_token` without user interaction.
- **EC-15:** User clicks download multiple times on a file or folder that is currently `downloading` $\rightarrow$ The first extra click enqueues 1 `queued` copy with an incremented non-colliding filename (`name (1).ext` / `folder (1).zip`); subsequent clicks are silently omitted while that `queued` copy remains in the queue.
- **EC-16:** User clicks download on a Google Workspace document selecting two distinct export formats (e.g., `PDF` then `DOCX`) while another download is running $\rightarrow$ Both `(driveItemId, exportMimeType)` pairs are distinct and allowed into the queue; requesting `PDF` a second time while `PDF` is already `queued` is omitted.
- **EC-17:** User clicks download on an item whose previous transfer already ended (`completed`, `failed`, or `cancelled`) and has no `queued` entry $\rightarrow$ Enqueues normally as a fresh transfer with collision-safe naming.
- **EC-18:** User clicks Disconnect while a large file or recursive folder `.zip` archive is actively downloading $\rightarrow$ The active stream is immediately aborted (`AbortError`), file descriptors are closed, the partial local file/archive is deleted from disk, and no further queued items are started.
- **EC-19:** User disconnects while multiple transfers are `queued`, then signs in again with the same or a different Google account without restarting the app $\rightarrow$ The queue starts completely empty with zero residual transfers from the prior session and zero cross-account leakage.
- **EC-20:** User disconnects when no downloads are active or queued (idle queue) $\rightarrow$ Queue cancellation and reset completes cleanly as a safe no-op without blocking disconnect.
- **EC-21:** User navigates to a different folder or views a paginated directory (`>50` items) while a file is downloading $\rightarrow$ Because verification queries each in-flight `driveItemId` directly via `files.get(fields: 'id, trashed')`, active downloads whose items reside on another page or folder are never falsely cancelled.
- **EC-22:** Multiple in-flight transfers (e.g., 1 active + 1 queued) are trashed or deleted on Google Drive $\rightarrow$ All deleted entries are aborted/removed cleanly, partial files are deleted, remaining valid queued items proceed sequentially, the explorer auto-refreshes once for the batch, and the notification identifies the removed download(s).
- **EC-23:** Queue becomes idle (no active or queued transfers) or user disconnects $\rightarrow$ The 5-second background monitor timer is cleared immediately and zero metadata verification API calls occur while idle (even if the user clicks Refresh while idle).
- **EC-24:** Remote availability check fails with a transient error (`503` / network glitch) $\rightarrow$ In-flight downloads continue uninterrupted without spurious removal, false alert, or forced refresh.
- **EC-25:** A previous verification tick is still awaiting Google Drive when the next 5-second interval fires or the user clicks Refresh $\rightarrow$ Non-overlapping execution guard prevents concurrent duplicate verification passes for the same in-flight items.
- **EC-26:** User attempts to close the window while another modal (Download Queue Modal, Settings, About, or Disconnect) is open $\rightarrow$ The close confirmation renders above it, takes precedence for `Escape`, and cancelling the close restores focus to the previously open modal without altering its state or the running downloads.
- **EC-27:** The active download finishes (or the queue becomes empty) while the close confirmation is open $\rightarrow$ The dialog remains visible; cancelling the close shows the updated idle workspace with no cancellation side effects, and accepting the close performs a safe no-op cancellation and closes the window.
- **EC-28:** Repeated clicks on the window close control while the confirmation is open $\rightarrow$ Only the first close request opens the dialog; further attempts are ignored until the user cancels or accepts, preventing stacked dialogs.
- **EC-29:** A `DEFAULT_DOWNLOAD_DIR` entry is present in the local `.env` file $\rightarrow$ It is ignored completely; the value saved in `download-settings.json` (or the OS `Downloads` folder when no setting exists) remains the only destination, and the placeholder is absent from `.env` and `.env.example`.
- **EC-30:** User changes the download folder at the exact moment the active transfer finishes and the next queued item starts $\rightarrow$ Only entries still in `queued` status at that instant are retargeted; an item that already transitioned to `downloading` keeps the destination path it started with, so no stream ever changes path mid-write.
- **EC-31:** A queued transfer's filename already exists in the newly selected folder $\rightarrow$ The system appends an incremental counter (e.g., `archivo (1).txt`) instead of overwriting the existing local file.
- **EC-32:** Multiple queued transfers share the same base filename and all are retargeted to the same new folder $\rightarrow$ Each receives a distinct incremental filename while preserving FIFO queue order and transfer identity.
- **EC-33:** Active download continues in the previous folder while queued transfers are retargeted to the new folder $\rightarrow$ The active transfer finishes in the old location, the next queued transfer starts in the new location, and no file is moved or duplicated on disk.
- **EC-34:** User changes the download folder several times while transfers remain queued $\rightarrow$ Each change retargets the still-queued entries to the latest destination; the active transfer stays wherever it started.
- **EC-35:** The newly selected folder cannot be created (removed removable drive or permission denied) $\rightarrow$ The settings change is rejected with a bilingual error, the previous destination stays persisted, queued transfers keep their prior paths, and the active stream is unaffected.
- **EC-36:** User changes the download folder while the queue is empty or only contains `completed` / `failed` / `cancelled` transfers $\rightarrow$ No transfer is retargeted and the new destination applies only to future downloads.
- **EC-37:** User opens the Settings modal while one or more transfers are `queued` or `downloading` $\rightarrow$ The clarification about queued downloads is displayed alongside the existing path hint, adds no confirmation step, and does not alter the queue or the active stream.

## Out of Scope
- File upload transfers (deferred to a subsequent dedicated specification).
- Pausing and resuming interrupted download streams across application restarts.
- Bandwidth throttling or rate-limiting download speeds.
- Peer-to-peer or LAN transfer sharing.
- Persisting short-lived OAuth `access_token` values to disk (only encrypted `refresh_token` persistence via `safeStorage` is permitted).
- Disk-persisted directory listing cache across application restarts.
- Visual toast or banner alert when a duplicate click on an already-queued item is silently omitted.
- Pausing and resuming active downloads across sign-out/sign-in cycles, or adding a separate active-download warning banner inside the Disconnect confirmation modal.
- Continuous background polling when no downloads are active or queued (polling is strictly scoped to active/queued transfer sessions to preserve Google Drive API quotas).
- Intercepting operating-system-level forced termination or crashes (Task Manager, `kill -9`, power loss, renderer crash), where no confirmation dialog can be shown.
- Application-level quit shortcuts on macOS (e.g. `Cmd+Q`) are not intercepted separately; the confirmation applies to closing the application window.
- Configuring the default download directory through environment variables (e.g. `DEFAULT_DOWNLOAD_DIR`); the destination is defined exclusively by the in-app Settings modal and persisted in `download-settings.json`.
- Moving already `completed` downloads to the newly selected folder; retargeting applies only to transfers still in `queued` status.
- Relocating or restarting the active `downloading` transfer when the folder changes; it always finishes in the folder where its stream started.
- Per-transfer destination selection or a prompt asking whether to move queued items; the retargeting is automatic and applies to all queued transfers.
- Continuously monitoring the selected folder after the change to detect later removal or permission loss (failures surface at stream time per EC-11).

## Completion Criteria
- Each real file and folder row displays a `26px × 26px` Download Action Button with 1px structural borders and localized tooltip.
- Row action container maintains `pr-16` clearance from the right edge, ensuring both Download and Details buttons are fully visible without obstruction.
- Clicking download on a regular file streams the file directly to the configured local download directory.
- Clicking download on a folder recursively streams all nested contents into an on-the-fly compressed `.zip` archive.
- Clicking download on a Google Workspace document opens a format menu offering PDF/DOCX, XLSX/PDF, or PPTX/PDF exports.
- Downloads run strictly sequentially (1 active, others queued).
- Floating Transfer Trigger appears in the bottom-right corner when downloads are active or queued, displaying the Drive icon with a download arrow badge.
- Hovering over the floating trigger expands it to the left (`260px`) showing active item name, progress bar, and queue count.
- Clicking the floating trigger opens the centered Swiss Archive Download Queue Modal with granular item statuses and actions (cancel, retry, open in folder, clear completed).
- Opening the queue modal freezes the 4-second completion auto-hide grace period.
- Top menu bar features a settings button opening `DownloadSettingsModal` to view and change default download directory via native directory picker.
- The default download directory is resolved only from persisted settings or the OS `Downloads` folder; no environment variable (including `DEFAULT_DOWNLOAD_DIR`) controls it.
- Changing the default download directory retargets every transfer still in `queued` status to the new folder with collision-safe filenames, while the active transfer finishes in its original folder and finished transfers stay untouched.
- The Settings modal clearly states that changing the folder also moves queued downloads, while the download in progress finishes in its previous folder, in both `en` and `es`.
- Virtual parent row (`"..."`) has no download button.
- Authenticated Google Drive API operations reuse a shared in-memory `OAuth2Client` per active `refreshToken` and invalidate it cleanly on disconnect or token change.
- Duplicate download requests for items already in `queued` status are omitted, while items currently in `downloading` status can be re-enqueued at most once with a collision-safe non-overwriting filename.
- Disconnecting the Google account immediately aborts any active download stream, deletes partial files from disk, cancels all queued entries, and clears the Main Process transfer queue.
- While downloads are in flight (and on manual Refresh), remote item availability is monitored every 5 seconds (stopping immediately when idle); any trashed/deleted transfer is aborted and removed (with partial disk file cleanup), a localized (`en` / `es`) notification is shown, and the workspace directory refreshes automatically.
- Attempting to close the window with in-flight downloads shows a bilingual confirmation; cancelling leaves every transfer untouched, and accepting cancels all in-flight downloads (aborting streams and deleting partial files) before the window closes. Closing with no in-flight downloads never prompts.
- 100% bilingual parity for all download-related labels and dialogs in `en` and `es`.
- 100% of automated unit and integration tests passing with zero TypeScript errors.

## Open Questions (`[NEEDS CLARIFICATION]`)
*None. All ambiguities and edge cases were reviewed and agreed upon during QA clarification.*

## Decisions / Clarifications (Changelog)
- **2026-11-19 (Initial Spec Interview):**
  - **Decision 1 (Default Download Destination & Settings Control):**
    - *Question*: Where should files be saved when clicking download on a row?
    - *Agreement*: Save directly to the operating system's default `Downloads` folder without prompting on each item, and add a Settings button to the top menu bar utility cluster allowing users to view and modify their default download folder via native OS folder picker.
    - *Why*: Provides frictionless one-click desktop downloads while giving users full control over destination preferences.
  - **Decision 2 (Floating Trigger Visibility & Resting Visuals):**
    - *Question*: When is the floating widget visible and what is its resting appearance?
    - *Agreement*: The floating button is visible only when one or more downloads are active or in queue (with a 4-second completion grace period). In resting state, it renders as a compact `40px × 40px` card displaying the Google Drive icon with a subtle download arrow badge in its bottom-right corner.
    - *Why*: Eliminates unnecessary canvas clutter when idle while providing an unmistakable, branded anchor when transfers are underway.
  - **Decision 3 (Hover Expansion Behavior):**
    - *Question*: What does the floating button show when expanded on hover with multiple active or queued items?
    - *Agreement*: It expands horizontally to the left into an archival progress pill displaying the active item's name, visual progress bar, and queue index (e.g. `1 de 3` / `1 of 3`). Clicking opens the full queue window.
    - *Why*: Gives instant ambient progress visibility without blocking the user's workspace, reserving detailed multi-item management for the modal.
  - **Decision 4 (Queue Window Format & Action Set):**
    - *Question*: How should the download queue window look and what actions should it support?
    - *Agreement*: Centered Swiss Archive modal dialog displaying all active, queued, completed, and failed downloads with individual actions (Cancel, Retry, Open Containing Folder) and a global Clear Completed action.
    - *Why*: Consistent with Swiss Archive desktop modal conventions (like About modal), ensuring accessible and spacious transfer management.
  - **Decision 5 (Row Action Scope & Folder Handling):**
    - *Question*: Which rows render the download button and how are folders handled?
    - *Agreement*: Every real file and folder row renders the `26px × 26px` download button immediately to the left of the details button. If a folder is downloaded, the system recursively zips all nested files and subdirectories on the fly, streaming a `.zip` archive to local disk.
    - *Why*: Fulfills desktop expectations where users can download entire directories without having to manually traverse and download files one by one.
- **2026-11-19 (QA Audit Clarification Resolution — `/sdd-clarify`):**
  - **Decision 6 (Floating Widget Geometry & Anchoring):**
    - *Question*: What is the expanded width of the hover pill and where is it anchored?
    - *Agreement*: Expanded width is exactly `260px`. It is anchored at `bottom-3 right-3` within the `FileExplorer` canvas container (superpuesto en la esquina inferior derecha), so expanding/collapsing the lateral sidebar moves it naturally with the explorer area.
    - *Why*: `260px` provides balanced width for filename and progress while avoiding horizontal overflow in compact windows.
  - **Decision 7 (Strict Sequential Queue Without Concurrency):**
    - *Question*: How many downloads run concurrently?
    - *Agreement*: Exactly one download at a time (sequential FIFO queue). Additional clicks enqueue items with `queued` status, starting automatically when the active download ends.
    - *Why*: Maximizes download reliability, avoids bandwidth contention, and protects against Google Drive API rate-limiting spikes.
  - **Decision 8 (Hover Active Item Selection):**
    - *Question*: Which item is shown in the hover pill when multiple items are queued?
    - *Agreement*: The actively downloading item is shown with its live progress bar and total queue counter (`1 de 3`).
    - *Why*: Immediate visual clarity on what is actively consuming bandwidth.
  - **Decision 9 (Google Workspace Format Selection Menu):**
    - *Question*: What export format is downloaded for Google Docs, Sheets, and Slides?
    - *Agreement*: The row download button opens a compact anchored menu offering standard choices: Docs (`PDF` / `DOCX`), Sheets (`XLSX` / `PDF`), Slides (`PPTX` / `PDF`).
    - *Why*: Gives users intentional control over document export formats without cluttering the main table row.
  - **Decision 10 (Grace Period & Modal Interaction):**
    - *Question*: Does the floating trigger hide if the queue modal is open when the 4-second grace period ends?
    - *Agreement*: Opening the modal freezes the auto-hide timer; the trigger and modal remain visible until the user closes the modal.
    - *Why*: Prevents modal controls or trigger from disappearing while the user is actively managing or reviewing completed files.
  - **Decision 11 (Row Clearance & Button Sizing):**
    - *Question*: What clearance and spacing are required with two action buttons in each row?
    - *Agreement*: Download button is `26px × 26px`, separated by `6px` (`gap-1.5`) from the details button. Trailing padding on row and header is set to `pr-16` (64px clearance from the right edge), guaranteeing at least 12px clearance from the lateral sidebar toggle chevron button.
    - *Why*: Eliminates visual overlap and ensures both buttons have clear, unobstructed click targets.
- **2026-11-20 (Requirement Change — `/sdd-change`):**
  - **Decision 12 (In-Memory OAuth2Client & Access Token Reuse):**
    - *Question / Need*: Navigating folders and listing Drive contents incurred two sequential network round-trips per operation because `GoogleAuthClient` instantiated a fresh `OAuth2Client` with only `refresh_token` on every call, forcing an OAuth token exchange (`oauth2.googleapis.com/token`) before every `drive.files.list`, `about.get`, or download request.
    - *Agreement*: Cache and reuse a single authenticated `OAuth2Client` instance in Main Process memory keyed by the active `refreshToken`, sharing it across `AuthIpcController`, `StorageIpcController`, and `DownloadQueueManager`, and immediately invalidating it on disconnect, token change, or `401` / `invalid_grant` errors.
    - *Why*: Cuts directory listing and download startup latency roughly in half while keeping short-lived access tokens strictly in memory (zero plaintext disk persistence) and preserving automatic `googleapis` token refresh on expiration.
- **2026-11-23 (Requirement Change — `/sdd-change`):**
  - **Decision 13 (Queued Item Deduplication & Single Re-Enqueue While Downloading):**
    - *Question / Need*: Clicking download multiple times on an item waiting in the queue could create duplicate queued transfers and overwrite the same target file on disk when two queued entries resolved to the same filename before disk write began.
    - *Agreement*: Omit duplicate download requests when an entry with the same `(driveItemId, exportMimeType)` is already in `queued` status (returning the existing queued item). If the item is currently in `downloading` status and has no `queued` entry yet, permit adding it to the queue at most once, resolving its filename against both existing disk files and reserved in-flight (`downloading` / `queued`) filenames in the destination directory so it never overwrites the active download.
    - *Why*: Prevents accidental duplicate queue clutter and eliminates filename overwrite races while still honoring intentional re-downloads of a currently streaming item.
- **2026-11-24 (Requirement Change — `/sdd-change`):**
  - **Decision 14 (Cancel All Downloads & Reset Queue on Account Disconnect):**
    - *Question / Need*: Clicking Disconnect previously cleared OAuth credentials and unmounted the explorer UI while leaving any active download stream running silently in the Main Process and retaining prior queue entries in memory across re-logins.
    - *Agreement*: Wire `AuthIpcController` (`AUTH_DISCONNECT`) to invoke a queue cancellation/reset hook (`DownloadQueueManager.cancelAllAndClear()`) injected from `src/main/index.ts`, aborting any active stream, deleting partial files, cancelling all queued items, and resetting the in-memory queue before wiping credentials.
    - *Why*: Guarantees immediate resource release on sign-out, prevents silent background downloads after disconnecting, and strictly isolates transfer state per authenticated session.
- **2026-11-25 (Requirement Change — `/sdd-change`):**
  - **Decision 15 (In-Flight Remote Deletion Monitor, Auto-Refresh & Bilingual Notification):**
    - *Question / Need*: When an actively downloading or queued file/folder is trashed or deleted on Google Drive remotely, the transfer previously continued or failed without explicitly removing the entry, notifying the user, or refreshing the explorer view unless manually refreshed.
    - *Agreement*: Run a non-overlapping 5-second background availability monitor in `DownloadQueueManager` strictly while one or more transfers are in flight (`downloading` or `queued`), plus an immediate check on manual Refresh, querying `files.get(fields: 'id, trashed')` per unique in-flight `driveItemId`. Stop the timer immediately whenever the queue becomes idle or on disconnect (zero idle API quota usage). When any item returns `trashed === true`, `404`, or `403`, immediately abort its stream (deleting partial disk files), remove it from Main queue and Renderer state, emit `DOWNLOAD_REMOTE_DELETED_EVENT`, show a dismissible bilingual Swiss Archive notification (`en` / `es`), and automatically refresh the workspace directory (`refreshDirectory`). Transient network/5xx errors leave transfers untouched.
    - *Why*: Provides near-real-time remote deletion detection with zero idle API quota cost, eliminates false positives on paginated or navigated folders, keeps the UI directory listing synchronized automatically, and delivers clear bilingual user feedback.
- **2026-12-05 (Requirement Change — `/sdd-change`):**
  - **Decision 16 (Close-Window Confirmation While Downloads Are In Flight):**
    - *Question / Need*: Closing the application window during an active or queued download terminated the Main Process immediately: the queue was discarded without warning and the partially written local file was left orphaned on disk. The user requested an explicit confirmation before closing, with cancel meaning "keep everything running" and accept meaning "cancel in-flight downloads, then close".
    - *Agreement*: Intercept the BrowserWindow `close` event in the Main Process. If at least one transfer is `downloading` or `queued`, prevent the close and send a typed close-request event to the Renderer, which opens a bilingual Swiss Archive confirmation dialog styled like `DisconnectModal`. Cancelling or pressing `Escape` leaves every stream, queued item, progress value, and partial file untouched. Accepting invokes the existing `cancelAllAndClear()` routine (abort active stream, delete partial files, cancel and clear the queue, stop the 5-second monitor) and then closes the window. An `allowClose` guard prevents the accepted close from re-triggering the dialog, and repeated close attempts do not stack dialogs. With an idle queue (or only `completed` / `failed` / `cancelled` entries) the window closes immediately without prompting. The verification monitor and the dialog use only in-memory Main Process state, adding zero Google Drive API calls.
    - *Why*: Prevents accidental loss of in-progress transfers and orphaned partial files without adding friction to the common case where no download is running, while keeping the prompt fully localized (`en` / `es`) and visually consistent with the rest of the app.
- **2026-12-05 (Requirement Change — `/sdd-change`):**
  - **Decision 17 (Remove Unused `DEFAULT_DOWNLOAD_DIR` Environment Variable):**
    - *Question / Need*: `.env.example` (and the local `.env`) declared a `DEFAULT_DOWNLOAD_DIR` entry, but no Main Process, preload, renderer, or storage code ever read it. The placeholder suggested an env-based configuration path that does not exist and could mislead operators into expecting `.env` changes to move downloads.
    - *Agreement*: Remove `DEFAULT_DOWNLOAD_DIR` from `.env` and `.env.example`, keep the variable out of `src/`, and state explicitly that the default download directory is resolved exclusively from `download-settings.json` or `app.getPath('downloads')`. The Settings modal, native directory picker, Reset action, and IPC settings flow remain unchanged. No runtime behavior changes.
    - *Why*: Eliminates a misleading configuration knob, keeps a single source of truth for the download destination, and prevents future code from silently reintroducing an undocumented env override.
- **2026-12-05 (Requirement Change — `/sdd-change`):**
  - **Decision 18 (Retarget Queued Downloads When the Download Folder Changes):**
    - *Question / Need*: Changing the default download directory only affected transfers enqueued afterwards. Downloads already waiting in the queue kept the path captured at enqueue time and still landed in the previous folder, forcing users to cancel and re-add them after choosing a new destination.
    - *Agreement*: On every successful settings change (Browse selection or Restore Default) while transfers are waiting, retarget only the entries still in `queued` status to the new directory, re-resolving collision-safe filenames (existing files plus filenames reserved by other in-flight transfers) and preserving FIFO order and transfer identity. The active `downloading` transfer keeps writing to its original path and finishes there; `completed`, `failed`, and `cancelled` entries are never moved. If the new directory cannot be created, the change is rejected with a bilingual error, the previous setting stays persisted, and queued transfers keep their paths. Retargeting is in-memory with zero Drive API calls, and applying the same directory is a no-op.
    - *Why*: Matches user intent when switching storage locations mid-queue without interrupting the stream already in progress, without moving files already on disk, and without adding API quota cost or losing collision safety.
- **2026-12-05 (Requirement Change — `/sdd-change`):**
  - **Decision 19 (Clarify Queued-Download Impact in the Settings Modal):**
    - *Question / Need*: After introducing queued-transfer retargeting, the Settings modal only stated that files would be saved to the chosen directory. It did not explain that changing the folder also moves downloads still waiting in the queue, while the download already running finishes in its previous location, leaving the behavior discoverable only by observing the queue.
    - *Agreement*: Add a secondary bilingual clarification inside `DownloadSettingsModal`, below the existing path hint and using the same hint typography, stating that queued downloads move to the new folder and the download in progress finishes in its previous folder. No new confirmation step, no change to retargeting behavior, and no change to the settings IPC contract.
    - *Why*: Sets accurate expectations before the user changes the folder, reduces surprise from mixed transient destinations, and keeps the dialog self-explanatory in both supported languages (`en` / `es`).
