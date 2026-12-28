import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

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

    if (payment.status === 'PAID') {
      return {
        paymentId: payment.id,
        status: 'PAID',
        alreadyCompleted: true,
      };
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

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const current =
            await tx.payment.findUnique({
              where: {
                id: payment.id,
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

          if (!current) {
            throw new NotFoundException(
              'Payment not found',
            );
          }

          if (current.status === 'PAID') {
            return {
              paymentId: current.id,
              status: 'PAID',
              alreadyCompleted: true,
            };
          }

          if (
            current.status !== 'PENDING' ||
            current.order.status !== 'PENDING'
          ) {
            throw new ConflictException(
              'Payment or order is no longer payable',
            );
          }

          if (
            current.authority !== trackId ||
            current.provider !== 'MOCK' ||
            !current.amount.equals(
              current.order.grandTotal,
            ) ||
            current.currencyCode !==
              current.order.currencyCode
          ) {
            throw new ConflictException(
              'Payment data changed during verification',
            );
          }

          const updated =
            await tx.payment.updateMany({
              where: {
                id: current.id,
                status: 'PENDING',
                authority: trackId,
                provider: 'MOCK',
              },
              data: {
                status: 'PAID',
                providerTransactionId:
                  verification.transactionId,
                paidAt: new Date(),
              },
            });

          if (updated.count !== 1) {
            throw new ConflictException(
              'Payment was already processed',
            );
          }

          return {
            paymentId: current.id,
            status: 'PAID',
            alreadyCompleted: false,
          };
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      // Prisma serialization conflict or database failure.
      throw new ConflictException(
        'Payment state changed. Please refresh payment status.',
      );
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