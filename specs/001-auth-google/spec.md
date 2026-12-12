# Spec 001 — Google Authentication Flow
Status: approved

## Context and Goal
Prydrive requires a frictionless desktop authentication flow using Google Sign-In. Users must be able to connect their Google account with a single click through their default system browser without manually managing API keys or configuration files. The application must securely persist the session across restarts, display basic account storage metrics in a clean header, allow clean disconnection, and support both English (default) and Spanish interfaces.

## Users
- **Desktop User:** Any individual who wants to securely connect their Google Drive storage to the desktop app without typing credentials inside the application window.
- **Maintainer:** Wants regressions in the authentication interface to be caught by the automated test suite instead of manual review.

## User Stories
- **US-1:** As a user, I want to initiate Google sign-in with a single click so that I can authorize access securely through my default web browser.
- **US-2:** As a user, I want to see an explanatory waiting message, an explicit cancel button, and an automatic 60-second timeout while authenticating so that I can abort or avoid hanging if I decide not to proceed.
- **US-3:** As a user, I want my active session to be automatically and silently restored when launching the application (with non-destructive handling if offline) so that I do not need to sign in repeatedly.
- **US-4:** As an authenticated user, I want to see my connected email address and a visual storage quota bar (used vs. total space) with skeleton loading and graceful error fallback so that I always know which account is active and how much storage remains.
- **US-5:** As an authenticated user, I want a confirmation dialog when clicking disconnect so that I do not accidentally lose my active session and local credentials.
- **US-6:** As a user, I want an interactive language toggle between English and Spanish so that I can interact with all interface texts, alerts, and dialogs in my preferred language.
- **US-7:** As a user, I want Prydrive to confirm that Drive access was actually granted during sign-in (and tell me exactly what to do when it was not) so that I never see a connected account whose folders fail to load with an opaque permission error.
- **US-8:** As a maintainer, I want the Drive-access notice, the storage quota indicators, and the waiting modal to be covered by automated component tests so that a regression in those states is caught by the suite instead of manual review.

## Definitions
- **Loopback Authorization:** Desktop authentication mechanism where the app launches the external system browser and listens on an ephemeral local address to capture the authorization code.
- **Storage Quota:** The metric representing the user's used cloud storage against their total allocated capacity.
- **Silent Restoration:** Background session validation on app startup that transitions directly to the authenticated view without user intervention.
- **Skeleton State:** Visual placeholder layout indicating content loading before remote data is received.
- **Granted Scopes:** The set of OAuth scopes Google actually returns in the token response, which can be narrower than the requested set when the user unchecks permissions on Google's granular consent screen.
- **Drive Permission Probe:** A single minimal Drive API call used to confirm that a token can reach Drive when the granted scopes of a stored session are unknown.
- **Authentication Status Message:** A localized welcome-view banner derived from an authentication failure condition (timeout, cancellation, offline, expired or revoked session, or missing Drive access).
- **Pre-Sign-In Admission:** The decision made before launching authorization on whether a sign-in attempt may start: the control is enabled, no attempt is already in flight, and connectivity is available.

## Functional Requirements
- **FR-1:** WHEN the user clicks the "Sign in with Google" button on the welcome screen, THE SYSTEM SHALL immediately disable the button to prevent duplicate triggers, launch the default system browser with the authorization URL, and transition the application to an awaiting-authorization state.
- **FR-2:** WHILE the system is awaiting authorization from the browser, THE SYSTEM SHALL display an explanatory waiting message and an enabled "Cancel" button.
- **FR-3:** WHEN the user clicks the "Cancel" button while awaiting authorization, THE SYSTEM SHALL terminate the local authorization listener, dismiss the waiting state, and return to the welcome screen.
- **FR-4:** IF authorization is not received within 60 seconds, THEN THE SYSTEM SHALL automatically abort the waiting state, display a timeout notification, and return to the welcome screen.
- **FR-5:** WHEN the user completes authorization in the browser, THE SYSTEM SHALL securely exchange the authorization response for session credentials, persist them locally, and transition to the authenticated view.
- **FR-6:** WHEN the application is launched, THE SYSTEM SHALL check for existing saved credentials and silently attempt to validate and restore the active session in the background.
- **FR-7:** IF stored credentials are confirmed invalid or revoked by the provider upon startup validation (e.g. HTTP 400/401/invalid_grant), THEN THE SYSTEM SHALL display a descriptive notification explaining that the session has expired or been revoked, purge the stored credentials, and present the welcome screen.
- **FR-8:** IF session validation on startup fails due to temporary network unavailability, THEN THE SYSTEM SHALL preserve the stored local credentials, display a non-destructive offline notification with a "Retry" action, and remain on the welcome view without wiping the session.
- **FR-9:** WHILE storage quota metrics are loading from Google Drive, THE SYSTEM SHALL display a skeleton loader bar in the header area.
- **FR-10:** WHILE in the authenticated view with loaded metrics, THE SYSTEM SHALL display the connected account's email address, a graphical progress bar indicating used storage versus total storage (formatted in GB/MB), and a "Disconnect" button.
- **FR-11:** IF storage quota metrics cannot be retrieved due to provider API errors or account restrictions, THEN THE SYSTEM SHALL maintain the authenticated view, display the account email, and show a "Storage details unavailable" fallback state with a refresh option in place of the quota bar.
- **FR-12:** WHEN the user clicks the "Disconnect" button, THE SYSTEM SHALL display a modal confirmation dialog asking the user to confirm the sign-out action.
- **FR-13:** WHEN the user confirms sign-out in the confirmation dialog, THE SYSTEM SHALL wipe all stored session credentials from the local machine and transition back to the welcome screen.
- **FR-14:** IF the user cancels the sign-out confirmation dialog, THEN THE SYSTEM SHALL dismiss the dialog and maintain the active authenticated view.
- **FR-15:** THE SYSTEM SHALL provide an interactive language control allowing the user to toggle between English (default) and Spanish, dynamically updating all visible interface labels, status alerts, and dialogs.
- **FR-16:** WHEN the authorization code is successfully exchanged for tokens, THE SYSTEM SHALL read the granted scopes returned by Google and verify that they include `https://www.googleapis.com/auth/drive`.
- **FR-17:** IF the granted scopes do not include the full Drive scope, THEN THE SYSTEM SHALL discard the obtained tokens, persist no session, abort the transition to the authenticated view, return to the welcome screen, and display an actionable localized message stating that Drive access was not granted and that the user must sign in again keeping the Drive permission checked.
- **FR-18:** WHEN the application restores a stored session on startup, THE SYSTEM SHALL compare the scopes recorded with that session against the required Drive scope; IF Drive access is missing, THEN THE SYSTEM SHALL purge the stored credentials and present the welcome screen with the actionable message defined in FR-17, without ever displaying a connected/authenticated state for that session.
- **FR-19:** IF a stored session contains no recorded granted scopes (a session created before scope recording existed), THEN THE SYSTEM SHALL perform a single Drive permission probe before completing the restoration.
- **FR-20:** WHEN the Drive permission probe of a legacy session fails with HTTP 403 `insufficientPermissions`, THE SYSTEM SHALL purge the stored credentials and present the welcome screen with the actionable message defined in FR-17; WHEN the probe succeeds, THE SYSTEM SHALL record Drive access as granted for that session and continue the normal restoration flow.
- **FR-21:** THE SYSTEM SHALL expose stable, test-addressable identifiers and render each authentication UI state from injected props and state alone, so that the Drive-access notice, the awaiting-authorization modal, the storage quota area (loading, loaded, and fallback), the connected account email in the authenticated header, and the language options can be asserted without a live Google session, network access, or Electron IPC.
- **FR-22:** WHEN the active language changes while the Drive-access notice is visible, THE SYSTEM SHALL re-render that notice in the newly selected language without repeating the failed sign-in attempt and without dismissing the notice.
- **FR-23:** THE SYSTEM SHALL expose a single exported mapping from authentication failure conditions to their localized message keys, so that every authentication status message (timeout, cancellation, offline, expired or revoked session, and missing Drive access) can be rendered and asserted without Electron IPC, a live session, or a running timer.
- **FR-24:** THE SYSTEM SHALL derive the pre-sign-in admission decision (whether the sign-in control is enabled, whether an activation during an in-flight attempt is rejected, and whether unavailable connectivity blocks the attempt) from exported pure helpers, so each outcome can be asserted without a DOM, Electron IPC, or network access.

## Non-Functional Requirements
- **NFR-1 (Security):** Session tokens must strictly be encrypted using the operating system's native credential protection mechanism; plain-text credential persistence on disk is forbidden.
- **NFR-2 (Responsiveness):** The transition from receiving the provider's token response to displaying the authenticated view must take less than 2 seconds, measured as application-side work; the provider's network latency and the user's time in the browser consent screen are outside this bound.
- **NFR-3 (Reliability):** The local loopback redirect server must dynamically bind to an available ephemeral port to prevent collisions with existing system services.
- **NFR-4 (Verifiability):** The authentication UI states listed in FR-21 must be verified by automated component tests that run inside the existing Vitest suite, use only dependencies already declared in the project manifest, and require no CI workflow change. Coverage must include the Drive-access notice in English and Spanish, the quota skeleton, loaded bar, and fallback states, and the awaiting-authorization modal message, enabled Cancel action, and countdown value. A state test must fail if that state stops being rendered or stops being localized.
- **NFR-5 (Behavioral Verifiability):** The authentication behaviors that earlier passes verified only by inspecting source code must be verified by deterministic automated tests in the same Vitest suite, with no new dependency and no CI workflow change. Coverage must include: the authenticated header displaying the connected email through its stable identifier; activating a language option applying the selected language, persisting it, and preserving a visible notice without starting a sign-in; the localized timeout message produced by the FR-23 mapping; exactly three loopback bind attempts followed by the descriptive error when all fail, with no user-visible error when a later attempt succeeds; and the application-side transition after a stubbed token exchange completing within the 2-second bound of NFR-2, excluding real provider network latency. A test must fail if any of these behaviors regresses.
- **NFR-6 (Pre-Sign-In Verifiability):** The pre-sign-in admission rules of FR-24 must be verified by deterministic tests in the same Vitest suite, with no new dependency and no CI workflow change. Coverage must include: the sign-in control rendering as disabled while an attempt is in flight and as enabled when idle; a second activation being rejected while an attempt is in flight; an offline attempt producing the localized no-internet message and selecting the offline state without requesting a sign-in launch; and the full application-side chain (stubbed token response → authenticated state → authenticated header render) completing within the NFR-2 bound. A test must fail if any of these rules regresses.

## Edge Cases
- **EC-1:** User closes the browser window or denies permissions on Google's consent page $\rightarrow$ The 60-second automatic timeout or manual "Cancel" button cleanly aborts the wait and restores the welcome screen.
- **EC-2:** No network connection available when clicking login $\rightarrow$ The system displays an immediate descriptive alert indicating network unavailability without launching the browser.
- **EC-3:** User account possesses an unlimited or unmetered storage quota $\rightarrow$ The storage quota indicator adapts to display used space gracefully without calculation overflow or percentage errors.
- **EC-4:** Port binding failure on dynamic loopback address $\rightarrow$ The system automatically attempts to bind to up to 3 alternate dynamic ephemeral ports; if all 3 fail, it aborts the operation with a descriptive firewall/permission message and returns to the welcome screen.
- **EC-5:** Transient network loss during startup validation $\rightarrow$ System preserves local credentials and alerts the user with a retry button instead of purging the session.
- **EC-6:** Double-click or rapid clicks on login button $\rightarrow$ Immediate button disablement prevents multiple concurrent local listeners and duplicate browser tabs.
- **EC-7:** User completes Google consent with email/profile only (Drive checkbox unchecked on the granular consent screen) $\rightarrow$ The exchange succeeds at Google but the app persists no session, returns to the welcome screen, and shows the actionable Drive-access message; the next sign-in attempt launches the consent flow again.
- **EC-8:** User revokes Drive access from their Google Account permissions page while email/profile access remains granted $\rightarrow$ The next startup detects the missing scope, purges the stored credentials, and asks the user to sign in again.
- **EC-9:** Existing session created by a previous app version without recorded scopes $\rightarrow$ It is restored through a single Drive permission probe; sessions with working Drive access continue without re-login, sessions without it are purged with the actionable message.
- **EC-10:** Google returns a token response with a missing or unparsable `scope` field $\rightarrow$ The system treats Drive access as not granted (fail closed) and persists no session.
- **EC-11:** An automated test renders one of the states in FR-21 using props and mocked callbacks only $\rightarrow$ The state must render without a real session file, Electron IPC, or network access; if the component cannot display the state in that isolation, the state is not verifiable and the requirement fails.
- **EC-12:** The same Drive-access notice state is rendered once with English and once with Spanish $\rightarrow$ Each rendering shows the localized notice text for its language, the notice remains present in both, and rendering produces no sign-in side effect.
- **EC-13:** The quota area is rendered with an initial load, with loaded data, and with a failure $\rightarrow$ The initial load shows the skeleton, loaded data shows the usage bar, a refresh with existing data keeps the bar instead of the skeleton, and the failure shows the fallback state with a retry control bound to the provided callback.
- **EC-14:** The awaiting-authorization modal is rendered with its default configuration $\rightarrow$ The explanatory message, the countdown value, and an enabled Cancel action are present; the 60-second abort remains owned by the Main process rather than the modal.
- **EC-15:** A language option is activated while the Drive-access notice is visible $\rightarrow$ The selected language is applied, persisted, and reflected in the notice text, the notice remains visible, and no sign-in request is issued.
- **EC-16:** The first two loopback bind attempts fail and the third succeeds $\rightarrow$ The listener starts on the third attempt with no user-visible error; when all three attempts fail, exactly three attempts are made, a descriptive firewall/permission message is returned, and the welcome screen is shown.
- **EC-17:** A stubbed token exchange resolves $\rightarrow$ The application applies the authenticated state and the measured application-side transition stays under 2 seconds; real Google network latency is explicitly excluded from this measurement.
- **EC-18:** The failure condition `AUTH_TIMEOUT` is passed to the exported mapping $\rightarrow$ The welcome view shows the localized timeout message in the active language and no awaiting-authorization state remains.
- **EC-19:** The authenticated header is rendered with a loaded profile $\rightarrow$ The connected email is displayed verbatim and is reachable through its stable identifier.
- **EC-20:** The sign-in control is rendered while an attempt is in flight, and the admission helper is evaluated in the same state $\rightarrow$ The control renders with the disabled attribute and a second activation is rejected; rendered idle, the control is enabled and the first activation is admitted.
- **EC-21:** Connectivity is available and the sign-in control is activated $\rightarrow$ The admission helper admits exactly one attempt and no offline message is produced.
- **EC-22:** The sign-in control is activated while connectivity is unavailable $\rightarrow$ The helper returns the offline state and the localized no-internet message, and no sign-in launch is requested.
- **EC-23:** A stubbed token response is delivered $\rightarrow$ The application-side chain (resolution → authenticated state → authenticated header render) completes within the 2-second NFR-2 bound.

## Out of Scope
- File and folder exploration, listing, uploading, or downloading (deferred to subsequent specs).
- Multiple simultaneous accounts and account switching (single active Google account supported per installation in this iteration).
- Manual key pasting or service account file upload (standard browser loopback is the exclusive authentication mechanism).
- Settings menu and Light/Dark theme switching (deferred to product backlog in `AGENTS.md`).
- Incremental or optional authorization, a "limited mode" without Drive access, and in-app re-consent that keeps the current session alive (the user must explicitly sign in again).
- Rendering of Drive operation errors inside the explorer, listing, and download surfaces (Spec 004 and later specs); this change only defines the authentication-layer permission signal.
- End-to-end or visual verification of the packaged desktop window (Playwright, screenshot comparison, 375 px responsive checks, browser console inspection, or manual inspection); no browser or DOM-emulation dependency is added, so verification stays at the component, handler, and pure-helper level.
- Real DOM events, browser-emulated clicks or timers, and any DOM emulation dependency; language activation and retry controls are verified by invoking the exposed handlers directly.
- Measurement of real Google network latency; the NFR-2 bound is verified against a stubbed token exchange that measures only the application-side transition.
- Production behavior changes beyond the language re-render required by FR-22, routing existing messages through the single mapping required by FR-23, and extracting the existing admission rules required by FR-24; the covered UI states already exist and keep their current behavior.

## Completion Criteria
- [ ] Welcome screen renders with "Sign in with Google" button and interactive language toggle (EN/ES).
- [ ] Clicking login immediately disables the button, launches default system browser, and displays the waiting state with explanatory message and "Cancel" button.
- [ ] Clicking "Cancel" or reaching the 60-second timeout terminates the listener and returns cleanly to the welcome screen.
- [ ] Successful authorization captures tokens, securely persists them, and opens the authenticated view.
- [ ] Authenticated view displays user email and storage quota progress bar (used vs. total space) with skeleton state while loading and fallback if API fails.
- [ ] Quitting and reopening the app restores the authenticated session silently in the background; offline state preserves credentials with retry option.
- [ ] Disconnect button triggers confirmation modal; confirming purges credentials and returns to welcome screen, while canceling maintains the session.
- [ ] Sign-in is rejected without persisting a session when Google does not grant Drive access, and a stored session whose recorded scopes lack Drive access is purged at startup with the actionable message.
- [ ] The Drive-access notice, the quota area (skeleton, loaded bar, fallback with retry), and the awaiting-authorization modal are covered by automated component tests that fail if the state is removed or left untranslated.
- [ ] The authenticated header shows the connected email and activating a language option is covered by automated tests that fail if either behavior regresses.
- [ ] The localized timeout message, the three-attempt loopback port retry, and the sub-2-second application-side transition with a stubbed exchange are covered by deterministic automated tests.
- [ ] The disable-on-click admission rules and the click-time offline block are covered by automated tests that fail if either guard regresses.
- [ ] NFR-2 is verified over the full application-side chain with a stubbed provider response, with real provider latency and visual checks declared out of scope.
- [ ] The full test suite and the type check pass with no new dependency and no CI workflow change.

## Open Questions
None. All ambiguities and parameters were resolved during the feature interview and QA audit.

## Decisions / Clarifications (Changelog)
1. **Waiting State and Timeout Duration:**
   - *Question:* What controls should appear while waiting for browser authorization, and what is the timeout limit?
   - *Agreement:* Display an explanatory message and an explicit "Cancel" button. Timeout set to 60 seconds.
   - *Why:* Prevents the application from remaining in an indefinite hanging state if the user abandons the browser tab.
2. **Session Restoration and Failure Handling:**
   - *Question:* Should sessions restore automatically on launch, and how should expired/revoked sessions be treated?
   - *Agreement:* Restore silently in background. If validation fails or credentials are lost, show a descriptive alert explaining the reason and return to the welcome screen.
   - *Why:* Frictionless user experience on daily launches with clear, transparent feedback if the user revoked access externally.
3. **Authenticated View Scope:**
   - *Question:* What metrics appear in this initial auth iteration, and are file operations included?
   - *Agreement:* Header displays user email and visual storage quota bar (used vs. total space). All file operations remain explicitly out of scope for subsequent specs.
   - *Why:* Keeps this initial delivery focused strictly on robust authentication and account status before introducing explorer features.
4. **Sign-Out Confirmation:**
   - *Question:* Should clicking disconnect require confirmation, and what happens to local credentials?
   - *Agreement:* Confirmation modal required. Confirming wipes all local session credentials and returns immediately to the welcome screen.
   - *Why:* Protects users against accidental session termination while ensuring a clean local security state upon sign-out.
5. **Language and Localization:**
   - *Question:* How should language support be configured, and is multi-account supported?
   - *Agreement:* Interactive toggle between English (default) and Spanish for all interface labels, alerts, and dialogs. Single active account per installation in this iteration.
   - *Why:* Meets bilingual accessibility requirements while keeping account state architecture minimal and resilient.
6. **Settings Menu and Theme Backlog:**
   - *Question:* Should theme switching and settings be part of Spec 001?
   - *Agreement:* Deferred to the product backlog in `AGENTS.md`. Spec 001 focuses exclusively on the initial Google authentication flow and bilingual toggle.
   - *Why:* Maintains lean specification scope and prevents scope creep.
7. **Quota Skeleton State:**
   - *Question:* How should the header react while quota metrics are loading?
   - *Agreement:* Display a skeleton loader bar in the quota area until API data arrives.
   - *Why:* Prevents layout shifts and provides immediate visual feedback.
8. **Non-Destructive Offline Startup:**
   - *Question:* How should startup validation differentiate between invalid tokens and temporary network unavailability?
   - *Agreement:* Purge credentials only on confirmed provider revocation/expiration (HTTP 400/401). Retain credentials on network error with an offline alert and retry action.
   - *Why:* Prevents destroying valid local sessions when launching without internet connectivity.
9. **Single-Click Login Debounce:**
   - *Question:* How should the system prevent race conditions from rapid double-clicks on the login button?
   - *Agreement:* Disable the login button immediately on the first click upon initiating the flow.
   - *Why:* Avoids opening duplicate browser tabs and colliding ephemeral local listeners.
10. **Storage Quota API Failure Fallback:**
    - *Question:* How should the interface respond if Google Drive quota API fails or is restricted?
    - *Agreement:* Keep session active, display email, and render a "Storage details unavailable" fallback message with a retry button instead of failing the entire view.
    - *Why:* Guarantees graceful degradation without locking the user out of the application.
11. **Loopback Port Binding Retries:**
    - *Question:* What retry policy should apply if local port binding fails?
    - *Agreement:* Automatically attempt binding on up to 3 alternate dynamic ephemeral ports before displaying a permission error.
    - *Why:* Maximizes connection reliability on machines with constrained or active local ports.
12. **Drive Scope Verification at Sign-In and Restoration (Change Request):**
    - *Question / Need:* A sign-in could finish while Google granted only email/profile scopes (Drive checkbox left unchecked on the granular consent screen). The app then persisted the session, showed "Connected", and every Drive call failed with a raw 403 "Insufficient Permission" behind a "Retry" button that could never succeed.
    - *Agreement:* Read the granted scopes in the token response and require the full Drive scope. If Drive access is missing, discard the tokens, persist nothing, return to the welcome screen, and show a localized actionable message asking the user to sign in again with the Drive permission checked. Record the granted scopes with the session and enforce the same rule on startup, purging the credentials before any connected state is displayed. Sessions stored by previous versions (without recorded scopes) are probed once with a minimal Drive call: working sessions are backfilled and continue, Drive-less ones are purged with the same message.
    - *Why:* Eliminates the contradictory connected-but-broken state, replaces an opaque provider error with a recovery instruction, and self-heals legacy sessions without forcing a manual re-login for every user.
13. **Automated UI Verification for Authentication States (Change Request):**
    - *Question / Need:* Validating US-7 exposed that the authentication UI states (Drive-access notice, quota skeleton/loaded/fallback, awaiting modal) are only verified by reading source code. There are no component tests, so a deleted notice or an untranslated string would not fail the suite, and the mandatory Playwright pass was unavailable.
    - *Agreement:* Add component-level tests to the existing Vitest suite with no new dependency and no CI change. The states must render from injected props and mocks, expose stable identifiers, and the Drive-access notice must render localized text for the active language. No DOM emulation dependency is added, so clicks, timers, and events remain covered by the existing IPC, reducer, and pure-helper tests. End-to-end visual verification, EC-4 retry coverage, and NFR-2 timing are explicitly excluded.
    - *Why:* Restores executable evidence for FR-2, FR-9, FR-10, FR-11, FR-17, and FR-18 while respecting the constitution's stack and testing principles; UI regressions are caught by CI instead of by manual inspection.
14. **Extended Authentication Behavior Verification (Change Request):**
    - *Question / Need:* The second validation pass left five behaviors resting only on source inspection: the connected email (FR-10), language-toggle interaction (FR-15), the timeout notice (FR-4), the three-attempt loopback port retry (EC-4), and the under-2-second transition (NFR-2). Any of them could regress while the suite stayed green.
    - *Agreement:* Add deterministic tests to the existing Vitest runner with no new dependency and no CI change. The email and language options are asserted through stable identifiers and by invoking the exposed handlers directly, with no DOM emulation. Every authentication status message is derived from one exported mapping (FR-23) so the timeout notice is rendered without IPC, a live session, or a timer. The port retry is verified by injected bind failures: success on a later attempt shows no error, total failure makes exactly three attempts and reports the descriptive message. NFR-2 is verified against a stubbed token exchange and measures only the application-side transition; real Google latency is explicitly excluded. This supersedes the EC-4 and NFR-2 coverage exclusion recorded in item 13.
    - *Why:* Closes the remaining evidence gaps while keeping the suite deterministic, dependency-free, and explicit about what it does not measure, so each listed behavior fails the suite when it regresses.
15. **Pre-Sign-In Admission and Responsiveness Verification (Change Request):**
    - *Question / Need:* The third validation pass left two UI rules without executable evidence — the sign-in control disabling on click (FR-1) and the click-time offline block (EC-2) — while NFR-2 could not be proven because it promised a bound "under standard network conditions" that no unit test can measure. Visual and 375 px checks also remained impossible because Playwright MCP is unavailable and no browser dependency exists.
    - *Agreement:* Extract the pre-sign-in admission decision (enabled, duplicate activation rejected, offline blocked) into exported pure helpers and assert the disabled rendering, the duplicate rejection, and the offline message without a DOM or IPC (FR-24, NFR-6, EC-20..EC-22). Redefine NFR-2 as an application-side bound measured from the provider response to the authenticated view, explicitly excluding provider network latency and consent-screen time, and verify the full local chain with a stubbed response (EC-23). Real network latency and browser/visual verification at 375 px remain out of scope, with no new dependency.
    - *Why:* Makes the two remaining UI guards executable evidence and turns NFR-2 into a measurable, honest requirement instead of an untestable promise, while keeping the suite dependency-free and CI unchanged.
