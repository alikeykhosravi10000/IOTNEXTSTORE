
import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

interface SmsIrVerifyResponse {
  status?: number;
  message?: string;
  data?: {
    messageId?: number;
    cost?: number;
  };
}

@Injectable()
export class SmsIrService {
  private readonly logger = new Logger(SmsIrService.name);

  private readonly apiUrl =
    'https://api.sms.ir/v1/send/verify';

  private readonly apiKey: string;
  private readonly templateId: number;
  private readonly timeoutMs: number;

  constructor(
    private readonly config: ConfigService,
  ) {
    this.apiKey =
      this.config.get<string>('SMS_IR_API_KEY')?.trim() ?? '';

    if (!this.apiKey) {
      throw new Error(
        'SMS_IR_API_KEY is required',
      );
    }

    this.templateId = Number(
      this.config.get<string>('SMS_IR_TEMPLATE_ID') ?? '686548',
    );

    this.timeoutMs = Number(
      this.config.get<string>('SMS_IR_TIMEOUT_MS') ?? '10000',
    );

    if (
      !Number.isInteger(this.templateId) ||
      this.templateId <= 0
    ) {
      throw new Error(
        'SMS_IR_TEMPLATE_ID must be a positive integer',
      );
    }

    if (
      !Number.isInteger(this.timeoutMs) ||
      this.timeoutMs < 1000 ||
      this.timeoutMs > 30000
    ) {
      throw new Error(
        'SMS_IR_TIMEOUT_MS must be between 1000 and 30000',
      );
    }
  }

  async sendVerificationCode(
    mobile: string,
    code: string,
  ): Promise<void> {
    if (!this.apiKey) {
      this.logger.error('SMS_IR_API_KEY is not configured');

      throw new ServiceUnavailableException(
        'SMS service is not configured',
      );
    }

    if (!/^09\d{9}$/.test(mobile)) {
      throw new InternalServerErrorException(
        'Invalid normalized mobile number',
      );
    }

    if (!/^\d{6}$/.test(code)) {
      throw new InternalServerErrorException(
        'Invalid verification code',
      );
    }

    const controller = new AbortController();

    const timeout = setTimeout(
      () => controller.abort(),
      this.timeoutMs,
    );

    const startedAt = Date.now();

    try {
      this.logger.log(
        `Sending verification SMS. Template ID: ${this.templateId}`,
      );

      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': this.apiKey,
        },
        body: JSON.stringify({
          mobile,
          templateId: this.templateId,
          parameters: [
            {
              name: 'CODE',
              value: code,
            },
          ],
        }),
        signal: controller.signal,
      });

      const result =
        (await response.json().catch(() => null)) as
        | SmsIrVerifyResponse
        | null;

      const elapsedMs = Date.now() - startedAt;

      if (!response.ok || result?.status !== 1) {
        this.logger.error(
          `SMS.ir rejected request. HTTP: ${response.status}, Provider status: ${result?.status ?? 'unknown'}, Elapsed: ${elapsedMs}ms`,
        );

        throw new ServiceUnavailableException(
          'SMS provider rejected the verification request',
        );
      }

      this.logger.log(
        `SMS.ir accepted request. Message ID: ${result.data?.messageId ?? 'unknown'}, Elapsed: ${elapsedMs}ms`,
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      const errorName =
        error instanceof Error ? error.name : 'UnknownError';

      this.logger.error(
        `SMS.ir communication failed. Error: ${errorName}`,
      );

      throw new ServiceUnavailableException(
        'Unable to communicate with SMS.ir',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}