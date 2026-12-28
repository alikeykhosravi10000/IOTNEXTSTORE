
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminUsersManager from "./admin-users-manager";

type Role = string | { code?: string; name?: string };

type Profile = {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  roles?: Role[];
};

const sections = [
  {
    title: "مدیریت محصولات",
    description: "محصولات، دسته‌بندی‌ها و برندها",
    roles: ["SUPER_ADMIN", "PRODUCT_MANAGER"],
    href: "/admin/products",
  },
  {
    title: "مدیریت سفارش‌ها",
    description: "سفارش‌ها، مشتریان و ارسال",
    roles: ["SUPER_ADMIN", "ORDER_MANAGER"],
    href: "/admin/orders",
  },
  {
    title: "مدیریت انبار",
    description: "موجودی کالا و گردش انبار",
    roles: ["SUPER_ADMIN", "WAREHOUSE_MANAGER"],
    href: "/admin/warehouse",
  },
  {
    title: "مدیریت مدیران",
    description: "حساب‌ها و سطح دسترسی مدیران",
    roles: ["SUPER_ADMIN"],
  },
];

function roleCode(role: Role): string {
  return typeof role === "string" ? role : role.code ?? "";
}

const roleNames: Record<string, string> = {
  SUPER_ADMIN: "مدیر اصلی",
  PRODUCT_MANAGER: "مدیر محصولات",
  ORDER_MANAGER: "مدیر سفارشات",
  WAREHOUSE_MANAGER: "مدیر انبار",
};

export default function AdminDashboard() {
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
          router.replace("/admin/login");
          return;
        }

        if (!response.ok) {
          throw new Error(
            typeof data.message === "string"
              ? data.message
              : "دریافت اطلاعات حساب ناموفق بود",
          );
        }

        if (active) {
          setProfile(data as Profile);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "خطای نامشخص",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/admin/login");
    router.refresh();
  }

  if (loading) {
    return (
      <main
        dir="rtl"
        className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200"
      >
        در حال بررسی نشست مدیریتی...
      </main>
    );
  }

  if (error) {
    return (
      <main
        dir="rtl"
        className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-center text-red-300"
      >
        <div>
          <p>{error}</p>
          <button
            onClick={() => router.refresh()}
            className="mt-4 rounded-lg bg-cyan-400 px-4 py-2 font-bold text-slate-950"
          >
            تلاش مجدد
          </button>
        </div>
      </main>
    );
  }

  if (!profile) return null;

  const roles = (profile.roles ?? []).map(roleCode);
  const isSuperAdmin = roles.includes("SUPER_ADMIN");

  const visibleSections = sections.filter(
    (section) =>
      section.title !== "مدیریت مدیران" &&
      section.roles.some((role) => roles.includes(role)),
  );

  const fullName = [
    profile.firstName,
    profile.lastName,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 text-slate-100"
    >
      <header className="border-b border-slate-800 bg-slate-900/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5">
          <div>
            <p className="text-sm font-bold tracking-wide text-cyan-400">
              IOTNEXTSTORE
            </p>
            <h1 className="mt-1 text-xl font-bold">
              پنل مدیریت
            </h1>
          </div>

          <button
            onClick={logout}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm transition hover:border-red-400 hover:text-red-300"
          >
            خروج از حساب
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-10">
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <p className="text-sm text-slate-400">
            خوش آمدید
          </p>

          <h2 className="mt-2 text-2xl font-bold">
            {fullName || profile.email}
          </h2>

          <p
            className="mt-1 text-sm text-slate-400"
            dir="ltr"
          >
            {profile.email}
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {roles.map((role) => (
              <span
                key={role}
                className="rounded-full border border-cyan-900 bg-cyan-950/50 px-3 py-1 text-xs text-cyan-300"
              >
                {roleNames[role] ?? role}
              </span>
            ))}
          </div>
        </section>

        <div className="mb-5 mt-10">
          <h2 className="text-xl font-bold">
            بخش‌های مدیریتی
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            {isSuperAdmin
              ? "دسترسی مدیر اصلی"
              : "بخش‌های قابل دسترس بر اساس نقش شما"}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {visibleSections.map((section) => (
            <div key={section.title}>
              {section.href ? (
                <button
                  type="button"
                  onClick={() => router.push(section.href!)}
                  className="w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 text-right transition hover:border-cyan-500 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                >
                  <h3 className="text-lg font-bold">
                    {section.title}
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    {section.description}
                  </p>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-sm">
                    <span className="text-cyan-400">
                      ورود به مدیریت محصولات
                    </span>
                    <span className="text-cyan-400">
                      ←
                    </span>
                  </div>
                </button>
              ) : (
                <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                  <h3 className="text-lg font-bold">
                    {section.title}
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    {section.description}
                  </p>

                  <div className="mt-5 border-t border-slate-800 pt-4 text-xs text-amber-300">
                    زیرساخت دسترسی آماده است؛ عملیات این بخش در مراحل بعدی پیاده‌سازی می‌شود.
                  </div>
                </section>
              )}
            </div>
          ))}
        </div>

        {isSuperAdmin && <AdminUsersManager />}
      </div>
    </main>
  );
}