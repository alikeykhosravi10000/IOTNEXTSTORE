import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';

import { CustomerAuthGuard } from '../auth/guards/customer-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

import { PaymentsService } from './payments.service.js';

import type {
  MockPaymentOutcome,
} from './payment-gateway.interface.js';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
  ) {}

  @Post('mock/:trackId/complete')
  completeMockPayment(
    @Param('trackId') trackId: string,
    @Body() body: { outcome?: string },
  ) {
    if (
      !/^MOCK-[0-9a-f-]{36}$/i.test(trackId)
    ) {
      throw new BadRequestException(
        'Invalid mock track ID',
      );
    }

    if (
      body.outcome !== 'SUCCESS' &&
      body.outcome !== 'FAILED'
    ) {
      throw new BadRequestException(
        'Outcome must be SUCCESS or FAILED',
      );
    }

    return this.paymentsService.completeMockPayment(
      trackId,
      body.outcome as MockPaymentOutcome,
    );
  }

  @Get(':paymentId/status')
  @UseGuards(CustomerAuthGuard)
  getPaymentStatus(
    @Param('paymentId') paymentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.paymentsService.getPaymentStatus(
      paymentId,
      user.id,
    );
  }
}