
"use client";
import { useAuth } from "@/components/auth-provider";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Category = {
    id: string;
    name: string;
    slug: string;
    description?: string | null;
    parentId?: string | null;
};

type ProductImage = {
    id: string;
    url: string;
    alt?: string | null;
    sortOrder?: number;
};

type ProductVariant = {
    id: string;
    name?: string | null;
    price?: number | string | null;
    compareAtPrice?: number | string | null;
    currencyCode?: string | null;
    isDefault?: boolean;
    availableStock?: number;
    inStock?: boolean;
    images?: ProductImage[];
};

type Product = {
    id: string;
    name: string;
    slug: string;
    shortDescription?: string | null;
    description?: string | null;
    brand?: {
        id: string;
        name: string;
        slug: string;
    } | null;
    categories?: {
        category: {
            id: string;
            name: string;
            slug: string;
        };
    }[];
    images?: ProductImage[];
    variants?: ProductVariant[];
};

type Pagination = {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
};

type ProductsResponse = {
    items: Product[];
    pagination: Pagination;
};

const PAGE_SIZE = 12;

function formatPrice(value: unknown): string {
    const price = Number(value);

    if (!Number.isFinite(price) || price <= 1) {
        return "استعلام قیمت";
    }

    return `${Math.round(price).toLocaleString("fa-IR")} تومان`;
}

function getMainVariant(product: Product): ProductVariant | undefined {
    return (
        product.variants?.find((variant) => variant.isDefault) ??
        product.variants?.[0]
    );
}

function getProductImage(product: Product): string | null {
    const productImage = product.images
        ?.slice()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))[0];

    const variant = getMainVariant(product);

    const variantImage = variant?.images
        ?.slice()
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))[0];

    return productImage?.url || variantImage?.url || null;
}

function getProductPrice(product: Product): unknown {
    return getMainVariant(product)?.price;
}

function getProductStock(product: Product): boolean {
    const variant = getMainVariant(product);

    if (!variant) return false;

    if (typeof variant.inStock === "boolean") {
        return variant.inStock;
    }

    return Number(variant.availableStock ?? 0) > 0;
}

function getCategoryName(product: Product): string {
    return product.categories?.[0]?.category?.name || "بدون دسته‌بندی";
}

function ProductCard({ product }: { product: Product }) {
    const image = getProductImage(product);
    const inStock = getProductStock(product);

    return (
        <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl">
            <Link
                href={`/products/${product.slug}`}
                className="relative block aspect-[4/3] overflow-hidden bg-slate-100"
            >
                {image ? (
                    <Image
                        src={image}
                        alt={product.name}
                        fill
                        unoptimized
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-contain p-5 transition duration-500 group-hover:scale-105"
                    />
                ) : (
                    <div className="flex h-full items-center justify-center text-slate-400">
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            className="h-16 w-16"
                        >
                            <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Z" />
                            <path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9" />
                        </svg>
                    </div>
                )}

                <span
                    className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-medium ${inStock
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                        }`}
                >
                    {inStock ? "موجود در انبار" : "ناموجود"}
                </span>
            </Link>

            <div className="flex flex-1 flex-col p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-blue-600">
                        {getCategoryName(product)}
                    </span>

                    {product.brand?.name && (
                        <span className="truncate text-xs text-slate-400">
                            {product.brand.name}
                        </span>
                    )}
                </div>

                <Link href={`/products/${product.slug}`}>
                    <h2 className="mb-2 line-clamp-2 min-h-12 text-sm font-bold leading-6 text-slate-800 transition group-hover:text-blue-700">
                        {product.name}
                    </h2>
                </Link>

                <p className="mb-4 line-clamp-2 min-h-10 text-xs leading-5 text-slate-500">
                    {product.shortDescription || "برای مشاهده مشخصات کامل محصول کلیک کنید."}
                </p>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                    <div>
                        <span className="block text-[11px] text-slate-400">
                            قیمت محصول
                        </span>
                        <span className="mt-1 block text-sm font-bold text-slate-900">
                            {formatPrice(getProductPrice(product))}
                        </span>
                    </div>

                    <Link
                        href={`/products/${product.slug}`}
                        className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
                    >
                        مشاهده محصول
                    </Link>
                </div>
            </div>
        </article>
    );
}

export default function ProductsPage() {
    const { user, loading: authLoading } = useAuth();
    const [products, setProducts] = useState<Product[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [pagination, setPagination] = useState<Pagination>({
        page: 1,
        limit: PAGE_SIZE,
        total: 0,
        totalPages: 0,
    });

    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [categoryId, setCategoryId] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadCategories = useCallback(async () => {
        try {
            const response = await fetch("/api/products/categories", {
                cache: "no-store",
            });

            if (!response.ok) {
                throw new Error("دریافت دسته‌بندی‌ها ناموفق بود.");
            }

            const data = await response.json();

            const normalized: Category[] = Array.isArray(data)
                ? data
                : Array.isArray(data?.items)
                    ? data.items
                    : Array.isArray(data?.data)
                        ? data.data
                        : [];

            setCategories(normalized);
        } catch (err) {
            console.error("Categories loading error:", err);
        }
    }, []);

    const loadProducts = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const params = new URLSearchParams();

            params.set("page", String(pagination.page));
            params.set("limit", String(PAGE_SIZE));

            if (search.trim()) {
                params.set("search", search.trim());
            }

            if (categoryId) {
                params.set("categoryId", categoryId);
            }

            const response = await fetch(`/api/products?${params.toString()}`, {
                cache: "no-store",
            });

            if (!response.ok) {
                throw new Error("دریافت محصولات با خطا مواجه شد.");
            }

            const data: ProductsResponse = await response.json();

            if (!data || !Array.isArray(data.items)) {
                throw new Error("ساختار اطلاعات دریافتی محصولات معتبر نیست.");
            }

            setProducts(data.items);

            setPagination((previous) => ({
                ...previous,
                ...(data.pagination || {}),
            }));
        } catch (err) {
            console.error("Products loading error:", err);

            setProducts([]);
            setError(
                err instanceof Error
                    ? err.message
                    : "خطای نامشخص هنگام دریافت محصولات رخ داد."
            );
        } finally {
            setLoading(false);
        }
    }, [pagination.page, search, categoryId]);

    useEffect(() => {
        void Promise.resolve().then(() => loadCategories());
    }, [loadCategories]);

    useEffect(() => {
        void Promise.resolve().then(() => loadProducts());
    }, [loadProducts]);

    const totalProducts = pagination.total;

    const pageNumbers = useMemo(() => {
        const total = pagination.totalPages;
        const current = pagination.page;

        if (total <= 5) {
            return Array.from({ length: total }, (_, index) => index + 1);
        }

        const start = Math.max(1, Math.min(current - 2, total - 4));

        return Array.from({ length: 5 }, (_, index) => start + index);
    }, [pagination.page, pagination.totalPages]);

    function handleSearch(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setPagination((previous) => ({ ...previous, page: 1 }));
        setSearch(searchInput.trim());
    }

    function handleCategoryChange(value: string) {
        setCategoryId(value);
        setPagination((previous) => ({ ...previous, page: 1 }));
    }

    function clearFilters() {
        setSearchInput("");
        setSearch("");
        setCategoryId("");
        setPagination((previous) => ({ ...previous, page: 1 }));
    }

    function changePage(page: number) {
        if (
            page < 1 ||
            page > pagination.totalPages ||
            page === pagination.page
        ) {
            return;
        }

        setPagination((previous) => ({ ...previous, page }));
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    return (
        <main dir="rtl" className="min-h-screen bg-[#f7f9fc] text-slate-800">
            {/* Header */}
            <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/95 backdrop-blur">
                <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
                    <Link href="/" className="flex items-center gap-3">
                        <Image
                            src="/iotnext-logo-cropped.png"
                            alt="IOTNEXT"
                            width={150}
                            height={48}
                            priority
                            className="h-10 w-auto object-contain"
                        />
                    </Link>

                    <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
                        <Link href="/" className="transition hover:text-blue-600">
                            صفحه اصلی
                        </Link>
                        <Link href="/products" className="font-bold text-blue-600">
                            محصولات
                        </Link>
                    </nav>

                    <div className="flex items-center gap-2">
                        {!authLoading && (
                            <Link
                                href={user ? "/account" : "/login"}
                                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold transition hover:border-blue-300 hover:text-blue-600 sm:text-sm"
                            >
                                {user ? "حساب کاربری" : "ورود / ثبت‌نام"}
                            </Link>
                        )}
                        <Link
                            href="/"
                            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold transition hover:border-blue-300 hover:text-blue-600 sm:text-sm"
                        >
                            بازگشت به خانه
                        </Link>
                    </div>
                </div>
            </header>

            {/* Hero */}
            <section className="relative overflow-hidden bg-gradient-to-l from-[#071b3a] via-[#103c78] to-[#087ca8]">
                <div className="pointer-events-none absolute -left-20 -top-32 h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-40 right-1/4 h-80 w-80 rounded-full bg-blue-400/20 blur-3xl" />

                <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
                    <div className="max-w-2xl">
                        <span className="mb-5 inline-flex rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-medium text-cyan-100">
                            فروشگاه تخصصی تجهیزات هوشمند و اینترنت اشیا
                        </span>

                        <h1 className="text-3xl font-black leading-relaxed text-white sm:text-4xl lg:text-5xl">
                            محصولات IOTNEXT
                        </h1>

                        <p className="mt-4 max-w-xl text-sm leading-8 text-blue-100 sm:text-base">
                            مجموعه‌ای از تجهیزات، قطعات و راهکارهای تخصصی اینترنت اشیا را
                            مشاهده و محصول موردنظر خود را انتخاب کنید.
                        </p>

                        <div className="mt-7 flex flex-wrap items-center gap-3 text-xs text-blue-100">
                            <span className="rounded-lg bg-white/10 px-3 py-2">
                                محصولات تخصصی
                            </span>
                            <span className="rounded-lg bg-white/10 px-3 py-2">
                                دسته‌بندی متنوع
                            </span>
                            <span className="rounded-lg bg-white/10 px-3 py-2">
                                اطلاعات به‌روز محصولات
                            </span>
                        </div>
                    </div>
                </div>
            </section>

            {/* Main Content */}
            <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
                {/* Title and count */}
                <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h2 className="text-xl font-black text-slate-900 sm:text-2xl">
                            همه محصولات
                        </h2>
                        <p className="mt-2 text-sm text-slate-500">
                            محصولات موردنظر خود را جستجو و بررسی کنید.
                        </p>
                    </div>

                    <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                        <span className="font-bold">
                            {totalProducts.toLocaleString("fa-IR")}
                        </span>
                        {" "}
                        محصول
                    </div>
                </div>

                {/* Filters */}
                <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_260px_auto]">
                        <form onSubmit={handleSearch} className="relative">
                            <label
                                htmlFor="product-search"
                                className="mb-2 block text-xs font-semibold text-slate-600"
                            >
                                جستجوی محصول
                            </label>

                            <div className="relative">
                                <input
                                    id="product-search"
                                    type="search"
                                    value={searchInput}
                                    onChange={(event) => setSearchInput(event.target.value)}
                                    placeholder="نام یا مشخصات محصول را وارد کنید..."
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 pl-12 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-50"
                                />

                                <button
                                    type="submit"
                                    aria-label="جستجو"
                                    className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg bg-blue-600 text-white transition hover:bg-blue-700"
                                >
                                    <svg
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        className="h-4 w-4"
                                    >
                                        <circle cx="11" cy="11" r="7" />
                                        <path d="m20 20-4-4" />
                                    </svg>
                                </button>
                            </div>
                        </form>

                        <div>
                            <label
                                htmlFor="product-category"
                                className="mb-2 block text-xs font-semibold text-slate-600"
                            >
                                دسته‌بندی محصولات
                            </label>

                            <select
                                id="product-category"
                                value={categoryId}
                                onChange={(event) => handleCategoryChange(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none transition focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-50"
                            >
                                <option value="">همه دسته‌بندی‌ها</option>

                                {categories.map((category) => (
                                    <option key={category.id} value={category.id}>
                                        {category.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex items-end">
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 md:w-auto"
                            >
                                حذف فیلترها
                            </button>
                        </div>
                    </div>

                    {(search || categoryId) && (
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
                            <span>فیلترهای فعال:</span>

                            {search && (
                                <span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-700">
                                    جستجو: {search}
                                </span>
                            )}

                            {categoryId && (
                                <span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-700">
                                    {categories.find((item) => item.id === categoryId)?.name ||
                                        "دسته‌بندی انتخاب‌شده"}
                                </span>
                            )}
                        </div>
                    )}
                </div>

                {/* Loading */}
                {loading && (
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {Array.from({ length: 8 }).map((_, index) => (
                            <div
                                key={index}
                                className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
                            >
                                <div className="aspect-[4/3] animate-pulse bg-slate-200" />
                                <div className="space-y-3 p-4">
                                    <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
                                    <div className="h-5 w-3/4 animate-pulse rounded bg-slate-200" />
                                    <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
                                    <div className="h-9 w-full animate-pulse rounded bg-slate-200" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Error */}
                {!loading && error && (
                    <div className="rounded-2xl border border-rose-200 bg-white px-5 py-12 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                className="h-7 w-7"
                            >
                                <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18.5A1.7 1.7 0 0 0 3.3 21h17.4a1.7 1.7 0 0 0 1.5-2.5L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                            </svg>
                        </div>

                        <h3 className="mt-5 text-lg font-bold text-slate-800">
                            دریافت محصولات ناموفق بود
                        </h3>

                        <p className="mt-2 text-sm text-slate-500">{error}</p>

                        <button
                            type="button"
                            onClick={() => void loadProducts()}
                            className="mt-6 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
                        >
                            تلاش مجدد
                        </button>
                    </div>
                )}

                {/* Empty */}
                {!loading && !error && products.length === 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-16 text-center">
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                className="h-8 w-8"
                            >
                                <circle cx="10.5" cy="10.5" r="6.5" />
                                <path d="m16 16 5 5M8 10.5h5" />
                            </svg>
                        </div>

                        <h3 className="mt-5 text-lg font-bold text-slate-800">
                            محصولی پیدا نشد
                        </h3>

                        <p className="mt-2 text-sm text-slate-500">
                            محصولی مطابق جستجو یا فیلتر انتخاب‌شده وجود ندارد.
                        </p>

                        <button
                            type="button"
                            onClick={clearFilters}
                            className="mt-6 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
                        >
                            مشاهده همه محصولات
                        </button>
                    </div>
                )}

                {/* Products */}
                {!loading && !error && products.length > 0 && (
                    <>
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {products.map((product) => (
                                <ProductCard key={product.id} product={product} />
                            ))}
                        </div>

                        {/* Pagination */}
                        {pagination.totalPages > 1 && (
                            <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
                                <button
                                    type="button"
                                    disabled={pagination.page <= 1}
                                    onClick={() => changePage(pagination.page - 1)}
                                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    قبلی
                                </button>

                                {pageNumbers.map((page) => (
                                    <button
                                        key={page}
                                        type="button"
                                        onClick={() => changePage(page)}
                                        aria-current={
                                            page === pagination.page ? "page" : undefined
                                        }
                                        className={`h-10 min-w-10 rounded-xl px-3 text-sm font-semibold transition ${page === pagination.page
                                            ? "bg-blue-600 text-white shadow-md shadow-blue-200"
                                            : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-600"
                                            }`}
                                    >
                                        {page.toLocaleString("fa-IR")}
                                    </button>
                                ))}

                                <button
                                    type="button"
                                    disabled={pagination.page >= pagination.totalPages}
                                    onClick={() => changePage(pagination.page + 1)}
                                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    بعدی
                                </button>
                            </div>
                        )}

                        <p className="mt-5 text-center text-xs text-slate-400">
                            صفحه {pagination.page.toLocaleString("fa-IR")} از{" "}
                            {pagination.totalPages.toLocaleString("fa-IR")}
                            {" · "}
                            مجموع {totalProducts.toLocaleString("fa-IR")} محصول
                        </p>
                    </>
                )}
            </section>

            {/* Footer */}
            <footer className="mt-12 bg-[#071b3a] text-white">
                <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
                    <div>
                        <Image
                            src="/iotnext-logo-cropped.png"
                            alt="IOTNEXT"
                            width={145}
                            height={46}
                            className="mb-5 h-10 w-auto object-contain brightness-0 invert"
                        />

                        <p className="max-w-sm text-sm leading-7 text-blue-100/70">
                            IOTNEXT؛ بستری برای دسترسی به تجهیزات و راهکارهای تخصصی اینترنت
                            اشیا و فناوری‌های هوشمند.
                        </p>
                    </div>

                    <div>
                        <h3 className="mb-4 font-bold">دسترسی سریع</h3>

                        <div className="flex flex-col gap-3 text-sm text-blue-100/70">
                            <Link href="/" className="transition hover:text-white">
                                صفحه اصلی
                            </Link>
                            <Link href="/products" className="transition hover:text-white">
                                محصولات
                            </Link>
                        </div>
                    </div>

                    <div>
                        <h3 className="mb-4 font-bold">فروشگاه IOTNEXT</h3>

                        <p className="text-sm leading-7 text-blue-100/70">
                            برای مشاهده مشخصات و جزئیات هر محصول، از فهرست محصولات استفاده
                            کنید.
                        </p>
                    </div>
                </div>

                <div className="border-t border-white/10 px-4 py-5 text-center text-xs text-blue-100/50">
                    © {new Date().getFullYear()} IOTNEXT - تمامی حقوق محفوظ است.
                </div>
            </footer>
        </main>
    );
}