import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CustomerAuthGuard } from '../auth/guards/customer-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

import { OrdersService } from './orders.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';

@Controller('orders')
@UseGuards(CustomerAuthGuard)
export class CustomerOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
  ) {}

  // ثبت سفارش از سبد خرید فعال مشتری
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.createFromCart(
      user.id,
      dto,
    );
  }

  // دریافت فهرست سفارش‌های مشتری
  @Get()
  findMine(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.findMyOrders(
      user.id,
    );
  }

  // دریافت جزئیات سفارش متعلق به مشتری
  @Get(':id')
  findMineOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.ordersService.findMyOrder(
      user.id,
      id,
    );
  }

  // لغو سفارش پرداخت‌نشده مشتری
  @Post(':id/cancel')
  cancelMine(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.ordersService.cancelMyOrder(
      user.id,
      id,
    );
  }
}