import { ipcMain, shell } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc-channels';
import type { IpcResult, UserProfile, AuthState, AuthSessionData } from '../../shared/types';
import { OAuthServer } from '../core/oauth-server';
import { TokenStorage } from '../core/token-storage';
import { GoogleAuthClient } from '../core/google-client';
import { evaluateAuthError } from '../core/error-evaluator';
import { isNetworkAvailable } from '../core/network';
import { DRIVE_SCOPE, hasDriveScope, isInsufficientPermissionError } from '../core/session-scope';

const DRIVE_SCOPE_MISSING_MESSAGE =
  'Drive access was not granted. Sign in again and keep the Drive permission checked.';

export class AuthIpcController {
  private isAwaitingAuth = false;
  private currentOAuthServer: OAuthServer | null = null;
  private readonly tokenStorage: TokenStorage;
  private readonly googleClient: GoogleAuthClient;
  private readonly networkCheck: () => Promise<boolean>;
  private readonly onDisconnect?: () => void;

  constructor(
    tokenStorage?: TokenStorage,
    googleClient?: GoogleAuthClient,
    networkCheck?: () => Promise<boolean>,
    onDisconnect?: () => void
  ) {
    this.tokenStorage = tokenStorage || new TokenStorage();
    this.googleClient = googleClient || new GoogleAuthClient();
    this.networkCheck = networkCheck || isNetworkAvailable;
    this.onDisconnect = onDisconnect;
  }

  register(): void {
    ipcMain.handle(IPC_CHANNELS.AUTH_INITIATE, async (): Promise<IpcResult<UserProfile>> => {
      if (this.isAwaitingAuth) {
        return {
          success: false,
          error: {
            code: 'ALREADY_IN_PROGRESS',
            message: 'Authentication is already in progress'
          }
        };
      }

      // Verify real internet connectivity to Google before launching browser (EC-2)
      const hasConnection = await this.networkCheck();
      if (!hasConnection) {
        return {
          success: false,
          error: {
            code: 'NETWORK_OFFLINE',
            message: 'No internet connection. Please verify your network and retry.'
          }
        };
      }

      this.isAwaitingAuth = true;
      const oauthServer = new OAuthServer();
      this.currentOAuthServer = oauthServer;

      try {
        const { authUrl, port } = await oauthServer.start(this.googleClient.getClientId());
        const redirectUri = `http://127.0.0.1:${port}`;

        // Launch external browser
        await shell.openExternal(authUrl);

        // Wait for incoming callback
        const code = await oauthServer.waitForCode();
        await oauthServer.stop();
        this.currentOAuthServer = null;

        // Exchange code for tokens
        const { refreshToken, scopes } = await this.googleClient.exchangeCodeForTokens(code, redirectUri);

        // Google can grant fewer scopes than requested; a Drive-less session is useless (FR-16, FR-17)
        if (!hasDriveScope(scopes)) {
          this.googleClient.clearCachedClient();
          this.isAwaitingAuth = false;
          return {
            success: false,
            error: {
              code: 'DRIVE_SCOPE_MISSING',
              message: DRIVE_SCOPE_MISSING_MESSAGE
            }
          };
        }

        const profile = await this.googleClient.fetchUserProfile(refreshToken);

        // Encrypt and persist
        await this.tokenStorage.saveSession({
          refreshToken,
          email: profile.email,
          displayName: profile.displayName,
          savedAt: Date.now(),
          scopes
        });

        this.isAwaitingAuth = false;
        return {
          success: true,
          data: profile
        };
      } catch (err) {
        if (this.currentOAuthServer) {
          await this.currentOAuthServer.stop();
          this.currentOAuthServer = null;
        }
        this.isAwaitingAuth = false;

        const errMsg = (err as Error).message || '';
        let errorCode = 'AUTH_FAILED';
        if (errMsg.toLowerCase().includes('cancelled') || errMsg.toLowerCase().includes('denied')) {
          errorCode = 'AUTH_CANCELLED';
        } else if (errMsg.toLowerCase().includes('timed out')) {
          errorCode = 'AUTH_TIMEOUT';
        }

        return {
          success: false,
          error: {
            code: errorCode,
            message: errMsg || 'Authentication failed'
          }
        };
      }
    });

    ipcMain.handle(IPC_CHANNELS.AUTH_CANCEL, async (): Promise<IpcResult<void>> => {
      if (this.currentOAuthServer) {
        await this.currentOAuthServer.cancel();
        this.currentOAuthServer = null;
      }
      this.isAwaitingAuth = false;
      return { success: true };
    });

    ipcMain.handle(
      IPC_CHANNELS.AUTH_RESTORE_SESSION,
      async (): Promise<IpcResult<{ profile?: UserProfile; state: AuthState }>> => {
        let session: AuthSessionData | null = null;
        try {
          session = await this.tokenStorage.loadSession();
          if (!session) {
            return {
              success: true,
              data: { state: 'unauthenticated' }
            };
          }

          // Recorded scopes are authoritative: no Drive scope, no connected state (FR-18)
          if (Array.isArray(session.scopes) && !hasDriveScope(session.scopes)) {
            this.googleClient.clearCachedClient();
            await this.tokenStorage.wipeSession();
            return {
              success: false,
              error: {
                code: 'DRIVE_SCOPE_MISSING',
                message: DRIVE_SCOPE_MISSING_MESSAGE
              }
            };
          }

          // Pre-check network before calling Google API to avoid DNS hanging (EC-5)
          const hasConnection = await this.networkCheck();
          if (!hasConnection) {
            return {
              success: false,
              data: {
                state: 'offline',
                profile: {
                  email: session.email,
                  displayName: session.displayName
                }
              },
              error: {
                code: 'NETWORK_OFFLINE',
                message: 'Network offline: Unable to verify session with Google.'
              }
            };
          }

          // Sessions written before scope recording get one probe (FR-19, FR-20)
          if (!Array.isArray(session.scopes)) {
            try {
              await this.googleClient.probeDriveAccess(session.refreshToken);
            } catch (probeErr) {
              if (isInsufficientPermissionError(probeErr)) {
                this.googleClient.clearCachedClient();
                await this.tokenStorage.wipeSession();
                return {
                  success: false,
                  error: {
                    code: 'DRIVE_SCOPE_MISSING',
                    message: DRIVE_SCOPE_MISSING_MESSAGE
                  }
                };
              }
              // Network/unknown probe failures must never purge a session (FR-8)
              throw probeErr;
            }

            await this.tokenStorage.saveSession({
              ...session,
              scopes: [DRIVE_SCOPE]
            });
          }

          // Validate token by fetching user profile
          const profile = await this.googleClient.fetchUserProfile(session.refreshToken);

          return {
            success: true,
            data: {
              state: 'authenticated',
              profile
            }
          };
        } catch (err) {
          const evaluated = evaluateAuthError(err);

          if (evaluated.shouldPurgeCredentials) {
            this.googleClient.clearCachedClient();
            await this.tokenStorage.wipeSession();
          }

          const cachedProfile: UserProfile | undefined =
            session && evaluated.category === 'NETWORK_OFFLINE'
              ? {
                  email: session.email,
                  displayName: session.displayName
                }
              : undefined;

          return {
            success: false,
            data: cachedProfile ? { state: 'offline', profile: cachedProfile } : undefined,
            error: {
              code: evaluated.category,
              message: evaluated.message
            }
          };
        }
      }
    );

    ipcMain.handle(
      IPC_CHANNELS.AUTH_DISCONNECT,
      async (): Promise<IpcResult<void>> => {
        try {
          this.onDisconnect?.();
          this.googleClient.clearCachedClient();
          await this.tokenStorage.wipeSession();
          return { success: true };
        } catch (err) {
          return {
            success: false,
            error: {
              code: 'DISCONNECT_FAILED',
              message: (err as Error).message || 'Failed to wipe local session'
            }
          };
        }
      }
    );
  }

  isAwaiting(): boolean {
    return this.isAwaitingAuth;
  }
}
