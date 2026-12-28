import {
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { createHash } from 'node:crypto';
import { hash } from 'bcryptjs';

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import { SmsIrService } from './sms/sms-ir.service.js';
import { CustomerAuthService } from './customer-auth.service.js';
import { CustomerOtpPurpose } from './dto/customer-otp-purpose.enum.js';

describe('CustomerAuthService', () => {
  const prisma = {
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    refreshToken: {
      create: vi.fn(),
    },
    phoneOtp: {
      findFirst: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const jwtService = {
    signAsync: vi.fn(),
  };

  const smsIrService = {
    sendVerificationCode: vi.fn(),
  };

  const config = {
    get: vi.fn((key: string) => {
      if (key === 'REFRESH_TOKEN_DAYS') return 7;
      if (key === 'OTP_HASH_SECRET') {
        return 'test-secret-with-more-than-32-characters';
      }
      return undefined;
    }),
  };

  let service: CustomerAuthService;

  let user: {
    id: string;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    passwordHash: string;
    userRoles: Array<{
      role: {
        code: string;
      };
    }>;
  };

  const password = 'CorrectPassword123';
  const phone = '09123456789';

  const genericOtpMessage =
    'If the number is eligible, a verification code will be sent.';

  beforeEach(async () => {
    vi.clearAllMocks();

    user = {
      id: 'customer-1',
      email: 'customer@example.com',
      firstName: 'Test',
      lastName: 'Customer',
      phone,
      passwordHash: await hash(password, 4),
      userRoles: [
        {
          role: {
            code: 'CUSTOMER',
          },
        },
      ],
    };

    prisma.user.findFirst.mockResolvedValue(user);
    prisma.user.findUnique.mockResolvedValue(null);

    prisma.phoneOtp.findFirst.mockResolvedValue(null);
    prisma.phoneOtp.count.mockResolvedValue(0);
    prisma.phoneOtp.updateMany.mockResolvedValue({ count: 1 });
    prisma.phoneOtp.create.mockResolvedValue({ id: 'otp-1' });

    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) =>
        callback(prisma),
    );

    jwtService.signAsync.mockResolvedValue('access-token');

    smsIrService.sendVerificationCode.mockResolvedValue(undefined);

    service = new CustomerAuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
      smsIrService as unknown as SmsIrService,
      config as unknown as ConfigService,
    );
  });

  describe('login', () => {
    it('should login successfully and create a session', async () => {
      const result = await service.login(phone, password);

      expect(result).toMatchObject({
        accessToken: 'access-token',
        user: {
          id: 'customer-1',
          email: 'customer@example.com',
          roles: ['CUSTOMER'],
        },
        expiresIn: 600,
        tokenType: 'Bearer',
      });

      expect(result.refreshToken).toBeTruthy();

      expect(jwtService.signAsync).toHaveBeenCalledWith({
        sub: 'customer-1',
        email: 'customer@example.com',
      });

      expect(prisma.refreshToken.create).toHaveBeenCalledOnce();
    });

    it('should store the hash of refresh token, not the raw token', async () => {
      const result = await service.login(phone, password);

      const savedData =
        prisma.refreshToken.create.mock.calls[0][0].data;

      const expectedHash = createHash('sha256')
        .update(result.refreshToken)
        .digest('hex');

      expect(savedData.tokenHash).toBe(expectedHash);
      expect(savedData.tokenHash).not.toBe(result.refreshToken);
      expect(savedData.userId).toBe('customer-1');
    });

    it('should reject an incorrect password', async () => {
      await expect(
        service.login(phone, 'WrongPassword123'),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(jwtService.signAsync).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should reject an invalid mobile number', async () => {
      await expect(
        service.login('12345', password),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it('should reject when no active customer account is found', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(
        service.login(phone, password),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(jwtService.signAsync).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should reject when user does not have customer role', async () => {
      user.userRoles = [
        {
          role: {
            code: 'ADMIN',
          },
        },
      ];

      await expect(
        service.login(phone, password),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(jwtService.signAsync).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should not persist refresh token when JWT signing fails', async () => {
      jwtService.signAsync.mockRejectedValue(
        new Error('JWT signing failed'),
      );

      await expect(
        service.login(phone, password),
      ).rejects.toThrow('JWT signing failed');

      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('requestOtp', () => {
    it('should create OTP and send SMS for eligible registration', async () => {
      const result = await service.requestOtp(
        phone,
        CustomerOtpPurpose.REGISTER,
      );

      expect(result).toMatchObject({
        success: true,
        message: genericOtpMessage,
      });

      expect(prisma.phoneOtp.create).toHaveBeenCalledOnce();

      expect(prisma.phoneOtp.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          phone,
          purpose: CustomerOtpPurpose.REGISTER,
          attempts: 0,
          codeHash: expect.any(String),
          expiresAt: expect.any(Date),
        }),
      });

      expect(smsIrService.sendVerificationCode).toHaveBeenCalledOnce();

      expect(
        smsIrService.sendVerificationCode.mock.calls[0][0],
      ).toBe(phone);

      expect(
        smsIrService.sendVerificationCode.mock.calls[0][1],
      ).toMatch(/^\d{6}$/);
    });

    it('should reject OTP request during cooldown', async () => {
      prisma.phoneOtp.findFirst.mockResolvedValue({
        createdAt: new Date(),
      });

      await expect(
        service.requestOtp(
          phone,
          CustomerOtpPurpose.REGISTER,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });

      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });

    it('should reject OTP request when hourly limit is reached', async () => {
      prisma.phoneOtp.count.mockResolvedValue(5);

      await expect(
        service.requestOtp(
          phone,
          CustomerOtpPurpose.REGISTER,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });

      expect(prisma.phoneOtp.count).toHaveBeenCalledOnce();
      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });

    it('should convert Prisma P2034 error to TOO_MANY_REQUESTS', async () => {
      prisma.$transaction.mockRejectedValue({
        code: 'P2034',
      });

      await expect(
        service.requestOtp(
          phone,
          CustomerOtpPurpose.REGISTER,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });

      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
    });

    it('should return generic response when registration phone already exists', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'existing-user',
      });

      const result = await service.requestOtp(
        phone,
        CustomerOtpPurpose.REGISTER,
      );

      expect(result).toMatchObject({
        success: true,
        message: genericOtpMessage,
      });

      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });

    it('should return generic response when login customer does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.findFirst.mockResolvedValue(null);

      const result = await service.requestOtp(
        phone,
        CustomerOtpPurpose.LOGIN,
      );

      expect(result).toMatchObject({
        success: true,
        message: genericOtpMessage,
      });

      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });

    it('should return generic response when password reset customer does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.findFirst.mockResolvedValue(null);

      const result = await service.requestOtp(
        phone,
        CustomerOtpPurpose.PASSWORD_RESET,
      );

      expect(result).toMatchObject({
        success: true,
        message: genericOtpMessage,
      });

      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });

    it('should reject invalid OTP purpose', async () => {
      await expect(
        service.requestOtp(
          phone,
          'INVALID' as CustomerOtpPurpose,
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(prisma.phoneOtp.create).not.toHaveBeenCalled();
      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });

    it('should consume OTP when SMS sending fails', async () => {
      smsIrService.sendVerificationCode.mockRejectedValue(
        new Error('SMS provider unavailable'),
      );

      await expect(
        service.requestOtp(
          phone,
          CustomerOtpPurpose.REGISTER,
        ),
      ).rejects.toBeDefined();

      expect(prisma.phoneOtp.create).toHaveBeenCalledOnce();

      expect(prisma.phoneOtp.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          phone,
          purpose: CustomerOtpPurpose.REGISTER,
          codeHash: expect.any(String),
          consumedAt: null,
        }),
        data: {
          consumedAt: expect.any(Date),
        },
      });
    });

    it('should not send SMS when OTP transaction fails with an unexpected error', async () => {
      prisma.$transaction.mockRejectedValue(
        new Error('Database unavailable'),
      );

      await expect(
        service.requestOtp(
          phone,
          CustomerOtpPurpose.REGISTER,
        ),
      ).rejects.toThrow('Database unavailable');

      expect(smsIrService.sendVerificationCode).not.toHaveBeenCalled();
    });
  });
});