import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

// Set only by the Next.js server, together with the shared secret
export const CLIENT_IP_HEADER = 'x-iotnext-client-ip';
export const PROXY_SECRET_HEADER = 'x-iotnext-proxy-secret';

const MIN_SECRET_LENGTH = 32;

// One canonical spelling per address, or null when it is not an address
export function normalizeIp(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  let ip = value.trim();

  // Some proxies add the port: "[2001:db8::1]:443" or "203.0.113.7:443"
  const bracketed = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(ip);

  if (bracketed) {
    ip = bracketed[1];
  } else if (/^[\d.]+:\d{1,5}$/.test(ip)) {
    ip = ip.slice(0, ip.indexOf(':'));
  }

  ip = ip.split('%')[0];

  const family = isIP(ip);

  if (family !== 6) {
    return family === 4 ? ip : null;
  }

  const canonical = new URL(`http://[${ip}]`).hostname.slice(1, -1);

  // IPv4-mapped IPv6 is the same client as the IPv4 address
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);

  if (!mapped) {
    return canonical;
  }

  const high = parseInt(mapped[1], 16);
  const low = parseInt(mapped[2], 16);

  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

const digest = (value: string) => createHash('sha256').update(value).digest();

type ProxiedRequest = {
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
};

// The identity that the rate limiter counts
export function resolveClientIp(
  request: ProxiedRequest,
  secret = process.env.INTERNAL_PROXY_SECRET?.trim(),
): string {
  const presented = request.headers[PROXY_SECRET_HEADER];

  if (
    secret &&
    typeof presented === 'string' &&
    timingSafeEqual(digest(presented), digest(secret))
  ) {
    const forwarded = normalizeIp(request.headers[CLIENT_IP_HEADER]);

    if (forwarded) {
      return forwarded;
    }
  }

  // request.ip follows X-Forwarded-For only through TRUSTED_PROXIES
  return (
    normalizeIp(request.ip) ??
    normalizeIp(request.socket?.remoteAddress) ??
    'unknown'
  );
}

// Value for the Express "trust proxy" setting: nothing is trusted by default
export function parseTrustedProxies(value: string | undefined) {
  const entries = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  for (const entry of entries) {
    const [address, prefix, ...rest] = entry.split('/');
    const family = isIP(address);

    const valid =
      ['loopback', 'linklocal', 'uniquelocal'].includes(entry) ||
      (family !== 0 &&
        rest.length === 0 &&
        (prefix === undefined ||
          (/^\d+$/.test(prefix) &&
            Number(prefix) > 0 &&
            Number(prefix) <= (family === 4 ? 32 : 128))));

    if (!valid) {
      throw new Error(`TRUSTED_PROXIES has an invalid entry: ${entry}`);
    }
  }

  return entries.length > 0 ? entries : false;
}

export function assertProxySecret(value: string | undefined): boolean {
  const secret = value?.trim();

  if (!secret) {
    return false;
  }

  if (secret.length < MIN_SECRET_LENGTH || !/^[\x21-\x7e]+$/.test(secret)) {
    throw new Error(
      `INTERNAL_PROXY_SECRET must be at least ${MIN_SECRET_LENGTH} ASCII characters without spaces`,
    );
  }

  return true;
}

// Startup check. The secret is optional only when NODE_ENV explicitly says
// development or test; an unset or unknown NODE_ENV counts as production.
export function assertRateLimitConfig(env: Record<string, string | undefined>) {
  const trustedProxies = parseTrustedProxies(env.TRUSTED_PROXIES);
  const hasSecret = assertProxySecret(env.INTERNAL_PROXY_SECRET);
  const relaxed = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';

  if (!hasSecret && !relaxed) {
    throw new Error(
      'INTERNAL_PROXY_SECRET is required unless NODE_ENV is "development" or "test"',
    );
  }

  return { trustedProxies };
}
