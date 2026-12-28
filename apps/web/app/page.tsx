"use client";

import { useAuth } from "@/components/auth-provider";
import Image from "next/image";
import Link from "next/link";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

type Category = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
  sortOrder?: number;
};

type ProductImage = {
  id: string;
  url: string;
  alt: string | null;
  sortOrder: number;
};

type ProductVariant = {
  id: string;
  name: string | null;
  price: string | number;
  compareAtPrice: string | number | null;
  currencyCode: string;
  isDefault: boolean;
  images: ProductImage[];
  availableStock: number;
  inStock: boolean;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  brand: {
    id: string;
    name: string;
    slug: string;
  } | null;
  categories: {
    category: Category;
  }[];
  images: ProductImage[];
  variants: ProductVariant[];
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

const services = [
  {
    icon: "✓",
    title: "ضمانت اصالت کالا",
    description: "تلاش برای ارائه قطعات اصل و باکیفیت",
  },
  {
    icon: "⌘",
    title: "پشتیبانی فنی",
    description: "همراه شما در انتخاب قطعات مناسب پروژه",
  },
  {
    icon: "◇",
    title: "قیمت‌گذاری شفاف",
    description: "نمایش قیمت و وضعیت موجودی محصولات",
  },
  {
    icon: "➜",
    title: "ارسال سفارش",
    description: "پیگیری و ارسال سفارش از طریق فروشگاه",
  },
];

const magazineItems = [
  {
    number: "01",
    category: "آموزش",
    title: "از کجا برای شروع الکترونیک و اینترنت اشیا شروع کنیم؟",
    description:
      "با شناخت قطعات پایه، بردهای توسعه و ابزارهای موردنیاز، مسیر یادگیری خود را آغاز کنید.",
    tag: "راهنمای شروع",
  },
  {
    number: "02",
    category: "میکروکنترلر",
    title: "آشنایی با بردهای ESP32 و کاربردهای آن‌ها",
    description:
      "نگاهی به قابلیت‌های ارتباطی و کاربردهای بردهای مبتنی بر ESP32 در پروژه‌ها.",
    tag: "دنیای ESP32",
  },
  {
    number: "03",
    category: "سنسورها",
    title: "انتخاب سنسور مناسب برای پروژه‌های هوشمند",
    description:
      "با معیارهای مهم انتخاب سنسور و تفاوت کاربردهای سنسورهای رایج آشنا شوید.",
    tag: "راهنمای خرید",
  },
];

function formatPrice(value: string | number): string {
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
  const variant = getMainVariant(product);

  return product.images?.[0]?.url ?? variant?.images?.[0]?.url ?? null;
}

function normalizeCategories(data: unknown): Category[] {
  if (Array.isArray(data)) {
    return data as Category[];
  }

  if (data && typeof data === "object") {
    const object = data as Record<string, unknown>;

    if (Array.isArray(object.value)) {
      return object.value as Category[];
    }

    if (Array.isArray(object.items)) {
      return object.items as Category[];
    }

    if (Array.isArray(object.data)) {
      return object.data as Category[];
    }
  }

  return [];
}

function ProductCard({ product }: { product: Product }) {
  const variant = getMainVariant(product);
  const imageUrl = getProductImage(product);
  const inStock = Boolean(variant?.inStock);

  const categoryName =
    product.categories?.[0]?.category?.name ?? "محصول الکترونیکی";

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl hover:shadow-blue-950/5">
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-slate-50"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={product.images?.[0]?.alt ?? product.name}
            loading="lazy"
            className="h-full w-full object-contain p-5 transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-300">
            <span className="text-6xl">▧</span>
            <span className="text-xs font-medium text-slate-400">
              تصویر محصول ثبت نشده
            </span>
          </div>
        )}

        <span
          className={`absolute right-3 top-3 rounded-full px-3 py-1.5 text-[10px] font-bold ${inStock
              ? "bg-emerald-100 text-emerald-700"
              : "bg-slate-200 text-slate-600"
            }`}
        >
          {inStock ? "موجود در انبار" : "ناموجود"}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-blue-700">
            {categoryName}
          </span>

          {product.brand && (
            <span className="truncate text-[10px] text-slate-400">
              {product.brand.name}
            </span>
          )}
        </div>

        <Link
          href={`/products/${product.slug}`}
          className="mt-3 line-clamp-2 min-h-12 text-sm font-extrabold leading-6 text-slate-800 transition hover:text-blue-700"
        >
          {product.name}
        </Link>

        {product.shortDescription && (
          <p className="mt-2 line-clamp-2 text-xs leading-6 text-slate-500">
            {product.shortDescription}
          </p>
        )}

        <div className="mt-auto border-t border-slate-100 pt-4">
          <span className="block text-[10px] text-slate-400">
            قیمت محصول
          </span>

          <span className="mt-1 block text-sm font-black text-slate-900">
            {variant ? formatPrice(variant.price) : "استعلام قیمت"}
          </span>

          <Link
            href={`/products/${product.slug}`}
            className="mt-4 flex items-center justify-center rounded-xl border border-blue-700 px-3 py-3 text-xs font-extrabold text-blue-700 transition hover:bg-blue-700 hover:text-white"
          >
            مشاهده جزئیات
            <span className="mr-2">←</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function StoreHomePage() {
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
  const [selectedCategory, setSelectedCategory] = useState("");

  const [loading, setLoading] = useState(true);
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [error, setError] = useState("");

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadCategories = useCallback(async () => {
    setCategoryLoading(true);

    try {
      const response = await fetch("/api/products/categories", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("دریافت دسته‌بندی‌ها ناموفق بود.");
      }

      const data: unknown = await response.json();

      setCategories(normalizeCategories(data));
    } catch {
      setCategories([]);
    } finally {
      setCategoryLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: String(PAGE_SIZE),
      });

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (selectedCategory) {
        params.set("categoryId", selectedCategory);
      }

      const response = await fetch(
        `/api/products?${params.toString()}`,
        {
          cache: "no-store",
        },
      );

      if (!response.ok) {
        throw new Error("دریافت محصولات با خطا مواجه شد.");
      }

      const data = (await response.json()) as ProductsResponse;

      setProducts(Array.isArray(data.items) ? data.items : []);

      setPagination(
        data.pagination ?? {
          page: 1,
          limit: PAGE_SIZE,
          total: 0,
          totalPages: 0,
        },
      );
    } catch (err) {
      setProducts([]);

      setError(
        err instanceof Error
          ? err.message
          : "ارتباط با سرور برقرار نشد.",
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, search, selectedCategory]);

  useEffect(() => {
    void Promise.resolve().then(() => loadCategories());
  }, [loadCategories]);

  useEffect(() => {
    void Promise.resolve().then(() => loadProducts());
  }, [loadProducts]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setSearch(searchInput.trim());
  }

  function handleCategoryChange(categoryId: string) {
    setSelectedCategory(categoryId);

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

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  const featuredProducts = useMemo(
    () => products.slice(0, 4),
    [products],
  );

  const accountHref = user ? "/account" : "/login";
  const accountLabel = user ? "حساب کاربری" : "ورود / ثبت‌نام";

  return (
    <main
      dir="rtl"
      className="min-h-screen overflow-hidden bg-[#f7f9fc] text-slate-800"
    >
      <div className="bg-slate-950 px-4 py-2 text-center text-[11px] font-medium text-slate-300 sm:text-xs">
        فروشگاه تخصصی قطعات الکترونیک، رباتیک و اینترنت اشیا
      </div>

      {/* Header */}

      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-sm shadow-slate-900/[0.02] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 lg:px-6">
          <Link
            href="/"
            aria-label="صفحه اصلی IOTNEXT"
            className="flex min-w-0 shrink-0 items-center"
          >
            <Image
              src="/iotnext-logo-cropped.png"
              alt="لوگوی رسمی IOTNEXT"
              width={340}
              height={120}
              priority
              unoptimized
              className="block h-16 w-auto max-w-[250px] object-contain sm:h-20 sm:max-w-[320px] lg:max-w-[360px]"
            />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-bold text-slate-600 lg:flex">
            <Link href="/" className="text-blue-700">
              صفحه اصلی
            </Link>

            <a href="#products" className="transition hover:text-blue-700">
              محصولات
            </a>

            <a href="#categories" className="transition hover:text-blue-700">
              دسته‌بندی‌ها
            </a>

            <a href="#services" className="transition hover:text-blue-700">
              خدمات ما
            </a>

            <a href="#magazine" className="transition hover:text-blue-700">
              مجله
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {!authLoading && (
              <Link
                href={accountHref}
                className="hidden items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:border-blue-300 hover:text-blue-700 sm:inline-flex"
              >
                <span>♙</span>
                {accountLabel}
              </Link>
            )}

            <Link
              href="/cart"
              className="flex items-center gap-2 rounded-xl bg-blue-700 px-3 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-700/15 transition hover:bg-blue-800 sm:px-4"
            >
              <span className="text-base">🛒</span>
              <span className="hidden sm:inline">سبد خرید</span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((value) => !value)}
              aria-label="باز کردن منو"
              aria-expanded={mobileMenuOpen}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-lg text-slate-700 lg:hidden"
            >
              ☰
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-100 bg-white px-4 py-4 lg:hidden">
            <nav className="mx-auto flex max-w-7xl flex-col gap-4 text-sm font-bold text-slate-700">
              <Link href="/" onClick={() => setMobileMenuOpen(false)}>
                صفحه اصلی
              </Link>

              <a
                href="#products"
                onClick={() => setMobileMenuOpen(false)}
              >
                محصولات
              </a>

              <a
                href="#categories"
                onClick={() => setMobileMenuOpen(false)}
              >
                دسته‌بندی‌ها
              </a>

              <a
                href="#services"
                onClick={() => setMobileMenuOpen(false)}
              >
                خدمات ما
              </a>

              <a
                href="#magazine"
                onClick={() => setMobileMenuOpen(false)}
              >
                مجله
              </a>

              {!authLoading && (
                <Link
                  href={accountHref}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {user ? "حساب کاربری مشتری" : "ورود / ثبت‌نام مشتری"}
                </Link>
              )}
            </nav>
          </div>
        )}

        <div className="mx-auto hidden max-w-7xl px-4 pb-4 lg:block lg:px-6">
          <form onSubmit={handleSearch} className="relative">
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-lg text-slate-400">
              ⌕
            </span>

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="نام محصول، قطعه یا برند موردنظر را جست‌وجو کنید..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pr-12 pl-28 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-50"
            />

            <button
              type="submit"
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white transition hover:bg-blue-700"
            >
              جست‌وجو
            </button>
          </form>
        </div>
      </header>

      {/* Hero */}

      <section className="relative isolate overflow-hidden bg-[#07152d]">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_15%_20%,rgba(37,99,235,0.35),transparent_40%),radial-gradient(ellipse_at_85%_90%,rgba(6,182,212,0.22),transparent_35%)]" />

        <div className="absolute -left-24 top-10 -z-10 h-72 w-72 rounded-full border border-blue-300/10" />

        <div className="absolute -left-12 top-24 -z-10 h-48 w-48 rounded-full border border-blue-300/10" />

        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:py-20 md:grid-cols-[1.1fr_0.9fr] md:px-6 lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-4 py-2 text-[11px] font-bold text-cyan-200">
              <span className="h-2 w-2 rounded-full bg-cyan-300" />
              دنیای قطعات الکترونیک و اینترنت اشیا
            </span>

            <h1 className="mt-6 max-w-2xl text-3xl font-black leading-[1.8] text-white sm:text-4xl lg:text-5xl">
              ایده‌هایت را
              <span className="text-cyan-300"> هوشمندانه </span>
              به واقعیت تبدیل کن
            </h1>

            <p className="mt-5 max-w-xl text-sm leading-8 text-slate-300 sm:text-base">
              قطعات، ماژول‌ها، سنسورها و بردهای توسعه موردنیاز پروژه‌های
              الکترونیکی و هوشمندسازی را در IOTNEXT پیدا کن.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#products"
                className="rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-blue-950/30 transition hover:bg-blue-500"
              >
                مشاهده محصولات
                <span className="mr-3">←</span>
              </a>

              <a
                href="#categories"
                className="rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-white/10"
              >
                دسته‌بندی قطعات
              </a>
            </div>

            <div className="mt-10 flex flex-wrap gap-x-8 gap-y-4 border-t border-white/10 pt-7">
              <div>
                <span className="block text-2xl font-black text-white">
                  {pagination.total.toLocaleString("fa-IR")}
                </span>

                <span className="mt-1 block text-[11px] text-slate-400">
                  محصول ثبت‌شده
                </span>
              </div>

              <div>
                <span className="block text-2xl font-black text-white">
                  {categories.length.toLocaleString("fa-IR")}
                </span>

                <span className="mt-1 block text-[11px] text-slate-400">
                  دسته‌بندی محصول
                </span>
              </div>

              <div>
                <span className="block text-2xl font-black text-white">
                  IOT
                </span>

                <span className="mt-1 block text-[11px] text-slate-400">
                  تخصص ما
                </span>
              </div>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-lg">
            <div className="absolute inset-8 rounded-full bg-blue-500/20 blur-3xl" />

            <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/10 to-white/[0.02] p-5 shadow-2xl shadow-black/20 backdrop-blur">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <span className="block text-xs font-bold text-white">
                    دنیای تکنولوژی
                  </span>

                  <span className="mt-1 block text-[10px] text-slate-400">
                    Explore · Build · Innovate
                  </span>
                </div>

                <span className="rounded-xl bg-cyan-300/10 px-3 py-2 text-xs font-bold text-cyan-200">
                  IOTNEXT
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 py-5">
                {[
                  {
                    icon: "⌘",
                    title: "بردهای توسعه",
                    subtitle: "Development Boards",
                  },
                  {
                    icon: "◉",
                    title: "سنسورها",
                    subtitle: "Sensors",
                  },
                  {
                    icon: "▦",
                    title: "ماژول‌ها",
                    subtitle: "Modules",
                  },
                  {
                    icon: "⌁",
                    title: "تجهیزات هوشمند",
                    subtitle: "Smart Devices",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-white/10 bg-slate-950/30 p-4 transition hover:border-cyan-300/30 hover:bg-white/5"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-2xl text-cyan-200">
                      {item.icon}
                    </span>

                    <span className="mt-4 block text-xs font-extrabold text-white">
                      {item.title}
                    </span>

                    <span className="mt-1 block text-[9px] text-slate-400">
                      {item.subtitle}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-cyan-300/10 bg-cyan-300/5 px-4 py-3">
                <span className="text-[11px] font-semibold text-cyan-100">
                  آماده ساختن پروژه بعدی هستی؟
                </span>

                <span className="text-lg text-cyan-200">↗</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile Search */}

      <section className="mx-auto max-w-7xl px-4 pt-7 lg:px-6">
        <form onSubmit={handleSearch} className="relative lg:hidden">
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-lg text-slate-400">
            ⌕
          </span>

          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="جست‌وجوی محصول یا برند..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-4 pr-12 pl-24 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
          />

          <button
            type="submit"
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white"
          >
            جست‌وجو
          </button>
        </form>
      </section>

      {/* Categories */}

      <section
        id="categories"
        className="mx-auto max-w-7xl px-4 py-16 lg:px-6"
      >
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-xs font-extrabold text-blue-700">
              EXPLORE CATEGORIES
            </span>

            <h2 className="mt-2 text-2xl font-black text-slate-950">
              خرید بر اساس دسته‌بندی
            </h2>

            <p className="mt-2 text-xs leading-6 text-slate-500">
              سریع‌تر به قطعه موردنیاز پروژه خود برسید.
            </p>
          </div>

          <a
            href="#products"
            className="text-xs font-bold text-blue-700 transition hover:text-blue-900"
          >
            مشاهده محصولات
            <span className="mr-2">←</span>
          </a>
        </div>

        {categoryLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-32 animate-pulse rounded-3xl bg-slate-200"
              />
            ))}
          </div>
        ) : categories.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.map((category, index) => (
              <button
                key={category.id}
                type="button"
                onClick={() => {
                  handleCategoryChange(category.id);

                  document.getElementById("products")?.scrollIntoView({
                    behavior: "smooth",
                  });
                }}
                className="group relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 text-right transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-950/5 sm:p-6"
              >
                <span className="absolute -left-5 -top-7 h-24 w-24 rounded-full bg-blue-50 transition group-hover:scale-125 group-hover:bg-blue-100" />

                <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-blue-700">
                  {["⌘", "◉", "▦", "⌁", "◇"][index % 5]}
                </span>

                <span className="relative mt-5 block text-sm font-extrabold text-slate-900">
                  {category.name}
                </span>

                <span className="relative mt-2 block line-clamp-2 text-[10px] leading-5 text-slate-500">
                  {category.description || "مشاهده محصولات این دسته‌بندی"}
                </span>

                <span className="relative mt-4 inline-flex text-xs font-bold text-blue-700">
                  مشاهده محصولات
                  <span className="mr-2">←</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            در حال حاضر دسته‌بندی‌ای برای نمایش دریافت نشد.
          </div>
        )}
      </section>

      {/* Products */}

      <section id="products" className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold text-blue-700">
                OUR PRODUCTS
              </span>

              <h2 className="mt-2 text-2xl font-black text-slate-950">
                محصولات فروشگاه
              </h2>

              <p className="mt-2 text-xs leading-6 text-slate-500">
                اطلاعات محصولات و موجودی از سامانه فروشگاه دریافت می‌شود.
              </p>
            </div>

            <span className="rounded-full bg-blue-50 px-4 py-2 text-xs font-bold text-blue-700">
              {pagination.total.toLocaleString("fa-IR")} محصول
            </span>
          </div>

          <div className="mb-7 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCategoryChange("")}
              className={`rounded-full px-4 py-2.5 text-xs font-bold transition ${selectedCategory === ""
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                }`}
            >
              همه محصولات
            </button>

            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => handleCategoryChange(category.id)}
                className={`rounded-full px-4 py-2.5 text-xs font-bold transition ${selectedCategory === category.id
                    ? "bg-blue-700 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                  }`}
              >
                {category.name}
              </button>
            ))}
          </div>

          {search && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50 px-4 py-3">
              <span className="text-xs font-semibold text-blue-800">
                نتیجه جست‌وجو برای «{search}»
              </span>

              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearch("");

                  setPagination((current) => ({
                    ...current,
                    page: 1,
                  }));
                }}
                className="text-xs font-bold text-blue-700 underline"
              >
                پاک کردن جست‌وجو
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
              <p>{error}</p>

              <button
                type="button"
                onClick={() => void loadProducts()}
                className="mt-3 font-bold underline"
              >
                تلاش مجدد
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <div
                  key={index}
                  className="animate-pulse overflow-hidden rounded-3xl border border-slate-200 bg-white"
                >
                  <div className="aspect-square bg-slate-100" />

                  <div className="space-y-3 p-4">
                    <div className="h-3 w-1/3 rounded bg-slate-100" />
                    <div className="h-4 w-3/4 rounded bg-slate-100" />
                    <div className="h-5 w-1/2 rounded bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : !error && products.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-5 py-16 text-center">
              <span className="text-5xl text-slate-300">⌕</span>

              <h3 className="mt-4 font-extrabold text-slate-800">
                محصولی پیدا نشد
              </h3>

              <p className="mt-2 text-xs text-slate-500">
                عبارت جست‌وجو یا دسته‌بندی انتخاب‌شده را تغییر دهید.
              </p>

              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearch("");
                  setSelectedCategory("");

                  setPagination((current) => ({
                    ...current,
                    page: 1,
                  }));
                }}
                className="mt-5 rounded-xl bg-blue-700 px-5 py-3 text-xs font-bold text-white hover:bg-blue-800"
              >
                نمایش همه محصولات
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => changePage(pagination.page - 1)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:border-blue-400 disabled:opacity-40"
                  >
                    قبلی
                  </button>

                  <span className="text-xs font-semibold text-slate-500">
                    صفحه {pagination.page.toLocaleString("fa-IR")} از{" "}
                    {pagination.totalPages.toLocaleString("fa-IR")}
                  </span>

                  <button
                    type="button"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => changePage(pagination.page + 1)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:border-blue-400 disabled:opacity-40"
                  >
                    بعدی
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Featured Products */}

      {featuredProducts.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-6">
          <div className="mb-8 flex items-end justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold text-cyan-700">
                SELECTED PRODUCTS
              </span>

              <h2 className="mt-2 text-2xl font-black text-slate-950">
                نگاهی به محصولات منتخب
              </h2>

              <p className="mt-2 text-xs text-slate-500">
                تعدادی از محصولات دریافت‌شده از فهرست فروشگاه
              </p>
            </div>

            <a href="#products" className="text-xs font-bold text-blue-700">
              همه محصولات ←
            </a>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {featuredProducts.map((product) => (
              <ProductCard
                key={`featured-${product.id}`}
                product={product}
              />
            ))}
          </div>
        </section>
      )}

      {/* Services */}

      <section
        id="services"
        className="border-y border-slate-100 bg-white py-14"
      >
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="mb-9 text-center">
            <span className="text-xs font-extrabold text-blue-700">
              WHY IOTNEXT
            </span>

            <h2 className="mt-2 text-2xl font-black text-slate-950">
              تجربه خرید مطمئن‌تر
            </h2>

            <p className="mt-2 text-xs text-slate-500">
              همراهی در مسیر انتخاب و تهیه تجهیزات الکترونیکی
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {services.map((service) => (
              <div
                key={service.title}
                className="rounded-3xl border border-slate-100 bg-slate-50 p-5 text-center transition hover:border-blue-100 hover:bg-blue-50/50"
              >
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-2xl font-black text-blue-700 shadow-sm">
                  {service.icon}
                </span>

                <h3 className="mt-4 text-sm font-extrabold text-slate-900">
                  {service.title}
                </h3>

                <p className="mt-2 text-[10px] leading-6 text-slate-500">
                  {service.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Magazine */}

      <section
        id="magazine"
        className="mx-auto max-w-7xl px-4 py-16 lg:px-6"
      >
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-xs font-extrabold text-blue-700">
              IOTNEXT MAGAZINE
            </span>

            <h2 className="mt-2 text-2xl font-black text-slate-950">
              مجله و دانش الکترونیک
            </h2>

            <p className="mt-2 text-xs leading-6 text-slate-500">
              ایده بگیر، یاد بگیر و پروژه‌های هوشمندانه‌تری بساز.
            </p>
          </div>

          <span className="rounded-full border border-slate-200 px-4 py-2 text-[10px] font-bold text-slate-500">
            محتوای آموزشی
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {magazineItems.map((item) => (
            <article
              key={item.number}
              className="group overflow-hidden rounded-3xl border border-slate-200 bg-white transition hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/5"
            >
              <div className="relative flex h-36 items-center justify-between overflow-hidden bg-gradient-to-br from-[#0b1b38] to-blue-800 p-6">
                <span className="absolute -left-6 -top-10 h-40 w-40 rounded-full border border-white/10" />

                <span className="absolute -left-1 top-5 h-24 w-24 rounded-full border border-white/10" />

                <span className="relative text-5xl font-black text-white/20">
                  {item.number}
                </span>

                <span className="relative rounded-full border border-white/20 bg-white/10 px-3 py-2 text-[10px] font-bold text-cyan-100">
                  {item.category}
                </span>
              </div>

              <div className="p-6">
                <span className="text-[10px] font-bold text-blue-700">
                  {item.tag}
                </span>

                <h3 className="mt-3 text-base font-extrabold leading-7 text-slate-900">
                  {item.title}
                </h3>

                <p className="mt-3 text-xs leading-7 text-slate-500">
                  {item.description}
                </p>

                <span className="mt-5 inline-flex text-xs font-bold text-slate-400">
                  به‌زودی در مجله IOTNEXT
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Call To Action */}

      <section className="mx-4 mb-16 overflow-hidden rounded-[2rem] bg-gradient-to-l from-blue-800 via-blue-700 to-cyan-700 sm:mx-auto sm:max-w-7xl">
        <div className="flex flex-col items-start justify-between gap-6 px-6 py-10 sm:flex-row sm:items-center sm:px-10 sm:py-12">
          <div>
            <span className="text-xs font-bold text-blue-100">
              BUILD YOUR NEXT IDEA
            </span>

            <h2 className="mt-3 text-xl font-black leading-8 text-white sm:text-2xl">
              پروژه بعدی خود را با قطعات مناسب شروع کنید
            </h2>

            <p className="mt-2 text-xs leading-6 text-blue-100">
              محصولات فروشگاه را بررسی کنید و قطعه موردنیازتان را پیدا کنید.
            </p>
          </div>

          <a
            href="#products"
            className="shrink-0 rounded-xl bg-white px-6 py-3.5 text-xs font-extrabold text-blue-800 transition hover:bg-blue-50"
          >
            مشاهده محصولات
            <span className="mr-2">←</span>
          </a>
        </div>
      </section>

      {/* Footer */}

      <footer className="bg-[#071326] text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4 lg:px-6">
          <div>
            <Link
              href="/"
              aria-label="صفحه اصلی IOTNEXT"
              className="mb-5 flex w-fit items-center justify-start"
            >
              <Image
                src="/iotnext-logo-white.png"
                alt="لوگوی رسمی IOTNEXT"
                width={220}
                height={80}
                unoptimized
                className="h-10 w-auto max-w-[180px] object-contain object-right sm:h-11 sm:max-w-[195px]"
              />
            </Link>

            <p className="mt-5 text-xs leading-8 text-slate-400">
              فروشگاه تخصصی قطعات الکترونیک، بردهای توسعه، سنسورها و تجهیزات
              اینترنت اشیا. همراه شما در مسیر ساخت ایده‌های هوشمند.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-extrabold text-white">
              دسترسی سریع
            </h3>

            <div className="mt-5 flex flex-col gap-4 text-xs text-slate-400">
              <Link href="/" className="transition hover:text-cyan-300">
                صفحه اصلی
              </Link>

              <a href="#products" className="transition hover:text-cyan-300">
                محصولات
              </a>

              <a
                href="#categories"
                className="transition hover:text-cyan-300"
              >
                دسته‌بندی‌ها
              </a>

              <Link
                href="/cart"
                className="transition hover:text-cyan-300"
              >
                سبد خرید
              </Link>

              <Link
                href={accountHref}
                className="transition hover:text-cyan-300"
              >
                {user ? "حساب کاربری" : "ورود / ثبت‌نام"}
              </Link>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-extrabold text-white">
              ارتباط با ما
            </h3>

            <div className="mt-5 space-y-4 text-xs leading-6 text-slate-400">
              <p>تلفن: اطلاعات تماس فروشگاه ثبت نشده است.</p>

              <p>آدرس: نشانی فروشگاه تکمیل نشده است.</p>

              <p className="pt-2">شبکه‌های اجتماعی:</p>

              <div className="flex gap-3">
                <span className="rounded-xl border border-white/10 px-4 py-2">
                  Instagram
                </span>

                <span className="rounded-xl border border-white/10 px-4 py-2">
                  Telegram
                </span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-extrabold text-white">
              اعتماد و پرداخت
            </h3>

            <p className="mt-4 text-xs leading-6 text-slate-400">
              جایگاه نمایش نمادهای رسمی فروشگاه
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="flex min-h-24 flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/5 p-3 text-center">
                <span className="text-2xl text-slate-500">◇</span>

                <span className="mt-2 text-[10px] text-slate-400">
                  نماد اعتماد
                </span>
              </div>

              <div className="flex min-h-24 flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/5 p-3 text-center">
                <span className="text-2xl text-slate-500">▣</span>

                <span className="mt-2 text-[10px] text-slate-400">
                  نماد پرداخت
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-center text-[10px] text-slate-500 sm:flex-row sm:text-right lg:px-6">
            <span>
              تمامی حقوق این وب‌سایت برای IOTNEXT محفوظ است.
            </span>

            <span dir="ltr">
              © {new Date().getFullYear()} IOTNEXTSTORE
            </span>
          </div>
        </div>
      </footer>
    </main>
  );
}