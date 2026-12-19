# Spec 016 — Upload Transfers and Folder Creation

Status: approved

## Context and Goal

Prydrive can already browse Google Drive folders and download files and folders, but it cannot send local files to Drive or create folders. Users who want to add a file or organize one must leave the application and use the Google Drive website. This breaks the desktop file-management workflow and prevents Prydrive from being a complete explorer for everyday file operations.

This specification adds **upload transfers**: the user can start one or more file uploads by dragging files onto the explorer or by choosing **Upload Files** from the Explorer Actions Menu, and every upload is sent to the Drive folder that is open when the upload is enqueued. Uploads join the existing transfer experience, which is extended with two tabs inside the same transfer modal: one for downloads and one for uploads. Each upload reports real progress, can be cancelled or retried, never overwrites an existing Drive item, and leaves no incomplete file behind when it fails or is cancelled.

To support organizing uploaded files, this specification also adds **folder creation**: the user can choose **Create Folder** from the same Explorer Actions Menu to create a new empty folder inside the active Drive folder. Folder creation is a manual action independent of the upload queue. It creates empty folders only; it does not add folder uploads.

The goal is a predictable, safe upload and folder-creation flow that matches the existing download experience without adding folder uploads, upload destination pickers, background transfers, or persistent upload history.

## Users

- **Desktop File Manager:** An authenticated user who wants to add local files to the Drive folder currently open in the explorer without switching to a browser.
- **Power Uploader:** A user who selects or drags several files at once and needs a clear queue, live progress, cancellation, retry, and a single place to review uploads alongside downloads.
- **Folder Organizer:** An authenticated user who wants to create a new empty folder in the current Drive folder so uploaded files can be organized without leaving Prydrive.
- **Cautious User:** A user who expects uploads and folder creation to preserve existing Drive items, clean up incomplete attempts, and stop safely when the session ends or the window closes.

## User Stories

- **US-1:** As an authenticated user, I want to start file uploads by dragging files onto the explorer or by choosing Upload Files from the explorer actions menu, so that I can add files to the current Drive folder without leaving Prydrive.
- **US-2:** As an authenticated user, I want multiple uploads to run through the existing transfer queue with live progress, so that I can see what is being uploaded and continue working in the explorer.
- **US-3:** As a cautious user, I want uploads that encounter an existing Drive item with the same name to be renamed automatically, so that I never lose or overwrite an existing file.
- **US-4:** As a user managing transfers, I want to cancel, retry, and clear uploads, so that I can recover from mistakes, failures, or unwanted transfers.
- **US-5:** As a user reviewing transfer activity, I want downloads and uploads separated into tabs inside the same transfer modal, so that each direction has its own clear history and controls.
- **US-6:** As an authenticated user, I want uploads to stop safely when I disconnect or close the window, so that no transfer continues across sessions and no incomplete file is left behind.
- **US-7:** As an authenticated user, I want to create a new empty folder in the current Drive folder, so that I can organize uploaded files without leaving Prydrive.

## Definitions

- **Upload Transfer:** A single local file being sent to a Drive folder.
- **Upload Queue:** The ordered list of upload transfers waiting to run. Uploads use the existing transfer queue and run one transfer at a time in FIFO order.
- **Active Upload:** The upload currently sending data.
- **Queued Upload:** An upload waiting for the active transfer to finish, fail, or be cancelled.
- **Finished Upload:** An upload in `completed`, `failed`, or `cancelled` status.
- **Current Folder:** The Drive folder open in the explorer at the moment an upload is enqueued or a folder creation request is confirmed. The Folder Name Dialog is modal, so the folder active at confirmation is the folder captured when the dialog opened.
- **Collision-Safe Name:** A file name that does not match any active (non-trashed) item in the destination folder or any other in-flight upload reservation for that folder. It is produced by appending an incremental counter before the file extension, for example `report (1).pdf`.
- **Transfer Modal:** The existing modal that presents transfer activity. It is extended with two tabs: Downloads and Uploads.
- **Floating Transfer Trigger:** The existing bottom-right transfer widget that presents the active transfer and opens the Transfer Modal.
- **Session:** A single application run. Upload entries are kept in memory only for the active session.
- **Explorer Actions Menu:** The menu in the right corner of the explorer breadcrumb row that contains exactly two actions: Create Folder and Upload Files. It has no separate row of its own.
- **Folder Name Dialog:** The modal dialog that requests the name of the new folder and provides Create and Cancel actions.
- **Folder Name Conflict:** An existing active (non-trashed) file or folder in the destination folder, or a name reserved by an in-flight upload to that folder, that has the same Drive name as the requested new folder.
- **Queue Position:** The 1-based ordinal of a transfer in the single shared active/queued FIFO sequence across downloads and uploads. When an active transfer exists it is position 1, followed by queued transfers in FIFO order.
- **Source Unavailable:** The local upload source is missing, moved, locked, unreadable, or changed in a way that invalidates the attempt.
- **Unsupported-Folder Notice:** The localized inline status banner in the explorer that informs the user that dropped directories are not supported.

## Functional Requirements

### Explorer actions menu

- **FR-1:** THE SYSTEM SHALL replace the explorer's table column header with an Explorer Actions Menu placed in the right corner of the explorer breadcrumb row (the row that shows the current folder path, such as My Drive), containing exactly two options in this order: Create Folder and Upload Files; the explorer SHALL NOT render a separate row for these actions.
- **FR-49:** THE SYSTEM SHALL keep the Explorer Actions Menu visible and usable in normal, loading, empty, error, paginated, scrolled, and compact-width explorer states whenever an authenticated user is in a Drive folder; it SHALL disable both options only while the session is signing out or being torn down.
- **FR-50:** THE SYSTEM SHALL keep the Explorer Actions Menu inside the right corner of the breadcrumb row without horizontal overflow and without overlapping the breadcrumb path; when horizontal space is limited, the breadcrumb path SHALL shrink or scroll so the menu stays fully visible and usable; the system SHALL localize both option labels and make both options keyboard operable with visible focus states and menu semantics.

### Starting uploads

- **FR-2:** WHEN the user activates the Upload Files option, THE SYSTEM SHALL open the operating system's file picker configured to accept one or more files and no directories.
- **FR-3:** WHEN the user drops one or more local files onto the explorer, THE SYSTEM SHALL enqueue every regular file in the drop as an independent upload.
- **FR-4:** IF a drag-and-drop includes a directory, THEN THE SYSTEM SHALL ignore the directory, enqueue the regular files in the same drop when present, and show the Unsupported-Folder Notice; directories are not selectable through the native file picker defined by FR-2.
- **FR-5:** WHEN an upload is enqueued, THE SYSTEM SHALL bind it to the Drive folder that is active at that moment.
- **FR-6:** IF the user navigates to another folder after enqueueing an upload, THEN THE SYSTEM SHALL keep that upload bound to its original destination folder.
- **FR-7:** THE SYSTEM SHALL accept multiple files in one operation and create one transfer entry per regular file without an application-level file-count cap.
- **FR-8:** IF one file in a multi-file operation cannot be uploaded, THEN THE SYSTEM SHALL keep the other files eligible to continue.
- **FR-51:** WHEN the user drops only directories or unsupported non-file content, THE SYSTEM SHALL create no upload entry and SHALL show the Unsupported-Folder Notice only for directories; non-file content such as text or a URL SHALL leave explorer behavior unchanged.
- **FR-52:** THE SYSTEM SHALL render the Unsupported-Folder Notice as a dismissible inline `role="status"` banner directly below the breadcrumb row at the top of the explorer content area, with a localized message for both a mixed drop and a directory-only drop; a newer drop notice SHALL replace the previous notice rather than stack, and the notice SHALL clear when dismissed, when navigating to another folder, or when a subsequent drop contains no unsupported directories.

### Queue and progress

- **FR-9:** THE SYSTEM SHALL add uploads to the existing transfer queue and process them in FIFO order, with at most one transfer active at a time across downloads and uploads.
- **FR-10:** WHEN an upload becomes active, THE SYSTEM SHALL present its file name, transferred bytes, total bytes, and progress percentage, updated as the upload advances; progress SHALL remain from 0% to 100%, use actual transferred bytes, and complete at 100% for a zero-byte file without division by zero.
- **FR-11:** WHEN an upload completes, THE SYSTEM SHALL mark it completed and invalidate the destination folder cache; IF the destination folder is the currently displayed folder, THE SYSTEM SHALL insert the uploaded file into the visible listing without requiring a manual refresh; IF the user is viewing another folder, THE SYSTEM SHALL NOT modify or navigate the current listing, and the file SHALL appear when the destination folder is next displayed.
- **FR-12:** WHEN an upload fails, THE SYSTEM SHALL mark it failed with a localized user-readable reason, abort the attempt, and remove any incomplete file created by that attempt from Drive without disturbing the remaining queue.
- **FR-13:** WHEN an upload completes, fails, or is cancelled, THE SYSTEM SHALL start the next queued transfer automatically.
- **FR-14:** WHILE at least one transfer is active or queued, THE SYSTEM SHALL keep the existing Floating Transfer Trigger visible; WHEN an upload is the active transfer, THE SYSTEM SHALL present an upload direction indicator and progress for the upload.
- **FR-15:** WHEN no transfer is active or queued, THE SYSTEM SHALL hide the Floating Transfer Trigger in the same interface update.
- **FR-53:** THE SYSTEM SHALL show in the Floating Transfer Trigger the active transfer's direction, file name, and progress, plus the active transfer's Queue Position and the total count of active and queued transfers across downloads and uploads; when no transfer is active but transfers are queued, it SHALL show the first queued transfer and the shared waiting count.
- **FR-54:** THE SYSTEM SHALL accept a batch of any file count into the queue and remain responsive while processing it; per-file size limits SHALL follow Google Drive's provider limit (currently up to 5 TB per file), with larger files failing before transfer using a localized file-too-large reason and the queue continuing.
- **FR-55:** THE SYSTEM SHALL stream local file reads in bounded chunks without loading a complete file into memory; while a large file is uploading, scrolling, selecting items, opening the actions menu or Transfer Modal, and cancelling an upload SHALL respond within 100 ms of the user input.

### Name conflicts

- **FR-16:** WHEN an upload is enqueued and its desired name matches an active (non-trashed) item in the destination folder, THE SYSTEM SHALL reserve a Collision-Safe Name by appending an incremental counter before the final extension, for example `report (1).pdf`.
- **FR-17:** WHEN multiple uploads in the queue resolve to the same name in the same destination, THE SYSTEM SHALL assign each a distinct Collision-Safe Name, including uploads that are still queued or active.
- **FR-18:** THE SYSTEM SHALL never overwrite, replace, update the content of, or trash an existing Drive item to resolve a name conflict; each upload SHALL create a new Drive file.
- **FR-19:** IF the source file name has no extension, THEN THE SYSTEM SHALL append the counter to the end of the name; IF the name has multiple dots, THEN THE SYSTEM SHALL insert the counter before the final extension.
- **FR-56:** THE SYSTEM SHALL compare names according to Google Drive's opaque `name` semantics using the full display-name string without case folding or Unicode normalization, and SHALL ignore trashed items because they are absent from the active folder listing; names that differ in case or normalization SHALL be treated as distinct, matching Drive's permissive naming model.
- **FR-57:** THE SYSTEM SHALL revalidate an upload's reserved name against a fresh destination listing and all other in-flight reservations when the attempt starts and immediately before the upload is finalized; IF another active item or reservation took that name, THE SYSTEM SHALL assign the next available Collision-Safe Name and create or rename only the new upload file to that name before marking it completed.
- **FR-58:** THE SYSTEM SHALL reserve a Collision-Safe Name for a queued upload so that folder creation and other uploads in the same destination cannot claim the same active name while the upload is in flight.

### Cancellation, retry, and cleanup

- **FR-20:** WHEN the user cancels an active upload, THE SYSTEM SHALL stop the transfer, abort the session, remove any incomplete file from Drive, mark the transfer cancelled, and start the next queued transfer.
- **FR-21:** WHEN the user cancels a queued upload, THE SYSTEM SHALL remove it from the queue, release its name reservation, and mark it cancelled without affecting the active transfer or other queued transfers.
- **FR-22:** WHEN the user retries a failed or cancelled upload, THE SYSTEM SHALL start a new attempt from byte 0 with the same local source path and destination folder, using the source file's current size and content.
- **FR-23:** WHEN a retry starts, THE SYSTEM SHALL revalidate the source and re-resolve the Collision-Safe Name from the original source base name against a fresh destination listing and current in-flight reservations before adding the attempt to the queue tail; it SHALL NOT blindly reuse a previously assigned name that is now occupied.
- **FR-24:** WHEN the user clears finished uploads, THE SYSTEM SHALL remove only completed, failed, and cancelled upload entries and SHALL leave active and queued upload entries untouched.
- **FR-25:** THE SYSTEM SHALL keep upload transfer entries in memory only for the active session.
- **FR-59:** IF a queued upload's local source is deleted, moved, locked, or becomes unreadable before it starts, THEN THE SYSTEM SHALL cancel it before sending any Drive request, mark it cancelled with a localized Source Unavailable reason, notify the user, release its reservation, and continue the queue; IF the source becomes unavailable while an upload is active, THEN THE SYSTEM SHALL cancel the active attempt, remove any incomplete Drive file, notify the user, and continue the queue.
- **FR-60:** IF a retry's local source is missing, moved, locked, or unreadable, THEN THE SYSTEM SHALL leave the entry cancelled with a localized Source Unavailable reason, notify the user without starting a Drive request, and keep Retry available for when the source is restored.
- **FR-61:** IF cleanup of an incomplete Drive file cannot be confirmed because of a transient failure, THEN THE SYSTEM SHALL retry the cleanup before finalizing the terminal state or before sign-out or window close completes, and SHALL never expose the incomplete file as a completed upload.

### Provider errors and user-readable reasons

- **FR-62:** THE SYSTEM SHALL map upload and folder-creation failures into at least these localized categories with distinct English and Spanish messages: session expired or revoked authentication, permission denied or read-only folder, storage or upload quota exceeded, rate limited or too many requests, destination folder unavailable, source unavailable, file too large, invalid folder name, network or server failure, and unknown error.
- **FR-63:** THE SYSTEM SHALL present the localized category as the primary error message, SHALL NOT show raw provider payloads as the primary message, and SHALL keep the failing upload's row and Retry action available for failed or cancelled entries; a failure in one upload SHALL NOT stop other queued transfers.

### Tabbed transfer modal

- **FR-26:** WHEN the user opens the Transfer Modal, THE SYSTEM SHALL present two tabs: Downloads and Uploads.
- **FR-27:** THE SYSTEM SHALL list transfers in each tab grouped by status: active, queued, failed, cancelled, and completed.
- **FR-28:** THE SYSTEM SHALL present in the Uploads tab, for each transfer, the file name, size, status, progress while active, global Queue Position while queued, terminal timestamp when finished, and localized failure or cancellation reason when failed or cancelled.
- **FR-29:** WHEN the Transfer Modal opens and an upload is active while no download is active, THE SYSTEM SHALL select the Uploads tab; otherwise THE SYSTEM SHALL select the Downloads tab.
- **FR-30:** THE SYSTEM SHALL present a clear-finished action in each tab that clears only that tab's finished entries.
- **FR-31:** IF a tab has no entries, THEN THE SYSTEM SHALL present a localized empty state while keeping the other tab available.
- **FR-64:** THE SYSTEM SHALL present Queue Positions from the single shared FIFO sequence so queued upload entries show the same global position used by the Floating Transfer Trigger and active transfer ordering, while each tab lists only its own direction's entries.

### Session safety

- **FR-32:** WHEN the user disconnects, THE SYSTEM SHALL cancel every active and queued upload, remove incomplete files from Drive, clear the upload queue, close the Folder Name Dialog, and block new upload or folder-creation requests before sign-out completes.
- **FR-33:** WHEN the user attempts to close the window while an upload is active or queued, or while a folder creation request is in flight, THE SYSTEM SHALL include those operations in the existing close confirmation.
- **FR-34:** IF the user cancels the close confirmation, THEN THE SYSTEM SHALL keep every upload and in-flight folder creation unchanged and running; IF the user accepts, THEN THE SYSTEM SHALL cancel and clean up every upload, settle the in-flight folder creation, and close the window.
- **FR-35:** IF no transfers are active or queued and no folder creation request is in flight, THEN THE SYSTEM SHALL close without showing the close confirmation.
- **FR-36:** THE SYSTEM SHALL present all upload and folder-creation actions, notices, statuses, error categories, validation messages, and empty states in both English and Spanish with equivalent meaning and a stable layout.

### Folder Name Dialog and creating folders

- **FR-37:** THE SYSTEM SHALL start folder creation when the user activates the Create Folder option in the Explorer Actions Menu.
- **FR-38:** WHEN the user activates Create Folder, THE SYSTEM SHALL open the Folder Name Dialog that identifies the current destination folder and offers Create and Cancel actions.
- **FR-39:** WHEN the user confirms a valid folder name, THE SYSTEM SHALL create an empty folder with that name in the Drive folder that was active when the dialog opened; because the dialog is modal, navigation SHALL be blocked so the active folder at confirmation is unchanged.
- **FR-40:** WHEN the folder is created, THE SYSTEM SHALL invalidate the destination cache, insert the created folder into the active folder listing in its existing sort position, deduplicate it against later pagination results, keep it visible even if a follow-up refresh fails, and preserve the selected item and navigation history.
- **FR-41:** IF the folder name is empty or contains only whitespace after trimming, THEN THE SYSTEM SHALL keep the Folder Name Dialog open, show a localized validation message, and create nothing.
- **FR-42:** IF the destination folder already contains an active (non-trashed) file or folder with the same Drive name as the requested folder, or an in-flight upload to that destination holds a reservation for that name, THEN THE SYSTEM SHALL keep the Folder Name Dialog open, show a localized name-conflict message, and create nothing.
- **FR-43:** IF Drive rejects the folder name or the creation request fails, THEN THE SYSTEM SHALL keep the Folder Name Dialog open with the entered name preserved, show the corresponding localized error category, and create nothing.
- **FR-44:** WHEN the user cancels the Folder Name Dialog or presses Escape while the dialog is the topmost modal, THE SYSTEM SHALL close it without creating anything and restore focus to the Create Folder menu option.
- **FR-45:** THE SYSTEM SHALL trim leading and trailing whitespace from the folder name before validating or creating it.
- **FR-46:** THE SYSTEM SHALL allow the newly created folder to be opened and used as the destination for uploads.
- **FR-47:** THE SYSTEM SHALL NOT cancel, pause, or alter active or queued transfers when a folder is created.
- **FR-48:** THE SYSTEM SHALL keep the current selection, navigation history, and existing items unchanged when a folder is created.
- **FR-65:** THE SYSTEM SHALL make the Folder Name Dialog modal with focus trapped inside, move focus to the name input on open, dismiss any open item-details popover, export menu, or explorer menu before showing it, block explorer navigation, drag-and-drop, keyboard shortcuts, and opening the Transfer Modal while it is open, and preserve the typed name and focus across theme or language changes.
- **FR-66:** WHILE folder creation is in progress, THE SYSTEM SHALL prevent duplicate submission, show a creating state, and keep Create and Cancel disabled or idempotent so that at most one folder is created per confirmed request.
- **FR-67:** WHEN folder creation is requested while the listing is loading, empty, showing an error, paginated, or scrolled, THE SYSTEM SHALL allow creation, preserve existing selection and navigation history, show the created folder row, replace an empty state if applicable, ignore stale in-flight listing responses that would overwrite it, and show a localized success announcement; if a follow-up listing refresh fails, the created folder SHALL remain visible with a non-blocking localized refresh warning.
- **FR-68:** THE SYSTEM SHALL apply local folder-name validation only for trimming and non-emptiness, SHALL NOT impose operating-system filesystem character rules, reserved names, trailing-dot restrictions, or an additional local length limit, and SHALL rely on Google Drive to accept or reject other names; a Drive rejection SHALL leave the dialog open with a localized invalid-name explanation.
- **FR-69:** THE SYSTEM SHALL re-list the destination immediately before sending a folder creation request and SHALL check active items plus in-flight upload name reservations; IF the request succeeds but reconciliation finds another active item with the same name that appeared concurrently, THE SYSTEM SHALL remove only the newly created empty folder from that request and show the Folder Name Conflict message without touching the other item.
- **FR-70:** WHEN the user disconnects while the Folder Name Dialog is open or a folder creation request is in flight, THE SYSTEM SHALL close the dialog, discard unsubmitted input, cancel or await the in-flight request before sign-out completes, and leave no folder-creation work running after sign-out; if the request had already succeeded on Drive before cancellation, that folder may remain as an explicitly confirmed creation.
- **FR-71:** WHEN the user attempts to close the window while only the Folder Name Dialog is open with no creation request in flight, THE SYSTEM SHALL close the window without creating a folder; WHEN a folder creation request is in flight, THE SYSTEM SHALL include it in the close confirmation, keep it running if confirmation is cancelled, and abort or await it before closing if confirmation is accepted.
- **FR-72:** WHEN the user opens the newly created folder, THE SYSTEM SHALL navigate into it normally, and uploads started there SHALL bind to that folder as their destination.

## Non-Functional Requirements

- **NFR-1 (Streaming and Memory):** Uploads must read local files incrementally in bounded chunks and must not load an entire file into memory. The explorer and transfer modal must remain responsive while a large file or large batch is uploading; key interactions must respond within 100 ms as defined in FR-55.
- **NFR-2 (Progress Accuracy):** Progress must reflect bytes actually transferred, remain within 0% to 100%, handle zero-byte files without division by zero, and never use synthetic or time-based increments.
- **NFR-3 (Security Boundary):** Uploads and folder creation must preserve the application's existing security boundary: credentials remain protected via `safeStorage`, provider SDK calls and local filesystem I/O stay strictly in the Main Process, and the Renderer must not gain direct local filesystem or Drive API access.
- **NFR-4 (Visual Alignment):** The Explorer Actions Menu, Unsupported-Folder Notice, Folder Name Dialog, drop feedback, upload rows, tabs, and controls must use the existing Swiss Archive design tokens and must not introduce a new visual system.
- **NFR-5 (Accessibility):** The Explorer Actions Menu, Folder Name Dialog, drop target, tabs, and transfer controls must be keyboard operable, expose clear focus states, use menu and dialog semantics with focus trapping and restoration, and use tab semantics that identify the selected tab. Status, notices, validation, and progress text must remain readable in both themes.
- **NFR-6 (Localization Parity):** Every new user-facing label, notice, status, error category, validation message, and empty state must exist in English and Spanish. File names and file sizes must remain unchanged when the language changes.
- **NFR-7 (Reliability and Cleanup):** Failed or cancelled uploads must leave no incomplete file visible in Drive, must never overwrite an existing item, and must not prevent the remaining queue from continuing.
- **NFR-8 (Deterministic Verifiability):** Collision-safe naming, Drive name comparison, queue ordering and global positions, status transitions, tab selection, notice behavior, folder-name validation, error mapping, race reconciliation, and cleanup rules must be verifiable with fixed inputs and simulated provider outcomes, without a live Drive account.
- **NFR-9 (No Regressions):** Existing download transfers, folder navigation, item details, close confirmation, and transfer modal behavior must keep working. The full test suite and type check must pass with no new dependency and no continuous-integration workflow change.
- **NFR-10 (Folder Creation Integrity):** A folder creation attempt must either create exactly one empty folder in the confirmed destination or create nothing. It must never overwrite, rename, move, or delete an existing Drive item.
- **NFR-11 (Provider-Agnostic Boundary):** All upload and folder-creation operations must be exposed through provider-agnostic shared contracts and typed IPC, with provider-specific SDK/API details and local filesystem access isolated in the Main Process behind a storage-provider boundary; no Renderer or shared contract may depend directly on Drive-specific implementation details.

## Edge Cases

- **EC-1:** A zero-byte file is uploaded -> it is accepted, completes successfully, shows `0 B`, reports 0% while active, and reaches 100% on completion without division by zero.
- **EC-2:** The destination already contains `report.pdf` -> the upload becomes `report (1).pdf`.
- **EC-3:** Two files named `report.pdf` are uploaded in the same batch -> they become `report (1).pdf` and `report (2).pdf`.
- **EC-4:** The file name has no extension, such as `README` -> the counter is appended at the end, such as `README (1)`.
- **EC-5:** The file name has multiple dots, such as `archive.tar.gz` -> the counter is inserted before the final extension, such as `archive.tar (1).gz`.
- **EC-6:** A directory is dropped together with regular files -> the directory is ignored, the files are uploaded, and the inline dismissible Unsupported-Folder Notice explains that folders are not supported.
- **EC-7:** The file picker is cancelled -> no transfer is created and no notice or error is shown.
- **EC-8:** The user drops files while the explorer is loading, empty, or showing an error -> the current folder remains the destination, the upload is enqueued normally, and the Explorer Actions Menu remains visible.
- **EC-9:** The user navigates to another folder while an upload is running -> the upload continues to its original destination folder, the current folder listing is unchanged, and the destination cache is invalidated on completion.
- **EC-10:** The user returns to the destination folder before the upload completes -> the active upload is visible in the Uploads tab, and the new file appears automatically in the folder listing when the upload completes.
- **EC-11:** The network fails during an upload -> the transfer fails with a localized network message, any incomplete file is cleaned up, Retry is available, and the next queued transfer starts.
- **EC-12:** The user cancels the active upload -> the partial file is cleaned up, the transfer is marked cancelled, and the next queued transfer starts.
- **EC-13:** The user cancels a queued upload -> its name reservation is released, and the active upload and other queued uploads are unaffected.
- **EC-14:** The user retries a cancelled upload after the local source was deleted or moved -> the retry remains cancelled with a localized Source Unavailable reason and notification, no Drive request is sent, and Retry stays available.
- **EC-15:** The user disconnects during an upload -> the upload is cancelled, incomplete data is cleaned up, the queue is cleared, and no upload continues after sign-out.
- **EC-16:** The user closes the window during an upload -> the existing close confirmation includes the upload; cancelling keeps it running, and accepting cleans it up before closing.
- **EC-17:** The user switches theme or language during an upload -> the interface updates, but the transfer, progress, and destination do not change.
- **EC-18:** The user clears finished uploads while another upload is active -> the active and queued uploads remain.
- **EC-19:** The same local file is uploaded twice in one batch -> two independent entries are created with distinct collision-safe names.
- **EC-20:** A very large file is uploaded -> progress advances, scrolling and other explorer interactions respond within 100 ms, and the file is streamed without being loaded entirely into memory.
- **EC-21:** The destination folder is deleted, moved, or made inaccessible after the upload starts -> the upload fails with a localized destination-unavailable message and leaves no incomplete file.
- **EC-22:** A conflicting item appears in the destination after the upload was enqueued but before it completes -> revalidation assigns the next collision-safe name; the upload never overwrites the item.
- **EC-23:** The local source file is deleted, moved, locked, or changed while the upload is active -> the upload is cancelled with a localized notification, any incomplete Drive file is cleaned up, and the queue continues.
- **EC-24:** The application is restarted during an upload -> upload history is not restored and no transfer resumes automatically.
- **EC-25:** The Transfer Modal is opened while both a download and an upload are queued -> each tab shows its own entries, queue positions reflect the shared FIFO sequence, and only one transfer is active at a time.
- **EC-26:** The user opens the Transfer Modal with no uploads -> the Uploads tab shows a localized empty state and the Downloads tab remains available.
- **EC-27:** The user opens the Transfer Modal with an active upload and no active download -> the Uploads tab is selected.
- **EC-28:** The user drops non-file content, such as text or a URL, onto the explorer -> no upload is created and the existing explorer behavior is unchanged.
- **EC-29:** The user submits an empty or whitespace-only folder name -> a localized validation message appears, the dialog stays open, and no folder is created.
- **EC-30:** The user enters a folder name with leading or trailing spaces -> the name is trimmed before validation and creation.
- **EC-31:** The destination already contains an active file or folder with the requested name -> a localized conflict message appears, the dialog stays open, and no folder is created.
- **EC-32:** Drive rejects the folder name or the creation request fails -> a localized error appears, the entered name is preserved, the dialog stays open, and no folder is created.
- **EC-33:** The user cancels the Folder Name Dialog or presses Escape -> the dialog closes, no folder is created, and focus returns to the Create Folder option.
- **EC-34:** The user creates a folder at the Drive root -> the new folder appears in the visible root listing without a manual refresh.
- **EC-35:** The user creates a folder while an upload is active -> the upload is unaffected, and the new folder appears in the current listing.
- **EC-36:** The user creates a folder while the current folder is empty -> the empty state is replaced by the new folder row.
- **EC-37:** The user opens the newly created folder -> the explorer navigates into it and uploads started there target that folder.
- **EC-38:** The user switches theme or language while the Folder Name Dialog is open -> the dialog updates, keeps the typed name, and preserves focus.
- **EC-39:** The user submits the Folder Name Dialog multiple times while creation is in progress -> only one folder is created.
- **EC-40:** The current folder listing contains many items and is scrolled or paginated when the user creates a folder -> the folder is inserted in sorted order, scrolled into view, deduplicated against later page loads, and selection and navigation history remain unchanged.
- **EC-41:** The explorer is shown in any state -> the old Type/Name column header is replaced by the Explorer Actions Menu in the right corner of the breadcrumb row, with Create Folder and Upload Files always visible in normal and compact widths, and no separate actions row is rendered.
- **EC-42:** A directory-only drop occurs -> no upload is created and the Unsupported-Folder Notice explains that folders are not supported; dropping files without directories clears the notice.
- **EC-43:** The user dismisses a folder notice with the dismiss control or keyboard -> the notice disappears and does not block explorer actions.
- **EC-44:** A directory is dropped while the current folder listing is in error or loading -> the notice appears below the breadcrumb row and existing uploads or listing recovery are unaffected.
- **EC-45:** A file is deleted, moved, or locked while it is waiting in the queue -> when its turn arrives, before any Drive request, it is marked cancelled with a Source Unavailable reason and notification, and the next queued item starts.
- **EC-46:** The local source becomes locked or unreadable mid-upload -> the active upload is cancelled with notification, any incomplete Drive file is cleaned up, and the next queued item starts.
- **EC-47:** Google Drive storage quota or upload quota is exceeded -> the upload fails with a localized quota message, no partial file remains visible, and the queue continues.
- **EC-48:** The destination folder is read-only or lacks write permission -> the upload fails with a localized permission message without modifying any existing item.
- **EC-49:** Google Drive returns a rate-limit response -> the upload fails with a localized rate-limit message, Retry is available, and the queue continues.
- **EC-50:** The session is revoked or expires during upload -> the upload fails with a localized session-expired message and cleanup is attempted; any resulting sign-out clears the upload queue.
- **EC-51:** A selected file exceeds Google Drive's 5 TB per-file limit -> it fails before transfer with a localized file-too-large message and the remaining queue continues.
- **EC-52:** The user selects a very large batch of files -> every regular file gets its own queue entry, only one is active at a time, the UI stays responsive, and no application-level count limit rejects the batch.
- **EC-53:** One file in a batch disappears after selection -> that file is cancelled with notification while the other files upload normally.
- **EC-54:** The user creates a folder while the listing is loading, showing an error, paginated, or scrolled -> creation succeeds, stale list responses cannot remove the new row, the row is visible, and selection and navigation history are preserved.
- **EC-55:** A folder is created successfully but the follow-up listing refresh fails -> the created folder remains visible with a non-blocking localized refresh warning, and creation is not reported as failed.
- **EC-56:** A stale listing response arrives after folder creation succeeded -> the response is reconciled or ignored so the newly created folder remains visible exactly once.
- **EC-57:** The user triggers the Transfer Modal while the Folder Name Dialog is open -> the request is blocked, the Folder Name Dialog stays topmost, and no second modal opens.
- **EC-58:** An item-details popover or export menu is open when the Folder Name Dialog opens -> the transient overlay closes before the dialog receives focus.
- **EC-59:** The user closes the window while only the Folder Name Dialog is open -> the window closes without creating a folder.
- **EC-60:** The user closes the window while a folder creation request is in flight -> the close confirmation includes it; cancel keeps it running, and accept aborts or waits for it before closing.
- **EC-61:** The user disconnects while the Folder Name Dialog is open or a folder creation request is in flight -> the dialog closes, no folder creation continues after sign-out, and any request that already completed before cancel remains as a confirmed creation.
- **EC-62:** The user enters a folder name containing characters forbidden by a local operating system, such as `:` or `?` -> no local filesystem rule rejects it; Drive accepts it or returns a localized rejection while the dialog stays open.
- **EC-63:** The user enters a folder name longer than an operating-system filename limit -> Prydrive defers to Google Drive; a Drive rejection shows a localized invalid-name error and preserves the input.
- **EC-64:** Another client creates an active item with the same name between Prydrive's final validation and folder creation -> Prydrive detects the conflict, removes only the empty folder it just created, shows the conflict message, and leaves the other item untouched.
- **EC-65:** The user tries to create a folder with the same name reserved by an active or queued upload to the same folder -> folder creation is rejected with a localized conflict message and the upload continues unaffected.
- **EC-66:** A folder is created with the same name as an upload that was enqueued earlier but has not yet started -> when the upload starts it revalidates and uses the next collision-safe file name, for example `report (1).pdf`, without overwriting the folder.
- **EC-67:** An upload is retried after another item occupied its previously resolved collision-safe name -> the retry resolves the next available collision-safe name from the original source name and uploads from byte 0.
- **EC-68:** The local source file's size changes before a retry -> the retry reads the current file from the beginning, uses the new size as total bytes, and reports accurate progress.
- **EC-69:** A download and an upload are both in the shared queue -> the Floating Transfer Trigger and Uploads tab queue positions use the same global FIFO order, and only one transfer is active at a time.
- **EC-70:** The Uploads tab has queued uploads separated by a queued download -> upload rows display their true global positions with the download's slot accounted for, while the tab still shows only uploads.
- **EC-71:** A folder name is trimmed to an empty string -> validation rejects it as empty before any Drive request.
- **EC-72:** The destination folder becomes unavailable between opening the Folder Name Dialog and confirming -> creation fails with a localized destination-unavailable error, the dialog stays open with the input preserved, and nothing is created.

## Out of Scope

- Uploading folders, directory trees, or empty directories.
- Selecting a different destination folder during upload, including dropping files onto a folder row.
- Overwriting, replacing, or versioning existing Drive items.
- Asking the user to resolve each upload name conflict manually.
- Uploading from a URL, clipboard, camera, scanner, or another application's share menu.
- Converting uploaded files into Google Docs, Sheets, or Slides.
- Compressing, encrypting, or transforming files before upload.
- Pausing, resuming, or scheduling uploads.
- Resuming an interrupted upload after the application restarts.
- Persistent upload history across application restarts.
- Parallel uploads or parallel upload/download execution.
- Uploading while signed out or continuing an upload after sign-out.
- Operating-system notifications, toast notifications outside the application, or background uploads when the window is closed.
- Search, filter, or sort controls inside the Uploads tab.
- Changing sharing permissions, ownership, or metadata after upload.
- Drag-and-drop from a web browser or remote source.
- Creating folders outside the current Drive folder.
- Creating multiple folders in one action, folder templates, or nested folder trees in one action.
- Renaming, moving, deleting, copying, or changing sharing permissions of existing folders.
- Creating a folder and uploading files into it in one combined flow; the user creates the folder, opens it, and then uploads files.
- Folder colors, descriptions, stars, shortcuts, or custom metadata.
- Restoring deleted folders or auto-creating missing parent folders.
- Replacing the app's existing storage architecture with a Drive-only contract; provider-agnostic boundaries remain required.
- Local filesystem-style filename restrictions on Drive folder names.
- Automatic retry loops for provider errors.

## Completion Criteria

- All functional requirements and non-functional requirements in this specification are implemented and verifiable.
- Automated tests cover the Explorer Actions Menu, file selection and drop entry, files-only rejection, unsupported-folder notices, destination capture, FIFO shared queue behavior, global queue positions, progress including zero-byte files, completion refresh only for the visible destination, collision-safe naming with Drive name semantics, revalidation, cancellation, source-unavailable handling, retry re-resolution and resizing, clear-finished, provider error mapping, tabbed modal behavior, disconnect cleanup, close-confirmation integration, folder creation in degraded list states, folder-name validation, folder-name conflicts and races, duplicate-submit protection, session interactions with the Folder Name Dialog, and English/Spanish parity.
- The full test suite and type check pass with zero failures.
- The README documents the upload and folder-creation capabilities and its last-updated date is current.
- No new dependency and no continuous-integration workflow change are introduced.
- Visual verification confirms the Explorer Actions Menu, Unsupported-Folder Notice, Folder Name Dialog, drop feedback, upload progress, tabbed modal, empty states, focus behavior, compact width, and both themes without layout regressions.
- A performance check confirms that a large file streams without whole-file buffering and that scrolling, selection, menu opening, modal opening, and cancellation respond within 100 ms during upload.

## Open Questions

- None.

## Decisions / Clarifications (Changelog)

1. **Upload scope**:
   - *Question*: Should the first version support files, folders, or both?
   - *Agreement*: Files only. Folders are explicitly unsupported and ignored when dropped.
   - *Why*: Keeps the first upload specification focused and avoids recursive traversal, empty-directory handling, and folder-level conflict rules.

2. **Upload triggers**:
   - *Question*: How should a user start an upload?
   - *Agreement*: Both drag and drop onto the explorer and a visible Upload Files option in the Explorer Actions Menu that opens the native file picker.
   - *Why*: Covers the two expected desktop workflows without adding a destination picker or context-menu flow.

3. **Destination**:
   - *Question*: Where should uploaded files go?
   - *Agreement*: Always to the Drive folder active when the upload is enqueued. The destination is captured at enqueue time and does not change if the user navigates away.
   - *Why*: Matches the explorer's current-folder model and prevents an upload from silently following navigation.

4. **Name conflicts**:
   - *Question*: What should happen when a file with the same name already exists?
   - *Agreement*: Automatically assign a collision-safe name with an incremental counter. Never overwrite, replace, or trash an existing item.
   - *Why*: Protects user data and matches the existing download collision-safe naming behavior.

5. **Transfer interface**:
   - *Question*: Where should uploads be shown?
   - *Agreement*: In the existing Transfer Modal, separated into Downloads and Uploads tabs, with a shared Floating Transfer Trigger that identifies the active transfer direction.
   - *Why*: Keeps all transfer activity in one place while giving each direction a clear list and its own clear-finished action.

6. **Queue model**:
   - *Question*: Should uploads run independently or reuse the existing queue?
   - *Agreement*: Uploads join the existing sequential FIFO transfer queue, so at most one transfer is active at a time across downloads and uploads.
   - *Why*: Reuses the established queue behavior, avoids parallel stream management, and keeps the first upload version predictable.

7. **Session boundaries**:
   - *Question*: What should happen to uploads on disconnect or window close?
   - *Agreement*: Disconnect cancels and cleans up every upload. The existing close confirmation includes uploads; cancelling leaves them running, and accepting cancels and cleans them up before closing.
   - *Why*: Prevents transfers from leaking across accounts or sessions and avoids incomplete Drive files.

8. **Upload history**:
   - *Question*: Should upload entries survive an application restart?
   - *Agreement*: No. Upload entries exist only for the active session, matching the current transfer queue behavior.
   - *Why*: Avoids persistence, migration, and stale-source complexity in the first version.

9. **Localization**:
   - *Question*: What language support is required?
   - *Agreement*: Every new label, status, error, validation message, notice, and empty state must be available in English and Spanish.
   - *Why*: Maintains the existing bilingual parity of the application.

10. **Folder creation scope**:
    - *Question*: What does "create folders" include in this specification?
    - *Agreement*: The user can manually create a single empty folder inside the current Drive folder. Folder uploads remain out of scope.
    - *Why*: Provides the organization capability requested while keeping folder creation independent from the upload queue.

11. **Folder name conflicts**:
    - *Question*: What should happen when a folder with the same name already exists?
    - *Agreement*: Reject creation, keep the Folder Name Dialog open, and show a name-conflict message. Do not auto-rename or overwrite.
    - *Why*: The user explicitly chooses the folder name, so silent renaming would be surprising; rejecting prevents duplicate or confusing folder names.

12. **Folder name validation**:
    - *Question*: How should invalid folder names be handled?
    - *Agreement*: Trim leading and trailing whitespace, reject empty or whitespace-only names, and surface any name rejected by Drive with a clear error while keeping the dialog open.
    - *Why*: Keeps the folder name predictable and gives the user a chance to correct it without losing input.

13. **Folder creation interaction**:
    - *Question*: How does folder creation interact with the explorer and uploads?
    - *Agreement*: A visible Create Folder option opens a Folder Name Dialog. The created folder appears immediately in the current listing, does not change selection or navigation history, does not disturb active or queued transfers, and can then be opened and used as an upload destination.
    - *Why*: Keeps folder creation simple and independent while allowing the user to organize uploads in a newly created folder.

14. **Explorer table header replaced by actions menu**:
    - *Question*: Where should the Upload and New Folder actions be placed, and what happens to the table header?
    - *Agreement*: Replace the explorer table column header with a sticky Explorer Actions Menu containing exactly two options, in order: Create Folder and Upload Files.
    - *Why*: Keeps both commands always accessible and removes the now-unneeded column header row.

15. **Menu availability and layout**:
    - *Question*: How should the menu behave in loading, error, compact, or scrolled states?
    - *Agreement*: The menu stays visible and usable in normal, loading, empty, error, paginated, scrolled, and compact-width states; only session teardown disables it.
    - *Why*: Folder context is already known during list loading or error, and hiding actions would block recovery workflows.

16. **Unsupported-folder notice**:
    - *Question*: Where, how long, and how often should unsupported-folder feedback appear?
    - *Agreement*: Use one dismissible inline `role="status"` banner directly below the menu. Replace rather than stack notices; clear on dismissal, folder navigation, or a later drop with no directories.
    - *Why*: Provides accessible, non-blocking feedback without toast spam.

17. **Error taxonomy**:
    - *Question*: How should provider and local failures be presented?
    - *Agreement*: Map failures to localized categories for session, permission, quota, rate limit, destination, source, file size, invalid folder name, network, and unknown errors. Use the localized category as the primary message and offer Retry on failed/cancelled uploads.
    - *Why*: Gives deterministic, bilingual, user-readable errors without exposing raw provider payloads.

18. **Drive name semantics**:
    - *Question*: How are names compared, do trashed items count, and when is naming revalidated?
    - *Agreement*: Compare full Drive names without case folding or Unicode normalization, ignore trashed items, and revalidate when an attempt starts and immediately before finalizing an upload. A new conflict gets the next collision-safe name.
    - *Why*: Matches Google Drive's opaque and non-unique name model while preserving Prydrive's no-overwrite guarantee.

19. **Shared queue positions**:
    - *Question*: Are queue positions global or per tab, and what do trigger counters show?
    - *Agreement*: Queue Position is global 1-based order across all active/queued transfers. The Uploads tab shows that global position for queued uploads, and the Floating Transfer Trigger shows the shared count across downloads and uploads.
    - *Why*: Makes actual start order predictable when directions share one sequential queue.

20. **Folder Name Dialog modality and focus**:
    - *Question*: How does the dialog interact with other overlays, keyboard, and focus?
    - *Agreement*: The dialog is modal with a focus trap; opening it closes transient popovers/menus and blocks the explorer and Transfer Modal. Escape closes only the topmost dialog, and focus restores to Create Folder on cancel.
    - *Why*: Prevents ambiguous navigation or stacked-modal races and keeps keyboard behavior predictable.

21. **Responsiveness criterion**:
    - *Question*: What objective responsiveness defines "remain responsive"?
    - *Agreement*: Stream in bounded chunks and require scrolling, selection, menu opening, modal opening, and cancellation to respond within 100 ms during a large upload.
    - *Why*: Provides a measurable performance and streaming target for tests and verification.

22. **Completion visibility after navigation**:
    - *Question*: Should an upload be made visible when its destination is not the current folder?
    - *Agreement*: No. Only update the visible listing when the destination is the currently displayed folder; otherwise invalidate its cache and show the file when the user next opens that folder.
    - *Why*: Prevents background transfers from mutating or navigating a folder the user is not viewing.

23. **Folder destination at confirmation**:
    - *Question*: Which folder is used if navigation could occur while the dialog is open?
    - *Agreement*: The active folder at confirmation, which is the same folder captured when the dialog opened because the modal blocks navigation.
    - *Why*: Removes ambiguity between the folder shown at open and the folder visible at submit.

24. **Picker versus drop directory handling**:
    - *Question*: How can a picker selection include a directory if the picker is files-only?
    - *Agreement*: The native picker accepts files only; directory handling applies exclusively to drag-and-drop, which can include directories.
    - *Why*: Removes an unreachable picker branch while retaining safe drop behavior.

25. **Unavailable local source**:
    - *Question*: What happens if a source file is moved, deleted, or locked while queued or uploading?
    - *Agreement*: Cancel with a localized Source Unavailable reason and notification, send no Drive request when queued, clean up an active partial upload, and continue the queue.
    - *Why*: Gives immediate, predictable feedback and avoids orphaned Drive files.

26. **Provider error coverage**:
    - *Question*: Which provider failures must be covered?
    - *Agreement*: Cover quota, permission/read-only, rate limit, revoked session, destination unavailable, file-too-large, and network failures, each with localized messaging and queue continuation.
    - *Why*: Covers all known Drive failure classes without stopping remaining transfers.

27. **Folder creation in degraded list states**:
    - *Question*: Does folder creation work during loading, error, pagination, or scroll, and what if refresh fails?
    - *Agreement*: Creation works in all those states; the new row is inserted in sorted order, deduplicated, protected from stale responses, and kept visible with a warning if refresh fails.
    - *Why*: Folder context is known independently of the listing and successful creation must never look like failure.

28. **Session and overlay events during folder dialog**:
    - *Question*: What happens on disconnect, close, or Transfer Modal opening while the dialog is open or creation is in flight?
    - *Agreement*: Transfer Modal opening is blocked; disconnect closes the dialog and aborts or awaits in-flight creation; window close includes in-flight creation in confirmation and closes without creation when only the dialog is open.
    - *Why*: Prevents cross-session creation leaks and conflicting modal stacks.

29. **Folder/upload race handling**:
    - *Question*: How are races between folder creation and queued uploads or external changes handled?
    - *Agreement*: Folder conflicts include in-flight upload reservations; uploads revalidate before start and finalization; folder creation re-lists before create and removes only its own just-created empty folder if a concurrent duplicate is found.
    - *Why*: Upholds no-overwrite and duplicate-folder rules even under concurrent changes.

30. **Large batches and Drive limits**:
    - *Question*: Is there a batch limit or file-size rule?
    - *Agreement*: No application-level count cap; accept all regular files as entries, follow Google Drive's 5 TB per-file limit, and surface provider quota/rate errors per file while continuing the queue.
    - *Why*: Matches Google Drive behavior without inventing local batch restrictions.

31. **Folder name rules**:
    - *Question*: Which local naming restrictions apply?
    - *Agreement*: Local validation is limited to trimming and non-emptiness; do not apply OS filesystem character or reserved-name rules, and let Drive accept or reject names.
    - *Why*: Matches Google Drive's own validation rather than local filesystem limitations.

32. **Retry revalidation and source changes**:
    - *Question*: Does retry reuse the old name/size, and what if another item took the old name?
    - *Agreement*: Retry reads the current source from byte 0 with current size and resolves the next available collision-safe name from the original base name against fresh state.
    - *Why*: Avoids overwriting items that claimed the old name and keeps progress accurate after local changes.

33. **Provider-agnostic architecture verification**:
    - *Question*: Is the architecture requirement to use a provider abstraction satisfied?
    - *Agreement*: Verification found no unified `StorageProvider` interface in the current codebase. The spec therefore requires NFR-11: provider-agnostic shared contracts and typed IPC, with Drive SDK and filesystem work isolated in the Main Process behind a storage-provider boundary to be established or honored in the Technical Plan.
    - *Why*: Aligns the feature with Constitution principle 2 and prevents a Drive-only shortcut in the Renderer or shared contracts.

34. **Zero-byte files**:
    - *Question*: Is a zero-byte file uploadable and how is its progress shown?
    - *Agreement*: Yes. It uploads as an empty file, shows `0 B`, reports 0% while active, and reaches 100% on completion.
    - *Why*: Zero-byte files appear in the explorer and must be uploadable without division-by-zero errors.

35. **Folder refresh failure after successful creation**:
   - *Question*: What happens when creation succeeds but reloading the listing fails?
   - *Agreement*: Keep the created folder row visible from the successful response and show a non-blocking localized refresh warning; creation remains successful.
   - *Why*: Prevents reporting a created folder as failed and keeps the UI consistent.

36. **Explorer actions menu placement**:
   - *Question*: Where should the Create Folder and Upload Files options sit, and what happens to the menu row?
   - *Agreement*: Move both options to the right corner of the explorer breadcrumb row (the row that shows the current folder path, such as My Drive). Remove the separate actions row. The Unsupported-Folder Notice now renders directly below the breadcrumb row at the top of the explorer content area.
   - *Why*: Frees vertical space for the explorer listing while keeping the actions next to the current folder path.
