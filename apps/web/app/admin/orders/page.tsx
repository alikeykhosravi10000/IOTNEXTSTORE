
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Order = {
  id: string;
  orderNumber: string;
  userId: string | null;
  status: string;
  currencyCode: string;
  subtotal: string | number;
  discountTotal: string | number;
  shippingTotal: string | number;
  grandTotal: string | number;
  recipient: string;
  phone: string;
  province: string;
  city: string;
  createdAt: string;
  updatedAt: string;
  _count: {
    items: number;
    payments: number;
    shipments: number;
  };
};

type OrdersResponse = {
  items: Order[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

const initialPagination = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
};

async function readResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return response.json();
  }

  return response.text();
}

function getErrorMessage(data: unknown, fallback: string): string {
  if (typeof data === "string" && data.trim()) {
    return data;
  }

  if (data && typeof data === "object") {
    const obj = data as {
      message?: unknown;
      error?: unknown;
    };

    if (typeof obj.message === "string") {
      return obj.message;
    }

    if (Array.isArray(obj.message)) {
      return obj.message.join("، ");
    }

    if (typeof obj.error === "string") {
      return obj.error;
    }
  }

  return fallback;
}

function formatNumber(value: string | number | null | undefined) {
  if (value === null || value === undefined) {
    return "—";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return new Intl.NumberFormat("fa-IR").format(number);
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [pagination, setPagination] = useState(initialPagination);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [appliedStatus, setAppliedStatus] = useState("");

  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState("desc");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchOrders = useCallback(async (): Promise<OrdersResponse> => {
    const params = new URLSearchParams();

    params.set("page", String(pagination.page));
    params.set("limit", String(pagination.limit));
    params.set("sortBy", sortBy);
    params.set("sortOrder", sortOrder);

    if (appliedSearch.trim()) {
      params.set("search", appliedSearch.trim());
    }

    if (appliedStatus.trim()) {
      params.set("status", appliedStatus.trim());
    }

    const response = await fetch(
      `/api/admin/orders?${params.toString()}`,
      {
        cache: "no-store",
      },
    );

    const data = await readResponse(response);

    if (!response.ok) {
      throw new Error(
        getErrorMessage(data, "دریافت سفارش‌ها ناموفق بود"),
      );
    }

    return data as OrdersResponse;
  }, [
    pagination.page,
    pagination.limit,
    appliedSearch,
    appliedStatus,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const result = await fetchOrders();

        if (!active) {
          return;
        }

        setError("");
        setOrders(result.items ?? []);

        if (result.pagination) {
          setPagination((current) => ({
            ...current,
            ...result.pagination,
          }));
        }
      } catch (cause) {
        if (!active) {
          return;
        }

        setOrders([]);

        setError(
          cause instanceof Error
            ? cause.message
            : "خطا در دریافت سفارش‌ها",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initialize();

    return () => {
      active = false;
    };
  }, [fetchOrders]);

  async function handleRefresh() {
    setLoading(true);
    setError("");

    try {
      const result = await fetchOrders();

      setError("");
      setOrders(result.items ?? []);

      if (result.pagination) {
        setPagination((current) => ({
          ...current,
          ...result.pagination,
        }));
      }
    } catch (cause) {
      setOrders([]);

      setError(
        cause instanceof Error
          ? cause.message
          : "خطا در دریافت سفارش‌ها",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setError("");

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setAppliedSearch(search);
    setAppliedStatus(status);
  }

  function resetFilters() {
    setLoading(true);
    setError("");

    setSearch("");
    setAppliedSearch("");
    setStatus("");
    setAppliedStatus("");

    setPagination((current) => ({
      ...current,
      page: 1,
    }));
  }

  function changePage(page: number) {
    setLoading(true);
    setError("");

    setPagination((current) => ({
      ...current,
      page,
    }));
  }

  function changeSortBy(value: string) {
    setLoading(true);
    setError("");

    setSortBy(value);

    setPagination((current) => ({
      ...current,
      page: 1,
    }));
  }

  function changeSortOrder(value: string) {
    setLoading(true);
    setError("");

    setSortOrder(value);

    setPagination((current) => ({
      ...current,
      page: 1,
    }));
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              مدیریت سفارش‌ها
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              فهرست، جست‌وجو و بررسی سفارش‌های ثبت‌شده
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              داشبورد
            </Link>

            <button
              type="button"
              onClick={() => {
                void handleRefresh();
              }}
              disabled={loading}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              بروزرسانی فهرست
            </button>
          </div>
        </header>

        <section className="mb-5 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <form onSubmit={handleSearch}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm text-slate-300">
                  جست‌وجوی سفارش
                </label>

                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="شماره سفارش، نام گیرنده، تلفن یا شهر"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  وضعیت سفارش
                </label>

                <input
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                  placeholder="مثلاً PENDING"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  مرتب‌سازی بر اساس
                </label>

                <select
                  value={sortBy}
                  onChange={(event) => changeSortBy(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5"
                >
                  <option value="createdAt">تاریخ ثبت</option>
                  <option value="updatedAt">آخرین بروزرسانی</option>
                  <option value="grandTotal">مبلغ سفارش</option>
                  <option value="orderNumber">شماره سفارش</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  ترتیب نمایش
                </label>

                <select
                  value={sortOrder}
                  onChange={(event) => changeSortOrder(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5"
                >
                  <option value="desc">نزولی</option>
                  <option value="asc">صعودی</option>
                </select>
              </div>

              <div className="flex items-end gap-2 md:col-span-3">
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-400"
                >
                  جست‌وجو
                </button>

                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-700 px-5 py-2.5 text-sm hover:bg-slate-800"
                >
                  پاک کردن فیلترها
                </button>
              </div>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-4">
            <h2 className="font-bold">
              فهرست سفارش‌ها
            </h2>

            <span className="text-sm text-slate-400">
              تعداد کل: {pagination.total.toLocaleString("fa-IR")}
            </span>
          </div>

          {error && (
            <div className="m-4 rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="p-10 text-center text-slate-400">
              در حال دریافت سفارش‌ها...
            </div>
          ) : orders.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              سفارشی با این مشخصات پیدا نشد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-right text-sm">
                <thead className="bg-slate-950 text-slate-400">
                  <tr>
                    <th className="px-4 py-3">شماره سفارش</th>
                    <th className="px-4 py-3">گیرنده</th>
                    <th className="px-4 py-3">تلفن</th>
                    <th className="px-4 py-3">شهر</th>
                    <th className="px-4 py-3">مبلغ نهایی</th>
                    <th className="px-4 py-3">وضعیت</th>
                    <th className="px-4 py-3">اقلام</th>
                    <th className="px-4 py-3">پرداخت‌ها</th>
                    <th className="px-4 py-3">تاریخ ثبت</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800">
                  {orders.map((order) => (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-4 font-medium text-cyan-300">
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="hover:text-cyan-200 hover:underline"
                        >
                          <span dir="ltr">
                            {order.orderNumber}
                          </span>
                        </Link>
                      </td>

                      <td className="px-4 py-4">
                        {order.recipient}
                      </td>

                      <td className="px-4 py-4 text-slate-300">
                        <span dir="ltr">
                          {order.phone}
                        </span>
                      </td>

                      <td className="px-4 py-4 text-slate-300">
                        {[order.province, order.city]
                          .filter(Boolean)
                          .join("، ") || "—"}
                      </td>

                      <td className="px-4 py-4">
                        <div className="font-bold">
                          {formatNumber(order.grandTotal)}
                        </div>

                        <div className="mt-1 text-xs text-slate-500">
                          {order.currencyCode}
                        </div>
                      </td>

                      <td className="px-4 py-4">
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs text-slate-300">
                          {order.status}
                        </span>
                      </td>

                      <td className="px-4 py-4 text-slate-300">
                        {formatNumber(order._count?.items ?? 0)}
                      </td>

                      <td className="px-4 py-4 text-slate-300">
                        {formatNumber(order._count?.payments ?? 0)}
                      </td>

                      <td className="px-4 py-4 text-slate-400">
                        {formatDate(order.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-4">
            <span className="text-sm text-slate-400">
              صفحه {pagination.page.toLocaleString("fa-IR")} از{" "}
              {pagination.totalPages.toLocaleString("fa-IR")}
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => changePage(pagination.page - 1)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-40"
              >
                قبلی
              </button>

              <button
                type="button"
                disabled={
                  pagination.page >= pagination.totalPages || loading
                }
                onClick={() => changePage(pagination.page + 1)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-40"
              >
                بعدی
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
