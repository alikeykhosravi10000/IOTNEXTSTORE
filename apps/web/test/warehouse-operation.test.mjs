import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createIdempotencyKey,
  createWarehouseSender,
  indexedDbStore,
} from "../lib/warehouse-operation.ts";

const body = { warehouseId: "w1", variantId: "v1", quantity: 2 };

// The part of IndexedDB the store uses. One database is shared by all "tabs",
// and overlapping transactions run one after another, as in a browser.
function fakeIndexedDb() {
  const data = new Map();
  let created = false;
  let queue = Promise.resolve();

  function transaction() {
    const steps = [];
    const request = (run) => {
      const pending = {};
      steps.push(() => {
        pending.result = run();
        pending.onsuccess?.();
      });
      return pending;
    };
    const current = {
      objectStore: () => ({
        get: (key) => request(() => structuredClone(data.get(key))),
        add: (value, key) =>
          request(() => {
            assert.equal(data.has(key), false, "add() never overwrites");
            data.set(key, structuredClone(value));
          }),
        delete: (key) => request(() => data.delete(key)),
      }),
    };
    queue = queue.then(
      () =>
        new Promise((resolve) =>
          setImmediate(() => {
            for (let step = 0; step < steps.length; step += 1) steps[step]();
            current.oncomplete?.();
            resolve();
          }),
        ),
    );
    return current;
  }

  const database = {
    createObjectStore: () => (created = true),
    transaction,
    close: () => {},
  };

  return {
    open() {
      const request = {};
      setImmediate(() => {
        request.result = database;
        if (!created) request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  };
}

// A new store over the same database is another tab, or the same one reloaded
const tab = (send, database) =>
  createWarehouseSender(send, indexedDbStore(() => database));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Records every request and answers with the queued replies
function server(...replies) {
  const calls = [];
  const send = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body) });
    const reply =
      replies.shift() ??
      (url.endsWith("cancel")
        ? { status: 201, data: { applied: false, result: null } }
        : { status: 201, data: { ok: true } });
    if (reply instanceof Error) throw reply;
    if (reply.wait) await reply.wait;
    return new Response(JSON.stringify(reply.data ?? {}), {
      status: reply.status ?? 201,
    });
  };
  const database = fakeIndexedDb();
  // Each call is a page load over the same browser storage
  const mount = () => tab(send, database);
  return { calls, mount, submit: mount() };
}

test("sends each operation to its route with the fields and a key", async () => {
  const { calls, submit } = server();

  for (const operation of ["stock-in", "stock-out", "transfer"]) {
    assert.deepEqual(await submit(operation, body), { data: { ok: true } });
  }

  assert.deepEqual(
    calls.map((call) => [call.method, call.url]),
    [
      ["POST", "/api/admin/warehouse/stock-in"],
      ["POST", "/api/admin/warehouse/stock-out"],
      ["POST", "/api/admin/warehouse/transfer"],
    ],
  );
  const { idempotencyKey, ...fields } = calls[0].body;
  assert.deepEqual(fields, body);
  assert.match(idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab]/);
});

test("uses a new key for each new action, also an identical one", async () => {
  const { calls, submit } = server();

  await submit("stock-in", body);
  await submit("stock-in", body);

  assert.notEqual(calls[0].body.idempotencyKey, calls[1].body.idempotencyKey);
  assert.notEqual(createIdempotencyKey(), createIdempotencyKey());
});

test("keeps the key until the result is known and starts nothing else", async () => {
  const { calls, submit } = server(
    new TypeError("network"),
    { status: 502 },
    { status: 401, data: { message: "expired" } },
    { status: 409, data: { message: "busy" } },
    { status: 429, data: { message: "slow down" } },
  );

  for (const message of [/مشخص نیست/, /مشخص نیست/, /expired/, /busy/, /slow down/]) {
    await assert.rejects(submit("stock-out", body), message);
  }
  await assert.rejects(submit("stock-out", { ...body, quantity: 3 }), /هنوز مشخص نیست/);
  await assert.rejects(submit("stock-in", body), /هنوز مشخص نیست/);
  await submit("stock-out", body);

  assert.equal(calls.length, 6);
  assert.equal(new Set(calls.map((call) => call.body.idempotencyKey)).size, 1);
  assert.equal(await submit.pending(), null);
});

test("frees the form when the server refuses the action", async () => {
  for (const status of [400, 404]) {
    const { submit } = server({ status, data: { message: "no" } });
    await assert.rejects(submit("stock-out", body), { message: "no" });
    assert.equal(await submit.pending(), null);
  }
});

// A backend that applies each key once, and whose first answer is lost
function lossyBackend() {
  const stock = { a: 100, b: 0 };
  const done = new Set();
  let lose = true;

  const send = async (url, init) => {
    const { idempotencyKey, quantity } = JSON.parse(init.body);
    if (!done.has(idempotencyKey)) {
      done.add(idempotencyKey);
      if (url.endsWith("stock-in")) stock.a += quantity;
      else stock.a -= quantity;
      if (url.endsWith("transfer")) stock.b += quantity;
    }
    if (lose) {
      lose = false;
      throw new DOMException("timed out", "TimeoutError");
    }
    return new Response("{}", { status: 201 });
  };

  return { stock, send };
}

for (const [operation, expected] of [
  ["stock-in", { a: 110, b: 0 }],
  ["stock-out", { a: 90, b: 0 }],
  ["transfer", { a: 90, b: 10 }],
]) {
  const action = { ...body, quantity: 10 };

  for (const [how, again] of [
    [
      "the resend button",
      async (submit) => submit.resume((await submit.pending()).idempotencyKey),
    ],
    ["the refilled form", (submit) => submit(operation, action)],
  ]) {
    test(`${operation}: after a timeout and a refresh, ${how} moves nothing twice`, async () => {
      const backend = lossyBackend();
      const database = fakeIndexedDb();
      const mount = () => tab(backend.send, database);

      await assert.rejects(mount()(operation, action), /مشخص نیست/);
      assert.deepEqual(backend.stock, expected);

      const reloaded = mount();
      assert.deepEqual((await reloaded.pending()).body, action);
      await again(reloaded);

      assert.deepEqual(backend.stock, expected);
      assert.equal(await mount().pending(), null);
    });
  }
}

test("saves the action before sending, so a refresh in flight keeps it", async () => {
  let release;
  const wait = new Promise((resolve) => (release = resolve));
  const { calls, submit, mount } = server({ wait });

  const first = submit("stock-in", body);
  await settle();
  const reloaded = mount();
  const saved = await reloaded.pending();
  assert.deepEqual(saved.body, body);
  await reloaded.resume(saved.idempotencyKey);
  assert.equal(calls[1].body.idempotencyKey, calls[0].body.idempotencyKey);
  release();
  await first;
});

for (const operation of ["stock-in", "stock-out", "transfer"]) {
  test(`${operation}: two tabs sending at once start one action, kept after a timeout`, async () => {
    const backend = lossyBackend();
    const sent = [];
    const send = (url, init) => {
      sent.push(JSON.parse(init.body));
      return backend.send(url, init);
    };
    const database = fakeIndexedDb();

    const results = await Promise.allSettled([
      tab(send, database)(operation, { ...body, quantity: 10 }),
      tab(send, database)(operation, { ...body, quantity: 7 }),
    ]);

    // One was sent and its answer lost; the other was never sent
    assert.equal(sent.length, 1);
    assert.match(results[0].reason.message, /مشخص نیست/);
    assert.match(results[1].reason.message, /هنوز مشخص نیست/);
    const saved = await tab(send, database).pending();
    assert.equal(saved.idempotencyKey, sent[0].idempotencyKey);

    const before = { ...backend.stock };
    await tab(send, database).resume(saved.idempotencyKey);
    assert.deepEqual(backend.stock, before);
    assert.equal(await tab(send, database).pending(), null);
  });

  test(`${operation}: two tabs sending the same action share one key`, async () => {
    const backend = lossyBackend();
    const sent = [];
    const send = (url, init) => {
      sent.push(JSON.parse(init.body));
      return backend.send(url, init);
    };
    const database = fakeIndexedDb();
    const action = { ...body, quantity: 10 };

    await Promise.allSettled([
      tab(send, database)(operation, action),
      tab(send, database)(operation, action),
    ]);

    assert.equal(sent.length, 2);
    assert.equal(sent[0].idempotencyKey, sent[1].idempotencyKey);
    assert.equal(backend.stock.a, operation === "stock-in" ? 110 : 90);
  });
}

test("a tab with an old notice cannot resend or discard a newer action", async () => {
  const { calls, mount } = server(
    new TypeError("network"),
    undefined, // the cancellation succeeds
    new TypeError("network"),
  );

  await assert.rejects(mount()("stock-in", body));
  const old = await mount().pending();
  await mount().discard(old.idempotencyKey);
  await assert.rejects(mount()("stock-out", body));

  assert.equal(await mount().resume(old.idempotencyKey), null);
  await mount().discard(old.idempotencyKey);
  assert.equal((await mount().pending()).operation, "stock-out");
  // The second discard only voids the old key again
  assert.equal(calls.length, 4);
});

test("drops a saved action only when the user discards it", async () => {
  const { calls, submit, mount } = server(new TypeError("network"));

  await assert.rejects(submit("stock-in", body));
  await mount().discard((await mount().pending()).idempotencyKey);
  await mount()("stock-in", body);

  assert.equal(calls[1].url, "/api/admin/warehouse/operations/cancel");
  assert.equal(calls[1].body.idempotencyKey, calls[0].body.idempotencyKey);
  assert.notEqual(calls[2].body.idempotencyKey, calls[0].body.idempotencyKey);
});

test("sends nothing when the action cannot be saved", async () => {
  let sent = 0;
  const submit = createWarehouseSender(
    async () => (sent += 1),
    indexedDbStore(() => {
      throw new Error("IndexedDB is disabled");
    }),
  );

  await assert.rejects(submit("stock-in", body), /ارسال نشد/);
  assert.equal(sent, 0);
});

test("sends nothing while a request is running", async () => {
  let release;
  const wait = new Promise((resolve) => (release = resolve));
  const { calls, submit } = server({ wait });

  const first = submit("stock-in", body);
  assert.equal(submit.isBusy(), true);
  assert.equal(await submit("stock-in", body), null);
  await settle();
  release();
  await first;

  assert.equal(calls.length, 1);
  assert.equal(submit.isBusy(), false);
});

test("reports the backend message and never a false success", async () => {
  for (const message of [
    "موجودی انبار کافی نیست.",
    "این انبار غیرفعال است",
    "این کلید قبلاً برای درخواست دیگری استفاده شده است",
  ]) {
    const { submit } = server({ status: 409, data: { message } });
    await assert.rejects(submit("transfer", body), { message });
    assert.equal(submit.isBusy(), false);
  }
});

// A backend where each key is used once: by the operation or by its
// cancellation. Stock requests can be held on the way, as a slow server would.
function slowBackend() {
  const stock = { a: 100, b: 0 };
  const keys = new Map();
  const held = [];

  const send = async (url, init) => {
    const { idempotencyKey, quantity } = JSON.parse(init.body);
    const answer = (status, data) =>
      new Response(JSON.stringify(data), { status });

    if (url.endsWith("cancel")) {
      const used = keys.get(idempotencyKey);
      if (used === "applied") return answer(201, { applied: true, result: {} });
      keys.set(idempotencyKey, "cancelled");
      return answer(201, { applied: false, result: null });
    }

    await new Promise((resolve) => held.push(resolve));
    if (keys.get(idempotencyKey) === "cancelled") {
      return answer(409, { message: "این عملیات لغو شده است" });
    }
    if (!keys.has(idempotencyKey)) {
      keys.set(idempotencyKey, "applied");
      if (url.endsWith("stock-in")) stock.a += quantity;
      else stock.a -= quantity;
      if (url.endsWith("transfer")) stock.b += quantity;
    }
    return answer(201, {});
  };

  return { stock, send, arrive: () => held.shift()() };
}

for (const [operation, once] of [
  ["stock-in", { a: 110, b: 0 }],
  ["stock-out", { a: 90, b: 0 }],
  ["transfer", { a: 90, b: 10 }],
]) {
  const action = { ...body, quantity: 10 };

  test(`${operation}: cancelled in another tab while in flight, it never applies`, async () => {
    const backend = slowBackend();
    const database = fakeIndexedDb();
    const a = tab(backend.send, database);
    const b = tab(backend.send, database);

    const first = assert.rejects(a(operation, action), /لغو شده/);
    await settle();
    const key = (await b.pending()).idempotencyKey;
    assert.equal((await b.discard(key)).applied, false);

    const second = b(operation, action);
    await settle();
    backend.arrive(); // the cancelled request of tab A
    backend.arrive(); // the new request of tab B
    await Promise.all([first, second]);

    assert.deepEqual(backend.stock, once);
  });

  test(`${operation}: cancel after it applied says so and changes nothing`, async () => {
    const backend = slowBackend();
    const database = fakeIndexedDb();
    const a = tab(backend.send, database);
    const b = tab(backend.send, database);

    const first = a(operation, action);
    await settle();
    const key = (await b.pending()).idempotencyKey;
    backend.arrive();
    await first;
    const cancelled = await b.discard(key);

    assert.equal(cancelled.applied, true);
    assert.deepEqual(backend.stock, once);
    assert.equal(await b.pending(), null);
  });
}

test("keeps the action when the cancellation is not confirmed", async () => {
  const { submit, mount } = server(
    new TypeError("network"),
    new TypeError("network"),
    { status: 500 },
    { status: 201, data: {} },
  );

  await assert.rejects(submit("stock-in", body));
  const { idempotencyKey } = await mount().pending();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await assert.rejects(mount().discard(idempotencyKey), /مشخص نیست/);
    assert.equal((await mount().pending()).idempotencyKey, idempotencyKey);
  }
});

test("a refused request voids the key before the slot is freed", async () => {
  const { calls, submit } = server({ status: 400, data: { message: "no" } });

  await assert.rejects(submit("stock-out", body), { message: "no" });

  assert.equal(calls[1].url, "/api/admin/warehouse/operations/cancel");
  assert.equal(calls[1].body.idempotencyKey, calls[0].body.idempotencyKey);
  assert.equal(await submit.pending(), null);
});
