"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";

type ProductImage = {
  id: string;
  url: string;
  alt: string | null;
  sortOrder: number;
};

type AttributeValue = {
  id: string;
  value: string;
  attribute: {
    id: string;
    code: string;
    name: string;
    dataType: string;
    unit: string | null;
  };
};

type ProductVariant = {
  id: string;
  name: string | null;
  price: string | number;
  compareAtPrice: string | number | null;
  currencyCode: string;
  weightGrams: number | null;
  isDefault: boolean;
  images: ProductImage[];
  attributeValues: AttributeValue[];
  availableStock: number;
  inStock: boolean;
};

type Review = {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  createdAt: string;
  user?: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string;
  };
  author?: string;
};

type RelatedProduct = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  brand: { name: string } | null;
  images: ProductImage[];
  variants: {
    id: string;
    price: string | number;
    compareAtPrice: string | number | null;
    currencyCode: string;
  }[];
};

type Product = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  brand: {
    id?: string;
    name: string;
    slug?: string;
  } | null;
  categories: {
    category: {
      id: string;
      name: string;
      slug: string;
    };
  }[];
  images: ProductImage[];
  attributeValues: AttributeValue[];
  variants: ProductVariant[];
  reviewSummary: {
    averageRating: number;
    totalReviews: number;
  };
  reviews: Review[];
  relatedProducts: RelatedProduct[];
};

function formatPrice(value: string | number): string {
  const price = Number(value);

  if (!Number.isFinite(price) || price <= 1) {
    return "استعلام قیمت";
  }

  return `${Math.round(price).toLocaleString("fa-IR")} تومان`;
}

function getReviewAuthor(review: Review): string {
  if (review.author) return review.author;

  const fullName = [
    review.user?.firstName,
    review.user?.lastName,
  ].filter(Boolean).join(" ");

  return fullName || "کاربر فروشگاه";
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("fa-IR");
}

function Stars({
  value,
  size = "text-lg",
}: {
  value: number;
  size?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${size}`} dir="ltr">
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={star <= Math.round(value) ? "text-amber-400" : "text-slate-200"}
        >
          ★
        </span>
      ))}
    </span>
  );
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [slug, setSlug] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedImage, setSelectedImage] = useState("");
  const [quantity, setQuantity] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartMessage, setCartMessage] = useState("");

  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewError, setReviewError] = useState("");

  useEffect(() => {
    let active = true;

    params.then((value) => {
      if (active) setSlug(value.slug);
    });

    return () => {
      active = false;
    };
  }, [params]);

  useEffect(() => {
    if (!slug) return;

    let active = true;

    async function loadProduct() {
      setLoading(true);
      setError("");
      setProduct(null);
      setSelectedVariantId("");
      setSelectedImage("");

      try {
        const response = await fetch(
          `/api/products/${encodeURIComponent(slug)}`,
          { cache: "no-store" },
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            typeof data.message === "string"
              ? data.message
              : "دریافت اطلاعات محصول ناموفق بود.",
          );
        }

        if (!active) return;

        setProduct(data);

        const defaultVariant =
          data.variants?.find((item: ProductVariant) => item.isDefault) ??
          data.variants?.[0];

        setSelectedVariantId(defaultVariant?.id ?? "");

        const firstImage =
          data.images?.[0]?.url ??
          defaultVariant?.images?.[0]?.url ??
          "";

        setSelectedImage(firstImage);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "ارتباط با سرور برقرار نشد.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProduct();

    return () => {
      active = false;
    };
  }, [slug, refreshKey]);

  const selectedVariant = useMemo(
    () =>
      product?.variants.find(
        (variant) => variant.id === selectedVariantId,
      ) ?? product?.variants[0],
    [product, selectedVariantId],
  );

  const galleryImages = useMemo(() => {
    if (!product) return [];

    const images = [
      ...product.images,
      ...(selectedVariant?.images ?? []),
    ];

    return images.filter(
      (image, index, array) =>
        array.findIndex((item) => item.url === image.url) === index,
    );
  }, [product, selectedVariant]);

  const allAttributes = useMemo(() => {
    if (!product) return [];

    const values = [
      ...product.attributeValues,
      ...(selectedVariant?.attributeValues ?? []),
    ];

    const unique = new Map<string, AttributeValue>();

    for (const item of values) {
      unique.set(item.attribute.id, item);
    }

    return Array.from(unique.values());
  }, [product, selectedVariant]);

  async function addToCart() {
    if (!selectedVariant || !selectedVariant.inStock) return;

    setCartLoading(true);
    setCartMessage("");

    try {
      const response = await fetch("/api/cart/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          variantId: selectedVariant.id,
          quantity,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : response.status === 401
              ? "برای افزودن به سبد خرید ابتدا وارد حساب کاربری شوید."
              : "افزودن محصول به سبد خرید ناموفق بود.",
        );
      }

      setCartMessage("محصول با موفقیت به سبد خرید اضافه شد.");
    } catch (err) {
      setCartMessage(
        err instanceof Error
          ? err.message
          : "خطا در افزودن محصول به سبد خرید.",
      );
    } finally {
      setCartLoading(false);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!product) return;

    setReviewLoading(true);
    setReviewError("");
    setReviewMessage("");

    try {
      const response = await fetch(
        `/api/products/${encodeURIComponent(product.id)}/reviews`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            rating,
            title: reviewTitle.trim() || undefined,
            comment: reviewComment.trim() || undefined,
          }),
        },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : response.status === 401
              ? "برای ثبت نظر ابتدا وارد حساب کاربری شوید."
              : "ثبت نظر انجام نشد. لطفا دوباره تلاش کنید.",
        );
      }

      setReviewMessage(
        "نظر شما ثبت شد و پس از تأیید مدیر در صفحه نمایش داده میشود.",
      );

      setReviewTitle("");
      setReviewComment("");
      setRating(5);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : "خطا در ثبت نظر.",
      );
    } finally {
      setReviewLoading(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 p-5" dir="rtl">
        <div className="mx-auto max-w-7xl animate-pulse space-y-6">
          <div className="h-5 w-48 rounded bg-slate-200" />
          <div className="grid gap-8 md:grid-cols-2">
            <div className="aspect-square rounded-3xl bg-slate-200" />
            <div className="space-y-5">
              <div className="h-10 w-3/4 rounded bg-slate-200" />
              <div className="h-5 w-1/2 rounded bg-slate-200" />
              <div className="h-32 rounded bg-slate-200" />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (error || !product) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5" dir="rtl">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <div className="text-5xl">!</div>
          <h1 className="mt-4 text-xl font-black text-slate-900">
            محصول پیدا نشد
          </h1>
          <p className="mt-3 text-sm leading-7 text-slate-500">
            {error || "این محصول وجود ندارد یا در دسترس نیست."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={() => setRefreshKey((value) => value + 1)}
              className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white"
            >
              تلاش مجدد
            </button>
            <Link
              href="/"
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700"
            >
              بازگشت به فروشگاه
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const inStock = Boolean(selectedVariant?.inStock);
  const availableStock = selectedVariant?.availableStock ?? 0;
  const price = selectedVariant
    ? formatPrice(selectedVariant.price)
    : "استعلام قیمت";

  return (
    <main className="min-h-screen bg-slate-50 text-slate-800" dir="rtl">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-xl font-black text-white">
              I
            </span>
            <span className="font-black tracking-tight text-slate-900">
              IOTNEXTSTORE
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-blue-300"
            >
              فروشگاه
            </Link>
            <Link
              href="/cart"
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              سبد خرید
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6">
        <nav className="mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-blue-700">
            فروشگاه
          </Link>
          <span>/</span>
          {product.categories[0]?.category && (
            <>
              <span>{product.categories[0].category.name}</span>
              <span>/</span>
            </>
          )}
          <span className="font-bold text-slate-800">{product.name}</span>
        </nav>

        <section className="grid gap-8 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-2 lg:p-8">
          <div>
            <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-slate-50">
              {selectedImage ? (
                <Image
                  src={selectedImage}
                  alt={product.name}
                  width={800}
                  height={800}
                  unoptimized
                  priority
                  className="h-full w-full object-contain p-5"
                />
              ) : (
                <div className="text-center text-slate-300">
                  <div className="text-7xl">▧</div>
                  <p className="mt-3 text-sm">تصویری برای این محصول ثبت نشده است</p>
                </div>
              )}

              <span
                className={`absolute right-4 top-4 rounded-full px-3 py-2 text-xs font-bold ${
                  inStock
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {inStock ? "موجود در انبار" : "ناموجود"}
              </span>
            </div>

            {galleryImages.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-3">
                {galleryImages.map((image) => (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => setSelectedImage(image.url)}
                    className={`h-20 w-20 overflow-hidden rounded-xl border-2 bg-slate-50 p-1 transition ${
                      selectedImage === image.url
                        ? "border-blue-600"
                        : "border-slate-200 hover:border-blue-300"
                    }`}
                  >
                    <Image
                      src={image.url}
                      alt={image.alt || product.name}
                      width={80}
                      height={80}
                      unoptimized
                      className="h-full w-full object-contain"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              {product.brand && (
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                  {product.brand.name}
                </span>
              )}
              <span className="text-xs text-slate-400">
                کد محصول: {product.id.slice(0, 8)}
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-black leading-10 text-slate-900 sm:text-3xl">
              {product.name}
            </h1>

            {product.shortDescription && (
              <p className="mt-4 text-sm leading-8 text-slate-500">
                {product.shortDescription}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Stars value={product.reviewSummary?.averageRating ?? 0} />
              <span className="text-sm font-bold text-slate-700">
                {(product.reviewSummary?.averageRating ?? 0).toLocaleString("fa-IR")}
              </span>
              <a
                href="#reviews"
                className="text-xs text-blue-700 hover:underline"
              >
                ({(product.reviewSummary?.totalReviews ?? 0).toLocaleString("fa-IR")} نظر)
              </a>
            </div>

            <div className="my-6 border-t border-slate-100" />

            {product.variants.length > 0 && (
              <div>
                <h2 className="mb-3 text-sm font-black text-slate-800">
                  انتخاب تنوع محصول
                </h2>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((variant) => (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(variant.id);
                        setQuantity(1);

                        const nextImage =
                          product.images[0]?.url ??
                          variant.images[0]?.url ??
                          "";

                        setSelectedImage(nextImage);
                      }}
                      className={`rounded-xl border px-4 py-3 text-sm font-bold transition ${
                        selectedVariant?.id === variant.id
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-slate-200 text-slate-600 hover:border-blue-300"
                      }`}
                    >
                      {variant.name || "تنوع محصول"}
                      <span className="mr-2 block text-xs font-normal text-slate-500">
                        {formatPrice(variant.price)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 rounded-2xl bg-slate-50 p-5">
              <span className="text-xs text-slate-500">قیمت محصول</span>
              <div className="mt-2 text-2xl font-black text-slate-900">
                {price}
              </div>

              {selectedVariant?.compareAtPrice &&
                Number(selectedVariant.compareAtPrice) > Number(selectedVariant.price) &&
                Number(selectedVariant.compareAtPrice) > 1 && (
                  <div className="mt-2 text-sm text-slate-400 line-through">
                    {formatPrice(selectedVariant.compareAtPrice)}
                  </div>
                )}

              <div className="mt-3 flex items-center gap-2 text-xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    inStock ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                <span className="text-slate-600">
                  {inStock
                    ? `${availableStock.toLocaleString("fa-IR")} عدد موجود`
                    : "در حال حاضر موجود نیست"}
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-xl border border-slate-200">
                <button
                  type="button"
                  disabled={quantity >= availableStock}
                  onClick={() => setQuantity((value) => Math.min(value + 1, availableStock))}
                  className="px-4 py-3 text-lg font-bold disabled:opacity-30"
                >
                  +
                </button>
                <span className="min-w-10 text-center text-sm font-bold">
                  {quantity.toLocaleString("fa-IR")}
                </span>
                <button
                  type="button"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  className="px-4 py-3 text-lg font-bold disabled:opacity-30"
                >
                  −
                </button>
              </div>

              <button
                type="button"
                disabled={!inStock || cartLoading}
                onClick={() => void addToCart()}
                className="min-w-48 flex-1 rounded-xl bg-blue-700 px-5 py-4 text-sm font-black text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {cartLoading
                  ? "در حال افزودن..."
                  : inStock
                    ? "افزودن به سبد خرید"
                    : "ناموجود"}
              </button>
            </div>

            {cartMessage && (
              <p className="mt-3 rounded-xl bg-blue-50 p-3 text-sm leading-7 text-blue-800">
                {cartMessage}
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-100 pt-5 text-xs text-slate-500">
              <div className="rounded-xl bg-slate-50 p-3">
                <span className="block font-bold text-slate-800">تضمین اصالت</span>
                <span className="mt-1 block">اطلاعات محصول</span>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <span className="block font-bold text-slate-800">پشتیبانی</span>
                <span className="mt-1 block">پاسخگویی تخصصی</span>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 lg:col-span-2">
            <h2 className="text-lg font-black text-slate-900">
              توضیحات محصول
            </h2>
            <div className="mt-4 whitespace-pre-line text-sm leading-9 text-slate-600">
              {product.description || product.shortDescription || "توضیحات بیشتری برای این محصول ثبت نشده است."}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-black text-slate-900">
              مشخصات فنی
            </h2>

            {allAttributes.length > 0 ? (
              <div className="mt-4 divide-y divide-slate-100">
                {allAttributes.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3 text-sm"
                  >
                    <span className="text-slate-500">
                      {item.attribute.name}
                    </span>
                    <span className="text-left font-bold text-slate-800">
                      {item.value}
                      {item.attribute.unit ? ` ${item.attribute.unit}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm leading-7 text-slate-500">
                مشخصات فنی برای این محصول ثبت نشده است.
              </p>
            )}

            {selectedVariant?.weightGrams != null && (
              <div className="flex justify-between border-t border-slate-100 py-3 text-sm">
                <span className="text-slate-500">وزن</span>
                <span className="font-bold">
                  {selectedVariant.weightGrams.toLocaleString("fa-IR")} گرم
                </span>
              </div>
            )}
          </div>
        </section>

        <section id="reviews" className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-slate-900">
                نظرات مشتریان
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                تجربه خریداران درباره این محصول
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 p-4 text-center">
              <div className="text-2xl font-black text-slate-900">
                {(product.reviewSummary?.averageRating ?? 0).toLocaleString("fa-IR")}
              </div>
              <Stars value={product.reviewSummary?.averageRating ?? 0} />
              <div className="mt-1 text-xs text-slate-500">
                {(product.reviewSummary?.totalReviews ?? 0).toLocaleString("fa-IR")} نظر
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              {product.reviews.length > 0 ? (
                product.reviews.map((review) => (
                  <article
                    key={review.id}
                    className="rounded-2xl border border-slate-100 p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-800">
                        {getReviewAuthor(review)}
                      </span>
                      <span className="text-xs text-slate-400">
                        {formatDate(review.createdAt)}
                      </span>
                    </div>

                    <Stars value={review.rating} size="text-base" />

                    {review.title && (
                      <h3 className="mt-2 text-sm font-bold text-slate-800">
                        {review.title}
                      </h3>
                    )}

                    {review.comment && (
                      <p className="mt-2 whitespace-pre-line text-sm leading-8 text-slate-600">
                        {review.comment}
                      </p>
                    )}
                  </article>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
                  <div className="text-3xl">☆</div>
                  <p className="mt-3 text-sm font-bold text-slate-700">
                    هنوز نظری برای این محصول ثبت نشده است.
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    اولین نفری باشید که تجربه خود را ثبت میکند.
                  </p>
                </div>
              )}
            </div>

            <form
              onSubmit={submitReview}
              className="rounded-2xl bg-slate-50 p-5"
            >
              <h3 className="font-black text-slate-900">
                ثبت نظر درباره محصول
              </h3>

              <label className="mt-5 block text-sm font-bold text-slate-700">
                امتیاز شما
              </label>

              <div className="mt-2 flex items-center gap-1" dir="ltr">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    aria-label={`امتیاز ${value}`}
                    className={`text-3xl transition ${
                      value <= rating ? "text-amber-400" : "text-slate-300"
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>

              <label className="mt-5 block text-sm font-bold text-slate-700">
                عنوان نظر
              </label>
              <input
                value={reviewTitle}
                onChange={(event) => setReviewTitle(event.target.value)}
                maxLength={200}
                placeholder="عنوان کوتاه برای نظر شما"
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500"
              />

              <label className="mt-4 block text-sm font-bold text-slate-700">
                متن نظر
              </label>
              <textarea
                value={reviewComment}
                onChange={(event) => setReviewComment(event.target.value)}
                maxLength={2000}
                rows={5}
                placeholder="نظر و تجربه خود را درباره این محصول بنویسید..."
                className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-7 outline-none focus:border-blue-500"
              />

              {reviewError && (
                <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-700">
                  {reviewError}
                </p>
              )}

              {reviewMessage && (
                <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm leading-7 text-emerald-700">
                  {reviewMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={reviewLoading || (!reviewTitle.trim() && !reviewComment.trim())}
                className="mt-5 w-full rounded-xl bg-slate-900 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {reviewLoading ? "در حال ثبت نظر..." : "ثبت نظر"}
              </button>

              <p className="mt-3 text-xs leading-6 text-slate-500">
                ثبت نظر نیازمند ورود به حساب کاربری است. نظر شما پس از تأیید مدیر نمایش داده میشود.
              </p>
            </form>
          </div>
        </section>

        {product.relatedProducts.length > 0 && (
          <section className="mt-8 pb-12">
            <div className="mb-5">
              <h2 className="text-xl font-black text-slate-900">
                محصولات مرتبط
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                محصولات دیگری که ممکن است به آنها نیاز داشته باشید
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
              {product.relatedProducts.map((related) => {
                const relatedImage = related.images[0]?.url;
                const relatedPrice = related.variants[0]?.price;

                return (
                  <article
                    key={related.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-1 hover:shadow-lg"
                  >
                    <Link
                      href={`/products/${related.slug}`}
                      className="block"
                    >
                      <div className="flex aspect-square items-center justify-center bg-slate-50">
                        {relatedImage ? (
                          <Image
                            src={relatedImage}
                            alt={related.name}
                            width={400}
                            height={400}
                            unoptimized
                            className="h-full w-full object-contain p-5"
                          />
                        ) : (
                          <span className="text-5xl text-slate-300">▧</span>
                        )}
                      </div>

                      <div className="p-4">
                        <h3 className="line-clamp-2 min-h-12 text-sm font-black leading-6 text-slate-800">
                          {related.name}
                        </h3>

                        {related.brand && (
                          <p className="mt-2 text-xs text-slate-400">
                            {related.brand.name}
                          </p>
                        )}

                        <p className="mt-3 text-sm font-black text-blue-700">
                          {relatedPrice != null
                            ? formatPrice(relatedPrice)
                            : "استعلام قیمت"}
                        </p>

                        <span className="mt-4 block rounded-xl border border-blue-700 px-3 py-2 text-center text-xs font-bold text-blue-700">
                          مشاهده محصول
                        </span>
                      </div>
                    </Link>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <footer className="border-t border-slate-800 bg-slate-950 py-8 text-center text-xs text-slate-400">
        <Link href="/" className="font-black tracking-wider text-white">
          IOTNEXTSTORE
        </Link>
        <p className="mt-2">
          فروشگاه تخصصی قطعات الکترونیک
        </p>
      </footer>
    </main>
  );
}