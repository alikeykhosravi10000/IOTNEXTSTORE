import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { serializableTransaction } from '../prisma/transaction-retry.js';
import {
  expiryCutoff,
  heldReservations,
  paymentTtlMinutes,
  releaseAndCancel,
} from './order-lifecycle.js';

const SWEEP_INTERVAL_MS = 60_000;
const BATCH_SIZE = 100;

// An order is unpaid unless some payment of it says otherwise
const unpaid = {
  payments: {
    none: { OR: [{ status: 'PAID' }, { paidAt: { not: null } }] },
  },
};

// Cancels unpaid orders older than ORDER_PAYMENT_TTL_MINUTES. Every API
// instance may run it: each order is claimed inside its own transaction.
@Injectable()
export class OrderExpiryService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(OrderExpiryService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    // Throws at startup on an invalid value
    paymentTtlMinutes();

    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
    void this.sweep();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  // Returns how many orders this call expired
  async expireDueOrders(now = new Date()): Promise<number> {
    const cutoff = expiryCutoff(now);

    let expired = 0;
    let after: { id: string; createdAt: Date } | undefined;

    // Pages forward, so orders that cannot be expired do not block newer ones
    for (;;) {
      const due = await this.prisma.order.findMany({
        where: {
          status: 'PENDING',
          createdAt: { lte: cutoff },
          ...unpaid,
          ...(after
            ? {
                OR: [
                  { createdAt: { gt: after.createdAt } },
                  { createdAt: after.createdAt, id: { gt: after.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: BATCH_SIZE,
        select: { id: true, createdAt: true },
      });

      for (const order of due) {
        try {
          if (await this.expireOrder(order.id, cutoff)) {
            expired += 1;
          }
        } catch (error) {
          // Rolled back as a whole; the next sweep tries again
          this.logger.error(
            `Could not expire order ${order.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }

      const last = due[due.length - 1];

      // The second test guards against reading the same page forever
      if (due.length < BATCH_SIZE || last.id === after?.id) {
        return expired;
      }

      after = last;
    }
  }

  private expireOrder(orderId: string, cutoff: Date): Promise<boolean> {
    return serializableTransaction(this.prisma, async (tx) => {
      // Read again: it may have been paid or cancelled since it was listed
      const order = await tx.order.findFirst({
        where: {
          id: orderId,
          status: 'PENDING',
          createdAt: { lte: cutoff },
          ...unpaid,
        },
        select: {
          items: {
            select: {
              quantity: true,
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

      if (!order) {
        return false;
      }

      const reservations = heldReservations(order.items);

      if (!reservations) {
        throw new Error('its reservations do not match its items');
      }

      await releaseAndCancel(tx, orderId, reservations);
      return true;
    });
  }

  private async sweep(): Promise<void> {
    if (this.running) {
      return;
    }

    this.running = true;

    try {
      const expired = await this.expireDueOrders();

      if (expired > 0) {
        this.logger.log(`Expired ${expired} unpaid order(s)`);
      }
    } catch (error) {
      this.logger.error(
        `Order expiry failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}
