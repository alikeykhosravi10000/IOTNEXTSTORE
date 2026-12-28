"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Warehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
};

type InventoryItem = {
  id: string;
  variantId: string;
  warehouseId: string;
  quantityOnHand: number;
  quantityReserved: number;
  reorderPoint: number;
  quantityAvailable: number;
  updatedAt: string;
  warehouse: Warehouse;
  variant: {
    id: string;
    sku: string;
    barcode: string | null;
    name: string;
    price: number;
    isActive: boolean;
    product: {
      id: string;
      name: string;
      slug: string;
    };
  };
};

type InventoryResponse = {
  data: InventoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type Notice = {
  type: "success" | "error";
  message: string;
};

const inputClass =
  "w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20";

const buttonClass =
  "rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";

function formatNumber(value: number) {
  return new Intl.NumberFormat("fa-IR").format(value ?? 0);
}

function formatDate(value: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object" && "message" in data) {
    const message = (data as { message?: unknown }).message;

    if (typeof message === "string") return message;

    if (Array.isArray(message)) return message.join("، ");
  }

  return fallback;
}

export default function WarehouseInventoryPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [status, setStatus] = useState<"all" | "low" | "out">("all");

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [notice, setNotice] = useState<Notice | null>(null);

  const [editingItem, setEditingItem] =
    useState<InventoryItem | null>(null);

  const [reorderPoint, setReorderPoint] = useState("0");
  const [refreshKey, setRefreshKey] = useState(0);

  // دریافت فهرست انبارها؛ این تابع فقط داده را دریافت می‌کند.
  const fetchWarehouses = useCallback(async (): Promise<Warehouse[]> => {
    const response = await fetch("/api/admin/warehouse", {
      method: "GET",
      cache: "no-store",
    });

    const result: unknown = await response.json();

    if (!response.ok) {
      throw new Error(
        getErrorMessage(result, "خطا در دریافت انبارها"),
      );
    }

    if (Array.isArray(result)) {
      return result as Warehouse[];
    }

    if (
      result !== null &&
      typeof result === "object" &&
      "data" in result &&
      Array.isArray(result.data)
    ) {
      return result.data as Warehouse[];
    }

    return [];
  }, []);

  // دریافت موجودی کالاها؛ به‌روزرسانی state در این تابع انجام نمی‌شود.
  const fetchInventory =
    useCallback(async (): Promise<InventoryResponse> => {
      const params = new URLSearchParams();

      params.set("page", String(page));
      params.set("limit", String(limit));

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (warehouseId) {
        params.set("warehouseId", warehouseId);
      }

      if (status === "low") {
        params.set("lowStock", "true");
      }

      if (status === "out") {
        params.set("outOfStock", "true");
      }

      const response = await fetch(
        `/api/admin/warehouse/inventory/list?${params.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );

      const result: unknown = await response.json();

      if (!response.ok) {
        throw new Error(
          getErrorMessage(result, "خطا در دریافت موجودی انبار"),
        );
      }

      return result as InventoryResponse;
    }, [page, limit, search, warehouseId, status]);

  // بارگذاری اولیه انبارها
  useEffect(() => {
    let active = true;

    async function initializeWarehouses() {
      try {
        const result = await fetchWarehouses();

        if (active) {
          setWarehouses(result);
        }
      } catch (error) {
        if (active) {
          setNotice({
            type: "error",
            message:
              error instanceof Error
                ? error.message
                : "خطا در دریافت انبارها",
          });
        }
      }
    }

    void initializeWarehouses();

    return () => {
      active = false;
    };
  }, [fetchWarehouses]);

  // بارگذاری موجودی با تغییر فیلترها، صفحه یا درخواست بروزرسانی
  useEffect(() => {
    let active = true;

    async function initializeInventory() {
      try {
        const result = await fetchInventory();

        if (!active) return;

        setItems(Array.isArray(result.data) ? result.data : []);
        setTotal(result.pagination?.total ?? 0);
        setTotalPages(result.pagination?.totalPages ?? 0);
        setNotice((current) =>
          current?.type === "error" ? null : current,
        );
      } catch (error) {
        if (!active) return;

        setItems([]);
        setTotal(0);
        setTotalPages(0);
        setNotice({
          type: "error",
          message:
            error instanceof Error
              ? error.message
              : "خطا در دریافت موجودی",
        });
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initializeInventory();

    return () => {
      active = false;
    };
  }, [fetchInventory, refreshKey]);

  useEffect(() => {
    if (!notice) return;

    const timer = window.setTimeout(() => {
      setNotice(null);
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [notice]);

  // محاسبه آمار ردیف‌های صفحه جاری
  const summary = useMemo(() => {
    return items.reduce(
      (acc, item) => {
        acc.onHand += item.quantityOnHand;
        acc.reserved += item.quantityReserved;
        acc.available += item.quantityAvailable;

        if (item.quantityAvailable <= 0) {
          acc.out += 1;
        } else if (item.quantityAvailable <= item.reorderPoint) {
          acc.low += 1;
        }

        return acc;
      },
      {
        onHand: 0,
        reserved: 0,
        available: 0,
        low: 0,
        out: 0,
      },
    );
  }, [items]);

  function applyFilters() {
    setLoading(true);
    setPage(1);
    setRefreshKey((value) => value + 1);
  }

  function resetFilters() {
    setLoading(true);
    setSearch("");
    setWarehouseId("");
    setStatus("all");
    setPage(1);
    setRefreshKey((value) => value + 1);
  }

  function openReorderEditor(item: InventoryItem) {
    setEditingItem(item);
    setReorderPoint(String(item.reorderPoint));
  }

  // ذخیره نقطه سفارش
  async function saveReorderPoint() {
    if (!editingItem) return;

    const value = Number(reorderPoint);

    if (
      !Number.isInteger(value) ||
      value < 0 ||
      value > 100000000
    ) {
      setNotice({
        type: "error",
        message:
          "نقطه سفارش باید عدد صحیح بین صفر تا ۱۰۰ میلیون باشد.",
      });
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        "/api/admin/warehouse/inventory/reorder-point",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            variantId: editingItem.variantId,
            warehouseId: editingItem.warehouseId,
            reorderPoint: value,
          }),
        },
      );

      const result: unknown = await response.json();

      if (!response.ok) {
        throw new Error(
          getErrorMessage(result, "ذخیره نقطه سفارش ناموفق بود"),
        );
      }

      setNotice({
        type: "success",
        message: "نقطه سفارش با موفقیت به‌روزرسانی شد.",
      });

      setEditingItem(null);
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "خطا در ذخیره نقطه سفارش",
      });
    } finally {
      setSaving(false);
    }
  }

  function getStockStatus(item: InventoryItem) {
    if (item.quantityAvailable <= 0) {
      return {
        label: "ناموجود",
        className: "border-red-500/30 bg-red-500/10 text-red-400",
      };
    }

    if (item.quantityAvailable <= item.reorderPoint) {
      return {
        label: "موجودی کم",
        className:
          "border-amber-500/30 bg-amber-500/10 text-amber-400",
      };
    }

    return {
      label: "موجود",
      className:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    };
  }

  return (
    <main
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6 lg:p-8"
      dir="rtl"
    >
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-cyan-400">
              <span>مدیریت انبار</span>
              <span className="text-slate-600">/</span>
              <span className="text-slate-400">موجودی کالاها</span>
            </div>

            <h1 className="text-2xl font-bold text-white sm:text-3xl">
              موجودی انبار
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              مشاهده، جست‌وجو و مدیریت موجودی کالاها در انبارها
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshKey((value) => value + 1);
            }}
            disabled={loading}
            className={`${buttonClass} border border-slate-700 bg-slate-800 text-white hover:bg-slate-700`}
          >
            {loading ? "در حال دریافت..." : "↻ بروزرسانی"}
          </button>
        </div>

        {/* Notice */}
        {notice && (
          <div
            role="alert"
            className={`rounded-xl border p-4 text-sm ${
              notice.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/30 bg-red-500/10 text-red-300"
            }`}
          >
            {notice.message}
          </div>
        )}

        {/* Summary */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "تعداد ردیف‌های این صفحه",
              value: items.length,
              color: "text-cyan-400",
            },
            {
              title: "مجموع موجودی این صفحه",
              value: summary.onHand,
              color: "text-white",
            },
            {
              title: "موجودی رزروشده",
              value: summary.reserved,
              color: "text-amber-400",
            },
            {
              title: "موجودی قابل فروش",
              value: summary.available,
              color: "text-emerald-400",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
            >
              <p className="text-sm text-slate-400">{card.title}</p>
              <p className={`mt-3 text-3xl font-bold ${card.color}`}>
                {formatNumber(card.value)}
              </p>
            </div>
          ))}
        </section>

        {/* Filters */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-white">
              جست‌وجو و فیلتر موجودی
            </h2>

            <span className="text-sm text-slate-400">
              تعداد کل نتایج: {formatNumber(total)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <label className="mb-2 block text-sm text-slate-300">
                جست‌وجوی کالا
              </label>

              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applyFilters();
                }}
                placeholder="نام کالا، SKU یا بارکد..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                انتخاب انبار
              </label>

              <select
                value={warehouseId}
                onChange={(event) => setWarehouseId(event.target.value)}
                className={inputClass}
              >
                <option value="">همه انبارها</option>

                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                    {!warehouse.isActive ? " (غیرفعال)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                وضعیت موجودی
              </label>

              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as typeof status)
                }
                className={inputClass}
              >
                <option value="all">همه وضعیت‌ها</option>
                <option value="low">موجودی کم</option>
                <option value="out">ناموجود</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                تعداد نمایش در صفحه
              </label>

              <select
                value={limit}
                onChange={(event) => {
                  setLoading(true);
                  setLimit(Number(event.target.value));
                  setPage(1);
                }}
                className={inputClass}
              >
                <option value={10}>۱۰ ردیف</option>
                <option value={20}>۲۰ ردیف</option>
                <option value={50}>۵۰ ردیف</option>
                <option value={100}>۱۰۰ ردیف</option>
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={applyFilters}
              disabled={loading}
              className={`${buttonClass} bg-cyan-500 text-slate-950 hover:bg-cyan-400`}
            >
              اعمال فیلترها
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className={`${buttonClass} border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700`}
            >
              پاک کردن فیلترها
            </button>
          </div>
        </section>

        {/* Inventory table */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-5">
            <h2 className="font-bold text-white">
              فهرست موجودی کالاها
            </h2>

            <span className="text-xs text-slate-400">
              صفحه {formatNumber(page)} از {formatNumber(totalPages)}
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-slate-400">
              در حال دریافت اطلاعات موجودی...
            </div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center">
              <div className="mb-3 text-4xl">📦</div>

              <p className="font-semibold text-slate-300">
                کالایی برای نمایش پیدا نشد
              </p>

              <p className="mt-2 text-sm text-slate-500">
                فیلترها را تغییر دهید یا جست‌وجوی دیگری انجام دهید.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-right text-sm">
                <thead className="bg-slate-950/70 text-slate-400">
                  <tr>
                    <th className="px-4 py-4 font-medium">کالا</th>
                    <th className="px-4 py-4 font-medium">شناسه کالا</th>
                    <th className="px-4 py-4 font-medium">انبار</th>
                    <th className="px-4 py-4 font-medium">موجودی کل</th>
                    <th className="px-4 py-4 font-medium">رزروشده</th>
                    <th className="px-4 py-4 font-medium">قابل فروش</th>
                    <th className="px-4 py-4 font-medium">نقطه سفارش</th>
                    <th className="px-4 py-4 font-medium">وضعیت</th>
                    <th className="px-4 py-4 font-medium">آخرین بروزرسانی</th>
                    <th className="px-4 py-4 font-medium">عملیات</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800">
                  {items.map((item) => {
                    const stockStatus = getStockStatus(item);

                    return (
                      <tr
                        key={item.id}
                        className="transition hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-4">
                          <div className="font-semibold text-white">
                            {item.variant.name}
                          </div>

                          <div className="mt-1 text-xs text-slate-500">
                            {item.variant.product.name}
                          </div>
                        </td>

                        <td className="px-4 py-4">
                          <div className="font-mono text-xs text-cyan-300">
                            {item.variant.sku}
                          </div>

                          {item.variant.barcode && (
                            <div className="mt-1 font-mono text-xs text-slate-500">
                              {item.variant.barcode}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-4">
                          <div className="text-slate-200">
                            {item.warehouse.name}
                          </div>

                          <div className="mt-1 text-xs text-slate-500">
                            {item.warehouse.code}
                          </div>
                        </td>

                        <td className="px-4 py-4 font-bold text-white">
                          {formatNumber(item.quantityOnHand)}
                        </td>

                        <td className="px-4 py-4 text-amber-400">
                          {formatNumber(item.quantityReserved)}
                        </td>

                        <td className="px-4 py-4 font-bold text-emerald-400">
                          {formatNumber(item.quantityAvailable)}
                        </td>

                        <td className="px-4 py-4 text-slate-200">
                          {formatNumber(item.reorderPoint)}
                        </td>

                        <td className="px-4 py-4">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-full border px-3 py-1 text-xs ${stockStatus.className}`}
                          >
                            {stockStatus.label}
                          </span>
                        </td>

                        <td className="px-4 py-4 text-xs text-slate-400">
                          {formatDate(item.updatedAt)}
                        </td>

                        <td className="px-4 py-4">
                          <button
                            type="button"
                            onClick={() => openReorderEditor(item)}
                            className="whitespace-nowrap rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20"
                          >
                            ویرایش نقطه سفارش
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 p-5">
            <div className="text-sm text-slate-400">
              نمایش {formatNumber(items.length)} ردیف از{" "}
              {formatNumber(total)} نتیجه
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading || page <= 1}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => current - 1);
                }}
                className={`${buttonClass} border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700`}
              >
                قبلی
              </button>

              <span className="min-w-24 text-center text-sm text-slate-300">
                {formatNumber(page)} / {formatNumber(totalPages)}
              </span>

              <button
                type="button"
                disabled={
                  loading ||
                  page >= totalPages ||
                  totalPages === 0
                }
                onClick={() => {
                  setLoading(true);
                  setPage((current) => current + 1);
                }}
                className={`${buttonClass} border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700`}
              >
                بعدی
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Reorder point modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setEditingItem(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                ویرایش نقطه سفارش
              </h2>

              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingItem(null)}
                className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="بستن"
              >
                ×
              </button>
            </div>

            <div className="mb-5 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <p className="font-semibold text-white">
                {editingItem.variant.name}
              </p>

              <p className="mt-1 text-xs text-slate-400">
                SKU: {editingItem.variant.sku}
              </p>

              <p className="mt-2 text-xs text-slate-400">
                انبار: {editingItem.warehouse.name}
              </p>
            </div>

            <label className="mb-2 block text-sm text-slate-300">
              حداقل موجودی موردنیاز برای سفارش مجدد
            </label>

            <input
              type="number"
              min={0}
              max={100000000}
              step={1}
              value={reorderPoint}
              onChange={(event) =>
                setReorderPoint(event.target.value)
              }
              className={inputClass}
              autoFocus
            />

            <p className="mt-2 text-xs leading-6 text-slate-500">
              وقتی موجودی قابل فروش به این عدد یا کمتر برسد،
              کالا در فهرست موجودی کم قرار می‌گیرد.
            </p>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={saveReorderPoint}
                disabled={saving}
                className={`${buttonClass} flex-1 bg-cyan-500 text-slate-950 hover:bg-cyan-400`}
              >
                {saving ? "در حال ذخیره..." : "ذخیره تغییرات"}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingItem(null)}
                className={`${buttonClass} border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700`}
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}