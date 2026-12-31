"use client";

import { useCallback, useEffect, useState } from "react";
import ProductVariantPicker from "@/components/admin/warehouse/ProductVariantPicker";
import PendingOperationNotice from "@/components/admin/warehouse/PendingOperationNotice";
import {
  createWarehouseSender,
  type PendingOperation,
} from "@/lib/warehouse-operation";

type Warehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
};

type FormState = {
  variantId: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  quantity: string;
  reason: string;
};

const INITIAL_FORM: FormState = {
  variantId: "",
  sourceWarehouseId: "",
  destinationWarehouseId: "",
  quantity: "1",
  reason: "",
};

async function parseResponse(response: Response): Promise<unknown> {
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      result &&
      typeof result === "object" &&
      "message" in result &&
      typeof result.message === "string"
        ? result.message
        : "درخواست ناموفق بود.";

    throw new Error(message);
  }

  return result;
}

export default function TransferPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [send] = useState(() => createWarehouseSender());
  const [pending, setPending] = useState<PendingOperation | null>(null);

  // IndexedDB is only there after the page has mounted
  useEffect(() => {
    void send.pending().then(setPending);
  }, [send]);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [result, setResult] = useState<unknown>(null);

  const fetchWarehouses = useCallback(async (): Promise<Warehouse[]> => {
    const response = await fetch("/api/admin/warehouse", {
      cache: "no-store",
    });

    const data = await parseResponse(response);

    let list: Warehouse[] = [];

    if (Array.isArray(data)) {
      list = data as Warehouse[];
    } else if (
      data &&
      typeof data === "object" &&
      "data" in data &&
      Array.isArray(data.data)
    ) {
      list = data.data as Warehouse[];
    }

    return list.filter((item) => item.isActive);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);

      try {
        const activeWarehouses = await fetchWarehouses();

        if (!active) return;

        setWarehouses(activeWarehouses);
        setForm((previous) => ({
          ...previous,
          sourceWarehouseId:
            previous.sourceWarehouseId || activeWarehouses[0]?.id || "",
          destinationWarehouseId:
            previous.destinationWarehouseId ||
            activeWarehouses[1]?.id ||
            "",
        }));
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "دریافت فهرست انبارها ناموفق بود.",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [fetchWarehouses]);

  function updateField<K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  async function discardPending() {
    if (send.isBusy() || !pending) return;

    const confirmed = window.confirm(
      "این عملیات لغو شود؟ اگر قبلاً ثبت شده باشد لغو نمی‌شود و به شما اعلام می‌شود.",
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setResult(null);
    setSubmitting(true);

    try {
      const answer = await send.discard(pending.idempotencyKey);

      if (answer?.applied) {
        setResult(answer.result);
        setSuccess("این عملیات قبلاً ثبت شده بود و لغو نشد.");
        setForm((previous) => ({
          ...previous,
          variantId: "",
          quantity: "1",
          reason: "",
        }));
      } else if (answer) {
        setSuccess("عملیات لغو شد و دیگر اعمال نمی‌شود.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "لغو عملیات ناموفق بود.",
      );
    } finally {
      setPending(await send.pending());
      setSubmitting(false);
    }
  }

  async function resendPending() {
    if (send.isBusy() || !pending) return;

    setError("");
    setSuccess("");
    setResult(null);
    setSubmitting(true);

    try {
      const sent = await send.resume(pending.idempotencyKey);

      if (sent) {
        setResult(sent.data);
        setSuccess("نتیجه عملیات قبلی مشخص شد: ثبت شده است.");
        // So that the next click does not start the same action again
        setForm((previous) => ({
          ...previous,
          variantId: "",
          quantity: "1",
          reason: "",
        }));
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "ثبت عملیات با خطا مواجه شد.",
      );
    } finally {
      setPending(await send.pending());
      setSubmitting(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (send.isBusy()) return;

    setError("");
    setSuccess("");
    setResult(null);

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        form.variantId.trim(),
      )
    ) {
      setError("لطفاً یک محصول و تنوع معتبر انتخاب کن.");
      return;
    }

    if (!form.sourceWarehouseId || !form.destinationWarehouseId) {
      setError("هر دو انبار مبدأ و مقصد را انتخاب کن.");
      return;
    }

    if (form.sourceWarehouseId === form.destinationWarehouseId) {
      setError("انبار مبدأ و مقصد نباید یکسان باشند.");
      return;
    }

    const quantity = Number(form.quantity);

    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 100000000
    ) {
      setError("تعداد باید عدد صحیح مثبت و حداکثر ۱۰۰ میلیون باشد.");
      return;
    }

    if (form.reason.length > 500) {
      setError("توضیحات نباید بیشتر از ۵۰۰ کاراکتر باشد.");
      return;
    }

    setSubmitting(true);

    try {
      const body = {
        variantId: form.variantId.trim(),
        sourceWarehouseId: form.sourceWarehouseId,
        destinationWarehouseId: form.destinationWarehouseId,
        quantity,
        ...(form.reason.trim()
          ? { reason: form.reason.trim() }
          : {}),
      };

      const sent = await send("transfer", body);

      // A second click while the first request is running
      if (!sent) return;

      const { data } = sent;

      setResult(data);
      setSuccess("انتقال کالا با موفقیت انجام شد.");

      setForm((previous) => ({
        ...previous,
        variantId: "",
        quantity: "1",
        reason: "",
      }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "انتقال کالا ناموفق بود.",
      );
    } finally {
      setPending(await send.pending());
      setSubmitting(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <p className="mb-2 text-sm font-bold text-cyan-400">
            عملیات انبار
          </p>

          <h1 className="text-2xl font-black sm:text-3xl">
            انتقال کالا بین انبارها
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            انتقال موجودی یک تنوع محصول از انبار مبدأ به انبار مقصد
          </p>
        </header>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            {success}
          </div>
        )}

        {pending && (
          <PendingOperationNotice
            action={pending}
            warehouses={warehouses}
            disabled={submitting}
            onResend={() => void resendPending()}
            onDiscard={() => void discardPending()}
          />
        )}

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
          <form onSubmit={submit} className="space-y-6">
            <ProductVariantPicker
              value={form.variantId}
              onChange={(variantId) =>
                updateField("variantId", variantId)
              }
              disabled={submitting}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-bold text-slate-300">
                  انبار مبدأ
                </label>

                <select
                  value={form.sourceWarehouseId}
                  onChange={(event) =>
                    updateField("sourceWarehouseId", event.target.value)
                  }
                  required
                  disabled={loading || submitting}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
                >
                  <option value="">
                    انتخاب انبار مبدأ
                  </option>

                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name} ({warehouse.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-slate-300">
                  انبار مقصد
                </label>

                <select
                  value={form.destinationWarehouseId}
                  onChange={(event) =>
                    updateField(
                      "destinationWarehouseId",
                      event.target.value,
                    )
                  }
                  required
                  disabled={loading || submitting}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
                >
                  <option value="">
                    انتخاب انبار مقصد
                  </option>

                  {warehouses.map((warehouse) => (
                    <option
                      key={warehouse.id}
                      value={warehouse.id}
                      disabled={
                        warehouse.id === form.sourceWarehouseId
                      }
                    >
                      {warehouse.name} ({warehouse.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-center py-1 text-cyan-400">
              <span className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 px-5 py-3 text-sm font-bold">
                مبدأ ← انتقال کالا → مقصد
              </span>
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-slate-300">
                تعداد قابل انتقال
              </label>

              <input
                type="number"
                min="1"
                max="100000000"
                step="1"
                required
                value={form.quantity}
                onChange={(event) =>
                  updateField("quantity", event.target.value)
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-slate-300">
                توضیحات
              </label>

              <textarea
                value={form.reason}
                onChange={(event) =>
                  updateField("reason", event.target.value)
                }
                maxLength={500}
                rows={3}
                placeholder="علت انتقال کالا..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
              />
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-7 text-amber-300">
              انتقال فقط زمانی انجام می‌شود که موجودی قابل فروش در انبار
              مبدأ کافی باشد. موجودی انبار مبدأ و مقصد و دو رکورد گردش کالا
              در یک تراکنش ثبت می‌شوند.
            </div>

            <button
              type="submit"
              disabled={
                loading ||
                submitting ||
                warehouses.length < 2
              }
              className="w-full rounded-xl bg-cyan-500 px-5 py-4 font-black text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? "در حال انتقال..."
                : "ثبت انتقال کالا"}
            </button>

            {!loading && warehouses.length < 2 && (
              <p className="text-center text-xs text-amber-400">
                برای انتقال کالا باید حداقل دو انبار فعال داشته باشی.
              </p>
            )}
          </form>
        </section>

        {result !== null && (
          <section className="rounded-2xl border border-emerald-500/20 bg-slate-900 p-5">
            <h2 className="mb-3 font-black text-emerald-400">
              نتیجه انتقال
            </h2>

            <pre
              dir="ltr"
              className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-300"
            >
              {JSON.stringify(result, null, 2)}
            </pre>

            <a
              href="/admin/warehouse/movements"
              className="mt-4 inline-flex rounded-xl bg-cyan-500 px-4 py-3 text-sm font-bold text-slate-950"
            >
              مشاهده گردش کالا
            </a>
          </section>
        )}
      </div>
    </main>
  );
}
