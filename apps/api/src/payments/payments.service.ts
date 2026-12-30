import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { serializableTransaction } from '../prisma/transaction-retry.js';
import {
  expiryCutoff,
  finalizePaidOrder,
} from '../orders/order-lifecycle.js';

import {
  PAYMENT_GATEWAY,
} from './payment-gateway.interface.js';

import type {
  MockPaymentOutcome,
  PaymentGateway,
} from './payment-gateway.interface.js';

function ensureMockPaymentsEnabled(): void {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.MOCK_PAYMENTS_ENABLED !== 'true'
  ) {
    throw new ForbiddenException(
      'Mock payments are disabled',
    );
  }
}

function decimalToRial(
  amount: Prisma.Decimal,
  currencyCode: string,
): string {
  const raw = amount.toString();
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(raw);

  if (!match) {
    throw new BadRequestException(
      'Invalid payment amount',
    );
  }

  const integerPart = BigInt(match[1]);
  const fractionPart = BigInt(
    (match[2] ?? '').padEnd(4, '0') || '0',
  );

  const amountScaled =
    integerPart * 10000n + fractionPart;

  let rial: bigint;

  if (currencyCode === 'IRT') {
    if (amountScaled % 1000n !== 0n) {
      throw new BadRequestException(
        'Toman amount cannot be converted exactly to Rial',
      );
    }

    rial = amountScaled / 1000n;
  } else if (currencyCode === 'IRR') {
    if (fractionPart !== 0n) {
      throw new BadRequestException(
        'Rial amount cannot have decimals',
      );
    }

    rial = integerPart;
  } else {
    throw new BadRequestException(
      'Unsupported payment currency',
    );
  }

  if (rial <= 0n) {
    throw new BadRequestException(
      'Payment amount must be positive',
    );
  }

  return rial.toString();
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,

    @Inject(PAYMENT_GATEWAY)
    private readonly gateway: PaymentGateway,
  ) {}

  private assertMockEnabled(): void {
    ensureMockPaymentsEnabled();
  }

  async initializeForOrder(
    orderId: string,
    userId: string,
  ) {
    this.assertMockEnabled();

    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        userId,
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        grandTotal: true,
        currencyCode: true,
        phone: true,
        payments: {
          where: {
            status: {
              in: ['PENDING', 'PAID'],
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 1,
          select: {
            id: true,
            status: true,
            authority: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.status !== 'PENDING') {
      throw new BadRequestException(
        'Order is not payable',
      );
    }

    const existingPayment = order.payments[0];

    if (existingPayment?.status === 'PAID') {
      throw new ConflictException(
        'Order has already been paid',
      );
    }

    if (existingPayment?.status === 'PENDING') {
      throw new ConflictException(
        'A pending payment already exists for this order',
      );
    }

    const amountRial = decimalToRial(
      order.grandTotal,
      order.currencyCode,
    );

    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'MOCK',
        amount: order.grandTotal,
        currencyCode: order.currencyCode,
        status: 'PENDING',
      },
      select: {
        id: true,
        status: true,
      },
    });

    try {
      const result = await this.gateway.requestPayment({
        paymentId: payment.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountRial,
        description: `Order ${order.orderNumber}`,
        callbackUrl: '',
        mobile: order.phone,
      });

      const updated =
        await this.prisma.payment.updateMany({
          where: {
            id: payment.id,
            status: 'PENDING',
          },
          data: {
            authority: result.trackId,
          },
        });

      if (updated.count !== 1) {
        throw new Error(
          'Payment authority could not be saved',
        );
      }

      return {
        paymentId: payment.id,
        paymentUrl: result.paymentUrl,
        status: 'PENDING',
      };
    } catch {
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: 'PENDING',
        },
        data: {
          status: 'FAILED',
        },
      });

      throw new ServiceUnavailableException(
        'Unable to initialize payment. Please try again.',
      );
    }
  }

  async completeMockPayment(
    trackId: string,
    outcome: MockPaymentOutcome,
  ) {
    this.assertMockEnabled();

    if (
      outcome !== 'SUCCESS' &&
      outcome !== 'FAILED'
    ) {
      throw new BadRequestException(
        'Invalid payment outcome',
      );
    }

    const payment =
      await this.prisma.payment.findFirst({
        where: {
          authority: trackId,
          provider: 'MOCK',
        },
        include: {
          order: {
            select: {
              id: true,
              status: true,
              grandTotal: true,
              currencyCode: true,
            },
          },
        },
      });

    if (!payment) {
      throw new NotFoundException(
        'Payment not found',
      );
    }

    // A paid order that is still PENDING (recorded before orders advanced on
    // payment) is finalized below instead.
    if (payment.status === 'PAID' && payment.order.status !== 'PENDING') {
      return {
        paymentId: payment.id,
        status: 'PAID',
        alreadyCompleted: true,
      };
    }

    if (payment.status === 'PAID') {
      return this.confirmPayment(payment.id, trackId, null);
    }

    if (payment.status !== 'PENDING') {
      throw new ConflictException(
        'Payment is not pending',
      );
    }

    if (payment.order.status !== 'PENDING') {
      throw new ConflictException(
        'Order is not payable',
      );
    }

    if (
      !payment.amount.equals(
        payment.order.grandTotal,
      ) ||
      payment.currencyCode !==
        payment.order.currencyCode
    ) {
      throw new ConflictException(
        'Payment amount does not match order amount',
      );
    }

    const amountRial = decimalToRial(
      payment.amount,
      payment.currencyCode,
    );

    try {
      await this.gateway.simulatePayment(
        trackId,
        outcome,
      );
    } catch {
      throw new BadRequestException(
        'Mock transaction could not be simulated',
      );
    }

    const verification =
      await this.gateway.verifyPayment(
        trackId,
        amountRial,
      );

    if (!verification.verified) {
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: 'PENDING',
        },
        data: {
          status: 'FAILED',
        },
      });

      return {
        paymentId: payment.id,
        status: 'FAILED',
        alreadyCompleted: false,
      };
    }

    if (!verification.transactionId) {
      throw new ConflictException(
        'Gateway verification returned no transaction ID',
      );
    }

    return this.confirmPayment(
      payment.id,
      trackId,
      verification.transactionId,
    );
  }

  // The internal boundary of a successful payment: records it, consumes the
  // reservations and advances the order, all in one transaction.
  private async confirmPayment(
    paymentId: string,
    trackId: string,
    transactionId: string | null,
  ) {
    const changed = 'Payment state changed. Please refresh payment status.';

    try {
      return await serializableTransaction(
        this.prisma,
        async (tx) => {
          const current = await tx.payment.findUnique({
            where: {
              id: paymentId,
            },
            include: {
              order: {
                select: {
                  id: true,
                  status: true,
                  grandTotal: true,
                  currencyCode: true,
                  createdAt: true,
                },
              },
            },
          });

          if (!current) {
            throw new NotFoundException('Payment not found');
          }

          // Repeated result: nothing is applied twice
          if (current.status === 'PAID') {
            if (current.order.status === 'PENDING') {
              await finalizePaidOrder(tx, current.order.id);
            }

            return {
              paymentId: current.id,
              status: 'PAID',
              alreadyCompleted: true,
            };
          }

          if (
            current.status !== 'PENDING' ||
            current.order.status !== 'PENDING' ||
            !transactionId
          ) {
            throw new ConflictException(
              'Payment or order is no longer payable',
            );
          }

          // Same boundary as the expiry sweep, even if it has not run yet
          const cutoff = expiryCutoff();

          if (cutoff && current.order.createdAt <= cutoff) {
            throw new ConflictException('Order has expired');
          }

          if (
            current.authority !== trackId ||
            current.provider !== 'MOCK' ||
            !current.amount.equals(current.order.grandTotal) ||
            current.currencyCode !== current.order.currencyCode
          ) {
            throw new ConflictException(
              'Payment data changed during verification',
            );
          }

          const updated = await tx.payment.updateMany({
            where: {
              id: current.id,
              status: 'PENDING',
              authority: trackId,
              provider: 'MOCK',
            },
            data: {
              status: 'PAID',
              providerTransactionId: transactionId,
              paidAt: new Date(),
            },
          });

          if (updated.count !== 1) {
            throw new ConflictException('Payment was already processed');
          }

          await finalizePaidOrder(tx, current.order.id);

          return {
            paymentId: current.id,
            status: 'PAID',
            alreadyCompleted: false,
          };
        },
        changed,
      );
    } catch (error) {
      if (!(error instanceof HttpException)) {
        // A real database failure is not a conflict and not a success
        this.logger.error(
          `Payment ${paymentId} could not be confirmed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      throw error;
    }
  }

  async getPaymentStatus(
    paymentId: string,
    userId: string,
  ) {
    const payment =
      await this.prisma.payment.findFirst({
        where: {
          id: paymentId,
          order: {
            userId,
          },
        },
        select: {
          id: true,
          status: true,
          amount: true,
          currencyCode: true,
          paidAt: true,
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
            },
          },
        },
      });

    if (!payment) {
      throw new NotFoundException(
        'Payment not found',
      );
    }

    return payment;
  }
}