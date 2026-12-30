import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { resolveClientIp } from './client-ip.js';

// Same limits as ThrottlerGuard; only the client identity differs
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return resolveClientIp(req as Parameters<typeof resolveClientIp>[0]);
  }
}
