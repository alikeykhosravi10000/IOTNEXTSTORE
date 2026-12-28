"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  type FormEvent,
} from "react";

type CartImage = {
  url: string;
  alt: string | null;
};

type CartItem = {
  id: string;
  variantId: string;
  quantity: number;
  product: {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
  };
  variant: {
    id: string;
    name: string;
    sku: string | null;
    price: string;
    compareAtPrice: string | null;
    currencyCode: string;
  };
  image: CartImage | null;
  availableStock: number;
  inStock: boolean;
  isAvailable: boolean;
  lineTotal: string;
};

type Cart = {
  id: string;
  status: string;
  items: CartItem[];
  itemCount: number;
  subtotal: string;
  currencyCode: string;
  hasUnavailableItems: boolean;
};

type CheckoutForm = {
  recipient: string;
  phone: string;
  province: string;
  city: string;
  postalCode: string;
  addressLine: string;
  customerNote: string;
};

const initialForm: CheckoutForm = {
  recipient: "",
  phone: "",
  province: "",
  city: "",
  postalCode: "",
  addressLine: "",
  customerNote: "",
};

function formatMoney(value: string | number) {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 1) {
    return "استعلام قیمت";
  }

  return `${new Intl.NumberFormat("fa-IR", {
    maximumFractionDigits: 0,
  }).format(amount)} ریال`;
}

async function readError(response: Response) {
  try {
    const data = await response.json();

    if (Array.isArray(data.message)) {
      return data.message.join(" ");
    }

    return (
      data.message ||
      data.error ||
      "خطایی در انجام درخواست رخ داد."
    );
  } catch {
    return "ارتباط با سرور برقرار نشد.";
  }
}

function extractCart(data: unknown): Cart | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const result = data as Record<string, unknown>;

  const cart =
    result.cart && typeof result.cart === "object"
      ? result.cart
      : result;

  if (
    !cart ||
    typeof cart !== "object" ||
    !Array.isArray((cart as Cart).items)
  ) {
    return null;
  }

  return cart as Cart;
}

function extractOrderId(data: unknown): string | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const result = data as Record<string, unknown>;

  if (typeof result.id === "string") {
    return result.id;
  }

  if (
    result.order &&
    typeof result.order === "object" &&
    typeof (result.order as Record<string, unknown>).id === "string"
  ) {
    return (result.order as Record<string, unknown>).id as string;
  }

  if (
    result.data &&
    typeof result.data === "object"
  ) {
    return extractOrderId(result.data);
  }

  return null;
}

export default function CheckoutPage() {
  const router = useRouter();

  const [cart, setCart] = useState<Cart | null>(null);
  const [form, setForm] = useState<CheckoutForm>(initialForm);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchCart = async (): Promise<Cart> => {
    const response = await fetch("/api/cart", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = await response.json();
    const parsedCart = extractCart(data);

    if (!parsedCart) {
      throw new Error("اطلاعات سبد خرید معتبر نیست.");
    }

    return parsedCart;
  };

  const refreshCart = () => {
    setRefreshKey((current) => current + 1);
  };

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const parsedCart = await fetchCart();

        if (!active) {
          return;
        }

        setCart(parsedCart);
      } catch (err) {
        if (!active) {
          return;
        }

        setCart(null);
        setError(
          err instanceof Error
            ? err.message
            : "دریافت سبد خرید با خطا مواجه شد."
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
  }, [refreshKey]);

  const updateField = (
    field: keyof CheckoutForm,
    value: string
  ) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const items = cart?.items ?? [];

  const itemCount =
    cart?.itemCount ??
    items.reduce((sum, item) => sum + item.quantity, 0);

  const hasUnavailableItems =
    cart?.hasUnavailableItems ??
    items.some(
      (item) =>
        !item.isAvailable ||
        !item.inStock ||
        item.availableStock < item.quantity
    );

  const canSubmit =
    Boolean(cart) &&
    items.length > 0 &&
    !hasUnavailableItems &&
    !loading &&
    !submitting;

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      const payload = {
        recipient: form.recipient.trim(),
        phone: form.phone.trim(),
        province: form.province.trim(),
        city: form.city.trim(),
        postalCode: form.postalCode.trim() || undefined,
        addressLine: form.addressLine.trim(),
        customerNote: form.customerNote.trim() || undefined,
      };

      const response = await fetch("/api/orders", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      const data = await response.json();
      const orderId = extractOrderId(data);

      const paymentUrl =
        typeof data?.payment?.paymentUrl === 'string'
          ? data.payment.paymentUrl
          : null;

      if (paymentUrl) {
        window.location.assign(paymentUrl);
        return;
      }

      setSuccess("سفارش شما ثبت شد، اما پرداخت آغاز نشد.");

      if (orderId) {
        router.push(
          `/account/orders/${encodeURIComponent(orderId)}`,
        );
      } else {
        router.push('/account/orders');
      }

      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "ثبت سفارش انجام نشد."
      );

      setSubmitting(false);
    }
  };

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-sm text-slate-500">
              فروشگاه اینترنتی IOTNEXT
            </p>

            <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">
              تکمیل اطلاعات و ثبت سفارش
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              اطلاعات تحویل سفارش خود را وارد کنید.
            </p>
          </div>

          <Link
            href="/cart"
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold transition hover:bg-slate-100"
          >
            بازگشت به سبد خرید
          </Link>
        </header>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-7 text-red-700"
          >
            {error}

            <button
              type="button"
              onClick={refreshCart}
              className="mr-3 font-bold underline"
            >
              تلاش مجدد
            </button>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700"
          >
            {success}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />

            <p className="font-medium text-slate-600">
              در حال دریافت اطلاعات سبد خرید...
            </p>
          </div>
        ) : !cart ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <div className="mb-4 text-5xl">🛒</div>

            <h2 className="text-xl font-bold text-slate-900">
              دریافت سبد خرید امکانپذیر نیست
            </h2>

            <p className="mt-3 text-sm text-slate-500">
              ابتدا وارد حساب کاربری خود شوید و دوباره تلاش کنید.
            </p>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/login"
                className="rounded-xl bg-blue-600 px-6 py-3 font-bold text-white hover:bg-blue-700"
              >
                ورود به حساب کاربری
              </Link>

              <button
                type="button"
                onClick={refreshCart}
                className="rounded-xl border border-slate-300 px-6 py-3 font-bold hover:bg-slate-50"
              >
                تلاش مجدد
              </button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <div className="mb-4 text-5xl">🛒</div>

            <h2 className="text-xl font-bold text-slate-900">
              سبد خرید شما خالی است
            </h2>

            <Link
              href="/cart"
              className="mt-6 inline-flex rounded-xl bg-blue-600 px-6 py-3 font-bold text-white hover:bg-blue-700"
            >
              بازگشت به سبد خرید
            </Link>
          </div>
        ) : (
          <form
            onSubmit={submitOrder}
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3"
          >
            <section className="space-y-6 lg:col-span-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="mb-6 text-lg font-black text-slate-900">
                  اطلاعات گیرنده و نشانی
                </h2>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="recipient"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      نام و نام خانوادگی گیرنده
                    </label>

                    <input
                      id="recipient"
                      name="recipient"
                      type="text"
                      required
                      maxLength={150}
                      autoComplete="name"
                      value={form.recipient}
                      onChange={(event) =>
                        updateField("recipient", event.target.value)
                      }
                      placeholder="نام گیرنده"
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="phone"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      شماره تماس گیرنده
                    </label>

                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      required
                      maxLength={30}
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(event) =>
                        updateField("phone", event.target.value)
                      }
                      placeholder="مثلا 09123456789"
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="province"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      استان
                    </label>

                    <input
                      id="province"
                      name="province"
                      type="text"
                      required
                      maxLength={100}
                      autoComplete="address-level1"
                      value={form.province}
                      onChange={(event) =>
                        updateField("province", event.target.value)
                      }
                      placeholder="نام استان"
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="city"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      شهر
                    </label>

                    <input
                      id="city"
                      name="city"
                      type="text"
                      required
                      maxLength={100}
                      autoComplete="address-level2"
                      value={form.city}
                      onChange={(event) =>
                        updateField("city", event.target.value)
                      }
                      placeholder="نام شهر"
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="postalCode"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      کد پستی
                    </label>

                    <input
                      id="postalCode"
                      name="postalCode"
                      type="text"
                      maxLength={30}
                      autoComplete="postal-code"
                      value={form.postalCode}
                      onChange={(event) =>
                        updateField("postalCode", event.target.value)
                      }
                      placeholder="کد پستی (اختیاری)"
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="addressLine"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      نشانی کامل
                    </label>

                    <textarea
                      id="addressLine"
                      name="addressLine"
                      required
                      maxLength={1000}
                      rows={4}
                      autoComplete="street-address"
                      value={form.addressLine}
                      onChange={(event) =>
                        updateField("addressLine", event.target.value)
                      }
                      placeholder="خیابان کوچه پلاک واحد و..."
                      className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="customerNote"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      توضیحات سفارش
                    </label>

                    <textarea
                      id="customerNote"
                      name="customerNote"
                      maxLength={1000}
                      rows={3}
                      value={form.customerNote}
                      onChange={(event) =>
                        updateField("customerNote", event.target.value)
                      }
                      placeholder="توضیحات تکمیلی برای تحویل سفارش (اختیاری)"
                      className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="mb-5 text-lg font-black text-slate-900">
                  روش پرداخت
                </h2>

                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <p className="font-bold text-blue-900">
                    ثبت سفارش و پرداخت در مرحله بعد
                  </p>

                  <p className="mt-2 text-sm leading-7 text-blue-800">
                    در حال حاضر سفارش با وضعیت پرداختنشده ثبت میشود.
                    اتصال درگاه پرداخت در مرحله بعدی انجام خواهد شد.
                  </p>
                </div>
              </div>
            </section>

            <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6">
              <h2 className="text-lg font-black text-slate-900">
                خلاصه سفارش
              </h2>

              <div className="mt-5 space-y-4">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 border-b border-slate-100 pb-4"
                  >
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                      {item.image?.url ? (
                        <Image
                          src={item.image.url}
                          alt={item.image.alt || item.product.name}
                          width={64}
                          height={64}
                          unoptimized
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-2xl">📦</span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-800">
                        {item.product.name}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {item.variant.name}
                      </p>

                      <p className="mt-2 text-xs text-slate-600">
                        تعداد:{" "}
                        {new Intl.NumberFormat("fa-IR").format(
                          item.quantity
                        )}
                      </p>

                      <p className="mt-1 text-sm font-black text-slate-900">
                        {formatMoney(item.lineTotal)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 space-y-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">
                    تعداد کالاها
                  </span>

                  <span className="font-bold">
                    {new Intl.NumberFormat("fa-IR").format(itemCount)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">
                    مبلغ کالاها
                  </span>

                  <span className="font-bold">
                    {formatMoney(cart.subtotal)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">
                    هزینه ارسال
                  </span>

                  <span className="text-xs text-slate-500">
                    محاسبه در مرحله بعد
                  </span>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold text-slate-900">
                      مبلغ سفارش
                    </span>

                    <span className="text-lg font-black text-blue-700">
                      {formatMoney(cart.subtotal)}
                    </span>
                  </div>
                </div>
              </div>

              {hasUnavailableItems && (
                <div className="mt-5 rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">
                  موجودی بعضی از کالاها کافی نیست.
                  برای ادامه ابتدا سبد خرید را اصلاح کنید.
                </div>
              )}

              <button
                type="submit"
                disabled={!canSubmit}
                className="mt-6 w-full rounded-xl bg-blue-600 px-5 py-4 font-black text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                {submitting
                  ? "در حال ثبت سفارش..."
                  : "ثبت نهایی سفارش"}
              </button>

              <p className="mt-3 text-center text-xs leading-6 text-slate-400">
                قیمت و موجودی کالاها هنگام ثبت سفارش
                مجددا توسط سرور بررسی میشوند.
              </p>

              <Link
                href="/cart"
                className="mt-5 block text-center text-sm font-bold text-blue-600 hover:text-blue-800"
              >
                ویرایش سبد خرید
              </Link>
            </aside>
          </form>
        )}
      </div>
    </main>
  );
}
