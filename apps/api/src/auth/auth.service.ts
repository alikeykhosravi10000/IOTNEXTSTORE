import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  createHash,
  createHmac,
  randomBytes,
} from 'node:crypto';
import { compare } from 'bcryptjs';

import { PrismaService } from '../prisma/prisma.service.js';
import { ADMIN_ROLE_CODES } from './auth.constants.js';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface.js';

// A rotated refresh token is still accepted this long, so that parallel
// requests sharing one cookie all receive the same replacement.
export const REFRESH_REUSE_GRACE_MS = 30_000;

// Upper bound for following a rotation chain on logout
const LOGOUT_CHAIN_LIMIT = 20;

@Injectable()
export class AuthService {
  private readonly refreshDays: number;
  private readonly rotationSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    config: ConfigService,
  ) {
    this.refreshDays = Number(
      config.get('REFRESH_TOKEN_DAYS') ?? 7,
    );

    if (
      !Number.isInteger(this.refreshDays) ||
      this.refreshDays < 1 ||
      this.refreshDays > 30
    ) {
      throw new Error(
        'REFRESH_TOKEN_DAYS must be between 1 and 30',
      );
    }

    this.rotationSecret = config.getOrThrow<string>(
      'JWT_ACCESS_SECRET',
    );
  }

  private hashToken(token: string): string {
    return createHash('sha256')
      .update(token)
      .digest('hex');
  }

  private createRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  // The replacement is derived from the old token, so it can be returned
  // again without ever storing a raw token. Without the secret it cannot
  // be predicted.
  private nextRefreshToken(token: string): string {
    return createHmac('sha512', this.rotationSecret)
      .update(`refresh-rotation:${token}`)
      .digest('base64url');
  }

  private getUserData(user: {
    id: string;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    userRoles: Array<{
      role: {
        code: string;
      };
    }>;
  }): AuthenticatedUser {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      roles: user.userRoles.map(
        (item) => item.role.code,
      ),
    };
  }

  private async createAccessToken(
    user: AuthenticatedUser,
  ): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
    });
  }

  private async createSession(user: {
    id: string;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    userRoles: Array<{
      role: {
        code: string;
      };
    }>;
  }) {
    const userData = this.getUserData(user);

    // Sign access token before persisting the refresh token.
    const accessToken =
      await this.createAccessToken(userData);

    const refreshToken = this.createRefreshToken();

    const expiresAt = new Date(
      Date.now() +
      this.refreshDays * 24 * 60 * 60 * 1000,
    );

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: userData,
      expiresIn: 600,
      tokenType: 'Bearer' as const,
    };
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
      include: {
        userRoles: {
          include: {
            role: true,
          },
        },
      },
    });

    if (!user || !user.isActive || !user.email) {
      throw new UnauthorizedException(
        'Invalid email or password',
      );
    }

    const passwordIsValid = await compare(
      password,
      user.passwordHash,
    );

    if (!passwordIsValid) {
      throw new UnauthorizedException(
        'Invalid email or password',
      );
    }

    const hasAdminRole = user.userRoles.some(
      (item) =>
        (ADMIN_ROLE_CODES as readonly string[]).includes(
          item.role.code,
        ),
    );

    if (!hasAdminRole) {
      throw new UnauthorizedException(
        'Invalid email or password',
      );
    }

    return this.createSession(user);
  }
  // Rotates the refresh token of an admin or a customer session
  async refresh(rawToken: string) {
    if (!rawToken) {
      throw new UnauthorizedException(
        'Refresh token is required',
      );
    }

    const invalid = () =>
      new UnauthorizedException(
        'Refresh token is invalid or expired',
      );

    const now = new Date();

    const existing =
      await this.prisma.refreshToken.findUnique({
        where: {
          tokenHash: this.hashToken(rawToken),
        },
        include: {
          user: {
            include: {
              userRoles: {
                include: {
                  role: true,
                },
              },
            },
          },
        },
      });

    if (
      !existing ||
      existing.expiresAt <= now ||
      !existing.user.isActive
    ) {
      throw invalid();
    }

    const user = existing.user;
    const userData = this.getUserData(user);

    const isAdmin = userData.roles.some((role) =>
      (ADMIN_ROLE_CODES as readonly string[]).includes(role),
    );

    const isCustomer = userData.roles.includes('CUSTOMER');

    // An account must be exactly one of the two
    if (isAdmin === isCustomer) {
      throw invalid();
    }

    // Sign access token before rotating refresh token.
    const accessToken =
      await this.createAccessToken(userData);

    const refreshToken = this.nextRefreshToken(rawToken);
    const refreshTokenHash = this.hashToken(refreshToken);

    let rotated = false;

    if (!existing.revokedAt) {
      rotated = await this.prisma.$transaction(async (tx) => {
        const revoked = await tx.refreshToken.updateMany({
          where: {
            id: existing.id,
            revokedAt: null,
            expiresAt: {
              gt: now,
            },
          },
          data: {
            revokedAt: now,
          },
        });

        if (revoked.count !== 1) {
          return false;
        }

        await tx.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash: refreshTokenHash,
            createdAt: now,
            expiresAt: new Date(
              now.getTime() +
              this.refreshDays * 24 * 60 * 60 * 1000,
            ),
          },
        });

        return true;
      });
    }

    if (!rotated) {
      // Already used. Accept only if it was rotated moments ago and the
      // replacement is still active (not logged out or revoked since).
      const replacement =
        await this.prisma.refreshToken.findUnique({
          where: {
            tokenHash: refreshTokenHash,
          },
        });

      if (
        !replacement ||
        replacement.revokedAt ||
        replacement.expiresAt <= now ||
        Date.now() - replacement.createdAt.getTime() >
          REFRESH_REUSE_GRACE_MS
      ) {
        throw invalid();
      }
    }

    return {
      accessToken,
      refreshToken,
      user: userData,
      expiresIn: 600,
      tokenType: 'Bearer' as const,
    };
  }

  async logout(rawToken?: string): Promise<void> {
    if (!rawToken) {
      return;
    }

    let token = rawToken;

    // A parallel refresh may have replaced this token already, so the
    // replacements are revoked too.
    for (let step = 0; step < LOGOUT_CHAIN_LIMIT; step += 1) {
      await this.prisma.refreshToken.updateMany({
        where: {
          tokenHash: this.hashToken(token),
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      token = this.nextRefreshToken(token);

      const replacement =
        await this.prisma.refreshToken.findUnique({
          where: {
            tokenHash: this.hashToken(token),
          },
        });

      if (!replacement) {
        return;
      }
    }
  }

  async getProfile(
    userId: string,
  ): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },
      include: {
        userRoles: {
          include: {
            role: true,
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        'User is inactive or unavailable',
      );
    }

    return this.getUserData(user);
  }
}