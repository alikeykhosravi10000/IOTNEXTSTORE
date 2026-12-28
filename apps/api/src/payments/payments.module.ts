import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';

import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { MockPaymentGateway } from './mock-payment.gateway.js';
import { PAYMENT_GATEWAY } from './payment-gateway.interface.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
  ],
  controllers: [
    PaymentsController,
  ],
  providers: [
    PaymentsService,
    MockPaymentGateway,
    {
      provide: PAYMENT_GATEWAY,
      useExisting: MockPaymentGateway,
    },
  ],
  exports: [
    PaymentsService,
  ],
})
export class PaymentsModule {}