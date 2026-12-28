
import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { PaymentsModule } from '../payments/payments.module.js';

import { OrdersController } from './orders.controller.js';
import { CustomerOrdersController } from './customer-orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [
    AuthModule,
    PaymentsModule,
  ],
  controllers: [
    OrdersController,
    CustomerOrdersController,
  ],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}