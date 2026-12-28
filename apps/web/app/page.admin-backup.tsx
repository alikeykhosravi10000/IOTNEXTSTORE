"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

type Brand = {
  id: string;
  name: string;
};

type Category = {
  id: string;
  name: string;
  parentId: string | null;
};

type ProductVariant = {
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
  createdAt: string;
  brand: Brand | null;
  categories: {
    category: Category;
  }[];
  variants: ProductVariant[];
  images: {
    id: string;
    url: string;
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

const PAGE_LIMIT = 20;

function formatPrice(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "—";

  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("fa-IR").format(number) + " تومان";
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [brandId, setBrandId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState("");

  const [loading, setLoading] = useState(true);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchOptions() {
      try {
        const response = await fetch("/api/admin/products/options", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "دریافت گزینه‌ها ناموفق بود");
        }

        const result = data as OptionsResponse;

        if (!active) return;

        setBrands(result.brands ?? []);
        setCategories(result.categories ?? []);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "خطا در دریافت برندها و دسته‌بندی‌ها",
        );
      } finally {
        if (active) {
          setOptionsLoading(false);
        }
      }
    }

    void fetchOptions();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function fetchProducts() {
      try {
        const params = new URLSearchParams();

        params.set("page", String(page));
        params.set("limit", String(PAGE_LIMIT));
        params.set("sortBy", "createdAt");
        params.set("sortOrder", "desc");

        if (appliedSearch.trim()) {
          params.set("search", appliedSearch.trim());
        }

        if (brandId) {
          params.set("brandId", brandId);
        }

        if (categoryId) {
          params.set("categoryId", categoryId);
        }

        if (status) {
          params.set("isActive", status);
        }

        const response = await fetch(
          `/api/admin/products?${params.toString()}`,
          {
            cache: "no-store",
          },
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "دریافت محصولات ناموفق بود");
        }

        const result = data as ProductResponse;

        if (!active) return;

        setProducts(result.items ?? []);
        setTotal(result.pagination?.total ?? 0);
        setTotalPages(result.pagination?.totalPages ?? 0);
        setError("");
      } catch (err) {
        if (!active) return;

        setProducts([]);
        setTotal(0);
        setTotalPages(0);
        setError(
          err instanceof Error
            ? err.message
            : "خطا در دریافت محصولات",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchProducts();

    return () => {
      active = false;
    };
  }, [page, appliedSearch, brandId, categoryId, status]);

  function handleSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setPage(1);
    setAppliedSearch(search);
  }

  function changeFilter(
    setter: (value: string) => void,
    value: string,
  ) {
    setLoading(true);
    setter(value);
    setPage(1);
  }

  function changePage(nextPage: number) {
    if (nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) {
      return;
    }

    setLoading(true);
    setPage(nextPage);
  }

  function clearFilters() {
    setLoading(true);
    setSearch("");
    setAppliedSearch("");
    setBrandId("");
    setCategoryId("");
    setStatus("");
    setPage(1);
  }

  return (
    <main dir="rtl" className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            مدیریت محصولات
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            فهرست، جست‌وجو و مدیریت محصولات فروشگاه
          </p>
        </div>

        <Link
          href="/admin/products/new"
          className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700"
        >
          + افزودن محصول
        </Link>
      </div>

      <section className="mb-5 rounded-xl border border-gray-200 bg-white p-4">
        <form onSubmit={handleSearch}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-gray-700">
                جست‌وجوی محصول
              </label>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="نام، شناسه محصول، SKU یا بارکد..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                برند
              </label>
              <select
                value={brandId}
                onChange={(event) =>
                  changeFilter(setBrandId, event.target.value)
                }
                disabled={optionsLoading}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5"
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
              <label className="mb-2 block text-sm font-medium text-gray-700">
                دسته‌بندی
              </label>
              <select
                value={categoryId}
                onChange={(event) =>
                  changeFilter(setCategoryId, event.target.value)
                }
                disabled={optionsLoading}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5"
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
              <label className="mb-2 block text-sm font-medium text-gray-700">
                وضعیت انتشار
              </label>
              <select
                value={status}
                onChange={(event) =>
                  changeFilter(setStatus, event.target.value)
                }
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5"
              >
                <option value="">همه وضعیت‌ها</option>
                <option value="true">فعال</option>
                <option value="false">غیرفعال</option>
              </select>
            </div>

            <div className="flex items-end gap-2 md:col-span-3">
              <button
                type="submit"
                className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-700"
              >
                جست‌وجو
              </button>

              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
              >
                پاک کردن فیلترها
              </button>
            </div>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-4">
          <h2 className="font-semibold text-gray-900">
            فهرست محصولات
          </h2>

          <span className="text-sm text-gray-500">
            تعداد کل: {total.toLocaleString("fa-IR")}
          </span>
        </div>

        {error && (
          <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center text-gray-500">
            در حال دریافت محصولات...
          </div>
        ) : products.length === 0 ? (
          <div className="p-10 text-center text-gray-500">
            محصولی با این مشخصات پیدا نشد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-right text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3 font-medium">محصول</th>
                  <th className="px-4 py-3 font-medium">برند</th>
                  <th className="px-4 py-3 font-medium">دسته‌بندی</th>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">قیمت</th>
                  <th className="px-4 py-3 font-medium">وضعیت</th>
                  <th className="px-4 py-3 font-medium">عملیات</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {products.map((product) => {
                  const variant =
                    product.variants?.find((item) => item.isDefault) ??
                    product.variants?.[0];

                  return (
                    <tr key={product.id} className="hover:bg-gray-50">
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          {product.images?.[0]?.url ? (
                            <Image
                              src={product.images[0].url}
                              alt={product.name}
                              width={48}
                              height={48}
                              unoptimized
                              className="h-12 w-12 rounded-lg border border-gray-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                              <span>—</span>
                            </div>
                          )}

                          <div>
                            <div className="font-medium text-gray-900">
                              {product.name}
                            </div>
                            <div className="mt-1 text-xs text-gray-500">
                              {product.slug}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-4 text-gray-600">
                        {product.brand?.name ?? "—"}
                      </td>

                      <td className="px-4 py-4 text-gray-600">
                        {product.categories
                          ?.map((item) => item.category?.name)
                          .filter(Boolean)
                          .join("، ") || "—"}
                      </td>

                      <td className="px-4 py-4 text-gray-600">
                        {variant?.sku ?? "—"}
                      </td>

                      <td className="px-4 py-4">
                        <div className="font-medium text-gray-900">
                          {formatPrice(variant?.price)}
                        </div>
                        {variant?.compareAtPrice != null && (
                          <div className="mt-1 text-xs text-gray-400 line-through">
                            {formatPrice(variant.compareAtPrice)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        {product.isActive ? (
                          <span className="rounded-full bg-green-50 px-3 py-1 text-xs text-green-700">
                            فعال
                          </span>
                        ) : (
                          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
                            غیرفعال
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        <Link
                          href={`/admin/products/${product.id}`}
                          className="font-medium text-blue-600 hover:text-blue-800"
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-4">
          <span className="text-sm text-gray-500">
            صفحه {page.toLocaleString("fa-IR")} از{" "}
            {totalPages.toLocaleString("fa-IR")}
          </span>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => changePage(page - 1)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              قبلی
            </button>

            <button
              type="button"
              disabled={page >= totalPages || loading || totalPages === 0}
              onClick={() => changePage(page + 1)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              بعدی
            </button>
          </div>
        </div>
      </section>

      <div className="mt-4">
        <Link
          href="/admin"
          className="text-sm text-gray-500 hover:text-gray-800"
        >
          بازگشت به داشبورد مدیریت
        </Link>
      </div>
    </main>
  );
}