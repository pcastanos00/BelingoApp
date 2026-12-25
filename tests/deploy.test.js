import { describe, it, expect } from 'vitest';
import { publicOrigin, isLoopbackHost } from '../server/origin.js';
import { createSocketRateLimiter } from '../server/rateLimit.js';

describe('public deployment', () => {
  it('uses an explicit HTTPS public origin', () => {
    const req = { protocol: 'http', get: () => 'localhost:5173' };
    expect(publicOrigin(req, 'https://belingo.example/path')).toBe('https://belingo.example');
  });

  it('detects the forwarded HTTPS origin and rejects local HTTP origins', () => {
    const req = (protocol, host) => ({ protocol, get: () => host });
    expect(publicOrigin(req('https', 'belingo.example'), '')).toBe('https://belingo.example');
    expect(publicOrigin(req('http', 'localhost:5173'), '')).toBeNull();
    expect(publicOrigin(req('http', '192.168.1.20:5173'), '')).toBeNull();
    expect(publicOrigin(req('https', 'evil.example/path'), '')).toBeNull();
  });

  it('does not publish loopback hostnames in QR links', () => {
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('belingo.example')).toBe(false);
  });

  it('rate-limits a socket action stream without blocking normal use', () => {
    const socket = { data: {} };
    const check = createSocketRateLimiter({ limit: 3, intervalMs: 60_000 })(socket);
    expect([check(), check(), check(), check()]).toEqual([true, true, true, false]);
  });
});
