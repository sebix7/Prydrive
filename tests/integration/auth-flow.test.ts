import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AuthIpcController } from '../../src/main/ipc/auth-ipc';
import { TokenStorage } from '../../src/main/core/token-storage';
import { GoogleAuthClient } from '../../src/main/core/google-client';
import { IPC_CHANNELS } from '../../src/shared/ipc-channels';
import { DRIVE_SCOPE } from '../../src/main/core/session-scope';
import type { IpcResult, UserProfile } from '../../src/shared/types';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import http from 'http';
import dns from 'dns';

// In-memory mock for ipcMain
type IpcHandler = (...args: unknown[]) => Promise<unknown>;
const registeredHandlers = new Map<string, IpcHandler>();

const testDir = path.join(os.tmpdir(), 'prydrive_auth_flow_test');

vi.mock('electron', () => {
  return {
    ipcMain: {
      handle: (channel: string, handler: IpcHandler) => {
        registeredHandlers.set(channel, handler);
      }
    },
    shell: {
      openExternal: vi.fn().mockResolvedValue(undefined)
    },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (str: string) => Buffer.from(`enc:${Buffer.from(str).toString('hex')}`, 'utf-8'),
      decryptString: (buf: Buffer) => {
        const hex = buf.toString('utf-8').replace('enc:', '');
        return Buffer.from(hex, 'hex').toString('utf-8');
      }
    },
    app: {
      getPath: () => testDir
    }
  };
});

describe('Auth Flow Integration (US-1 / T1)', () => {
  let tokenStorage: TokenStorage;
  let googleClient: GoogleAuthClient;
  let authController: AuthIpcController;
  let isNetworkOnline = true;

  beforeEach(() => {
    registeredHandlers.clear();
    isNetworkOnline = true;
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    } else {
      for (const file of fs.readdirSync(testDir)) {
        try {
          fs.rmSync(path.join(testDir, file), { recursive: true, force: true });
        } catch {}
      }
    }

    tokenStorage = new TokenStorage(testDir);
    googleClient = new GoogleAuthClient('mock_client_id', 'mock_client_secret');

    // Mock token exchange and user profile
    vi.spyOn(googleClient, 'exchangeCodeForTokens').mockResolvedValue({
      refreshToken: 'mock_valid_refresh_token_789',
      accessToken: 'mock_access_token',
      scopes: [DRIVE_SCOPE, 'email']
    });
    vi.spyOn(googleClient, 'fetchUserProfile').mockResolvedValue({
      email: 'alex@example.com',
      displayName: 'Alex Smith'
    });
    // Legacy sessions (no recorded scopes) probe Drive; default to a Drive-capable token
    vi.spyOn(googleClient, 'probeDriveAccess').mockResolvedValue(undefined);

    authController = new AuthIpcController(
      tokenStorage,
      googleClient,
      async () => isNetworkOnline
    );
    authController.register();
  });

  afterEach(async () => {
    await tokenStorage.wipeSession();
    if (authController.isAwaiting()) {
      const cancelHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_CANCEL);
      if (cancelHandler) await cancelHandler();
    }
  });

  it('should complete single-click login with loopback exchange and encrypted storage', async () => {
    const initiateHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_INITIATE);
    expect(initiateHandler).toBeDefined();

    // Start initiate handler
    const loginPromise = initiateHandler!() as Promise<IpcResult<UserProfile>>;

    // Give server a moment to bind and obtain shell.openExternal call
    await new Promise((r) => setTimeout(r, 100));

    const { shell } = await import('electron');
    expect(shell.openExternal).toHaveBeenCalled();
    const openedUrl = (shell.openExternal as unknown as { mock: { calls: [string][] } }).mock.calls[0][0];

    // Extract dynamic port from opened auth URL redirect_uri
    const urlObj = new URL(openedUrl);
    const redirectUri = urlObj.searchParams.get('redirect_uri');
    expect(redirectUri).toBeDefined();
    const port = new URL(redirectUri!).port;

    // Simulate browser redirect with auth code
    await new Promise<void>((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/?code=mock_code_abc`, (res) => {
        expect(res.statusCode).toBe(200);
        resolve();
      }).on('error', reject);
    });

    const result = await loginPromise;
    expect(result.success).toBe(true);
    expect(result.data?.email).toBe('alex@example.com');

    // Verify token was saved and encrypted
    const saved = await tokenStorage.loadSession();
    expect(saved).not.toBeNull();
    expect(saved?.refreshToken).toBe('mock_valid_refresh_token_789');
    expect(saved?.email).toBe('alex@example.com');
    // Granted scopes are recorded with the session (FR-16)
    expect(saved?.scopes).toEqual([DRIVE_SCOPE, 'email']);
  });

  it('should reject a login whose granted scopes lack Drive access and persist nothing (FR-16, FR-17, EC-7)', async () => {
    const { shell } = await import('electron');
    vi.mocked(shell.openExternal).mockClear();

    vi.mocked(googleClient.exchangeCodeForTokens).mockResolvedValueOnce({
      refreshToken: 'mock_drive_less_token',
      accessToken: 'mock_access_token',
      scopes: ['openid', 'email', 'profile']
    });

    const initiateHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_INITIATE);
    const loginPromise = initiateHandler!() as Promise<IpcResult<UserProfile>>;

    await new Promise((r) => setTimeout(r, 100));

    const openedUrl = (shell.openExternal as unknown as { mock: { calls: [string][] } }).mock.calls[0][0];
    const redirectUri = new URL(openedUrl).searchParams.get('redirect_uri');
    const port = new URL(redirectUri!).port;

    await new Promise<void>((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/?code=mock_code_no_drive_scope`, (res) => {
        expect(res.statusCode).toBe(200);
        resolve();
      }).on('error', reject);
    });

    const result = await loginPromise;
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('DRIVE_SCOPE_MISSING');
    expect(result.data).toBeUndefined();

    // No session may be written and the profile must not even be requested (FR-17)
    expect(await tokenStorage.loadSession()).toBeNull();
    expect(googleClient.fetchUserProfile).not.toHaveBeenCalled();
    expect(authController.isAwaiting()).toBe(false);
  });

  it('should purge a stored session whose recorded scopes lack Drive without contacting Google (FR-18, EC-8)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_legacy_drive_less_token',
      email: 'alex@example.com',
      savedAt: Date.now(),
      scopes: ['openid', 'email', 'https://www.googleapis.com/auth/userinfo.profile']
    });
    vi.mocked(googleClient.probeDriveAccess).mockClear();
    vi.mocked(googleClient.fetchUserProfile).mockClear();

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('DRIVE_SCOPE_MISSING');
    expect(result.data).toBeUndefined();
    expect(googleClient.probeDriveAccess).not.toHaveBeenCalled();
    expect(googleClient.fetchUserProfile).not.toHaveBeenCalled();
    expect(await tokenStorage.loadSession()).toBeNull();
  });

  it('should purge a legacy session when the Drive probe reports insufficient permission (FR-19, FR-20, EC-9)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_legacy_token',
      email: 'alex@example.com',
      savedAt: Date.now()
    });
    vi.mocked(googleClient.probeDriveAccess).mockRejectedValueOnce(
      Object.assign(new Error('Insufficient Permission'), {
        code: 403,
        response: {
          status: 403,
          data: { error: { code: 403, message: 'Insufficient Permission', errors: [{ reason: 'insufficientPermissions' }] } }
        }
      })
    );

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('DRIVE_SCOPE_MISSING');
    expect(await tokenStorage.loadSession()).toBeNull();
  });

  it('should backfill recorded scopes on a legacy session whose probe succeeds (FR-19, FR-20, EC-9)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_legacy_valid_token',
      email: 'alex@example.com',
      displayName: 'Alex Smith',
      savedAt: Date.now()
    });

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;

    expect(result.success).toBe(true);
    expect(result.data?.state).toBe('authenticated');
    expect(googleClient.probeDriveAccess).toHaveBeenCalledTimes(1);

    const saved = await tokenStorage.loadSession();
    expect(saved?.scopes).toEqual([DRIVE_SCOPE]);
    expect(saved?.refreshToken).toBe('mock_legacy_valid_token');
  });

  it('should preserve a legacy session when the Drive probe fails for network reasons (FR-8, FR-20)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_legacy_offline_token',
      email: 'alex@example.com',
      savedAt: Date.now()
    });
    vi.mocked(googleClient.probeDriveAccess).mockRejectedValueOnce(
      Object.assign(new Error('getaddrinfo ENOTFOUND www.googleapis.com'), { code: 'ENOTFOUND' })
    );

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('NETWORK_OFFLINE');
    expect(await tokenStorage.loadSession()).not.toBeNull();
  });

  it('should prevent concurrent login initiations (EC-6 debounce protection)', async () => {
    const initiateHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_INITIATE);

    // First initiate
    const firstPromise = initiateHandler!() as Promise<IpcResult<UserProfile>>;

    // Give server a brief tick to start
    await new Promise((r) => setTimeout(r, 50));

    // Second initiate while first is awaiting
    const secondResult = (await initiateHandler!()) as IpcResult<UserProfile>;

    expect(secondResult.success).toBe(false);
    expect(secondResult.error?.code).toBe('ALREADY_IN_PROGRESS');

    // Clean up first promise by canceling
    const cancelHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_CANCEL);
    await cancelHandler!();
    const firstResult = await firstPromise;
    expect(firstResult.success).toBe(false);
  });

  it('should handle manual cancellation via AUTH_CANCEL cleanly (FR-3, US-2)', async () => {
    const initiateHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_INITIATE);
    const cancelHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_CANCEL);

    const loginPromise = initiateHandler!() as Promise<IpcResult<UserProfile>>;
    await new Promise((r) => setTimeout(r, 50));

    expect(authController.isAwaiting()).toBe(true);

    const cancelResult = (await cancelHandler!()) as IpcResult<void>;
    expect(cancelResult.success).toBe(true);

    const loginResult = await loginPromise;
    expect(loginResult.success).toBe(false);
    expect(loginResult.error?.code).toBe('AUTH_CANCELLED');
    expect(authController.isAwaiting()).toBe(false);
  });

  it('should silently restore session on startup when saved session is valid (FR-6, US-3)', async () => {
    // Save existing session to disk
    await tokenStorage.saveSession({
      refreshToken: 'mock_saved_token',
      email: 'alex@example.com',
      displayName: 'Alex Smith',
      savedAt: Date.now()
    });

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    expect(restoreHandler).toBeDefined();

    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;
    expect(result.success).toBe(true);
    expect(result.data?.state).toBe('authenticated');
    expect(result.data?.profile.email).toBe('alex@example.com');
  });

  it('should purge credentials and report revocation when provider returns invalid_grant (FR-7, US-3)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_revoked_token',
      email: 'alex@example.com',
      savedAt: Date.now()
    });

    // Make fetchUserProfile fail with invalid_grant
    vi.spyOn(googleClient, 'fetchUserProfile').mockRejectedValueOnce({
      message: 'invalid_grant: Token has been expired or revoked.',
      response: { status: 400 }
    });

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('TOKEN_REVOKED');

    // Confirm credentials were wiped from disk
    const saved = await tokenStorage.loadSession();
    expect(saved).toBeNull();
  });

  it('should preserve credentials and report offline state on network failure (FR-8, EC-5, US-3)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_valid_token',
      email: 'alex@example.com',
      savedAt: Date.now()
    });

    // Make fetchUserProfile fail with network offline error
    vi.spyOn(googleClient, 'fetchUserProfile').mockRejectedValueOnce({
      code: 'ENOTFOUND',
      message: 'getaddrinfo ENOTFOUND accounts.google.com'
    });

    const restoreHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_RESTORE_SESSION);
    const result = (await restoreHandler!()) as IpcResult<{ profile: UserProfile; state: string }>;

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('NETWORK_OFFLINE');
    expect(result.data?.profile?.email).toBe('alex@example.com');

    // Confirm credentials were NOT wiped from disk
    const saved = await tokenStorage.loadSession();
    expect(saved).not.toBeNull();
    expect(saved?.refreshToken).toBe('mock_valid_token');
  });

  it('should abort and NOT launch browser when offline prior to initiating login (EC-2)', async () => {
    isNetworkOnline = false;

    const { shell } = await import('electron');
    vi.mocked(shell.openExternal).mockClear();

    const initiateHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_INITIATE);
    const result = (await initiateHandler!()) as IpcResult<UserProfile>;

    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('NETWORK_OFFLINE');
    expect(shell.openExternal).not.toHaveBeenCalled();
    expect(authController.isAwaiting()).toBe(false);
  });

  it('should disconnect account and purge local session file from disk (FR-13, US-5)', async () => {
    // 1. Setup saved active session
    await tokenStorage.saveSession({
      refreshToken: 'mock_active_refresh_token',
      email: 'user@example.com',
      savedAt: Date.now()
    });
    expect(await tokenStorage.loadSession()).not.toBeNull();

    // 2. Call AUTH_DISCONNECT handler
    const disconnectHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_DISCONNECT);
    expect(disconnectHandler).toBeDefined();

    const result = (await disconnectHandler!()) as IpcResult<void>;
    expect(result.success).toBe(true);

    // 3. Verify session was purged
    const saved = await tokenStorage.loadSession();
    expect(saved).toBeNull();
  });

  it('should invoke injected onDisconnect callback to cancel downloads during AUTH_DISCONNECT and wire it in main/index.ts (Spec 012 US-10 / T10 / FR-15)', async () => {
    const onDisconnectSpy = vi.fn();
    registeredHandlers.clear();

    const controllerWithHook = new AuthIpcController(
      tokenStorage,
      googleClient,
      async () => isNetworkOnline,
      onDisconnectSpy
    );
    controllerWithHook.register();

    await tokenStorage.saveSession({
      refreshToken: 'mock_active_refresh_token',
      email: 'user@example.com',
      savedAt: Date.now()
    });

    const disconnectHandler = registeredHandlers.get(IPC_CHANNELS.AUTH_DISCONNECT);
    const result = (await disconnectHandler!()) as IpcResult<void>;

    expect(result.success).toBe(true);
    expect(onDisconnectSpy).toHaveBeenCalledTimes(1);
    expect(await tokenStorage.loadSession()).toBeNull();

    // Verify src/main/index.ts wires sharedDownloadQueue.cancelAllAndClear() into AuthIpcController
    const mainIndexSource = fs.readFileSync(
      path.resolve(__dirname, '../../src/main/index.ts'),
      'utf-8'
    );
    expect(mainIndexSource).toContain('cancelAllAndClear()');
  });
});
