import { Controller, Get, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';

import request from 'supertest';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClientIpThrottlerGuard } from './client-ip-throttler.guard.js';
import { parseTrustedProxies } from './client-ip.js';

// Real Nest, Express, ThrottlerGuard and in-memory store. No database,
// Next.js server or reverse proxy is involved; their headers are sent by hand.
const secret = 'test-only-internal-proxy-secret-0123456789';
const LIMIT = 3;

@Controller()
class ProbeController {
  @Get('probe')
  probe() {
    return { ok: true };
  }

  @Post('auth/login')
  login() {
    return { ok: true };
  }
}

const fromNext = (ip: string) => ({
  'x-iotnext-proxy-secret': secret,
  'x-iotnext-client-ip': ip,
});

describe('rate limit identity', () => {
  let app: NestExpressApplication;

  async function start(trustedProxies?: string) {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: LIMIT }])],
      controllers: [ProbeController],
      providers: [{ provide: APP_GUARD, useClass: ClientIpThrottlerGuard }],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', parseTrustedProxies(trustedProxies));
    await app.init();
  }

  const probe = (headers: Record<string, string> = {}) =>
    request(app.getHttpServer()).get('/probe').set(headers);

  const statuses = async (headersList: Array<Record<string, string>>) => {
    const result: number[] = [];

    for (const headers of headersList) {
      result.push((await probe(headers)).status);
    }

    return result;
  };

  const times = <T>(count: number, make: (index: number) => T) =>
    Array.from({ length: count }, (_, index) => make(index));

  beforeEach(() => {
    vi.stubEnv('INTERNAL_PROXY_SECRET', secret);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  it('gives two users of the Next.js server separate quotas', async () => {
    await start();
    const first = fromNext('203.0.113.1');

    expect(await statuses(times(4, () => first))).toEqual([200, 200, 200, 429]);
    expect((await probe(fromNext('203.0.113.2'))).status).toBe(200);

    const blocked = await probe(first);

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts parallel requests of one address together', async () => {
    await start();

    const results = await Promise.all(
      times(10, () => probe(fromNext('2001:db8::1'))),
    );

    expect(results.filter((item) => item.status === 200)).toHaveLength(LIMIT);
  });

  it('counts every spelling of an address as one client', async () => {
    await start();

    expect(
      await statuses(
        [
          '198.51.100.9',
          '::ffff:198.51.100.9',
          '198.51.100.9:4000',
          '::FFFF:c633:6409',
        ].map(fromNext),
      ),
    ).toEqual([200, 200, 200, 429]);
  });

  it('cannot be bypassed by direct requests with forged headers', async () => {
    await start();

    expect(
      await statuses(
        times(4, (index) => ({
          'x-forwarded-for': `198.51.100.${index}`,
          'x-real-ip': `198.51.100.${index}`,
          'x-iotnext-client-ip': `198.51.100.${index}`,
          'x-iotnext-proxy-secret': index % 2 ? 'wrong' : '',
        })),
      ),
    ).toEqual([200, 200, 200, 429]);
  });

  it('ignores X-Forwarded-For from a proxy that is not listed', async () => {
    await start('10.9.9.9');

    expect(
      await statuses(
        times(4, (index) => ({ 'x-forwarded-for': `198.51.100.${index}` })),
      ),
    ).toEqual([200, 200, 200, 429]);
  });

  it('takes the client from a chain of trusted proxies', async () => {
    await start('loopback, 10.0.0.0/8');

    const chain = (spoofed: string, client: string) => ({
      'x-forwarded-for': `${spoofed}, ${client}, 10.0.0.2`,
    });

    expect(
      await statuses(
        times(4, (index) => chain(`192.0.2.${index}`, '203.0.113.5')),
      ),
    ).toEqual([200, 200, 200, 429]);
    expect((await probe(chain('192.0.2.1', '203.0.113.6'))).status).toBe(200);
  });

  it('falls back to the peer address for unusable values', async () => {
    await start('loopback');

    expect(
      await statuses([
        { 'x-forwarded-for': 'garbage' },
        { 'x-forwarded-for': '' },
        fromNext('not-an-ip'),
        fromNext('203.0.113.1, 203.0.113.2'),
      ]),
    ).toEqual([200, 200, 200, 429]);
  });

  it('keeps a separate counter for each route, as before', async () => {
    await start();
    const user = fromNext('203.0.113.3');

    await statuses(times(4, () => user));

    await request(app.getHttpServer())
      .post('/auth/login')
      .set(user)
      .expect(201);
  });
});
