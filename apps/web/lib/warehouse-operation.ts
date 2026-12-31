// Sends stock in / stock out / transfer requests. An action is saved in the
// browser, with its idempotency key, BEFORE it is sent and until its result is
// known. After a timeout, a refresh or a closed tab it is sent again with the
// same key, so it cannot move stock twice. There is one slot for all tabs, and
// it is claimed atomically: while an action is unresolved, no tab can start
// another one or overwrite it.

export type WarehouseOperation = "stock-in" | "stock-out" | "transfer";

export type PendingOperation = {
  operation: WarehouseOperation;
  body: Record<string, string | number>;
  idempotencyKey: string;
  createdAt: string;
};

export type PendingStore = {
  read(): Promise<PendingOperation | null>;
  // Saves `action` unless one is already saved. Returns the saved one.
  claim(action: PendingOperation): Promise<PendingOperation>;
  // Removes the saved action only if it has this key
  remove(idempotencyKey: string): Promise<void>;
};

const DATABASE = "iotnext-warehouse";
const TABLE = "pending-operation";
const SLOT = "current";

const UNKNOWN_RESULT =
  "نتیجه عملیات مشخص نیست. عملیات ذخیره شد؛ «ارسال دوباره همان عملیات» را بزنید تا دو بار اعمال نشود.";
const UNRESOLVED =
  "نتیجه عملیات قبلی هنوز مشخص نیست. اول همان را دوباره بفرستید یا آن را کنار بگذارید.";
const NO_STORAGE =
  "مرورگر اجازه ذخیره‌سازی نمی‌دهد؛ برای جلوگیری از ثبت تکراری، عملیات ارسال نشد.";

// crypto.randomUUID() is missing on plain HTTP; getRandomValues() is not
export function createIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

// IndexedDB runs overlapping "readwrite" transactions one after another, also
// across tabs, so nothing can happen between the read and the write inside one.
export function indexedDbStore(
  // Read on each use: it does not exist while the page renders on the server
  factory: () => IDBFactory = () => window.indexedDB,
): PendingStore {
  function open() {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // Resolves with what is in the slot, once the transaction has committed
  async function transact(
    mode: IDBTransactionMode,
    change?: (
      table: IDBObjectStore,
      saved: PendingOperation | null,
    ) => PendingOperation | null,
  ) {
    const database = await open();

    try {
      return await new Promise<PendingOperation | null>((resolve, reject) => {
        const transaction = database.transaction(TABLE, mode, {
          durability: "strict",
        });
        const table = transaction.objectStore(TABLE);
        const request = table.get(SLOT);
        let result: PendingOperation | null = null;

        request.onsuccess = () => {
          const saved = (request.result as PendingOperation | undefined) ?? null;
          result = change ? change(table, saved) : saved;
        };
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }

  return {
    read: () => transact("readonly"),

    async claim(action) {
      const claimed = await transact("readwrite", (table, saved) => {
        if (saved) return saved;
        table.add(action, SLOT);
        return action;
      });

      return claimed!;
    },

    async remove(idempotencyKey) {
      await transact("readwrite", (table, saved) => {
        if (saved?.idempotencyKey === idempotencyKey) table.delete(SLOT);
        return null;
      });
    },
  };
}

export function createWarehouseSender(
  send: typeof fetch = (input, init) => fetch(input, init),
  store: PendingStore = indexedDbStore(),
) {
  let busy = false;

  const pending = () => store.read().catch(() => null);

  // A record that could not be removed is only sent again with the same key
  const forget = (idempotencyKey: string) =>
    store.remove(idempotencyKey).catch(() => undefined);

  async function post(path: string, body: object) {
    let response: Response;
    let data: unknown;

    try {
      response = await send(`/api/admin/warehouse/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      data = await response.json();
    } catch {
      throw new Error(UNKNOWN_RESULT);
    }

    return { response, data };
  }

  // The only way to give up on a key without a success answer. The server
  // voids it first, so a request still on its way, from this tab, another tab
  // or before a refresh, can no longer move stock. If it already did, the
  // server says so. The record stays unless the server has answered.
  async function voidKey(idempotencyKey: string) {
    const { response, data } = await post("operations/cancel", {
      idempotencyKey,
    });
    const answer = data as { applied?: unknown; result?: unknown } | null;

    if (!response.ok || typeof answer?.applied !== "boolean") {
      throw new Error(UNKNOWN_RESULT);
    }

    await forget(idempotencyKey);
    return { applied: answer.applied, result: answer.result };
  }

  async function deliver({ operation, body, idempotencyKey }: PendingOperation) {
    const { response, data } = await post(operation, {
      ...body,
      idempotencyKey,
    });

    if (!response.ok) {
      const message = (data as { message?: unknown } | null)?.message;
      const error = new Error(
        response.status >= 500
          ? UNKNOWN_RESULT
          : typeof message === "string"
            ? message
            : "عملیات ناموفق بود.",
      );

      // 400 and 404 refuse the action. Another request with this key may still
      // be on its way, so the key is voided before it is forgotten. Any other
      // status (timeout, 401, 409, 429, 5xx) leaves the action saved.
      if (response.status === 400 || response.status === 404) {
        const voided = await voidKey(idempotencyKey).catch(() => null);
        if (voided?.applied) return { data: voided.result };
      }

      throw error;
    }

    await forget(idempotencyKey);
    return { data };
  }

  // Returns null, sending nothing, while this form is already sending
  async function exclusive<T>(work: () => Promise<T>): Promise<T | null> {
    if (busy) return null;
    busy = true;

    try {
      return await work();
    } finally {
      busy = false;
    }
  }

  const submit = (
    operation: WarehouseOperation,
    body: PendingOperation["body"],
  ) =>
    exclusive(async () => {
      let action: PendingOperation;

      try {
        action = await store.claim({
          operation,
          body,
          idempotencyKey: createIdempotencyKey(),
          createdAt: new Date().toISOString(),
        });
      } catch {
        throw new Error(NO_STORAGE);
      }

      // Another action holds the slot. The same one is sent with its key.
      if (
        JSON.stringify([action.operation, action.body]) !==
        JSON.stringify([operation, body])
      ) {
        throw new Error(UNRESOLVED);
      }

      return deliver(action);
    });

  // Sends the saved action again, exactly as it was. The key is the one the
  // user was shown: another tab may have changed the slot since.
  const resume = (idempotencyKey: string) =>
    exclusive(async () => {
      const action = await pending();
      return action?.idempotencyKey === idempotencyKey ? deliver(action) : null;
    });

  // Cancels the action on the server, then frees the slot
  const discard = (idempotencyKey: string) =>
    exclusive(() => voidKey(idempotencyKey));

  return Object.assign(submit, {
    pending,
    resume,
    discard,
    isBusy: () => busy,
  });
}
