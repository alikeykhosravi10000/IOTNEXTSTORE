"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  currencyCode: string;
  subtotal: string | number;
  discountTotal: string | number;
  shippingTotal: string | number;
  grandTotal: string | number;
  recipient: string;
  city: string;
  createdAt: string;
  _count?: {
    items: number;
  };
};

type OrdersResponse = {
  items: Order[];
  total: number;
};

const ORDER_STATUS: Record<string, string> = {
  PENDING: "در انتظار پرداخت",
  PAID: "پرداخت شده",
  PROCESSING: "در حال پردازش",
  CONFIRMED: "تأیید شده",
  SHIPPED: "ارسال شده",
  DELIVERED: "تحویل شده",
  CANCELLED: "لغو شده",
  REFUNDED: "مرجوع شده",
};

function formatPrice(value: string | number, currencyCode: string) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "—";

  return `${new Intl.NumberFormat("fa-IR").format(amount)} ${currencyCode}`;
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/orders", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
        },
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("برای مشاهده سفارش‌ها ابتدا وارد حساب کاربری شوید.");
        }

        throw new Error(
          data?.message || "دریافت فهرست سفارش‌ها ناموفق بود.",
        );
      }

      if (!data || !Array.isArray(data.items)) {
        throw new Error("ساختار پاسخ سرور برای سفارش‌ها معتبر نیست.");
      }

      const result = data as OrdersResponse;
      setOrders(result.items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطا در دریافت سفارش‌ها.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadOrders());
  }, [loadOrders]);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8" dir="rtl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            سفارش‌های من
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            مشاهده وضعیت و جزئیات سفارش‌های ثبت‌شده
          </p>
        </div>

        <Link
          href="/account"
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 transition hover:bg-gray-50"
        >
          بازگشت به حساب کاربری
        </Link>
      </div>

      {loading && (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-500">
          در حال دریافت سفارش‌ها...
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5">
          <p className="text-sm text-red-700">{error}</p>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
            >
              تلاش مجدد
            </button>

            <Link
              href="/login"
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              ورود به حساب کاربری
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && orders.length === 0 && (
        <div className="rounded-xl border border-gray-200 bg-white px-5 py-12 text-center">
          <h2 className="text-lg font-semibold text-gray-800">
            هنوز سفارشی ثبت نکرده‌اید
          </h2>

          <p className="mt-2 text-sm text-gray-500">
            سفارش‌های شما پس از ثبت در این قسمت نمایش داده می‌شوند.
          </p>

          <Link
            href="/products"
            className="mt-5 inline-flex rounded-lg bg-gray-900 px-5 py-2.5 text-sm text-white transition hover:bg-gray-700"
          >
            مشاهده محصولات
          </Link>
        </div>
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-gray-500">
            تعداد سفارش‌ها: {new Intl.NumberFormat("fa-IR").format(orders.length)}
          </p>

          {orders.map((order) => (
            <article
              key={order.id}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-gray-500">شماره سفارش</p>
                  <p className="mt-1 font-semibold text-gray-900" dir="ltr">
                    {order.orderNumber}
                  </p>
                </div>

                <span className="rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-700">
                  {ORDER_STATUS[order.status] || order.status}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-gray-500">تاریخ ثبت</p>
                  <p className="mt-1 text-sm text-gray-800">
                    {formatDate(order.createdAt)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500">گیرنده</p>
                  <p className="mt-1 text-sm text-gray-800">
                    {order.recipient || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500">تعداد اقلام</p>
                  <p className="mt-1 text-sm text-gray-800">
                    {new Intl.NumberFormat("fa-IR").format(
                      order._count?.items ?? 0,
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
                <div>
                  <p className="text-xs text-gray-500">مبلغ نهایی</p>
                  <p className="mt-1 font-bold text-gray-900">
                    {formatPrice(order.grandTotal, order.currencyCode)}
                  </p>
                </div>

                <Link
                  href={`/account/orders/${order.id}`}
                  className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm text-white transition hover:bg-gray-700"
                >
                  مشاهده جزئیات سفارش
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}