import { createHash, randomUUID } from 'node:crypto';

import { ConflictException } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { serializableTransaction } from '../prisma/transaction-retry.js';

const MAX_DUPLICATE_ATTEMPTS = 3;

export type WarehouseOperationType = 'STOCK_IN' | 'STOCK_OUT' | 'TRANSFER';

// Stored instead of a type for a key that was cancelled before it was used
const CANCELLED = 'CANCELLED';

export type IdempotentRequest = {
  userId: string;
  key: string;
  type: WarehouseOperationType;
  payload: Record<string, string | number | null>;
};

export function requestHash(
  type: WarehouseOperationType,
  payload: IdempotentRequest['payload'],
): string {
  const fields = Object.keys(payload)
    .sort()
    .map((name) => [name, payload[name]]);

  return createHash('sha256')
    .update(JSON.stringify([type, fields]))
    .digest('hex');
}

// A Serializable transaction that also starts again when another request
// inserted the same key (or the same first inventory row) a moment earlier;
// running again reads what that request committed.
async function claimingTransaction<T>(
  prisma: PrismaService,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await serializableTransaction(prisma, work);
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== 'P2002') {
        throw error;
      }

      if (attempt >= MAX_DUPLICATE_ATTEMPTS) {
        throw new ConflictException(
          'عملیات هم‌زمان دیگری در جریان است؛ دوباره تلاش کنید',
        );
      }
    }
  }
}

// Runs `work` at most once per key. The record and everything `work`
// writes commit together, so a failed operation leaves no record and can be
// sent again. `work` must have no effects outside the database.
export async function runOnce<T>(
  prisma: PrismaService,
  { userId, key, type, payload }: IdempotentRequest,
  work: (tx: Prisma.TransactionClient, operationId: string) => Promise<T>,
): Promise<T> {
  const idempotencyKey = key.toLowerCase();
  const hash = requestHash(type, payload);

  return claimingTransaction(prisma, async (tx) => {
    const done = await tx.warehouseOperation.findUnique({
      where: { idempotencyKey },
    });

    if (done) {
      if (done.operationType === CANCELLED) {
        throw new ConflictException('این عملیات لغو شده است و اعمال نمی‌شود');
      }

      if (done.requestHash !== hash) {
        throw new ConflictException(
          'این کلید قبلاً برای درخواست دیگری استفاده شده است؛ صفحه را تازه کنید و دوباره تلاش کنید',
        );
      }

      return JSON.parse(done.response) as T;
    }

    const id = randomUUID();

    // Claims the key before any stock is touched
    await tx.warehouseOperation.create({
      data: {
        id,
        userId,
        idempotencyKey,
        operationType: type,
        requestHash: hash,
        response: '',
      },
    });

    const response = JSON.stringify(await work(tx, id));

    await tx.warehouseOperation.update({
      where: { id },
      data: { response },
    });

    return JSON.parse(response) as T;
  });
}

// Makes sure a key can no longer move stock, whichever admin sent it. It takes
// the same unique key as runOnce, so exactly one of the two wins: either the operation was
// applied (its response is returned) or it never will be.
export async function cancelKey(
  prisma: PrismaService,
  userId: string,
  key: string,
): Promise<{ applied: boolean; result: unknown }> {
  const idempotencyKey = key.toLowerCase();

  return claimingTransaction(prisma, async (tx) => {
    const done = await tx.warehouseOperation.findUnique({
      where: { idempotencyKey },
    });

    if (done && done.operationType !== CANCELLED) {
      return { applied: true, result: JSON.parse(done.response) as unknown };
    }

    if (!done) {
      await tx.warehouseOperation.create({
        data: {
          userId,
          idempotencyKey,
          operationType: CANCELLED,
          requestHash: '',
          response: '',
        },
      });
    }

    return { applied: false, result: null };
  });
}
