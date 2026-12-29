import {
  BadRequestException,
  NotFoundException,
  RequestMethod,
} from '@nestjs/common';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CustomerOrdersController } from './customer-orders.controller.js';
import { OrdersService } from './orders.service.js';

describe('Customer order cancellation', () => {
  const ownerId = 'customer-1';
  const orderId = 'order-1';

  // In-memory stand-in for the rows that cancellation reads and writes
  let order: {
    id: string;
    userId: string;
    orderNumber: string;
    status: string;
    payments: Array<{ status: string; paidAt: Date | null }>;
  };
  let reservation: {
    id: string;
    inventoryId: string;
    quantity: number;
    status: string;
  };
  let inventory: { id: string; quantityReserved: number };

  const tx = {
    order: {
      findFirst: vi.fn(async ({ where }) =>
        where.id === order.id && where.userId === order.userId
          ? {
              ...order,
              items: [
                { id: 'item-1', quantity: 2, reservations: [{ ...reservation }] },
              ],
            }
          : null,
      ),
      updateMany: vi.fn(async ({ where, data }) => {
        if (where.status !== order.status) return { count: 0 };
        order.status = data.status;
        return { count: 1 };
      }),
    },
    inventoryReservation: {
      updateMany: vi.fn(async ({ where, data }) => {
        if (where.status !== reservation.status) return { count: 0 };
        reservation.status = data.status;
        return { count: 1 };
      }),
    },
    inventory: {
      updateMany: vi.fn(async ({ data }) => {
        inventory.quantityReserved -= data.quantityReserved.decrement;
        return { count: 1 };
      }),
    },
  };

  const prisma = {
    $transaction: vi.fn(async (work: (client: typeof tx) => unknown) =>
      work(tx),
    ),
  };

  const service = new OrdersService(
    prisma as unknown as PrismaService,
    {} as PaymentsService,
  );

  beforeEach(() => {
    vi.clearAllMocks();

    order = {
      id: orderId,
      userId: ownerId,
      orderNumber: 'ORD-1',
      status: 'PENDING',
      payments: [],
    };
    reservation = {
      id: 'reservation-1',
      inventoryId: 'inventory-1',
      quantity: 2,
      status: 'ACTIVE',
    };
    // 2 units belong to this order, 3 to other orders
    inventory = { id: 'inventory-1', quantityReserved: 5 };
  });

  const expectNothingChanged = () => {
    expect(inventory.quantityReserved).toBe(5);
    expect(reservation.status).toBe('ACTIVE');
    expect(tx.inventory.updateMany).not.toHaveBeenCalled();
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  };

  it('is exposed as POST :id/cancel', () => {
    const handler = CustomerOrdersController.prototype.cancelMine;

    expect(Reflect.getMetadata('method', handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata('path', handler)).toBe(':id/cancel');
  });

  it('cancels a pending order and releases its reservation', async () => {
    const result = await service.cancelMyOrder(ownerId, orderId);

    expect(result.status).toBe('CANCELLED');
    expect(order.status).toBe('CANCELLED');
    expect(reservation.status).toBe('RELEASED');
    expect(inventory.quantityReserved).toBe(3);
  });

  it('rejects an order that belongs to another customer', async () => {
    await expect(
      service.cancelMyOrder('customer-2', orderId),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(order.status).toBe('PENDING');
    expectNothingChanged();
  });

  it('rejects an order that is no longer pending', async () => {
    order.status = 'SHIPPED';

    await expect(
      service.cancelMyOrder(ownerId, orderId),
    ).rejects.toBeInstanceOf(BadRequestException);

    expectNothingChanged();
  });

  it('rejects a pending order that is already paid', async () => {
    order.payments = [{ status: 'PAID', paidAt: new Date() }];

    await expect(
      service.cancelMyOrder(ownerId, orderId),
    ).rejects.toBeInstanceOf(BadRequestException);

    expectNothingChanged();
  });

  it('releases stock only once when the request is repeated', async () => {
    await service.cancelMyOrder(ownerId, orderId);

    await expect(
      service.cancelMyOrder(ownerId, orderId),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(inventory.quantityReserved).toBe(3);
    expect(tx.inventory.updateMany).toHaveBeenCalledTimes(1);
  });
});
