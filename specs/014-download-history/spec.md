# Spec 014 — Download History Access and Transfer Widget Visibility

Status: approved

## Context and Goal
Prydrive already exposes a download queue modal through the floating transfer widget, but that entry point only appears while downloads are active or recently finished. Users who want to review what happened after the widget disappears have no reliable way to reopen the list, and the entries inside it are not ordered consistently: finished, failed, and cancelled transfers can appear in an order that does not reflect when they actually ended.

This specification adds an always-available **Download History action** to the top utility cluster of the authenticated workspace, opening the existing queue modal, and defines a deterministic presentation order inside it: active work first, then the most recent terminal outcomes. It also removes the current 4-second lingering period of the floating transfer widget so that the widget disappears as soon as the last transfer leaves the active group. History remains scoped to the current application session.

## Users
- **Desktop File Manager:** An authenticated user who wants to reopen the transfer list at any time, including after every download has finished and the floating widget has hidden itself.
- **Power Downloader:** A user running batch downloads who needs to distinguish what is currently downloading, what is still waiting, and which items finished, failed, or were cancelled most recently.

## User Stories
- **US-1:** As an authenticated user, I want an always-visible action in the top utility cluster that opens my download list, ordered with active work first and the most recent terminal outcomes first, and a single action that clears finished history, so that I can review current and past transfers in a predictable order without hunting for the floating widget.
- **US-2:** As an authenticated user, I want the floating download widget to disappear as soon as the last download finishes, fails, or is cancelled so that it never lingers over the workspace when nothing is downloading or queued.

## Definitions
- **Download History:** The session-scoped set of every transfer retained by the application during the current run, across the statuses it retains (`downloading`, `queued`, `completed`, `failed`, `cancelled`). Transfers removed because their remote item was deleted are not part of history. It is never written to disk.
- **Active Group:** The entries whose status is `downloading` or `queued`.
- **Terminal Entry:** Any entry whose status is `completed`, `failed`, or `cancelled`.
- **Terminal Timestamp:** The moment an entry entered a terminal status. It is the ordering key for completed, failed, and cancelled entries. It is cleared when a retry returns the entry to the queue and recorded again on the next terminal transition.
- **Queue Order:** The order in which queued entries will start, from the next to start to the last requested. An accepted retry joins Queue Order at its end.
- **Clear History Action:** A single action that removes every entry that is terminal at the moment the action is activated, while leaving the active group untouched. The removal set is fixed at that instant and is not recomputed afterwards.
- **Top Utility Cluster:** The right-aligned group of top menu bar actions. Its fixed order is Refresh, Language, Theme, Settings, Download History, About, Disconnect; this specification inserts Download History between Settings and About.

## Functional Requirements
- **FR-1:** THE SYSTEM SHALL display a Download History action in the top utility cluster, positioned between Settings and About, using a download-history glyph (a clock with a downward arrow) and a localized accessible name, at all times in the authenticated workspace, including when no transfer has ever been created. The action SHALL be rendered unconditionally in the authenticated shell, independently of any transfer state.
- **FR-2:** WHEN the user activates the Download History action, THE SYSTEM SHALL open the download list modal without cancelling, pausing, restarting, or reordering any in-flight transfer, and opening it SHALL NOT change any transfer's status, progress, or position. WHILE the modal is open, THE SYSTEM SHALL present it as a modal dialog that covers the entire workspace, exposes a localized accessible name and modality semantics to assistive technology, and blocks pointer interaction with the background, so the action cannot be activated again until the modal closes.
- **FR-3:** WHILE the download list modal is open, THE SYSTEM SHALL render only sections that contain at least one entry and SHALL present them in this fixed order: Active Group, Failed, Cancelled, Completed.
- **FR-4:** WHILE the Active Group is presented, THE SYSTEM SHALL list the entry currently downloading first, followed by every queued entry in Queue Order.
- **FR-5:** WHILE the Completed section is presented, THE SYSTEM SHALL order its entries from the most recently completed to the least recently completed.
- **FR-6:** WHILE the Failed section is presented, THE SYSTEM SHALL order its entries from the most recently failed to the least recently failed.
- **FR-7:** WHILE the Cancelled section is presented, THE SYSTEM SHALL order its entries from the most recently cancelled to the least recently cancelled.
- **FR-8:** THE SYSTEM SHALL assign a Terminal Timestamp to every entry when it enters a terminal status, and SHALL resolve ordering ties deterministically by placing the entry created later first.
- **FR-9:** WHEN an entry changes status while the modal is open, THE SYSTEM SHALL move it to the section and position required by FR-3 through FR-8 by the end of the same interface update, without closing the modal, requiring a manual refresh, or resetting the modal scroll position. The modal SHALL NOT write its scroll offset programmatically.
- **FR-10:** WHEN the user retries a failed entry, THE SYSTEM SHALL return that same entry to the Active Group as a new attempt placed at the end of Queue Order, after every entry already queued at that moment, preserving its identity and creation time and clearing its Terminal Timestamp; IF the retried attempt fails again, THEN it SHALL appear as the most recent Failed entry.
- **FR-11:** IF a retry is requested for an entry whose item already has an entry in the Active Group, THEN THE SYSTEM SHALL reject the retry and keep the failed entry in the Failed section.
- **FR-12:** THE SYSTEM SHALL provide a single Clear History Action that removes every entry that is terminal at the moment the action is activated, while leaving every downloading and queued entry unchanged; an entry that becomes terminal after activation SHALL remain in history. The entries to remove SHALL be determined at activation and SHALL NOT be recomputed afterwards.
- **FR-13:** WHILE no entry exists, THE SYSTEM SHALL keep the Download History action available and SHALL present a localized empty state in the modal instead of any section.
- **FR-14:** THE SYSTEM SHALL scope Download History to the current application session: WHEN the application restarts or the user disconnects the account, THE SYSTEM SHALL present no prior history on the next sign-in or launch; WHEN the account is disconnected while the modal is open, THE SYSTEM SHALL close the modal and return to the welcome screen.
- **FR-15:** THE SYSTEM SHALL preserve the floating transfer widget's resting presentation, hover expansion, and activation behavior independently of the new Download History action. For the purposes of this specification, hiding the widget means hiding both its resting card and its expanded hover pill.
- **FR-16:** THE SYSTEM SHALL localize the Download History action label and accessible name, every section heading, the empty state, the Clear History Action, and every displayed timestamp in English and Spanish with full parity, using these canonical strings: action `Download history` / `Historial de descargas`; sections `In progress` / `En curso`, `Failed` / `Fallidas`, `Cancelled` / `Canceladas`, `Completed` / `Terminadas`; empty state `No downloads yet.` / `Aún no hay descargas.`; clear action `Clear history` / `Limpiar historial`.
- **FR-17:** WHEN the last entry leaves the Active Group, THE SYSTEM SHALL hide the floating transfer widget by the end of the interface update that applies that status change, with no lingering or grace period. This replaces the 4-second grace period and the modal-freeze rule of Spec 012 FR-6.3 and FR-8.
- **FR-18:** WHILE the download list modal is open, hiding the floating transfer widget SHALL NOT close, reset, or reorder the modal beyond the repositioning required by FR-9, and SHALL NOT reset its scroll position.
- **FR-19:** WHEN a transfer enters the Active Group after the floating transfer widget was hidden, THE SYSTEM SHALL show the widget again immediately in its resting presentation.
- **FR-20:** WHILE the application has no transfer at all, THE SYSTEM SHALL keep the floating transfer widget hidden.
- **FR-21:** WHILE a terminal entry is displayed, THE SYSTEM SHALL display its Terminal Timestamp as local time in 24-hour `HH:MM:SS` format, prefixed with `YYYY-MM-DD` when the timestamp falls on a different calendar day than the current one.
- **FR-22:** THE SYSTEM SHALL keep the Clear History Action visible at all times inside the modal and SHALL render it disabled while no terminal entry exists.
- **FR-23:** THE SYSTEM SHALL retain every transfer of the current session without a cap; all retained entries SHALL remain reachable in the modal.
- **FR-24:** WHEN the same item is downloaded again after a previous entry reached a terminal status, THE SYSTEM SHALL present the new attempt as a separate entry and SHALL NOT merge it with the previous one.
- **FR-25:** WHEN a transfer is removed because its remote item was deleted, THE SYSTEM SHALL NOT add it to Download History and SHALL NOT present it in any section.
- **FR-26:** IF a terminal entry has no Terminal Timestamp, THEN THE SYSTEM SHALL use its creation time for ordering; IF both are missing, THEN THE SYSTEM SHALL order it after every entry that has a timestamp within its section. Ordering SHALL follow the recorded timestamps even if the system clock moves backward.

## Non-Functional Requirements
- **NFR-1 (Deterministic Ordering):** The section and entry ordering defined in FR-3 through FR-8 must be produced by a deterministic rule that can be verified with fixed inputs, without a browser, DOM, running timer, or live download.
- **NFR-2 (Live Responsiveness):** Reordering after a status change must complete within the same interface update that shows the new status, without polling, additional timers, or blocking the interface, and without resetting the modal scroll position.
- **NFR-3 (Session-Only Footprint):** Download History must not be persisted to disk, must not survive a restart, and must not add any new storage location for transfer data.
- **NFR-4 (Visual and Accessibility Alignment):** The new action and the modal sections must follow the existing Swiss Archive visual tokens, expose a localized accessible name, and remain operable by keyboard, while the modal keeps its existing close behaviors. The modal must expose dialog semantics to assistive technology — a dialog role, a modality flag, and a localized accessible name — and those semantics must be verifiable from rendered markup.
- **NFR-5 (Localization Parity):** Every new user-facing string must match the canonical strings in FR-16; a missing translation or a section left untranslated must fail the automated suite.
- **NFR-6 (Immediate Hide Verifiability):** Widget visibility must be derivable from the current transfer statuses alone, so a fixed set of statuses can be asserted without timers, waits, a browser, or a live download; no timer may be required to reach the hidden state.
- **NFR-7 (Complete Automated Coverage):** Every functional and non-functional requirement of this specification SHALL be exercised by at least one deterministic test in the existing project test suite, at the strongest level the environment allows:
  - **Behavioral level:** executable logic — pure helpers, reducers, and the download queue manager — under the existing Vitest Node environment.
  - **Rendered level:** component markup produced with `react-dom/server` in `.tsx` tests, which the explicit `tsconfig.web.json` test allowlist may include.
  - **Contract level:** source-text assertions, allowed only for wiring and mounting invariants or for behavior that cannot execute in the Node test environment (event listeners, browser scroll, pointer hit-testing), and only when they assert the invariant itself rather than an incidental implementation detail. A contract assertion for non-executable behavior SHALL be paired with a rendered assertion of the markup that behavior acts on.

  At behavioral or rendered level, dedicated tests SHALL cover the Clear History activation snapshot with an entry that becomes terminal afterwards and therefore survives, uncapped retention with a large entry count, separate rows after re-downloading the same item, the localized empty state, a language switch while the modal is open, several entries changing status in one update, and modal closure when the account is disconnected. They SHALL also cover the modal's dialog semantics and viewport-covering surface, the Download History action rendered in the cluster when no transfer exists, and the floating widget's resting presentation rendered when an entry is active together with its absence when none is. A test SHALL fail if any of these behaviors regresses. No new dependency, DOM emulation, browser automation, or CI workflow change is allowed; extending the explicit `tsconfig.web.json` test allowlist is a documented configuration edit, not a dependency change.

## Edge Cases
- **EC-1:** Two terminal entries share the same Terminal Timestamp $\rightarrow$ The entry created later is presented first, so the order is stable and reproducible.
- **EC-2:** A failed entry is retried and fails again $\rightarrow$ The same entry leaves the Failed section when retried, returns to the end of Queue Order, and reappears as the most recent Failed entry after the second failure.
- **EC-3:** Clear History is activated while a download is active and others are queued $\rightarrow$ Completed, Failed, and Cancelled entries disappear; the active and queued entries keep their status, progress, and order.
- **EC-4:** The Download History action is activated with no transfers at all $\rightarrow$ The modal opens with the localized empty state and no sections, and the action remains available after closing.
- **EC-5:** A transfer completes while the modal is open $\rightarrow$ It moves from the Active Group to the top of the Completed section without the modal closing or the scroll position resetting.
- **EC-6:** A queued transfer is cancelled while the modal is open $\rightarrow$ It moves to the top of the Cancelled section and the remaining queued entries keep Queue Order.
- **EC-7:** The user disconnects the account or restarts the application $\rightarrow$ No prior history is shown on the next sign-in or launch.
- **EC-8:** The language is switched while the modal is open $\rightarrow$ The action label, section headings, empty state, Clear History Action, and timestamps update to the selected language without changing section order or transfer state.
- **EC-9:** The last active transfer completes while the modal is open $\rightarrow$ The floating widget disappears immediately and the modal stays open showing the entry at the top of the Completed section with its scroll position preserved.
- **EC-10:** The last active transfer fails or is cancelled $\rightarrow$ The floating widget disappears immediately, even though the entry remains visible in the Failed or Cancelled section.
- **EC-11:** A new download starts after the widget hid itself $\rightarrow$ The floating widget reappears immediately in its resting presentation.
- **EC-12:** Only terminal entries remain and the user opens the modal from the top utility cluster $\rightarrow$ The floating widget stays hidden and the full history is still presented in its ordered sections.
- **EC-13:** An entry becomes terminal during the same instant the user activates Clear History, after the action has read the current entries $\rightarrow$ That entry survives and remains visible in its terminal section.
- **EC-14:** The user retries a failed entry while another entry for the same item is already queued or downloading $\rightarrow$ The retry is rejected and the failed entry stays in the Failed section.
- **EC-15:** Several entries change status in the same interface update $\rightarrow$ Each one is placed in its final section and position, and the modal scroll position is preserved.
- **EC-16:** A terminal entry has no Terminal Timestamp but has a creation time $\rightarrow$ It is ordered by its creation time; if it has neither, it appears after every timestamped entry in its section.
- **EC-17:** The system clock moves backward between two terminal transitions $\rightarrow$ Ordering still follows the recorded Terminal Timestamps, with the creation-order tie-break applied when values are equal.
- **EC-18:** The same item is downloaded again after completing $\rightarrow$ Two separate Completed entries are shown, distinguishable by filename and terminal time; neither is merged.
- **EC-19:** The account is disconnected while the modal is open $\rightarrow$ The modal closes, the welcome screen appears, and no history remains after signing in again.
- **EC-20:** Only one section has entries (for example, only Completed) $\rightarrow$ The other three sections are not rendered at all.
- **EC-21:** The modal is open with only downloading and queued entries $\rightarrow$ The Clear History Action is visible but disabled.
- **EC-22:** The application launches with no transfers $\rightarrow$ The floating widget is hidden and the Download History action is still available.
- **EC-23:** A transfer is removed because its remote item was deleted $\rightarrow$ It does not appear in any history section.
- **EC-24:** A failed entry is retried while other entries are still queued, and the failed entry sits earlier than them in the internal transfer list $\rightarrow$ The retried attempt is presented and started after every previously queued entry, so no older queued work is overtaken.
- **EC-25:** The session retains more entries than a single page of the modal can show at once (for example several hundred) $\rightarrow$ Every retained entry is still presented in its section with the required order; no limit, truncation, or pagination removes any of them.
- **EC-26:** The action is activated while one transfer is downloading and others are queued $\rightarrow$ The modal opens and every entry keeps its status, progress, and order; nothing is cancelled, paused, restarted, or reordered.
- **EC-27:** The user attempts to activate the action again while the modal is open $\rightarrow$ The attempt stops at the modal surface, the action is not triggered a second time, and the modal stays open.
- **EC-28:** A status change reorders the list while the user has scrolled down $\rightarrow$ Entries move within their sections and the modal never writes its scroll offset, so the application does not reset the reading position.
- **EC-29:** The modal is reopened with a different interface language $\rightarrow$ Its dialog semantics and accessible name are still present and the name follows the selected language.

## Out of Scope
- Persisting download history to disk, across restarts, or across accounts.
- Exporting, importing, searching, filtering, paginating, or capping history.
- Changing how downloads are executed, retried beyond returning to the queue, cancelled, or cleaned up, or altering the position of work that is already downloading.
- Changing the floating widget's resting presentation, hover expansion, or activation behavior, or adding new controls to it.
- Per-section clear actions or per-entry history removal.
- Adding a focus trap or otherwise changing how the modal traps keyboard focus; that is a behavior change beyond test coverage, and it requires its own requirement and approval.
- Asserting browser-native scroll physics, real pointer hit-testing, or simulated key events; the test environment has no DOM, so the specification requires only that the modal never writes its scroll offset, covers the viewport, exposes dialog semantics, and keeps its close handlers wired.
- A new terminal status for remotely deleted transfers; those transfers are excluded from history.
- Any new dependency, browser automation, DOM emulation, or change to the continuous integration workflow; extending the explicit `tsconfig.web.json` test allowlist is a documented configuration edit, not a dependency change.

## Completion Criteria
- [ ] The Download History action is rendered unconditionally in the top utility cluster between Settings and About, including when no transfer exists.
- [ ] Activating the action opens the download list modal without changing any transfer's status, progress, or position; the modal covers the workspace as a modal dialog with a localized accessible name and modality semantics, so background pointer interaction is blocked while it is open.
- [ ] Only non-empty sections render, in the order Active Group, Failed, Cancelled, Completed.
- [ ] The downloading entry appears first, followed by queued entries in Queue Order.
- [ ] Completed, Failed, and Cancelled entries appear from most recent to least recent, with deterministic tie-breaking.
- [ ] Status changes while the modal is open reposition entries within the same interface update without closing the modal, and the modal never writes its scroll offset.
- [ ] Retrying a failed entry returns that same entry to the end of the queue, after every entry already queued, and removes it from the Failed section until it fails again.
- [ ] A retry is rejected when the same item already has an active entry, leaving the failed entry in place.
- [ ] The single Clear History Action removes only entries terminal at activation, never touches active or queued work, and entries that become terminal afterwards survive.
- [ ] The Clear History Action is always visible and disabled while no terminal entry exists.
- [ ] With no entries, the modal shows the localized empty state and the action stays available.
- [ ] History does not survive a restart or an account disconnection, and the modal closes on disconnection.
- [ ] The floating widget is hidden at launch with no transfers, hides immediately when the last entry leaves the active group, and reappears immediately when a new transfer starts.
- [ ] Hiding the widget never closes or resets an open modal beyond the required entry repositioning.
- [ ] Terminal entries display their timestamp in local 24-hour `HH:MM:SS` format, prefixed with the date when not from the current day.
- [ ] The session history is uncapped, and re-downloading a completed item produces a separate entry.
- [ ] Remotely deleted transfers are excluded from history.
- [ ] All new strings match the canonical English and Spanish values.
- [ ] The full test suite and the type check pass with no new dependency and no CI workflow change.
- [ ] Clear History fixes its removal set at activation, so an entry that becomes terminal afterwards survives, and every requirement of this specification is proven by a behavioral or rendered test, with source assertions limited to wiring, mounting invariants, and non-executable behavior paired with a rendered assertion.
- [ ] The modal's dialog semantics, the action rendered with no transfers, and the floating widget's resting and hidden presentations are verified from rendered markup.

## Open Questions
None. All ambiguities were resolved during the feature interview and the QA audit.

## Decisions / Clarifications (Changelog)
1. **History Persistence:**
   - *Question:* Should download history survive closing and reopening the application?
   - *Agreement:* No. History is scoped to the current session and is lost on restart or account disconnection.
   - *Why:* Keeps the feature small, avoids a new persisted data store, and matches how the existing queue already behaves.
2. **Entry Point and Visibility:**
   - *Question:* What should the new top-right action open, and when should it be visible?
   - *Agreement:* It opens the existing download queue modal and is always visible in the authenticated workspace, even with no transfers. The floating widget's resting presentation and activation stay unchanged; its visibility rule changes per decision 6.
   - *Why:* Guarantees the list is reachable after the floating widget hides, while avoiding a second modal with duplicated logic.
3. **Section Order:**
   - *Question:* In what order should the groups appear inside the modal?
   - *Agreement:* Active Group, Failed, Cancelled, Completed. Within the Active Group the downloading entry comes first, then queued entries in Queue Order; each terminal group is ordered most recent first.
   - *Why:* Keeps current work at the top and surfaces problems before successes, while preserving the existing section grouping.
4. **Clearing History:**
   - *Question:* How should the clear action behave?
   - *Agreement:* One Clear History Action removes completed, failed, and cancelled entries together; active and queued entries are never affected.
   - *Why:* Avoids multiple controls and gives a single, predictable reset while protecting in-flight work.
5. **Retry Semantics:**
   - *Question:* When a failed entry is retried, does it stay in history as a separate failed attempt?
   - *Agreement:* No. The failed entry leaves the Failed section and returns to the end of the queue as a new attempt; only if it fails again does it reappear as the most recent failure.
   - *Why:* Prevents duplicate rows for the same item and keeps the Failed section a list of current problems rather than a log of attempts.
6. **Floating Widget Hiding:**
   - *Question:* When should the floating download button disappear now that the history is reachable from the top-right action?
   - *Agreement:* Immediately when the last entry leaves the active group, whether it completed, failed, or was cancelled. This supersedes the 4-second grace period and the freeze-while-modal-is-open rule of Spec 012 FR-6.3 and FR-8. The widget reappears immediately when a new transfer starts.
   - *Why:* The persistent history action makes the lingering widget redundant; hiding it immediately removes an element that no longer carries information once nothing is downloading or queued.
7. **Action Placement, Labels, and Timestamps:**
   - *Question:* Where exactly does the action live, what are the canonical strings, and how are times displayed?
   - *Agreement:* The action sits in the top utility cluster between Settings and About with a clock-with-downward-arrow glyph, using the canonical English and Spanish strings listed in FR-16. Terminal timestamps display as local 24-hour `HH:MM:SS`, prefixed with `YYYY-MM-DD` when not from the current calendar day.
   - *Why:* Removes subjective placement and formatting, and gives the automated suite exact strings and a stable time format to assert.
8. **Empty Sections and Clear Action State:**
   - *Question:* What happens to sections with no entries, and what state does the clear action have when there is nothing to clear?
   - *Agreement:* Empty sections are not rendered; only the all-empty state shows the localized empty state. The Clear History Action stays visible and is disabled while no terminal entry exists.
   - *Why:* Avoids a wall of empty headings and makes the clear action's availability explicit and testable.
9. **Hide Timing and Initial State:**
   - *Question:* How immediate is the widget hiding, and what happens at launch?
   - *Agreement:* The widget hides by the end of the interface update that applies the last active-group exit, with no timer, and stays hidden when the application has no transfers at all.
   - *Why:* Turns "immediately" into an observable render boundary and removes the timer from the visibility rule.
10. **Modal Interaction and Widget Hiding:**
    - *Question:* Can the action be activated again while the modal is open, and how does hiding the widget relate to the modal contents?
    - *Agreement:* The modal blocks background interaction, so the action cannot be activated until it closes. Hiding the widget does not close or reset the modal; the only change is the entry repositioning required by the ordering rules, and scroll position is preserved.
    - *Why:* Resolves the apparent conflict between "do not alter the modal" and "move the completed entry", and matches standard modal behavior.
11. **Precedence over Spec 012:**
    - *Question:* How is the conflict with the approved Spec 012 handled?
    - *Agreement:* FR-17 normatively replaces 012 FR-6.3 (4-second grace) and FR-8 (freeze while the modal is open); FR-1 also inserts the new action into the cluster order defined by 012 FR-10.
    - *Why:* Makes the supersession explicit in the requirements instead of relying only on a changelog note.
12. **Remotely Deleted Transfers:**
    - *Question:* Do transfers removed because the remote item was deleted appear in history?
    - *Agreement:* No. They are excluded from history and from every section, consistent with their removal from the transfer list.
    - *Why:* They have no terminal status or timestamp, and inventing one would add a state outside this feature's scope.
13. **Retry Identity and Duplicate Queue:**
    - *Question:* Is a retry the same record or a new one, and what happens if the item is already active?
    - *Agreement:* A retry is the same entry, preserving identity and creation time, clearing its Terminal Timestamp and moving to the end of the queue. If the same item already has an active entry, the retry is rejected and the failed entry remains.
    - *Why:* Keeps history free of duplicate rows and respects the existing deduplication of active transfers.
14. **Ordering Under Rapid Transitions:**
    - *Question:* How are multiple status changes in one update ordered, and what happens to the scroll?
    - *Agreement:* Every entry is placed in its final section and position by the end of that update, and the modal scroll position is preserved.
    - *Why:* Gives a deterministic result for concurrent transitions and avoids the list jumping while the user reads it.
15. **Clear History Race:**
    - *Question:* What happens if an entry becomes terminal at the same moment the user clears history?
    - *Agreement:* Only entries that were terminal when the action was activated are removed; an entry that becomes terminal afterwards survives.
    - *Why:* Defines a clear boundary for the operation and avoids deleting a result the user has not seen.
16. **Missing or Inconsistent Timestamps:**
    - *Question:* How are entries ordered when a terminal timestamp is missing or the clock moves backward?
    - *Agreement:* Fall back to creation time, then to the end of the section when both are missing; recorded timestamps always win over the current clock.
    - *Why:* Keeps ordering deterministic without depending on a monotonic clock or complete data.
17. **Uncapped History and Re-Downloads:**
    - *Question:* Is history capped, and how are repeated downloads of the same item represented?
    - *Agreement:* No cap; every session entry is retained. A re-download after a terminal state creates a separate entry, distinguished by filename and terminal time.
    - *Why:* Matches the user's request for a complete session history and avoids silently dropping entries.
18. **Disconnect with the Modal Open:**
    - *Question:* What happens to the modal when the account is disconnected?
    - *Agreement:* The modal closes, the welcome screen appears, and no history remains after signing in again.
    - *Why:* Aligns the UI with the existing disconnect flow and the session-only history scope.
19. **Automated Verifiability:**
    - *Question:* How is the new behavior proven to keep working?
    - *Agreement:* NFR-7 requires deterministic tests in the existing suite for ordering, hidden sections, retry, clear history, timestamps, and immediate widget hiding, with no new dependency or CI change.
    - *Why:* Satisfies the constitution's testing principle and prevents a green suite from hiding a regression in the new rules.
20. **Retry Queue Placement (change request):**
    - *Question / Need:* FR-10 already required the retried attempt to rejoin at the end of Queue Order, but the implementation kept the entry in its original position in the internal transfer list, so a retry could start ahead of work queued earlier. The Spec 014 validation flagged this as the only unmet requirement, and no test covered it.
    - *Agreement:* An accepted retry is moved to the end of Queue Order — after every entry queued at that moment — while preserving its identity, creation time, and destination path and clearing its Terminal Timestamp. FR-10's normative scope remains the failed-entry retry; the cancelled-entry retry already offered by the modal follows the same queue mutation. The Active Group must present the retried entry last among queued entries, and a deterministic test must fail if the placement regresses.
    - *Why:* Queue Order is the contract users rely on when they queue several downloads; letting a retry overtake older queued work silently breaks that contract and makes the modal's Active Group order disagree with execution order.
21. **Coverage Closure (change request):**
    - *Question / Need:* The Spec 014 validation confirmed the feature but listed behaviors that were implemented without a test that could prove them: the Clear History activation snapshot (only a source-shape assertion), uncapped retention (inspection only), separate rows after re-downloading an item (indirect evidence), the localized empty state (no render test), a language switch with the modal open, several status changes in one update, and modal closure on disconnection (guaranteed only by unmounting the shell). The same validation flagged the absence of a focus trap, which is a behavior change rather than a coverage gap.
    - *Agreement:* NFR-7 becomes a complete-coverage contract: every requirement is verified at behavioral or rendered level, source assertions are limited to wiring and mounting invariants, and each listed behavior gets a dedicated deterministic test. Clear History fixes its removal set at activation, so an entry that becomes terminal afterwards survives by construction. Proving modal closure requires the workspace view decision to be extracted into a pure resolver consumed by `App.tsx`, and the rendered tests require one documented `tsconfig.web.json` allowlist entry. The focus trap stays out of scope.
    - *Why:* A green suite that only inspects source text cannot prove race, scale, localization, or lifecycle behavior; making coverage normative converts each validation observation into a regression test without adding a dependency, DOM emulation, or browser automation.
22. **Dialog Semantics, Background Blocking, and Rendered Invariants (change request):**
    - *Question / Need:* The re-validation after decision 21 found one remaining uncovered clause and three weak spots: FR-2's background-blocking sentence had no assertion (the modal is wired, but nothing proved opening it leaves transfers untouched or that the background cannot be used while it is open — gap G1); the scroll preservation of FR-9 and FR-18 was only inferred from the absence of scroll writes (O1); NFR-4's accessibility claim did not require the dialog semantics to be rendered at all (O2); and the Download History action and the floating widget's presentations were verified only through source text rather than rendered markup (O3).
    - *Agreement:* FR-2 now states that opening the modal changes no transfer's status, progress, or position, and that the modal is a full-workspace dialog with a localized accessible name and modality semantics that blocks pointer interaction with the background; FR-9 adds that the modal never writes its scroll offset; FR-1 states the action is rendered unconditionally; NFR-4 requires dialog semantics verifiable from rendered markup; NFR-7 allows contract assertions only for wiring, mounting, or behavior that cannot execute in the Node environment, paired with a rendered assertion of the markup involved, and explicitly adds the dialog surface, the no-transfer action, and the widget's resting and hidden presentations to the rendered test list. New edge cases EC-26 through EC-29 capture activation without mutation, the blocked second activation, scroll under reordering, and the localized dialog name. The focus trap remains out of scope, and browser scroll physics, real hit-testing, and simulated key events stay excluded.
    - *Why:* A normative clause the suite cannot exercise is indistinguishable from an unimplemented one, and accessibility or blocking claims that rest on source structure alone can silently regress; anchoring them in rendered markup keeps the guarantee without adding a dependency, DOM emulation, or browser automation.
