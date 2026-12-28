export type MockPaymentOutcome = 'SUCCESS' | 'FAILED';

export type PaymentGatewayRequest = {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  amountRial: string;
  description: string;
  callbackUrl: string;
  mobile?: string;
};

export type PaymentGatewayRequestResult = {
  trackId: string;
  paymentUrl: string;
};

export type PaymentGatewayVerifyResult = {
  verified: boolean;
  transactionId: string | null;
  message?: string;
};

export interface PaymentGateway {
  requestPayment(
    input: PaymentGatewayRequest,
  ): Promise<PaymentGatewayRequestResult>;

  simulatePayment(
    trackId: string,
    outcome: MockPaymentOutcome,
  ): Promise<void>;

  verifyPayment(
    trackId: string,
    expectedAmountRial: string,
  ): Promise<PaymentGatewayVerifyResult>;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');