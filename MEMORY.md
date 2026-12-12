# MEMORY.md

Project memory across sessions. Maximum ~75 lines: summarize or prune obsolete info.

## Current Status
- General architecture and standards consolidated in `AGENTS.md`.
- Project Constitution defined and approved in `docs/constitution.md` (6 non-negotiable principles).
- SDD methodology, Git workflow skills, `frontend-design` skill, and `pnpm` manager active.
- `specs/001-auth-google/` fully implemented (T1-T6 completed: US-1 through US-6).
- GitHub Actions CI (`ci.yml`) and automated SemVer release pipeline (`commit-and-tag-version`, `release.yml`) implemented.
- Baseline release `v0.1.0` published to remote with automated changelog (`CHANGELOG.md`).
- `specs/002-app-shell/` completed and validated (T1-T5: US-1 through US-5).
- Minor release `v0.2.0` published to remote with automated changelog (`CHANGELOG.md`).
- `specs/003-about-links/` released in `v0.2.1`.
- `specs/004-drive-explorer/` completed, validated (`FULFILLED`), and released in `v0.3.0`.
- `specs/005-theme-mode/` completed, validated (`FULFILLED`), and released in `v0.4.0`.
- `specs/006-swiss-archive-ui/` completed, validated (`FULFILLED`), and released in `v0.5.0`.
- `specs/007-folder-tree/` completed, validated (`FULFILLED`), and released in `v0.6.0`.
- Brand identity normalized to unified white-tile icon (no nested boxes) in `v0.6.2`.
- `specs/008-cloud-providers-showcase/` completed, validated (`FULFILLED`), and released in `v0.7.0`.
- `specs/009-panel-toggle-controls/` completed, validated (`FULFILLED`), and released in `v0.8.0`.
- `specs/010-explorer-breadcrumbs/` completed, validated (`FULFILLED`), and released in `v0.9.0`.
- `specs/006-swiss-archive-ui/` patch updates released in `v0.9.1` (T6: Alternative C reordering; T7: header refresh button and status bar left-alignment).
- `specs/011-item-details-popover/` completed, validated (`FULFILLED`), and released in `v0.10.0`.
- `specs/012-download-transfers/` T1-T8 released in `v0.11.0`; T9, T10, and T11 (US-11 in-flight remote deletion monitoring, auto-refresh & notification) implemented and verified green; T12 (US-12 close-window confirmation with in-flight downloads) implemented and verified green; Decision 17 removed the unused `DEFAULT_DOWNLOAD_DIR` env placeholder (spec/plan/T6 updated, `.env`/`.env.example` cleaned); T13 (US-13 queued transfer retargeting on folder change, including the Settings modal clarification) implemented and verified green.
- US-11 hardening (bugfix pass): cancelled transfers now render in their own modal section; remote deletion reloads the active folder in place (`reloadCurrentDirectory`) instead of resetting navigation; late progress snapshots for removed transfers are suppressed in Main and Renderer; the deletion notice is mirrored inside the Download Queue Modal (auto-dismiss paused while it is open).
- `specs/013-readme-documentation/` complete (T1-T3 + change requests): root `README.md` (82 lines, English, centered HTML title/icon, product + developer sections, no code/key leaks, 7-row scripts table, OneDrive/MEGA/MediaFire as upcoming, `Last updated: YYYY-MM-DD` as the final line), `tests/unit/readme-rules.ts` + 36 README tests enforcing high-signal rules via `evaluateReadme`; `AGENTS.md` rule 11 requires keeping README and its date current; suite 40 files / 517 tests green; typecheck clean.
- `specs/001-auth-google/` change request implemented (US-7 / FR-16..FR-20, task **T7** green): fail-closed Drive scope verification at token exchange (`DRIVE_SCOPE_MISSING`, no session persisted, localized actionable Welcome notice), recorded `scopes` on `AuthSessionData`, startup purge of Drive-less recorded sessions, and a one-time `files.list` probe for legacy sessions that backfills valid ones and never purges on network errors. New `src/main/core/session-scope.ts`; suite 41 files / 538 tests green; typecheck clean. Root cause confirmed against a live session: Google had granted only email/profile/openid while the app showed "Connected".
- `specs/001-auth-google/` change request 2 (US-8 / FR-21, FR-22, NFR-4, EC-11..EC-14) implemented as **T8**: `tests/unit/auth-ui-verification.test.tsx` renders the Drive-access notice (EN/ES), the quota skeleton/loaded/refresh/fallback states, and the awaiting modal via `react-dom/server` with no DOM emulation or new dependency; suite 42 files / 547 tests green; typecheck clean.
- `specs/001-auth-google/` change request 3 (US-9 / FR-23, NFR-5, EC-15..EC-19) implemented as **T9**: `src/shared/auth-notices.ts` (`resolveAuthFailure`), language storage helpers in `shell-state.ts`, `App.tsx` delegates to both; new `auth-behavior-verification.test.tsx` + `oauth-retry.test.ts`; suite 44 files / 558 tests green; typecheck clean.
- `specs/001-auth-google/` change request 4 (US-10 / FR-24, NFR-6, EC-20..EC-23; NFR-2 redefined as app-side bound) implemented as **T10**: `canStartSignIn` in `shell-state.ts`, `resolveSignInPrecheck` in `auth-notices.ts`, consumed by `WelcomeScreen.tsx` and `App.tsx`; new `sign-in-admission.test.tsx` (7 tests); suite 45 files / 565 tests green; typecheck clean.

## Decisions (and why)
- **Zero-idle in-flight remote deletion monitoring**: 5s timer strictly runs when in-flight transfers exist and stops on idle, clearing partial files and notifying via Swiss Archive banner on remote trashing/deletion.
- **Close-window guard (`AppIpcController`)**: Main intercepts `BrowserWindow` close while `downloading` or `queued` transfers exist and asks the Renderer for confirmation; cancel changes nothing, accept runs `cancelAllAndClear()` (partial cleanup + monitor stop) and closes once via an `allowClose` guard. Idle queues never prompt.
- **Single source for the download destination**: The default directory comes only from `userData/download-settings.json` or `app.getPath('downloads')`; `DEFAULT_DOWNLOAD_DIR` was removed from `.env`/`.env.example` because no code ever read it (FR-10.5, EC-29).
- **Queued-only retargeting on folder change**: Saving a new download folder validates/creates it and re-points only `queued` transfers (`retargetQueuedTransfers`) with collision-safe names; the active stream keeps its original path, finished entries are untouched, and failure returns `DESTINATION_UNAVAILABLE` without persisting the setting (FR-18). The Settings modal shows `settings_queue_hint` so the queued-download impact is explicit before changing the folder.
- **Selectable details filename**: Enabled `select-text cursor-text` on filename inside item details popover for copying long names without unmounting or renaming.
- **Details button sizing and borders alignment**: Resized details button to 26px x 26px with 1px neutral structural borders matching top header utility buttons for shell design consistency and 5px row margin.
- **Top-right utility cluster & status bar alignment**: Relocated `Refresh` to top-right header cluster (`[Refresh] -> [Language] -> [Theme] -> [About] -> [Disconnect]`) and left-aligned folder/file counts in bottom status bar for cleaner two-column telemetry.
- **Tailwind content scan of shared code**: `tailwind.config.js` includes `./src/shared/**` so utility classes in shared state reducers (e.g. `.w-0`, `.min-w-0`) are compiled into CSS.
- **Desktop root overflow & fluid canvas**: `html, body, #root` enforce `overflow: hidden` with `min-w-0 flex-1` on canvas to eliminate scrollbars and clipping on window resize.
- **Multi-provider decoupled architecture (`StorageProvider`)**: Unified adapter pattern allowing future cloud hosting providers beyond Google Drive without refactoring UI or core controllers.
- **Electron + React + Tailwind + Vite**: Native performance, stream handling, and visual UI with Drag & Drop.
- **Exclusive Google Sign-In (OAuth 2.0 Desktop / RFC 8252 Loopback)**: Replaces Service Accounts with a single "Sign in with Google" button. Opens OS default browser, receives token via local loopback, and refreshes silently.
- **Git workflow skills (`git-commit-msg`, `git-push`, `git-release`, `git-pr-msg`)**: Standardizes Conventional Commits, pre-push quality checks, PR templates, and SemVer releases with human review gates.
- **CI/CD & SemVer Automation (`commit-and-tag-version` + GitHub Actions)**: Multi-platform verification (Ubuntu/Windows) for PRs/pushes and automated changelog/release generation based on Conventional Commits.
- **Zero cost and scalability**: Google Drive API and OAuth are free ($0). Each user uses their own Google quota and storage.
- **Local encryption with `safeStorage`**: Refresh tokens are stored encrypted using the OS keychain (DPAPI / Keychain), never in plain text.
- **Electron security**: `contextIsolation: true`, `nodeIntegration: false`, strongly typed IPC channels.
- **100% English for code and comments**: Variables, functions, types, commits, and comments are strictly written in English.
- **SDD methodology**: Nothing is coded without an approved spec, technical plan, and atomic TDD tasks.
- **1:1 User Story to Task mapping & dependencies (`sdd-tasks`)**: In `tasks.md`, each task fulfills exactly one User Story ($N$ stories = $N$ tasks) as a vertical slice, declaring `Depends on:` to enforce execution order.
- **pnpm package manager**: Replaced npm across the project for ultra-fast installs, content-addressable store deduplication, and deterministic lockfile, with `.npmrc` (`shamefully-hoist=true`) for Electron compatibility.
- **README documentation checks**: Root `README.md` accuracy is enforced by pure rules in `tests/unit/readme-rules.ts` (`evaluateReadme`) run under Vitest, with injected filesystem I/O and no new dependencies; only high-signal structural checks are automated (sections, fences, links, secrets, script parity, provider names, last-updated date, budget) while English/wording are reviewed manually.
- **Manual ISO last-updated date**: A `Last updated: YYYY-MM-DD` line sits as the final non-empty line, maintained by hand and moved with each README edit; git/file timestamps or CI derivation were rejected as non-deterministic or tool-dependent. AGENTS.md rule 11 makes the date part of every relevant change.
- **Centered README header**: The title and icon use raw `<h1 align="center">` / `<p align="center"><img></p>` because GFM cannot center Markdown and GitHub strips CSS; NFR-2 permits only this presentational HTML, so the icon is detected via `<img>` in `extractImages` and the title is checked by `validateHeaderAlignment` instead of ATX heading parsing.
- **Direct interaction protocol (No skills/commands)**: Explicit instructions/orders permit code modifications; questions/inquiries strictly prohibit code changes (text-only response).
- **Static auth-UI tests via `react-dom/server`**: NFR-4 asserts presence, stable identifiers, and localized text per state; `jsdom` + Testing Library were rejected to avoid a new dependency, keep the Node test environment, and leave click/timer logic to existing IPC, reducer, and pure-helper suites.

## Learnings and errors to avoid
- Do not use embedded WebViews for Google login; Google blocks them for security. Always use the system default browser with an ephemeral loopback server.
- For mass production distribution, request free Google OAuth Consent Screen verification to eliminate the "Unverified App" warning.
- Never import Node.js modules (`fs`, `googleapis`) directly into React renderer code.
- In collapsible panels, use `invisible` (`visibility: hidden`) and `tabIndex={-1}` when collapsed; `opacity-0` and `pointer-events-none` leave elements in the Tab order, causing native focus auto-scrolling to shift the workspace layout.
- Floating popovers must re-anchor via window `resize` and `ResizeObserver` on table container so maximizing or resizing the window keeps them attached to their row button.
- Archiver v8 is pure ESM (`ERR_REQUIRE_ESM`); use `archiver@7.0.1` and `@types/archiver@6.0.4` for native CommonJS compatibility in Electron Main process.
- OAuth scope must be `https://www.googleapis.com/auth/drive` (never `drive.metadata.readonly`, which returns 403 Insufficient Permission on `files.get(alt=media)` and `files.export`).
- Google's granular consent can grant `email/profile/openid` while silently omitting `drive` (user unchecks it, or access is revoked per-scope). Verify the granted scopes returned in the token response (`scope`) instead of assuming the requested set was granted; startup validation must also cover Drive, because `oauth2.userinfo.get()` succeeds with a Drive-less token and would otherwise show "Connected" while every Drive call returns 403 `insufficientPermissions`.
- Classify a 403 as missing Drive permission only on explicit evidence (`insufficient` in the message or reason `insufficientPermissions`); `storageQuotaExceeded` and `rateLimitExceeded` are also 403 and must never purge credentials.
- Spec `Status:` in `spec.md` only uses `draft` or `approved` (remains `approved` after completion; never use `implemented`).
- Never use `REFRESH_DIRECTORY` for background syncs (remote deletion, polling): it resets `folderHistory` to root and wipes the tree cache, causing visible flicker and losing the current folder. Use an in-place reload that dispatches `SET_DIRECTORY_DATA` and discards responses whose folder changed meanwhile.
- After removing a transfer row, guard both sides: Main must stop emitting its progress (`removedTransferIds`) and the Renderer must ignore late snapshots/`startDownload` results, otherwise the row reappears.
- Intercepting `BrowserWindow.close` requires `event.preventDefault()` synchronously plus an `allowClose` flag, otherwise the accepted close re-triggers the confirmation. The confirmation dialog must listen for `Escape` in the capture phase with `stopPropagation` so an underlying Download Queue Modal does not also close.
- Before documenting an env var in `.env.example`, verify it is actually read via `process.env`; unused placeholders mislead operators. Guard the contract with a test that scans `.env.example` and `src/` for the name.
- When relocating queued downloads, re-resolve names against the target folder and strip an existing ` (n)` suffix before calling `resolveNextAvailableFilename`; otherwise a moved `name (1).ext` becomes `name (1) (1).ext` instead of `name (2).ext`.
- `pnpm run <script> -- --flag` forwards a literal `--` to the binary, so yargs ignores the flag: `commit-and-tag-version -- --dry-run` performs a REAL bump/commit/tag. Use `pnpm run <script> --dry-run` (no separator) for previews.
