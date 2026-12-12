# Tasks: Spec 001 — Google Authentication Flow

- [x] **T1. Implement single-click Google Sign-In with loopback authorization and encrypted token storage.** US-1 (FR-1, FR-5, NFR-1, NFR-2, NFR-3, EC-6)
  - Depends on: None
  - Done when: Project tooling (Vite, Electron, React, Vitest) is scaffolded with typed IPC channels; clicking the "Sign in with Google" button immediately disables to prevent double-clicks, starts a local loopback server on an ephemeral port (with up to 3 retries), launches the external system browser, exchanges the authorization code for tokens, securely encrypts the refresh token to disk via `safeStorage`, and transitions the app state. Verified via unit and IPC mock tests.

- [x] **T2. Implement authorization waiting modal, manual cancellation, and 60-second timeout abort.** US-2 (FR-2, FR-3, FR-4, EC-1, EC-4)
  - Depends on: T1
  - Done when: The waiting modal displays an animated indicator, explanatory message, and enabled "Cancel" button; clicking "Cancel" or reaching the 60-second timeout terminates the loopback server cleanly and returns the application to the welcome screen without orphan processes or state locks. Verified via automated unit and timer abort tests.

- [x] **T3. Implement background startup session restoration with non-destructive offline handling.** US-3 (FR-6, FR-7, FR-8, EC-2, EC-5)
  - Depends on: T1
  - Done when: Application startup checks for saved credentials and validates them silently in the background; confirmed revoked/invalid tokens (`invalid_grant`) are purged with an alert notification, whereas network offline errors preserve the encrypted credentials and display a non-destructive offline alert with a retry button. Verified via unit tests on error categorization and startup mock tests.

- [x] **T4. Implement authenticated header view with storage quota bar, skeleton loader, and API error fallback.** US-4 (FR-9, FR-10, FR-11, EC-3)
  - Depends on: T1, T3
  - Done when: The authenticated header displays the user's email address and a storage quota progress bar (used vs. total space formatted in GB/MB); displays a skeleton loader during data fetching, adapts cleanly to unmetered accounts, and falls back to a "Storage details unavailable" state with a refresh option if the Google Drive quota API fails. Verified via pure unit tests for quota formatting and component render tests.

- [x] **T5. Implement account disconnection flow with confirmation modal and local credential purge.** US-5 (FR-12, FR-13, FR-14)
  - Depends on: T1, T3
  - Done when: Clicking the "Disconnect" button in the header triggers a confirmation dialog; canceling dismisses the dialog while confirming purges the encrypted session file from disk and returns the user immediately to the welcome screen. Verified via IPC integration tests.

- [x] **T6. Implement interactive English/Spanish language toggle across all views and dialogs.** US-6 (FR-15)
  - Depends on: T1
  - Done when: An interactive language toggle allows switching between English (default) and Spanish, dynamically updating all visible text labels, waiting messages, dialogs, and alert banners with 100% dictionary key parity between languages. Verified via dictionary symmetry unit tests.

- [x] **T7. Implement Drive scope verification at sign-in and on session restoration with an actionable recovery message.** US-7 (FR-16, FR-17, FR-18, FR-19, FR-20, EC-7, EC-8, EC-9, EC-10)
  - Depends on: T1, T3
  - Done when: The token exchange reads the granted scopes and refuses to persist any session lacking `https://www.googleapis.com/auth/drive`, returning `DRIVE_SCOPE_MISSING` and an actionable localized (EN/ES) Welcome banner instead of an authenticated view; the granted scopes are recorded with the session and re-checked on startup, purging Drive-less sessions before any connected state is shown; sessions from previous versions without recorded scopes run a single `files.list` probe that backfills working sessions and purges Drive-less ones, while never purging on network failures. Verified via pure scope-parsing unit tests (fail-closed) and IPC integration tests covering rejection, purge, backfill, and offline preservation.

- [x] **T8. Add static component tests for the Drive-access notice, quota states, and awaiting modal.** US-8 (FR-21, FR-22, NFR-4, EC-11, EC-12, EC-13, EC-14)
  - Depends on: T2, T4, T7
  - Done when: A new `tests/unit/auth-ui-verification.test.tsx` renders the components through `react-dom/server` (no jsdom, Testing Library, IPC, network, or session file) and asserts: the `drive-scope-notice` element with the EN and ES dictionary text; `quota-skeleton`, `quota-bar` (also during a refresh with existing data), and `quota-error` with a retry control bound to the callback; and the awaiting modal message, countdown value, and enabled Cancel control. The `.tsx` test is typechecked with the web project's JSX settings, `vitest.config.ts` includes `.tsx` test files, the suite fails when any covered state is removed or left untranslated, and `pnpm test` plus `pnpm run typecheck` pass with no new dependency and no CI workflow change.

- [x] **T9. Add deterministic tests for the connected email, language activation, timeout message, port retry, and transition time.** US-9 (FR-4, FR-10, FR-15, FR-21, FR-23, NFR-2, NFR-5, EC-4, EC-15, EC-16, EC-17, EC-18, EC-19)
  - Depends on: T1, T2, T4, T6, T8
  - Done when: `tests/unit/auth-behavior-verification.test.tsx` (no jsdom, Testing Library, IPC, network, real timers, or session file) asserts: the `user-email` element shows the loaded profile email; invoking the exposed language option handlers requests `en`/`es`, updates `aria-pressed`, persists through the fake storage helper, and keeps the Drive notice visible and localized; unknown stored language values fall back to `en`; `resolveAuthFailure` returns the expected state/keys/offline flag for every known failure code and renders the localized timeout message in EN and ES; and the authenticated header render after a stubbed exchange completes under 2000 ms, with real provider latency documented as excluded. `tests/unit/oauth-retry.test.ts` injects loopback bind failures (two failures then success, then three failures) so the Main-process module stays in the Node TypeScript project. `pnpm test` and `pnpm run typecheck` pass with no new dependency and no CI workflow change.

- [x] **T10. Verify the pre-sign-in admission rules and the redefined responsiveness bound.** US-10 (FR-1, FR-24, NFR-2, NFR-6, EC-2, EC-20, EC-21, EC-22, EC-23)
  - Depends on: T1, T2, T8, T9
  - Done when: The sign-in admission predicate and the click-time connectivity precheck are exported as pure shared helpers and consumed by `WelcomeScreen`/`App` without changing behavior. `tests/unit/sign-in-admission.test.tsx` (no jsdom, Testing Library, IPC, network, real timers, or session file) asserts: the sign-in control renders enabled when idle and disabled while an attempt is in flight; the first activation is admitted and a second in-flight activation is rejected; `resolveSignInPrecheck(true)` allows the attempt, while `resolveSignInPrecheck(false)` returns the offline state and the localized no-internet message in EN and ES with no launch requested; and the full application-side chain (stubbed token response → authenticated state → authenticated header render) completes under 2000 ms, documenting that provider latency and consent-screen time are excluded. `pnpm test` and `pnpm run typecheck` pass with no new dependency and no CI workflow change.
