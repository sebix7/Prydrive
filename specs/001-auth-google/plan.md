# Technical Plan: Spec 001 — Google Authentication Flow

## Architecture and Overview
This document specifies the technical design for the desktop Google authentication flow in Prydrive. The architecture strictly enforces Electron process isolation: the Main process handles OAuth 2.0 loopback server lifecycle, token encryption via `electron.safeStorage`, Google API interactions (`googleapis`), and persistent storage, while the Renderer process (React + Tailwind CSS) displays the interface and communicates exclusively through strongly typed IPC channels exposed in `preload`.

```mermaid
flowchart TD
    subgraph Renderer["Renderer Process (React + Tailwind)"]
        UI["WelcomeScreen / Header"]
        LangContext["i18n (EN/ES)"]
        PreloadBridge["window.api.auth / storage"]
    end

    subgraph Preload["Preload Layer (contextBridge)"]
        IPCBridge["Typed IPC Invoker"]
    end

    subgraph Main["Main Process (Node.js)"]
        AuthIPC["Auth IPC Controller"]
        StorageIPC["Storage IPC Controller"]
        OAuthServer["Loopback Server (127.0.0.1:dynamic)"]
        TokenStorage["safeStorage Token Encryptor"]
        GoogleClient["Google OAuth2 Client (googleapis)"]
    end

    subgraph OS_External["External System"]
        Browser["Default System Browser"]
        GoogleAPI["Google OAuth 2.0 & Drive API"]
        OSKeychain["OS Keychain (DPAPI / Keychain)"]
    end

    UI --> PreloadBridge
    PreloadBridge --> IPCBridge
    IPCBridge --> AuthIPC
    IPCBridge --> StorageIPC
    AuthIPC --> OAuthServer
    OAuthServer -->|Launch| Browser
    Browser -->|Authorize Code| OAuthServer
    OAuthServer --> GoogleClient
    GoogleClient -->|Exchange Code| GoogleAPI
    GoogleClient --> TokenStorage
    TokenStorage -->|Encrypt/Decrypt| OSKeychain
    StorageIPC --> GoogleClient
    GoogleClient -->|Fetch About/Quota| GoogleAPI
```

---

## 1. Files and Responsibilities

### Build & Tooling Setup
- `package.json`: Project manifest defining runtime dependencies (`googleapis`, `lucide-react`, `@radix-ui/react-dialog`, `zod`), dev dependencies (`electron`, `electron-vite`, `vite`, `vitest`, `typescript`, `tailwindcss`, `@types/react`), and npm scripts (`dev`, `build`, `test`, `typecheck`).
- `electron.vite.config.ts`: Configuration for `electron-vite` bundling Main, Preload, and Renderer.
- `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`: TypeScript configurations with `strict: true`; `tsconfig.node.json` covers Main, Preload, Shared, and `.ts` tests, while `tsconfig.web.json` also typechecks the `.tsx` component test with the renderer JSX settings.
- `vitest.config.ts`: Test runner configuration (Node environment) with alias resolution for shared, main, and renderer modules; includes both `.ts` and `.tsx` test files so component states can be rendered with `react-dom/server`.

### Shared Contracts (`src/shared/`)
- `src/shared/types.ts`: Strongly typed domain models: `AuthState`, `UserProfile`, `StorageQuota`, `AuthError`, `LanguageCode` ('en' | 'es'), `IpcResult<T>`, and `AuthSessionData` (now carrying the recorded granted `scopes`).
- `src/shared/ipc-channels.ts`: String constants for all IPC channels (`AUTH_LOGIN_INITIATE`, `AUTH_LOGIN_CANCEL`, `AUTH_GET_STATE`, `AUTH_RESTORE_SESSION`, `AUTH_DISCONNECT`, `STORAGE_GET_QUOTA`, `APP_SET_LANGUAGE`).
- `src/shared/auth-notices.ts`: Pure resolution of authentication failures: `resolveAuthFailure(code, phase)` maps a failure code to its auth state, localized error key, actionable notice key, and offline flag, so every authentication status message is rendered from one mapping (FR-23); `resolveSignInPrecheck(isOnline)` reuses that mapping to block an offline attempt before any launch (FR-24, EC-22).
- `src/shared/shell-state.ts`: Shared shell and layout helpers; gains `LANGUAGE_STORAGE_KEY`, `readStoredLanguage(storage)`, and `writeStoredLanguage(storage, language)` so the language preference is read and persisted through pure, testable functions (FR-15), plus `canStartSignIn({ disabled, isClicking })` as the single admission predicate for the sign-in control (FR-24, EC-20, EC-21).

### Preload Bridge (`src/preload/`)
- `src/preload/index.ts`: Exposes `window.api` using `contextBridge.exposeInMainWorld` with strict typing.
- `src/preload/index.d.ts`: Global type definitions extending the `Window` interface.

### Main Process (`src/main/`)
- `src/main/index.ts`: Application lifecycle entry point, browser window creation (`contextIsolation: true`, `nodeIntegration: false`), safeStorage readiness check, and IPC handler registration.
- `src/main/core/token-storage.ts`: Handles encryption and persistence of OAuth refresh tokens using `electron.safeStorage` and atomic file write in `app.getPath('userData')/auth_session.enc`; persists and loads the recorded granted `scopes` (absent on sessions written by previous versions).
- `src/main/core/oauth-server.ts`: Ephemeral local HTTP loopback server (binds to `127.0.0.1` on dynamic ports with up to 3 retries), manages 60-second abort timer, and captures authorization code.
- `src/main/core/session-scope.ts`: Pure scope helpers: `parseGrantedScopes(value: unknown): string[]` (fail-closed on missing/unparsable values) and `hasDriveScope(scopes: readonly string[]): boolean`.
- `src/main/core/google-client.ts`: Wraps `googleapis.google.auth.OAuth2` client, manages token exchange (returning the granted scopes), token refresh, a minimal `probeDriveAccess` call for legacy sessions, and Drive v3 `about.get` quota calls.
- `src/main/ipc/auth-ipc.ts`: IPC handlers for initiating login, canceling waiting state, restoring background session, and disconnecting; enforces the Drive scope rule at exchange time (`DRIVE_SCOPE_MISSING`) and at restoration time (recorded-scope check plus legacy probe).
- `src/main/ipc/storage-ipc.ts`: IPC handler for retrieving user email and storage quota metrics.

### Renderer Process (`src/renderer/`)
- `src/renderer/index.html`: Base HTML template with UTF-8 encoding and viewport configuration.
- `src/renderer/src/main.tsx`: React DOM mount point.
- `src/renderer/src/App.tsx`: Root view orchestrator managing `authState`, current user, and error notifications; delegates failure-to-message resolution to `shared/auth-notices.ts`, the click-time connectivity precheck to `resolveSignInPrecheck`, and language persistence to the shell-state helpers.
- `src/renderer/src/i18n/translations.ts`: Pure dictionary mapping for English (default) and Spanish strings (re-exports the shared dictionary in `src/shared/i18n/translations.ts`, where the new Drive-access message keys live).
- `src/renderer/src/components/auth/WelcomeScreen.tsx`: Initial welcome screen rendering the "Sign in with Google" button (with debounce protection driven by `canStartSignIn`) and language toggle; also renders the actionable Drive-access banner when the last attempt was rejected for missing scope.
- `src/renderer/src/components/auth/AwaitingAuthModal.tsx`: Modal overlay indicating browser authorization in progress with animated loader, explanatory message, and "Cancel" button.
- `src/renderer/src/components/auth/DisconnectModal.tsx`: Confirmation dialog preventing accidental account disconnections.
- `src/renderer/src/components/layout/Header.tsx`: Minimalist header displaying active email, storage quota bar, language switch, and disconnect action.
- `src/renderer/src/components/storage/QuotaBar.tsx`: Graphical quota progress bar with skeleton loader while loading, percentage fill, and fallback error state with retry.

### Test Suites (`tests/`)
- `tests/unit/quota-formatter.test.ts`: Pure unit tests for byte conversion, percentage clamping, unmetered display, and negative/zero boundaries.
- `tests/unit/error-evaluator.test.ts`: Pure unit tests categorizing errors into offline vs revoked credentials.
- `tests/unit/translations.test.ts`: Integrity tests ensuring dictionary symmetry between EN and ES.
- `tests/unit/oauth-server.test.ts`: Unit tests verifying loopback server timeout, cancellation, and port retry handling.
- `tests/unit/session-scope.test.ts`: Pure unit tests for granted-scope parsing (fail-closed on missing/unparsable values) and Drive scope detection (full `auth/drive` only, not `drive.readonly`/`drive.metadata.readonly`).
- `tests/unit/token-storage.test.ts`: Unit tests validating encryption/decryption flows with mocked safeStorage.
- `tests/unit/auth-ui-verification.test.tsx`: Static component tests (no DOM emulation) asserting the Drive-access notice in EN/ES, the quota skeleton/loaded/fallback states, and the awaiting-authorization modal message, countdown, and Cancel control.
- `tests/unit/auth-behavior-verification.test.tsx`: Static component tests plus direct-handler and pure-function tests asserting the connected email, language activation and persistence, the timeout message mapping, and the sub-2-second authenticated render with a stubbed exchange.
- `tests/unit/oauth-retry.test.ts`: Injected loopback bind failures asserting a third-attempt success and exactly three attempts plus the descriptive error on total failure.
- `tests/unit/sign-in-admission.test.tsx`: Static render of the sign-in control in idle and in-flight states plus pure admission/precheck tests asserting duplicate rejection, offline blocking with the localized message, and the full app-side chain under the NFR-2 bound.
- `tests/integration/auth-flow.test.ts`: Integration test verifying full IPC communication cycle for login, restoration, and sign-out.

---

## 2. Business Logic and Decoupled Functions

All pure logic is isolated in standalone, deterministic functions free of UI or Node.js runtime bindings:

### 2.1 Storage Quota Formatter
```typescript
// Pure formatting and calculation
export interface FormattedQuota {
  usedBytes: number;
  totalBytes: number | null;
  formattedUsed: string;
  formattedTotal: string;
  percentage: number;
  isUnmetered: boolean;
}

export function formatStorageQuota(
  usedBytes: number,
  totalBytes?: number | null
): FormattedQuota {
  // Pure conversion logic (1024 base)
}

export function calculateQuotaPercentage(
  usedBytes: number,
  totalBytes?: number | null
): number {
  // Returns clamped value between 0 and 100, or 0 if unmetered
}
```

### 2.2 Auth Error Evaluator
```typescript
export type AuthFailureCategory = 'TOKEN_REVOKED' | 'NETWORK_OFFLINE' | 'TIMEOUT' | 'UNKNOWN';

export function evaluateAuthError(error: unknown): {
  category: AuthFailureCategory;
  shouldPurgeCredentials: boolean;
  messageKey: string;
} {
  // Evaluates HTTP status code, error code ('ENOTFOUND', 'ETIMEDOUT', 'invalid_grant')
  // Guarantees credentials are NEVER purged on network failures
}
```

### 2.3 Ephemeral Port Selector
```typescript
export function selectAlternatePort(attempt: number, basePort = 0): number {
  // When basePort is 0, OS assigns dynamic available port
  // Handles retry sequence deterministically
}
```

### 2.4 Granted Scope Verification
```typescript
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

// Fail-closed: anything that is not a non-empty string of space-separated scopes yields []
export function parseGrantedScopes(value: unknown): string[] {
  // Trims, splits on whitespace, drops empties, de-duplicates
}

// Requires the full Drive scope exactly; readonly / metadata.readonly variants do not qualify
export function hasDriveScope(scopes: readonly string[]): boolean {
  return scopes.includes(DRIVE_SCOPE);
}
```

---

## 3. Algorithm in Pseudocode

### 3.1 Login Initiation & Loopback Server Flow (`US-1`, `US-2`)
```text
FUNCTION initiateGoogleLogin():
  IF loginInProgress IS true THEN:
    RETURN error("Login already in progress")
  SET loginInProgress = true

  SET retryCount = 0
  SET serverBound = false

  WHILE retryCount < 3 AND serverBound IS false:
    TRY:
      START localServer on 127.0.0.1:0 (ephemeral port)
      SET serverBound = true
    CATCH PortBindingError:
      SET retryCount = retryCount + 1

  IF serverBound IS false THEN:
    SET loginInProgress = false
    RETURN error("Unable to bind local listener: check firewall")

  SET assignedPort = localServer.address().port
  SET redirectUri = "http://127.0.0.1:" + assignedPort

  GENERATE googleAuthUrl WITH clientId, redirectUri, scopes=["https://www.googleapis.com/auth/drive", "https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/userinfo.profile"]

  START timer FOR 60 SECONDS:
    ON timeout:
      CLOSE localServer
      SET loginInProgress = false
      EMIT "AUTH_TIMEOUT"

  OPEN googleAuthUrl IN externalBrowser

  ON incomingHttpRequest(request):
    PARSE url query params
    IF query CONTAINS "code":
      RESPOND http "200 OK: Authentication successful. You may close this tab."
      CANCEL timer
      CLOSE localServer
      EXCHANGE code FOR tokens WITH Google OAuth endpoint
      SET grantedScopes = parseGrantedScopes(tokens.scope)
      IF hasDriveScope(grantedScopes) IS false THEN:
        DISCARD tokens
        SET loginInProgress = false
        RETURN error("DRIVE_SCOPE_MISSING")
      ENCRYPT refreshToken VIA safeStorage
      SAVE encryptedToken AND grantedScopes TO disk
      FETCH user email AND quota
      SET loginInProgress = false
      TRANSITION TO "authenticated" state
    ELSE IF query CONTAINS "error":
      CANCEL timer
      CLOSE localServer
      SET loginInProgress = false
      EMIT "AUTH_CANCELLED_BY_USER"
```

### 3.2 Startup Session Silent Restoration (`US-3`)
```text
FUNCTION restoreSessionOnStartup():
  CHECK IF "auth_session.enc" EXISTS ON disk
  IF NOT exists THEN:
    RETURN state("unauthenticated")

  READ encryptedToken FROM disk
  TRY:
    SET decryptedRefreshToken = safeStorage.decrypt(encryptedToken)
  CATCH DecryptionError:
    DELETE "auth_session.enc"
    RETURN state("unauthenticated", error="Credentials corrupted")

  // Recorded scopes take precedence: no Drive scope means no connected state at all (FR-18)
  IF session.scopes IS recorded AND hasDriveScope(session.scopes) IS false THEN:
    DELETE "auth_session.enc"
    RETURN state("unauthenticated", alert="DRIVE_SCOPE_MISSING")

  TRY:
    INITIALIZE GoogleClient WITH decryptedRefreshToken
    IF session.scopes IS NOT recorded THEN:
      // Legacy session: one probe decides between self-heal and purge (FR-19, FR-20)
      TRY:
        CALL drivePermissionProbe()
      CATCH ProbeError AS probeErr:
        IF probeErr.status IS 403 AND probeErr.reason IS "insufficientPermissions" THEN:
          DELETE "auth_session.enc"
          RETURN state("unauthenticated", alert="DRIVE_SCOPE_MISSING")
        ELSE:
          THROW probeErr   // Network/unknown: never purge (FR-8)
      SAVE session WITH scopes = [DRIVE_SCOPE]
    FETCH user profile AND storage quota
    RETURN state("authenticated", user, quota)
  CATCH Error AS err:
    SET evaluation = evaluateAuthError(err)
    IF evaluation.shouldPurgeCredentials IS true THEN:
      DELETE "auth_session.enc"
      RETURN state("unauthenticated", alert=evaluation.messageKey)
    ELSE:
      // Transient network failure
      PRESERVE "auth_session.enc"
      RETURN state("offline", alert="Offline: check internet connection")
```

### 3.3 Storage Quota Retrieval & Fallback (`US-4`)
```text
FUNCTION getStorageQuota():
  TRY:
    CALL drive.about.get(fields="storageQuota,user")
    SET used = response.storageQuota.usage
    SET total = response.storageQuota.limit
    RETURN success(formatStorageQuota(used, total))
  CATCH Error AS err:
    RETURN fallback("Storage details unavailable", canRetry=true)
```

### 3.4 Drive Permission Probe for Legacy Sessions (`US-7`)
```text
FUNCTION drivePermissionProbe():
  CALL drive.files.list(fields="files(id)", pageSize=1, q="trashed = false")
  RETURN success()   // Any 200 response proves the token can reach Drive
```

The probe is a single minimal call, executed only when the session file has no recorded scopes (sessions written before scope recording). Failure classification:
- HTTP 403 with reason `insufficientPermissions` $\rightarrow$ Drive scope was never granted: purge the session and show the actionable message.
- HTTP 401 / `invalid_grant` $\rightarrow$ propagate to the standard `evaluateAuthError` path (existing revocation handling).
- Network errors / timeouts / 5xx $\rightarrow$ propagate, preserving credentials per FR-8.

---

## 4. Interface Design and API Contracts

### 4.1 Strongly Typed IPC Channels (`src/shared/ipc-channels.ts`)
```typescript
export const IPC_CHANNELS = {
  AUTH_INITIATE: 'auth:initiate',
  AUTH_CANCEL: 'auth:cancel',
  AUTH_RESTORE_SESSION: 'auth:restore-session',
  AUTH_DISCONNECT: 'auth:disconnect',
  STORAGE_GET_QUOTA: 'storage:get-quota',
  APP_SET_LANGUAGE: 'app:set-language',
} as const;
```

### 4.2 Data Models (`src/shared/types.ts`)
```typescript
export type AuthState =
  | 'unauthenticated'
  | 'awaiting_authorization'
  | 'restoring_session'
  | 'authenticated'
  | 'offline';

export type LanguageCode = 'en' | 'es';

export interface UserProfile {
  email: string;
  displayName?: string;
  avatarUrl?: string;
}

export interface IpcResult<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface AuthSessionData {
  refreshToken: string;
  email: string;
  displayName?: string;
  savedAt: number;
  /** Granted scopes recorded at sign-in; absent on sessions from previous versions. */
  scopes?: string[];
}
```

Auth-layer error codes consumed by the Renderer: `AUTH_FAILED`, `AUTH_CANCELLED`, `AUTH_TIMEOUT`, `NETWORK_OFFLINE`, `TOKEN_REVOKED`, and the new `DRIVE_SCOPE_MISSING` (rendered as the actionable localized Drive-access message).

### 4.3 Component Hierarchy & Layout
```text
<App>
  ├── <Header> (Visible when state is 'authenticated')
  │     ├── <UserEmail email={profile.email} />
  │     ├── <QuotaBar quota={quota} isLoading={loadingQuota} />
  │     ├── <LanguageToggle currentLang={lang} onToggle={setLang} />
  │     └── <DisconnectButton onClick={openModal} />
  │
  ├── <WelcomeScreen> (Visible when state is 'unauthenticated' or 'offline')
  │     ├── <AppLogo />
  │     ├── <LanguageToggle /> (Top right)
  │     ├── <SignInWithGoogleButton disabled={isAwaiting} onClick={handleSignIn} />
  │     ├── <DriveAccessAlert /> (If last attempt failed with DRIVE_SCOPE_MISSING)
  │     └── <OfflineAlert retry={handleRetry} /> (If offline)
  │
  ├── <AwaitingAuthModal isOpen={isAwaiting} onCancel={handleCancel} timeoutSec={60} />
  └── <DisconnectModal isOpen={isDisconnecting} onConfirm={confirmDisconnect} onCancel={closeModal} />
```

---

## 5. Justified Technical Decisions

| Decision | Alternative Discarded | Justification |
| :--- | :--- | :--- |
| **RFC 8252 Loopback Flow via System Browser** | Embedded Electron WebView | Google strictly blocks OAuth inside WebViews (`disallowed_useragent`). RFC 8252 is the official security standard for desktop applications. |
| **OS `safeStorage` Credential Encryption** | Plaintext JSON or `localStorage` | Plaintext tokens on disk expose user Drive access to local malware. `safeStorage` leverages DPAPI on Windows and Keychain on macOS, complying with Constitution Principle 5. |
| **Dynamic Ephemeral Port (`127.0.0.1:0`)** | Fixed port (e.g. `127.0.0.1:8080`) | Fixed ports cause collisions with local servers (Apache, WAMP, IIS, Vite dev servers). Dynamic ports with up to 3 retries ensure collision-free binding. |
| **Non-Destructive Offline Startup** | Immediate token wipe on startup error | Wiping tokens on network timeouts destroys valid sessions when users launch the app on flights, unstable Wi-Fi, or without connection. Differentiating `invalid_grant` preserves sessions. |
| **Fail-Closed Scope Verification** | Trusting the requested scope set / trusting that Google granted everything | Google's granular consent lets users uncheck the Drive permission while still granting email/profile, producing a "connected" session where every Drive call fails with a raw 403. Verifying the granted scopes in the token response and refusing to persist a Drive-less session is the only way to guarantee the authenticated view is usable. |
| **One-Time Probe for Legacy Sessions** | Purging every session without recorded scopes | Forcing a re-login for all existing users is unnecessary churn; a single minimal `files.list` probe distinguishes Drive-capable sessions (backfilled and kept) from Drive-less ones (purged), while never purging on network errors. |
| **Static Component Rendering with `react-dom/server`** | Adding `jsdom` + Testing Library | NFR-4 only requires presence, stable identifiers, and localized text per UI state. `react-dom/server` is already installed and runs in the existing Node environment, so no new dependency or CI change is needed; interaction logic stays covered by the existing IPC, reducer, and pure-helper tests. |
| **Pure Authentication Failure Mapping** | Duplicated `if/else` chains across `checkSession` and `handleSignIn` | Two diverging copies of the same failure rules can drift, and neither can be asserted without a mounted app. One exported `resolveAuthFailure` in `shared/` keeps sign-in and restoration consistent and makes the timeout message renderable without IPC or timers (FR-23). |
| **Pure Language Preference Helpers** | Reading and writing `localStorage` inline in `App.tsx` | Inline storage access is invisible to the Node test environment. `readStoredLanguage`/`writeStoredLanguage` accept any storage-like object, so the preference flow is asserted with a fake storage without a DOM (FR-15). |
| **Pure Pre-Sign-In Admission** | Relying on component-local `isClicking` state and `navigator.onLine` inside the click handler | Local state and browser globals cannot be observed without a DOM. `canStartSignIn` and `resolveSignInPrecheck` make the duplicate-click, in-flight, and offline rules assertable with plain props and booleans, while the component keeps its current behavior (FR-24, NFR-6). |
| **Vitest for Testing Suite** | Jest | Vitest integrates directly with Vite and ESM configurations with near-instant execution speed and built-in TypeScript support. |

---

## 6. Automated Testing Strategy (TDD)

All code follows strict TDD: unit tests are written first in red, minimal code is written second to turn tests green.

### 6.1 Unit Tests (`pnpm test`)
- **`tests/unit/quota-formatter.test.ts`**:
  - Test standard usage (e.g. 5 GB of 15 GB $\rightarrow$ 33.3%).
  - Test zero usage (0 B of 15 GB $\rightarrow$ 0%).
  - Test unmetered/unlimited storage accounts (`totalBytes = null` $\rightarrow$ percentage = 0, `isUnmetered = true`).
  - Test edge overflows (`used > total` $\rightarrow$ percentage clamped at 100%).
- **`tests/unit/error-evaluator.test.ts`**:
  - Test HTTP 400 / 401 / `invalid_grant` $\rightarrow$ `category = TOKEN_REVOKED`, `shouldPurgeCredentials = true`.
  - Test `ENOTFOUND` / `ETIMEDOUT` / network disconnect $\rightarrow$ `category = NETWORK_OFFLINE`, `shouldPurgeCredentials = false`.
- **`tests/unit/session-scope.test.ts`**:
  - Parse a space-separated `scope` string into a trimmed, de-duplicated array.
  - Fail-closed: `undefined`, `null`, empty string, and non-string values yield `[]`.
  - `hasDriveScope` returns true only for the full `auth/drive` scope; `drive.readonly` and `drive.metadata.readonly` do not qualify.
- **`tests/unit/translations.test.ts`**:
  - Verify 100% key parity between English and Spanish dictionary objects.
- **`tests/unit/token-storage.test.ts`**:
  - Verify encryption and decryption using mocked `safeStorage`.
  - Verify handling of file corruption and missing files.
- **`tests/unit/auth-ui-verification.test.tsx`**:
  - Render `WelcomeScreen` with `noticeKey="error_drive_scope_missing"` for `language="en"` and `language="es"`; assert the `drive-scope-notice` element is present and its text matches the corresponding dictionary value (FR-21, FR-22, EC-11, EC-12).
  - Render `QuotaBar` in initial load (`isLoading` with no data) $\rightarrow$ `quota-skeleton`; with data $\rightarrow$ `quota-bar`; with data plus `isLoading` $\rightarrow$ still `quota-bar` (no skeleton flash); with an error $\rightarrow$ `quota-error` and a retry control bound to the provided callback (FR-9, FR-10, FR-11, EC-13).
  - Render `AwaitingAuthModal` with `isOpen` $\rightarrow$ explanatory message, countdown value, and an enabled Cancel control are present (FR-2, EC-14).
  - Every assertion must be pure static rendering through `react-dom/server`; no session file, IPC bridge, network access, timers, or DOM emulation.
- **`tests/unit/auth-behavior-verification.test.tsx`**:
  - Render `Header` with a loaded profile; assert the connected email appears verbatim inside `user-email` (FR-10, FR-21, EC-19).
  - Invoke `LanguageToggle` directly and trigger the exported option handlers; assert `onLanguageChange('es')` / `('en')` and the matching `aria-pressed` state, then render `WelcomeScreen` with the Drive notice active after the change so the notice stays visible and localized (FR-15, FR-22, EC-15).
  - Exercise `readStoredLanguage`/`writeStoredLanguage` with a fake storage object; assert `'es'` round-trips and unknown values fall back to `'en'` under `LANGUAGE_STORAGE_KEY` (FR-15, EC-15).
  - Pass `AUTH_TIMEOUT` (and the other known failure codes) through `resolveAuthFailure`; assert the returned auth state, error key, notice key, and offline flag, and render the localized timeout message in EN and ES (FR-4, FR-23, EC-18).
  - Resolve a stubbed exchange, render the authenticated `Header`, and assert with `performance.now()` that the application-side render completes under 2000 ms, documenting that real provider latency is excluded (NFR-2, EC-17).
  - No DOM emulation, IPC bridge, network call, real timer, or session file in any assertion.
- **`tests/unit/oauth-retry.test.ts`**:
  - Inject two failing `http.createServer` bindings followed by a successful one, then three failures; assert the listener starts on the third attempt without an error and that total failure makes exactly three attempts with the descriptive message (EC-4, EC-16).
  - The Main-process module stays in the Node TypeScript project; the renderer `.tsx` suite never imports it.
- **`tests/unit/sign-in-admission.test.tsx`**:
  - Render `WelcomeScreen` idle (enabled) and while the flow is in flight (`disabled` prop); assert the sign-in button has no disabled attribute in the first case and the disabled attribute in the second (FR-1, FR-24, EC-20).
  - Evaluate `canStartSignIn` for idle, disabled, and in-flight combinations; assert the first activation is admitted and a second in-flight activation is rejected (EC-20, EC-21).
  - Evaluate `resolveSignInPrecheck(true)` $\rightarrow$ `null`, and `resolveSignInPrecheck(false)` $\rightarrow$ offline state plus `error_no_internet`; render that key in EN and ES to confirm the localized no-internet message (EC-2, EC-22).
  - Measure the full application-side chain with a stubbed token response: resolution → authenticated state → authenticated `Header` render, asserting `performance.now()` stays under 2000 ms and documenting that provider latency and consent-screen time are excluded (NFR-2, NFR-6, EC-23).

### 6.2 Integration Tests
- **`tests/integration/auth-flow.test.ts`**:
  - Simulate complete loopback server launch, incoming authorization code, token exchange, and credential persistence.
  - Test cancellation via cancel button and timeout abort after 60 seconds.
  - Token response granting only email/profile $\rightarrow$ result `DRIVE_SCOPE_MISSING`, no `auth_session.enc` written, welcome state preserved.
  - Recorded session whose scopes lack Drive $\rightarrow$ purged at startup with `DRIVE_SCOPE_MISSING` and no Drive API call attempted.
  - Legacy session without recorded scopes plus probe 403 `insufficientPermissions` $\rightarrow$ purged with `DRIVE_SCOPE_MISSING`.
  - Legacy session without recorded scopes plus successful probe $\rightarrow$ restored as authenticated with `scopes` backfilled on disk.
  - Legacy session plus probe network error $\rightarrow$ credentials preserved and offline state returned (never purged).

---

## 7. Traceability Matrix & Story Dependencies

### 7.1 Requirement to Component Traceability

| User Story | Requirements | Main Implementation | UI Components | Automated Tests |
| :--- | :--- | :--- | :--- | :--- |
| **US-1** | `FR-1`, `FR-5`, `NFR-1`, `NFR-2`, `NFR-3`, `EC-6` | `oauth-server.ts`, `google-client.ts`, `token-storage.ts`, `auth-ipc.ts` | `WelcomeScreen.tsx` | `tests/unit/oauth-server.test.ts`, `tests/unit/token-storage.test.ts` |
| **US-2** | `FR-2`, `FR-3`, `FR-4`, `EC-1`, `EC-4` | `oauth-server.ts`, `auth-ipc.ts` | `AwaitingAuthModal.tsx` | `tests/unit/oauth-server.test.ts` |
| **US-3** | `FR-6`, `FR-7`, `FR-8`, `EC-2`, `EC-5` | `token-storage.ts`, `auth-ipc.ts`, `error-evaluator.ts` | `WelcomeScreen.tsx` (offline banner) | `tests/unit/error-evaluator.test.ts`, `tests/integration/auth-flow.test.ts` |
| **US-4** | `FR-9`, `FR-10`, `FR-11`, `EC-3` | `storage-ipc.ts`, `google-client.ts`, `quota-formatter.ts` | `Header.tsx`, `QuotaBar.tsx` (skeleton & fallback) | `tests/unit/quota-formatter.test.ts` |
| **US-5** | `FR-12`, `FR-13`, `FR-14` | `token-storage.ts`, `auth-ipc.ts` | `DisconnectModal.tsx`, `Header.tsx` | `tests/integration/auth-flow.test.ts` |
| **US-6** | `FR-15` | `translations.ts` | `LanguageToggle.tsx`, All Views | `tests/unit/translations.test.ts` |
| **US-7** | `FR-16`, `FR-17`, `FR-18`, `FR-19`, `FR-20`, `EC-7`, `EC-8`, `EC-9`, `EC-10` | `session-scope.ts`, `google-client.ts`, `token-storage.ts`, `auth-ipc.ts`, `shared/types.ts` | `WelcomeScreen.tsx` (Drive-access banner), `shared/i18n/translations.ts` | `tests/unit/session-scope.test.ts`, `tests/integration/auth-flow.test.ts` |
| **US-8** | `FR-21`, `FR-22`, `NFR-4`, `EC-11`, `EC-12`, `EC-13`, `EC-14` | `vitest.config.ts` (test include) | `WelcomeScreen.tsx`, `QuotaBar.tsx`, `AwaitingAuthModal.tsx`, `shared/i18n/translations.ts` | `tests/unit/auth-ui-verification.test.tsx` |
| **US-9** | `FR-4`, `FR-10`, `FR-15`, `FR-21`, `FR-23`, `NFR-2`, `NFR-5`, `EC-4`, `EC-15`, `EC-16`, `EC-17`, `EC-18`, `EC-19` | `auth-notices.ts`, `shell-state.ts`, `oauth-server.ts` (retry) | `Header.tsx`, `LanguageToggle.tsx`, `App.tsx` | `tests/unit/auth-behavior-verification.test.tsx`, `tests/unit/oauth-retry.test.ts` |
| **US-10** | `FR-1`, `FR-24`, `NFR-2`, `NFR-6`, `EC-2`, `EC-20`, `EC-21`, `EC-22`, `EC-23` | `auth-notices.ts` (precheck), `shell-state.ts` (admission) | `WelcomeScreen.tsx`, `App.tsx` | `tests/unit/sign-in-admission.test.tsx` |

### 7.2 Inter-Story Dependencies
These dependencies directly govern the order of implementation in `tasks.md`:

```mermaid
flowchart TD
    US6["US-6: Bilingual Localization (EN/ES)<br/><i>Depends on: None</i>"]
    US1["US-1: Single-click Google Sign-In<br/><i>Depends on: None</i>"]
    US2["US-2: Waiting State, Cancel & 60s Timeout<br/><i>Depends on: US-1</i>"]
    US3["US-3: Silent Startup Restoration & Offline Handling<br/><i>Depends on: US-1</i>"]
    US4["US-4: Display Email, Quota Bar & Skeleton<br/><i>Depends on: US-1, US-3</i>"]
    US5["US-5: Disconnection & Confirmation Modal<br/><i>Depends on: US-1, US-3</i>"]
    US7["US-7: Drive Access Verification<br/><i>Depends on: US-1, US-3</i>"]
    US8["US-8: Automated Auth UI Verification<br/><i>Depends on: US-2, US-4, US-7</i>"]
    US9["US-9: Extended Auth Behavior Verification<br/><i>Depends on: US-1, US-2, US-4, US-6, US-8</i>"]
    US10["US-10: Pre-Sign-In &amp; Responsiveness Verification<br/><i>Depends on: US-1, US-2, US-8, US-9</i>"]

    US1 --> US2
    US1 --> US3
    US3 --> US4
    US3 --> US5
    US1 --> US7
    US3 --> US7
    US2 --> US8
    US4 --> US8
    US7 --> US8
    US1 --> US9
    US2 --> US9
    US4 --> US9
    US6 --> US9
    US8 --> US9
    US1 --> US10
    US2 --> US10
    US8 --> US10
    US9 --> US10
```

- **US-1**: Foundation story. Implements base project tooling, IPC bridges, Google OAuth2 client, dynamic loopback receiver, and encrypted token storage.
- **US-2**: Depends on **US-1**. Builds on the loopback server to add explicit manual cancellation, 60-second abort timer, port retry resilience, and the waiting UI modal.
- **US-3**: Depends on **US-1**. Adds background startup check, distinguishing revoked credentials (purge) from temporary network failures (non-destructive offline state).
- **US-4**: Depends on **US-1** and **US-3**. Implements storage quota querying from Google Drive, quota formatting, skeleton loader, and fallback display.
- **US-5**: Depends on **US-1** and **US-3**. Implements confirmation modal, credential purging from disk, and session termination.
- **US-6**: Transversal story (independent). Implements translation dictionary (EN/ES) and language toggle switch across all views and modals.
- **US-7**: Depends on **US-1** (token exchange) and **US-3** (session restoration). Adds granted-scope parsing, fail-closed Drive scope enforcement at sign-in, recorded scopes on the session file, and the one-time Drive probe that self-heals or purges legacy sessions.
- **US-8**: Depends on **US-2** (waiting modal), **US-4** (quota states), and **US-7** (Drive-access notice). Adds static component tests that fail when a covered state stops rendering or stops being localized, using the already-installed `react-dom/server` with no new dependency, no DOM emulation, and no CI change.
- **US-9**: Depends on **US-1** (loopback retry), **US-2** (timeout), **US-4** (header email), **US-6** (language toggle), and **US-8** (test harness). Extracts the failure-to-message rules into `shared/auth-notices.ts` and the language preference into pure shell-state helpers, then adds deterministic tests for the connected email, language activation and persistence, the localized timeout message, the three-attempt port retry, and the application-side authenticated render under the 2-second bound, with no new dependency and no DOM emulation.
- **US-10**: Depends on **US-1** (sign-in flow), **US-2** (waiting state), **US-8** (test harness), and **US-9** (failure mapping). Extracts the pre-sign-in admission predicate and the click-time connectivity precheck into pure shared helpers, then asserts the disabled rendering, duplicate-click rejection, localized offline message, and the full application-side chain under the redefined NFR-2 bound, with no new dependency and no visual tooling.
