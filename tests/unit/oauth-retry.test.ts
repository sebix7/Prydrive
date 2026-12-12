import { describe, it, expect, vi, afterEach } from 'vitest';
import http from 'http';
import { EventEmitter } from 'events';
import { OAuthServer } from '../../src/main/core/oauth-server';

/**
 * Loopback bind retry verification (Spec 001 US-9 / T9 / EC-4, EC-16).
 *
 * `http.createServer` is stubbed with a minimal server double so bind
 * failures are injected deterministically: no real port is occupied and no
 * socket is opened.
 */

afterEach(() => {
  vi.restoreAllMocks();
});

function createFakeLoopbackServer(failOnBind: boolean): http.Server {
  const emitter = new EventEmitter();

  const fake = {
    listen: (_port: number, _host: string, callback: () => void): void => {
      if (failOnBind) {
        queueMicrotask(() => emitter.emit('error', new Error('EADDRINUSE: address already in use')));
      } else {
        queueMicrotask(callback);
      }
    },
    on: (event: string, listener: (error: Error) => void): void => {
      emitter.on(event, listener);
    },
    address: (): { port: number } => ({ port: 45678 }),
    close: (callback?: () => void): void => {
      callback?.();
    }
  };

  return fake as unknown as http.Server;
}

describe('Loopback port binding retries (Spec 001 US-9 / EC-4, EC-16)', () => {
  it('should start on the third attempt when the first two bindings fail', async () => {
    const createServer = vi.spyOn(http, 'createServer');
    createServer.mockImplementationOnce(() => createFakeLoopbackServer(true));
    createServer.mockImplementationOnce(() => createFakeLoopbackServer(true));
    createServer.mockImplementationOnce(() => createFakeLoopbackServer(false));

    const server = new OAuthServer();
    const result = await server.start('client-id', 3);

    expect(createServer).toHaveBeenCalledTimes(3);
    expect(result.port).toBe(45678);
    expect(result.authUrl).toContain('127.0.0.1%3A45678');

    await server.stop();
  });

  it('should make exactly three attempts and report the descriptive error when all bindings fail', async () => {
    const createServer = vi.spyOn(http, 'createServer');
    createServer.mockImplementation(() => createFakeLoopbackServer(true));

    const server = new OAuthServer();

    await expect(server.start('client-id', 3)).rejects.toThrow(
      'Failed to bind loopback server after 3 attempts'
    );
    expect(createServer).toHaveBeenCalledTimes(3);
  });
});
