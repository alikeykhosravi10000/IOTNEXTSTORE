import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { createHash } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import {
  AuthService,
  REFRESH_REUSE_GRACE_MS,
} from './auth.service.js';

type TokenRow = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
};

const hashOf = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('AuthService refresh sessions', () => {
  // In-memory stand-in for the RefreshToken table
  let rows: TokenRow[];
  let roles: string[];
  let isActive: boolean;

  const refreshToken = {
    findUnique: vi.fn(async ({ where }) => {
      const row = rows.find((item) => item.tokenHash === where.tokenHash);

      return row
        ? {
            ...row,
            user: {
              id: 'user-1',
              email: 'user@example.com',
              firstName: null,
              lastName: null,
              phone: null,
              isActive,
              userRoles: roles.map((code) => ({ role: { code } })),
            },
          }
        : null;
    }),
    updateMany: vi.fn(async ({ where, data }) => {
      const matches = rows.filter(
        (row) =>
          (where.id === undefined || row.id === where.id) &&
          (where.tokenHash === undefined ||
            row.tokenHash === where.tokenHash) &&
          row.revokedAt === null,
      );

      matches.forEach((row) => (row.revokedAt = data.revokedAt));

      return { count: matches.length };
    }),
    create: vi.fn(async ({ data }) => {
      rows.push({
        id: `token-${rows.length + 1}`,
        revokedAt: null,
        createdAt: new Date(),
        ...data,
      });
    }),
  };

  const prisma = {
    refreshToken,
    $transaction: vi.fn(
      async (work: (client: { refreshToken: typeof refreshToken }) => unknown) =>
        work({ refreshToken }),
    ),
  };

  const service = new AuthService(
    prisma as unknown as PrismaService,
    { signAsync: async () => 'access-token' } as unknown as JwtService,
    {
      get: () => 7,
      getOrThrow: () => 'test-only-jwt-access-secret-not-for-production',
    } as unknown as ConfigService,
  );

  const first = 'first-refresh-token';

  const activeRows = () => rows.filter((row) => !row.revokedAt);

  beforeEach(() => {
    vi.clearAllMocks();

    roles = ['SUPER_ADMIN'];
    isActive = true;
    rows = [
      {
        id: 'token-1',
        userId: 'user-1',
        tokenHash: hashOf(first),
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        createdAt: new Date(),
      },
    ];
  });

  it('rotates a valid refresh token for admins and customers', async () => {
    for (const role of ['SUPER_ADMIN', 'CUSTOMER']) {
      roles = [role];
      rows.splice(1);
      rows[0].revokedAt = null;

      const result = await service.refresh(first);

      expect(result.refreshToken === first).toBe(false);
      expect(activeRows().length).toBe(1);
      expect(activeRows()[0].tokenHash).toBe(hashOf(result.refreshToken));
    }
  });

  it('gives two parallel requests the same replacement', async () => {
    const [left, right] = await Promise.all([
      service.refresh(first),
      service.refresh(first),
    ]);

    expect(left.refreshToken).toBe(right.refreshToken);
    expect(rows.length).toBe(2);
    expect(activeRows().length).toBe(1);
  });

  it('accepts another tab that still has the old cookie', async () => {
    const winner = await service.refresh(first);
    const otherTab = await service.refresh(first);

    expect(otherTab.refreshToken).toBe(winner.refreshToken);
    expect(rows.length).toBe(2);
  });

  it('rejects the old token after the grace period', async () => {
    await service.refresh(first);
    rows[1].createdAt = new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1);

    await expect(service.refresh(first)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects unknown, expired and inactive sessions', async () => {
    await expect(service.refresh('unknown')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    isActive = false;
    await expect(service.refresh(first)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    isActive = true;
    rows[0].expiresAt = new Date(Date.now() - 1);
    await expect(service.refresh(first)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an account without a valid role', async () => {
    roles = [];

    await expect(service.refresh(first)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(rows[0].revokedAt).toBe(null);
  });

  it('does not revive a session after logout', async () => {
    const next = await service.refresh(first);
    await service.logout(next.refreshToken);

    await expect(service.refresh(first)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.refresh(next.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('also revokes the replacement when logout sends the old token', async () => {
    await service.refresh(first);
    await service.logout(first);

    expect(activeRows().length).toBe(0);
  });

  it('respects a revocation of all sessions', async () => {
    await service.refresh(first);
    rows.forEach((row) => (row.revokedAt = row.revokedAt ?? new Date()));

    await expect(service.refresh(first)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('does not report a database failure as an invalid token', async () => {
    const failure = new Error('database is down');
    refreshToken.findUnique.mockRejectedValueOnce(failure);

    await expect(service.refresh(first)).rejects.toBe(failure);
  });
});
