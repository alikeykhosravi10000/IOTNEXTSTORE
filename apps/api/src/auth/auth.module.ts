
import { Module } from '@nestjs/common';
import {
  ConfigModule,
  ConfigService,
} from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CustomerAuthService } from './customer-auth.service.js';
import { SmsIrService } from './sms/sms-ir.service.js';

import { AccessTokenGuard } from './guards/access-token.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { CustomerAuthGuard } from './guards/customer-auth.guard.js';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.getOrThrow<string>(
          'JWT_ACCESS_SECRET',
        );

        if (
          typeof secret !== 'string' ||
          secret.trim().length < 32
        ) {
          throw new Error(
            'JWT_ACCESS_SECRET must contain at least 32 characters',
          );
        }

        return {
          secret,
          signOptions: {
            expiresIn: '10m',
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    CustomerAuthService,
    SmsIrService,
    AccessTokenGuard,
    JwtAuthGuard,
    RolesGuard,
    CustomerAuthGuard,
  ],
  exports: [
    AuthService,
    CustomerAuthService,
    SmsIrService,
    AccessTokenGuard,
    JwtAuthGuard,
    RolesGuard,
    CustomerAuthGuard,
    JwtModule,
  ],
})
export class AuthModule {}