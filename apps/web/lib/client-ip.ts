// Server only. Forwards the visitor's address to the API, so that the API
// rate limit counts visitors and not this Next.js server.
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

const CLIENT_IP_HEADER = "x-iotnext-client-ip";
const PROXY_SECRET_HEADER = "x-iotnext-proxy-secret";
// Set by our reverse proxy, to prove that a request really came through it
const EDGE_SECRET_HEADER = "x-iotnext-edge-secret";

const MIN_SECRET_LENGTH = 32;
const MAX_PROXY_HOPS = 10;

// Accepts "1.2.3.4", "1.2.3.4:5", "2001:db8::1" and "[2001:db8::1]:5"
function parseAddress(value: string): string | null {
  let ip = value.trim();
  const bracketed = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(ip);

  if (bracketed) {
    ip = bracketed[1];
  } else if (/^[\d.]+:\d{1,5}$/.test(ip)) {
    ip = ip.slice(0, ip.indexOf(":"));
  }

  return isIP(ip) ? ip : null;
}

function proxyHops(value: string | undefined): number | null {
  const hops = Number(value);

  return Number.isInteger(hops) && hops >= 1 && hops <= MAX_PROXY_HOPS
    ? hops
    : null;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

let warnedUnauthenticated = false;

// Next.js does not expose the address of the connecting peer, so the reverse
// proxy proves itself with a secret header instead
function cameThroughProxy(headers: Headers): boolean {
  const secret = process.env.WEB_EDGE_SECRET?.trim();

  if (!secret) {
    return false;
  }

  const presented = headers.get(EDGE_SECRET_HEADER);
  const valid =
    presented !== null && timingSafeEqual(digest(presented), digest(secret));

  if (!valid && !warnedUnauthenticated) {
    warnedUnauthenticated = true;
    console.warn(
      "A request arrived without the reverse proxy secret. Check the proxy configuration and that Next.js is not directly reachable.",
    );
  }

  return valid;
}

// X-Forwarded-For can be written by anyone, so it is read only for requests
// that came through our reverse proxy. With N proxies appending to it, the
// visitor is the Nth entry from the right. Otherwise the answer is null.
export function clientIp(headers: Headers): string | null {
  const hops = proxyHops(process.env.WEB_TRUSTED_PROXY_HOPS);

  if (hops === null || !cameThroughProxy(headers)) {
    return null;
  }

  const chain = (headers.get("x-forwarded-for") ?? "").split(",");
  const entry = chain[chain.length - hops];

  return entry === undefined ? null : parseAddress(entry);
}

// fetch() for calls to the API made on behalf of a browser request
export function apiFetch(
  request: { headers: Headers },
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);

  // Never pass on values that came from somewhere else
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(PROXY_SECRET_HEADER);
  headers.delete(EDGE_SECRET_HEADER);

  const secret = process.env.INTERNAL_PROXY_SECRET?.trim();
  const ip = clientIp(request.headers);

  if (secret && ip) {
    headers.set(CLIENT_IP_HEADER, ip);
    headers.set(PROXY_SECRET_HEADER, secret);
  }

  return fetch(url, { ...init, headers });
}

// Startup check: production must not run in a state where every visitor shares
// one rate limit, or where forwarded addresses cannot be authenticated.
// `next dev` sets NODE_ENV=development and is not checked.
export function assertWebRateLimitConfig(
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.NODE_ENV === "development" || env.NODE_ENV === "test") {
    return;
  }

  const errors: string[] = [];

  for (const name of ["INTERNAL_PROXY_SECRET", "WEB_EDGE_SECRET"]) {
    const value = env[name]?.trim() ?? "";

    if (value.length < MIN_SECRET_LENGTH || !/^[\x21-\x7e]+$/.test(value)) {
      errors.push(
        `${name} must be at least ${MIN_SECRET_LENGTH} ASCII characters without spaces`,
      );
    }
  }

  if (
    env.WEB_EDGE_SECRET?.trim() &&
    env.WEB_EDGE_SECRET.trim() === env.INTERNAL_PROXY_SECRET?.trim()
  ) {
    errors.push("WEB_EDGE_SECRET must differ from INTERNAL_PROXY_SECRET");
  }

  if (proxyHops(env.WEB_TRUSTED_PROXY_HOPS) === null) {
    errors.push(
      `WEB_TRUSTED_PROXY_HOPS must be an integer from 1 to ${MAX_PROXY_HOPS}`,
    );
  }

  if (errors.length > 0) {
    throw new Error(`Invalid rate limit configuration: ${errors.join("; ")}`);
  }
}

// Keeps the API's Retry-After on the response given to the browser
export function retryAfterHeaders(upstream: Response): Record<string, string> {
  const value = upstream.headers.get("retry-after");

  return value ? { "Retry-After": value } : {};
}
