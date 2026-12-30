import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { MockPaymentGateway } from '../payments/mock-payment.gateway.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { OrderExpiryService } from './order-expiry.service.js';
import { OrdersService } from './orders.service.js';

// Runs only against a disposable SQL Server database with all migrations
// applied. Without TEST_DATABASE_URL the whole suite is skipped.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();

// One year: only the orders that a test ages on purpose are ever due
const TTL_MINUTES = 525_600;
const LONG_AGO = new Date(Date.now() - 2 * TTL_MINUTES * 60_000);

describe.skipIf(!databaseUrl)('order lifecycle on a real database', () => {
  // Two clients with their own connection pools, like two API instances
  let first: PrismaService;
  let second: PrismaService;
  const gateway = new MockPaymentGateway();
  const userIds: string[] = [];
  const productIds: string[] = [];
  let warehouseId: string;

  const services = (client: PrismaService) => {
    const payments = new PaymentsService(client, gateway);
    return {
      payments,
      orders: new OrdersService(client, payments),
      expiry: new OrderExpiryService(client),
    };
  };

  async function stockedVariant(quantityOnHand: number) {
    const suffix = randomUUID();
    const product = await first.product.create({
      data: { name: 'Order test', slug: `order-test-${suffix}` },
    });
    productIds.push(product.id);
    const variant = await first.productVariant.create({
      data: {
        productId: product.id,
        sku: `ORDER-${suffix}`,
        name: 'Default',
        price: '1000',
      },
    });
    await first.inventory.create({
      data: { variantId: variant.id, warehouseId, quantityOnHand },
    });
    return variant.id;
  }

  async function customerWithCart(lines: Array<[string, number]>) {
    const user = await first.user.create({
      data: {
        email: `order-${randomUUID()}@test.invalid`,
        passwordHash: 'not-a-usable-hash',
      },
    });
    userIds.push(user.id);
    await first.cart.create({
      data: {
        userId: user.id,
        status: 'ACTIVE',
        items: {
          create: lines.map(([variantId, quantity]) => ({
            variantId,
            quantity,
          })),
        },
      },
    });
    return user.id;
  }

  const checkout = (userId: string, client = first) =>
    services(client).orders.createFromCart(userId, {
      recipient: 'Test',
      phone: '09000000000',
      province: 'Test',
      city: 'Test',
      addressLine: 'Test',
    });

  async function placeOrder(lines: Array<[string, number]>) {
    const userId = await customerWithCart(lines);
    const order = await checkout(userId);
    const payment = await first.payment.findFirstOrThrow({
      where: { orderId: order.id },
    });
    return { id: order.id, userId, trackId: payment.authority! };
  }

  const pay = (trackId: string, client = first) =>
    services(client).payments.completeMockPayment(trackId, 'SUCCESS');

  const stock = async (variantId: string) => {
    const row = await first.inventory.findFirstOrThrow({
      where: { variantId },
    });
    return [row.quantityOnHand, row.quantityReserved];
  };

  const status = async (id: string) =>
    (await first.order.findUniqueOrThrow({ where: { id } })).status;

  const reservations = (orderId: string) =>
    first.inventoryReservation.findMany({
      where: { orderItem: { orderId } },
      orderBy: { quantity: 'desc' },
    });

  const sales = (orderId: string) =>
    first.stockMovement.count({ where: { referenceId: orderId } });

  const age = (id: string) =>
    first.order.update({ where: { id }, data: { createdAt: LONG_AGO } });

  beforeAll(async () => {
    // This suite writes rows, so refuse anything that is not clearly a test DB
    if (!/(database|initial catalog)=[^;]*test/i.test(databaseUrl!)) {
      throw new Error(
        'TEST_DATABASE_URL must name a database containing "test"',
      );
    }

    vi.stubEnv('MOCK_PAYMENTS_ENABLED', 'true');
    vi.stubEnv('ORDER_PAYMENT_TTL_MINUTES', String(TTL_MINUTES));

    const { PrismaMssql } = await import('@prisma/adapter-mssql');
    const { PrismaClient } = await import('../generated/prisma/client.js');
    const connect = () =>
      new PrismaClient({
        adapter: new PrismaMssql(databaseUrl!),
      }) as unknown as PrismaService;

    first = connect();
    second = connect();

    const warehouse = await first.warehouse.create({
      data: { code: `T-${randomUUID()}`, name: 'Order test' },
    });
    warehouseId = warehouse.id;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();

    if (warehouseId) {
      const byUser = { userId: { in: userIds } };
      await first.stockMovement.deleteMany({ where: { warehouseId } });
      await first.inventoryReservation.deleteMany({
        where: { inventory: { warehouseId } },
      });
      await first.payment.deleteMany({ where: { order: byUser } });
      await first.orderItem.deleteMany({ where: { order: byUser } });
      await first.order.deleteMany({ where: byUser });
      await first.cartItem.deleteMany({ where: { cart: byUser } });
      await first.cart.deleteMany({ where: byUser });
      await first.inventory.deleteMany({ where: { warehouseId } });
      await first.warehouse.delete({ where: { id: warehouseId } });
      await first.productVariant.deleteMany({
        where: { productId: { in: productIds } },
      });
      await first.product.deleteMany({ where: { id: { in: productIds } } });
      await first.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await first?.$disconnect();
    await second?.$disconnect();
  });

  it('stores createdAt in UTC, which expiry relies on', async () => {
    const order = await placeOrder([[await stockedVariant(1), 1]]);
    const row = await first.order.findUniqueOrThrow({
      where: { id: order.id },
    });

    expect(Math.abs(Date.now() - row.createdAt.getTime())).toBeLessThan(60_000);
  }, 60_000);

  // An order as it was created before checkout stopped holding stock
  async function reserve(orderId: string) {
    const items = await first.orderItem.findMany({ where: { orderId } });

    for (const item of items) {
      const inventory = await first.inventory.findFirstOrThrow({
        where: { variantId: item.variantId },
      });
      await first.inventoryReservation.create({
        data: {
          orderItemId: item.id,
          inventoryId: inventory.id,
          quantity: item.quantity,
          status: 'ACTIVE',
        },
      });
      await first.inventory.update({
        where: { id: inventory.id },
        data: { quantityReserved: { increment: item.quantity } },
      });
    }
  }

  it('takes stock only on payment, once even if repeated', async () => {
    const a = await stockedVariant(10);
    const b = await stockedVariant(10);
    const order = await placeOrder([
      [a, 2],
      [b, 1],
    ]);

    expect(await stock(a)).toEqual([10, 0]);
    expect(await reservations(order.id)).toHaveLength(0);

    await pay(order.trackId);
    expect((await pay(order.trackId)).alreadyCompleted).toBe(true);

    expect(await status(order.id)).toBe('PAID');
    expect(await stock(a)).toEqual([8, 0]);
    expect(await stock(b)).toEqual([9, 0]);
    expect(await sales(order.id)).toBe(2);
  }, 60_000);

  it('applies two concurrent confirmations of one order once', async () => {
    const variant = await stockedVariant(5);
    const order = await placeOrder([[variant, 2]]);

    const results = await Promise.all([
      pay(order.trackId, first),
      pay(order.trackId, second),
    ]);

    expect(results.map((item) => item.alreadyCompleted).sort()).toEqual([
      false,
      true,
    ]);
    expect(await stock(variant)).toEqual([3, 0]);
    expect(await sales(order.id)).toBe(1);
  }, 60_000);

  it('sells the last unit to only one of two concurrent payments', async () => {
    const variant = await stockedVariant(1);
    // Both can order it: nothing is held
    const orders = [
      await placeOrder([[variant, 1]]),
      await placeOrder([[variant, 1]]),
    ];

    const results = await Promise.allSettled([
      pay(orders[0].trackId, first),
      pay(orders[1].trackId, second),
    ]);

    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    const lost = results.find((item) => item.status === 'rejected');
    const reason = (lost as PromiseRejectedResult).reason;
    expect(reason.getResponse().code).toBe('INSUFFICIENT_STOCK');
    expect(await stock(variant)).toEqual([0, 0]);
    expect([await status(orders[0].id), await status(orders[1].id)].sort())
      .toEqual(['PAID', 'PENDING']);
  }, 60_000);

  it('rolls everything back when one item is sold out', async () => {
    const a = await stockedVariant(10);
    const b = await stockedVariant(10);
    const order = await placeOrder([
      [a, 2],
      [b, 1],
    ]);
    await first.inventory.updateMany({
      where: { variantId: b },
      data: { quantityOnHand: 0 },
    });

    await expect(pay(order.trackId)).rejects.toThrow();

    expect(await status(order.id)).toBe('PENDING');
    expect(await stock(a)).toEqual([10, 0]);
    expect(await stock(b)).toEqual([0, 0]);
    expect(await sales(order.id)).toBe(0);
    expect(
      await first.payment.count({
        where: { orderId: order.id, status: 'PAID' },
      }),
    ).toBe(0);
  }, 60_000);

  it('releases the old hold of an order when it is paid', async () => {
    const variant = await stockedVariant(2);
    const order = await placeOrder([[variant, 2]]);
    await reserve(order.id);

    await pay(order.trackId);

    expect(await stock(variant)).toEqual([0, 0]);
    expect((await reservations(order.id))[0].status).toBe('RELEASED');
  }, 60_000);

  it('lets either payment or expiry win, never both', async () => {
    const variant = await stockedVariant(5);
    const order = await placeOrder([[variant, 2]]);
    // Not due for the payment (real clock), due for this expiry run
    const later = new Date(Date.now() + 2 * TTL_MINUTES * 60_000);

    await Promise.allSettled([
      pay(order.trackId, first),
      services(second).expiry.expireDueOrders(later),
    ]);

    const paid = (await status(order.id)) === 'PAID';
    if (!paid) expect(await status(order.id)).toBe('CANCELLED');
    expect(await stock(variant)).toEqual(paid ? [3, 0] : [5, 0]);
    expect(await sales(order.id)).toBe(paid ? 1 : 0);
  }, 60_000);

  it('expires an order once when two runs overlap', async () => {
    const variant = await stockedVariant(5);
    const due = await placeOrder([[variant, 2]]);
    const other = await placeOrder([[variant, 1]]);
    await reserve(due.id);
    await age(due.id);

    const counts = await Promise.all([
      services(first).expiry.expireDueOrders(),
      services(second).expiry.expireDueOrders(),
    ]);

    expect(counts[0] + counts[1]).toBe(1);
    expect(await status(due.id)).toBe('CANCELLED');
    expect(await status(other.id)).toBe('PENDING');
    expect(await stock(variant)).toEqual([5, 0]);
    await expect(pay(due.trackId)).rejects.toThrow();
  }, 60_000);

  it('keeps cancel and payment of one order consistent', async () => {
    const variant = await stockedVariant(5);
    const order = await placeOrder([[variant, 2]]);

    const results = await Promise.allSettled([
      services(first).orders.cancelMyOrder(order.userId, order.id),
      pay(order.trackId, second),
    ]);

    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    const paid = (await status(order.id)) === 'PAID';
    expect(await stock(variant)).toEqual(paid ? [3, 0] : [5, 0]);
  }, 60_000);
});
