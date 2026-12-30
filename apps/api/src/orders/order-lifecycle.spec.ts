import { ConflictException } from '@nestjs/common';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MockPaymentGateway } from '../payments/mock-payment.gateway.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  isTransactionConflict,
  serializableTransaction,
} from '../prisma/transaction-retry.js';
import { expiryCutoff, paymentTtlMinutes } from './order-lifecycle.js';
import { OrderExpiryService } from './order-expiry.service.js';

// An in-memory stand-in for the few Prisma calls of the order lifecycle.
// Transactions run one at a time and roll back on error. It proves the logic,
// NOT SQL Server locking: see order-lifecycle.integration.spec.ts for that.
type Row = Record<string, any>;
type FullOrder = {
  id: string;
  createdAt: Date;
  payments: Row[];
  items: Row[];
};

const amount = { equals: () => true, toString: () => '1000' };

const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([key, expected]) => {
    if (key === 'OR') {
      return (expected as Row[]).some((part) => matches(row, part));
    }

    const actual = row[key];

    if (expected === null || typeof expected !== 'object') {
      return actual === expected;
    }

    if (expected instanceof Date) {
      return actual.getTime() === expected.getTime();
    }

    if ('none' in expected) {
      return !actual.some((item: Row) => matches(item, expected.none));
    }

    return Object.entries(expected as Row).every(([operator, value]) => {
      if (operator === 'gte') return actual >= value;
      if (operator === 'gt') return actual > value;
      if (operator === 'lte') return actual <= value;
      if (operator === 'not') return actual !== value;
      throw new Error(`unsupported operator ${operator}`);
    });
  });

const applyData = (row: Row, data: Row) => {
  for (const [key, value] of Object.entries(data)) {
    if (value?.increment !== undefined) row[key] += value.increment;
    else if (value?.decrement !== undefined) row[key] -= value.decrement;
    else row[key] = value;
  }
};

// Deep copy for rollback; `amount` (a Decimal stand-in) is never changed
const clone = (value: unknown): unknown => {
  if (value === amount) return value;
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(clone);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, clone(item)]),
  );
};

function createDatabase() {
  const state = {
    orders: [] as Row[],
    payments: [] as Row[],
    reservations: [] as Row[],
    inventory: [] as Row[],
    movements: [] as Row[],
  };

  // Set to make the next matching write fail
  const failures: Record<string, unknown> = {};
  let queue: Promise<unknown> = Promise.resolve();

  const fail = (name: string) => {
    const error = failures[name];
    if (error) {
      delete failures[name];
      throw error;
    }
  };

  const fullOrder = (order: Row): FullOrder => ({
    ...order,
    id: order.id,
    createdAt: order.createdAt,
    payments: state.payments.filter((item) => item.orderId === order.id),
    items: order.items.map((item: Row) => ({
      ...item,
      reservations: state.reservations
        .filter((row) => row.orderItemId === item.id)
        .map((row) => ({
          ...row,
          inventory: state.inventory.find((inv) => inv.id === row.inventoryId),
        })),
    })),
  });

  const updateMany = (name: keyof typeof state) => async (args: Row) => {
    fail(`${name}.updateMany`);
    const rows = state[name].filter((row) => matches(row, args.where));
    rows.forEach((row) => applyData(row, args.data));
    return { count: rows.length };
  };

  const findOrders = (where: Row) =>
    state.orders.map(fullOrder).filter((row) => matches(row, where));

  const paymentWithOrder = (payment: Row | undefined) =>
    payment
      ? {
          ...payment,
          order: state.orders.find((order) => order.id === payment.orderId),
        }
      : null;

  const client = {
    order: {
      findUnique: async ({ where }: Row) => findOrders(where)[0] ?? null,
      findFirst: async ({ where }: Row) => findOrders(where)[0] ?? null,
      findMany: async ({ where, take }: Row) =>
        findOrders(where)
          .sort(
            (a, b) =>
              a.createdAt.getTime() - b.createdAt.getTime() ||
              a.id.localeCompare(b.id),
          )
          .slice(0, take),
      updateMany: updateMany('orders'),
    },
    payment: {
      findFirst: async ({ where }: Row) =>
        paymentWithOrder(state.payments.find((row) => matches(row, where))),
      findUnique: async ({ where }: Row) =>
        paymentWithOrder(state.payments.find((row) => matches(row, where))),
      updateMany: updateMany('payments'),
    },
    inventoryReservation: { updateMany: updateMany('reservations') },
    inventory: {
      findMany: async ({ where }: Row) =>
        state.inventory
          .filter((row) => row.variantId === where.variantId)
          .sort((a, b) => a.warehouseId.localeCompare(b.warehouseId))
          .map((row) => ({ ...row })),
      updateMany: updateMany('inventory'),
    },
    stockMovement: {
      create: async ({ data }: Row) => {
        fail('movements.create');
        state.movements.push(data);
        return data;
      },
    },
  };

  const prisma = {
    ...client,
    $transaction: <T>(work: (tx: typeof client) => Promise<T>): Promise<T> => {
      const run = async () => {
        const snapshot = clone(state) as typeof state;
        try {
          fail('transaction');
          return await work(client);
        } catch (error) {
          Object.assign(state, snapshot);
          throw error;
        }
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };

  return { state, failures, prisma: prisma as unknown as PrismaService };
}

const MINUTE = 60_000;

describe('order lifecycle', () => {
  let db: ReturnType<typeof createDatabase>;
  let gateway: MockPaymentGateway;
  let payments: PaymentsService;
  let expiry: OrderExpiryService;

  // An unpaid order of two items (2 + 1 units). `reserved` makes it an order
  // from before checkout stopped holding stock.
  async function addOrder(id: string, ageMinutes = 0, reserved = false) {
    const items = [
      { id: `${id}-item-a`, variantId: 'variant-a', quantity: 2 },
      { id: `${id}-item-b`, variantId: 'variant-b', quantity: 1 },
    ];

    db.state.orders.push({
      id,
      orderNumber: `ORD-${id}`,
      status: 'PENDING',
      grandTotal: amount,
      currencyCode: 'IRT',
      createdAt: new Date(Date.now() - ageMinutes * MINUTE),
      items,
    });

    for (const [index, item] of (reserved ? items : []).entries()) {
      const inventoryId = index ? 'inventory-b' : 'inventory-a';

      db.state.reservations.push({
        id: `${id}-reservation-${index}`,
        orderItemId: item.id,
        inventoryId,
        quantity: item.quantity,
        status: 'ACTIVE',
      });
      db.state.inventory.find(
        (row) => row.id === inventoryId,
      )!.quantityReserved += item.quantity;
    }

    const { trackId } = await gateway.requestPayment({
      paymentId: `${id}-payment`,
      orderId: id,
      orderNumber: id,
      amountRial: '10000',
      description: '',
      callbackUrl: '',
    });

    db.state.payments.push({
      id: `${id}-payment`,
      orderId: id,
      provider: 'MOCK',
      status: 'PENDING',
      amount,
      currencyCode: 'IRT',
      authority: trackId,
      paidAt: null,
    });

    return trackId;
  }

  const pay = (trackId: string) =>
    payments.completeMockPayment(trackId, 'SUCCESS');
  const stock = () =>
    db.state.inventory.map((row) => [row.quantityOnHand, row.quantityReserved]);
  const order = (id: string) => db.state.orders.find((row) => row.id === id)!;
  const setStock = (a: number, b: number) => {
    db.state.inventory[0].quantityOnHand = a;
    db.state.inventory[1].quantityOnHand = b;
  };

  const untouched = () => {
    expect(order('o1').status).toBe('PENDING');
    expect(db.state.payments[0].status).toBe('PENDING');
    expect(stock()).toEqual([
      [10, 0],
      [10, 0],
    ]);
    expect(db.state.movements).toHaveLength(0);
  };

  beforeEach(() => {
    vi.stubEnv('MOCK_PAYMENTS_ENABLED', 'true');
    vi.stubEnv('ORDER_PAYMENT_TTL_MINUTES', '');

    db = createDatabase();
    for (const key of ['a', 'b']) {
      db.state.inventory.push({
        id: `inventory-${key}`,
        variantId: `variant-${key}`,
        warehouseId: 'w',
        quantityOnHand: 10,
        quantityReserved: 0,
      });
    }
    gateway = new MockPaymentGateway();
    payments = new PaymentsService(db.prisma, gateway);
    expiry = new OrderExpiryService(db.prisma);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('takes stock only when paid, and only once', async () => {
    const trackId = await addOrder('o1');
    untouched();

    expect((await pay(trackId)).status).toBe('PAID');
    expect((await pay(trackId)).alreadyCompleted).toBe(true);

    expect(order('o1').status).toBe('PAID');
    expect(stock()).toEqual([
      [8, 0],
      [9, 0],
    ]);
    expect(db.state.movements.map((row) => row.quantityDelta)).toEqual([
      -2, -1,
    ]);
  });

  it('applies two parallel results only once', async () => {
    const trackId = await addOrder('o1');

    const results = await Promise.all([pay(trackId), pay(trackId)]);

    expect(results.map((item) => item.alreadyCompleted).sort()).toEqual([
      false,
      true,
    ]);
    expect(stock()).toEqual([
      [8, 0],
      [9, 0],
    ]);
  });

  it('lets the first payment take the last units', async () => {
    setStock(2, 1);
    const first = await addOrder('o1');
    const second = await addOrder('o2');

    const results = await Promise.allSettled([pay(first), pay(second)]);

    expect(results.map((item) => item.status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const error = (results[1] as PromiseRejectedResult).reason;
    expect(error).toBeInstanceOf(ConflictException);
    expect(order('o2').status).toBe('PENDING');
    expect(db.state.payments[1].status).toBe('PENDING');
    expect(stock()).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });

  it('takes nothing when only some items are available', async () => {
    const trackId = await addOrder('o1');
    setStock(10, 0);

    await expect(pay(trackId)).rejects.toThrow(ConflictException);

    setStock(10, 10);
    untouched();
    // The same payment goes through once stock is back
    expect((await pay(trackId)).status).toBe('PAID');
  });

  it('does not sell units that are reserved by someone else', async () => {
    const legacy = await addOrder('o1', 0, true);
    setStock(3, 1);
    const trackId = await addOrder('o2');

    await expect(pay(trackId)).rejects.toThrow(ConflictException);
    expect((await pay(legacy)).status).toBe('PAID');

    expect(stock()).toEqual([
      [1, 0],
      [0, 0],
    ]);
    expect(db.state.reservations.map((row) => row.status)).toEqual([
      'RELEASED',
      'RELEASED',
    ]);
  });

  it('refuses inconsistent reservation records', async () => {
    const trackId = await addOrder('o1', 0, true);
    db.state.reservations[0].quantity = 1;

    await expect(pay(trackId)).rejects.toThrow('stock records are not valid');
    expect(order('o1').status).toBe('PENDING');
  });

  it('reports a database failure as itself, not as success', async () => {
    const trackId = await addOrder('o1');
    db.failures['movements.create'] = new Error('disk full');

    await expect(pay(trackId)).rejects.toThrow('disk full');
    untouched();
  });

  it('repeats a transaction conflict without applying it twice', async () => {
    const trackId = await addOrder('o1');
    db.failures['orders.updateMany'] = { code: 'P2034' };

    expect((await pay(trackId)).status).toBe('PAID');
    expect(stock()).toEqual([
      [8, 0],
      [9, 0],
    ]);
    expect(db.state.movements).toHaveLength(2);
  });

  it('does not advance a cancelled or an expired order', async () => {
    const cancelled = await addOrder('o1');
    order('o1').status = 'CANCELLED';
    await expect(pay(cancelled)).rejects.toThrow(ConflictException);

    const late = await addOrder('o2', 30);
    await expect(pay(late)).rejects.toThrow('Order has expired');
    expect(order('o2').status).toBe('PENDING');
    expect(db.state.movements).toHaveLength(0);
  });

  it('cancels unpaid orders after 30 minutes, exactly once', async () => {
    await addOrder('o1', 31);
    await addOrder('o2', 29);
    await addOrder('o3', 90, true);
    await addOrder('o4', 90);
    db.state.payments[3].status = 'PAID';

    const counts = await Promise.all([
      expiry.expireDueOrders(),
      expiry.expireDueOrders(),
    ]);
    expect(counts[0] + counts[1]).toBe(2);
    expect(await expiry.expireDueOrders()).toBe(0);

    expect(db.state.orders.map((row) => row.status)).toEqual([
      'CANCELLED',
      'PENDING',
      'CANCELLED',
      'PENDING',
    ]);
    // The old hold of o3 is back
    expect(stock()).toEqual([
      [10, 0],
      [10, 0],
    ]);
  });

  it('keeps an expiry failure whole and retries it later', async () => {
    await addOrder('o1', 31);
    db.failures['orders.updateMany'] = new Error('connection lost');

    expect(await expiry.expireDueOrders()).toBe(0);
    untouched();

    expect(await expiry.expireDueOrders()).toBe(1);
    expect(order('o1').status).toBe('CANCELLED');
  });

  it('never cancels an order that was paid', async () => {
    const trackId = await addOrder('o1');

    await pay(trackId);

    const later = new Date(Date.now() + 31 * MINUTE);
    expect(await expiry.expireDueOrders(later)).toBe(0);
    expect(order('o1').status).toBe('PAID');
  });

  it('expires at the exact boundary and not before it', () => {
    const now = new Date('2026-01-01T00:30:00.000Z');

    expect(expiryCutoff(now, 30).toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('defaults to 30 minutes, accepts an override, rejects bad values', async () => {
    expect(paymentTtlMinutes('')).toBe(30);
    expect(paymentTtlMinutes('45')).toBe(45);
    for (const value of ['0', '-1', '1.5', 'abc', '999999']) {
      expect(() => paymentTtlMinutes(value)).toThrow();
    }

    vi.stubEnv('ORDER_PAYMENT_TTL_MINUTES', '60');
    await addOrder('o1', 45);
    expect(await expiry.expireDueOrders()).toBe(0);
  });
});

describe('transaction conflicts', () => {
  const host = (...errors: unknown[]) => {
    const attempts = { count: 0 };
    return {
      attempts,
      prisma: {
        $transaction: async () => {
          const error = errors[attempts.count++];
          if (error) throw error;
          return 'done' as never;
        },
      },
    };
  };
  const conflict = { code: 'P2034' };

  it('recognizes only real write conflicts', () => {
    expect(isTransactionConflict(conflict)).toBe(true);
    expect(
      isTransactionConflict({
        name: 'DriverAdapterError',
        cause: { kind: 'TransactionWriteConflict' },
      }),
    ).toBe(true);

    for (const error of [
      null,
      new Error('P2034'),
      { code: 'P2002' },
      { code: 'P2028' },
      new ConflictException('stock'),
    ]) {
      expect(isTransactionConflict(error)).toBe(false);
    }
  });

  it('retries a conflict and then succeeds', async () => {
    const { prisma, attempts } = host(conflict, conflict);

    expect(await serializableTransaction(prisma, async () => 'x')).toBe('done');
    expect(attempts.count).toBe(3);
  });

  it('stops after three attempts with a 409', async () => {
    const { prisma, attempts } = host(conflict, conflict, conflict, conflict);

    await expect(
      serializableTransaction(prisma, async () => 'x'),
    ).rejects.toThrow(ConflictException);
    expect(attempts.count).toBe(3);
  });

  it('does not retry any other error', async () => {
    const { prisma, attempts } = host(new Error('out of stock'));

    await expect(
      serializableTransaction(prisma, async () => 'x'),
    ).rejects.toThrow('out of stock');
    expect(attempts.count).toBe(1);
  });
});
