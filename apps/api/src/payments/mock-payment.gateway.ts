import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  MockPaymentOutcome,
  PaymentGateway,
  PaymentGatewayRequest,
  PaymentGatewayRequestResult,
  PaymentGatewayVerifyResult,
} from './payment-gateway.interface.js';

type MockTransaction = {
  paymentId: string;
  orderId: string;
  amountRial: string;
  outcome: MockPaymentOutcome | null;
  verified: boolean;
};

@Injectable()
export class MockPaymentGateway implements PaymentGateway {
  private readonly transactions = new Map<
    string,
    MockTransaction
  >();

  async requestPayment(
    input: PaymentGatewayRequest,
  ): Promise<PaymentGatewayRequestResult> {
    const webOrigin = process.env.WEB_ORIGIN;

    if (!webOrigin) {
      throw new Error('WEB_ORIGIN is required');
    }

    const trackId = `MOCK-${input.paymentId}`;

    this.transactions.set(trackId, {
      paymentId: input.paymentId,
      orderId: input.orderId,
      amountRial: input.amountRial,
      outcome: null,
      verified: false,
    });

    return {
      trackId,
      paymentUrl:
        `${webOrigin.replace(/\/+$/, '')}` +
        `/payments/mock/${encodeURIComponent(trackId)}`,
    };
  }

  async simulatePayment(
    trackId: string,
    outcome: MockPaymentOutcome,
  ): Promise<void> {
    const transaction = this.transactions.get(trackId);

    if (!transaction) {
      throw new NotFoundException(
        'Mock transaction not found',
      );
    }

    // نتیجه نهایی یک تراکنش قابل تغییر نیست.
    if (transaction.outcome !== null) {
      if (transaction.outcome !== outcome) {
        throw new Error(
          'Mock transaction already has a different outcome',
        );
      }

      return;
    }

    transaction.outcome = outcome;
  }

  async verifyPayment(
    trackId: string,
    expectedAmountRial: string,
  ): Promise<PaymentGatewayVerifyResult> {
    const transaction = this.transactions.get(trackId);

    if (!transaction) {
      throw new NotFoundException(
        'Mock transaction not found',
      );
    }

    if (
      transaction.amountRial !== expectedAmountRial
    ) {
      return {
        verified: false,
        transactionId: null,
        message: 'Transaction amount mismatch',
      };
    }

    if (transaction.outcome !== 'SUCCESS') {
      return {
        verified: false,
        transactionId: null,
        message: 'Mock payment was not successful',
      };
    }

    if (transaction.verified) {
      return {
        verified: true,
        transactionId: trackId,
      };
    }

    transaction.verified = true;

    return {
      verified: true,
      transactionId: trackId,
    };
  }
}