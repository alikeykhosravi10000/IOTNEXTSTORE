import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { createHash, createHmac, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

// Runs only against a disposable SQL Server database with all migrations
// applied. Without TEST_DATABASE_URL the whole suite is skipped.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();

const SECRET = 'test-only-jwt-access-secret-not-for-production';

const hashOf = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const successorOf = (token: string) =>
  createHmac('sha512', SECRET)
    .update(`refresh-rotation:${token}`)
    .digest('base64url');

describe.skipIf(!databaseUrl)('AuthService refresh on a real database', () => {
  // Two clients with their own connection pools, like two API instances
  let first: PrismaService;
  let second: PrismaService;
  let userId: string;
  let token: string;

  const serviceFor = (prisma: unknown) =>
    new AuthService(
      prisma as PrismaService,
      { signAsync: async () => 'access-token' } as unknown as JwtService,
      {
        get: () => 7,
        getOrThrow: () => SECRET,
      } as unknown as ConfigService,
    );

  // Holds the first read of both requests until both have read the token as
  // unused, so that the two transactions really compete for the same row.
  const barrier = () => {
    let waiting = 2;
    let release: () => void = () => undefined;
    const open = new Promise<void>((resolve) => (release = resolve));

    return async () => {
      waiting -= 1;
      if (waiting === 0) release();
      await open;
    };
  };

  const withBarrier = (
    client: PrismaService,
    arrive: () => Promise<void>,
  ) => {
    let held = false;

    return {
      refreshToken: {
        findUnique: async (args: never) => {
          const row = await client.refreshToken.findUnique(args);

          if (!held) {
            held = true;
            await arrive();
          }

          return row;
        },
      },
      $transaction: client.$transaction.bind(client),
    };
  };

  const tokensOfUser = () =>
    first.refreshToken.findMany({ where: { userId } });

  beforeAll(async () => {
    // This suite writes rows, so refuse anything that is not clearly a test DB
    if (!/(database|initial catalog)=[^;]*test/i.test(databaseUrl!)) {
      throw new Error(
        'TEST_DATABASE_URL must name a database containing "test"',
      );
    }

    const { PrismaMssql } = await import('@prisma/adapter-mssql');
    const { PrismaClient } = await import('../generated/prisma/client.js');

    const connect = () =>
      new PrismaClient({
        adapter: new PrismaMssql(databaseUrl!),
      }) as unknown as PrismaService;

    first = connect();
    second = connect();

    const role = await first.role.upsert({
      where: { code: 'CUSTOMER' },
      update: {},
      create: { code: 'CUSTOMER', name: 'Customer' },
    });

    const user = await first.user.create({
      data: {
        email: `refresh-${randomUUID()}@test.invalid`,
        passwordHash: 'not-a-usable-hash',
        userRoles: { create: { roleId: role.id } },
      },
    });

    userId = user.id;
  });

  beforeEach(async () => {
    await first.refreshToken.deleteMany({ where: { userId } });

    token = randomUUID();

    await first.refreshToken.create({
      data: {
        userId,
        tokenHash: hashOf(token),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
  });

  afterAll(async () => {
    if (userId) {
      await first.refreshToken.deleteMany({ where: { userId } });
      await first.userRole.deleteMany({ where: { userId } });
      await first.user.delete({ where: { id: userId } });
    }

    await first?.$disconnect();
    await second?.$disconnect();
  });

  it('rotates once when two requests race for the same token', async () => {
    const arrive = barrier();

    const [left, right] = await Promise.all([
      serviceFor(withBarrier(first, arrive)).refresh(token),
      serviceFor(withBarrier(second, arrive)).refresh(token),
    ]);

    expect(left.refreshToken).toBe(successorOf(token));
    expect(right.refreshToken).toBe(successorOf(token));

    const rows = await tokensOfUser();
    const active = rows.filter((row) => !row.revokedAt);

    expect(rows).toHaveLength(2);
    expect(active).toHaveLength(1);
    expect(active[0].tokenHash).toBe(hashOf(successorOf(token)));
  });

  it('rolls the revocation back when storing the successor fails', async () => {
    // Occupy the successor hash so that the insert hits the unique constraint
    await first.refreshToken.create({
      data: {
        userId,
        tokenHash: hashOf(successorOf(token)),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const failure = await serviceFor(first)
      .refresh(token)
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(failure).toMatchObject({ code: 'P2002' });
    expect(failure).not.toBeInstanceOf(UnauthorizedException);

    const original = await first.refreshToken.findUnique({
      where: { tokenHash: hashOf(token) },
    });

    expect(original?.revokedAt).toBeNull();
  });
});
