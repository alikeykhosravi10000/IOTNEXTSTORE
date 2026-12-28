import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import { AuthService } from './auth.service.js';
import { CustomerAuthService } from './customer-auth.service.js';

import { LoginDto } from './dto/login.dto.js';
import { CustomerRegisterDto } from './dto/customer-register.dto.js';
import { CustomerLoginDto } from './dto/customer-login.dto.js';
import { CustomerOtpRequestDto } from './dto/customer-otp-request.dto.js';
import { CustomerOtpVerifyDto } from './dto/customer-otp-verify.dto.js';
import { CustomerPasswordResetDto } from './dto/customer-password-reset.dto.js';

import { AccessTokenGuard } from './guards/access-token.guard.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { REFRESH_COOKIE_NAME } from './auth.constants.js';

import { CustomerOtpPurpose } from './dto/customer-otp-purpose.enum.js';

import type { AuthenticatedUser } from './interfaces/authenticated-user.interface.js';

interface AuthRequest {
  headers: {
    cookie?: string;
    origin?: string;
  };
}

interface AuthResponse {
  setHeader(name: string, value: string): void;
}

function getCookie(
  request: AuthRequest,
  name: string,
): string | undefined {
  const cookieHeader = request.headers.cookie;

  if (!cookieHeader) {
    return undefined;
  }

  const item = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));

  if (!item) {
    return undefined;
  }

  try {
    return decodeURIComponent(
      item.slice(name.length + 1),
    );
  } catch {
    return undefined;
  }
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly customerAuthService: CustomerAuthService,
  ) {}

  private cookieOptions(): string {
    const secure =
      process.env.NODE_ENV === 'production'
        ? '; Secure'
        : '';

    return `Path=/api/auth; HttpOnly; SameSite=Strict${secure}`;
  }

  private setRefreshCookie(
    response: AuthResponse,
    token: string,
  ): void {
    const refreshDays = Number(
      process.env.REFRESH_TOKEN_DAYS ?? 7,
    );

    const maxAge =
      Number.isInteger(refreshDays) &&
      refreshDays >= 1 &&
      refreshDays <= 30
        ? refreshDays * 24 * 60 * 60
        : 7 * 24 * 60 * 60;

    response.setHeader(
      'Set-Cookie',
      `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}; ${this.cookieOptions()}; Max-Age=${maxAge}`,
    );
  }

  private clearRefreshCookie(
    response: AuthResponse,
  ): void {
    response.setHeader(
      'Set-Cookie',
      `${REFRESH_COOKIE_NAME}=; ${this.cookieOptions()}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
    );
  }

  private verifyOrigin(origin?: string): void {
    const allowedOrigin = process.env.WEB_ORIGIN;

    if (
      !allowedOrigin ||
      !origin ||
      origin !== allowedOrigin
    ) {
      throw new ForbiddenException(
        'Invalid request origin',
      );
    }
  }

  private publicSessionResult<
    T extends { refreshToken: string },
  >(result: T) {
    const {
      refreshToken: _refreshToken,
      ...publicResult
    } = result;

    return publicResult;
  }

  private setCustomerSessionCookie(
    response: AuthResponse,
    result: { refreshToken: string },
  ): void {
    this.setRefreshCookie(
      response,
      result.refreshToken,
    );
  }

  // =========================
  // ADMIN AUTHENTICATION
  // =========================

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.verifyOrigin(origin);

    const result = await this.authService.login(
      dto.email,
      dto.password,
    );

    this.setRefreshCookie(
      response,
      result.refreshToken,
    );

    return this.publicSessionResult(result);
  }

  // =========================
  // SHARED REFRESH
  // =========================

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: AuthRequest,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.verifyOrigin(origin);

    const token = getCookie(
      request,
      REFRESH_COOKIE_NAME,
    );

    const accountType =
      await this.authService.getRefreshTokenAccountType(
        token ?? '',
      );

    if (!accountType || !token) {
      throw new UnauthorizedException(
        'Refresh token is invalid or expired',
      );
    }

    const result =
      accountType === 'customer'
        ? await this.customerAuthService.refresh(token)
        : await this.authService.refresh(token);

    this.setRefreshCookie(
      response,
      result.refreshToken,
    );

    return this.publicSessionResult(result);
  }

  // =========================
  // SHARED LOGOUT
  // =========================

  @Post('logout')
  @HttpCode(200)
  async logout(
    @Req() request: AuthRequest,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.verifyOrigin(origin);

    const token = getCookie(
      request,
      REFRESH_COOKIE_NAME,
    );

    await this.authService.logout(token);

    this.clearRefreshCookie(response);

    return {
      success: true,
    };
  }

  // =========================
  // CURRENT USER
  // =========================

  @UseGuards(AccessTokenGuard)
  @Get('me')
  getMe(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.authService.getProfile(user.id);
  }

  // =========================
  // CUSTOMER REGISTRATION
  // =========================

  @Post('customer/register')
  @HttpCode(201)
  async customerRegister(
    @Body() dto: CustomerRegisterDto,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.verifyOrigin(origin);

    const result =
      await this.customerAuthService.register(dto);

    this.setCustomerSessionCookie(response, result);

    return this.publicSessionResult(result);
  }

  // =========================
  // CUSTOMER PASSWORD LOGIN
  // =========================

  @Post('customer/login')
  @HttpCode(200)
  async customerLogin(
    @Body() dto: CustomerLoginDto,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.verifyOrigin(origin);

    const result = await this.customerAuthService.login(
      dto.phone,
      dto.password,
    );

    this.setCustomerSessionCookie(response, result);

    return this.publicSessionResult(result);
  }

  // =========================
  // CUSTOMER OTP REQUEST
  // =========================

  @Post('customer/otp/request')
  @HttpCode(200)
  async customerRequestOtp(
    @Body() dto: CustomerOtpRequestDto,
    @Headers('origin') origin: string | undefined,
  ) {
    this.verifyOrigin(origin);

    return this.customerAuthService.requestOtp(
      dto.phone,
      dto.purpose,
    );
  }

  // =========================
  // CUSTOMER OTP LOGIN
  // =========================

  @Post('customer/otp/verify')
  @HttpCode(200)
  async customerVerifyOtp(
    @Body() dto: CustomerOtpVerifyDto,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.verifyOrigin(origin);

    if (dto.purpose !== CustomerOtpPurpose.LOGIN) {
      throw new ForbiddenException(
        'This endpoint only supports customer login OTP',
      );
    }

    const result =
      await this.customerAuthService.verifyLoginOtp(
        dto.phone,
        dto.code,
      );

    this.setCustomerSessionCookie(response, result);

    return this.publicSessionResult(result);
  }

  // =========================
  // CUSTOMER PASSWORD RESET
  // =========================

  @Post('customer/password/reset')
  @HttpCode(200)
  async customerResetPassword(
    @Body() dto: CustomerPasswordResetDto,
    @Headers('origin') origin: string | undefined,
  ) {
    this.verifyOrigin(origin);

    return this.customerAuthService.resetPassword(dto);
  }
}
