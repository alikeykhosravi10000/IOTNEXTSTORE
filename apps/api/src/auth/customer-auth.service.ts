import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

import {
  compare,
  hash,
} from 'bcryptjs';

import { PrismaService } from '../prisma/prisma.service.js';
import { SmsIrService } from './sms/sms-ir.service.js';

import { CustomerOtpPurpose } from './dto/customer-otp-purpose.enum.js';

import type { AuthenticatedUser } from './interfaces/authenticated-user.interface.js';

const CUSTOMER_ROLE = 'CUSTOMER';

const OTP_TTL_MS = 3 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_REQUESTS_PER_HOUR = 5;
const PASSWORD_HASH_ROUNDS = 12;

const CUSTOMER_INCLUDE = {
  userRoles: {
    include: {
      role: true,
    },
  },
} as const;

@Injectable()
export class CustomerAuthService {
  private readonly refreshDays: number;
  private readonly otpHashSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly smsIrService: SmsIrService,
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

    this.otpHashSecret =
      config.get<string>('OTP_HASH_SECRET')?.trim() ?? '';

    if (this.otpHashSecret.length < 32) {
      throw new Error(
        'OTP_HASH_SECRET must contain at least 32 characters',
      );
    }
  }

  private normalizeDigits(value: string): string {
    return value
      .replace(/[۰-۹]/g, (digit) =>
        String(digit.charCodeAt(0) - 1776),
      )
      .replace(/[٠-٩]/g, (digit) =>
        String(digit.charCodeAt(0) - 1632),
      );
  }

  private normalizePhone(value: string): string {
    let phone = this.normalizeDigits(value).trim();

    phone = phone.replace(/[\s()-]/g, '');

    if (phone.startsWith('+98')) {
      phone = `0${phone.slice(3)}`;
    } else if (phone.startsWith('0098')) {
      phone = `0${phone.slice(4)}`;
    } else if (phone.startsWith('98')) {
      phone = `0${phone.slice(2)}`;
    }

    if (!/^09\d{9}$/.test(phone)) {
      throw new UnauthorizedException(
        'Invalid mobile number',
      );
    }

    return phone;
  }

  private normalizeCode(value: string): string {
    return this.normalizeDigits(value).trim();
  }

  private hashOtp(
    phone: string,
    purpose: CustomerOtpPurpose,
    code: string,
  ): string {
    return createHmac(
      'sha256',
      this.otpHashSecret,
    )
      .update(`${phone}:${purpose}:${code}`)
      .digest('hex');
  }

  private isOtpHashValid(
    expectedHash: string,
    actualHash: string,
  ): boolean {
    const expected = Buffer.from(
      expectedHash,
      'hex',
    );

    const actual = Buffer.from(
      actualHash,
      'hex',
    );

    if (
      expected.length !== actual.length ||
      expected.length === 0
    ) {
      return false;
    }

    return timingSafeEqual(expected, actual);
  }

  private createRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  private hashToken(token: string): string {
    return createHash('sha256')
      .update(token)
      .digest('hex');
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

    if (!userData.roles.includes(CUSTOMER_ROLE)) {
      throw new UnauthorizedException(
        'Customer account is required',
      );
    }

    // Sign access token before persisting the refresh token.
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
    });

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

  private async findCustomer(phone: string) {
    return this.prisma.user.findFirst({
      where: {
        phone,
        isActive: true,
        userRoles: {
          some: {
            role: {
              code: CUSTOMER_ROLE,
            },
          },
        },
      },
      include: CUSTOMER_INCLUDE,
    });
  }

  private async findAnyUserByPhone(phone: string) {
    return this.prisma.user.findUnique({
      where: {
        phone,
      },
      select: {
        id: true,
      },
    });
  }

  async register(input: {
    phone: string;
    code: string;
    password: string;
    firstName: string;
    lastName: string;
    email?: string;
  }) {
    const phone = this.normalizePhone(input.phone);
    const code = this.normalizeCode(input.code);

    if (!/^\d{6}$/.test(code)) {
      throw new UnauthorizedException(
        'Invalid verification code',
      );
    }

    const otp = await this.getValidOtp(
      phone,
      CustomerOtpPurpose.REGISTER,
      code,
    );

    const existingPhone =
      await this.findAnyUserByPhone(phone);

    if (existingPhone) {
      throw new ConflictException(
        'This mobile number is already registered',
      );
    }

    const role = await this.prisma.role.findUnique({
      where: {
        code: CUSTOMER_ROLE,
      },
    });

    if (!role) {
      throw new InternalServerErrorException(
        'CUSTOMER role is not configured',
      );
    }

    const normalizedEmail = input.email
      ? input.email.trim().toLowerCase()
      : null;

    const passwordHash = await hash(
      input.password,
      PASSWORD_HASH_ROUNDS,
    );

    const now = new Date();

    try {
      const user = await this.prisma.$transaction(
        async (tx) => {
          const consumed =
            await tx.phoneOtp.updateMany({
              where: {
                id: otp.id,
                consumedAt: null,
                attempts: otp.attempts,
                expiresAt: {
                  gt: now,
                },
              },
              data: {
                consumedAt: now,
              },
            });

          if (consumed.count !== 1) {
            throw new UnauthorizedException(
              'Verification code is invalid or expired',
            );
          }

          return tx.user.create({
            data: {
              phone,
              email: normalizedEmail,
              passwordHash,
              firstName: input.firstName.trim(),
              lastName: input.lastName.trim(),
              isActive: true,
              userRoles: {
                create: {
                  roleId: role.id,
                },
              },
            },
            include: CUSTOMER_INCLUDE,
          });
        },
      );

      return this.createSession(user);
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof UnauthorizedException
      ) {
        throw error;
      }

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Phone number or email is already registered',
        );
      }

      throw error;
    }
  }

  async login(
    rawPhone: string,
    password: string,
  ) {
    const phone = this.normalizePhone(rawPhone);

    const user = await this.findCustomer(phone);

    if (!user) {
      throw new UnauthorizedException(
        'Invalid mobile number or password',
      );
    }

    const valid = await compare(
      password,
      user.passwordHash,
    );

    if (!valid) {
      throw new UnauthorizedException(
        'Invalid mobile number or password',
      );
    }

    return this.createSession(user);
  }


  async requestOtp(
    rawPhone: string,
    purpose: CustomerOtpPurpose,
  ) {
    const phone = this.normalizePhone(rawPhone);

    if (
      !Object.values(CustomerOtpPurpose).includes(
        purpose,
      )
    ) {
      throw new UnauthorizedException(
        'Invalid OTP purpose',
      );
    }

    const existingUser =
      await this.findAnyUserByPhone(phone);

    if (purpose === CustomerOtpPurpose.REGISTER) {
      if (existingUser) {
        return {
          success: true,
          message:
            'If the number is eligible, a verification code will be sent.',
        };
      }
    } else {
      const customer = await this.findCustomer(phone);

      if (!customer) {
        return {
          success: true,
          message:
            'If the number is eligible, a verification code will be sent.',
        };
      }
    }

    const now = new Date();

    const oneHourAgo = new Date(
      now.getTime() - 60 * 60 * 1000,
    );

    const code = String(randomInt(100000, 1000000));

    const codeHash = this.hashOtp(
      phone,
      purpose,
      code,
    );

    const expiresAt = new Date(
      now.getTime() + OTP_TTL_MS,
    );

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const latestOtp =
            await tx.phoneOtp.findFirst({
              where: {
                phone,
                purpose,
              },
              orderBy: {
                createdAt: 'desc',
              },
            });

          if (
            latestOtp &&
            now.getTime() -
              latestOtp.createdAt.getTime() <
              OTP_COOLDOWN_MS
          ) {
            throw new HttpException(
              'Please wait before requesting another code',
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }

          const recentRequests =
            await tx.phoneOtp.count({
              where: {
                phone,
                purpose,
                createdAt: {
                  gte: oneHourAgo,
                },
              },
            });

          if (
            recentRequests >=
            OTP_MAX_REQUESTS_PER_HOUR
          ) {
            throw new HttpException(
              'OTP request limit exceeded',
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }

          await tx.phoneOtp.updateMany({
            where: {
              phone,
              purpose,
              consumedAt: null,
            },
            data: {
              consumedAt: now,
            },
          });

          await tx.phoneOtp.create({
            data: {
              phone,
              purpose,
              codeHash,
              expiresAt,
              attempts: 0,
            },
          });
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2034'
      ) {
        throw new HttpException(
          'Please wait before requesting another code',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw error;
    }

    try {
      await this.smsIrService.sendVerificationCode(
        phone,
        code,
      );
    } catch {
      await this.prisma.phoneOtp.updateMany({
        where: {
          phone,
          purpose,
          codeHash,
          consumedAt: null,
        },
        data: {
          consumedAt: new Date(),
        },
      });

      throw new InternalServerErrorException(
        'Unable to send verification code',
      );
    }

    return {
      success: true,
      message:
        'If the number is eligible, a verification code will be sent.',
    };
  }


  private async getValidOtp(
    phone: string,
    purpose: CustomerOtpPurpose,
    code: string,
  ) {
    const now = new Date();

    const otp = await this.prisma.phoneOtp.findFirst({
      where: {
        phone,
        purpose,
        consumedAt: null,
        expiresAt: {
          gt: now,
        },
        attempts: {
          lt: OTP_MAX_ATTEMPTS,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!otp) {
      throw new UnauthorizedException(
        'Verification code is invalid or expired',
      );
    }

    const suppliedHash = this.hashOtp(
      phone,
      purpose,
      code,
    );

    if (
      !this.isOtpHashValid(
        otp.codeHash,
        suppliedHash,
      )
    ) {
      const attemptUpdate = await this.prisma.phoneOtp.updateMany({
        where: {
          id: otp.id,
          consumedAt: null,
          expiresAt: {
            gt: new Date(),
          },
          attempts: {
            lt: OTP_MAX_ATTEMPTS,
          },
        },
        data: {
          attempts: {
            increment: 1,
          },
        },
      });

      if (attemptUpdate.count !== 1) {
        throw new UnauthorizedException(
          'Verification code is invalid or expired',
        );
      }

      throw new UnauthorizedException(
        'Verification code is invalid or expired',
      );
    }

    return otp;
  }

  async verifyLoginOtp(
    rawPhone: string,
    rawCode: string,
  ) {
    const phone = this.normalizePhone(rawPhone);
    const code = this.normalizeCode(rawCode);

    if (!/^\d{6}$/.test(code)) {
      throw new UnauthorizedException(
        'Invalid verification code',
      );
    }

    const customer = await this.findCustomer(phone);

    if (!customer) {
      throw new UnauthorizedException(
        'Verification code is invalid or expired',
      );
    }

    const otp = await this.getValidOtp(
      phone,
      CustomerOtpPurpose.LOGIN,
      code,
    );

    const consumed =
      await this.prisma.phoneOtp.updateMany({
        where: {
          id: otp.id,
          consumedAt: null,
          attempts: otp.attempts,
          expiresAt: {
            gt: new Date(),
          },
        },
        data: {
          consumedAt: new Date(),
        },
      });

    if (consumed.count !== 1) {
      throw new UnauthorizedException(
        'Verification code is invalid or expired',
      );
    }

    return this.createSession(customer);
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
            include: CUSTOMER_INCLUDE,
          },
        },
      });

    if (
      !existing ||
      existing.revokedAt ||
      existing.expiresAt <= now ||
      !existing.user.isActive
    ) {
      throw new UnauthorizedException(
        'Refresh token is invalid or expired',
      );
    }

    const user = existing.user;
    const userData = this.getUserData(user);

    if (!userData.roles.includes(CUSTOMER_ROLE)) {
      throw new UnauthorizedException(
        'Customer account is required',
      );
    }

    // Sign access token before rotating the refresh token.
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
    });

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
  async resetPassword(input: {
    phone: string;
    code: string;
    newPassword: string;
  }) {
    const phone = this.normalizePhone(input.phone);
    const code = this.normalizeCode(input.code);

    if (!/^\d{6}$/.test(code)) {
      throw new UnauthorizedException(
        'Invalid verification code',
      );
    }

    const customer = await this.findCustomer(phone);

    if (!customer) {
      throw new UnauthorizedException(
        'Verification code is invalid or expired',
      );
    }

    const otp = await this.getValidOtp(
      phone,
      CustomerOtpPurpose.PASSWORD_RESET,
      code,
    );

    const passwordHash = await hash(
      input.newPassword,
      PASSWORD_HASH_ROUNDS,
    );

    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const consumed =
        await tx.phoneOtp.updateMany({
          where: {
            id: otp.id,
            consumedAt: null,
            attempts: otp.attempts,
            expiresAt: {
              gt: now,
            },
          },
          data: {
            consumedAt: now,
          },
        });

      if (consumed.count !== 1) {
        throw new UnauthorizedException(
          'Verification code is invalid or expired',
        );
      }

      await tx.user.update({
        where: {
          id: customer.id,
        },
        data: {
          passwordHash,
        },
      });

      await tx.refreshToken.updateMany({
        where: {
          userId: customer.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });
    });

    return {
      success: true,
      message: 'Password has been changed successfully',
    };
  }
}
