"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type WarehouseDashboard = {
  warehouseCount: number;
  activeWarehouseCount: number;
  inventoryItemCount: number;
  totalQuantityOnHand: number;
  totalQuantityReserved: number;
  totalAvailable: number;
  lowStockCount: number;
  outOfStockCount: number;
  movementCount: number;
};

const initialDashboard: WarehouseDashboard = {
  warehouseCount: 0,
  activeWarehouseCount: 0,
  inventoryItemCount: 0,
  totalQuantityOnHand: 0,
  totalQuantityReserved: 0,
  totalAvailable: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
  movementCount: 0,
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("fa-IR").format(value ?? 0);
}

function StatCard({
  title,
  value,
  description,
  icon,
  color,
}: {
  title: string;
  value: number;
  description: string;
  icon: string;
  color: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-400">{title}</p>
          <p className="mt-3 text-3xl font-black text-white">
            {formatNumber(value)}
          </p>
        </div>

        <div
          className={`flex h-12 w-12 items-center justify-center rounded-xl text-2xl ${color}`}
        >
          {icon}
        </div>
      </div>

      <p className="mt-4 text-xs text-slate-500">{description}</p>
    </div>
  );
}

const quickLinks = [
  {
    title: "مدیریت انبارها",
    description: "ایجاد، مشاهده و مدیریت انبارها",
    href: "/admin/warehouse/warehouses",
    icon: "🏢",
  },
  {
    title: "موجودی کالاها",
    description: "مشاهده موجودی و اصلاح نقطه سفارش",
    href: "/admin/warehouse/inventory",
    icon: "📦",
  },
  {
    title: "ورود کالا",
    description: "ثبت ورود موجودی به انبار",
    href: "/admin/warehouse/operations/stock-in",
    icon: "📥",
  },
  {
    title: "خروج کالا",
    description: "ثبت خروج کالا از انبار",
    href: "/admin/warehouse/operations/stock-out",
    icon: "📤",
  },
  {
    title: "انتقال بین انبارها",
    description: "انتقال موجودی میان دو انبار",
    href: "/admin/warehouse/operations/transfer",
    icon: "🔁",
  },
  {
    title: "گردش کالا",
    description: "مشاهده سوابق ورود، خروج و انتقال",
    href: "/admin/warehouse/movements",
    icon: "📋",
  },
];

export default function WarehouseDashboardPage() {
  const [dashboard, setDashboard] =
    useState<WarehouseDashboard>(initialDashboard);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchDashboard = useCallback(async (): Promise<WarehouseDashboard> => {
    const response = await fetch("/api/admin/warehouse/dashboard", {
      method: "GET",
      cache: "no-store",
    });

    const data: unknown = await response.json();

    if (!response.ok) {
      const message =
        data &&
        typeof data === "object" &&
        "message" in data &&
        typeof data.message === "string"
          ? data.message
          : "دریافت اطلاعات داشبورد ناموفق بود.";

      throw new Error(message);
    }

    if (!data || typeof data !== "object") {
      throw new Error("ساختار اطلاعات دریافتی معتبر نیست.");
    }

    return {
      ...initialDashboard,
      ...(data as Partial<WarehouseDashboard>),
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const result = await fetchDashboard();

        if (!active) return;

        setDashboard(result);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "خطا در ارتباط با سرور.",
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
  }, [fetchDashboard, refreshKey]);

  const refreshDashboard = () => {
    setRefreshKey((current) => current + 1);
  };

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-cyan-400">
              <span>مدیریت سیستم</span>
              <span className="text-slate-600">/</span>
              <span>انبار</span>
            </div>

            <h1 className="text-2xl font-black sm:text-3xl">
              داشبورد مدیریت انبار
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              نمای کلی وضعیت انبارها، موجودی و گردش کالا
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/admin/orders"
              className="rounded-xl border border-slate-700 px-4 py-3 text-sm text-slate-300 transition hover:border-cyan-500 hover:text-white"
            >
              مدیریت سفارش‌ها
            </Link>

            <button
              type="button"
              onClick={refreshDashboard}
              disabled={loading}
              className="rounded-xl bg-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              {loading ? "در حال دریافت..." : "بروزرسانی آمار"}
            </button>
          </div>
        </header>

        {error && (
          <div className="mb-6 flex flex-col justify-between gap-3 rounded-2xl border border-red-900 bg-red-950/40 p-4 sm:flex-row sm:items-center">
            <p className="text-sm text-red-300">{error}</p>

            <button
              type="button"
              onClick={refreshDashboard}
              className="rounded-lg border border-red-800 px-4 py-2 text-sm text-red-200 hover:bg-red-900/40"
            >
              تلاش مجدد
            </button>
          </div>
        )}

        <section className="mb-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold">آمار کلی انبار</h2>
            {loading && (
              <span className="text-xs text-cyan-400">
                در حال بارگذاری...
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="تعداد کل انبارها"
              value={dashboard.warehouseCount}
              description={`${formatNumber(dashboard.activeWarehouseCount)} انبار فعال`}
              icon="🏢"
              color="bg-blue-500/15"
            />

            <StatCard
              title="اقلام موجودی"
              value={dashboard.inventoryItemCount}
              description="تعداد ردیف‌های ثبت‌شده موجودی"
              icon="📦"
              color="bg-cyan-500/15"
            />

            <StatCard
              title="موجودی فیزیکی"
              value={dashboard.totalQuantityOnHand}
              description="مجموع تعداد کالاهای موجود در انبارها"
              icon="🗃️"
              color="bg-indigo-500/15"
            />

            <StatCard
              title="موجودی قابل استفاده"
              value={dashboard.totalAvailable}
              description="موجودی پس از کسر کالاهای رزروشده"
              icon="✅"
              color="bg-emerald-500/15"
            />

            <StatCard
              title="موجودی رزروشده"
              value={dashboard.totalQuantityReserved}
              description="تعداد کالاهای رزروشده"
              icon="🔒"
              color="bg-violet-500/15"
            />

            <StatCard
              title="کالاهای کم‌موجود"
              value={dashboard.lowStockCount}
              description="اقلام نیازمند بررسی و تأمین"
              icon="⚠️"
              color="bg-amber-500/15"
            />

            <StatCard
              title="کالاهای ناموجود"
              value={dashboard.outOfStockCount}
              description="اقلام بدون موجودی قابل استفاده"
              icon="🚫"
              color="bg-red-500/15"
            />

            <StatCard
              title="تعداد گردش کالا"
              value={dashboard.movementCount}
              description="تعداد سوابق ثبت‌شده گردش موجودی"
              icon="🔄"
              color="bg-sky-500/15"
            />
          </div>
        </section>

        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold">دسترسی سریع</h2>
            <p className="mt-1 text-sm text-slate-400">
              عملیات و بخش‌های اصلی مدیریت انبار
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {quickLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-2xl border border-slate-800 bg-slate-900 p-5 transition hover:-translate-y-1 hover:border-cyan-500/60 hover:bg-slate-900/80"
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-3xl">{item.icon}</span>
                  <span className="text-slate-600 transition group-hover:translate-x-[-4px] group-hover:text-cyan-400">
                    ←
                  </span>
                </div>

                <h3 className="font-bold text-white transition group-hover:text-cyan-400">
                  {item.title}
                </h3>

                <p className="mt-2 text-sm leading-6 text-slate-400">
                  {item.description}
                </p>
              </Link>
            ))}
          </div>
        </section>

        <footer className="mt-10 border-t border-slate-800 pt-5 text-center text-xs text-slate-600">
          IOTNEXTSTORE - Warehouse Management
        </footer>
      </div>
    </main>
  );
}