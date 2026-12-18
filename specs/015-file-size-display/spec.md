# Spec 015 — File and Folder Size Display

Status: approved

## Context and Goal
The explorer table currently shows each item's name and its row actions, but not its size. Users who want to know how much space an item occupies must open the item details panel, one row at a time. This slows down scanning a folder and makes it harder to compare items before deciding what to download, keep, or remove.

This specification adds a compact size indicator to every item row, placed to the right of the row's action buttons, and keeps the table header unchanged. Files show their size in the application's existing readable format; folders and items whose size is not reported show a neutral placeholder. The indicator is hidden in the compact layout, where the lateral panels are already hidden and horizontal space is scarce. The change is informational only: it adds no sorting, filtering, or new interaction, and it must not alter the existing row actions or layout behavior.

## Users
- **Desktop File Manager:** An authenticated user who scans a folder and wants to see each item's size without opening its details.
- **Power Downloader:** A user comparing several files before downloading, who needs a quick sense of relative size while keeping the row actions immediately available.

## User Stories
- **US-1:** As an authenticated user, I want to see the size of every item directly in its table row, to the right of the row actions and without adding a header, so that I can judge storage usage while scanning a folder and still act on each row immediately.

## Definitions
- **Size Indicator:** The short text in an item row that represents the item's size or the placeholder for an unavailable size.
- **Readable Size Format:** The application's existing human-readable size convention: binary units based on 1024, limited to `B`, `KB`, `MB`, `GB`, and `TB`; at most one decimal place; rounded half away from zero; a trailing `.0` removed; a dot as the decimal separator; and no thousands grouping (for example `512 B`, `1.2 KB`, `3.4 MB`, `1023.9 TB`).
- **Known Size:** A size reported by the storage provider as a finite, non-negative integer number of bytes and greater than zero.
- **Unknown Size:** A size the storage provider does not report, or a value that is missing, negative, non-finite, non-integer, or otherwise not interpretable as a valid byte count.
- **Item Row:** A table row that represents a file, folder, shortcut, or other storage item. The parent-navigation row is not an item row.
- **Compact Width:** The interface width at which the application hides all lateral panels and switches to its compact layout.

## Functional Requirements
- **FR-1:** WHILE the interface is not in Compact Width, THE SYSTEM SHALL present a size indicator in every item row of the explorer table, positioned after the row's action buttons at the trailing edge of the row.
- **FR-2:** WHILE an item row represents a file with a known size, THE SYSTEM SHALL present that size using the readable size format.
- **FR-3:** WHILE an item row represents a folder, THE SYSTEM SHALL present `--` as its size indicator.
- **FR-4:** IF an item's size is unknown or not reported by the storage provider, THEN THE SYSTEM SHALL present `--`, except when the item is a file whose known size is exactly zero bytes.
- **FR-5:** WHEN a file has a known size of zero bytes, THE SYSTEM SHALL present `0 B`.
- **FR-6:** THE SYSTEM SHALL present the size indicator as plain, non-interactive text that is not focusable, not clickable, and does not change row selection, double-click, hover, or context-menu behavior.
- **FR-7:** THE SYSTEM SHALL NOT add a size column header, sort control, filter, or tooltip, and SHALL keep the existing table header unchanged.
- **FR-8:** WHEN a folder listing is presented, THE SYSTEM SHALL make each size indicator available in the same interface update as its row, without a loading placeholder, additional user action, or any storage-provider request beyond the folder listing already required to render the table.
- **FR-9:** THE SYSTEM SHALL keep the action buttons in their existing order and right-aligned immediately before the size indicator; when the indicator is present, the buttons may shift left to make room for it, and a long item name SHALL truncate before the size indicator is clipped.
- **FR-10:** THE SYSTEM SHALL present the size indicator as plain visible text without an additional accessible name, label, or contextual tooltip, and the reading order of an item row SHALL be the item name, its action buttons, and then the size indicator.
- **FR-11:** WHILE a row represents navigation to the parent location, THE SYSTEM SHALL NOT present a size indicator.
- **FR-12:** WHEN the listing changes because the user navigates to another folder or refreshes the current folder, THE SYSTEM SHALL present the size indicators of the active listing and SHALL NOT retain a size from a previous row; IF a listing response for a different folder arrives after the active folder changed, THEN THE SYSTEM SHALL NOT apply its sizes to the visible rows.
- **FR-13:** WHILE the interface is in Compact Width, THE SYSTEM SHALL NOT present any size indicator; WHEN the interface crosses from Compact Width to a wider layout, THE SYSTEM SHALL present the size indicators in the same interface update without changing row order, selection, or action behavior.
- **FR-14:** WHEN the interface crosses from a wider layout into Compact Width, THE SYSTEM SHALL hide every size indicator in the same interface update without changing row order, selection, or action behavior.

## Non-Functional Requirements
- **NFR-1 (Format Consistency):** The size indicator must use the readable size format defined in this specification, with no new unit convention, precision rule, or separator style.
- **NFR-2 (No Extra Retrieval):** Showing a size must not add storage-provider requests beyond the folder listing already required to render the table, and must not add per-row fetches, recursive folder traversal, or a loading state; folder sizes are not computed.
- **NFR-3 (Layout Stability):** In layouts where the size indicator is shown, it must reserve enough trailing space for the longest value the readable size format can produce, must not be clipped, must not introduce horizontal overflow, and must not change the table header or row height. The action buttons may shift left but must keep their order and right alignment.
- **NFR-4 (Accessibility Alignment):** The size indicator must use the same typography and color treatment already applied to secondary row metadata, remain readable in light and dark themes, be announced as ordinary text in the order name, actions, size, and not become a new focus target. No new color, font family, or font size is introduced.
- **NFR-5 (Localization Neutrality):** The size indicator must not introduce new user-facing labels; the unit symbols, the dot decimal separator, and the `--` placeholder are fixed and language-neutral, and switching the interface language must not change a size value.
- **NFR-6 (Deterministic Verifiability):** The formatting, placeholder, and responsive-visibility rules must be verifiable with fixed inputs, without a live storage provider, browser, DOM, timer, or real file.
- **NFR-7 (No Regressions):** Existing row actions, selection, double-click navigation, details, download, workspace export, and table layout must keep their current behavior; the full test suite and type check must pass with no new dependency and no continuous-integration workflow change.

## Edge Cases
- **EC-1:** A file has a known size of exactly zero bytes $\rightarrow$ It shows `0 B`.
- **EC-2:** A folder of any size or depth $\rightarrow$ It shows `--`; no recursive size is requested or displayed.
- **EC-3:** A native Google Docs, Sheets, or Slides document has no reported byte size $\rightarrow$ It shows `--`.
- **EC-4:** A shortcut has no reported byte size $\rightarrow$ It shows `--`.
- **EC-5:** A file's size is missing, negative, non-finite, non-integer, a decimal value, a whitespace-only string, or otherwise not a valid byte count $\rightarrow$ It shows `--`.
- **EC-6:** A very large file exceeds the largest unit used by the readable size format $\rightarrow$ It keeps using `TB` with the existing precision rule (for example `2048 TB`), and the indicator is never clipped while shown.
- **EC-7:** An item has a very long name in a layout where the size is shown $\rightarrow$ The name truncates, the action buttons keep their order and right alignment, and the size indicator remains visible at the trailing edge.
- **EC-8:** The interface is in Compact Width $\rightarrow$ No size indicator is shown in any item row, and no placeholder replaces it.
- **EC-9:** The parent-navigation row is present $\rightarrow$ It shows no size indicator in any layout.
- **EC-10:** A folder is empty $\rightarrow$ No item rows render, so no size indicator renders; the existing empty state is unchanged.
- **EC-11:** The user selects a row, double-clicks it, hovers it, or opens its context menu $\rightarrow$ The size indicator does not intercept or alter any of those behaviors.
- **EC-12:** The interface language is switched while the table is visible $\rightarrow$ Size values and placeholders remain unchanged, including the dot decimal separator, and no new label appears.
- **EC-13:** The user navigates to another folder or refreshes the current folder $\rightarrow$ Every visible row shows the size of the active listing; no value from the previous folder remains.
- **EC-14:** A listing response for a previously viewed folder arrives after the user has navigated away $\rightarrow$ Its sizes are not applied to the visible rows.
- **EC-15:** A file is re-downloaded or its details panel is opened $\rightarrow$ The row's size indicator remains unchanged and the details panel keeps its existing size presentation.
- **EC-16:** A native Google Workspace document can be exported to a binary format $\rightarrow$ The row still shows `--`, because the listed item has no reported byte size; the export format does not change the row's size.
- **EC-17:** The interface is resized across the Compact Width boundary $\rightarrow$ Size indicators appear or disappear in the same interface update, with no change to row order, selection, or action behavior.
- **EC-18:** The theme is switched while the table is visible $\rightarrow$ The size indicator keeps its existing secondary-text treatment and remains readable in the new theme.
- **EC-19:** The formatted size reaches the longest value the readable format can produce $\rightarrow$ It fits within the reserved trailing space in non-compact layouts and is not clipped.
- **EC-20:** The size formatting falls on a unit boundary (for example `1023 B`, `1024 B`, `1024² B`, or a value that rounds up to the next tenth) $\rightarrow$ The displayed value follows the defined base, rounding, and trailing-zero rules exactly.

## Out of Scope
- Computing or displaying recursive folder sizes, direct-child folder totals, or any aggregate size for folders.
- Showing a size indicator or placeholder in Compact Width.
- Sorting, filtering, grouping, or searching by size.
- Adding a size column header, a tooltip, a popover, or any new control for the size.
- Changing the item details panel, the status bar totals, the transfer drawer, or any existing size presentation outside the table row.
- Live size updates while the table is open, background size polling, or refreshing sizes independently of the folder listing.
- Changing download, export, rename, delete, or navigation behavior.
- Adding a new dependency, browser automation, DOM emulation, or a continuous-integration workflow change.

## Completion Criteria
- [ ] In non-compact layouts, every item row shows a size indicator after its action buttons at the trailing edge of the row.
- [ ] In Compact Width, no item row shows a size indicator or a placeholder.
- [ ] Crossing the Compact Width boundary shows or hides every size indicator in the same interface update without changing row order, selection, or actions.
- [ ] Files with a known size show that size in the readable format, using base 1024, at most one decimal place, half-away-from-zero rounding, and no trailing `.0`.
- [ ] Folders show `--`.
- [ ] Native Google documents, shortcuts, and items with unknown sizes show `--`.
- [ ] Zero-byte files show `0 B`.
- [ ] No size column header, sort control, filter, or tooltip is added.
- [ ] The size indicator is plain, non-interactive text and does not change selection, double-click, hover, context-menu, or keyboard behavior.
- [ ] The size indicator has no additional accessible name, label, or contextual tooltip, is not a new focus target, and is read after the item name and actions.
- [ ] The action buttons keep their order and right alignment; they may shift left when the size is shown, and long names truncate without clipping the size indicator.
- [ ] The parent-navigation row shows no size indicator.
- [ ] Navigating or refreshing replaces every visible size with the active listing's values, and stale responses from another folder are ignored.
- [ ] No additional storage-provider request, recursive traversal, or loading state is introduced.
- [ ] Existing table behavior, row actions, details, download, and workspace export remain unchanged.
- [ ] The full test suite and type check pass with no new dependency and no CI workflow change.

## Open Questions
None. All ambiguities were resolved during the feature interview and the QA audit.

## Decisions / Clarifications (Changelog)
1. **Folder Size Semantics:**
   - *Question:* Google Drive does not report a size for folders. Should the table compute and show a recursive total, or show a placeholder?
   - *Agreement:* Folders show `--`. No recursive size is computed, requested, or displayed.
   - *Why:* Recursive folder sizes require additional provider queries and can be slow or quota-heavy on large trees; the feature is meant to be a quick, reliable row-level indicator, and a neutral placeholder avoids implying a value that is not available.
2. **Size Format:**
   - *Question:* Which format should file sizes use?
   - *Agreement:* The readable format already used by the application: base 1024, units `B` through `TB`, at most one decimal place, half-away-from-zero rounding, no trailing `.0`, dot decimal separator, and no thousands grouping.
   - *Why:* Keeps the new indicator consistent with the details panel and status bar, avoids a second formatting convention, and gives the automated suite exact boundary values.
3. **Unknown and Zero Sizes:**
   - *Question:* What should be shown for items whose size is not reported, and for empty files?
   - *Agreement:* Unknown or invalid sizes show `--`; a file with a known size of exactly zero bytes shows `0 B`.
   - *Why:* Distinguishes "no size available" from "known to be empty", which is meaningful when scanning a folder.
4. **Interaction Scope:**
   - *Question:* Should the size indicator be interactive or support sorting?
   - *Agreement:* It is informational only. It adds no sorting, filtering, tooltip, or click behavior.
   - *Why:* The request is a display improvement; adding ordering would expand the interaction model and require a header or control that the request explicitly excludes.
5. **Accessibility Exposure:**
   - *Question:* Should the size text expose a contextual accessible name such as "Size: 1.2 KB"?
   - *Agreement:* No. The size is plain visible text, announced as-is, with no additional accessible name, label, or contextual tooltip. The reading order is item name, action buttons, size.
   - *Why:* Keeps the row simple and matches the user's explicit preference, while the value remains readable as ordinary text in document order.
6. **Row Scope:**
   - *Question:* Does "every row" include the parent-navigation row?
   - *Agreement:* Only item rows carry a size indicator. The parent-navigation row represents navigation rather than a storage item and remains unchanged.
   - *Why:* The parent row has no item identity or size, and adding a placeholder there would suggest a value for a location that is not part of the current listing.
7. **Responsive Visibility:**
   - *Question:* How should the size behave at low resolutions?
   - *Agreement:* The size indicator is hidden in Compact Width, using the same breakpoint at which the application hides all lateral panels. Crossing that boundary shows or hides every indicator in the same interface update.
   - *Why:* Preserves the row actions and name readability when horizontal space is scarce, and avoids clipping or overflow without introducing a second responsive rule.
8. **Action Button Position:**
   - *Question:* Can the action buttons move when the size indicator is added?
   - *Agreement:* The buttons keep their order and right alignment but may shift left to make room for the size indicator.
   - *Why:* Resolves the conflict between placing the size after the buttons and keeping the row usable; the relative order remains predictable while the row gains the new trailing value.
9. **Formatting Boundaries:**
   - *Question:* How are unit boundaries and rounding resolved?
   - *Agreement:* Base 1024, half-away-from-zero rounding to one decimal, trailing `.0` removed, maximum unit `TB`. For example, `1023 B` stays `1023 B`, `1024 B` becomes `1 KB`, `1024² B` becomes `1 MB`, and a value that rounds to `1.1` shows one decimal.
   - *Why:* Makes every displayed value predictable and testable at the boundaries where unit changes and rounding can differ.
10. **Request Baseline:**
    - *Question:* What counts as an additional storage-provider request?
    - *Agreement:* Only the folder-listing request already required to render the table is allowed. No per-row request, per-folder request, recursive traversal, or loading state is introduced.
    - *Why:* Gives NFR-2 an objective baseline and preserves the existing listing performance and provider-quota behavior.
11. **Accessible Reading Order:**
    - *Question:* In what order should assistive technology encounter the row?
    - *Agreement:* Item name, action buttons, then size indicator. The size remains ordinary text with no additional accessible name or label.
    - *Why:* Matches the visual order and the user's preference, and keeps the indicator discoverable without adding a new focus target or contextual label.
12. **Visual Treatment:**
    - *Question:* Which visual treatment should the size use?
    - *Agreement:* The same typography and color treatment as existing secondary row metadata, readable in both themes, with no new color, font family, or font size.
    - *Why:* Keeps the new value visually subordinate to the item name and consistent with the Swiss Archive row hierarchy.
13. **Stale Listing Responses:**
    - *Question:* What happens if a listing response for a previous folder arrives after navigation?
    - *Agreement:* Its sizes are not applied to the visible rows. Only the active listing may set the visible size indicators.
    - *Why:* Prevents an older response from reintroducing values that no longer belong to the displayed folder.
14. **Workspace Export Case:**
    - *Question:* Does exporting a native Google Workspace document give its row a size?
    - *Agreement:* No. The listed document has no reported byte size and shows `--`; the export format does not change the row's size.
    - *Why:* The row represents the listed document, not the exported binary, and the size indicator must reflect the listing data.
15. **Invalid Numeric Values:**
    - *Question:* How are anomalous provider values handled?
    - *Agreement:* Only finite, non-negative integers are treated as sizes. Missing, negative, non-finite, non-integer, decimal, whitespace-only, or otherwise uninterpretable values show `--`.
    - *Why:* Avoids displaying misleading values or overflowing the reserved trailing space.
16. **Live Resize and Theme Changes:**
    - *Question:* What happens when the window is resized across the breakpoint or the theme changes?
    - *Agreement:* Crossing the Compact Width boundary shows or hides the indicators in the same interface update without changing row order, selection, or actions. A theme change keeps the existing secondary-text treatment and readability.
    - *Why:* Keeps the responsive and visual behavior deterministic and avoids a stale indicator after a layout or theme transition.
