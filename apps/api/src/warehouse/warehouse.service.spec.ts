import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';

import type { PrismaService } from '../prisma/prisma.service.js';
import { WarehouseService } from './warehouse.service.js';

// An in-memory stand-in for Prisma. Transactions run one at a time and roll
// back on error. It shows what the service does, NOT how SQL Server locks.

type Warehouse = { id: string; name: string; isActive: boolean };
type Inventory = {
  id: string;
  variantId: string;
  warehouseId: string;
  quantityOnHand: number;
  quantityReserved: number;
};
type Movement = {
  id: string;
  variantId: string;
  warehouseId: string;
  movementType: string;
  quantityDelta: number;
  referenceType?: string;
  referenceId?: string;
};
type Operation = {
  id: string;
  userId: string;
  idempotencyKey: string;
  operationType: string;
  requestHash: string;
  response: string;
};
type Reservation = { inventoryId: string; status: string };
type Tables = {
  warehouse: Warehouse[];
  inventory: Inventory[];
  stockMovement: Movement[];
  warehouseOperation: Operation[];
  inventoryReservation: Reservation[];
};
type Pair = { variantId_warehouseId: { variantId: string; warehouseId: string } };

const failure = (code: string) => Object.assign(new Error(code), { code });

class FakeDb {
  tables: Tables = {
    warehouse: [],
    inventory: [],
    stockMovement: [],
    warehouseOperation: [],
    inventoryReservation: [],
  };
  isolationLevels: string[] = [];
  // Name of the write that fails, and how many such writes succeed first
  failOn?: { write: string; after: number };
  // This many commits end in a write conflict or deadlock
  conflicts = 0;
  // This many key lookups miss, as when two requests read at the same moment
  blindReads = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private sequence = 0;

  private write(name: string) {
    if (this.failOn?.write === name && this.failOn.after-- === 0) {
      this.failOn = undefined;
      throw failure(`failed ${name}`);
    }
  }

  private row(where: Pair) {
    const { variantId, warehouseId } = where.variantId_warehouseId;
    return this.tables.inventory.find(
      (item) => item.variantId === variantId && item.warehouseId === warehouseId,
    );
  }

  private readonly tx = {
    warehouse: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const found = this.tables.warehouse.find((item) => item.id === where.id);
        return found ? { ...found } : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Warehouse> }) => {
        this.write('warehouse.update');
        const found = this.tables.warehouse.find((item) => item.id === where.id)!;
        Object.assign(found, data);
        return { ...found };
      },
    },
    productVariant: {
      findUnique: async () => ({ isActive: true, product: { isActive: true } }),
    },
    inventory: {
      findFirst: async ({ where }: { where: { warehouseId: string } }) =>
        this.tables.inventory.find(
          (item) =>
            item.warehouseId === where.warehouseId &&
            (item.quantityOnHand !== 0 || item.quantityReserved !== 0),
        ) ?? null,
      findUnique: async ({ where }: { where: Pair }) => {
        const found = this.row(where);
        return found ? { ...found } : null;
      },
      findUniqueOrThrow: async ({ where }: { where: Pair }) => ({ ...this.row(where)! }),
      upsert: async (args: {
        where: Pair;
        create: Omit<Inventory, 'id'>;
        update: { quantityOnHand: { increment: number } };
      }) => {
        this.write('inventory.upsert');
        let found = this.row(args.where);
        if (found) {
          found.quantityOnHand += args.update.quantityOnHand.increment;
        } else {
          found = { id: `inv-${++this.sequence}`, ...args.create };
          this.tables.inventory.push(found);
        }
        return { ...found };
      },
      updateMany: async (args: {
        where: {
          variantId: string;
          warehouseId: string;
          quantityReserved: number;
          quantityOnHand: { gte: number };
        };
        data: { quantityOnHand: { decrement: number } };
      }) => {
        this.write('inventory.updateMany');
        const found = this.tables.inventory.find(
          (item) =>
            item.variantId === args.where.variantId &&
            item.warehouseId === args.where.warehouseId &&
            item.quantityReserved === args.where.quantityReserved &&
            item.quantityOnHand >= args.where.quantityOnHand.gte,
        );
        if (!found) return { count: 0 };
        found.quantityOnHand -= args.data.quantityOnHand.decrement;
        return { count: 1 };
      },
    },
    inventoryReservation: {
      findFirst: async ({ where }: { where: { inventory: { is: { warehouseId: string } } } }) =>
        this.tables.inventoryReservation.find(
          (reservation) =>
            reservation.status === 'ACTIVE' &&
            this.tables.inventory.some(
              (item) =>
                item.id === reservation.inventoryId &&
                item.warehouseId === where.inventory.is.warehouseId,
            ),
        ) ?? null,
    },
    stockMovement: {
      create: async ({ data }: { data: Omit<Movement, 'id'> }) => {
        this.write('stockMovement.create');
        const movement = { id: `move-${++this.sequence}`, ...data };
        this.tables.stockMovement.push(movement);
        return movement;
      },
    },
    warehouseOperation: {
      findUnique: async (args: {
        where: { idempotencyKey: string };
      }) => {
        if (this.blindReads > 0) {
          this.blindReads -= 1;
          return null;
        }
        return (
          this.tables.warehouseOperation.find(
            (item) => item.idempotencyKey === args.where.idempotencyKey,
          ) ?? null
        );
      },
      create: async ({ data }: { data: Operation }) => {
        const taken = this.tables.warehouseOperation.some(
          (item) => item.idempotencyKey === data.idempotencyKey,
        );
        if (taken) throw failure('P2002');
        this.tables.warehouseOperation.push({ ...data });
      },
      update: async ({ where, data }: { where: { id: string }; data: { response: string } }) => {
        this.write('warehouseOperation.update');
        this.tables.warehouseOperation.find((item) => item.id === where.id)!.response =
          data.response;
      },
    },
  };

  $transaction<T>(
    work: (tx: unknown) => Promise<T>,
    options: { isolationLevel: string },
  ): Promise<T> {
    const run = this.queue.then(async () => {
      this.isolationLevels.push(options.isolationLevel);
      const before = structuredClone(this.tables);
      try {
        const result = await work(this.tx);
        if (this.conflicts > 0) {
          this.conflicts -= 1;
          throw failure('P2034');
        }
        return result;
      } catch (error) {
        this.tables = before;
        throw error;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const MISSING = '99999999-9999-4999-8999-999999999999';
const VARIANT = '33333333-3333-4333-8333-333333333333';
const user = { id: 'admin-1' } as never;

let db: FakeDb;
let service: WarehouseService;
let keys = 0;

const key = () => `00000000-0000-4000-8000-${String(++keys).padStart(12, '0')}`;
const fresh = () => new WarehouseService(db as unknown as PrismaService);

const move = (quantity: number, warehouseId = A, idempotencyKey = key()) => ({
  idempotencyKey,
  variantId: VARIANT,
  warehouseId,
  quantity,
});
const shift = (quantity: number, from = A, to = B, idempotencyKey = key()) => ({
  idempotencyKey,
  variantId: VARIANT,
  sourceWarehouseId: from,
  destinationWarehouseId: to,
  quantity,
});

function stock(warehouseId: string, quantityOnHand: number, quantityReserved = 0) {
  db.tables.inventory.push({
    id: `seed-${warehouseId}-${db.tables.inventory.length}`,
    variantId: VARIANT,
    warehouseId,
    quantityOnHand,
    quantityReserved,
  });
}

const onHand = (warehouseId: string) =>
  db.tables.inventory.find((item) => item.warehouseId === warehouseId)?.quantityOnHand;
const deltas = () => db.tables.stockMovement.map((item) => item.quantityDelta);
const isActive = (id: string) =>
  db.tables.warehouse.find((item) => item.id === id)!.isActive;
const deactivate = (id = A) => service.updateWarehouse(id, { isActive: false });
const settled = async (work: Array<Promise<unknown>>) =>
  (await Promise.allSettled(work)).map((result) => result.status);

beforeEach(() => {
  db = new FakeDb();
  db.tables.warehouse.push(
    { id: A, name: 'A', isActive: true },
    { id: B, name: 'B', isActive: true },
  );
  service = fresh();
});

describe('warehouse deactivation', () => {
  it('deactivates an empty warehouse, twice without harm, and reactivates it', async () => {
    stock(A, 0);
    await deactivate();
    await deactivate();
    expect(isActive(A)).toBe(false);
    await service.updateWarehouse(A, { isActive: true });
    expect(isActive(A)).toBe(true);
  });

  it('rejects a warehouse where any product has stock', async () => {
    stock(A, 0);
    stock(A, 3);
    await expect(deactivate()).rejects.toThrow('دارای موجودی');
    expect(isActive(A)).toBe(true);
  });

  it('rejects negative and reserved quantities left by old data', async () => {
    stock(A, -1);
    stock(B, 0, 2);
    await expect(deactivate(A)).rejects.toBeInstanceOf(ConflictException);
    await expect(deactivate(B)).rejects.toBeInstanceOf(ConflictException);
  });

  it('is blocked by an ACTIVE reservation, not by a RELEASED one', async () => {
    stock(A, 0);
    const inventoryId = db.tables.inventory[0]!.id;
    db.tables.inventoryReservation.push({ inventoryId, status: 'RELEASED' });
    db.tables.inventoryReservation.push({ inventoryId, status: 'ACTIVE' });
    await expect(deactivate()).rejects.toThrow('رزرو فعال');

    db.tables.inventoryReservation.pop();
    await deactivate();
    expect(isActive(A)).toBe(false);
  });

  it('renames a warehouse that has stock', async () => {
    stock(A, 3);
    await service.updateWarehouse(A, { name: ' New ' });
    expect(db.tables.warehouse[0]!.name).toBe('New');
  });

  it('refuses every stock operation on an inactive warehouse', async () => {
    stock(B, 5);
    db.tables.warehouse[0]!.isActive = false;

    for (const work of [
      service.stockIn(move(1), user),
      service.stockOut(move(1), user),
      service.transferStock(shift(1, A, B), user),
      service.transferStock(shift(1, B, A), user),
    ]) {
      await expect(work).rejects.toThrow('غیرفعال');
    }
    expect(deltas()).toEqual([]);
    expect(db.tables.warehouseOperation).toHaveLength(0);
  });

  it('never leaves stock in an inactive warehouse when both run together', async () => {
    for (const first of ['stockIn', 'deactivate']) {
      db.tables.warehouse[0]!.isActive = true;
      db.tables.inventory = [];
      const calls = {
        stockIn: () => service.stockIn(move(1), user),
        deactivate: () => deactivate(),
      };
      const other = first === 'stockIn' ? 'deactivate' : 'stockIn';

      await settled([calls[first as keyof typeof calls](), calls[other]()]);

      expect(isActive(A) || (onHand(A) ?? 0) === 0).toBe(true);
    }
  });
});

describe('stock in and stock out', () => {
  it('creates the first inventory row once and one movement', async () => {
    await service.stockIn(move(4), user);
    expect(db.tables.inventory).toHaveLength(1);
    expect(onHand(A)).toBe(4);
    expect(deltas()).toEqual([4]);
    expect(db.isolationLevels).toEqual(['Serializable']);
  });

  it('adds up independent requests made together', async () => {
    await Promise.all([1, 2, 3].map((n) => service.stockIn(move(n), user)));
    expect(onHand(A)).toBe(6);
    expect(db.tables.inventory).toHaveLength(1);
    expect(deltas()).toHaveLength(3);
  });

  it('takes out part and then all of the stock', async () => {
    stock(A, 5);
    await service.stockOut(move(2), user);
    await service.stockOut(move(3), user);
    expect(onHand(A)).toBe(0);
    expect(deltas()).toEqual([-2, -3]);
  });

  it('rejects more than is there, without a change', async () => {
    stock(A, 2);
    stock(B, 0);
    const request = move(3);

    await expect(service.stockOut(request, user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.stockOut(request, user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.stockOut(move(1, B), user)).rejects.toBeInstanceOf(BadRequestException);

    expect(onHand(A)).toBe(2);
    expect(deltas()).toEqual([]);
    expect(db.tables.warehouseOperation).toHaveLength(0);
    // A logic error is not retried: one transaction per request
    expect(db.isolationLevels).toHaveLength(3);
  });

  it('rejects a product with no inventory row without creating one', async () => {
    await expect(service.stockOut(move(1), user)).rejects.toBeInstanceOf(BadRequestException);
    expect(db.tables.inventory).toHaveLength(0);
  });

  it('keeps reserved stock out of reach', async () => {
    stock(A, 5, 4);
    await expect(service.stockOut(move(2), user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets only what is there go out under competing requests', async () => {
    stock(A, 5);
    const results = await settled([
      service.stockOut(move(3), user),
      service.stockOut(move(3), user),
    ]);
    expect(results.sort()).toEqual(['fulfilled', 'rejected']);
    expect(onHand(A)).toBe(2);
    expect(deltas()).toEqual([-3]);
  });

  it('rolls everything back when a write fails, and can be sent again', async () => {
    stock(A, 5);
    for (const write of ['stockMovement.create', 'warehouseOperation.update']) {
      for (const run of [
        () => service.stockIn(move(1), user),
        () => service.stockOut(move(1), user),
      ]) {
        db.failOn = { write, after: 0 };
        await expect(run()).rejects.toThrow(write);
      }
    }
    expect(onHand(A)).toBe(5);
    expect(deltas()).toEqual([]);
    expect(db.tables.warehouseOperation).toHaveLength(0);

    const request = move(1);
    db.failOn = { write: 'stockMovement.create', after: 0 };
    await expect(service.stockOut(request, user)).rejects.toThrow('stockMovement');
    await service.stockOut(request, user);
    expect(onHand(A)).toBe(4);
  });
});

describe('transfer', () => {
  it('moves stock, keeps the total and links the two movements', async () => {
    stock(A, 5);
    await service.transferStock(shift(2), user);
    await service.transferStock(shift(3), user);

    expect([onHand(A), onHand(B)]).toEqual([0, 5]);
    expect(deltas()).toEqual([-2, 2, -3, 3]);
    const [out, into, nextOut] = db.tables.stockMovement;
    expect([out!.referenceType, into!.referenceType]).toEqual(['TRANSFER', 'TRANSFER']);
    expect(out!.referenceId).toBe(into!.referenceId);
    expect(out!.referenceId).not.toBe(nextOut!.referenceId);
  });

  it('rejects too much, the same or a missing warehouse', async () => {
    stock(A, 2);
    await expect(service.transferStock(shift(3), user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.transferStock(shift(1, A, A), user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.transferStock(shift(1, MISSING, B), user)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.transferStock(shift(1, A, MISSING), user)).rejects.toBeInstanceOf(NotFoundException);
    expect(onHand(A)).toBe(2);
    expect(deltas()).toEqual([]);
  });

  it('treats ids that differ only in letter case as the same warehouse', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await expect(
      service.transferStock(shift(1, id, id.toUpperCase()), user),
    ).rejects.toThrow('یکسان');
  });

  it('commits neither side when any step fails', async () => {
    stock(A, 5);
    for (const [write, after] of [
      ['inventory.upsert', 0],
      ['stockMovement.create', 0],
      ['stockMovement.create', 1],
      ['warehouseOperation.update', 0],
    ] as const) {
      db.failOn = { write, after };
      await expect(service.transferStock(shift(2), user)).rejects.toThrow(write);
      expect([onHand(A), onHand(B)]).toEqual([5, undefined]);
      expect(deltas()).toEqual([]);
    }
  });

  it('stays consistent with competing and opposite transfers', async () => {
    stock(A, 5);
    stock(B, 5);
    await settled([
      service.transferStock(shift(4), user),
      service.transferStock(shift(4), user),
      service.transferStock(shift(1, B, A), user),
    ]);
    expect(onHand(A)! + onHand(B)!).toBe(10);
    expect(onHand(A)! >= 0 && onHand(B)! >= 0).toBe(true);
    expect(deltas().reduce((sum, delta) => sum + delta, 0)).toBe(0);
  });
});

describe('idempotency', () => {
  const operations = {
    stockIn: (request: string) => service.stockIn(move(2, A, request), user),
    stockOut: (request: string) => service.stockOut(move(2, A, request), user),
    transfer: (request: string) => service.transferStock(shift(2, A, B, request), user),
  };

  for (const [name, run] of Object.entries(operations)) {
    it(`${name}: a repeat changes nothing and gets the same response`, async () => {
      stock(A, 10);
      const request = key();
      const first = await run(request);
      const after = structuredClone(db.tables);
      // A new instance stands for a restart or for another server
      service = fresh();
      const again = await run(request);

      expect(again).toEqual(first);
      expect(db.tables).toEqual(after);
    });
  }

  it('replays a success even after the warehouse was emptied and closed', async () => {
    stock(A, 2);
    const request = move(2);
    const first = await service.stockOut(request, user);
    await deactivate();
    expect(await service.stockOut(request, user)).toEqual(first);
  });

  it('applies identical requests made together only once', async () => {
    const request = move(3);
    const results = await Promise.all([
      service.stockIn(request, user),
      service.stockIn(request, user),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(onHand(A)).toBe(3);
    expect(deltas()).toEqual([3]);
  });

  it('rejects the same key with another payload or operation', async () => {
    stock(A, 10);
    const request = key();
    await service.stockIn(move(1, A, request), user);

    for (const work of [
      service.stockIn(move(2, A, request), user),
      service.stockOut(move(1, A, request), user),
      service.transferStock(shift(1, A, B, request), user),
      service.stockIn({ ...move(1, A, request), reason: 'x' }, user),
    ]) {
      await expect(work).rejects.toThrow('کلید');
    }
    expect(onHand(A)).toBe(11);
  });

  it('is one action when another admin sends or cancels the key', async () => {
    const other = { id: 'admin-2' } as never;
    const sent = move(1);
    const first = await service.stockIn(sent, user);
    expect(await service.stockIn(sent, other)).toEqual(first);
    expect(onHand(A)).toBe(1);

    const cancelled = move(1);
    await service.cancelOperation({ idempotencyKey: cancelled.idempotencyKey }, other);
    await expect(service.stockIn(cancelled, user)).rejects.toThrow('لغو شده');
    expect(onHand(A)).toBe(1);
  });

  it('replays when the database reports the key as already taken', async () => {
    const request = move(1);
    const first = await service.stockIn(request, user);
    db.blindReads = 1;
    expect(await service.stockIn(request, user)).toEqual(first);
    expect(onHand(A)).toBe(1);
  });
});

describe('transaction conflicts', () => {
  it('repeats a conflicted transaction and applies it once', async () => {
    db.conflicts = 2;
    await service.stockIn(move(1), user);
    expect(db.isolationLevels).toHaveLength(3);
    expect(onHand(A)).toBe(1);
    expect(deltas()).toEqual([1]);
  });

  it('gives up after three attempts, leaving nothing behind', async () => {
    db.conflicts = 3;
    await expect(service.stockIn(move(1), user)).rejects.toBeInstanceOf(ConflictException);
    expect(db.isolationLevels).toHaveLength(3);
    expect(db.tables.inventory).toHaveLength(0);
    expect(deltas()).toEqual([]);
    expect(db.tables.warehouseOperation).toHaveLength(0);
  });
});

describe('cancelling an operation', () => {
  const operations = {
    stockIn: (request: string) => service.stockIn(move(2, A, request), user),
    stockOut: (request: string) => service.stockOut(move(2, A, request), user),
    transfer: (request: string) => service.transferStock(shift(2, A, B, request), user),
  };
  const cancel = (idempotencyKey: string) =>
    service.cancelOperation({ idempotencyKey }, user);

  for (const [name, run] of Object.entries(operations)) {
    it(`${name}: a cancelled key can never move stock`, async () => {
      stock(A, 10);
      const request = key();

      expect((await cancel(request)).applied).toBe(false);
      expect((await cancel(request)).applied).toBe(false);
      await expect(run(request)).rejects.toThrow('لغو شده');
      expect(onHand(A)).toBe(10);
      expect(deltas()).toEqual([]);
    });

    it(`${name}: an applied key is reported, not cancelled`, async () => {
      stock(A, 10);
      const request = key();
      const first = await run(request);
      const after = structuredClone(db.tables);

      expect(await cancel(request)).toEqual({ applied: true, result: first });
      expect(db.tables).toEqual(after);
    });

    it(`${name}: together with its cancellation, exactly one wins`, async () => {
      for (const cancelFirst of [true, false]) {
        db.tables.inventory = [];
        db.tables.stockMovement = [];
        stock(A, 10);
        const request = key();
        const calls = [() => cancel(request), () => run(request)];
        if (!cancelFirst) calls.reverse();

        await settled(calls.map((call) => call()));

        const applied = (await cancel(request)).applied;
        expect(applied).toBe(!cancelFirst);
        expect(deltas().length > 0).toBe(applied);
      }
    });
  }
});
