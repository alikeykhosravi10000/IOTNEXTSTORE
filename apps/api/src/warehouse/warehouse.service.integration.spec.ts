import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { PrismaService } from '../prisma/prisma.service.js';
import { WarehouseService } from './warehouse.service.js';

// Runs only against a disposable SQL Server database with all migrations
// applied. Without TEST_DATABASE_URL the whole suite is skipped.
const databaseUrl = process.env.TEST_DATABASE_URL?.trim();

describe.skipIf(!databaseUrl)('warehouse integrity on a real database', () => {
  // Two clients with their own connection pools, like two API instances
  let first: PrismaService;
  let second: PrismaService;
  let userId: string;
  let productId: string;
  const warehouseIds: string[] = [];

  const service = (client = first) => new WarehouseService(client);
  const user = () => ({ id: userId }) as never;

  async function warehouse() {
    const row = await first.warehouse.create({
      data: { code: `T-${randomUUID()}`, name: 'Warehouse test' },
    });
    warehouseIds.push(row.id);
    return row.id;
  }

  async function variant() {
    const row = await first.productVariant.create({
      data: { productId, sku: `WH-${randomUUID()}`, name: 'Default', price: '1000' },
    });
    return row.id;
  }

  async function stocked(quantityOnHand: number) {
    const ids = { variantId: await variant(), warehouseId: await warehouse() };
    await first.inventory.create({ data: { ...ids, quantityOnHand } });
    return ids;
  }

  const rows = (variantId: string) =>
    first.inventory.findMany({ where: { variantId } });
  const total = async (variantId: string) =>
    (await rows(variantId)).reduce((sum, row) => sum + row.quantityOnHand, 0);
  const moved = async (variantId: string) =>
    (await first.stockMovement.findMany({ where: { variantId } })).map(
      (row) => row.quantityDelta,
    );
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const succeeded = (results: PromiseSettledResult<unknown>[]) =>
    results.filter((result) => result.status === 'fulfilled').length;

  beforeAll(async () => {
    // This suite writes rows, so refuse anything that is not clearly a test DB
    if (!/(database|initial catalog)=[^;]*test/i.test(databaseUrl!)) {
      throw new Error('TEST_DATABASE_URL must name a database containing "test"');
    }

    const { PrismaMssql } = await import('@prisma/adapter-mssql');
    const { PrismaClient } = await import('../generated/prisma/client.js');
    const connect = () =>
      new PrismaClient({
        adapter: new PrismaMssql(databaseUrl!),
      }) as unknown as PrismaService;

    first = connect();
    second = connect();

    userId = (
      await first.user.create({
        data: { email: `wh-${randomUUID()}@test.invalid`, passwordHash: 'not-a-usable-hash' },
      })
    ).id;
    productId = (
      await first.product.create({
        data: { name: 'Warehouse test', slug: `wh-test-${randomUUID()}` },
      })
    ).id;
  });

  afterAll(async () => {
    if (productId) {
      const where = { warehouseId: { in: warehouseIds } };
      await first.warehouseOperation.deleteMany({ where: { userId } });
      await first.stockMovement.deleteMany({ where });
      await first.inventory.deleteMany({ where });
      await first.warehouse.deleteMany({ where: { id: { in: warehouseIds } } });
      await first.productVariant.deleteMany({ where: { productId } });
      await first.product.delete({ where: { id: productId } });
      await first.user.delete({ where: { id: userId } });
    }

    await first?.$disconnect();
    await second?.$disconnect();
  });

  it('applies one key once across instances and replays it', async () => {
    const ids = await stocked(0);
    const request = { ...ids, idempotencyKey: randomUUID(), quantity: 4 };

    const results = await Promise.allSettled(
      [first, second, first, second].map((client) =>
        service(client).stockIn(request, user()),
      ),
    );

    expect(succeeded(results)).toBeGreaterThan(0);
    await service(second).stockIn(request, user());
    expect(await total(ids.variantId)).toBe(4);
    expect(await moved(ids.variantId)).toEqual([4]);
  }, 60_000);

  it('has a unique constraint on the key', async () => {
    const data = {
      userId,
      idempotencyKey: randomUUID(),
      operationType: 'STOCK_IN',
      requestHash: 'x',
      response: '{}',
    };
    await first.warehouseOperation.create({ data });
    await expect(first.warehouseOperation.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('creates one inventory row for concurrent first stock ins', async () => {
    const ids = { variantId: await variant(), warehouseId: await warehouse() };

    const results = await Promise.allSettled(
      [first, second, first, second].map((client) =>
        service(client).stockIn(
          { ...ids, idempotencyKey: randomUUID(), quantity: 1 },
          user(),
        ),
      ),
    );

    expect(succeeded(results)).toBeGreaterThan(0);
    expect(await rows(ids.variantId)).toHaveLength(1);
    expect(await total(ids.variantId)).toBe(succeeded(results));
    expect(sum(await moved(ids.variantId))).toBe(succeeded(results));
  }, 60_000);

  it('never oversells under concurrent stock outs', async () => {
    const ids = await stocked(5);

    const results = await Promise.allSettled(
      [first, second, first, second].map((client) =>
        service(client).stockOut(
          { ...ids, idempotencyKey: randomUUID(), quantity: 3 },
          user(),
        ),
      ),
    );

    expect(succeeded(results)).toBe(1);
    expect(await total(ids.variantId)).toBe(2);
    expect(await moved(ids.variantId)).toEqual([-3]);
  }, 60_000);

  it('keeps the total under opposite concurrent transfers', async () => {
    const source = await stocked(5);
    const other = await warehouse();
    await first.inventory.create({
      data: { variantId: source.variantId, warehouseId: other, quantityOnHand: 5 },
    });
    const transfer = (client: PrismaService, from: string, to: string) =>
      service(client).transferStock(
        {
          idempotencyKey: randomUUID(),
          variantId: source.variantId,
          sourceWarehouseId: from,
          destinationWarehouseId: to,
          quantity: 4,
        },
        user(),
      );

    const results = await Promise.allSettled([
      transfer(first, source.warehouseId, other),
      transfer(second, other, source.warehouseId),
      transfer(first, source.warehouseId, other),
      transfer(second, other, source.warehouseId),
    ]);

    expect(await total(source.variantId)).toBe(10);
    expect((await rows(source.variantId)).every((row) => row.quantityOnHand >= 0)).toBe(true);
    expect(await moved(source.variantId)).toHaveLength(2 * succeeded(results));
    expect(sum(await moved(source.variantId))).toBe(0);
  }, 60_000);

  it('rolls back a real failure after the stock was changed', async () => {
    const ids = await stocked(5);
    const idempotencyKey = randomUUID();
    // No such user: the movement insert breaks its foreign key
    const nobody = { id: randomUUID() } as never;

    await expect(
      service().stockOut({ ...ids, idempotencyKey, quantity: 2 }, nobody),
    ).rejects.toThrow();

    expect(await total(ids.variantId)).toBe(5);
    expect(await moved(ids.variantId)).toEqual([]);
    expect(await first.warehouseOperation.count({ where: { idempotencyKey } })).toBe(0);
  }, 60_000);

  it('never leaves stock in a warehouse deactivated at the same time', async () => {
    for (let round = 0; round < 10; round += 1) {
      const ids = { variantId: await variant(), warehouseId: await warehouse() };

      await Promise.allSettled([
        service(first).stockIn({ ...ids, idempotencyKey: randomUUID(), quantity: 1 }, user()),
        service(second).updateWarehouse(ids.warehouseId, { isActive: false }),
      ]);

      const { isActive } = await first.warehouse.findUniqueOrThrow({
        where: { id: ids.warehouseId },
      });
      expect(isActive || (await total(ids.variantId)) === 0).toBe(true);
    }
  }, 120_000);

  it('lets either the operation or its cancellation win, never both', async () => {
    for (let round = 0; round < 10; round += 1) {
      const ids = await stocked(5);
      const idempotencyKey = randomUUID();

      await Promise.allSettled([
        service(first).stockOut({ ...ids, idempotencyKey, quantity: 2 }, user()),
        service(second).cancelOperation({ idempotencyKey }, user()),
      ]);

      // Settles the key if both attempts above ended in a conflict
      const { applied } = await service().cancelOperation({ idempotencyKey }, user());
      expect(await total(ids.variantId)).toBe(applied ? 3 : 5);
      expect(await moved(ids.variantId)).toEqual(applied ? [-2] : []);
    }
  }, 120_000);
});
