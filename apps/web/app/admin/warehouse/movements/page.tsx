"use client";

import { useCallback, useEffect, useState } from "react";

type Warehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
};

type Movement = {
  id: string;
  variantId: string;
  warehouseId: string;
  userId: string | null;
  movementType: string;
  quantityDelta: number;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;

  warehouse?: {
    id: string;
    code: string;
    name: string;
  };

  variant?: {
    id: string;
    sku: string;
    name: string;
    product?: {
      id: string;
      name: string;
    };
  };

  user?: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type MovementResponse = {
  data: Movement[];
  pagination: Pagination;
};

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
};

const MOVEMENT_TYPES = [
  { value: "", label: "همه گردش‌ها" },
  { value: "IN", label: "ورود کالا" },
  { value: "OUT", label: "خروج کالا" },
  { value: "TRANSFER_IN", label: "دریافت انتقالی" },
  { value: "TRANSFER_OUT", label: "ارسال انتقالی" },
];

async function parseResponse(response: Response): Promise<unknown> {
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      result &&
      typeof result === "object" &&
      "message" in result &&
      typeof result.message === "string"
        ? result.message
        : "دریافت اطلاعات ناموفق بود.";

    throw new Error(message);
  }

  return result;
}

function formatDate(value: string) {
  if (!value) return "-";

  return new Date(value).toLocaleString("fa-IR");
}

function movementLabel(type: string) {
  switch (type) {
    case "IN":
      return "ورود کالا";
    case "OUT":
      return "خروج کالا";
    case "TRANSFER_IN":
      return "دریافت انتقالی";
    case "TRANSFER_OUT":
      return "ارسال انتقالی";
    default:
      return type;
  }
}

function movementStyle(type: string) {
  switch (type) {
    case "IN":
    case "TRANSFER_IN":
      return "bg-emerald-500/10 text-emerald-400";
    case "OUT":
    case "TRANSFER_OUT":
      return "bg-red-500/10 text-red-400";
    default:
      return "bg-slate-700 text-slate-300";
  }
}

function userFullName(user: Movement["user"]) {
  if (!user) return "نامشخص";

  const name = [user.firstName, user.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return name || user.email || "نامشخص";
}

export default function WarehouseMovementsPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);

  const [pagination, setPagination] =
    useState<Pagination>(EMPTY_PAGINATION);

  const [warehouseId, setWarehouseId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [movementType, setMovementType] = useState("");
  const [limit, setLimit] = useState("20");

  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchWarehouses = useCallback(async (): Promise<Warehouse[]> => {
    const response = await fetch("/api/admin/warehouse", {
      cache: "no-store",
    });

    const result = await parseResponse(response);

    if (Array.isArray(result)) {
      return result as Warehouse[];
    }

    if (
      result &&
      typeof result === "object" &&
      "data" in result &&
      Array.isArray(result.data)
    ) {
      return result.data as Warehouse[];
    }

    return [];
  }, []);

  const fetchMovements = useCallback(async (): Promise<MovementResponse> => {
    const params = new URLSearchParams();

    params.set("page", String(page));
    params.set("limit", limit);

    if (warehouseId) {
      params.set("warehouseId", warehouseId);
    }

    if (variantId.trim()) {
      params.set("variantId", variantId.trim());
    }

    if (movementType) {
      params.set("movementType", movementType);
    }

    const response = await fetch(
      `/api/admin/warehouse/movements/list?${params.toString()}`,
      {
        cache: "no-store",
      },
    );

    const result = await parseResponse(response);

    if (
      !result ||
      typeof result !== "object" ||
      !("data" in result) ||
      !Array.isArray(result.data)
    ) {
      throw new Error("ساختار پاسخ تاریخچه گردش کالا معتبر نیست.");
    }

    const payload = result as MovementResponse;

    return {
      data: payload.data,
      pagination: payload.pagination ?? {
        page,
        limit: Number(limit),
        total: payload.data.length,
        totalPages: payload.data.length > 0 ? 1 : 0,
      },
    };
  }, [page, limit, warehouseId, variantId, movementType]);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const list = await fetchWarehouses();

        if (active) {
          setWarehouses(list);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "دریافت فهرست انبارها ناموفق بود.",
          );
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [fetchWarehouses]);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const payload = await fetchMovements();

        if (!active) return;

        setMovements(payload.data);
        setPagination(payload.pagination);
      } catch (err) {
        if (!active) return;

        setMovements([]);
        setPagination(EMPTY_PAGINATION);
        setError(
          err instanceof Error
            ? err.message
            : "دریافت تاریخچه گردش کالا ناموفق بود.",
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
  }, [fetchMovements, refreshKey]);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
  }

  function clearFilters() {
    setWarehouseId("");
    setVariantId("");
    setMovementType("");
    setLimit("20");
    setPage(1);
  }

  const totalPositive = movements
    .filter((item) => item.quantityDelta > 0)
    .reduce((sum, item) => sum + item.quantityDelta, 0);

  const totalNegative = movements
    .filter((item) => item.quantityDelta < 0)
    .reduce((sum, item) => sum + Math.abs(item.quantityDelta), 0);

  return (
    <main dir="rtl" className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-6">

        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-2 text-sm font-bold text-cyan-400">
              گزارش‌های انبار
            </p>

            <h1 className="text-2xl font-black sm:text-3xl">
              تاریخچه گردش کالا
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              مشاهده ورود، خروج و انتقال کالا بین انبارها
            </p>
          </div>

          <button
            onClick={() => setRefreshKey((previous) => previous + 1)}
            disabled={loading}
            className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-bold hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "در حال دریافت..." : "بروزرسانی"}
          </button>
        </header>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {/* Filters */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="mb-5 font-black">
            فیلتر گردش کالا
          </h2>

          <form onSubmit={applyFilters} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">

              <div>
                <label className="mb-2 block text-xs text-slate-400">
                  انبار
                </label>

                <select
                  value={warehouseId}
                  onChange={(event) => {
                    setWarehouseId(event.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-500"
                >
                  <option value="">همه انبارها</option>

                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name} ({warehouse.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-xs text-slate-400">
                  نوع گردش
                </label>

                <select
                  value={movementType}
                  onChange={(event) => {
                    setMovementType(event.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-500"
                >
                  {MOVEMENT_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-xs text-slate-400">
                  شناسه تنوع محصول
                </label>

                <input
                  value={variantId}
                  onChange={(event) => {
                    setVariantId(event.target.value);
                    setPage(1);
                  }}
                  dir="ltr"
                  placeholder="Variant UUID"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-left font-mono text-xs outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs text-slate-400">
                  تعداد در هر صفحه
                </label>

                <select
                  value={limit}
                  onChange={(event) => {
                    setLimit(event.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none focus:border-cyan-500"
                >
                  <option value="10">۱۰</option>
                  <option value="20">۲۰</option>
                  <option value="50">۵۰</option>
                  <option value="100">۱۰۰</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="rounded-xl bg-cyan-500 px-5 py-3 text-sm font-black text-slate-950 hover:bg-cyan-400"
              >
                اعمال فیلتر
              </button>

              <button
                type="button"
                onClick={clearFilters}
                className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-bold hover:bg-slate-800"
              >
                پاک کردن فیلترها
              </button>
            </div>
          </form>
        </section>

        {/* Summary */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">
              تعداد گردش‌های این صفحه
            </p>
            <p className="mt-3 text-2xl font-black">
              {movements.length.toLocaleString("fa-IR")}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">
              مجموع ورود این صفحه
            </p>
            <p className="mt-3 text-2xl font-black text-emerald-400">
              {totalPositive.toLocaleString("fa-IR")}
            </p>
          </div>

          <div className="rounded-2xl border border-red-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">
              مجموع خروج این صفحه
            </p>
            <p className="mt-3 text-2xl font-black text-red-400">
              {totalNegative.toLocaleString("fa-IR")}
            </p>
          </div>
        </section>

        {/* Movements Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-800 p-5">
            <h2 className="font-black">
              فهرست گردش کالا
            </h2>

            <span className="text-xs text-slate-400">
              کل نتایج: {pagination.total.toLocaleString("fa-IR")}
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-slate-400">
              در حال دریافت تاریخچه...
            </div>
          ) : movements.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              گردش کالایی با این فیلترها پیدا نشد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-right text-sm">
                <thead className="bg-slate-950/70 text-xs text-slate-400">
                  <tr>
                    <th className="px-5 py-4">نوع گردش</th>
                    <th className="px-5 py-4">محصول</th>
                    <th className="px-5 py-4">SKU</th>
                    <th className="px-5 py-4">انبار</th>
                    <th className="px-5 py-4">تغییر تعداد</th>
                    <th className="px-5 py-4">کاربر</th>
                    <th className="px-5 py-4">مرجع</th>
                    <th className="px-5 py-4">توضیحات</th>
                    <th className="px-5 py-4">تاریخ</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800">
                  {movements.map((movement) => (
                    <tr key={movement.id} className="hover:bg-slate-800/40">
                      <td className="px-5 py-4">
                        <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${movementStyle(movement.movementType)}`}>
                          {movementLabel(movement.movementType)}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-bold">
                          {movement.variant?.product?.name ||
                            movement.variant?.name ||
                            "نامشخص"}
                        </div>

                        <div className="mt-1 text-xs text-slate-500">
                          {movement.variant?.name || "-"}
                        </div>
                      </td>

                      <td className="px-5 py-4 font-mono text-xs text-cyan-300">
                        {movement.variant?.sku || "-"}
                      </td>

                      <td className="px-5 py-4">
                        <div>{movement.warehouse?.name || "-"}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          {movement.warehouse?.code || ""}
                        </div>
                      </td>

                      <td className={`px-5 py-4 font-black ${
                        movement.quantityDelta > 0
                          ? "text-emerald-400"
                          : "text-red-400"
                      }`}>
                        {movement.quantityDelta > 0 ? "+" : ""}
                        {movement.quantityDelta.toLocaleString("fa-IR")}
                      </td>

                      <td className="px-5 py-4 text-slate-300">
                        {userFullName(movement.user)}
                      </td>

                      <td className="px-5 py-4">
                        <div className="text-xs text-slate-300">
                          {movement.referenceType || "-"}
                        </div>
                        <div dir="ltr" className="mt-1 text-left text-xs text-slate-500">
                          {movement.referenceId || "-"}
                        </div>
                      </td>

                      <td className="max-w-[220px] px-5 py-4 text-xs text-slate-400">
                        {movement.reason || "-"}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-400">
                        {formatDate(movement.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="flex flex-col gap-3 border-t border-slate-800 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-400">
              صفحه {pagination.page.toLocaleString("fa-IR")} از{" "}
              {pagination.totalPages.toLocaleString("fa-IR")}
              {" "} ـ کل نتایج:{" "}
              {pagination.total.toLocaleString("fa-IR")}
            </p>

            <div className="flex gap-2">
              <button
                disabled={page <= 1 || loading}
                onClick={() => setPage((previous) => Math.max(1, previous - 1))}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
              >
                صفحه قبل
              </button>

              <button
                disabled={
                  loading ||
                  pagination.totalPages === 0 ||
                  page >= pagination.totalPages
                }
                onClick={() =>
                  setPage((previous) => previous + 1)
                }
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
              >
                صفحه بعد
              </button>
            </div>
          </div>
        </section>

      </div>
    </main>
  );
}