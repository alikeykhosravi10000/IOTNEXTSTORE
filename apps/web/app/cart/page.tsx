"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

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
      return data.message.join("، ");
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

export default function CartPage() {
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);

  function refreshCart() {
    setRefreshKey((current) => current + 1);
  }

  async function fetchCart(): Promise<Cart> {
    const response = await fetch("/api/cart", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data: unknown = await response.json();
    const parsedCart = extractCart(data);

    if (!parsedCart) {
      throw new Error("اطلاعات دریافتی سبد خرید معتبر نیست.");
    }

    return parsedCart;
  }

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const parsedCart = await fetchCart();

        if (!active) return;
        setCart(parsedCart);
      } catch (err) {
        if (!active) return;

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

  const updateQuantity = async (
    item: CartItem,
    quantity: number
  ) => {
    if (quantity < 1) return;

    if (quantity > item.availableStock) {
      setNotice(
        `حداکثر موجودی این کالا ${item.availableStock} عدد است.`
      );
      return;
    }

    setBusyItem(item.id);
    setNotice("");
    setError("");

    try {
      const response = await fetch(
        `/api/cart/items/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ quantity }),
        }
      );

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      const data = await response.json();
      const parsedCart = extractCart(data);

      if (parsedCart) {
        setCart(parsedCart);
      } else {
        refreshCart();
      }

      setNotice("تعداد کالا با موفقیت تغییر کرد.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تغییر تعداد کالا انجام نشد."
      );
    } finally {
      setBusyItem(null);
    }
  };

  const removeItem = async (itemId: string) => {
    setBusyItem(itemId);
    setNotice("");
    setError("");

    try {
      const response = await fetch(
        `/api/cart/items/${encodeURIComponent(itemId)}`,
        {
          method: "DELETE",
          credentials: "include",
        }
      );

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      const data = await response.json();
      const parsedCart = extractCart(data);

      if (parsedCart) {
        setCart(parsedCart);
      } else {
        refreshCart();
      }

      setNotice("کالا از سبد خرید حذف شد.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حذف کالا انجام نشد."
      );
    } finally {
      setBusyItem(null);
    }
  };

  const clearCart = async () => {
    if (!cart || cart.items.length === 0) return;

    const confirmed = window.confirm(
      "آیا مطمئن هستید که می‌خواهید تمام کالاهای سبد خرید حذف شوند؟"
    );

    if (!confirmed) return;

    setBusyAction(true);
    setNotice("");
    setError("");

    try {
      const response = await fetch("/api/cart", {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      refreshCart();
      setNotice("سبد خرید خالی شد.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خالی کردن سبد خرید انجام نشد."
      );
    } finally {
      setBusyAction(false);
    }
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

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-sm text-slate-500">
              فروشگاه اینترنتی IOTNEXT
            </p>

            <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">
              سبد خرید
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              کالاهای انتخاب‌شده خود را بررسی کنید.
            </p>
          </div>

          <Link
            href="/"
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold transition hover:bg-slate-100"
          >
            ادامه خرید
          </Link>
        </header>

        {/* Error */}
        {error && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <span>{error}</span>

            <button
              type="button"
              onClick={refreshCart}
              className="rounded-lg border border-red-300 px-4 py-2 font-bold hover:bg-red-100"
            >
              تلاش مجدد
            </button>
          </div>
        )}

        {/* Notice */}
        {notice && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700"
          >
            {notice}
          </div>
        )}

        {/* Loading */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />

            <p className="font-medium text-slate-600">
              در حال دریافت سبد خرید...
            </p>
          </div>
        ) : !cart ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <div className="mb-4 text-5xl">🛒</div>

            <h2 className="text-xl font-bold text-slate-900">
              دریافت سبد خرید امکان‌پذیر نیست
            </h2>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-slate-500">
              برای مشاهده سبد خرید ابتدا وارد حساب کاربری خود شوید
              و سپس دوباره تلاش کنید.
            </p>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/login"
                className="rounded-xl bg-blue-600 px-6 py-3 font-bold text-white transition hover:bg-blue-700"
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
          /* Empty cart */
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-16 text-center">
            <div className="mb-5 text-6xl">🛒</div>

            <h2 className="text-xl font-black text-slate-900">
              سبد خرید شما خالی است
            </h2>

            <p className="mt-3 text-sm text-slate-500">
              هنوز کالایی به سبد خرید خود اضافه نکرده‌اید.
            </p>

            <Link
              href="/"
              className="mt-7 inline-flex rounded-xl bg-blue-600 px-7 py-3 font-bold text-white transition hover:bg-blue-700"
            >
              مشاهده محصولات
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
            {/* Cart items */}
            <section className="space-y-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">
                  کالاهای سبد خرید ({itemCount})
                </h2>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void clearCart()}
                  className="text-sm font-bold text-red-600 transition hover:text-red-800 disabled:opacity-50"
                >
                  {busyAction
                    ? "در حال انجام..."
                    : "خالی کردن سبد خرید"}
                </button>
              </div>

              {items.map((item) => {
                const itemBusy = busyItem === item.id;

                const unavailable =
                  !item.isAvailable ||
                  !item.inStock ||
                  item.availableStock < item.quantity;

                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
                  >
                    <div className="flex flex-col gap-5 sm:flex-row">
                      {/* Image */}
                      <Link
                        href={`/products/${item.product.slug}`}
                        className="flex h-36 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 sm:h-32 sm:w-32"
                      >
                        {item.image?.url ? (
                          <Image
                            src={item.image.url}
                            alt={
                              item.image.alt ||
                              item.product.name
                            }
                            width={128}
                            height={128}
                            unoptimized
                            className="h-full w-full object-contain p-2"
                          />
                        ) : (
                          <span className="text-4xl">📦</span>
                        )}
                      </Link>

                      {/* Details */}
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <Link
                              href={`/products/${item.product.slug}`}
                              className="text-base font-black text-slate-900 transition hover:text-blue-600"
                            >
                              {item.product.name}
                            </Link>

                            <p className="mt-2 text-sm text-slate-500">
                              تنوع: {item.variant.name}
                            </p>

                            {item.variant.sku && (
                              <p className="mt-1 text-xs text-slate-400">
                                کد کالا: {item.variant.sku}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={itemBusy}
                            onClick={() => void removeItem(item.id)}
                            className="text-sm font-bold text-red-600 hover:text-red-800 disabled:opacity-50"
                          >
                            {itemBusy
                              ? "در حال انجام..."
                              : "حذف کالا"}
                          </button>
                        </div>

                        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                          <div>
                            <p className="text-xs text-slate-500">
                              قیمت واحد
                            </p>

                            <p className="mt-1 font-bold text-slate-800">
                              {formatMoney(item.variant.price)}
                            </p>
                          </div>

                          <div>
                            <p className="mb-2 text-xs text-slate-500">
                              تعداد
                            </p>

                            <div className="flex items-center rounded-lg border border-slate-300">
                              <button
                                type="button"
                                disabled={
                                  itemBusy || item.quantity <= 1
                                }
                                onClick={() =>
                                  void updateQuantity(
                                    item,
                                    item.quantity - 1
                                  )
                                }
                                className="h-9 w-9 font-bold hover:bg-slate-100 disabled:opacity-30"
                                aria-label="کاهش تعداد"
                              >
                                −
                              </button>

                              <span className="min-w-10 text-center text-sm font-bold">
                                {new Intl.NumberFormat("fa-IR").format(
                                  item.quantity
                                )}
                              </span>

                              <button
                                type="button"
                                disabled={
                                  itemBusy ||
                                  item.quantity >= item.availableStock
                                }
                                onClick={() =>
                                  void updateQuantity(
                                    item,
                                    item.quantity + 1
                                  )
                                }
                                className="h-9 w-9 font-bold hover:bg-slate-100 disabled:opacity-30"
                                aria-label="افزایش تعداد"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="text-left">
                            <p className="text-xs text-slate-500">
                              جمع این کالا
                            </p>

                            <p className="mt-1 font-black text-slate-900">
                              {formatMoney(item.lineTotal)}
                            </p>
                          </div>
                        </div>

                        {/* Stock */}
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          {unavailable ? (
                            <p className="text-sm font-medium text-red-600">
                              {item.availableStock <= 0
                                ? "این کالا در حال حاضر موجود نیست."
                                : `فقط ${new Intl.NumberFormat("fa-IR").format(item.availableStock)} عدد موجود است.`}
                            </p>
                          ) : (
                            <p className="text-sm font-medium text-green-600">
                              موجود در انبار
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Summary */}
            <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6">
              <h2 className="text-lg font-black text-slate-900">
                خلاصه سفارش
              </h2>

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
                    در مرحله ثبت سفارش محاسبه می‌شود
                  </span>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold text-slate-900">
                      مبلغ قابل پرداخت
                    </span>

                    <span className="text-lg font-black text-blue-700">
                      {formatMoney(cart.subtotal)}
                    </span>
                  </div>
                </div>
              </div>

              {hasUnavailableItems && (
                <div className="mt-5 rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">
                  بعضی از کالاهای سبد خرید موجودی کافی ندارند.
                  قبل از ثبت سفارش باید وضعیت آن‌ها اصلاح شود.
                </div>
              )}

              <div className="mt-5 rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-500">
                مبلغ نهایی و هزینه ارسال پس از تکمیل اطلاعات
                سفارش مشخص خواهد شد.
              </div>

              {!hasUnavailableItems && !busyAction && !busyItem ? (
                <Link
                  href="/checkout"
                  className="mt-5 block w-full rounded-xl bg-blue-600 px-5 py-4 text-center font-black text-white transition hover:bg-blue-700"
                >
                  ادامه فرایند خرید
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  className="mt-5 w-full cursor-not-allowed rounded-xl bg-slate-300 px-5 py-4 font-black text-slate-500"
                >
                  {hasUnavailableItems
                    ? "ابتدا موجودی کالاها را اصلاح کنید"
                    : "لطفا صبر کنید..."}
                </button>
              )}

              <p className="mt-3 text-center text-xs text-slate-400">
                برای ثبت سفارش اطلاعات گیرنده و نشانی را تکمیل کنید.
              </p>

              <Link
                href="/"
                className="mt-5 block text-center text-sm font-bold text-blue-600 hover:text-blue-800"
              >
                بازگشت به فروشگاه
              </Link>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}