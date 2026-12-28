"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

type Brand = {
  id: string;
  name: string;
};

type Category = {
  id: string;
  name: string;
  parentId: string | null;
};

type OptionsResponse = {
  brands: Brand[];
  categories: Category[];
};

type PendingImage = {
  file: File;
  preview: string;
  alt: string;
};

function extractCreatedProductId(value: unknown): string | null {
  if (!isRecord(value)) return null;

  if (typeof value.id === "string" && value.id) return value.id;

  if (isRecord(value.product) && typeof value.product.id === "string") {
    return value.product.id;
  }

  if (isRecord(value.data) && typeof value.data.id === "string") {
    return value.data.id;
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readResponse(response: Response): Promise<unknown> {
  return response.json().catch(() => ({}));
}

function getErrorMessage(data: unknown, fallback: string): string {
  if (!isRecord(data)) return fallback;

  const message = data.message;

  if (typeof message === "string") return message;

  if (Array.isArray(message)) {
    return message
      .filter((item): item is string => typeof item === "string")
      .join("، ");
  }

  return fallback;
}

const inputClass =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none transition focus:border-cyan-500";

const labelClass = "mb-2 block text-sm font-medium text-slate-300";

export default function NewProductPage() {
  const router = useRouter();

  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [brandId, setBrandId] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");

  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [variantName, setVariantName] = useState("پیش‌فرض");
  const [price, setPrice] = useState("");
  const [compareAtPrice, setCompareAtPrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [currencyCode, setCurrencyCode] = useState("IRT");
  const [weightGrams, setWeightGrams] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);
  const [uploadedImageCount, setUploadedImageCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      setOptionsLoading(true);

      try {
        const response = await fetch("/api/admin/products/options", {
          cache: "no-store",
        });

        const data = await readResponse(response);

        if (!response.ok) {
          throw new Error(
            getErrorMessage(data, "دریافت برندها و دسته‌بندی‌ها ناموفق بود"),
          );
        }

        if (!isRecord(data)) {
          throw new Error("ساختار اطلاعات دریافتی از سرور معتبر نیست.");
        }

        const result = data as unknown as OptionsResponse;

        if (active) {
          setBrands(Array.isArray(result.brands) ? result.brands : []);
          setCategories(
            Array.isArray(result.categories) ? result.categories : [],
          );
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "خطا در دریافت اطلاعات اولیه",
          );
        }
      } finally {
        if (active) {
          setOptionsLoading(false);
        }
      }
    }

    void loadOptions();

    return () => {
      active = false;
    };
  }, []);

  function toggleCategory(categoryId: string) {
    setCategoryIds((current) =>
      current.includes(categoryId)
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const accepted: PendingImage[] = [];
    const rejected: string[] = [];

    for (const file of selected) {
      if (!allowedTypes.includes(file.type)) {
        rejected.push(`${file.name}: فرمت تصویر پشتیبانی نمی‌شود`);
        continue;
      }

      if (file.size > 8 * 1024 * 1024) {
        rejected.push(`${file.name}: حجم تصویر بیشتر از ۸ مگابایت است`);
        continue;
      }

      accepted.push({
        file,
        preview: URL.createObjectURL(file),
        alt: name.trim() || file.name.replace(/\.[^.]+$/, ""),
      });
    }

    if (accepted.length) {
      setPendingImages((current) => [...current, ...accepted]);
    }

    if (rejected.length) {
      setError(rejected.join("؛ "));
    } else {
      setError("");
    }
  }

  function updateImageAlt(index: number, alt: string) {
    setPendingImages((current) =>
      current.map((image, imageIndex) =>
        imageIndex === index ? { ...image, alt } : image,
      ),
    );
  }

  function removePendingImage(index: number) {
    setPendingImages((current) => {
      const target = current[index];
      if (target) URL.revokeObjectURL(target.preview);
      return current.filter((_, imageIndex) => imageIndex !== index);
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("نام محصول الزامی است.");
      return;
    }

    if (!sku.trim()) {
      setError("وارد کردن کد محصول یا SKU الزامی است.");
      return;
    }

    if (!variantName.trim()) {
      setError("نام تنوع محصول الزامی است.");
      return;
    }

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim())) {
      setError(
        "اسلاگ باید فقط شامل حروف کوچک انگلیسی، عدد و خط تیره باشد.",
      );
      return;
    }

    const numericPrice = Number(price);

    if (!price.trim() || !Number.isFinite(numericPrice) || numericPrice < 0) {
      setError("قیمت محصول معتبر نیست.");
      return;
    }

    if (
      compareAtPrice.trim() &&
      (!Number.isFinite(Number(compareAtPrice)) ||
        Number(compareAtPrice) < 0)
    ) {
      setError("قیمت قبل از تخفیف معتبر نیست.");
      return;
    }

    if (
      costPrice.trim() &&
      (!Number.isFinite(Number(costPrice)) || Number(costPrice) < 0)
    ) {
      setError("قیمت خرید معتبر نیست.");
      return;
    }

    if (
      weightGrams.trim() &&
      (!Number.isInteger(Number(weightGrams)) ||
        Number(weightGrams) < 0)
    ) {
      setError("وزن باید عدد صحیح و غیرمنفی باشد.");
      return;
    }

    const payload = {
      name: name.trim(),
      slug: slug.trim(),
      ...(brandId ? { brandId } : {}),
      ...(shortDescription.trim()
        ? { shortDescription: shortDescription.trim() }
        : {}),
      ...(description.trim()
        ? { description: description.trim() }
        : {}),
      ...(categoryIds.length > 0 ? { categoryIds } : {}),
      variant: {
        sku: sku.trim(),
        name: variantName.trim(),
        price: numericPrice,
        currencyCode,
        isActive: true,
        ...(barcode.trim() ? { barcode: barcode.trim() } : {}),
        ...(compareAtPrice.trim()
          ? { compareAtPrice: Number(compareAtPrice) }
          : {}),
        ...(costPrice.trim()
          ? { costPrice: Number(costPrice) }
          : {}),
        ...(weightGrams.trim()
          ? { weightGrams: Number(weightGrams) }
          : {}),
      },
    };

    setSaving(true);

    try {
      let productId = createdProductId;

      if (!productId) {
        const response = await fetch("/api/admin/products", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        const data = await readResponse(response);

        if (!response.ok) {
          throw new Error(
            getErrorMessage(data, "ثبت محصول ناموفق بود."),
          );
        }

        productId = extractCreatedProductId(data);

        if (!productId) {
          throw new Error(
            "محصول ثبت شد، اما شناسه آن از پاسخ سرور دریافت نشد. برای جلوگیری از ثبت تکراری، پاسخ سرور را بررسی کن.",
          );
        }

        setCreatedProductId(productId);
      }

      for (let index = uploadedImageCount; index < pendingImages.length; index += 1) {
        const image = pendingImages[index];
        const formData = new FormData();
        formData.append("file", image.file);
        if (image.alt.trim()) formData.append("alt", image.alt.trim());

        const uploadResponse = await fetch(
          `/api/admin/products/${encodeURIComponent(productId)}/images/upload`,
          {
            method: "POST",
            body: formData,
          },
        );

        const uploadData = await readResponse(uploadResponse);

        if (!uploadResponse.ok) {
          throw new Error(
            `محصول ثبت شده است، اما آپلود تصویر «${image.file.name}» ناموفق بود: ${getErrorMessage(uploadData, "خطای آپلود تصویر")}`,
          );
        }

        setUploadedImageCount(index + 1);
      }

      for (const image of pendingImages) URL.revokeObjectURL(image.preview);

      router.replace("/admin/products");
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "خطای نامشخص هنگام ثبت محصول یا آپلود تصاویر",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">افزودن محصول جدید</h1>
            <p className="mt-2 text-sm text-slate-400">
              اطلاعات محصول، دسته‌بندی و تنوع اولیه را وارد کنید.
            </p>
          </div>

          <Link
            href="/admin/products"
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm transition hover:bg-slate-800"
          >
            بازگشت به فهرست محصولات
          </Link>
        </header>

        {error && (
          <div className="mb-5 rounded-lg border border-red-800 bg-red-950 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-5 text-lg font-bold">
              اطلاعات اصلی محصول
            </h2>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className={labelClass}>نام محصول *</label>
                <input
                  required
                  maxLength={250}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className={inputClass}
                  placeholder="مثلاً ماژول سنسور دما"
                />
              </div>

              <div>
                <label className={labelClass}>اسلاگ انگلیسی *</label>
                <input
                  required
                  maxLength={280}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  value={slug}
                  onChange={(event) => setSlug(event.target.value)}
                  className={inputClass}
                  dir="ltr"
                  placeholder="temperature-sensor-module"
                />
                <p className="mt-1 text-xs text-slate-500">
                  فقط حروف کوچک انگلیسی، عدد و خط تیره.
                </p>
              </div>

              <div>
                <label className={labelClass}>برند</label>
                <select
                  value={brandId}
                  onChange={(event) => setBrandId(event.target.value)}
                  disabled={optionsLoading}
                  className={inputClass}
                >
                  <option value="">بدون برند</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>توضیح کوتاه</label>
                <input
                  maxLength={500}
                  value={shortDescription}
                  onChange={(event) =>
                    setShortDescription(event.target.value)
                  }
                  className={inputClass}
                  placeholder="توضیح مختصر محصول"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className={labelClass}>توضیحات کامل</label>
              <textarea
                rows={5}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className={inputClass}
                placeholder="مشخصات و توضیحات محصول..."
              />
            </div>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <div className="mb-4">
              <h2 className="text-lg font-bold">تصاویر محصول</h2>
              <p className="mt-1 text-sm text-slate-400">
                می‌توانی چند تصویر انتخاب کنی. فرمت‌های JPG، PNG، WebP و GIF تا حجم ۸ مگابایت پشتیبانی می‌شوند.
              </p>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700 bg-slate-950 px-5 py-8 text-center transition hover:border-cyan-500 hover:bg-slate-900">
              <span className="mb-2 text-3xl text-cyan-400">＋</span>
              <span className="text-sm font-semibold text-slate-200">
                انتخاب تصاویر محصول
              </span>
              <span className="mt-1 text-xs text-slate-500">
                امکان انتخاب هم‌زمان چند تصویر وجود دارد
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                onChange={handleImageSelection}
                disabled={saving || Boolean(createdProductId)}
                className="hidden"
              />
            </label>

            {pendingImages.length > 0 && (
              <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {pendingImages.map((image, index) => (
                  <div
                    key={`${image.file.name}-${image.file.lastModified}-${index}`}
                    className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
                  >
                    <div className="relative aspect-square bg-slate-900">
                      <Image
                        src={image.preview}
                        alt={image.alt}
                        fill
                        unoptimized
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        className="object-contain"
                      />
                    </div>
                    <div className="space-y-2 p-3">
                      <p className="truncate text-xs text-slate-400" title={image.file.name}>
                        {image.file.name}
                      </p>
                      <input
                        value={image.alt}
                        onChange={(event) => updateImageAlt(index, event.target.value)}
                        placeholder="متن جایگزین تصویر"
                        aria-label={`متن جایگزین تصویر ${index + 1}`}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-100 outline-none focus:border-cyan-500"
                      />
                      <button
                        type="button"
                        onClick={() => removePendingImage(index)}
                        disabled={saving || Boolean(createdProductId)}
                        className="w-full rounded-lg border border-red-900/70 px-3 py-2 text-xs text-red-300 transition hover:bg-red-950 disabled:opacity-50"
                      >
                        حذف تصویر
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {createdProductId && (
              <p className="mt-3 text-xs text-amber-300">
                محصول ثبت شده است؛ برای جلوگیری از ثبت دوباره، فقط آپلود تصاویر باقی‌مانده انجام می‌شود.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-2 text-lg font-bold">دسته‌بندی‌ها</h2>
            <p className="mb-4 text-sm text-slate-400">
              می‌توانید یک یا چند دسته‌بندی برای محصول انتخاب کنید.
            </p>

            {optionsLoading ? (
              <p className="text-sm text-slate-400">
                در حال دریافت دسته‌بندی‌ها...
              </p>
            ) : categories.length === 0 ? (
              <p className="text-sm text-amber-300">
                هنوز دسته‌بندی فعالی ثبت نشده است.
              </p>
            ) : (
              <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-slate-800 p-3 sm:grid-cols-2 lg:grid-cols-3">
                {categories.map((category) => (
                  <label
                    key={category.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg p-2 text-sm hover:bg-slate-800"
                  >
                    <input
                      type="checkbox"
                      checked={categoryIds.includes(category.id)}
                      onChange={() => toggleCategory(category.id)}
                      className="h-4 w-4 accent-cyan-500"
                    />
                    <span>{category.name}</span>
                  </label>
                ))}
              </div>
            )}

            <p className="mt-3 text-xs text-slate-500">
              تعداد انتخاب‌شده: {categoryIds.length.toLocaleString("fa-IR")}
            </p>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-2 text-lg font-bold">
              تنوع و کد محصول
            </h2>
            <p className="mb-5 text-sm text-slate-400">
              کد محصول باید توسط شما وارد شود و در سیستم تکراری نباشد.
            </p>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className={labelClass}>کد محصول / SKU *</label>
                <input
                  required
                  maxLength={100}
                  value={sku}
                  onChange={(event) => setSku(event.target.value)}
                  className={inputClass}
                  dir="ltr"
                  placeholder="مثلاً IOT-SENSOR-001"
                />
              </div>

              <div>
                <label className={labelClass}>نام تنوع</label>
                <input
                  required
                  maxLength={200}
                  value={variantName}
                  onChange={(event) => setVariantName(event.target.value)}
                  className={inputClass}
                  placeholder="پیش‌فرض"
                />
              </div>

              <div>
                <label className={labelClass}>بارکد</label>
                <input
                  maxLength={100}
                  value={barcode}
                  onChange={(event) => setBarcode(event.target.value)}
                  className={inputClass}
                  dir="ltr"
                  placeholder="بارکد محصول"
                />
              </div>

              <div>
                <label className={labelClass}>واحد پول</label>
                <select
                  value={currencyCode}
                  onChange={(event) => setCurrencyCode(event.target.value)}
                  className={inputClass}
                >
                  <option value="IRT">تومان (IRT)</option>
                  <option value="IRR">ریال (IRR)</option>
                  <option value="USD">دلار (USD)</option>
                  <option value="EUR">یورو (EUR)</option>
                </select>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-5 text-lg font-bold">قیمت و وزن</h2>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className={labelClass}>قیمت فروش *</label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.0001"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  className={inputClass}
                  placeholder="0"
                />
              </div>

              <div>
                <label className={labelClass}>قیمت قبل از تخفیف</label>
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={compareAtPrice}
                  onChange={(event) =>
                    setCompareAtPrice(event.target.value)
                  }
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </div>

              <div>
                <label className={labelClass}>قیمت خرید</label>
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={costPrice}
                  onChange={(event) => setCostPrice(event.target.value)}
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </div>

              <div>
                <label className={labelClass}>وزن به گرم</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={weightGrams}
                  onChange={(event) => setWeightGrams(event.target.value)}
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Link
              href="/admin/products"
              className="rounded-lg border border-slate-700 px-5 py-3 text-sm hover:bg-slate-800"
            >
              انصراف
            </Link>

            <button
              type="submit"
              disabled={saving || optionsLoading}
              className="rounded-lg bg-cyan-500 px-6 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? createdProductId
                  ? "در حال آپلود تصاویر..."
                  : "در حال ثبت محصول..."
                : createdProductId
                  ? "ادامه آپلود تصاویر"
                  : "ثبت محصول"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
