import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { compare } from 'bcryptjs';

import { PrismaService } from '../prisma/prisma.service.js';
import { ADMIN_ROLE_CODES } from './auth.constants.js';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface.js';

@Injectable()
export class AuthService {
  private readonly refreshDays: number;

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
  }

  private hashToken(token: string): string {
    return createHash('sha256')
      .update(token)
      .digest('hex');
  }

  private createRefreshToken(): string {
    return randomBytes(48).toString('base64url');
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
  async getRefreshTokenAccountType(
    rawToken: string,
  ): Promise<'admin' | 'customer' | null> {
    if (!rawToken) {
      return null;
    }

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

    const now = new Date();

    if (
      !existing ||
      existing.revokedAt ||
      existing.expiresAt <= now ||
      !existing.user.isActive
    ) {
      return null;
    }

    const roles = existing.user.userRoles.map(
      (item) => item.role.code,
    );

    const isAdmin = roles.some((role) =>
      (ADMIN_ROLE_CODES as readonly string[]).includes(role),
    );

    const isCustomer = roles.includes('CUSTOMER');

    if (isAdmin === isCustomer) {
      return null;
    }

    return isAdmin ? 'admin' : 'customer';
  }
async refresh(rawToken: string) {
    if (!rawToken) {
      throw new UnauthorizedException(
        'Refresh token is required',
      );
    }

    const tokenHash = this.hashToken(rawToken);
    const now = new Date();

    const existing =
      await this.prisma.refreshToken.findUnique({
        where: {
          tokenHash,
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
      existing.revokedAt ||
      existing.expiresAt <= now ||
      !existing.user.isActive ||
      !existing.user.userRoles.some(
        (item) =>
          (ADMIN_ROLE_CODES as readonly string[]).includes(
            item.role.code,
          ),
      )
    ) {
      throw new UnauthorizedException(
        'Refresh token is invalid or expired',
      );
    }

    const user = existing.user;
    const userData = this.getUserData(user);

    // Sign access token before rotating refresh token.
    const accessToken =
      await this.createAccessToken(userData);

    const nextRefreshToken = this.createRefreshToken();

    const nextExpiresAt = new Date(
      Date.now() +
      this.refreshDays * 24 * 60 * 60 * 1000,
    );

    await this.prisma.$transaction(async (tx) => {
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
        throw new UnauthorizedException(
          'Refresh token has already been used',
        );
      }

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(nextRefreshToken),
          expiresAt: nextExpiresAt,
        },
      });
    });

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      user: userData,
      expiresIn: 600,
      tokenType: 'Bearer' as const,
    };
  }

  async logout(rawToken?: string): Promise<void> {
    if (!rawToken) {
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: this.hashToken(rawToken),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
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