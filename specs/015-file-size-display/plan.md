# Technical Plan: Spec 015 — File and Folder Size Display

## 0. Preconditions and Scope

| Gate | Result |
| :--- | :--- |
| `specs/015-file-size-display/spec.md` status | `approved`; no open questions and no `[NEEDS CLARIFICATION]` markers |
| Constitution alignment | Principle 1 is satisfied by this approved spec; Principle 2 is preserved because no new IPC, provider API, or Main-process responsibility is introduced; Principle 3 is preserved with no new dependency; Principle 4 is covered by the red-first test plan in section 6; Principle 5 is untouched; Principle 6 is covered by English-only code and documentation |
| User stories | One story: `US-1` (row size indicator) |
| New IPC channels / preload methods | None |
| New storage-provider requests | None; the existing directory listing payload already contains every field needed |
| Persistence / Main-process APIs | None |
| Renderer layout contracts | `FileTableRow` gains `showSize`; `FileExplorer` and `WorkspaceCanvas` accept `isCompactWidth`; `AppShell` forwards the existing shell value |
| Configuration touch | `tsconfig.web.json` allowlist entry for the new rendered `.tsx` test file |
| Operational note | Restart `pnpm run dev` after implementation because shared code consumed by Main and `tsconfig.web.json` change (AGENTS.md rule 10) |

This plan adds an informational size indicator to existing item rows. It does not add a column header, a new interaction, a new IPC call, a dependency, or a CI workflow change. The existing two-column table header (`Icon` and `Name`) remains unchanged; the indicator is an inline trailing value inside the existing row, not a new column.

## 1. Files and Responsibilities

### A. Shared Domain Logic and Explorer State (`src/shared/`)

- `src/shared/explorer-helpers.ts`
  - Add `normalizeSizeBytes(raw: unknown): number | null` as the single validator for provider-reported byte values. It accepts only finite, non-negative safe integers, including numeric strings containing only decimal digits after trimming. Missing, negative, non-finite, non-integer, decimal, whitespace-only, unsafe, and otherwise uninterpretable values return `null`.
  - Replace the floating-point formatting body of `formatItemSize` while keeping its exported name and `number | null | undefined` parameter shape for existing callers. It uses base 1024, units `B`, `KB`, `MB`, `GB`, `TB`, deterministic half-away-from-zero rounding to at most one decimal, removal of trailing `.0`, a dot decimal separator, and no thousands grouping. Invalid inputs return `--`; zero returns `0 B`.
  - Add `resolveItemSizeLabel(item: ItemSizeSource): string` as the row-facing rule:
    - folders (`isDirectory` or folder MIME) return `--`;
    - shortcuts (`isShortcut` or shortcut MIME) return `--`;
    - native Google Workspace documents (MIME starting with `application/vnd.google-apps.`, excluding folder and shortcut) return `--`;
    - every other item returns `formatItemSize(item.sizeBytes)`.
  - Update `mapGoogleDriveFileToStorageItem` to preserve the existing `size`-then-`quotaBytesUsed` fallback, validate the raw value through `normalizeSizeBytes`, store `null` for directories or invalid values, and compute `formattedSize` through `formatItemSize`. Existing details/status-bar consumers keep receiving the same fields.
  - Extend `SET_DIRECTORY_DATA`, `APPEND_DIRECTORY_PAGE`, and `SET_DIRECTORY_ERROR` actions with an optional top-level `folderId?: string`. In `explorerReducer`, reject these actions unchanged when `folderId` is provided and does not match the current folder in `state.folderHistory`. Existing callers/tests omitting `folderId` keep their current behavior.
- `src/shared/types.ts`
  - No changes. `StorageItem.sizeBytes` and `StorageItem.formattedSize` already exist.
- `src/shared/shell-state.ts`
  - No changes. Reuse `PANEL_COMPACT_WIDTH_THRESHOLD = 804` and `isCompactPanelWidth` as the single Compact Width rule (`windowWidth < 804`).
- `src/shared/i18n/translations.ts`
  - No changes. The units, dot decimal separator, and `--` placeholder are fixed and language-neutral; no new translation keys are introduced.
- `src/main/ipc/storage-ipc.ts`
  - No code change. It already maps listing files through `mapGoogleDriveFileToStorageItem`; the hardened validation and formatting flow through that shared helper without adding requests.

### B. Renderer Components and Hook (`src/renderer/src/`)

- `src/renderer/src/components/explorer/FileTableRow.tsx`
  - Add optional `showSize?: boolean` to `FileTableRowProps` (default `true` so direct renders remain useful; `FileExplorer` always passes the compact-width-derived value).
  - Import `resolveItemSizeLabel`.
  - Restructure the existing name/action flex area so the item name uses remaining space and truncates first (`flex-1 min-w-0 truncate`), the action button cluster stays `shrink-0` with unchanged button order and classes, and the size indicator is rendered conditionally after the buttons as a plain non-focusable `<span>`.
  - Reserve a stable trailing width for the indicator with a fixed minimum width (`min-w-[64px]`), right-aligned, non-wrapping text. Use the existing secondary-metadata typography and theme colors (`font-mono text-[11px] text-[#7C8087] dark:text-[#6B7280]`) and `tabular-nums`; add no new color, font family, font size, tooltip, label, role, or handler.
  - When `showSize` is false, render no size node at all; do not render a placeholder, invisible element, or empty reserved slot.
- `src/renderer/src/components/explorer/FileExplorer.tsx`
  - Add optional `isCompactWidth?: boolean` to `FileExplorerProps` (default `false`).
  - Pass `showSize={!isCompactWidth}` to every `FileTableRow`.
  - Leave the sticky header empty of any size heading, leave `ParentNavRow`, loading, error, empty, pagination, and popover behavior unchanged.
- `src/renderer/src/components/shell/WorkspaceCanvas.tsx`
  - Add optional `isCompactWidth?: boolean` to `WorkspaceCanvasProps` and forward it to `FileExplorer`.
- `src/renderer/src/components/shell/AppShell.tsx`
  - Pass the existing `isCompactWidth` from `useShellState()` to `WorkspaceCanvas`.
  - Do not add another resize listener or resize state.
- `src/renderer/src/hooks/useShellState.ts`
  - No changes. It already derives `isCompactWidth` with `isCompactPanelWidth(window.innerWidth)` and updates it in the existing resize handler.
- `src/renderer/src/hooks/useDriveExplorer.ts`
  - Capture the target folder ID for each listing request (initial folder load, scroll pagination, and in-place reload) and attach it as `folderId` to `SET_DIRECTORY_DATA`, `APPEND_DIRECTORY_PAGE`, and `SET_DIRECTORY_ERROR` dispatches.
  - Keep the existing `activeFolderIdRef` guard for `reloadCurrentDirectory` and the existing cleanup guard in the load effect. No additional `listDirectory` call is introduced.

### C. Tests and Documentation

- `tests/unit/file-size-display.test.tsx` (new)
  - Pure helper tests for normalization, formatting boundaries, resolver rules, threshold visibility, and stale-response reducer behavior.
  - Rendered markup verification through `react-dom/server` (`renderToStaticMarkup`) for `FileTableRow`, `FileExplorer` with injected `DriveExplorerContext`, `WorkspaceCanvas`, and `ParentNavRow`. No jsdom, Testing Library, browser, or new dependency.
- `tests/unit/drive-explorer.test.ts`
  - Update the legacy Spec 011 assertion that forbids any row size reference so it continues to forbid a separate size column/header and creation date, while allowing the new inline trailing indicator. Keep the existing row height and selection assertions intact.
- `tsconfig.web.json`
  - Add `tests/unit/file-size-display.test.tsx` to the explicit include allowlist so the new rendered test is type-checked, matching the existing rendered-test convention.
- `README.md`
  - During implementation, fold the row size capability into an existing feature bullet (keeping exactly nine bullets) and update `Last updated: YYYY-MM-DD` to the edit date, per AGENTS.md rule 11 and the README rules test.

## 2. Business Logic and Decoupled Functions

### A. Pure Size Functions (`src/shared/explorer-helpers.ts`)

```ts
export interface ItemSizeSource {
  readonly isDirectory: boolean;
  readonly isShortcut: boolean;
  readonly mimeType: string;
  readonly sizeBytes: number | null;
}

export function normalizeSizeBytes(raw: unknown): number | null;

export function formatItemSize(bytes: number | null | undefined): string;

export function resolveItemSizeLabel(item: ItemSizeSource): string;
```

These functions have no dependency on Electron, React, IPC, storage providers, locale, time, or DOM. They are deterministic for a fixed input and can be tested directly.

### B. Folder-Scoped Reducer Contract (`src/shared/explorer-helpers.ts`)

```ts
export type ExplorerAction =
  | { type: 'SET_DIRECTORY_DATA'; payload: { items: StorageItem[]; nextPageToken?: string | null }; folderId?: string }
  | { type: 'APPEND_DIRECTORY_PAGE'; payload: { items: StorageItem[]; nextPageToken?: string | null }; folderId?: string }
  | { type: 'SET_DIRECTORY_ERROR'; payload: string; folderId?: string }
  | /* existing actions unchanged */;
```

The `folderId` field is optional for backward compatibility. The reducer compares a provided `folderId` with `getCurrentFolder(state.folderHistory).id`; a mismatch makes the action a no-op.

### C. Renderer Contracts

```ts
// FileTableRow.tsx
export interface FileTableRowProps {
  // existing props unchanged
  showSize?: boolean;
}

// FileExplorer.tsx
export interface FileExplorerProps {
  language?: LanguageCode;
  theme?: ThemeMode;
  isCompactWidth?: boolean;
}

// WorkspaceCanvas.tsx
interface WorkspaceCanvasProps {
  activeNav: ActiveNavTab;
  language?: LanguageCode;
  theme?: ThemeMode;
  isCompactWidth?: boolean;
  onSelectNav?: (nav: ActiveNavTab) => void;
}
```

`AppShell` obtains `isCompactWidth` from `useShellState` and threads it through `WorkspaceCanvas` to `FileExplorer` to `FileTableRow`. `isCompactWidth` is the sole source of size visibility; the row does not query `window` or add its own responsive state.

### D. IPC and Provider Contracts

No new IPC channel, preload method, `StorageItem` field, or storage-provider call is added. Existing `window.api.storage.listDirectory` remains the only listing request and is still invoked only from `useDriveExplorer` as before.

## 3. Algorithm in Pseudocode

### A. Raw Size Normalization

```text
normalizeSizeBytes(raw):
  if raw is null or undefined: return null
  if typeof raw is number:
      candidate = raw
  else if typeof raw is string:
      trimmed = raw.trim()
      if trimmed is empty or not all decimal digits: return null
      candidate = Number(trimmed)
  else:
      return null
  if candidate is not finite: return null
  if candidate is not an integer: return null
  if candidate < 0: return null
  if candidate is not a safe integer: return null
  return candidate
```

### B. Readable Size Formatting

```text
formatItemSize(bytes):
  if bytes is null, undefined, or not a number: return '--'
  validated = normalizeSizeBytes(bytes)
  if validated is null: return '--'
  if validated == 0: return '0 B'

  units = ['B', 'KB', 'MB', 'GB', 'TB']
  unitIndex = 0
  divisor = 1
  while unitIndex < units.length - 1 and validated >= divisor * 1024:
      unitIndex = unitIndex + 1
      divisor = divisor * 1024

  whole = floor(validated / divisor)
  remainder = validated - whole * divisor

  scaledRemainder = remainder * 10
  tenths = floor(scaledRemainder / divisor)
  leftover = scaledRemainder - tenths * divisor
  if leftover * 2 >= divisor:
      tenths = tenths + 1
  if tenths == 10:
      whole = whole + 1
      tenths = 0

  unit = units[unitIndex]
  if tenths == 0: return whole + ' ' + unit
  return whole + '.' + tenths + ' ' + unit
```

The integer quotient/remainder arithmetic keeps `validated`, `divisor`, `remainder * 10`, and `leftover * 2` within safe integer range for supported inputs, so half-away-from-zero rounding does not depend on `toFixed` or binary floating-point edge behavior. Unit selection uses a threshold loop rather than `Math.log`, avoiding misclassification at exact powers of 1024.

Boundary references for tests:

| Bytes | Output | Reason |
| :--- | :--- | :--- |
| `0` | `0 B` | Known empty file |
| `512` | `512 B` | Byte unit below 1024 |
| `1023` | `1023 B` | Last byte value before unit boundary |
| `1024` | `1 KB` | Exact 1024 boundary, trailing `.0` removed |
| `1280` | `1.3 KB` | `1.25` rounded half away from zero |
| `1048575` | `1024 KB` | Unit chosen before rounding; no artificial carry |
| `1048576` | `1 MB` | Next exact power-of-1024 boundary |
| `2684354560` | `2.5 GB` | Existing readable format sample |
| `2251799813685248` | `2048 TB` | Largest unit without moving beyond `TB` |
| `9007199254740991` | `8192 TB` | Largest safe integer input |
| `null`, `-1`, `NaN`, `Infinity`, `1.5`, unsafe integer | `--` | Unknown or invalid |

### C. Row Indicator Resolution

```text
resolveItemSizeLabel(item):
  if item.isDirectory: return '--'
  if item.mimeType == 'application/vnd.google-apps.folder': return '--'
  if item.isShortcut: return '--'
  if item.mimeType == 'application/vnd.google-apps.shortcut': return '--'
  if item.mimeType starts with 'application/vnd.google-apps.': return '--'
  return formatItemSize(item.sizeBytes)
```

The native Google Workspace check runs after folder and shortcut handling and intentionally returns `--` even if the legacy mapper stored a `quotaBytesUsed`-derived `sizeBytes`, because the row indicator follows the spec's native-document rule. The details panel and status bar keep their existing `formattedSize` behavior.

### D. Listing Mapping Update

```text
mapGoogleDriveFileToStorageItem(rawFile):
  derive id, name, mimeType, isDirectory, isShortcut, createdAt as today
  rawSize = rawFile.size if not null/undefined, else rawFile.quotaBytesUsed
  parsed = normalizeSizeBytes(rawSize)
  sizeBytes = null if isDirectory else parsed
  formattedSize = '--' if isDirectory else formatItemSize(sizeBytes)
  derive iconType and formattedCreatedAt as today
  return StorageItem
```

### E. Responsive Visibility Flow

```text
useShellState:
  isCompactWidth = isCompactPanelWidth(window.innerWidth)
  // existing: true when window.innerWidth < 804
  // existing resize handler updates isCompactWidth

AppShell renders:
  <WorkspaceCanvas isCompactWidth={isCompactWidth} ... />
    -> <FileExplorer isCompactWidth={isCompactWidth} ... />
      -> <FileTableRow showSize={!isCompactWidth} ... />
        -> if showSize is false: render no size node
        -> if showSize is true: render plain span with resolveItemSizeLabel(item)
```

At width `803` the indicator is hidden; at width `804` it is shown. Because `isCompactWidth` is already React state updated by the existing resize handler, crossing the boundary re-renders the shell and all rows in the same React commit without a timer, polling, or second breakpoint.

### F. Stale Folder Response Guard

```text
isStaleFolderResponse(state, folderId):
  if folderId is undefined: return false
  return getCurrentFolder(state.folderHistory).id != folderId

reducer SET_DIRECTORY_DATA / APPEND_DIRECTORY_PAGE / SET_DIRECTORY_ERROR:
  if isStaleFolderResponse(state, action.folderId): return state
  apply existing transition
```

In `useDriveExplorer`:

```text
loadDirectory effect:
  targetFolderId = currentFolder.id
  result = await listDirectory({ folderId: targetFolderId, pageSize: 50 })
  dispatch SET_DIRECTORY_DATA or SET_DIRECTORY_ERROR with folderId: targetFolderId

loadMoreItems:
  targetFolderId = currentFolder.id
  dispatch SET_LOADING_MORE true
  result = await listDirectory({ folderId: targetFolderId, pageToken, pageSize: 50 })
  dispatch APPEND_DIRECTORY_PAGE or SET_DIRECTORY_ERROR with folderId: targetFolderId

reloadCurrentDirectory:
  keep existing activeFolderIdRef guard
  dispatch SET_DIRECTORY_DATA with folderId: targetFolderId
```

A response for folder A that resolves after navigation to folder B therefore cannot replace folder B's rows, append old rows, or set folder B's error state. The existing navigation/refresh reducers still clear `items` immediately, so no previous size remains visible.

## 4. Interface Design / UI Contracts

### A. Row Markup Contract

```text
<div role="row" data-testid="explorer-row-{id}" ...unchanged h-9 row classes...>
  <div w-10 ...>icon</div>
  <div class="flex-1 min-w-0 pr-16 flex items-center">
    <span class="flex-1 min-w-0 truncate font-sans font-medium text-xs" title="{name}">{name}</span>
    <div class="flex items-center gap-1.5 shrink-0 ml-2">
      <button data-testid="item-download-btn" ...unchanged... />
      <button data-testid="item-details-btn" ...unchanged... />
    </div>
    {conditionally, only when showSize is true}
    <span
      data-testid="item-size-label"
      class="ml-2 min-w-[64px] shrink-0 text-right whitespace-nowrap font-mono text-[11px] text-[#7C8087] dark:text-[#6B7280] tabular-nums"
    >{resolveItemSizeLabel(item)}</span>
  </div>
</div>
```

Contract details:

- **DOM order and reading order:** name, Download button, Details button, size indicator. The indicator follows the action cluster in DOM order and visual order.
- **Action behavior:** both buttons keep their existing handlers, labels, titles, sizes, order, and `stopPropagation` behavior. The wrapper is `shrink-0`, so buttons keep their order and right alignment; adding the indicator shifts them left by the indicator's reserved width. When compact, the indicator is absent and the buttons return to the original trailing position.
- **Trailing reserve:** `min-w-[64px]` reserves enough width for the longest readable output (`9` characters such as `1023.9 KB` or `1023.9 TB` at 11px monospace). The indicator has no `truncate`, `overflow-hidden`, or wrapping class, so it is never clipped. The item name has `min-w-0` and `truncate` and shrinks before the size width is compromised.
- **Row stability:** row height remains `h-9`; padding, borders, selection classes, hover behavior, and `pr-16` clearance remain unchanged. No header markup is added or modified.
- **Informational text:** the indicator is a plain `<span>` with no `role`, no `tabIndex`, no `aria-label`, no `aria-describedby`, no `title`, no click handler, and no double-click handler. Clicking/hovering/selecting/double-clicking/context-menu behavior remains governed by existing row/button code.
- **Theme and typography:** classes reuse existing secondary metadata tokens (`font-mono`, `text-[11px]`, `text-[#7C8087]`, `dark:text-[#6B7280]`, existing `font-mono` family) and add only `tabular-nums` for numeric alignment.
- **Compact state:** `showSize={false}` produces no size element, no placeholder, and no hidden node in the accessibility tree. No loading skeleton is added.
- **Non-item rows:** `ParentNavRow` is untouched and never renders a size element.
- **Language:** the indicator has no translation lookup. Switching EN/ES leaves the size text, dot separator, units, and `--` unchanged.
- **State freshness:** visible sizes are derived synchronously from the active `items` array in render. Navigation/refresh replaces `items`; stale folder responses are rejected by the reducer, so a previous folder's size cannot reappear.

### B. Component Wiring Contract

- `AppShell.tsx` passes `isCompactWidth` from `useShellState()` to `WorkspaceCanvas`.
- `WorkspaceCanvas.tsx` passes `isCompactWidth` to `FileExplorer`.
- `FileExplorer.tsx` passes `showSize={!isCompactWidth}` to each `FileTableRow`.
- `useShellState` remains the only owner of the width threshold and listener.
- No new props are required on `ParentNavRow`, `ItemDetailsPopover`, `ExplorerStatusBar`, `DownloadContext`, or preload APIs.

## 5. Justified Technical Decisions

1. **D1 — Reuse the shell's `isCompactWidth` instead of adding a row-level breakpoint.**
   - *Discarded alternative:* a `matchMedia` hook, `ResizeObserver`, or `window.innerWidth` check inside `FileTableRow`/`FileExplorer`.
   - *Why:* `useShellState` already owns the exact Compact Width threshold (`< 804px`) and updates on resize. Threading the boolean through existing components keeps one source of truth, guarantees the same React update as the lateral-panel collapse, avoids duplicate listeners, and makes static rendered tests deterministic without a DOM.

2. **D2 — Use exact integer arithmetic for `formatItemSize` instead of `toFixed(1)` and `Math.log`.**
   - *Discarded alternative:* keep `Number(value.toFixed(1))` with `Math.log(bytes)/Math.log(1024)`.
   - *Why:* the spec requires half-away-from-zero rounding, exact unit boundaries, no trailing `.0`, and deterministic tests. `toFixed` operates on binary floating approximations and `Math.log` can misclassify exact powers of 1024. Integer quotient/remainder arithmetic on validated safe integers gives exact boundary and tie behavior, while reusing the existing `formatItemSize` function keeps format consistency with the status bar and details.

3. **D3 — Resolve the row label through one shared pure function instead of rendering `item.formattedSize` directly.**
   - *Discarded alternative:* render `item.formattedSize` in `FileTableRow`.
   - *Why:* `formattedSize` is computed during Main mapping and may reflect legacy `quotaBytesUsed` values for native Google Workspace documents. The spec explicitly requires folders, shortcuts, native Workspace documents, and unknown sizes to show `--`, while details/status-bar behavior must remain unchanged. `resolveItemSizeLabel` centralizes the row rule, avoids trusting a potentially inconsistent field, and is directly testable without React.

4. **D4 — Validate raw provider values in the mapper and reject anomalous values instead of coercing with `Number()`.**
   - *Discarded alternative:* keep `Number(rawSize)` with only `NaN` and negative checks.
   - *Why:* `Number('   ')` is `0`, `Number('12.5')` is a non-integer, `Number('Infinity')` is non-finite, and values above `Number.MAX_SAFE_INTEGER` lose integer precision. `normalizeSizeBytes` explicitly handles whitespace-only and decimal strings, non-finite/non-integer numbers, negative values, and unsafe integers, matching EC-5 and the "known size" definition.

5. **D5 — Keep native Google Workspace documents at `--` in the row without changing the existing details mapper behavior.**
   - *Discarded alternative:* change `mapGoogleDriveFileToStorageItem` to discard `quotaBytesUsed` for Workspace documents and alter `formattedSize` globally.
   - *Why:* the spec requires `--` for native documents in the row, while the item details panel and existing mapping tests (which intentionally use `quotaBytesUsed` as a fallback) are outside Spec 015's change scope. Handling the native MIME rule in `resolveItemSizeLabel` satisfies the row contract without regressing existing details or status-bar behavior.

6. **D6 — Place the indicator inline after the buttons inside the existing second-column wrapper; do not add a table column or header.**
   - *Discarded alternative:* add a third column/header `Size`, use absolute positioning, or append a separate trailing grid cell.
   - *Why:* FR-7 and the goal explicitly forbid a new header/column. The inline flex layout naturally gives the trailing edge placement, lets buttons shift left, keeps row height unchanged, and preserves the existing `pr-16` shell clearance. Absolute positioning would risk overlap/clipping and break with variable row widths.

7. **D7 — Reserve a fixed 64px minimum trailing width and let the name truncate first.**
   - *Discarded alternative:* auto-size the indicator, truncate the indicator, let it wrap, or reserve no width.
   - *Why:* the longest possible formatted output is 9 characters (`1023.9 KB`/`MB`/`GB`/`TB`) at 11px monospace, which fits in 64px. A fixed minimum keeps buttons predictably shifted and rows aligned; `min-w-0` + `truncate` on the name ensures long names give up space first; no clipping or wrapping class on the indicator satisfies NFR-3. `tabular-nums` keeps digits visually aligned without changing typography tokens.

8. **D8 — Render a plain text `<span>` with no accessible name or focus behavior.**
   - *Discarded alternative:* add `aria-label="Size: ..."`, `title`, `role="status"`, or make it focusable/clickable.
   - *Why:* the approved spec explicitly chooses plain visible text with no additional accessible name, label, tooltip, or focus target. DOM order already exposes name, actions, then size to assistive technology, and the row's existing interaction handlers are unaffected.

9. **D9 — Enforce folder freshness in the pure reducer in addition to hook guards.**
   - *Discarded alternative:* rely only on the existing effect cleanup/`isMounted` guard and `activeFolderIdRef` reload guard.
   - *Why:* scroll pagination is an event-driven request that can resolve after navigation and is not covered by the effect's `isMounted` flag. A reducer-level `folderId` comparison makes stale responses impossible to apply even if a hook path is missed, is deterministic to test with fixed state/actions, and preserves backward compatibility for callers/tests that omit `folderId`.

10. **D10 — Derive every value from the existing listing item; add no provider or folder traversal work.**
    - *Discarded alternative:* fetch individual item metadata, request recursive `files.list` for folders, or add a new IPC method.
    - *Why:* the folder listing already returns `size`/`quotaBytesUsed`, MIME type, and shortcut flags. Folders show `--` by specification; no additional request is needed. This satisfies NFR-2, keeps quota usage unchanged, and avoids adding loading states or backend architecture.

11. **D11 — Reuse `formatItemSize` and leave `ItemDetailsPopover`, `ExplorerStatusBar`, and `DownloadQueueModal` untouched.**
    - *Discarded alternative:* introduce a separate formatter for rows or refactor all size surfaces.
    - *Why:* NFR-1 requires the row indicator to use the existing readable convention. Sharing `formatItemSize` prevents drift; changing details/status/transfer presentation would exceed the spec's scope and risk existing regressions.

12. **D12 — Use `react-dom/server` static rendering plus pure-helper tests; no DOM emulation or new test dependency.**
    - *Discarded alternative:* add `jsdom`/Testing Library or use a browser runner.
    - *Why:* the repository's existing rendered tests use `renderToStaticMarkup` under Vitest and NFR-6/NFR-7 require deterministic verification without a browser, DOM emulation, timer, or new dependency. Static markup verifies DOM order, attributes, classes, absence in compact mode, localization neutrality, and parent-row exclusion; reducer tests verify stale-response guards.

## 6. Automated Testing Strategy

Test runner: existing Vitest configuration (`pnpm test`) with Node environment. TDD order: add failing tests first (red), implement the minimal production change to pass (green), then run the full suite and type check. No new dependencies, no jsdom, no fake timers, and no CI workflow changes.

### A. New Test File: `tests/unit/file-size-display.test.tsx`

Add this file to `tsconfig.web.json` include so it is type-checked by `pnpm run typecheck`.

1. **Normalization tests (`normalizeSizeBytes`):**
   - accepts `0`, positive integers, and decimal digit strings including padded strings;
   - returns `null` for `null`, `undefined`, `NaN`, `Infinity`, `-Infinity`, negative numbers, fractional numbers, negative/fractional/decimal strings, whitespace-only and empty strings, booleans/objects, and integers beyond `Number.MAX_SAFE_INTEGER`.

2. **Formatter tests (`formatItemSize`):**
   - exact outputs for `0 B`, `512 B`, `1023 B`, `1 KB`, `1.3 KB`, `1.8 KB`, `1024 KB`, `1 MB`, `2.5 GB`, `2048 TB`, and `8192 TB`;
   - no trailing `.0` and no thousands separators;
   - `--` for null, undefined, negative, non-finite, fractional, and unsafe values;
   - repeated calls with the same input produce identical strings; output is independent of language/locale.

3. **Row resolver tests (`resolveItemSizeLabel`):**
   - folder with `sizeBytes: null` or even a stray size returns `--`;
   - Google folder MIME returns `--`;
   - shortcut with `isShortcut: true` and/or shortcut MIME returns `--`;
   - native Google Docs, Sheets, Slides MIME returns `--` even when `sizeBytes` carries a legacy quota value;
   - regular file with positive integer returns its readable format;
   - zero-byte file returns `0 B`;
   - unknown/null/invalid file size returns `--`.

4. **Rendered row tests (`FileTableRow` via `renderToStaticMarkup`):**
   - `showSize` true renders the indicator `<span>` with the expected text after both action buttons in DOM order;
   - indicator tag has no `aria-label`, `title`, `tabindex`, `role`, or interactive handler attributes;
   - button order remains Download then Details; button classes/markup are unchanged;
   - `showSize={false}` omits the size element entirely and renders no placeholder;
   - a long item name still has truncation classes and the indicator remains outside truncation;
   - indicator classes include the reserved minimum width, right alignment, non-wrapping, monospace secondary color treatment for both themes, and no truncation/overflow-hidden class;
   - EN and ES renders produce identical size text for the same item.

5. **Rendered explorer tests (`FileExplorer` with an injected `DriveExplorerContext` value via `renderToStaticMarkup`):**
   - non-compact (`isCompactWidth={false}`) renders one size indicator per item row, after row actions;
   - compact (`isCompactWidth={true}`) renders zero size indicators and zero placeholders;
   - parent-navigation row is present when `atRoot` is false and never includes a size indicator;
   - sticky header still contains only type/name columns and no size heading;
   - empty, loading, and error states render unchanged with no size indicator;
   - action button order and row count remain intact in both layouts;
   - `WorkspaceCanvas` forwards `isCompactWidth` to the explorer (rendered with the same injected context) and compact layout hides indicators.

6. **Responsive threshold and wiring contract tests:**
   - `isCompactPanelWidth(803)` is `true`, `isCompactPanelWidth(804)` is `false`, and invalid/undefined width is not compact (size shown);
   - source-contract assertions (consistent with existing repository tests) verify `AppShell` passes `isCompactWidth` to `WorkspaceCanvas`, `WorkspaceCanvas` passes it to `FileExplorer`, and `FileExplorer` passes `showSize={!isCompactWidth}` to `FileTableRow`;
   - assert `useShellState` still uses `isCompactPanelWidth` and no new width listener/breakpoint constant was added in row/explorer components.

7. **Parent row and interaction preservation tests:**
   - rendered `ParentNavRow` contains no size element and no `--` indicator;
   - row action buttons keep their existing `data-testid`, titles, labels, and download/details order;
   - no new `window.api`/`listDirectory` reference exists in `FileTableRow` or `FileExplorer` (NFR-2 source contract).

8. **Stale-listing reducer tests (`explorerReducer`):**
   - state at folder B ignores `SET_DIRECTORY_DATA`, `APPEND_DIRECTORY_PAGE`, and `SET_DIRECTORY_ERROR` carrying `folderId: 'folder-a'`; existing folder B items, nextPageToken, loading flags, and error state remain unchanged;
   - matching `folderId: 'folder-b'` applies each action normally;
   - legacy actions without `folderId` still apply normally;
   - navigation/refresh clears existing items immediately, so old sizes are not retained before the new response arrives;
   - source-contract check verifies `useDriveExplorer` attaches captured folder IDs to listing dispatches and does not add a `listDirectory` invocation.

### B. Existing Test Adjustment

- `tests/unit/drive-explorer.test.ts` currently asserts `fileRowSource` does not contain `formattedSize` and describes the row as having no size column. Update that ledger assertion deliberately so it continues to verify there is no standalone size column/header and no creation date in the row, while permitting the inline indicator required by approved Spec 015. Do not weaken the existing header, row height, selection, or parent-row checks.

### C. Regression and Gate Commands

- `pnpm test` — full suite must pass with new tests and no reductions.
- `pnpm run typecheck` — both `tsconfig.node.json` and `tsconfig.web.json` must pass, including the new `.tsx` test allowlist entry.
- Manual/source review gate: confirm no changes to `src/main/**` IPC contracts, `src/preload/**`, `package.json` dependencies, `.github/workflows/**`, or `src/shared/i18n/translations.ts`.
- After implementation, update `README.md` feature bullet and `Last updated` date, run `tests/unit/readme-documentation.test.ts`, and update `MEMORY.md` per AGENTS.md rules 1 and 11.

## 7. Traceability Matrix & Story Dependencies

### A. Requirement -> Artifact -> Tests

| Requirement | Implementation artifact | Verifying tests |
| :--- | :--- | :--- |
| FR-1 (show indicator in every item row at trailing edge when not compact) | `FileTableRow.tsx` conditional span after actions; `FileExplorer.tsx` `showSize={!isCompactWidth}`; prop threading in `WorkspaceCanvas.tsx`/`AppShell.tsx` | New suite section A.4, A.5, A.6; updated `drive-explorer.test.ts` |
| FR-2 (known file size in readable format) | `resolveItemSizeLabel`, `formatItemSize`, `normalizeSizeBytes`; `FileTableRow.tsx` | New suite A.1–A.3, A.4 |
| FR-3 (folders show `--`) | `resolveItemSizeLabel` folder checks; mapper directory `null` | New suite A.3, A.4, A.5 |
| FR-4 (unknown/unreported size shows `--`, except zero-byte file) | `normalizeSizeBytes`, `resolveItemSizeLabel`, mapper hardening | New suite A.1–A.3; existing `explorer-helpers.test.ts` |
| FR-5 (zero-byte file shows `0 B`) | `formatItemSize(0)` and resolver | New suite A.2, A.3, A.4 |
| FR-6 (plain non-interactive text; no behavior changes) | `FileTableRow.tsx` plain span with no handlers/attributes | New suite A.4, A.7; existing selection/action tests |
| FR-7 (no header, sort, filter, or tooltip) | `FileExplorer.tsx` header unchanged; `FileTableRow.tsx` no title/label; no new controls/translations | New suite A.4–A.6; existing `drive-explorer.test.ts` |
| FR-8 (availability same update, no extra request/loading) | Derived label in render from existing items; no new IPC/state/timer; mapper unchanged request path | New suite A.5, A.7; source contract in A.8; existing integration flows |
| FR-9 (button order, right alignment, may shift left; name truncates before size clip) | `FileTableRow.tsx` `flex-1 min-w-0 truncate` name, `shrink-0` actions, reserved `min-w-[64px]` trailing span | New suite A.4; existing action order tests |
| FR-10 (plain text, no extra accessible name/label, reading order name actions size) | `FileTableRow.tsx` DOM order and unlabelled span | New suite A.4; source markup assertions |
| FR-11 (parent row has no indicator) | `ParentNavRow.tsx` unchanged; no size passed | New suite A.7 and A.5 parent-row rendering |
| FR-12 (navigation/refresh replaces sizes; stale folder responses ignored) | Reducer `folderId` guard in `explorer-helpers.ts`; `useDriveExplorer.ts` folder-scoped dispatches; existing navigation/refresh clear items | New suite A.8; existing `use-drive-explorer.test.ts` and `explorer-flow.test.ts` |
| FR-13 (hide in Compact Width; show on exit without changing order/selection/actions) | `isCompactWidth` prop from `useShellState`; conditional render in `FileTableRow.tsx` | New suite A.4–A.6; `isCompactPanelWidth` boundary test |
| FR-14 (crossing into Compact Width hides indicators in same update) | Same single `isCompactWidth` state/prop path, no extra listener | New suite A.4–A.6; source contract in A.6 |
| NFR-1 (format consistency) | Shared `formatItemSize` reused; no second formatter | New suite A.2; existing `explorer-helpers.test.ts` |
| NFR-2 (no extra retrieval/recursive traversal/loading state) | No new IPC/provider calls; label derived from listing item; folders `--` | New suite A.5, A.7, A.8 source contracts; existing integration tests |
| NFR-3 (layout stability, no clipping/overflow/header change) | Reserved `min-w-[64px]`, `shrink-0`, `whitespace-nowrap`, name truncation; row/header classes unchanged | New suite A.4–A.6 |
| NFR-4 (typography/theme, reading order, no focus target) | Existing `font-mono text-[11px]` and muted theme classes; plain span | New suite A.4 (both themes and absent attributes) |
| NFR-5 (localization neutrality) | No translation keys/formatting locale APIs; literal units/dot/`--` | New suite A.2–A.4 EN/ES identical output |
| NFR-6 (deterministic verifiability) | Pure helpers, reducer tests, static rendered markup, fixed prop inputs | Entire new suite A.1–A.8; no browser/DOM/timer/live provider |
| NFR-7 (no regressions, no new dependency/CI change) | Minimal scoped changes; existing action/detail/export code untouched; `tsconfig.web.json` allowlist only | Full `pnpm test`, `pnpm run typecheck`; existing suites; review gate |

### B. User Story -> Task Mapping and Dependencies

| Task | User Story | Delivers | Depends on |
| :--- | :--- | :--- | :--- |
| **T1** | US-1 | Row size indicator: shared validation/formatting/resolver, folder-scoped stale-response guard, shell-to-row compact-width prop threading, conditional row markup, rendered/unit/regression tests, legacy assertion update, README/MEMORY updates | — (approved Spec 015) |

There is exactly one User Story (`US-1`) and therefore one vertical-slice task in `tasks.md`. There are no inter-story technical or operational dependencies. Within T1, the implementation order is: shared pure helpers and tests (red then green), reducer stale-response tests and guard, renderer component tests and prop threading, full-suite/typecheck/README verification. No task may start before this plan and `tasks.md` exist; no code is written during the planning phase.
