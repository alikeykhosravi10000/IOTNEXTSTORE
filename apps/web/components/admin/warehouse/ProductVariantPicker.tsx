"use client";

import { useEffect, useState } from "react";

export type ProductVariant = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price: number | string | null;
  product: {
    id: string;
    name: string;
  };
};

type Props = {
  value: string;
  onChange: (variantId: string) => void;
  disabled?: boolean;
};

async function parseResponse(response: Response): Promise<unknown> {
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      result &&
      typeof result === "object" &&
      "message" in result
        ? Array.isArray(result.message)
          ? result.message.join("، ")
          : String(result.message)
        : "جست‌وجوی محصولات ناموفق بود.";

    throw new Error(message);
  }

  return result;
}

function extractVariants(data: unknown): ProductVariant[] {
  if (Array.isArray(data)) {
    return data as ProductVariant[];
  }

  if (
    data &&
    typeof data === "object" &&
    "data" in data &&
    Array.isArray(data.data)
  ) {
    return data.data as ProductVariant[];
  }

  return [];
}

export default function ProductVariantPicker({
  value,
  onChange,
  disabled = false,
}: Props) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<ProductVariant[]>([]);
  const [selected, setSelected] = useState<ProductVariant | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const term = search.trim();

    if (term.length < 2) return;

    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/admin/warehouse/products/search?search=${encodeURIComponent(term)}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          },
        );

        const data = await parseResponse(response);

        if (!controller.signal.aborted) {
          setItems(extractVariants(data));
          setOpen(true);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setItems([]);
          setError(
            err instanceof Error
              ? err.message
              : "جست‌وجوی محصولات ناموفق بود.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  function chooseVariant(item: ProductVariant) {
    setSelected(item);
    onChange(item.id);
    setSearch("");
    setItems([]);
    setLoading(false);
    setOpen(false);
    setError("");
  }

  function clearSelection() {
    setSelected(null);
    onChange("");
    setSearch("");
    setItems([]);
    setLoading(false);
    setError("");
    setOpen(false);
  }

  const selectedVariant =
    selected && selected.id === value ? selected : null;

  return (
    <div className="space-y-3">
      <label className="block text-sm font-bold text-slate-300">
        جست‌وجوی محصول یا تنوع محصول
      </label>

      {selectedVariant ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold text-emerald-300">
                {selectedVariant.product?.name ?? "محصول"}
              </p>

              <p className="mt-1 text-sm text-slate-200">
                {selectedVariant.name}
              </p>

              <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                {selectedVariant.sku && (
                  <span dir="ltr" className="rounded bg-slate-950 px-2 py-1">
                    SKU: {selectedVariant.sku}
                  </span>
                )}

                {selectedVariant.barcode && (
                  <span dir="ltr" className="rounded bg-slate-950 px-2 py-1">
                    بارکد: {selectedVariant.barcode}
                  </span>
                )}
              </div>

              <p className="mt-2 break-all text-left font-mono text-xs text-slate-500">
                Variant ID: {selectedVariant.id}
              </p>
            </div>

            <button
              type="button"
              onClick={clearSelection}
              disabled={disabled}
              className="shrink-0 rounded-lg border border-red-500/30 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-500/10 disabled:opacity-50"
            >
              تغییر کالا
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setItems([]);
              setLoading(false);
              setError("");
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              window.setTimeout(() => setOpen(false), 150);
            }}
            disabled={disabled}
            placeholder="نام محصول، نام تنوع، SKU یا بارکد..."
            autoComplete="off"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500 disabled:opacity-50"
          />

          {loading && (
            <p className="mt-2 text-xs text-cyan-400">
              در حال جست‌وجو...
            </p>
          )}

          {error && (
            <p className="mt-2 text-xs text-red-400">
              {error}
            </p>
          )}

          {search.trim().length > 0 && search.trim().length < 2 && (
            <p className="mt-2 text-xs text-slate-500">
              برای جست‌وجو حداقل دو کاراکتر وارد کن.
            </p>
          )}

          {open && !loading && items.length > 0 && (
            <div className="absolute z-30 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseVariant(item)}
                  className="block w-full border-b border-slate-800 p-4 text-right last:border-b-0 hover:bg-slate-800"
                >
                  <span className="block font-bold text-slate-100">
                    {item.product?.name ?? "محصول بدون نام"}
                  </span>

                  <span className="mt-1 block text-sm text-cyan-300">
                    {item.name}
                  </span>

                  <span className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                    {item.sku && (
                      <span dir="ltr">SKU: {item.sku}</span>
                    )}

                    {item.barcode && (
                      <span dir="ltr">بارکد: {item.barcode}</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}

          {open &&
            !loading &&
            !error &&
            search.trim().length >= 2 &&
            items.length === 0 && (
              <div className="mt-2 rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-400">
                محصول یا تنوع فعالی با این مشخصات پیدا نشد.
              </div>
            )}
        </div>
      )}

      <p className="text-xs leading-6 text-slate-500">
        محصول را از فهرست انتخاب کن. شناسه تنوع محصول به‌صورت خودکار
        برای ثبت عملیات ارسال می‌شود.
      </p>
    </div>
  );
}
