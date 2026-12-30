import { describe, expect, it } from 'vitest';

import {
  assertProxySecret,
  assertRateLimitConfig,
  normalizeIp,
  parseTrustedProxies,
  resolveClientIp,
} from './client-ip.js';

const secret = 'test-only-internal-proxy-secret-0123456789';

const request = (headers: Record<string, string> = {}, ip = '10.0.0.5') => ({
  ip,
  headers,
});

const fromNext = (clientIp: string, presented = secret) =>
  request({
    'x-iotnext-proxy-secret': presented,
    'x-iotnext-client-ip': clientIp,
  });

describe('client IP', () => {
  it('normalizes IPv4, IPv6 and IPv4-mapped addresses', () => {
    expect(normalizeIp(' 203.0.113.7 ')).toBe('203.0.113.7');
    expect(normalizeIp('203.0.113.7:5123')).toBe('203.0.113.7');
    expect(normalizeIp('2001:0DB8:0000::0001')).toBe('2001:db8::1');
    expect(normalizeIp('[2001:db8::1]:443')).toBe('2001:db8::1');
    expect(normalizeIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(normalizeIp('::FFFF:cb00:7107')).toBe('203.0.113.7');
  });

  it('rejects empty, invalid and multi-value input', () => {
    for (const value of ['', 'unknown', '999.1.1.1', '1.1.1.1, 2.2.2.2']) {
      expect(normalizeIp(value)).toBe(null);
    }

    expect(normalizeIp(undefined)).toBe(null);
    expect(normalizeIp(['203.0.113.7'])).toBe(null);
  });

  it('accepts the internal header only with the right secret', () => {
    expect(resolveClientIp(fromNext('203.0.113.7'), secret)).toBe(
      '203.0.113.7',
    );
    expect(resolveClientIp(fromNext('203.0.113.7', 'wrong'), secret)).toBe(
      '10.0.0.5',
    );
    expect(resolveClientIp(fromNext('203.0.113.7'), undefined)).toBe(
      '10.0.0.5',
    );
    expect(resolveClientIp(fromNext('garbage'), secret)).toBe('10.0.0.5');
  });

  it('never reads X-Forwarded-For or X-Real-IP itself', () => {
    const spoofed = request({
      'x-forwarded-for': '198.51.100.1',
      'x-real-ip': '198.51.100.2',
    });

    expect(resolveClientIp(spoofed, secret)).toBe('10.0.0.5');
  });

  it('parses an explicit list of trusted proxies', () => {
    expect(parseTrustedProxies(undefined)).toBe(false);
    expect(parseTrustedProxies(' ')).toBe(false);
    expect(parseTrustedProxies('loopback, 10.1.0.0/16')).toEqual([
      'loopback',
      '10.1.0.0/16',
    ]);

    for (const value of ['true', '1', '*', '0.0.0.0/0', '::/0', '10.0.0.0/99']) {
      expect(() => parseTrustedProxies(value)).toThrow();
    }
  });

  it('requires the secret at startup outside development and test', () => {
    for (const NODE_ENV of ['production', 'staging', '', undefined]) {
      expect(() => assertRateLimitConfig({ NODE_ENV })).toThrow();
      expect(() =>
        assertRateLimitConfig({ NODE_ENV, INTERNAL_PROXY_SECRET: 'short' }),
      ).toThrow();
      expect(
        assertRateLimitConfig({ NODE_ENV, INTERNAL_PROXY_SECRET: secret })
          .trustedProxies,
      ).toBe(false);
    }

    for (const NODE_ENV of ['development', 'test']) {
      expect(assertRateLimitConfig({ NODE_ENV }).trustedProxies).toBe(false);
    }
  });

  it('refuses a weak shared secret', () => {
    expect(assertProxySecret('')).toBe(false);
    expect(assertProxySecret(secret)).toBe(true);
    expect(() => assertProxySecret('short')).toThrow();
  });
});
