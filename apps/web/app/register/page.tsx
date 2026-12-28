
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type ApiResponse = {
  message?: string | string[];
  success?: boolean;
};

export default function RegisterPage() {
  const router = useRouter();

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [codeSent, setCodeSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function sendOtp() {
    setError("");
    setSuccess("");

    const normalizedPhone = phone.trim();

    if (!/^09\d{9}$/.test(normalizedPhone)) {
      setError("شماره موبایل معتبر وارد کنید.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/customer/otp/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          purpose: "REGISTER",
        }),
      });

      const data: ApiResponse = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join("، ")
            : data.message || "ارسال کد تأیید ناموفق بود."
        );
      }

      setCodeSent(true);
      setSuccess("کد تأیید پیامکی برای شما ارسال شد.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطا در ارتباط با سرور."
      );
    } finally {
      setLoading(false);
    }
  }

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!/^09\d{9}$/.test(phone.trim())) {
      setError("شماره موبایل معتبر وارد کنید.");
      return;
    }

    if (!/^\d{6}$/.test(code)) {
      setError("کد تأیید باید ۶ رقم باشد.");
      return;
    }

    if (!firstName.trim() || !lastName.trim()) {
      setError("نام و نام خانوادگی را وارد کنید.");
      return;
    }

    if (password.length < 8) {
      setError("رمز عبور باید حداقل ۸ کاراکتر باشد.");
      return;
    }

    if (password !== confirmPassword) {
      setError("تکرار رمز عبور با رمز عبور مطابقت ندارد.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/customer/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: phone.trim(),
          code,
          password,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
        }),
      });

      const data: ApiResponse = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join("، ")
            : data.message || "ثبت‌نام انجام نشد."
        );
      }

      setSuccess("ثبت‌نام با موفقیت انجام شد. در حال انتقال...");

      router.replace("/account");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطا در ارتباط با سرور."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-50 px-4 py-10 sm:py-16"
    >
      <div className="mx-auto max-w-md">
        <div className="mb-8 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-3xl font-black tracking-tight text-blue-700"
          >
            IOTNEXT
          </Link>

          <h1 className="mt-5 text-2xl font-extrabold text-slate-900">
            ایجاد حساب کاربری
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            برای ثبت‌نام، اطلاعات خود را وارد کنید.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm leading-6 text-green-700"
            >
              {success}
            </div>
          )}

          <form onSubmit={register} className="space-y-5">
            <div>
              <label
                htmlFor="phone"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                شماره موبایل
              </label>

              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                dir="ltr"
                placeholder="09123456789"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setCodeSent(false);
                  setCode("");
                  setError("");
                  setSuccess("");
                }}
                disabled={loading || codeSent}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-left outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-100"
                required
              />

              {!codeSent ? (
                <button
                  type="button"
                  onClick={sendOtp}
                  disabled={loading}
                  className="mt-3 w-full rounded-xl bg-blue-50 px-4 py-3 text-sm font-bold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? "در حال ارسال..." : "ارسال کد تأیید پیامکی"}
                </button>
              ) : (
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-xs text-green-700">
                    کد تأیید ارسال شد.
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      setCodeSent(false);
                      setCode("");
                      setSuccess("");
                    }}
                    disabled={loading}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    تغییر شماره موبایل
                  </button>
                </div>
              )}
            </div>

            {codeSent && (
              <>
                <div>
                  <label
                    htmlFor="code"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    کد تأیید پیامکی
                  </label>

                  <input
                    id="code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    dir="ltr"
                    placeholder="------"
                    value={code}
                    onChange={(event) =>
                      setCode(
                        event.target.value.replace(/\D/g, "").slice(0, 6)
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-xl font-bold tracking-[0.5em] outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="firstName"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    نام
                  </label>

                  <input
                    id="firstName"
                    type="text"
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    placeholder="نام شما"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="lastName"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    نام خانوادگی
                  </label>

                  <input
                    id="lastName"
                    type="text"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                    placeholder="نام خانوادگی شما"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    ایمیل
                    <span className="mr-1 font-normal text-slate-400">
                      (اختیاری)
                    </span>
                  </label>

                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    dir="ltr"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="example@email.com"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-left outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    رمز عبور
                  </label>

                  <input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="حداقل ۸ کاراکتر"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    required
                    minLength={8}
                  />
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    تکرار رمز عبور
                  </label>

                  <input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    placeholder="رمز عبور را دوباره وارد کنید"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    required
                    minLength={8}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-blue-700 px-4 py-3.5 font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? "در حال ثبت‌نام..." : "ثبت‌نام و ایجاد حساب"}
                </button>

                <button
                  type="button"
                  onClick={sendOtp}
                  disabled={loading}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  ارسال مجدد کد تأیید
                </button>
              </>
            )}
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 text-center">
            <p className="text-sm text-slate-600">
              قبلاً حساب کاربری ساخته‌اید؟
              <Link
                href="/login"
                className="mr-2 font-bold text-blue-700 hover:text-blue-900"
              >
                ورود به حساب
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className="text-sm text-slate-500 transition hover:text-blue-700"
          >
            بازگشت به صفحه اصلی
          </Link>
        </div>
      </div>
    </main>
  );
}