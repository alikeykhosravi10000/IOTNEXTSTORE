
import LoginForm from "./login-form";

export const metadata = {
  title: "ورود مدیران | IOTNEXTSTORE",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLoginPage() {
  return (
    <main
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10"
    >
      <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500 text-2xl font-black text-slate-950">
          I
        </div>

        <div className="mb-7 text-center">
          <h1 className="text-2xl font-bold text-white">
            پنل مدیریت IOTNEXTSTORE
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            برای ادامه وارد حساب مدیریتی خود شوید.
          </p>
        </div>

        <LoginForm />

        <p className="mt-8 text-center text-xs leading-6 text-slate-500">
          دسترسی این بخش فقط برای کاربران دارای نقش مدیریتی مجاز است.
        </p>
      </section>
    </main>
  );
}