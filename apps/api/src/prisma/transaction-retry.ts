import { ConflictException } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';

const MAX_TRANSACTION_ATTEMPTS = 3;

type ErrorShape = {
  code?: unknown;
  name?: unknown;
  cause?: { kind?: unknown } | null;
  meta?: { driverAdapterError?: { cause?: { kind?: unknown } | null } | null };
};

// True only when the database rolled the transaction back because of another
// one (write conflict or deadlock), so running all of it again is safe.
export function isTransactionConflict(error: unknown): boolean {
  const value = (error ?? {}) as ErrorShape;

  return (
    value.code === 'P2034' ||
    // A failed COMMIT can reach the caller as the raw driver adapter error
    (value.name === 'DriverAdapterError' &&
      value.cause?.kind === 'TransactionWriteConflict') ||
    value.meta?.driverAdapterError?.cause?.kind === 'TransactionWriteConflict'
  );
}

const pause = (attempt: number) =>
  new Promise((resolve) =>
    setTimeout(resolve, attempt * 20 + Math.random() * 50),
  );

type TransactionHost = {
  $transaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options: {
      maxWait: number;
      timeout: number;
      isolationLevel: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T>;
};

// Runs a whole Serializable transaction, repeating it from its first read
// after a conflict. `work` must not have effects outside the database.
export async function serializableTransaction<T>(
  prisma: TransactionHost,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  conflictMessage = 'عملیات هم‌زمان دیگری در جریان است؛ دوباره تلاش کنید',
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        maxWait: 10_000,
        timeout: 30_000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!isTransactionConflict(error)) {
        throw error;
      }

      if (attempt >= MAX_TRANSACTION_ATTEMPTS) {
        throw new ConflictException(conflictMessage);
      }

      await pause(attempt);
    }
  }
}
