"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

type LoginMode = "password" | "otp";

export default function CustomerLoginPage() {
  const router = useRouter();

  const {
    user,
    loading: authLoading,
    refreshAuth,
  } = useAuth();

  useEffect(() => {
    if (!authLoading && user) {
      router.replace("/account");
    }
  }, [authLoading, user, router]);

  const [mode, setMode] = useState<LoginMode>("password");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");

  const [otpSent, setOtpSent] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (countdown <= 0) return;

    const timer = window.setTimeout(() => {
      setCountdown((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [countdown]);

  function normalizeDigits(value: string) {
    return value
      .replace(/[۰-۹]/g, (digit) =>
        String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)),
      )
      .replace(/[٠-٩]/g, (digit) =>
        String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)),
      );
  }

  function normalizePhone(value: string) {
    let result = normalizeDigits(value).replace(/[\s()-]/g, "");

    if (result.startsWith("+98")) {
      result = `0${result.slice(3)}`;
    } else if (result.startsWith("0098")) {
      result = `0${result.slice(4)}`;
    } else if (result.startsWith("98")) {
      result = `0${result.slice(2)}`;
    }

    return result;
  }

  function validatePhone() {
    const normalized = normalizePhone(phone);

    if (!/^09\d{9}$/.test(normalized)) {
      setError("شماره موبایل معتبر وارد کنید.");
      return null;
    }

    return normalized;
  }

  async function getResponseMessage(response: Response) {
    const data = await response.json().catch(() => ({}));

    if (typeof data.message === "string") {
      return data.message;
    }

    if (Array.isArray(data.message)) {
      return data.message.join("، ");
    }

    return "عملیات انجام نشد. دوباره تلاش کنید.";
  }

  async function handlePasswordLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    const normalizedPhone = validatePhone();

    if (!normalizedPhone) return;

    if (!password) {
      setError("رمز عبور را وارد کنید.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/customer/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          password,
        }),
        cache: "no-store",
      });

      if (!response.ok) {
        setError(await getResponseMessage(response));
        return;
      }

      await refreshAuth();
      router.replace("/account");
      router.refresh();
    } catch {
      setError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }

  async function requestOtp() {
    setError("");
    setSuccess("");

    const normalizedPhone = validatePhone();

    if (!normalizedPhone) return;

    setLoading(true);

    try {
      const response = await fetch("/api/auth/customer/otp/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          purpose: "LOGIN",
        }),
        cache: "no-store",
      });

      if (!response.ok) {
        setError(await getResponseMessage(response));
        return;
      }

      setOtpSent(true);
      setCountdown(60);
      setSuccess("در صورت وجود حساب فعال، کد ورود برای شما ارسال می‌شود.");
    } catch {
      setError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    const normalizedPhone = validatePhone();

    if (!normalizedPhone) return;

    const normalizedCode = normalizeDigits(code);

    if (!/^\d{6}$/.test(normalizedCode)) {
      setError("کد تأیید باید شش رقم باشد.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/customer/otp/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          code: normalizedCode,
          purpose: "LOGIN",
        }),
        cache: "no-store",
      });

      if (!response.ok) {
        setError(await getResponseMessage(response));
        return;
      }

      await refreshAuth();
      router.replace("/account");
      router.refresh();
    } catch {
      setError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode: LoginMode) {
    setMode(nextMode);
    setError("");
    setSuccess("");
    setCode("");
    setOtpSent(false);
    setCountdown(0);
  }

  // جلوگیری از نمایش فرم تا پایان بررسی وضعیت ورود
  if (authLoading || user) {
    return (
      <main
        dir="rtl"
        className="flex min-h-screen items-center justify-center bg-[#07152d] px-4"
      >
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-cyan-400" />
          <p className="mt-5 text-sm font-bold text-white">
            در حال بررسی وضعیت حساب کاربری...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07152d] px-4 py-10"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_10%_15%,rgba(37,99,235,0.28),transparent_40%),radial-gradient(ellipse_at_90%_85%,rgba(6,182,212,0.18),transparent_35%)]" />

      <div className="pointer-events-none absolute -right-32 top-10 h-80 w-80 rounded-full border border-blue-300/10" />
      <div className="pointer-events-none absolute -right-20 top-20 h-56 w-56 rounded-full border border-blue-300/10" />
      <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full border border-cyan-300/10" />

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-white shadow-2xl shadow-black/30 md:grid-cols-2">
        {/* بخش معرفی */}

        <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-blue-800 via-[#102b55] to-[#07152d] p-10 text-white md:flex">
          <div className="absolute -left-20 top-20 h-64 w-64 rounded-full border border-white/10" />
          <div className="absolute -left-10 top-32 h-44 w-44 rounded-full border border-white/10" />

          <Link href="/" className="relative flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400 text-2xl font-black text-slate-950">
              I
            </span>

            <span>
              <span className="block text-xl font-black tracking-wide">
                IOTNEXT
              </span>
              <span className="text-[9px] tracking-[0.2em] text-blue-200">
                ELECTRONICS STORE
              </span>
            </span>
          </Link>

          <div className="relative py-12">
            <span className="inline-flex rounded-full border border-cyan-300/20 bg-cyan-300/10 px-4 py-2 text-xs font-bold text-cyan-200">
              حساب کاربری مشتریان
            </span>

            <h1 className="mt-7 text-3xl font-black leading-[1.9]">
              به دنیای
              <span className="text-cyan-300"> IOTNEXT </span>
              خوش آمدید
            </h1>

            <p className="mt-5 text-sm leading-8 text-blue-100/80">
              وارد حساب کاربری خود شوید و سفارش‌ها، اطلاعات حساب و خریدهای
              خود را مدیریت کنید.
            </p>

            <div className="mt-9 space-y-4">
              {[
                "پیگیری سفارش‌های ثبت‌شده",
                "مدیریت اطلاعات حساب کاربری",
                "خرید آسان قطعات الکترونیکی",
              ].map((item) => (
                <div key={item} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-300/15 text-sm text-cyan-200">
                    ✓
                  </span>
                  <span className="text-xs font-medium text-blue-100">
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="relative text-[10px] text-blue-200/60">
            © {new Date().getFullYear()} IOTNEXTSTORE
          </p>
        </section>

        {/* فرم ورود */}

        <section className="flex flex-col justify-center px-6 py-10 sm:px-10 md:px-12">
          <div className="mb-8 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2 md:hidden">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-xl font-black text-white">
                I
              </span>
              <span className="font-black text-slate-900">IOTNEXT</span>
            </Link>

            <Link
              href="/"
              className="text-xs font-bold text-slate-400 transition hover:text-blue-700"
            >
              بازگشت به فروشگاه ←
            </Link>
          </div>

          <div>
            <span className="text-xs font-bold text-blue-700">
              CUSTOMER ACCOUNT
            </span>

            <h2 className="mt-3 text-2xl font-black text-slate-900">
              ورود به حساب کاربری
            </h2>

            <p className="mt-3 text-xs leading-6 text-slate-500">
              برای ادامه، شماره موبایل خود را وارد کنید.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => changeMode("password")}
              className={`rounded-lg py-3 text-xs font-bold transition ${
                mode === "password"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              ورود با رمز عبور
            </button>

            <button
              type="button"
              onClick={() => changeMode("otp")}
              className={`rounded-lg py-3 text-xs font-bold transition ${
                mode === "otp"
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              ورود با پیامک
            </button>
          </div>

          {mode === "password" ? (
            <form onSubmit={handlePasswordLogin} className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="phone"
                  className="mb-2 block text-xs font-bold text-slate-700"
                >
                  شماره موبایل
                </label>

                <input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  required
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="09123456789"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-left text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-50"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="password"
                    className="text-xs font-bold text-slate-700"
                  >
                    رمز عبور
                  </label>

                  <Link
                    href="/forgot-password"
                    className="text-[11px] font-bold text-blue-700 hover:text-blue-900"
                  >
                    فراموشی رمز عبور؟
                  </Link>
                </div>

                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="رمز عبور خود را وارد کنید"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-right text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-50"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-6 text-red-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-blue-700 px-4 py-4 text-sm font-extrabold text-white shadow-lg shadow-blue-700/15 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "در حال بررسی..." : "ورود به حساب کاربری"}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="otp-phone"
                  className="mb-2 block text-xs font-bold text-slate-700"
                >
                  شماره موبایل
                </label>

                <input
                  id="otp-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  required
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    setOtpSent(false);
                    setCode("");
                    setCountdown(0);
                    setError("");
                    setSuccess("");
                  }}
                  placeholder="09123456789"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-left text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-50"
                />
              </div>

              {!otpSent ? (
                <button
                  type="button"
                  onClick={requestOtp}
                  disabled={loading}
                  className="w-full rounded-xl bg-blue-700 px-4 py-4 text-sm font-extrabold text-white transition hover:bg-blue-800 disabled:opacity-50"
                >
                  {loading ? "در حال ارسال..." : "دریافت کد ورود پیامکی"}
                </button>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="otp-code"
                      className="mb-2 block text-xs font-bold text-slate-700"
                    >
                      کد تأیید پیامک‌شده
                    </label>

                    <input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      maxLength={6}
                      required
                      value={code}
                      onChange={(event) =>
                        setCode(
                          normalizeDigits(event.target.value)
                            .replace(/\D/g, "")
                            .slice(0, 6),
                        )
                      }
                      placeholder="------"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-center text-xl font-black tracking-[0.5em] text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-50"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-blue-700 px-4 py-4 text-sm font-extrabold text-white transition hover:bg-blue-800 disabled:opacity-50"
                  >
                    {loading ? "در حال بررسی..." : "تأیید کد و ورود"}
                  </button>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={requestOtp}
                      disabled={loading || countdown > 0}
                      className="text-xs font-bold text-blue-700 transition hover:text-blue-900 disabled:cursor-not-allowed disabled:text-slate-400"
                    >
                      {countdown > 0
                        ? `ارسال مجدد کد تا ${countdown} ثانیه`
                        : "ارسال مجدد کد تأیید"}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {success && (
            <p
              role="status"
              className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-6 text-emerald-700"
            >
              {success}
            </p>
          )}

          {error && mode === "otp" && (
            <p
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-6 text-red-700"
            >
              {error}
            </p>
          )}

          <div className="mt-8 border-t border-slate-100 pt-6 text-center">
            <p className="text-xs text-slate-500">
              هنوز حساب کاربری ندارید؟
            </p>

            <Link
              href="/register"
              className="mt-3 inline-flex font-extrabold text-blue-700 transition hover:text-blue-900"
            >
              ایجاد حساب کاربری جدید
              <span className="mr-2">←</span>
            </Link>
          </div>

          <p className="mt-8 text-center text-[10px] leading-6 text-slate-400">
            با ورود به فروشگاه، استفاده از خدمات IOTNEXT را می‌پذیرید.
          </p>
        </section>
      </div>
    </main>
  );
}