"use client";

import { useEffect, useState } from "react";
import PendingOperationNotice from "@/components/admin/warehouse/PendingOperationNotice";
import {
  createWarehouseSender,
  type PendingOperation,
} from "@/lib/warehouse-operation";
import ProductVariantPicker from "./ProductVariantPicker";

type Warehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
};

type Props = {
  mode: "stock-in" | "stock-out";
};

type FormState = {
  warehouseId: string;
  variantId: string;
  quantity: string;
  reason: string;
  referenceType: string;
  referenceId: string;
};

const INITIAL_FORM: FormState = {
  warehouseId: "",
  variantId: "",
  quantity: "1",
  reason: "",
  referenceType: "MANUAL",
  referenceId: "",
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
        : "عملیات ناموفق بود.";

    throw new Error(message);
  }

  return result;
}

export default function StockOperationForm({ mode }: Props) {
  const isStockIn = mode === "stock-in";

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [send] = useState(() => createWarehouseSender());
  const [pending, setPending] = useState<PendingOperation | null>(null);

  // IndexedDB is only there after the page has mounted
  useEffect(() => {
    void send.pending().then(setPending);
  }, [send]);

  const [form, setForm] = useState<FormState>(INITIAL_FORM);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [result, setResult] = useState<unknown>(null);

  useEffect(() => {
    let active = true;

    async function loadWarehouses() {
      try {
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

        const activeWarehouses = list.filter(
          (warehouse) => warehouse.isActive,
        );

        if (!active) return;

        setWarehouses(activeWarehouses);
        setForm((previous) => ({
          ...previous,
          warehouseId: activeWarehouses.some(
            (warehouse) => warehouse.id === previous.warehouseId,
          )
            ? previous.warehouseId
            : activeWarehouses[0]?.id ?? "",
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
          setLoadingWarehouses(false);
        }
      }
    }

    void loadWarehouses();

    return () => {
      active = false;
    };
  }, []);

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
          referenceId: "",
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
          referenceId: "",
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

    const quantity = Number(form.quantity);

    if (!form.warehouseId) {
      setError("لطفاً انبار را انتخاب کن.");
      return;
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        form.variantId.trim(),
      )
    ) {
      setError("لطفاً یک محصول و تنوع معتبر انتخاب کن.");
      return;
    }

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

    if (form.referenceType.length > 50) {
      setError("نوع مرجع نباید بیشتر از ۵۰ کاراکتر باشد.");
      return;
    }

    if (form.referenceId.length > 100) {
      setError("شناسه مرجع نباید بیشتر از ۱۰۰ کاراکتر باشد.");
      return;
    }

    setSubmitting(true);

    try {
      const body = {
        warehouseId: form.warehouseId,
        variantId: form.variantId.trim(),
        quantity,
        ...(form.reason.trim()
          ? { reason: form.reason.trim() }
          : {}),
        ...(form.referenceType.trim()
          ? { referenceType: form.referenceType.trim() }
          : {}),
        ...(form.referenceId.trim()
          ? { referenceId: form.referenceId.trim() }
          : {}),
      };

      const sent = await send(mode, body);

      // A second click while the first request is running
      if (!sent) return;

      const { data } = sent;

      setResult(data);
      setSuccess(
        isStockIn
          ? "ورود کالا با موفقیت ثبت شد."
          : "خروج کالا با موفقیت ثبت شد.",
      );

      setForm((previous) => ({
        ...previous,
        variantId: "",
        quantity: "1",
        reason: "",
        referenceId: "",
      }));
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

  const title = isStockIn
    ? "ورود کالا به انبار"
    : "خروج کالا از انبار";

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <p className="mb-2 text-sm font-bold text-cyan-400">
            مدیریت انبار
          </p>

          <h1 className="text-2xl font-black sm:text-3xl">{title}</h1>

          <p className="mt-2 text-sm text-slate-400">
            ثبت دقیق گردش کالا و به‌روزرسانی موجودی انبار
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
            <div>
              <label className="mb-2 block text-sm font-bold text-slate-300">
                انبار
              </label>

              <select
                value={form.warehouseId}
                onChange={(event) =>
                  updateField("warehouseId", event.target.value)
                }
                disabled={loadingWarehouses || submitting}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
              >
                <option value="">
                  {loadingWarehouses
                    ? "در حال دریافت انبارها..."
                    : "انتخاب انبار"}
                </option>

                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name} ({warehouse.code})
                  </option>
                ))}
              </select>

              {!loadingWarehouses && warehouses.length === 0 && (
                <p className="mt-2 text-xs text-amber-400">
                  هیچ انبار فعالی وجود ندارد.
                </p>
              )}
            </div>

            <ProductVariantPicker
              value={form.variantId}
              onChange={(variantId) =>
                updateField("variantId", variantId)
              }
              disabled={submitting}
            />

            <div>
              <label className="mb-2 block text-sm font-bold text-slate-300">
                تعداد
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
                توضیحات عملیات
              </label>

              <textarea
                value={form.reason}
                onChange={(event) =>
                  updateField("reason", event.target.value)
                }
                maxLength={500}
                rows={3}
                placeholder={
                  isStockIn
                    ? "مثلاً خرید جدید از تأمین‌کننده"
                    : "مثلاً خروج بابت فروش یا مصرف داخلی"
                }
                className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
              />

              <p className="mt-1 text-left text-xs text-slate-500">
                {form.reason.length}/500
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-bold text-slate-300">
                  نوع مرجع
                </label>

                <input
                  value={form.referenceType}
                  onChange={(event) =>
                    updateField("referenceType", event.target.value)
                  }
                  maxLength={50}
                  dir="ltr"
                  placeholder="MANUAL"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-left outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-slate-300">
                  شناسه مرجع
                </label>

                <input
                  value={form.referenceId}
                  onChange={(event) =>
                    updateField("referenceId", event.target.value)
                  }
                  maxLength={100}
                  dir="ltr"
                  placeholder="مثلاً INV-1001"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-left outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-950/70 p-4 text-sm leading-7 text-slate-400">
              {isStockIn
                ? "با ثبت این فرم، تعداد واردشده به موجودی انبار اضافه و یک گردش از نوع IN ثبت می‌شود."
                : "با ثبت این فرم، تعداد از موجودی قابل فروش کسر می‌شود. اگر موجودی قابل فروش کافی نباشد، عملیات انجام نخواهد شد."}
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                loadingWarehouses ||
                warehouses.length === 0
              }
              className={`w-full rounded-xl px-5 py-4 font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 ${
                isStockIn
                  ? "bg-emerald-400 hover:bg-emerald-300"
                  : "bg-orange-400 hover:bg-orange-300"
              }`}
            >
              {submitting
                ? "در حال ثبت عملیات..."
                : isStockIn
                  ? "ثبت ورود کالا"
                  : "ثبت خروج کالا"}
            </button>
          </form>
        </section>

        {result !== null && (
          <section className="rounded-2xl border border-emerald-500/20 bg-slate-900 p-5">
            <h2 className="mb-3 font-black text-emerald-400">
              نتیجه عملیات
            </h2>

            <p className="text-sm text-slate-300">
              عملیات با موفقیت ثبت شد.
            </p>

            <pre
              dir="ltr"
              className="mt-4 overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-6 text-slate-300"
            >
              {JSON.stringify(result, null, 2)}
            </pre>

            <a
              href="/admin/warehouse/movements"
              className="mt-4 inline-flex rounded-xl bg-cyan-500 px-4 py-3 text-sm font-bold text-slate-950"
            >
              مشاهده تاریخچه گردش کالا
            </a>
          </section>
        )}
      </div>
    </main>
  );
}