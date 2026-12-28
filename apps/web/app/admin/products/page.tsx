
"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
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

type Variant = {
  id: string;
  sku: string;
  name: string | null;
  price: string | number;
  compareAtPrice: string | number | null;
  isActive: boolean;
  isDefault: boolean;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  brand: Brand | null;
  categories: {
    category: Category;
  }[];
  variants: Variant[];
  images: {
    id: string;
    url: string;
    alt?: string | null;
  }[];
};

type ProductResponse = {
  items: Product[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type OptionsResponse = {
  brands: Brand[];
  categories: Category[];
};

type ExcelIssue = {
  sheet: string;
  row: number;
  field: string;
  message: string;
};

type ExcelSummary = {
  products: number;
  newProducts: number;
  updatedProducts: number;
  variants: number;
  newVariants: number;
  updatedVariants: number;
  productAttributes: number;
  variantAttributes: number;
};

type ExcelPreview = {
  valid: boolean;
  summary: ExcelSummary;
  errors: ExcelIssue[];
  message: string;
};

type ExcelCommitResult = {
  success: boolean;
  productsProcessed: number;
  variantsProcessed: number;
  productAttributesProcessed: number;
  variantAttributesProcessed: number;
  message: string;
};

const initialPagination = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
};

function formatPrice(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "—";

  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("fa-IR").format(number) + " تومان";
}

async function readResponse(response: Response) {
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

    if (obj.message && typeof obj.message === "object") {
      const nested = obj.message as { message?: unknown };

      if (typeof nested.message === "string") {
        return nested.message;
      }
    }

    if (typeof obj.error === "string") {
      return obj.error;
    }
  }

  return fallback;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pagination, setPagination] = useState(initialPagination);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [brandId, setBrandId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Excel import states
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelPreview, setExcelPreview] = useState<ExcelPreview | null>(null);
  const [excelLoading, setExcelLoading] = useState(false);
  const [excelError, setExcelError] = useState("");
  const [excelSuccess, setExcelSuccess] = useState("");
  const [excelCommitResult, setExcelCommitResult] =
    useState<ExcelCommitResult | null>(null);

  const loadOptions = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/products/options", {
        cache: "no-store",
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "دریافت گزینه‌ها ناموفق بود"),
        );
      }

      const result = data as OptionsResponse;
      setBrands(result.brands ?? []);
      setCategories(result.categories ?? []);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "خطا در دریافت گزینه‌ها",
      );
    }
  }, []);

  const loadProducts = useCallback(async () => {
    try {
      const params = new URLSearchParams();

      params.set("page", String(pagination.page));
      params.set("limit", String(pagination.limit));
      params.set("sortBy", "createdAt");
      params.set("sortOrder", "desc");

      if (appliedSearch.trim()) {
        params.set("search", appliedSearch.trim());
      }

      if (brandId) params.set("brandId", brandId);
      if (categoryId) params.set("categoryId", categoryId);
      if (status) params.set("isActive", status);

      const response = await fetch(
        `/api/admin/products?${params.toString()}`,
        { cache: "no-store" },
      );

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "دریافت محصولات ناموفق بود"),
        );
      }

      const result = data as ProductResponse;

      setError("");
      setProducts(result.items ?? []);
      setPagination((current) => ({
        ...current,
        ...result.pagination,
      }));
    } catch (cause) {
      setProducts([]);
      setError(
        cause instanceof Error ? cause.message : "خطا در دریافت محصولات",
      );
    } finally {
      setLoading(false);
    }
  }, [
    pagination.page,
    pagination.limit,
    appliedSearch,
    brandId,
    categoryId,
    status,
  ]);

  useEffect(() => {
    async function initializeOptions() {
      await loadOptions();
    }

    void initializeOptions();
  }, [loadOptions]);

  useEffect(() => {
    async function initializeProducts() {
      await loadProducts();
    }

    void initializeProducts();
  }, [loadProducts]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setAppliedSearch(search);
  }

  function resetFilters() {
    setSearch("");
    setAppliedSearch("");
    setBrandId("");
    setCategoryId("");
    setStatus("");
    setPagination((current) => ({
      ...current,
      page: 1,
    }));
  }

  function changePage(page: number) {
    setPagination((current) => ({
      ...current,
      page,
    }));
  }

  // Download Excel template
  async function downloadExcelTemplate() {
    setExcelLoading(true);
    setExcelError("");
    setExcelSuccess("");

    try {
      const response = await fetch(
        "/api/admin/products/import/template",
        {
          method: "GET",
          cache: "no-store",
        },
      );

      if (!response.ok) {
        const data = await readResponse(response);

        throw new Error(
          getErrorMessage(data, "دانلود قالب Excel ناموفق بود"),
        );
      }

      const blob = await response.blob();

      if (blob.size === 0) {
        throw new Error("فایل قالب خالی است.");
      }

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = "iotnext-products-template.xlsx";

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(objectUrl);

      setExcelSuccess("قالب Excel با موفقیت دانلود شد.");
    } catch (cause) {
      setExcelError(
        cause instanceof Error
          ? cause.message
          : "خطا در دانلود قالب Excel",
      );
    } finally {
      setExcelLoading(false);
    }
  }

  // Select Excel file
  function handleExcelFileChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0] ?? null;

    setExcelFile(file);
    setExcelPreview(null);
    setExcelCommitResult(null);
    setExcelError("");
    setExcelSuccess("");

    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setExcelFile(null);
      setExcelError("فقط فایل Excel با پسوند xlsx مجاز است.");

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setExcelFile(null);
      setExcelError("حداکثر حجم فایل مجاز ۱۰ مگابایت است.");

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  // Preview Excel file
  async function previewExcelImport() {
    if (!excelFile) {
      setExcelError("ابتدا فایل Excel را انتخاب کنید.");
      return;
    }

    setExcelLoading(true);
    setExcelError("");
    setExcelSuccess("");
    setExcelPreview(null);
    setExcelCommitResult(null);

    try {
      const formData = new FormData();
      formData.append("file", excelFile);

      const response = await fetch(
        "/api/admin/products/import/preview",
        {
          method: "POST",
          body: formData,
          cache: "no-store",
        },
      );

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "اعتبارسنجی فایل ناموفق بود"),
        );
      }

      const result = data as ExcelPreview;

      setExcelPreview(result);

      if (result.valid) {
        setExcelSuccess(
          result.message || "فایل معتبر است و آماده ثبت نهایی است.",
        );
      } else {
        setExcelError(
          result.message || "فایل دارای خطاست؛ خطاها را اصلاح کنید.",
        );
      }
    } catch (cause) {
      setExcelError(
        cause instanceof Error
          ? cause.message
          : "خطا در بررسی فایل Excel",
      );
    } finally {
      setExcelLoading(false);
    }
  }

  // Commit Excel import
  async function commitExcelImport() {
    if (!excelFile || !excelPreview?.valid) {
      setExcelError("ابتدا باید فایل را با موفقیت اعتبارسنجی کنید.");
      return;
    }

    const confirmed = window.confirm(
      "آیا از ثبت نهایی اطلاعات این فایل Excel اطمینان دارید؟\n\n" +
        "اطلاعات محصولات و تنوع‌ها در پایگاه داده ثبت یا به‌روزرسانی می‌شوند.",
    );

    if (!confirmed) return;

    setExcelLoading(true);
    setExcelError("");
    setExcelSuccess("");
    setExcelCommitResult(null);

    try {
      const formData = new FormData();
      formData.append("file", excelFile);

      const response = await fetch(
        "/api/admin/products/import/commit",
        {
          method: "POST",
          body: formData,
          cache: "no-store",
        },
      );

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "ثبت اطلاعات Excel ناموفق بود"),
        );
      }

      const result = data as ExcelCommitResult;

      setExcelCommitResult(result);
      setExcelSuccess(
        result.message || "اطلاعات Excel با موفقیت ثبت شد.",
      );

      setExcelPreview(null);
      setExcelFile(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      // Refresh product list after successful import
      await loadProducts();
    } catch (cause) {
      setExcelError(
        cause instanceof Error
          ? cause.message
          : "خطا در ثبت اطلاعات Excel",
      );
    } finally {
      setExcelLoading(false);
    }
  }

  function clearExcelSelection() {
    setExcelFile(null);
    setExcelPreview(null);
    setExcelCommitResult(null);
    setExcelError("");
    setExcelSuccess("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">مدیریت محصولات</h1>
            <p className="mt-2 text-sm text-slate-400">
              فهرست، جست‌وجو و مدیریت محصولات فروشگاه
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              داشبورد
            </Link>

            <Link
              href="/admin/products/new"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400"
            >
              + افزودن محصول
            </Link>
          </div>
        </header>

        {/* Excel Import / Export */}
        <section className="mb-6 rounded-xl border border-cyan-900/60 bg-slate-900 p-4 sm:p-5">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-cyan-300">
              ورود و خروج گروهی محصولات با Excel
            </h2>
            <p className="mt-2 text-sm leading-7 text-slate-400">
              دریافت قالب شامل اطلاعات محصولات، تنوع‌ها، ویژگی‌ها،
              برندها و دسته‌بندی‌ها؛ سپس بارگذاری فایل و بررسی آن
              پیش از ثبت نهایی.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={downloadExcelTemplate}
              disabled={excelLoading}
              className="rounded-lg border border-cyan-700 bg-cyan-950 px-4 py-2.5 text-sm font-bold text-cyan-300 hover:bg-cyan-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {excelLoading ? "لطفاً صبر کنید..." : "دانلود قالب Excel"}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={excelLoading}
              className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm hover:bg-slate-800 disabled:opacity-50"
            >
              انتخاب فایل Excel
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleExcelFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={previewExcelImport}
              disabled={!excelFile || excelLoading}
              className="rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              بررسی و پیش‌نمایش فایل
            </button>

            <button
              type="button"
              onClick={commitExcelImport}
              disabled={!excelPreview?.valid || excelLoading}
              className="rounded-lg bg-green-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-green-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ثبت نهایی اطلاعات
            </button>
          </div>

          {excelFile && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-950 p-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-200">
                  فایل انتخاب‌شده
                </div>
                <div className="mt-1 break-all text-xs text-slate-400">
                  {excelFile.name}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  حجم:{" "}
                  {(excelFile.size / 1024 / 1024).toFixed(2)} مگابایت
                </div>
              </div>

              <button
                type="button"
                onClick={clearExcelSelection}
                disabled={excelLoading}
                className="rounded-lg border border-red-900 px-3 py-2 text-xs text-red-300 hover:bg-red-950 disabled:opacity-40"
              >
                حذف فایل انتخاب‌شده
              </button>
            </div>
          )}

          {excelLoading && (
            <div className="mt-4 rounded-lg border border-cyan-900 bg-cyan-950/40 p-3 text-sm text-cyan-300">
              در حال پردازش فایل Excel؛ لطفاً صفحه را نبندید...
            </div>
          )}

          {excelError && (
            <div className="mt-4 rounded-lg border border-red-800 bg-red-950/60 p-3 text-sm leading-7 text-red-300">
              {excelError}
            </div>
          )}

          {excelSuccess && (
            <div className="mt-4 rounded-lg border border-green-800 bg-green-950/50 p-3 text-sm leading-7 text-green-300">
              {excelSuccess}
            </div>
          )}

          {excelPreview && (
            <div className="mt-5 border-t border-slate-700 pt-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">گزارش اعتبارسنجی فایل</h3>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    excelPreview.valid
                      ? "bg-green-950 text-green-300"
                      : "bg-red-950 text-red-300"
                  }`}
                >
                  {excelPreview.valid
                    ? "فایل معتبر است"
                    : "فایل دارای خطاست"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">کل محصولات</div>
                  <div className="mt-2 text-xl font-bold">
                    {excelPreview.summary.products.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">محصول جدید</div>
                  <div className="mt-2 text-xl font-bold text-cyan-300">
                    {excelPreview.summary.newProducts.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">محصول قابل ویرایش</div>
                  <div className="mt-2 text-xl font-bold">
                    {excelPreview.summary.updatedProducts.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">کل تنوع‌ها</div>
                  <div className="mt-2 text-xl font-bold">
                    {excelPreview.summary.variants.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">تنوع جدید</div>
                  <div className="mt-2 text-xl font-bold text-cyan-300">
                    {excelPreview.summary.newVariants.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">تنوع قابل ویرایش</div>
                  <div className="mt-2 text-xl font-bold">
                    {excelPreview.summary.updatedVariants.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">ویژگی محصولات</div>
                  <div className="mt-2 text-xl font-bold">
                    {excelPreview.summary.productAttributes.toLocaleString("fa-IR")}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="text-xs text-slate-400">ویژگی تنوع‌ها</div>
                  <div className="mt-2 text-xl font-bold">
                    {excelPreview.summary.variantAttributes.toLocaleString("fa-IR")}
                  </div>
                </div>
              </div>

              {excelPreview.errors?.length > 0 && (
                <div className="mt-5 overflow-hidden rounded-lg border border-red-900">
                  <div className="border-b border-red-900 bg-red-950/60 px-4 py-3">
                    <h4 className="font-bold text-red-300">
                      خطاهای فایل ({excelPreview.errors.length.toLocaleString("fa-IR")})
                    </h4>
                    <p className="mt-1 text-xs text-red-300/70">
                      برای ثبت نهایی باید تمام خطاها را در فایل Excel اصلاح کنید.
                    </p>
                  </div>

                  <div className="max-h-96 overflow-auto">
                    <table className="w-full min-w-[650px] text-right text-sm">
                      <thead className="sticky top-0 bg-slate-950 text-slate-400">
                        <tr>
                          <th className="px-3 py-3">شیت</th>
                          <th className="px-3 py-3">ردیف</th>
                          <th className="px-3 py-3">فیلد</th>
                          <th className="px-3 py-3">شرح خطا</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {excelPreview.errors.map((issue, index) => (
                          <tr key={`${issue.sheet}-${issue.row}-${issue.field}-${index}`}>
                            <td className="px-3 py-3 text-slate-300">
                              {issue.sheet}
                            </td>
                            <td className="px-3 py-3 text-amber-300">
                              {issue.row.toLocaleString("fa-IR")}
                            </td>
                            <td className="px-3 py-3 text-slate-300">
                              {issue.field || "—"}
                            </td>
                            <td className="px-3 py-3 leading-6 text-red-300">
                              {issue.message}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {excelPreview.valid && (
                <div className="mt-4 rounded-lg border border-green-900 bg-green-950/30 p-3 text-sm leading-7 text-green-300">
                  فایل بدون خطا است. با انتخاب «ثبت نهایی اطلاعات»،
                  اطلاعات محصولات، تنوع‌ها و ویژگی‌ها در پایگاه داده ثبت
                  یا به‌روزرسانی می‌شوند.
                </div>
              )}
            </div>
          )}

          {excelCommitResult && (
            <div className="mt-5 rounded-lg border border-green-800 bg-green-950/40 p-4">
              <h3 className="font-bold text-green-300">
                نتیجه ثبت اطلاعات
              </h3>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-400">محصولات</div>
                  <div className="mt-1 font-bold">
                    {excelCommitResult.productsProcessed.toLocaleString("fa-IR")}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">تنوع‌ها</div>
                  <div className="mt-1 font-bold">
                    {excelCommitResult.variantsProcessed.toLocaleString("fa-IR")}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">ویژگی محصولات</div>
                  <div className="mt-1 font-bold">
                    {excelCommitResult.productAttributesProcessed.toLocaleString("fa-IR")}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">ویژگی تنوع‌ها</div>
                  <div className="mt-1 font-bold">
                    {excelCommitResult.variantAttributesProcessed.toLocaleString("fa-IR")}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-6 text-slate-500">
            نکته امنیتی و عملیاتی: پیش‌نمایش هیچ تغییری در پایگاه داده ایجاد
            نمی‌کند. ثبت نهایی فقط پس از اعتبارسنجی مجدد در سرور انجام می‌شود.
            این عملیات نباید موجودی یا گردش انبار را تغییر دهد.
          </div>
        </section>

        {/* Product filters */}
        <section className="mb-5 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <form onSubmit={handleSearch}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm text-slate-300">
                  جست‌وجوی محصول
                </label>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="نام، اسلاگ، SKU یا بارکد"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  برند
                </label>
                <select
                  value={brandId}
                  onChange={(event) => {
                    setBrandId(event.target.value);
                    setPagination((current) => ({ ...current, page: 1 }));
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5"
                >
                  <option value="">همه برندها</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  دسته‌بندی
                </label>
                <select
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    setPagination((current) => ({ ...current, page: 1 }));
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5"
                >
                  <option value="">همه دسته‌بندی‌ها</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm text-slate-300">
                  وضعیت انتشار
                </label>
                <select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPagination((current) => ({ ...current, page: 1 }));
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5"
                >
                  <option value="">همه وضعیت‌ها</option>
                  <option value="true">فعال</option>
                  <option value="false">غیرفعال</option>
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

        {/* Products table */}
        <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-4">
            <h2 className="font-bold">فهرست محصولات</h2>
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
              در حال دریافت محصولات...
            </div>
          ) : products.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              محصولی با این مشخصات پیدا نشد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-right text-sm">
                <thead className="bg-slate-950 text-slate-400">
                  <tr>
                    <th className="px-4 py-3">محصول</th>
                    <th className="px-4 py-3">برند</th>
                    <th className="px-4 py-3">دسته‌بندی</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">قیمت</th>
                    <th className="px-4 py-3">وضعیت</th>
                    <th className="px-4 py-3">عملیات</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800">
                  {products.map((product) => {
                    const variant =
                      product.variants?.find((item) => item.isDefault) ??
                      product.variants?.[0];

                    return (
                      <tr key={product.id} className="hover:bg-slate-800/50">
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-3">
                            {product.images?.[0]?.url ? (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={product.images[0].url}
                                  alt={product.images[0].alt || product.name}
                                  className="h-12 w-12 rounded-lg object-cover"
                                />
                              </>
                            ) : (
                              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-800 text-slate-500">
                                —
                              </div>
                            )}

                            <div>
                              <div className="font-medium">{product.name}</div>
                              <div className="mt-1 text-xs text-slate-500">
                                {product.slug}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-4 text-slate-300">
                          {product.brand?.name ?? "—"}
                        </td>

                        <td className="px-4 py-4 text-slate-300">
                          {product.categories
                            ?.map((item) => item.category?.name)
                            .filter(Boolean)
                            .join("، ") || "—"}
                        </td>

                        <td className="px-4 py-4 text-slate-300">
                          {variant?.sku ?? "—"}
                        </td>

                        <td className="px-4 py-4">
                          <div>{formatPrice(variant?.price)}</div>
                          {variant?.compareAtPrice != null && (
                            <div className="mt-1 text-xs text-slate-500 line-through">
                              {formatPrice(variant.compareAtPrice)}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-4">
                          {product.isActive ? (
                            <span className="rounded-full bg-green-950 px-3 py-1 text-xs text-green-300">
                              فعال
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-400">
                              غیرفعال
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-4">
                          <Link
                            href={`/admin/products/${product.id}`}
                            className="font-medium text-cyan-400 hover:text-cyan-300"
                          >
                            مشاهده و ویرایش
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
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