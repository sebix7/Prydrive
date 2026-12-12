import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TokenStorage } from '../../src/main/core/token-storage';
import type { AuthSessionData } from '../../src/shared/types';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const testDir = path.join(os.tmpdir(), 'prydrive_token_storage_test');

// Mock electron safeStorage and app
vi.mock('electron', () => {
  return {
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (plainText: string) => {
        // Obfuscate / encrypt so plaintext substrings are not present
        const reversedHex = Buffer.from(plainText, 'utf-8').toString('hex').split('').reverse().join('');
        return Buffer.from(`enc:${reversedHex}`, 'utf-8');
      },
      decryptString: (cipherText: Buffer) => {
        const str = cipherText.toString('utf-8');
        if (!str.startsWith('enc:')) {
          throw new Error('Decryption failed: corrupted data');
        }
        const hex = str.replace('enc:', '').split('').reverse().join('');
        return Buffer.from(hex, 'hex').toString('utf-8');
      }
    },
    app: {
      getPath: () => testDir
    }
  };
});

describe('TokenStorage (safeStorage Native Encryption)', () => {
  let tokenStorage: TokenStorage;

  beforeEach(() => {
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
  });

  it('should encrypt and persist session credentials to disk', async () => {
    const sessionData: AuthSessionData = {
      refreshToken: 'mock_refresh_token_xyz',
      email: 'test@example.com',
      displayName: 'Test User',
      savedAt: Date.now()
    };

    await tokenStorage.saveSession(sessionData);

    const sessionFilePath = path.join(testDir, 'auth_session.enc');
    expect(fs.existsSync(sessionFilePath)).toBe(true);

    const rawFileContent = fs.readFileSync(sessionFilePath);
    // Raw file must be encrypted and not contain plain-text refresh token
    expect(rawFileContent.includes(Buffer.from('mock_refresh_token_xyz'))).toBe(false);

    const retrievedSession = await tokenStorage.loadSession();
    expect(retrievedSession).not.toBeNull();
    expect(retrievedSession?.refreshToken).toBe('mock_refresh_token_xyz');
    expect(retrievedSession?.email).toBe('test@example.com');
  });

  it('should return null when no session file exists', async () => {
    const session = await tokenStorage.loadSession();
    expect(session).toBeNull();
  });

  it('should purge session file cleanly on wipeSession', async () => {
    const sessionData: AuthSessionData = {
      refreshToken: 'mock_refresh_token_xyz',
      email: 'test@example.com',
      savedAt: Date.now()
    };

    await tokenStorage.saveSession(sessionData);
    expect(await tokenStorage.hasSession()).toBe(true);

    await tokenStorage.wipeSession();
    expect(await tokenStorage.hasSession()).toBe(false);
    expect(await tokenStorage.loadSession()).toBeNull();
  });

  it('should persist granted scopes with the session (Spec 001 US-7 / T7 / FR-16)', async () => {
    await tokenStorage.saveSession({
      refreshToken: 'mock_refresh_token_with_scopes',
      email: 'test@example.com',
      savedAt: Date.now(),
      scopes: [
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/userinfo.email'
      ]
    });

    const session = await tokenStorage.loadSession();
    expect(session?.scopes).toEqual([
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/userinfo.email'
    ]);
  });

  it('should drop malformed scope data so the session is validated as legacy (FR-19)', async () => {
    const { safeStorage } = await import('electron');
    const malformed = JSON.stringify({
      refreshToken: 'mock_legacy_token',
      email: 'test@example.com',
      savedAt: Date.now(),
      scopes: 'not-an-array'
    });
    fs.writeFileSync(
      path.join(testDir, 'auth_session.enc'),
      safeStorage.encryptString(malformed)
    );

    const session = await tokenStorage.loadSession();
    expect(session).not.toBeNull();
    expect(session?.refreshToken).toBe('mock_legacy_token');
    expect(session?.scopes).toBeUndefined();
  });

  it('should handle corrupted session file by returning null and cleaning up', async () => {
    const sessionFilePath = path.join(testDir, 'auth_session.enc');
    fs.writeFileSync(sessionFilePath, Buffer.from('corrupted_garbage_bytes'));

    const session = await tokenStorage.loadSession();
    expect(session).toBeNull();
    // Corrupted file should be purged
    expect(fs.existsSync(sessionFilePath)).toBe(false);
  });
});
