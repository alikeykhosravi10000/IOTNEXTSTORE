import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { apiFetch, clientIp, retryAfterHeaders } from "../lib/client-ip.ts";

const secret = "test-only-internal-proxy-secret-0123456789";
const edge = "test-only-edge-secret-abcdefghijklmnopqrstuvwxyz";
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.WEB_TRUSTED_PROXY_HOPS;
  delete process.env.INTERNAL_PROXY_SECRET;
  delete process.env.WEB_EDGE_SECRET;
});

const headers = (values) => new Headers(values);
// A request as the reverse proxy would deliver it
const viaProxy = (values) => {
  process.env.WEB_EDGE_SECRET = edge;
  return new Headers({ ...values, "x-iotnext-edge-secret": edge });
};

async function sent(incoming, init) {
  let result;
  globalThis.fetch = async (_url, options) => {
    result = options.headers;
    return new Response(null);
  };
  await apiFetch({ headers: headers(incoming) }, "http://api.invalid", init);
  return result;
}

test("trusts no forwarding header without a configured proxy", () => {
  const spoofed = headers({
    "x-forwarded-for": "198.51.100.1",
    "x-real-ip": "198.51.100.2",
  });

  for (const hops of [undefined, "0", "-1", "1.5", "true"]) {
    if (hops !== undefined) process.env.WEB_TRUSTED_PROXY_HOPS = hops;
    assert.equal(clientIp(spoofed), null);
  }
});

test("takes the entry appended by the trusted proxies, not the first", () => {
  const chain = viaProxy({
    "x-forwarded-for": "192.0.2.66, 203.0.113.5, 10.0.0.2",
    "x-real-ip": "192.0.2.77",
  });

  process.env.WEB_TRUSTED_PROXY_HOPS = "1";
  assert.equal(clientIp(chain), "10.0.0.2");
  process.env.WEB_TRUSTED_PROXY_HOPS = "2";
  assert.equal(clientIp(chain), "203.0.113.5");
  process.env.WEB_TRUSTED_PROXY_HOPS = "4";
  assert.equal(clientIp(chain), null);
});

test("handles IPv6, ports, empty and invalid values", () => {
  process.env.WEB_TRUSTED_PROXY_HOPS = "1";
  const read = (value) => clientIp(viaProxy({ "x-forwarded-for": value }));

  assert.equal(read("2001:db8::1"), "2001:db8::1");
  assert.equal(read("[2001:db8::1]:443"), "2001:db8::1");
  assert.equal(read("203.0.113.7:8080"), "203.0.113.7");
  assert.equal(read("::ffff:203.0.113.7"), "::ffff:203.0.113.7");

  for (const value of ["", "unknown", "203.0.113.7,", "999.0.0.1"]) {
    assert.equal(read(value), null);
  }

  assert.equal(clientIp(viaProxy({})), null);
});

test("sends the internal headers only with a secret and a trusted IP", async () => {
  process.env.WEB_EDGE_SECRET = edge;
  const incoming = {
    "x-forwarded-for": "203.0.113.5",
    "x-iotnext-edge-secret": edge,
  };
  const forged = {
    headers: {
      "x-iotnext-client-ip": "192.0.2.1",
      "x-iotnext-proxy-secret": "forged",
      Origin: "http://localhost:3000",
    },
  };

  let result = await sent(incoming, forged);
  assert.equal(result.get("x-iotnext-client-ip"), null);
  assert.equal(result.get("x-iotnext-proxy-secret"), null);
  assert.equal(result.get("origin"), "http://localhost:3000");

  process.env.WEB_TRUSTED_PROXY_HOPS = "1";
  process.env.INTERNAL_PROXY_SECRET = secret;
  result = await sent(
    { ...incoming, "x-iotnext-client-ip": "192.0.2.9" },
    forged,
  );
  assert.equal(result.get("x-iotnext-client-ip"), "203.0.113.5");
  assert.equal(result.get("x-iotnext-proxy-secret"), secret);
  assert.equal(result.get("x-forwarded-for"), null);
  assert.equal(result.get("x-iotnext-edge-secret"), null);
});

test("direct requests with rotating X-Forwarded-For get no identity", async () => {
  process.env.WEB_TRUSTED_PROXY_HOPS = "1";
  process.env.INTERNAL_PROXY_SECRET = secret;
  process.env.WEB_EDGE_SECRET = edge;

  // No secret, a wrong one, and one of the other two secrets
  for (const [index, presented] of [undefined, "", "wrong", secret].entries()) {
    const incoming = {
      "x-forwarded-for": `198.51.100.${index}`,
      "x-real-ip": `198.51.100.${index}`,
      "x-iotnext-client-ip": `198.51.100.${index}`,
    };
    if (presented !== undefined) {
      incoming["x-iotnext-edge-secret"] = presented;
    }

    const result = await sent(incoming);

    assert.equal(result.get("x-iotnext-client-ip"), null);
    assert.equal(result.get("x-iotnext-proxy-secret"), null);
  }
});

test("trusts nothing when no edge secret is configured", () => {
  process.env.WEB_TRUSTED_PROXY_HOPS = "1";

  assert.equal(
    clientIp(
      headers({
        "x-forwarded-for": "198.51.100.1",
        "x-iotnext-edge-secret": "",
      }),
    ),
    null,
  );
});

test("passes Retry-After through only when the API sent it", () => {
  assert.deepEqual(
    retryAfterHeaders(new Response(null, { headers: { "Retry-After": "30" } })),
    { "Retry-After": "30" },
  );
  assert.deepEqual(retryAfterHeaders(new Response(null)), {});
});
