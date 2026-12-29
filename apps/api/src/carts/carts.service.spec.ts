import { ConflictException } from '@nestjs/common';

import { beforeEach, describe, expect, it } from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import { CartsService } from './carts.service.js';

type CartRow = {
  id: string;
  userId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

type ItemRow = {
  id: string;
  cartId: string;
  variantId: string;
  quantity: number;
};

// Lets parallel calls interleave, as separate database round trips would
const roundTrip = () => new Promise<void>((resolve) => setImmediate(resolve));

const dbError = (code: string) => Object.assign(new Error(code), { code });

// In-memory stand-in for the tables used here, including the two unique
// indexes and the row lock that an UPDATE holds until its transaction ends.
function createFakeDb() {
  const carts: CartRow[] = [];
  const items: ItemRow[] = [];
  const locks = new Map<string, Promise<void>>();
  const control = {
    stock: 100,
    deadlocks: 0,
    beforeTransaction: undefined as undefined | (() => void),
  };
  let nextId = 0;

  const matches = (row: object, where: object) =>
    Object.entries(where).every(
      ([key, value]) => (row as Record<string, unknown>)[key] === value,
    );

  const variant = () => ({
    id: 'variant-1',
    name: 'Variant',
    sku: 'SKU-1',
    price: 10,
    compareAtPrice: null,
    currencyCode: 'IRT',
    isActive: true,
    product: { id: 'p', name: 'P', slug: 'p', isActive: true, images: [] },
    inventories: [{ quantityOnHand: control.stock, quantityReserved: 0 }],
  });

  const delegates = {
    cart: {
      findFirst: async ({ where }: any) => {
        await roundTrip();
        return carts.find((row) => matches(row, where)) ?? null;
      },
      create: async ({ data }: any) => {
        await roundTrip();

        if (
          carts.some(
            (row) => row.userId === data.userId && row.status === 'ACTIVE',
          )
        ) {
          throw dbError('P2002');
        }

        const row = {
          id: `cart-${++nextId}`,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        carts.push(row);
        return row;
      },
      findUnique: async ({ where }: any) => {
        const cart = carts.find((row) => row.id === where.id);

        return cart
          ? {
              ...cart,
              items: items
                .filter((item) => item.cartId === cart.id)
                .map((item) => ({ ...item, variant: variant() })),
            }
          : null;
      },
    },
    cartItem: {
      findUnique: async ({ where }: any) => {
        await roundTrip();
        const row = items.find((item) =>
          matches(item, where.cartId_variantId),
        );
        return row ? { ...row } : null;
      },
      findFirst: async ({ where }: any) => {
        await roundTrip();
        const row = items.find((item) => matches(item, where));
        return row ? { ...row } : null;
      },
      create: async ({ data }: any) => {
        await roundTrip();

        if (
          items.some((item) =>
            matches(item, {
              cartId: data.cartId,
              variantId: data.variantId,
            }),
          )
        ) {
          throw dbError('P2002');
        }

        items.push({ id: `item-${++nextId}`, ...data });
      },
      update: async ({ where, data }: any) => {
        await roundTrip();
        const row = items.find((item) => item.id === where.id);
        if (!row) throw dbError('P2025');
        Object.assign(row, data);
      },
      delete: async ({ where }: any) => {
        const index = items.findIndex((item) => item.id === where.id);
        if (index < 0) throw dbError('P2025');
        items.splice(index, 1);
      },
      deleteMany: async ({ where }: any) => {
        for (let index = items.length - 1; index >= 0; index -= 1) {
          if (items[index].cartId === where.cartId) items.splice(index, 1);
        }
      },
    },
    productVariant: { findFirst: async () => variant() },
    inventory: { findMany: async () => variant().inventories },
  };

  const prisma = {
    ...delegates,
    $transaction: async (work: (tx: any) => Promise<unknown>) => {
      control.beforeTransaction?.();

      if (control.deadlocks > 0) {
        control.deadlocks -= 1;
        throw dbError('P2034');
      }

      let unlock: (() => void) | undefined;

      const tx = {
        ...delegates,
        cart: {
          ...delegates.cart,
          updateMany: async ({ where, data }: any) => {
            const previous = locks.get(where.id) ?? Promise.resolve();
            const held = new Promise<void>((resolve) => (unlock = resolve));
            locks.set(where.id, previous.then(() => held));
            await previous;

            const found = carts.filter((row) => matches(row, where));
            found.forEach((row) => Object.assign(row, data));
            return { count: found.length };
          },
        },
      };

      try {
        return await work(tx);
      } finally {
        unlock?.();
      }
    },
  };

  return { prisma, carts, items, control };
}

describe('CartsService concurrency', () => {
  let db: ReturnType<typeof createFakeDb>;
  let service: CartsService;

  const userId = 'user-1';
  const add = (quantity = 1) =>
    service.addItem(userId, { variantId: 'variant-1', quantity });
  const activeCarts = () => db.carts.filter((row) => row.status === 'ACTIVE');
  const tenTimes = <T>(run: () => Promise<T>) =>
    Promise.all(Array.from({ length: 10 }, run));

  beforeEach(() => {
    db = createFakeDb();
    service = new CartsService(db.prisma as unknown as PrismaService);
  });

  it('creates one active cart for parallel requests', async () => {
    const results = await tenTimes(() => service.getCart(userId));

    expect(activeCarts()).toHaveLength(1);
    expect(new Set(results.map((cart) => cart.id)).size).toBe(1);
  });

  it('adds the same new item in parallel without losing any', async () => {
    await tenTimes(() => add());

    expect(activeCarts()).toHaveLength(1);
    expect(db.items).toHaveLength(1);
    expect(db.items[0].quantity).toBe(10);
  });

  it('increments an existing item in parallel without losing any', async () => {
    await add(2);
    await Promise.all([1, 2, 3, 4, 5].map((quantity) => add(quantity)));

    expect(db.items[0].quantity).toBe(17);
  });

  it('never exceeds the stock with parallel requests', async () => {
    db.control.stock = 3;

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => add()),
    );

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(3);
    expect(db.items[0].quantity).toBe(3);
  });

  it('uses a new cart when checkout claims the old one first', async () => {
    await add();
    const old = activeCarts()[0];

    db.control.beforeTransaction = () => {
      old.status = 'CONVERTED';
      db.control.beforeTransaction = undefined;
    };
    await add(4);

    expect(activeCarts()).toHaveLength(1);
    expect(activeCarts()[0].id === old.id).toBe(false);
    expect(
      db.items.find((item) => item.cartId === old.id)?.quantity,
    ).toBe(1);
    expect(
      db.items.find((item) => item.cartId === activeCarts()[0].id)?.quantity,
    ).toBe(4);
  });

  it('repeats a transaction that was a deadlock victim', async () => {
    db.control.deadlocks = 1;
    await add(2);

    expect(db.items[0].quantity).toBe(2);
  });

  it('reports a conflict when the deadlock keeps happening', async () => {
    db.control.deadlocks = 3;

    await expect(add()).rejects.toBeInstanceOf(ConflictException);
    expect(db.items).toHaveLength(0);
  });
});
