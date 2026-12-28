"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

type CustomerProfile = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  roles: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readProfile(value: unknown): CustomerProfile | null {
  if (!isRecord(value)) return null;

  const candidates = [
    value.user,
    value.data,
    isRecord(value.data) ? value.data.user : undefined,
    value.profile,
  ];

  const source = candidates.find(isRecord) ?? value;

  if (!isRecord(source)) return null;

  const id = source.id;
  if (typeof id !== "string") return null;

  return {
    id,
    firstName:
      typeof source.firstName === "string" ? source.firstName : null,
    lastName:
      typeof source.lastName === "string" ? source.lastName : null,
    email: typeof source.email === "string" ? source.email : null,
    phone: typeof source.phone === "string" ? source.phone : null,
    roles: Array.isArray(source.roles)
      ? source.roles.filter(
        (role): role is string => typeof role === "string",
      )
      : [],
  };
}

export default function AccountPage() {
  const router = useRouter();
  const { logout } = useAuth();

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  // دریافت و اعتبارسنجی اطلاعات حساب
  const fetchProfile = useCallback(async (): Promise<CustomerProfile | null> => {
    const response = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });

    if (response.status === 401 || response.status === 403) {
      return null;
    }

    const result: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error("دریافت اطلاعات حساب کاربری امکان‌پذیر نیست.");
    }

    const customer = readProfile(result);

    if (!customer) {
      throw new Error("ساختار اطلاعات دریافتی از سرور معتبر نیست.");
    }

    if (!customer.roles.includes("CUSTOMER")) {
      return null;
    }

    return customer;
  }, []);

  // بارگذاری اولیه اطلاعات حساب
  useEffect(() => {
    let active = true;

    const initialize = async () => {
      try {
        const customer = await fetchProfile();

        if (!active) return;

        if (!customer) {
          router.replace("/login");
          return;
        }

        setError("");
        setProfile(customer);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "خطا در دریافت اطلاعات حساب کاربری",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void initialize();

    return () => {
      active = false;
    };
  }, [fetchProfile, router]);

  // تلاش مجدد برای دریافت اطلاعات حساب
  const handleRetry = async () => {
    setLoading(true);
    setError("");

    try {
      const customer = await fetchProfile();

      if (!customer) {
        router.replace("/login");
        return;
      }

      setProfile(customer);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطا در دریافت اطلاعات حساب کاربری",
      );
    } finally {
      setLoading(false);
    }
  };

  // خروج یکپارچه از طریق AuthProvider
  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);
    setError("");

    try {
      await logout();
      router.replace("/login");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خروج از حساب کاربری ناموفق بود. دوباره تلاش کنید.",
      );
    } finally {
      setLoggingOut(false);
    }
  };

  const fullName = [profile?.firstName, profile?.lastName]
    .filter(Boolean)
    .join(" ");

  if (loading) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-gray-50 px-4 py-12"
      >
        <div className="mx-auto max-w-4xl rounded-2xl bg-white p-8 text-center shadow-sm">
          در حال دریافت اطلاعات حساب کاربری...
        </div>
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-gray-50 px-4 py-12"
      >
        <div className="mx-auto max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm">
          <h1 className="mb-4 text-xl font-bold text-gray-900">
            خطا در حساب کاربری
          </h1>

          <p className="mb-6 text-sm text-red-600">
            {error || "اطلاعات حساب کاربری در دسترس نیست."}
          </p>

          <button
            type="button"
            onClick={() => void handleRetry()}
            className="rounded-xl bg-blue-600 px-6 py-3 text-white hover:bg-blue-700"
          >
            تلاش مجدد
          </button>
        </div>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-gray-50 px-4 py-8"
    >
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              حساب کاربری من
            </h1>
            <p className="mt-2 text-sm text-gray-500">
              به حساب کاربری IOTNEXTSTORE خوش آمدید.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="rounded-xl border border-red-200 px-5 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {loggingOut ? "در حال خروج..." : "خروج از حساب"}
          </button>
        </header>

        <section className="mb-6 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="mb-6 text-lg font-bold text-gray-900">
            اطلاعات شخصی
          </h2>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-sm text-gray-500">
                نام و نام خانوادگی
              </p>
              <p className="font-medium text-gray-900">
                {fullName || "ثبت نشده"}
              </p>
            </div>

            <div>
              <p className="mb-1 text-sm text-gray-500">
                شماره موبایل
              </p>
              <p className="font-medium text-gray-900">
                {profile.phone || "ثبت نشده"}
              </p>
            </div>

            <div>
              <p className="mb-1 text-sm text-gray-500">ایمیل</p>
              <p className="font-medium text-gray-900">
                {profile.email || "ثبت نشده"}
              </p>
            </div>

            <div>
              <p className="mb-1 text-sm text-gray-500">نوع حساب</p>
              <p className="font-medium text-gray-900">مشتری</p>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <Link
            href="/account/orders"
            className="group rounded-2xl border border-gray-100 bg-white p-6 shadow-sm transition hover:border-blue-200 hover:shadow-md"
          >
            <h2 className="mb-2 text-lg font-bold text-gray-900 group-hover:text-blue-600">
              سفارش‌های من
            </h2>
            <p className="text-sm text-gray-500">
              مشاهده سفارش‌ها، وضعیت و جزئیات آن‌ها
            </p>
            <span className="mt-5 inline-block text-sm font-medium text-blue-600">
              مشاهده سفارش‌ها ←
            </span>
          </Link>

          <Link
            href="/"
            className="group rounded-2xl border border-gray-100 bg-white p-6 shadow-sm transition hover:border-blue-200 hover:shadow-md"
          >
            <h2 className="mb-2 text-lg font-bold text-gray-900 group-hover:text-blue-600">
              بازگشت به فروشگاه
            </h2>
            <p className="text-sm text-gray-500">
              مشاهده محصولات و ادامه خرید
            </p>
            <span className="mt-5 inline-block text-sm font-medium text-blue-600">
              ورود به فروشگاه ←
            </span>
          </Link>
        </section>
      </div>
    </main>
  );
}