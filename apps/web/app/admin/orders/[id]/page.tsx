
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type OrderDetail = {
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
  postalCode: string | null;
  addressLine: string;
  customerNote: string | null;

  createdAt: string;
  updatedAt: string;

  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
  } | null;

  items: {
    id: string;
    variantId: string;
    productName: string;
    variantName: string;
    sku: string;
    unitPrice: string | number;
    quantity: number;
    lineTotal: string | number;
  }[];

  payments: {
    id: string;
    provider: string;
    amount: string | number;
    currencyCode: string;
    status: string;
    providerTransactionId: string | null;
    paidAt: string | null;
    createdAt: string;
  }[];

  shipments: {
    id: string;
    carrier: string | null;
    trackingCode: string | null;
    status: string;
    shippedAt: string | null;
    deliveredAt: string | null;
    createdAt: string;
  }[];

  couponRedemption: {
    discountAmount: string | number;
    createdAt: string;
    coupon: {
      code: string;
      discountType: string;
      discountValue: string | number;
    };
  } | null;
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

function formatMoney(
  value: string | number | null | undefined,
  currencyCode: string,
) {
  return `${formatNumber(value)} ${currencyCode}`;
}

function formatDate(value: string | null | undefined) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-4 font-bold">
        {title}
      </h2>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Info({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 text-xs text-slate-500">{label}</div>
      <div className="break-words text-sm text-slate-200">{value || "—"}</div>
    </div>
  );
}

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // فقط دریافت اطلاعات؛ بدون تغییر مستقیم State
  const fetchOrder = useCallback(async (): Promise<OrderDetail> => {
    if (!id) {
      throw new Error("شناسه سفارش معتبر نیست");
    }

    const response = await fetch(
      `/api/admin/orders/${encodeURIComponent(id)}`,
      {
        method: "GET",
        cache: "no-store",
      },
    );

    const data = await readResponse(response);

    if (!response.ok) {
      throw new Error(
        getErrorMessage(data, "دریافت جزئیات سفارش ناموفق بود"),
      );
    }

    return data as OrderDetail;
  }, [id]);

  // دریافت اولیه اطلاعات سفارش
  useEffect(() => {
    let active = true;

    const initialize = async () => {
      try {
        const data = await fetchOrder();

        if (!active) return;

        setOrder(data);
        setError("");
      } catch (cause) {
        if (!active) return;

        setOrder(null);
        setError(
          cause instanceof Error
            ? cause.message
            : "خطا در دریافت اطلاعات سفارش",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void initialize();

    return () => {
      active = false;
    };
  }, [fetchOrder]);

  // بروزرسانی دستی اطلاعات سفارش
  const handleRefresh = async () => {
    setLoading(true);
    setError("");

    try {
      const data = await fetchOrder();
      setOrder(data);
    } catch (cause) {
      setOrder(null);
      setError(
        cause instanceof Error
          ? cause.message
          : "خطا در دریافت اطلاعات سفارش",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              جزئیات سفارش
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              مشاهده اطلاعات کامل سفارش، مشتری، اقلام، پرداخت و ارسال
            </p>
          </div>

          <div className="flex gap-2">
            <Link
              href="/admin/orders"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              بازگشت به سفارش‌ها
            </Link>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              بروزرسانی
            </button>
          </div>
        </header>

        {loading && (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">
            در حال دریافت اطلاعات سفارش...
          </div>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-red-800 bg-red-950 p-5 text-sm text-red-300">
            {error}
          </div>
        )}

        {!loading && order && (
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm text-slate-400">
                    شماره سفارش
                  </div>

                  <div className="mt-2 text-xl font-bold text-cyan-300" dir="ltr">
                    {order.orderNumber}
                  </div>
                </div>

                <div>
                  <div className="text-sm text-slate-400">
                    وضعیت سفارش
                  </div>

                  <div className="mt-2 inline-flex rounded-full border border-slate-700 bg-slate-800 px-4 py-2 text-sm">
                    {order.status}
                  </div>
                </div>

                <div>
                  <div className="text-sm text-slate-400">
                    تاریخ ثبت
                  </div>

                  <div className="mt-2 text-sm">
                    {formatDate(order.createdAt)}
                  </div>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Section title="اطلاعات گیرنده و نشانی">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Info label="نام گیرنده" value={order.recipient} />

                  <Info
                    label="شماره تماس"
                    value={<span dir="ltr">{order.phone}</span>}
                  />

                  <Info label="استان" value={order.province} />

                  <Info label="شهر" value={order.city} />

                  <Info label="کد پستی" value={order.postalCode} />

                  <Info label="نشانی" value={order.addressLine} />
                </div>
              </Section>

              <Section title="اطلاعات حساب مشتری">
                {order.user ? (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <Info
                      label="نام و نام خانوادگی"
                      value={`${order.user.firstName ?? ""} ${order.user.lastName ?? ""}`.trim() || "—"}
                    />

                    <Info label="ایمیل" value={order.user.email} />

                    <Info
                      label="تلفن حساب کاربری"
                      value={
                        order.user.phone ? (
                          <span dir="ltr">{order.user.phone}</span>
                        ) : "—"
                      }
                    />

                    <Info
                      label="شناسه مشتری"
                      value={
                        <span dir="ltr" className="text-xs">
                          {order.user.id}
                        </span>
                      }
                    />
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">
                    این سفارش به حساب کاربری متصل نیست.
                  </p>
                )}
              </Section>
            </div>

            <Section title="اقلام سفارش">
              {order.items.length === 0 ? (
                <p className="text-sm text-slate-400">
                  هیچ قلمی برای این سفارش ثبت نشده است.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[750px] text-right text-sm">
                    <thead className="bg-slate-950 text-slate-400">
                      <tr>
                        <th className="px-3 py-3">محصول</th>
                        <th className="px-3 py-3">تنوع</th>
                        <th className="px-3 py-3">SKU</th>
                        <th className="px-3 py-3">قیمت واحد</th>
                        <th className="px-3 py-3">تعداد</th>
                        <th className="px-3 py-3">جمع ردیف</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-800">
                      {order.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-4 font-medium">
                            {item.productName}
                          </td>

                          <td className="px-3 py-4 text-slate-300">
                            {item.variantName}
                          </td>

                          <td className="px-3 py-4" dir="ltr">
                            {item.sku}
                          </td>

                          <td className="px-3 py-4">
                            {formatMoney(item.unitPrice, order.currencyCode)}
                          </td>

                          <td className="px-3 py-4">
                            {formatNumber(item.quantity)}
                          </td>

                          <td className="px-3 py-4 font-bold text-cyan-300">
                            {formatMoney(item.lineTotal, order.currencyCode)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Section title="خلاصه مالی سفارش">
                <div className="space-y-4">
                  <Info
                    label="جمع اقلام"
                    value={formatMoney(order.subtotal, order.currencyCode)}
                  />

                  <Info
                    label="تخفیف"
                    value={formatMoney(order.discountTotal, order.currencyCode)}
                  />

                  <Info
                    label="هزینه ارسال"
                    value={formatMoney(order.shippingTotal, order.currencyCode)}
                  />

                  {order.couponRedemption && (
                    <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                      <div className="mb-2 text-sm font-bold text-cyan-300">
                        کد تخفیف استفاده‌شده
                      </div>

                      <Info
                        label="کد"
                        value={order.couponRedemption.coupon.code}
                      />

                      <div className="mt-3">
                        <Info
                          label="مبلغ تخفیف ثبت‌شده"
                          value={formatMoney(
                            order.couponRedemption.discountAmount,
                            order.currencyCode,
                          )}
                        />
                      </div>
                    </div>
                  )}

                  <div className="border-t border-slate-700 pt-4">
                    <Info
                      label="مبلغ نهایی سفارش"
                      value={
                        <span className="text-xl font-bold text-cyan-300">
                          {formatMoney(order.grandTotal, order.currencyCode)}
                        </span>
                      }
                    />
                  </div>
                </div>
              </Section>

              <Section title="یادداشت مشتری">
                <p className="whitespace-pre-wrap text-sm leading-8 text-slate-300">
                  {order.customerNote || "یادداشتی برای این سفارش ثبت نشده است."}
                </p>
              </Section>
            </div>

            <Section title="اطلاعات پرداخت">
              {order.payments.length === 0 ? (
                <p className="text-sm text-slate-400">
                  پرداختی برای این سفارش ثبت نشده است.
                </p>
              ) : (
                <div className="space-y-4">
                  {order.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="rounded-lg border border-slate-800 bg-slate-950 p-4"
                    >
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <Info label="درگاه پرداخت" value={payment.provider} />

                        <Info
                          label="مبلغ"
                          value={formatMoney(payment.amount, payment.currencyCode)}
                        />

                        <Info label="وضعیت پرداخت" value={payment.status} />

                        <Info
                          label="شناسه تراکنش"
                          value={
                            payment.providerTransactionId ? (
                              <span dir="ltr">
                                {payment.providerTransactionId}
                              </span>
                            ) : "—"
                          }
                        />

                        <Info label="تاریخ پرداخت" value={formatDate(payment.paidAt)} />

                        <Info
                          label="تاریخ ثبت"
                          value={formatDate(payment.createdAt)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section title="اطلاعات ارسال">
              {order.shipments.length === 0 ? (
                <p className="text-sm text-slate-400">
                  اطلاعات ارسالی برای این سفارش ثبت نشده است.
                </p>
              ) : (
                <div className="space-y-4">
                  {order.shipments.map((shipment) => (
                    <div
                      key={shipment.id}
                      className="rounded-lg border border-slate-800 bg-slate-950 p-4"
                    >
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <Info label="شرکت حمل‌ونقل" value={shipment.carrier} />

                        <Info label="وضعیت ارسال" value={shipment.status} />

                        <Info
                          label="کد رهگیری"
                          value={
                            shipment.trackingCode ? (
                              <span dir="ltr">
                                {shipment.trackingCode}
                              </span>
                            ) : "—"
                          }
                        />

                        <Info
                          label="تاریخ ارسال"
                          value={formatDate(shipment.shippedAt)}
                        />

                        <Info
                          label="تاریخ تحویل"
                          value={formatDate(shipment.deliveredAt)}
                        />

                        <Info
                          label="تاریخ ثبت اطلاعات"
                          value={formatDate(shipment.createdAt)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <div className="rounded-lg border border-amber-900 bg-amber-950/40 p-4 text-sm leading-7 text-amber-200">
              این صفحه در حال حاضر فقط برای مشاهده اطلاعات سفارش است.
              هیچ تغییری در وضعیت سفارش، پرداخت، ارسال یا موجودی انبار انجام نمی‌شود.
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
