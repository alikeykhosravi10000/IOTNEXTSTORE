
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';

import { ThrottlerModule } from '@nestjs/throttler';

import { createObserveModule } from '@nestjs/observe';

import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AdminUsersModule } from './admin-users/admin-users.module.js';
import { ProductsModule } from './products/products.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { CartsModule } from './carts/carts.module.js';
import { WarehouseModule } from './warehouse/warehouse.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ClientIpThrottlerGuard } from './common/client-ip-throttler.guard.js';

export const {
  ObserveModule,
  ObserveInstrument,
} = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    PrismaModule,
    AuthModule,
    AdminUsersModule,
    ProductsModule,
    OrdersModule,
    CartsModule,
    WarehouseModule,
    
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 100,
      },
    ]),

    ObserveModule.forRoot({
      serviceId: 'api',
    }),
  ],

  controllers: [AppController],

  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ClientIpThrottlerGuard,
    },
  ],
})
export class AppModule {}