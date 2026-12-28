
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type ApiResponse = {
  message?: string | string[];
  success?: boolean;
};

export default function ForgotPasswordPage() {
  const router = useRouter();

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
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
          purpose: "PASSWORD_RESET",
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
      setSuccess("کد تأیید برای شماره موبایل شما ارسال شد.");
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

  async function resetPassword(event: React.FormEvent<HTMLFormElement>) {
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

    if (newPassword.length < 8) {
      setError("رمز عبور جدید باید حداقل ۸ کاراکتر باشد.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("تکرار رمز عبور با رمز عبور جدید مطابقت ندارد.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        "/api/auth/customer/password/reset",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phone: phone.trim(),
            code,
            newPassword,
          }),
        }
      );

      const data: ApiResponse = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join("، ")
            : data.message || "بازیابی رمز عبور ناموفق بود."
        );
      }

      setSuccess("رمز عبور با موفقیت تغییر کرد. در حال انتقال به صفحه ورود...");

      router.replace("/login");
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
            بازیابی رمز عبور
          </h1>

          <p className="mt-2 text-sm leading-6 text-slate-500">
            شماره موبایل خود را وارد کنید تا کد تأیید برای شما ارسال شود.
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

          <form onSubmit={resetPassword} className="space-y-5">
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
                  {loading ? "در حال ارسال..." : "ارسال کد بازیابی"}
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
                    htmlFor="newPassword"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    رمز عبور جدید
                  </label>

                  <input
                    id="newPassword"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="حداقل ۸ کاراکتر"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    minLength={8}
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    تکرار رمز عبور جدید
                  </label>

                  <input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    placeholder="رمز عبور جدید را دوباره وارد کنید"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    minLength={8}
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-blue-700 px-4 py-3.5 font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? "در حال تغییر رمز..." : "تغییر رمز عبور"}
                </button>

                <button
                  type="button"
                  onClick={sendOtp}
                  disabled={loading}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  ارسال مجدد کد
                </button>
              </>
            )}
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 text-center">
            <Link
              href="/login"
              className="text-sm font-bold text-blue-700 hover:text-blue-900"
            >
              بازگشت به صفحه ورود
            </Link>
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