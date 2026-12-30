"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type OrderItem = {
  id: string;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string | null;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
};

type Payment = {
  id: string;
  provider: string;
  amount: string;
  currencyCode: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
};

type Shipment = {
  id: string;
  carrier: string | null;
  trackingCode: string | null;
  status: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
};

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  currencyCode: string;
  subtotal: string;
  discountTotal: string;
  shippingTotal: string;
  grandTotal: string;
  recipient: string;
  phone: string;
  province: string;
  city: string;
  postalCode: string | null;
  addressLine: string;
  customerNote: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  payments: Payment[];
  shipments: Shipment[];
};

const statusLabels: Record<string, string> = {
  PENDING: "در انتظار پرداخت",
  PAID: "پرداخت شده",
  PROCESSING: "در حال پردازش",
  CONFIRMED: "تأیید شده",
  SHIPPED: "ارسال شده",
  DELIVERED: "تحویل شده",
  CANCELLED: "لغو شده",
  REFUNDED: "مسترد شده",
  FAILED: "ناموفق",
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: "در انتظار پرداخت",
  PAID: "پرداخت موفق",
  SUCCESS: "موفق",
  FAILED: "ناموفق",
  CANCELLED: "لغو شده",
  REFUNDED: "مسترد شده",
};

const shipmentStatusLabels: Record<string, string> = {
  PENDING: "در انتظار ارسال",
  PROCESSING: "در حال آمادهسازی",
  SHIPPED: "ارسال شده",
  IN_TRANSIT: "در مسیر",
  DELIVERED: "تحویل شده",
  CANCELLED: "لغو شده",
};

function formatPrice(value: string | number, currencyCode: string) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "—";

  return `${new Intl.NumberFormat("fa-IR").format(amount)} ${currencyCode}`;
}

function formatDate(value: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

function getStatusStyle(status: string) {
  switch (status) {
    case "PAID":
    case "CONFIRMED":
    case "DELIVERED":
    case "SUCCESS":
      return "bg-green-100 text-green-700";

    case "PROCESSING":
    case "SHIPPED":
    case "IN_TRANSIT":
      return "bg-blue-100 text-blue-700";

    case "CANCELLED":
    case "FAILED":
    case "REFUNDED":
      return "bg-red-100 text-red-700";

    default:
      return "bg-amber-100 text-amber-700";
  }
}

export default function MyOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [cancelling, setCancelling] = useState(false);
  const [cancelMessage, setCancelMessage] = useState("");
  const [cancelError, setCancelError] = useState("");
  const hasSuccessfulPayment = Boolean(
    order?.payments?.some(
      (payment) =>
        payment.status === "PAID" || payment.paidAt !== null,
    ),
  );

  const displayOrderStatusLabel =
    order?.status === "PENDING" && hasSuccessfulPayment
      ? "پرداخت شده – در انتظار پردازش"
      : order
        ? statusLabels[order.status] || order.status
        : "";
  const loadOrder = useCallback(async () => {
    if (!orderId) return;

    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message || "دریافت جزئیات سفارش با خطا مواجه شد.",
        );
      }

      if (!data || typeof data !== "object" || !data.id) {
        throw new Error("اطلاعات دریافتی سفارش معتبر نیست.");
      }

      setError("");
      setOrder(data as Order);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطای نامشخص هنگام دریافت سفارش.",
      );
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  const cancelOrder = useCallback(async () => {
    if (
      !order ||
      order.status !== "PENDING" ||
      hasSuccessfulPayment ||
      cancelling
    ) {
      return;
    }

    const confirmed = window.confirm(
      `آیا مطمئن هستید که میخواهید سفارش ${order.orderNumber} را لغو کنید این عملیات قابل بازگشت نیست.`,
    );

    if (!confirmed) return;

    setCancelling(true);
    setCancelMessage("");
    setCancelError("");

    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(order.id)}/cancel`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message || "لغو سفارش با خطا مواجه شد.",
        );
      }

      setCancelMessage(
        data?.message || "سفارش با موفقیت لغو شد.",
      );

      await loadOrder();
    } catch (err) {
      setCancelError(
        err instanceof Error
          ? err.message
          : "خطای نامشخص هنگام لغو سفارش.",
      );
    } finally {
      setCancelling(false);
    }
  }, [order, cancelling, loadOrder]);

  useEffect(() => {
    void Promise.resolve().then(() => loadOrder());
  }, [loadOrder]);

  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900">
              جزئیات سفارش
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              مشاهده اطلاعات و پیگیری سفارش ثبتشده
            </p>
          </div>

          <Link
            href="/account/orders"
            className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100"
          >
            بازگشت به سفارشها
          </Link>
        </div>

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
            <p className="mt-4 text-sm text-slate-500">
              در حال دریافت اطلاعات سفارش...
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <h2 className="font-black text-red-700">
              دریافت سفارش ناموفق بود
            </h2>
            <p className="mt-2 text-sm text-red-600">{error}</p>

            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => void loadOrder()}
                className="rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-700"
              >
                تلاش مجدد
              </button>

              <Link
                href="/account/orders"
                className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700"
              >
                بازگشت به سفارشها
              </Link>
            </div>
          </div>
        )}

        {!loading && !error && order && (
          <div className="space-y-6">
            {cancelMessage && (
              <div
                role="status"
                className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm leading-7 text-green-800"
              >
                {cancelMessage}
              </div>
            )}

            {cancelError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-7 text-red-700"
              >
                {cancelError}
              </div>
            )}

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-400">شماره سفارش</p>
                  <p className="mt-1 text-lg font-black text-slate-900" dir="ltr">
                    {order.orderNumber}
                  </p>
                </div>

                <span
                  className={`rounded-full px-4 py-2 text-sm font-bold ${getStatusStyle(hasSuccessfulPayment ? "PAID" : order.status)}`}                >
                  {displayOrderStatusLabel}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-400">تاریخ ثبت سفارش</p>
                  <p className="mt-1 text-sm font-bold text-slate-700">
                    {formatDate(order.createdAt)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-400">آخرین بروزرسانی</p>
                  <p className="mt-1 text-sm font-bold text-slate-700">
                    {formatDate(order.updatedAt)}
                  </p>
                </div>
              </div>

              {order.status === "PENDING" && !hasSuccessfulPayment && (
                <div className="mt-5 border-t border-slate-100 pt-5">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-sm leading-7 text-amber-800">
                      این سفارش هنوز پرداخت نشده است. موجودی کالاها تا زمان پرداخت برای شما رزرو نمی‌شود و سفارش پرداخت‌نشده پس از مدتی خودکار لغو می‌شود.
                    </p>

                    <button
                      type="button"
                      onClick={() => void cancelOrder()}
                      disabled={cancelling}
                      className="mt-4 inline-flex items-center justify-center rounded-xl bg-red-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {cancelling
                        ? "در حال لغو سفارش..."
                        : "لغو این سفارش"}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-5 text-lg font-black text-slate-900">
                اقلام سفارش
              </h2>

              {order.items?.length > 0 ? (
                <div className="space-y-4">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 last:border-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900">
                          {item.productName}
                        </p>

                        <p className="mt-1 text-sm text-slate-500">
                          {item.variantName}
                        </p>

                        {item.sku && (
                          <p className="mt-1 text-xs text-slate-400" dir="ltr">
                            SKU: {item.sku}
                          </p>
                        )}

                        <p className="mt-2 text-xs text-slate-500">
                          تعداد:{" "}
                          {new Intl.NumberFormat("fa-IR").format(item.quantity)}
                        </p>
                      </div>

                      <div className="text-left">
                        <p className="text-xs text-slate-400">
                          قیمت واحد
                        </p>
                        <p className="mt-1 text-sm font-bold text-slate-700">
                          {formatPrice(item.unitPrice, order.currencyCode)}
                        </p>

                        <p className="mt-2 text-xs text-slate-400">
                          جمع ردیف
                        </p>
                        <p className="mt-1 font-black text-slate-900">
                          {formatPrice(item.lineTotal, order.currencyCode)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  کالایی برای این سفارش ثبت نشده است.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-5 text-lg font-black text-slate-900">
                اطلاعات تحویلگیرنده و نشانی
              </h2>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-400">نام تحویلگیرنده</p>
                  <p className="mt-1 font-bold text-slate-800">
                    {order.recipient || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-400">شماره تماس</p>
                  <p className="mt-1 font-bold text-slate-800" dir="ltr">
                    {order.phone || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-400">استان</p>
                  <p className="mt-1 font-bold text-slate-800">
                    {order.province || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-400">شهر</p>
                  <p className="mt-1 font-bold text-slate-800">
                    {order.city || "—"}
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <p className="text-xs text-slate-400">نشانی کامل</p>
                  <p className="mt-1 leading-7 text-slate-800">
                    {order.addressLine || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-400">کد پستی</p>
                  <p className="mt-1 font-bold text-slate-800" dir="ltr">
                    {order.postalCode || "—"}
                  </p>
                </div>

                {order.customerNote && (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-400">
                      توضیحات مشتری
                    </p>
                    <p className="mt-1 leading-7 text-slate-800">
                      {order.customerNote}
                    </p>
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-5 text-lg font-black text-slate-900">
                خلاصه مبلغ سفارش
              </h2>

              <div className="space-y-4">
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-slate-500">مبلغ کالاها</span>
                  <span className="font-bold text-slate-800">
                    {formatPrice(order.subtotal, order.currencyCode)}
                  </span>
                </div>

                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-slate-500">تخفیف</span>
                  <span className="font-bold text-green-700">
                    {formatPrice(order.discountTotal, order.currencyCode)}
                  </span>
                </div>

                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-slate-500">هزینه ارسال</span>
                  <span className="font-bold text-slate-800">
                    {formatPrice(order.shippingTotal, order.currencyCode)}
                  </span>
                </div>

                <div className="flex justify-between gap-4 border-t border-slate-100 pt-4">
                  <span className="font-black text-slate-900">
                    مبلغ نهایی
                  </span>
                  <span className="text-xl font-black text-blue-700">
                    {formatPrice(order.grandTotal, order.currencyCode)}
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-5 text-lg font-black text-slate-900">
                وضعیت پرداخت
              </h2>

              {order.payments?.length > 0 ? (
                <div className="space-y-4">
                  {order.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 p-4"
                    >
                      <div>
                        <p className="font-bold text-slate-800">
                          {payment.provider || "درگاه پرداخت"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(payment.createdAt)}
                        </p>
                        {payment.paidAt && (
                          <p className="mt-1 text-xs text-slate-500">
                            تاریخ پرداخت: {formatDate(payment.paidAt)}
                          </p>
                        )}
                      </div>

                      <div className="text-left">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusStyle(payment.status)}`}
                        >
                          {paymentStatusLabels[payment.status] || payment.status}
                        </span>
                        <p className="mt-2 font-bold text-slate-900">
                          {formatPrice(payment.amount, payment.currencyCode)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-800">
                  هنوز پرداختی برای این سفارش ثبت نشده است. وضعیت فعلی سفارش:{" "}
                  {displayOrderStatusLabel}                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-5 text-lg font-black text-slate-900">
                وضعیت ارسال
              </h2>

              {order.shipments?.length > 0 ? (
                <div className="space-y-4">
                  {order.shipments.map((shipment) => (
                    <div
                      key={shipment.id}
                      className="rounded-xl bg-slate-50 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="font-bold text-slate-800">
                          {shipment.carrier || "شرکت حملونقل"}
                        </p>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusStyle(shipment.status)}`}
                        >
                          {shipmentStatusLabels[shipment.status] ||
                            shipment.status}
                        </span>
                      </div>

                      {shipment.trackingCode && (
                        <p className="mt-3 text-sm text-slate-600">
                          کد رهگیری:{" "}
                          <span className="font-bold" dir="ltr">
                            {shipment.trackingCode}
                          </span>
                        </p>
                      )}

                      {shipment.shippedAt && (
                        <p className="mt-2 text-xs text-slate-500">
                          تاریخ ارسال: {formatDate(shipment.shippedAt)}
                        </p>
                      )}

                      {shipment.deliveredAt && (
                        <p className="mt-2 text-xs text-slate-500">
                          تاریخ تحویل: {formatDate(shipment.deliveredAt)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-600">
                  هنوز اطلاعات ارسال برای این سفارش ثبت نشده است.
                </div>
              )}
            </section>

            <div className="flex flex-wrap justify-between gap-3">
              <Link
                href="/account/orders"
                className="rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100"
              >
                بازگشت به سفارشها
              </Link>

              <Link
                href="/products"
                className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-blue-700"
              >
                ادامه خرید
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
