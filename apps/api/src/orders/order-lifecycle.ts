import { BadRequestException, ConflictException } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client.js';

// Order: PENDING -> PAID       (payment confirmed, stock leaves the warehouse)
//        PENDING -> CANCELLED  (customer cancel, or unpaid for too long)
// Checkout does not hold stock. InventoryReservation rows belong to orders
// created before that change; they are RELEASED on payment or cancellation.
// Every function here must run inside a Serializable transaction.

const DEFAULT_PAYMENT_TTL_MINUTES = 30;

// Minutes an order may stay unpaid before it is cancelled
export function paymentTtlMinutes(
  value = process.env.ORDER_PAYMENT_TTL_MINUTES,
): number {
  const raw = value?.trim();

  if (!raw) {
    return DEFAULT_PAYMENT_TTL_MINUTES;
  }

  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 525_600) {
    throw new Error(
      'ORDER_PAYMENT_TTL_MINUTES must be a whole number from 1 to 525600',
    );
  }

  return Number(raw);
}

// Orders created at or before this moment have expired
export function expiryCutoff(
  now = new Date(),
  ttlMinutes = paymentTtlMinutes(),
): Date {
  return new Date(now.getTime() - ttlMinutes * 60_000);
}

type ReservationRow = {
  id: string;
  inventoryId: string;
  quantity: number;
  status: string;
};

// The reservations an order still holds: none for an order that never had any,
// otherwise ACTIVE rows covering every item exactly. Null means the rows are
// inconsistent. Sorted so that all transactions update inventory in one order.
export function heldReservations<R extends ReservationRow>(
  items: Array<{ quantity: number; reservations: R[] }>,
): R[] | null {
  if (items.every((item) => item.reservations.length === 0)) {
    return [];
  }

  const result: R[] = [];

  for (const item of items) {
    const active = item.reservations.filter(
      (reservation) => reservation.status === 'ACTIVE',
    );

    const total = active.reduce(
      (sum, reservation) => sum + reservation.quantity,
      0,
    );

    if (
      total !== item.quantity ||
      active.some(
        (reservation) =>
          !Number.isInteger(reservation.quantity) || reservation.quantity <= 0,
      )
    ) {
      return null;
    }

    result.push(...active);
  }

  return result.sort((a, b) => a.inventoryId.localeCompare(b.inventoryId));
}

// Gives reserved stock back. Throws, rolling everything back, if the rows are
// not as expected.
async function releaseReservations(
  tx: Prisma.TransactionClient,
  reservations: ReservationRow[],
): Promise<void> {
  for (const reservation of reservations) {
    const released = await tx.inventoryReservation.updateMany({
      where: {
        id: reservation.id,
        status: 'ACTIVE',
      },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
      },
    });

    if (released.count !== 1) {
      throw new BadRequestException(
        'رزرو موجودی قبلا آزاد شده یا همزمان تغییر کرده است',
      );
    }

    const inventoryUpdated = await tx.inventory.updateMany({
      where: {
        id: reservation.inventoryId,
        quantityReserved: {
          gte: reservation.quantity,
        },
      },
      data: {
        quantityReserved: {
          decrement: reservation.quantity,
        },
      },
    });

    if (inventoryUpdated.count !== 1) {
      throw new BadRequestException(
        'موجودی رزروشده با اطلاعات سفارش مطابقت ندارد عملیات لغو متوقف شد',
      );
    }
  }
}

// Cancels a PENDING order, releasing the reservations it may still hold
export async function releaseAndCancel(
  tx: Prisma.TransactionClient,
  orderId: string,
  reservations: ReservationRow[],
): Promise<void> {
  await releaseReservations(tx, reservations);

  const cancelled = await tx.order.updateMany({
    where: {
      id: orderId,
      status: 'PENDING',
    },
    data: {
      status: 'CANCELLED',
    },
  });

  if (cancelled.count !== 1) {
    throw new BadRequestException(
      'وضعیت سفارش همزمان تغییر کرده است دوباره وضعیت سفارش را بررسی کنید',
    );
  }
}

export function insufficientStock(): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code: 'INSUFFICIENT_STOCK',
    message:
      'موجودی کالا برای تکمیل این سفارش کافی نیست؛ سفارش پیش نرفت و از موجودی چیزی کم نشد',
  });
}

// Takes the goods of a paid PENDING order out of stock and marks it PAID.
// Either every item is available and sold, or nothing changes.
export async function finalizePaidOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      orderNumber: true,
      status: true,
      items: {
        select: {
          quantity: true,
          variantId: true,
          reservations: {
            select: {
              id: true,
              inventoryId: true,
              quantity: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!order || order.status !== 'PENDING') {
    throw new ConflictException('Order is not payable');
  }

  const held = heldReservations(order.items);

  if (order.items.length === 0 || !held) {
    throw new ConflictException(
      'Order stock records are not valid; the order was not finalized',
    );
  }

  // An older order first gives back its own hold, then buys like any other
  await releaseReservations(tx, held);

  const wanted = new Map<string, number>();

  for (const item of order.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new ConflictException('Order quantity is not valid');
    }

    wanted.set(
      item.variantId,
      (wanted.get(item.variantId) ?? 0) + item.quantity,
    );
  }

  // Same order in every transaction, to make deadlocks less likely
  for (const [variantId, quantity] of [...wanted].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    let remaining = quantity;

    const inventories = await tx.inventory.findMany({
      where: { variantId, warehouse: { isActive: true } },
      orderBy: { warehouseId: 'asc' },
      select: {
        id: true,
        warehouseId: true,
        quantityOnHand: true,
        quantityReserved: true,
      },
    });

    for (const inventory of inventories) {
      const taken = Math.min(
        remaining,
        inventory.quantityOnHand - inventory.quantityReserved,
      );

      if (taken <= 0) {
        continue;
      }

      // Applies only if the row still is what was just read
      const sold = await tx.inventory.updateMany({
        where: {
          id: inventory.id,
          quantityOnHand: inventory.quantityOnHand,
          quantityReserved: inventory.quantityReserved,
        },
        data: { quantityOnHand: { decrement: taken } },
      });

      if (sold.count !== 1) {
        throw insufficientStock();
      }

      await tx.stockMovement.create({
        data: {
          variantId,
          warehouseId: inventory.warehouseId,
          movementType: 'OUT',
          quantityDelta: -taken,
          reason: `فروش سفارش ${order.orderNumber}`,
          referenceType: 'ORDER',
          referenceId: orderId,
        },
      });

      remaining -= taken;

      if (remaining === 0) {
        break;
      }
    }

    if (remaining > 0) {
      throw insufficientStock();
    }
  }

  const paid = await tx.order.updateMany({
    where: { id: orderId, status: 'PENDING' },
    data: { status: 'PAID' },
  });

  if (paid.count !== 1) {
    throw new ConflictException('Order is not payable');
  }
}
