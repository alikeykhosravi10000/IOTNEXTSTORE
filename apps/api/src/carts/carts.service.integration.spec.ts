import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { PrismaService } from '../prisma/prisma.service.js';
import { CartsService } from './carts.service.js';

// Runs only against a disposable SQL Server database with all migrations
// applied. Without TEST_DATABASE_URL the whole suite is skipped.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();

const MIGRATION = new URL(
  '../../prisma/migrations/20261229120000_one_active_cart_per_user/migration.sql',
  import.meta.url,
);

describe.skipIf(!databaseUrl)('CartsService on a real database', () => {
  // Two clients with their own connection pools, like two API instances
  let first: PrismaService;
  let second: PrismaService;
  let userId: string;
  let productId: string;
  let variantId: string;
  let warehouseId: string;

  // Alternates between the two instances
  const inParallel = <T>(run: (service: CartsService) => Promise<T>) =>
    Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        run(new CartsService(index % 2 ? second : first)),
      ),
    );

  const add = (service: CartsService) =>
    service.addItem(userId, { variantId, quantity: 1 });

  const activeCarts = () =>
    first.cart.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { items: true },
    });

  const clearCarts = async () => {
    await first.cartItem.deleteMany({ where: { cart: { userId } } });
    await first.cart.deleteMany({ where: { userId } });
  };

  beforeAll(async () => {
    // This suite writes rows, so refuse anything that is not clearly a test DB
    if (!/(database|initial catalog)=[^;]*test/i.test(databaseUrl!)) {
      throw new Error(
        'TEST_DATABASE_URL must name a database containing "test"',
      );
    }

    const { PrismaMssql } = await import('@prisma/adapter-mssql');
    const { PrismaClient } = await import('../generated/prisma/client.js');

    const connect = () =>
      new PrismaClient({
        adapter: new PrismaMssql(databaseUrl!),
      }) as unknown as PrismaService;

    first = connect();
    second = connect();

    const suffix = randomUUID();

    const user = await first.user.create({
      data: {
        email: `cart-${suffix}@test.invalid`,
        passwordHash: 'not-a-usable-hash',
      },
    });
    userId = user.id;

    const product = await first.product.create({
      data: { name: 'Cart test', slug: `cart-test-${suffix}` },
    });
    productId = product.id;

    const variant = await first.productVariant.create({
      data: {
        productId,
        sku: `CART-${suffix}`,
        name: 'Default',
        price: '1000',
      },
    });
    variantId = variant.id;

    const warehouse = await first.warehouse.create({
      data: { code: `T-${suffix}`, name: 'Cart test' },
    });
    warehouseId = warehouse.id;

    await first.inventory.create({
      data: { variantId, warehouseId, quantityOnHand: 100 },
    });
  });

  beforeEach(async () => {
    await clearCarts();
  });

  afterAll(async () => {
    if (userId) {
      await clearCarts();
      await first.inventory.deleteMany({ where: { warehouseId } });
      await first.warehouse.deleteMany({ where: { id: warehouseId } });
      await first.productVariant.deleteMany({ where: { productId } });
      await first.product.deleteMany({ where: { id: productId } });
      await first.user.delete({ where: { id: userId } });
    }

    await first?.$disconnect();
    await second?.$disconnect();
  });

  it('creates one active cart for parallel requests', async () => {
    const results = await inParallel((service) => service.getCart(userId));

    expect(await activeCarts()).toHaveLength(1);
    expect(new Set(results.map((cart) => cart.id)).size).toBe(1);
  }, 30_000);

  it('adds the same new item in parallel without losing any', async () => {
    await inParallel(add);

    const carts = await activeCarts();

    expect(carts).toHaveLength(1);
    expect(carts[0].items).toHaveLength(1);
    expect(carts[0].items[0].quantity).toBe(8);
  }, 30_000);

  it('increments an existing item in parallel without losing any', async () => {
    await add(new CartsService(first));
    await inParallel(add);

    const carts = await activeCarts();

    expect(carts[0].items[0].quantity).toBe(9);
  }, 30_000);

  it('limits only ACTIVE carts to one per user', async () => {
    await first.cart.create({ data: { userId, status: 'CONVERTED' } });
    await first.cart.create({ data: { userId, status: 'CONVERTED' } });
    await first.cart.create({ data: { userId, status: 'ACTIVE' } });

    await expect(
      first.cart.create({ data: { userId, status: 'ACTIVE' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  }, 30_000);

  // Lives in this file because tests of one file run one after another: it
  // removes the unique index for a moment to recreate the old, broken data.
  it('merges duplicate active carts when the migration runs', async () => {
    const stocked = async (quantityOnHand: number) => {
      const variant = await first.productVariant.create({
        data: {
          productId,
          sku: `MERGE-${randomUUID()}`,
          name: 'Merge',
          price: '1000',
        },
      });

      await first.inventory.create({
        data: { variantId: variant.id, warehouseId, quantityOnHand },
      });

      return variant.id;
    };

    const shared = await stocked(100);
    const onlyOld = await stocked(100);
    const onlyNew = await stocked(100);
    const short = await stocked(5);
    const soldOut = await stocked(0);

    const cartWith = (
      status: string,
      day: number,
      items: Array<[string, number]>,
    ) =>
      first.cart.create({
        data: {
          userId,
          status,
          createdAt: new Date(Date.UTC(2026, 0, day)),
          items: {
            create: items.map(([variant, quantity]) => ({
              variantId: variant,
              quantity,
            })),
          },
        },
      });

    const snapshot = async (cartId: string) => {
      const cart = await first.cart.findUnique({
        where: { id: cartId },
        include: { items: true },
      });

      return {
        status: cart!.status,
        items: Object.fromEntries(
          cart!.items.map((item) => [item.variantId, item.quantity]),
        ),
      };
    };

    const restoreIndex = () =>
      first.$executeRawUnsafe(`
        IF NOT EXISTS (
          SELECT 1 FROM sys.indexes
          WHERE name = N'UX_Cart_OneActivePerUser'
            AND object_id = OBJECT_ID(N'dbo.Cart')
        )
        CREATE UNIQUE NONCLUSTERED INDEX [UX_Cart_OneActivePerUser]
        ON [dbo].[Cart] ([userId]) WHERE [status] = N'ACTIVE'`);

    await first.$executeRawUnsafe(
      'DROP INDEX [UX_Cart_OneActivePerUser] ON [dbo].[Cart]',
    );

    try {
      const converted = await cartWith('CONVERTED', 1, [[shared, 7]]);
      const abandoned = await cartWith('ABANDONED', 2, [[onlyOld, 9]]);
      const older = await cartWith('ACTIVE', 3, [
        [shared, 2],
        [onlyOld, 4],
        [short, 4],
        [soldOut, 2],
      ]);
      const middle = await cartWith('ACTIVE', 4, [[shared, 1]]);
      const newest = await cartWith('ACTIVE', 5, [
        [shared, 3],
        [onlyNew, 6],
        [short, 4],
        [soldOut, 3],
      ]);

      await first.$executeRawUnsafe(await readFile(MIGRATION, 'utf8'));

      expect(await snapshot(newest.id)).toEqual({
        status: 'ACTIVE',
        items: {
          [shared]: 6,
          [onlyOld]: 4,
          [onlyNew]: 6,
          // 4 + 4 limited to the stock of 5
          [short]: 5,
          // no stock: the larger of 2 and 3 stays visible in the cart
          [soldOut]: 3,
        },
      });
      expect((await snapshot(older.id)).status).toBe('ABANDONED');
      expect((await snapshot(middle.id)).status).toBe('ABANDONED');
      expect(await snapshot(converted.id)).toEqual({
        status: 'CONVERTED',
        items: { [shared]: 7 },
      });
      expect(await snapshot(abandoned.id)).toEqual({
        status: 'ABANDONED',
        items: { [onlyOld]: 9 },
      });
    } catch (error) {
      // The index cannot be built while duplicates exist
      await clearCarts();
      throw error;
    } finally {
      await restoreIndex();
    }
  }, 60_000);
});
