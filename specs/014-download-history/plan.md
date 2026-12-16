# Technical Plan: Spec 014 — Download History Access and Transfer Widget Visibility

## 0. Preconditions and Scope

| Gate | Result |
| :--- | :--- |
| `specs/014-download-history/spec.md` status | `approved` (no open questions, no `[NEEDS CLARIFICATION]`) |
| Constitution alignment | Principles 1, 2, 3, 5, 6 have no impact; Principle 4 is covered by NFR-7 and the red-first test list in section 6 |
| New dependencies | None. `lucide-react@0.453.0` already exports `ClockArrowDown`, the exact "clock with a downward arrow" glyph required by FR-1 |
| New IPC channels / preload methods | None (see decision D2) |
| Persistence | None. History stays in React state only (FR-14, NFR-3) |
| Main-process touch | Yes: `download-queue-manager.ts`. A `pnpm run dev` restart is mandatory after implementation |
| Configuration touch | Allowlist entries in `tsconfig.web.json` for the rendered test files (CR-2, CR-3). Configuration changes also require a `pnpm run dev` restart |

This plan supersedes the following normative rules of Spec 012, as declared by Spec 014 FR-17 and changelog decisions 6 and 11:

| Spec 012 rule | New behavior |
| :--- | :--- |
| FR-6.3 — hide the floating trigger after a 4-second completion grace period | FR-17 — hide by the end of the update that clears the Active Group, with no timer |
| FR-8 — freeze the grace timer while the queue modal is open | FR-17 / FR-18 — no timer exists to freeze; hiding never disturbs the open modal |
| FR-10 — cluster order `Refresh → Language → Theme → Settings → About → Disconnect` | FR-1 — `Refresh → Language → Theme → Settings → Download History → About → Disconnect` |
| FR-12 string values for the active/completed section titles, empty state, and clear action | FR-16 — canonical strings below, including `transfers_clear_history` |

Spec 014 change request CR-1 (approved 2026-12-16, changelog decision 20) tightens FR-10: an accepted retry must rejoin at the end of Queue Order. It adds no scope beyond `retry()` ordering, the resulting Active Group position, and its deterministic test (D12).

Spec 014 change request CR-2 (approved 2026-12-16, changelog decision 21) closes the coverage gaps reported by validation. It adds behavioral tests for the Clear History activation snapshot, uncapped retention, and the workspace-view decision; rendered tests for the empty state, separate re-download rows, a language switch, and simultaneous transitions; and one `tsconfig.web.json` allowlist entry for the rendered test. Runtime behavior changes only where FR-12 already required the activation snapshot (decisions D13–D15, sections 6.G and 6.I).

Spec 014 change request CR-3 (approved 2026-12-16, changelog decision 22) closes the last uncovered clause and three weak spots reported by the re-validation: it makes FR-2's no-mutation and background-blocking clauses testable, states that the modal never writes its scroll offset (FR-9), requires dialog semantics from rendered markup (NFR-4), allows contract assertions only when paired with a rendered assertion (NFR-7), and adds the action and floating widget presentations to the rendered test list. No runtime change is expected: the existing markup and handlers already satisfy these clauses. The work is test-level, plus one `tsconfig.web.json` allowlist entry for `tests/unit/download-surface-verification.test.tsx` (decisions D16–D17, section 6.H).

---

## 1. Files and Responsibilities

### A. Shared Contracts and Pure Helpers (`src/shared/`)

- `src/shared/types.ts`
  - `DownloadTransferItem` changes:
    - **Add `createdAt?: number`**: the enqueue instant. It is the creation-order key for FR-8 tie-breaking and the FR-26 fallback when no Terminal Timestamp exists. It is never cleared, not even by a retry (FR-10).
    - **Rename `completedAt?: number` → `terminalAt?: number`**: one field with the single meaning "Terminal Timestamp" for `completed`, `failed`, and `cancelled` (FR-8, FR-21). The rename is safe because the field is never persisted and the preload `.d.ts` only re-exports the interface. Only `download-queue-manager.ts` (writer) and `DownloadQueueModal.tsx` (reader) reference it.
    - `startedAt?: number` keeps its current meaning (the moment a queued entry becomes `downloading`) and is never used for ordering.
- `src/shared/download-helpers.ts`
  - **Remove `FLOATING_TRIGGER_GRACE_MS`** and its JSDoc. FR-17 eliminates the grace period; leaving a constant at `0` would invite a timer to be reintroduced (NFR-6).
  - **Keep `hasInFlightTransfers` as the single visibility predicate.** FR-17, FR-19, and FR-20 all reduce to "the Active Group is non-empty", so no additional state machine is required (NFR-6).
  - **Sort inside `partitionTransfersByStatus`** so the modal never sorts in its own render:
    - `inFlight` → `sortActiveGroup` (FR-4).
    - `failed`, `cancelled`, `finished` → `sortByTerminalTimestampDesc` (FR-5, FR-6, FR-7).
    - `hasClearable` → `failed.length + cancelled.length + finished.length > 0` (FR-12, FR-22). Today it omits `failed`, which would leave "Clear history" disabled while the Failed section is populated.
  - **Add the ordering, presentation, and Clear History helpers** described in section 2: `resolveTerminalTimestamp`, `sortActiveGroup`, `sortByTerminalTimestampDesc`, `isRetryBlockedByActiveDuplicate`, `formatTerminalTimestamp`, `selectClearableTransferIds`, and `removeTransfersByIds`. The last two make FR-12's activation snapshot explicit, instead of filtering live statuses inside the state updater (EC-13).
  - `getTransferQueueSummary` is left untouched: it still feeds the hover pill. With FR-17 the terminal branches become unreachable, but they are presentation code preserved by FR-15 and removing them is out of scope.
- `src/shared/shell-state.ts`
  - **Add `resolveAppView(authState, hasProfile)`**: the single pure decision mapping the authentication state to the rendered workspace view (`restoring_session`, `offline`, `shell`, `welcome`). `App.tsx` consumes it, so "the modal is gone after disconnect" becomes an executable assertion instead of an inferred one (FR-14, EC-19).
- `src/shared/i18n/translations.ts`
  - **Add** `menu_download_history`: `'Download history'` / `'Historial de descargas'` (FR-16).
  - **Rename** `transfers_clear_completed` → `transfers_clear_history`: `'Clear history'` / `'Limpiar historial'` (FR-16). The old label ("Clear completed") no longer describes the behavior because failed entries are cleared too.
  - **Change values** to the canonical strings of FR-16:
    - `transfers_section_active`: `'In progress & queued'` → `'In progress'` / `'En curso y en cola'` → `'En curso'`.
    - `transfers_section_completed`: `'Completadas'` → `'Terminadas'` (English stays `'Completed'`).
    - `transfers_empty`: `'No download transfers in this session.'` → `'No downloads yet.'` / `'No hay transferencias de descarga en esta sesión.'` → `'Aún no hay descargas.'`.
  - `transfers_section_failed` (`'Failed'` / `'Fallidas'`) and `transfers_section_cancelled` (`'Cancelled'` / `'Canceladas'`) already match FR-16 and stay unchanged.

### B. Main Process (`src/main/`)

- `src/main/core/download-queue-manager.ts` — the only writer of terminal state, therefore the only place that can assign the Terminal Timestamp:
  - **Injected clock**: add an optional fourth constructor parameter `now: () => number = Date.now`. Existing three-argument constructions in `tests/unit/download-stream.test.ts` keep compiling and keep working; new tests can freeze time to assert exact timestamps.
  - **`enqueue`**: stamp `createdAt: this.now()` and reuse the same value for the `transfer-${...}` id. A queued entry always has a creation time from its first millisecond of life.
  - **`markTerminal` (new private method)**: the single transition helper described in section 3.A. It guards against double-stamping the same attempt and is used by every terminal transition.
  - **`processQueue`**: `completed`, `failed`, and the abort/cancel branch inside the `finally` path all go through `markTerminal` before `emitProgress`, so the Renderer never receives a terminal entry without a Terminal Timestamp.
  - **`cancel(transferId)`**: `markTerminal(item, 'cancelled')` for both `downloading` and `queued` entries, before the emit.
  - **`retry(transferId)`**: add the FR-11 admission guard, clear `terminalAt`, and move the entry to the end of the queue so it rejoins after every queued entry (FR-10, EC-24, CR-1) (section 3.D). `createdAt`, `id`, `driveItemId`, `exportMimeType`, and the destination path are preserved (FR-10).
  - **`verifyInFlightTransfers`**: unchanged behavior, but explicitly does **not** call `markTerminal`. Those entries are removed from the queue and suppressed by `removedTransferIds`, so they must never reach history (FR-25, EC-23).
  - `clearCompleted()` is dead code (no caller) and stays untouched: adding a clear-history IPC is rejected in decision D2.
- No changes to `src/main/ipc/download-ipc.ts`, `src/main/index.ts`, `src/preload/index.ts`, or `src/preload/index.d.ts`.

### C. Renderer (`src/renderer/src/`)

- `src/renderer/src/components/shell/MenuBar.tsx`
  - New optional prop `onOpenDownloadHistory?: () => void`.
  - New button rendered **between `settings-btn` and `about-btn`** (FR-1): `data-testid="download-history-btn"`, `type="button"`, `ClockArrowDown` icon at `w-3.5 h-3.5`, `title` and `aria-label` from `getTranslation(language, 'menu_download_history')`, and the exact `30px × 30px` Swiss Archive utility classes already used by `settings-btn` / `about-btn` (NFR-4).
- `src/renderer/src/components/shell/AppShell.tsx`
  - Pass `onOpenDownloadHistory={openQueueModal}` in the default `MenuBar` branch: the new action and the floating widget open the same modal from the same context state (FR-2).
  - Extend the `renderMenuBar` escape-hatch prop type with `onOpenDownloadHistory` for contract completeness (the hatch is unused today).
  - Rename the modal prop wiring `onClearCompleted` → `onClearHistory`.
- `src/renderer/src/context/DownloadContext.tsx`
  - Rename `clearCompleted` → `clearHistory` in `DownloadContextType`, the default context, and the provider.
  - Compute `selectClearableTransferIds(transfers)` from the snapshot captured by the callback (the activation instant) and apply `setTransfers((prev) => removeTransfersByIds(prev, ids))`. Active and queued entries are never removed (EC-3), and an entry that becomes terminal after activation survives because its id is not in the captured set (FR-12, EC-13).
  - No IPC call and no new state.
- `src/renderer/src/App.tsx`
  - Replace the inline `authState === 'restoring_session'`, `'offline'`, and `'authenticated' && userProfile` comparisons with a `resolveAppView(...)` switch. The rendering stays identical, but `AppShell` — and therefore the modal — is produced by exactly one view, so disconnection provably discards it (FR-14, EC-19).
- `src/renderer/src/components/transfer/DownloadQueueModal.tsx`
  - Prop rename `onClearCompleted` → `onClearHistory`; keep every other prop.
  - `partitionTransfersByStatus` already returns the sorted sections; the render order stays Active → Failed → Cancelled → Completed and `renderSection` already returns `null` for empty sections (FR-3, EC-20). Add `data-testid={\`download-queue-section-${titleKey}\`}` to each section header for source and SSR assertions.
  - Replace the local `formatCompletionTime` with the shared `formatTerminalTimestamp(item.terminalAt)` and render it for **completed, failed, and cancelled** rows (FR-21), inside a `data-testid={\`transfer-terminal-time-${item.id}\`}` span.
  - Disable the retry button for `failed`/`cancelled` rows when `isRetryBlockedByActiveDuplicate(transfers, item)` is true, and expose `aria-disabled` with the same condition (FR-11, EC-14).
  - Footer: label from `transfers_clear_history`, `disabled={!partitioned.hasClearable}` (FR-22), unchanged geometry.
  - Do not add any `scrollTop` / `scrollTo` write and do not key the scroll container on `transfers` (FR-9, FR-18, NFR-2).
- `src/renderer/src/components/transfer/FloatingTransferTrigger.tsx`
  - Delete the `isVisible` state, `graceTimeoutRef`, `prevTransferCountRef`, the visibility `useEffect`, the unmount cleanup, the `FLOATING_TRIGGER_GRACE_MS` import, and the `isModalOpen` prop.
  - Derive visibility from statuses on every render: `const isVisible = hasInFlightTransfers(transfers) && activeTransfer !== null` (FR-17, FR-19, FR-20, NFR-6).
  - Keep the resting card, 260px hover expansion, Drive emblem, badge, progress bar, and click/focus handlers byte-for-byte (FR-15).
  - Reset `isHovered` when the widget becomes hidden with a non-timer effect guarded by `if (!isVisible && isHovered)`, so a reappearing widget renders in its resting presentation (FR-19, EC-11).
- `src/renderer/src/components/explorer/FileExplorer.tsx`
  - Stop passing `isModalOpen` to `FloatingTransferTrigger` and remove the now-unused `isQueueModalOpen` destructure. `onClick={openQueueModal}` stays.

**CR-3 note — no runtime change expected:** every clause added by CR-3 is already satisfied by the current renderer code. `openQueueModal` only flips a boolean through `setIsQueueModalOpen`; the modal root already renders a `fixed inset-0 z-50` overlay with the dialog card carrying `role="dialog"`, `aria-modal="true"`, `aria-label={getTranslation(language, 'transfers_modal_title')}`, `onClick={onClose}` on the overlay and `stopPropagation` on the card; `MenuBar` renders the Download History button whenever the handler is passed (always in `AppShell`); and `FloatingTransferTrigger` returns `null` when no entry is in flight. If any rendered assertion in section 6.H fails, the minimal fix is applied to the component rather than weakening the assertion.

### D. Documentation (no code impact)

- `specs/012-download-transfers/spec.md`: annotate FR-6.3 and FR-8 with "Superseded by Spec 014 FR-17/FR-18" and FR-10's cluster order with "Extended by Spec 014 FR-1". This removes the two-approved-specs contradiction flagged in the QA audit without rewriting 012's intent.
- `README.md`: extend the download bullet list with session download history / clear history, and move `Last updated:` to the implementation date (AGENTS.md rule 11). The file is 84 lines against a 250-line budget.
- `MEMORY.md`: record the spec phase, the `terminalAt`/`createdAt` decision, the renderer-only clear, and the removed grace period.
- `AGENTS.md` and `docs/constitution.md`: no change required.

### E. Automated Tests (`tests/`)

Detailed in section 6. Two levels are used (NFR-7): executable logic stays in `.ts` suites, while the download modal and the other transfer surfaces are also verified at rendered level in `tests/unit/download-modal-verification.test.tsx` (CR-2) and `tests/unit/download-surface-verification.test.tsx` (CR-3), both of which **must be listed in the explicit `tsconfig.web.json` allowlist** (`tsconfig.node.json` excludes `tests/**/*.tsx`). The Vitest include pattern already matches `.tsx`, so no test-runner configuration changes. Source-text assertions remain only for wiring or mounting invariants, or for behavior that cannot execute in the Node environment, and each of those is paired with a rendered assertion (NFR-7, CR-3).

---

## 2. Business Logic and Decoupled Functions

All helpers are pure, synchronous, and free of Electron, React, I/O, timers, and locale-dependent formatting.

```ts
// src/shared/download-helpers.ts

/**
 * Resolves the ordering key of an entry: the Terminal Timestamp, its creation
 * time as a fallback, or null when neither exists (FR-8, FR-26).
 */
export function resolveTerminalTimestamp(item: DownloadTransferItem): number | null;

/**
 * Active Group order: downloading entries first, then queued entries keeping
 * their queue order (FR-4). Stable; never mutates the input.
 */
export function sortActiveGroup(entries: DownloadTransferItem[]): DownloadTransferItem[];

/**
 * Terminal order: most recent first, nulls last, ties broken by creation time
 * and finally by original array position so the result is total and stable
 * (FR-5, FR-6, FR-7, FR-8, EC-1, EC-16, EC-17).
 */
export function sortByTerminalTimestampDesc(
  entries: DownloadTransferItem[]
): DownloadTransferItem[];

/**
 * True when another entry for the same Drive item is downloading or queued,
 * which forbids retrying this one (FR-11, EC-14). The target itself is excluded.
 */
export function isRetryBlockedByActiveDuplicate(
  transfers: DownloadTransferItem[],
  target: DownloadTransferItem
): boolean;

/**
 * Local 24-hour HH:MM:SS, prefixed with YYYY-MM-DD when the instant falls on a
 * different local calendar day than `now`. Empty string for a missing or
 * non-finite timestamp (FR-21). `now` is injectable for deterministic tests.
 */
export function formatTerminalTimestamp(
  timestamp: number | null | undefined,
  now?: number
): string;

/**
 * Ids of the entries that are terminal at this instant: the Clear History
 * removal set, fixed at activation and never recomputed (FR-12, EC-13).
 */
export function selectClearableTransferIds(
  transfers: DownloadTransferItem[]
): string[];

/**
 * Removes exactly the given ids and keeps every other entry, including entries
 * that became terminal after the ids were captured (FR-12, EC-13).
 */
export function removeTransfersByIds(
  transfers: DownloadTransferItem[],
  ids: readonly string[]
): DownloadTransferItem[];

// src/shared/shell-state.ts

/**
 * Maps the current authentication state to the rendered workspace view.
 * `shell` is the only view that mounts AppShell and therefore the modal
 * (FR-14, EC-19).
 */
export function resolveAppView(
  authState: AuthState,
  hasProfile: boolean
): 'restoring_session' | 'offline' | 'shell' | 'welcome';
```

`DownloadQueueManager` (private surface added):

```ts
constructor(
  settingsStorage: DownloadSettingsStorage,
  tokenStorage: TokenStorage,
  googleClient: GoogleAuthClient,
  now: () => number = Date.now // NEW, optional, FR-8/FR-26 determinism
);

private markTerminal(
  item: DownloadTransferItem,
  status: 'completed' | 'failed' | 'cancelled'
): void;
```

---

## 3. Algorithm in Pseudocode

### A. Terminal Timestamp lifecycle (Main Process)

```text
PROCEDURE markTerminal(item, status):
    IF item.status == status AND item.terminalAt != undefined THEN
        RETURN                      # same attempt already stamped (abort double-path)
    item.status     = status
    item.terminalAt = now()         # FR-8: every terminal transition stamps once
    RETURN

ON enqueue(params):
    now = this.now()
    item = { ..., status: 'queued', createdAt: now, terminalAt: undefined }
    queue.push(item); emitProgress(item); processQueue()

ON stream success           -> markTerminal(item, 'completed'); item.progressPercent = 100
ON stream abort/cancel      -> markTerminal(item, 'cancelled')
ON stream failure           -> markTerminal(item, 'failed'); item.error = message
ON cancel(transferId)       -> markTerminal(item, 'cancelled')   # downloading or queued
ON verifyInFlightTransfers  -> remove from queue, emit notice, DO NOT markTerminal (FR-25)

ON retry(transferId):
    IF admissionRejected(transferId) THEN RETURN            # section 3.D
    item.status = 'queued'
    item.terminalAt = undefined                              # FR-10: new attempt, no timestamp
    QUEUE.moveToEnd(item)                                    # CR-1: rejoin after every queued entry (FR-10, EC-24)
    item.error = undefined; item.warning = undefined
    item.transferredBytes = 0; item.progressPercent = 0
    emitProgress(item); ensureMonitoringTimer(); processQueue()
    # createdAt, id, driveItemId, exportMimeType and destinationPath are preserved
```

### B. Section ordering pipeline (shared, runs during render)

```text
PROCEDURE partitionTransfersByStatus(transfers):
    inFlight  = [t for t in transfers if t.status in ('downloading','queued')]
    failed    = [t for t in transfers if t.status == 'failed']
    cancelled = [t for t in transfers if t.status == 'cancelled']
    finished  = [t for t in transfers if t.status == 'completed']
    RETURN {
        inFlight:  sortActiveGroup(inFlight),
        failed:    sortByTerminalTimestampDesc(failed),
        cancelled: sortByTerminalTimestampDesc(cancelled),
        finished:  sortByTerminalTimestampDesc(finished),
        activeCount:    length(inFlight),
        completedCount: length(finished),
        hasClearable:   length(failed) + length(cancelled) + length(finished) > 0
    }

PROCEDURE sortActiveGroup(entries):
    RETURN [e in entries if e.status == 'downloading']
         + [e in entries if e.status == 'queued']        # filter preserves queue order

PROCEDURE sortByTerminalTimestampDesc(entries):
    position = { entry.id -> originalIndex }
    RETURN stableSort(copy(entries), COMPARE a b:
        ta = resolveTerminalTimestamp(a); tb = resolveTerminalTimestamp(b)
        IF ta == null AND tb == null THEN RETURN position[b] - position[a]
        IF ta == null THEN RETURN +1                     # no timestamp -> last (EC-16)
        IF tb == null THEN RETURN -1
        IF ta != tb THEN RETURN tb - ta                  # most recent first (FR-5..7)
        ca = a.createdAt OR -infinity; cb = b.createdAt OR -infinity
        IF ca != cb THEN RETURN cb - ca                  # created later first (FR-8, EC-1)
        RETURN position[b] - position[a]                  # stable total order
    )

PROCEDURE resolveTerminalTimestamp(item):
    IF isFinite(item.terminalAt) THEN RETURN item.terminalAt
    IF isFinite(item.createdAt)  THEN RETURN item.createdAt   # FR-26 fallback
    RETURN null
```

Ordering follows the recorded values only; the current clock is never consulted, so a backward clock change cannot reorder history (EC-17).

### C. Floating widget visibility (Renderer, no timer)

```text
PROCEDURE FloatingTransferTrigger(transfers):
    summary      = getTransferQueueSummary(transfers)
    isVisible    = hasInFlightTransfers(transfers) AND summary.activeTransfer != null
    IF NOT isVisible THEN
        RENDER null                        # same update that applied the last exit (FR-17)
    IF isVisible AND NOT isHovered THEN
        RENDER resting 40x40 card          # FR-15, FR-19
    IF isVisible AND isHovered THEN
        RENDER expanded 260px pill          # FR-15

EFFECT when (isVisible, isHovered) change:
    IF NOT isVisible AND isHovered THEN set isHovered = false   # FR-19 resting on reappearance
```

### D. Retry admission (FR-11)

```text
PROCEDURE admissionRejected(transferId):
    target = queue.find(id == transferId)
    IF target == null OR target.status NOT in ('failed','cancelled') THEN RETURN true
    duplicate = queue.some(e => e.id != target.id
                              AND e.driveItemId == target.driveItemId
                              AND e.status in ('downloading','queued'))
    RETURN duplicate

PROCEDURE isRetryBlockedByActiveDuplicate(transfers, target):   # Renderer mirror
    RETURN transfers.some(e => e.id != target.id
                            AND e.driveItemId == target.driveItemId
                            AND e.status in ('downloading','queued'))
```

Main is authoritative; the Renderer mirror only disables the control so the rejection is never a silent no-op.

### E. Clear History activation snapshot (Renderer, FR-12)

```text
ON clearHistory():
    ids = selectClearableTransferIds(transfers)          # snapshot at activation
    setTransfers(prev => removeTransfersByIds(prev, ids))

PROCEDURE selectClearableTransferIds(transfers):
    RETURN transfers.filter(isTerminalTransferStatus).map(item => item.id)

PROCEDURE removeTransfersByIds(prev, ids):
    RETURN prev.filter(item => NOT ids.includes(item.id))
    # No status is read inside the updater, so an entry that turned terminal
    # after activation is absent from ids and survives (EC-13).
```

### F. Workspace view decision (shared, FR-14)

```text
resolveAppView(authState, hasProfile):
    SWITCH authState:
        'restoring_session'      -> 'restoring_session'
        'offline'                -> 'offline'
        'authenticated'          -> hasProfile ? 'shell' : 'welcome'
        'unauthenticated'        -> 'welcome'
        'awaiting_authorization' -> 'welcome'
```

`App.tsx` mounts `AppShell` — and therefore the download modal — only for the `shell` view. Because `awaiting_authorization` is rendered by the welcome view's own awaiting modal, the mapping preserves current behavior while making disconnection provably discard the modal (FR-14, EC-19).

---

## 4. Interface Design and Visual Palette Contract

### A. Top Utility Cluster Action (FR-1, NFR-4)

```text
Order: [Refresh] -> [Language] -> [Theme] -> [Settings] -> [Download History] -> [About] -> [Disconnect]
Element: <button data-testid="download-history-btn">
Icon: ClockArrowDown (lucide-react) at w-3.5 h-3.5
Geometry: w-[30px] h-[30px] rounded-[4px] border border-[#C9C6BD] dark:border-[#2C323D]
Surface: bg-[#FFFFFF] dark:bg-[#181C23] text-[#111315] dark:text-[#F3F4F6]
Hover: hover:bg-[#ECEAE3] dark:hover:bg-[#1E232C] hover:border-[#1B44E8] dark:hover:border-[#3B66FF]
Focus: focus:outline-none focus-visible:ring-1 focus-visible:ring-[#1B44E8] dark:focus-visible:ring-[#3B66FF]
Press: active:scale-95
Label: title + aria-label = getTranslation(language, 'menu_download_history')
Always rendered in the authenticated workspace, regardless of transfer count (FR-13, EC-4, EC-22)
```

### B. Download Queue Modal (FR-3 … FR-9, FR-21, FR-22)

| Area | Contract |
| :--- | :--- |
| Overlay / card / `[ESC]` strip / 480×540 geometry | Unchanged (NFR-4) |
| Section headers | Rendered only when non-empty, fixed order Active → Failed → Cancelled → Completed, each with `data-testid="download-queue-section-<key>"` and the localized canonical title |
| Section header count | `TITLE (n)` per section, unchanged layout |
| Active rows | Downloading row first with progress bar and percentage; queued rows next with their queue position `#n` (FR-4) |
| Terminal time | `font-mono text-[10px] text-[#7C8087] dark:text-[#6B7280]`, right aligned on completed, failed, and cancelled rows, `data-testid="transfer-terminal-time-<id>"` (FR-21) |
| Retry control | Hidden for active rows, disabled with `aria-disabled` when a duplicate is active (FR-11) |
| Clear action | `data-testid="download-queue-clear-btn"`, label `Clear history` / `Limpiar historial`, always rendered, `disabled` while `hasClearable` is false (FR-22, EC-21) |
| Empty state | No sections at all, localized `No downloads yet.` / `Aún no hay descargas.` (FR-13) |
| Scrolling | No scroll writes and no container key derived from transfers, so updates never reset the position (FR-9, FR-18) |

### C. Floating Transfer Widget (FR-15, FR-17 … FR-20)

- Resting `40px × 40px`, hover `260px`, Drive emblem, badge, progress bar, and click behavior are preserved verbatim.
- Visibility is a pure function of the current statuses: any `downloading` or `queued` entry ⇒ visible; none ⇒ absent from the DOM in the same render.
- Both the resting card and the expanded pill disappear together (FR-15).
- Reappearance after a new transfer is immediate and always in the resting presentation (FR-19, EC-11).

---

## 5. Justified Technical Decisions

| # | Decision | Alternative considered | Justification |
| :--- | :--- | :--- | :--- |
| D1 | Rename `completedAt` to `terminalAt` and add `createdAt` | Keep `completedAt` and add a second `terminalAt`, or derive a timestamp from `startedAt` | One field, one meaning, matching the spec's "Terminal Timestamp" and the ordering key for all three terminal statuses (FR-8, FR-21). `startedAt` is not a creation time: queued entries have none, so it cannot satisfy FR-26. The field is never persisted, so the rename needs no migration. |
| D2 | Clear history in the Renderer only | New `download:clear-history` IPC channel | FR-12 is a presentation requirement. No main-process behavior depends on terminal entries, no resurrection path exists (retry and progress events are only reachable from rows the Renderer still holds), and no new channel keeps the IPC surface, preload, and `.d.ts` untouched (YAGNI, Principle 3). `DownloadQueueManager.clearCompleted` is already dead code and is left alone rather than expanded. |
| D3 | Sort inside `partitionTransfersByStatus` | Sort in the modal with `useMemo` | Keeps the ordering rule DOM-free and directly assertable with fixed inputs (NFR-1, NFR-7), and guarantees one implementation for every section. |
| D4 | Put the array position as the final tie-break | Timestamp-only comparator with `Array.prototype.sort` | `sort` is stable in modern engines, but "created later first" needs an explicit total order to be provable with equal or missing timestamps (FR-8, EC-1, EC-16). The array is append-ordered by `upsertTransferItem`, so position encodes creation order. |
| D5 | Delete the grace constant instead of setting it to `0` | Keep the constant and the timer at zero | A zero-delay timer still hides one frame late and keeps a timer in the visibility path, violating NFR-6 and defeating FR-17's "same interface update" wording. Removing it also prevents a future regression to a delay. |
| D6 | Derive widget visibility from statuses | Keep the `isVisible` state machine and set it in an effect | An effect lags one commit behind the status change; a derived value is correct in the same render, needs no cleanup, and is testable as a pure predicate (NFR-6). |
| D7 | Overlay blocks the action while the modal is open | Allow re-activation to toggle the modal | Matches FR-2 and standard modal semantics (EC in decision 10): the backdrop already intercepts pointer input, so no extra `pointer-events` layer is needed. |
| D8 | Adopt the canonical strings and rename the clear key | Keep existing Spec 012 strings | FR-16 fixes exact English and Spanish values so NFR-5 can fail a test on a missing or drifted translation. Renaming the key also removes the now-false "completed-only" wording. |
| D9 | `ClockArrowDown` as the action glyph | `History` (clock with a counter-clockwise arrow) or a composed icon badge | FR-1 asks for a clock with a downward arrow; `lucide-react@0.453.0` ships that exact icon, so no custom SVG or extra composition is required (Principle 3). |
| D10 | Retry rejection enforced in Main, mirrored as a disabled control | UI-only disabling | Main is the only authority that can guarantee FR-11 against a stale Renderer snapshot; the mirror prevents a silent no-op. |
| D11 | Mark `Spec 012` rules as superseded inside its own spec file | Rely on Spec 014's changelog only | Two approved specs with contradictory normative rules would make the "spec is the single source of truth" principle ambiguous. Annotating 012 without changing its intent keeps history explicit. |
| D12 | Move the retried entry to the end of the internal queue array (CR-1) | Add a `queuedAt`/`retrySeq` field and sort by it during selection | The append-only array is already the single source of Queue Order for both `processQueue()` and `partitionTransfersByStatus()`. Moving the reference keeps one source of truth, needs no schema change, and fixes execution order and the modal's Active Group in one step (FR-10, FR-4, EC-24). |
| D13 | Capture the Clear History removal set as ids at activation (CR-2) | Filter by live status inside `setTransfers(prev => …)` | The updater sees whatever status `prev` holds when it runs, so a transfer that finishes in between would be deleted even though it was active at activation (EC-13). Capturing ids makes FR-12's boundary explicit and provable with a pure helper. |
| D14 | Extract the workspace view decision into `resolveAppView` (CR-2) | Prove modal closure only with source-text assertions | A pure resolver can be exercised for every `AuthState`, including the disconnect transition, and combined with the fact that `AppShell` is the only mount point of the modal it turns a lifecycle promise into an executable test (FR-14, EC-19). |
| D15 | Verify the modal at rendered level with `react-dom/server` (CR-2) | Keep asserting modal markup through source text | Rendered markup proves empty-state and row composition, localization, and simultaneous transitions without a DOM, a new dependency, or browser automation, matching the approach already approved for Spec 001 (NFR-7). |
| D16 | Pair every contract assertion for non-executable behavior with a rendered assertion (CR-3) | Keep relying on source text alone for blocking and scroll | Pointer blocking, scroll behavior, and key listeners cannot run in the Node environment, but the markup they act on can be rendered. Asserting the dialog surface (`role="dialog"`, `aria-modal="true"`, localized name, viewport overlay) in markup while asserting the absence of scroll writes and the handler wiring in source proves both halves of FR-2, FR-9, NFR-2, and NFR-4 (NFR-7, D15). |
| D17 | Prove that opening the modal mutates no transfer through the `openQueueModal` wiring (CR-3) | Add a React state harness that simulates an activation | `openQueueModal` only calls `setIsQueueModalOpen(true)`; a contract assertion that the callback touches no transfer state, combined with the rendered mixed-list markup, covers EC-26 without DOM emulation or new dependencies (FR-2). |

---

## 6. Automated Testing Strategy

Red-first per task: write the assertions, watch them fail for the right reason, then implement the minimum code. No new dependency, no CI change, no browser, no timers, and no live download (NFR-7).

### A. `tests/unit/download-helpers.test.ts` (US-1 / T1)

Replace the existing `FLOATING_TRIGGER_GRACE_MS` case with `should not expose a completion grace period constant (Spec 014 FR-17, NFR-6)` asserting the export is gone, and keep the rest of the suite untouched except where noted.

New cases, all using fixed item fixtures:

1. `resolves the terminal timestamp from terminalAt, then createdAt, then null` (FR-8, FR-26).
2. `orders the active group with the downloading entry first and queued entries in queue order` — input with queued entries before the downloading one (FR-4).
3. `orders completed entries from most recent to least recent` (FR-5).
4. `orders failed entries from most recent to least recent` (FR-6).
5. `orders cancelled entries from most recent to least recent` (FR-7).
6. `breaks equal timestamps by placing the entry created later first` (FR-8, EC-1).
7. `falls back to creation time when the terminal timestamp is missing` (FR-26, EC-16).
8. `places an entry with neither timestamp after every timestamped entry in its section` (FR-26, EC-16).
9. `keeps the recorded order when the system clock moves backward` — reverse-ordered timestamps, no reliance on `Date.now` (EC-17).
10. `does not mutate the input array` for all three sorting helpers.
11. `returns empty sections for statuses with no entries` — asserts `failed`/`cancelled`/`finished` are `[]` so the modal renders nothing for them (FR-3, EC-20).
12. `reports hasClearable true when only failed entries exist` and `false for active-only input` (FR-12, FR-22, EC-21).
13. `blocks a retry only when another entry for the same Drive item is downloading or queued` — three cases: duplicate queued, duplicate downloading, no duplicate (FR-11, EC-14).
14. `formats same-day timestamps as HH:MM:SS and other-day timestamps with a YYYY-MM-DD prefix` using an injected `now` (FR-21).
15. `returns an empty string for a missing or non-finite timestamp` (FR-21).
16. `keeps partitionTransfersByStatus grouping unchanged while sorting each group` — regression guard for 012's cancelled-vs-completed separation (012 FR-7.2).

### B. `tests/unit/download-stream.test.ts` (US-1 / T1)

New `describe('Terminal Timestamps, Ordering Metadata & Retry Admission (Spec 014 US-1 / T1 / FR-8, FR-10, FR-11, FR-12)')` reusing the existing fake settings / token storage / Drive client harness and the injected clock:

1. `stamps createdAt on enqueue` and keeps it stable across progress emissions (FR-8).
2. `stamps terminalAt when a transfer completes` (FR-8).
3. `stamps terminalAt when a transfer fails`, using a Drive client that throws (FR-8).
4. `stamps terminalAt when a queued transfer is cancelled` and `when an active transfer is cancelled` (FR-8).
5. `does not stamp a terminal timestamp on transfers removed for remote deletion` (FR-25, EC-23).
6. `clears terminalAt on retry while preserving id and createdAt` (FR-10, EC-2).
7. `rejects a retry when another entry for the same Drive item is queued or downloading` — queue snapshot unchanged, failed entry keeps its status and timestamp (FR-11, EC-14).
8. `allows a retry when no other entry for the item is active` (FR-11 happy path).
9. `re-stamps terminalAt on the second failure of the same entry` (FR-10, EC-2).
10. `places a retried entry after every entry that was already queued` — with B downloading and C queued, retrying a failed A yields queue order B, C, A and presents A last among queued entries, proving execution order and modal order agree (FR-10, EC-24, CR-1).

### C. `tests/unit/translations.test.ts` (US-1 / T1)

- `menu_download_history` added to `requiredDownloadKeys`, and the count assertion updated from 36 to 37.
- Replace the `transfers_clear_completed` key with `transfers_clear_history` and assert `'Clear history'` / `'Limpiar historial'`.
- Update the expected canonical values for `transfers_section_active`, `transfers_section_completed`, and `transfers_empty` in English and Spanish (FR-16, NFR-5).
- The existing parity, non-empty, and placeholder-parity cases keep covering the new key automatically.

### D. `tests/integration/download-flow.test.ts` (US-1 / T1 and US-2 / T2)

Rewrite the obsolete FR-6.3 case and add two `describe` blocks:

- **Replace** `should auto-hide after 4-second grace period on completion and freeze timer while modal is open (FR-6.3, FR-8)` with `should hide immediately when the last transfer leaves the active group and never use a timer (Spec 014 FR-17, NFR-6)`: the source must **not** contain `FLOATING_TRIGGER_GRACE_MS`, `setTimeout`, `graceTimeoutRef`, or `isModalOpen`, and **must** contain `hasInFlightTransfers` and `getTransferQueueSummary`.
- **Download History Access & Modal Ordering (Spec 014 US-1 / T1):**
  - `download-history-btn` exists in `MenuBar.tsx` positioned after `settings-btn` and before `about-btn` (FR-1).
  - `AppShell.tsx` wires `onOpenDownloadHistory={openQueueModal}` and `onClearHistory`, so the action opens the existing modal (FR-2).
  - Section order assertions in source: active → failed → cancelled → completed, with `download-queue-section-` test ids (FR-3).
  - `DownloadQueueModal.tsx` references `formatTerminalTimestamp`, `transfer-terminal-time-`, `transfers_clear_history`, `isRetryBlockedByActiveDuplicate`, and writes no `scrollTop`/`scrollTo` (FR-9, FR-11, FR-18, FR-21, FR-22).
  - `DownloadContext.tsx` filters `'failed'` together with `'completed'` and `'cancelled'` inside `clearHistory` and exposes no persistence call (FR-12, FR-14).
  - Canonical strings asserted through `getTranslation` in both languages (FR-16).
- **Immediate Floating Widget Hiding (Spec 014 US-2 / T2):**
  - `FloatingTransferTrigger.tsx` exposes no visibility state, no refs, and no effects other than the hover reset, and derives visibility from `hasInFlightTransfers` (FR-17, FR-19, FR-20).
  - `FileExplorer.tsx` no longer passes `isModalOpen` (FR-18).
  - Presentation assertions from 012 (resting `w-10 h-10`, `bottom-3 right-3`, `w-[260px]`, Drive emblem, progress bar, `onMouseEnter`/`onMouseLeave`) still hold unchanged (FR-15).
  - The registry still mounts the trigger inside the explorer canvas (`explorerSource` contains `FloatingTransferTrigger`).

### E. `tests/unit/menu-bar.test.ts` (US-1 / T1)

Extend `should render top-right utility cluster in sequence …` to assert the full order `Refresh → LanguageToggle → ThemeToggle → settings-btn → download-history-btn → about-btn → topbar-disconnect-btn` using `indexOf` positions, keeping every existing assertion (FR-1, decision 11).

### F. Behavioral coverage additions (US-1 / T4, CR-2)

`tests/unit/download-helpers.test.ts` — new `describe('Coverage Closure — Clear History Snapshot & Retention (Spec 014 US-1 / T4 / FR-12, FR-23, EC-13, EC-25)')`:

1. `captures only terminal ids at activation` — a completed, a failed, a cancelled, a downloading, and a queued entry yield exactly the three terminal ids (FR-12).
2. `keeps an entry that becomes terminal after the ids were captured` — capture the ids, flip an active entry to completed, then remove: the late entry survives and the captured ones are gone (FR-12, EC-13).
3. `removes nothing when the snapshot has no terminal entries` (FR-22, EC-21).
4. `retains every entry of a large history` — about 250 fixed entries through `partitionTransfersByStatus`: every id is present, counts match, and each section keeps its order (FR-23, EC-25).

`tests/unit/download-stream.test.ts` — inside the existing Spec 014 describe:

5. `keeps hundreds of queued transfers without truncation` — gate the first transfer, enqueue about 120 more, and assert `getQueue()` returns all of them in queue order (FR-23, EC-25).

`tests/unit/shell-state.test.ts` — extend the existing pure-state suite:

6. `resolves the shell only for an authenticated profile` — full truth table over the five `AuthState` values with and without a profile; only `('authenticated', true)` yields `shell`, and every state reachable after a disconnect yields `welcome` (FR-14, EC-19).

`tests/integration/download-flow.test.ts` — contract level only, for invariants that cannot execute without a DOM:

7. `mounts the modal inside AppShell and AppShell only in the shell view` — the modal is imported by `AppShell` alone, and `App.tsx` renders `AppShell` under the `shell` branch of the resolver (FR-14, EC-19).

### G. `tests/unit/download-modal-verification.test.tsx` (US-1 / T5, CR-2)

New rendered-level suite using `react-dom/server` (`renderToStaticMarkup`), no DOM emulation and no new dependency. It must be added to the `tsconfig.web.json` allowlist.

1. `renders the localized empty state and no sections` — both languages over an empty list: `download-queue-empty`, no `download-queue-section-*`, Clear History present and disabled (FR-13, FR-22, EC-4, EC-21).
2. `renders two separate rows after re-downloading the same item` — same `driveItemId` with different ids and terminal times yields two rows and two `transfer-terminal-time-<id>` spans (FR-24, EC-18).
3. `keeps the section structure when the language changes` — EN and ES over the same list produce the same section order and row count with localized labels (EC-8, NFR-5).
4. `places every entry of a simultaneous multi-status update` — a list where several entries already hold terminal statuses plus queued ones renders each entry in its own section, in the required order (EC-15, FR-3, FR-9).

### H. Rendered dialog semantics and surface invariants (US-1 / T6, CR-3)

Additions to `tests/unit/download-modal-verification.test.tsx`:

5. `exposes dialog semantics with a localized accessible name` — `role="dialog"`, `aria-modal="true"`, and `aria-label` equal to the canonical `transfers_modal_title` in EN and ES, inside an overlay carrying `fixed inset-0` (FR-2, NFR-4, EC-29).
6. `never writes the scroll offset and keeps its scrollable list` — paired assertion: the scrollable list container renders in markup, while the source contains no `scrollTop`/`scrollTo` write on the scroll element (FR-9, NFR-2, EC-28).

New rendered suite `tests/unit/download-surface-verification.test.tsx` (must be added to the `tsconfig.web.json` allowlist):

1. `renders the Download History action between Settings and About with no transfers` — `MenuBar` rendered with the minimum required props and no transfer-dependent input in EN and ES: `download-history-btn` present with the localized `aria-label`, positioned after `settings-btn` and before `about-btn` (FR-1, NFR-4, EC-22).
2. `renders the floating widget at rest when an entry is active and nothing when none is` — `FloatingTransferTrigger` with a `downloading` entry renders `floating-transfer-trigger` with its resting 40px classes; with an empty list or terminal-only history it renders an empty string (FR-15, FR-17, FR-20, NFR-6, EC-11, EC-22).

`tests/integration/download-flow.test.ts` — contract additions paired with the rendered assertions above (D16, D17):

3. `opening the modal only flips visibility and changes no transfer state` — the `openQueueModal` body sets only `isQueueModalOpen` and does not touch `transfers`, cancel, retry, or any queue call (FR-2, EC-26).
4. `blocks background pointer interaction and keeps its dismissal wiring` — the overlay carries `onClick={onClose}`, the dialog card calls `stopPropagation`, and the `[ESC]` listener remains wired (FR-2, EC-27, NFR-4).

### I. Typing and regression gates

- `pnpm run typecheck` must stay at 0 errors after the `completedAt` → `terminalAt` rename (only `download-queue-manager.ts` and `DownloadQueueModal.tsx` referenced it), after the `resolveAppView` extraction, and with the rendered `.tsx` tests inside the `tsconfig.web.json` allowlist.
- `pnpm test` must stay fully green before advancing to either task (Constitution Principle 4).
- No test may use fake timers or `sleep`: visibility and ordering are proved with fixed inputs, and the rendered suites use `renderToStaticMarkup` only.
- The rendered suites must not import Node APIs into renderer code and must not add `jsdom` or Testing Library (NFR-7).

---

## 7. Traceability Matrix & Story Dependencies

### A. Requirement → artifact → test

| Requirement | Implementation artifact | Verifying tests |
| :--- | :--- | :--- |
| FR-1 (action in cluster, glyph, label) | `MenuBar.tsx`, `translations.ts` (`menu_download_history`) | `menu-bar.test.ts` §E, `download-flow.test.ts` §D, `download-surface-verification.test.tsx` §H #1 |
| FR-2 (opens modal without mutation, modal dialog blocks background) | `AppShell.tsx` (`onOpenDownloadHistory={openQueueModal}`), `DownloadContext.tsx` (`openQueueModal` toggles visibility only), `DownloadQueueModal.tsx` (`role="dialog"`, `aria-modal`, viewport overlay) | `download-modal-verification.test.tsx` §H #5, `download-flow.test.ts` §H #3–#4 |
| FR-3 (non-empty sections, fixed order) | `download-helpers.ts`, `DownloadQueueModal.tsx` | `download-helpers.test.ts` #11, `download-modal-verification.test.tsx` §G #4, `download-flow.test.ts` §D |
| FR-4 (downloading first, then queue order) | `sortActiveGroup` | `download-helpers.test.ts` #2 |
| FR-5 / FR-6 / FR-7 (terminal sections newest first) | `sortByTerminalTimestampDesc` + `partitionTransfersByStatus` | `download-helpers.test.ts` #3, #4, #5 |
| FR-8 (terminal timestamp, creation tie-break) | `download-queue-manager.ts` (`markTerminal`, `createdAt`), `download-helpers.ts` (`resolveTerminalTimestamp`) | `download-stream.test.ts` §B #1–#5, `download-helpers.test.ts` #1, #6 |
| FR-9 (same-update repositioning, never writes scroll offset) | `DownloadQueueModal.tsx` (no scroll writes, keyed rows) | `download-modal-verification.test.tsx` §G #4 and §H #6, `download-flow.test.ts` §D (paired contract) |
| FR-10 (retry same entry, keep identity, clear stamp, rejoin at queue end) | `download-queue-manager.ts` `retry` | `download-stream.test.ts` §B #6, #9, #10, `download-helpers.test.ts` #2 |
| FR-11 (reject duplicate retry) | `download-queue-manager.ts` admission guard, `isRetryBlockedByActiveDuplicate` | `download-stream.test.ts` §B #7, #8, `download-helpers.test.ts` #13 |
| FR-12 (single clear, terminal only, activation snapshot) | `DownloadContext.tsx` `clearHistory`, `selectClearableTransferIds`, `removeTransfersByIds`, `hasClearable` | `download-helpers.test.ts` §F #1–#3, #12, `download-flow.test.ts` §D |
| FR-13 (empty state, action stays) | `DownloadQueueModal.tsx`, `translations.ts` | `download-modal-verification.test.tsx` §G #1, `translations.test.ts` §C |
| FR-14 (session scope, disconnect closes modal) | `DownloadContext.tsx` (no persistence), `resolveAppView` + `App.tsx`, `AppShell.tsx` (only mount point of the modal) | `shell-state.test.ts` §F #6, `download-flow.test.ts` §F #7 and §D |
| FR-15 (widget presentation preserved) | `FloatingTransferTrigger.tsx` | `download-surface-verification.test.tsx` §H #2, `download-flow.test.ts` §D (unchanged 012 presentation assertions) |
| FR-16 (canonical bilingual strings) | `translations.ts` | `translations.test.ts` §C, `download-flow.test.ts` §D, `download-modal-verification.test.tsx` §G #1, #3 |
| FR-17 / FR-19 / FR-20 (immediate hide, immediate show, hidden at launch) | `FloatingTransferTrigger.tsx` derived visibility, `hasInFlightTransfers` | `download-surface-verification.test.tsx` §H #2, `download-flow.test.ts` §D, `download-helpers.test.ts` (grace constant removed) |
| FR-18 (hiding never disturbs the modal) | `DownloadQueueModal.tsx`, `FloatingTransferTrigger.tsx` (no modal coupling) | `download-flow.test.ts` §D |
| FR-21 (terminal time formatting) | `formatTerminalTimestamp`, modal rows | `download-helpers.test.ts` #14, #15, `download-modal-verification.test.tsx` §G #2 |
| FR-22 (clear always visible, disabled when empty) | `DownloadQueueModal.tsx` + `hasClearable` | `download-helpers.test.ts` #12, `download-modal-verification.test.tsx` §G #1, `download-flow.test.ts` §D |
| FR-23 (uncapped history) | No cap introduced anywhere; `upsertTransferItem` untouched | `download-helpers.test.ts` §F #4, `download-stream.test.ts` §F #5 |
| FR-24 (re-download creates a separate entry) | `enqueue` always appends a new id | `download-modal-verification.test.tsx` §G #2, `download-stream.test.ts` (existing dedup suite still green) |
| FR-25 (remote deletion excluded) | `verifyInFlightTransfers` (no `markTerminal`) | `download-stream.test.ts` §B #5 |
| FR-26 (missing timestamps, clock moves back) | `resolveTerminalTimestamp`, comparator | `download-helpers.test.ts` #7, #8, #9 |
| NFR-1 / NFR-7 (deterministic, automated, complete coverage) | Pure helpers + injected clock; coverage levels in §F/§G/§H | §A–§H |
| NFR-2 (live responsiveness, no polling, scroll untouched) | Derived ordering during render; no scroll writes | `download-modal-verification.test.tsx` §G #4 and §H #6, `download-flow.test.ts` §D |
| NFR-3 (session-only) | No storage code added | `download-flow.test.ts` §D |
| NFR-4 (visual/accessibility alignment, dialog semantics) | `MenuBar.tsx` classes, localized `aria-label`, `DownloadQueueModal.tsx` dialog role/modality/name | `download-modal-verification.test.tsx` §H #5, `download-surface-verification.test.tsx` §H #1, `download-flow.test.ts` §D |
| NFR-5 (localization parity) | `translations.ts` | `translations.test.ts` §C, `download-modal-verification.test.tsx` §G #3 |
| NFR-6 (hide verifiability, no timers) | `hasInFlightTransfers` predicate | `download-surface-verification.test.tsx` §H #2, `download-flow.test.ts` §D |

### B. Story → task mapping and dependencies

| Task | User Story | Delivers | Depends on |
| :--- | :--- | :--- | :--- |
| **T1** | US-1 | Top utility cluster action, ordered sections, terminal timestamps, retry admission, clear history, canonical strings | — |
| **T2** | US-2 | Immediate floating widget hiding/reappearance with the grace period removed | T1 |
| **T3** | US-1 | CR-1: an accepted retry rejoins at the end of Queue Order | T1 |
| **T4** | US-1 | CR-2 behavioral coverage: Clear History activation snapshot, uncapped retention, workspace view resolver | T1 |
| **T5** | US-1 | CR-2 rendered coverage of the download modal plus the `tsconfig.web.json` allowlist entry | T4 |
| **T6** | US-1 | CR-3 rendered dialog semantics and surface invariants, paired contract assertions, widget/action rendering, and the second allowlist entry | T5 |

```mermaid
flowchart TD
    T1["T1 — Download History Access, Ordering & Clear (US-1)"] --> T2["T2 — Immediate Widget Hiding (US-2)"]
    T1 --> T3["T3 — Retry Queue Placement (US-1, CR-1)"]
    T1 --> T4["T4 — Behavioral Coverage Closure (US-1, CR-2)"]
    T4 --> T5["T5 — Rendered Modal Coverage (US-1, CR-2)"]
    T5 --> T6["T6 — Dialog Semantics & Surfaces (US-1, CR-3)"]
```

T2 is logically independent of T1's behavior, but it edits the same two files (`src/shared/download-helpers.ts` and `tests/unit/download-helpers.test.ts`, where the grace constant is removed and the timer test is rewritten) plus the same integration test file. Sequencing T2 after T1 keeps each task a clean vertical slice with no overlapping diffs.

T3, T4, T5, and T6 are corrective tasks that amend US-1 without reopening a published task, the same exception documented for earlier change requests. T4 lands the executable refactors and their behavioral tests; T5 depends on T4 because the rendered suite asserts the markup produced after those refactors and owns the single `tsconfig.web.json` allowlist entry. T6 depends on T5 because it extends the rendered modal suite and adds the sibling surface suite with its own allowlist entry, pairing each contract assertion with a rendered one (CR-3).
