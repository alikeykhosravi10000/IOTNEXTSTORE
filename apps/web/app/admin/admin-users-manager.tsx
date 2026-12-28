
"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Role = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
};

type AdminUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  roles: Array<{ code: string; name: string }>;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type ListResponse = {
  data: AdminUser[];
  pagination: Pagination;
};

type UserForm = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
  roles: string[];
};

const EMPTY_FORM: UserForm = {
  email: "",
  password: "",
  firstName: "",
  lastName: "",
  phone: "",
  roles: [],
};

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "مدیر اصلی",
  PRODUCT_MANAGER: "مدیر محصولات",
  ORDER_MANAGER: "مدیر سفارشات",
  WAREHOUSE_MANAGER: "مدیر انبار",
};

async function readResponse(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof data.message === "string"
        ? data.message
        : "عملیات ناموفق بود";

    throw new Error(message);
  }

  return data;
}

export default function AdminUsersManager() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [availableRoles, setAvailableRoles] = useState<Role[]>([]);

  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });

  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [modal, setModal] = useState<"create" | "edit" | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);

  const [passwordUser, setPasswordUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const loadRoles = useCallback(async () => {
    const response = await fetch("/api/admin/users/roles", {
      cache: "no-store",
    });

    const data = await readResponse(response);

    if (!Array.isArray(data)) {
      throw new Error("ساختار پاسخ نقش‌ها معتبر نیست");
    }

    setAvailableRoles(data);
  }, []);

  const loadUsers = useCallback(async (page = 1, term = "") => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });

      if (term.trim()) {
        params.set("search", term.trim());
      }

      const response = await fetch(
        `/api/admin/users?${params.toString()}`,
        { cache: "no-store" },
      );

      const data = await readResponse(response) as ListResponse;

      if (!Array.isArray(data.data) || !data.pagination) {
        throw new Error("ساختار پاسخ فهرست مدیران معتبر نیست");
      }

      setUsers(data.data);
      setPagination(data.pagination);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "دریافت فهرست مدیران ناموفق بود",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        await loadRoles();

        if (active) {
          await loadUsers(1, "");
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "دریافت اطلاعات اولیه ناموفق بود",
          );
          setLoading(false);
        }
      }
    }

    void initialize();

    return () => {
      active = false;
    };
  }, [loadRoles, loadUsers]);

  function openCreate() {
    setSelectedUser(null);
    setForm(EMPTY_FORM);
    setError("");
    setNotice("");
    setModal("create");
  }

  function openEdit(user: AdminUser) {
    setSelectedUser(user);

    setForm({
      email: user.email,
      password: "",
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      phone: user.phone ?? "",
      roles: user.roles.map((role) => role.code),
    });

    setError("");
    setNotice("");
    setModal("edit");
  }

  function closeModal() {
    if (busy) return;

    setModal(null);
    setSelectedUser(null);
    setForm(EMPTY_FORM);
  }

  function updateField<K extends keyof UserForm>(
    field: K,
    value: UserForm[K],
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function toggleRole(code: string) {
    setForm((current) => ({
      ...current,
      roles: current.roles.includes(code)
        ? current.roles.filter((item) => item !== code)
        : [...current.roles, code],
    }));
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (form.roles.length < 1 || form.roles.length > 4) {
      setError("حداقل یک نقش و حداکثر چهار نقش انتخاب کنید");
      return;
    }

    if (modal === "create" && form.password.length < 12) {
      setError("رمز عبور باید حداقل ۱۲ کاراکتر باشد");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const isCreate = modal === "create";

      const body = {
        email: form.email.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        roles: form.roles,
        ...(isCreate ? { password: form.password } : {}),
      };

      const response = await fetch(
        isCreate
          ? "/api/admin/users"
          : `/api/admin/users/${selectedUser!.id}`,
        {
          method: isCreate ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isCreate
              ? body
              : {
                  email: body.email,
                  firstName: body.firstName,
                  lastName: body.lastName,
                  phone: body.phone,
                },
          ),
        },
      );

      await readResponse(response);

      if (!isCreate && selectedUser) {
        const rolesResponse = await fetch(
          `/api/admin/users/${selectedUser.id}/roles`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ roles: form.roles }),
          },
        );

        await readResponse(rolesResponse);
      }

      setModal(null);
      setSelectedUser(null);
      setForm(EMPTY_FORM);

      setNotice(
        isCreate
          ? "مدیر جدید با موفقیت ایجاد شد"
          : "اطلاعات مدیر با موفقیت به‌روزرسانی شد",
      );

      await loadUsers(pagination.page, search);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "ذخیره اطلاعات ناموفق بود",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(user: AdminUser) {
    const action = user.isActive ? "غیرفعال" : "فعال";

    if (!window.confirm(
      `آیا از ${action} کردن حساب ${user.email} مطمئن هستید؟`,
    )) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/users/${user.id}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !user.isActive }),
        },
      );

      await readResponse(response);

      setNotice(`وضعیت حساب ${user.email} تغییر کرد`);
      await loadUsers(pagination.page, search);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "تغییر وضعیت حساب ناموفق بود",
      );
    } finally {
      setBusy(false);
    }
  }

  async function revokeSessions(user: AdminUser) {
    if (!window.confirm(
      `تمام نشست‌های فعال ${user.email} لغو شوند؟`,
    )) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/users/${user.id}/revoke-sessions`,
        { method: "POST" },
      );

      const data = await readResponse(response);
      const revokedSessions =
        data &&
        typeof data === "object" &&
        "revokedSessions" in data &&
        typeof data.revokedSessions === "number"
          ? data.revokedSessions
          : 0;

      setNotice(
        `نشست‌های مدیر لغو شدند. تعداد نشست‌های لغوشده: ${revokedSessions}`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "لغو نشست‌ها ناموفق بود",
      );
    } finally {
      setBusy(false);
    }
  }

  function openPasswordReset(user: AdminUser) {
    setPasswordUser(user);
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setNotice("");
  }

  function closePasswordReset() {
    if (busy) return;

    setPasswordUser(null);
    setNewPassword("");
    setConfirmPassword("");
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!passwordUser) return;

    if (newPassword.length < 12 || newPassword.length > 128) {
      setError("رمز عبور باید بین ۱۲ تا ۱۲۸ کاراکتر باشد");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("تکرار رمز عبور با رمز جدید مطابقت ندارد");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/users/${passwordUser.id}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: newPassword }),
        },
      );

      await readResponse(response);

      setPasswordUser(null);
      setNewPassword("");
      setConfirmPassword("");

      setNotice(
        `رمز عبور ${passwordUser.email} با موفقیت تغییر کرد. تمام نشست‌های قبلی لغو شدند.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "بازنشانی رمز عبور ناموفق بود",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeAdminAccess(user: AdminUser) {
    const confirmed = window.confirm(
      `هشدار مهم\n\nآیا مطمئن هستید که می‌خواهید تمام دسترسی‌های مدیریتی حساب ${user.email} را حذف کنید؟\n\nنقش‌های مدیریتی و نشست‌های فعال حذف می‌شوند؛ اما حساب کاربری، اطلاعات مشتری، سفارش‌ها و سوابق انبار باقی می‌مانند.\n\nاین عملیات قابل بازگشت خودکار نیست.`,
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/users/${user.id}`,
        { method: "DELETE" },
      );

      await readResponse(response);

      setNotice(
        `تمام دسترسی‌های مدیریتی ${user.email} حذف شدند. حساب کاربری و اطلاعات مرتبط حفظ شده‌اند.`,
      );

      await loadUsers(pagination.page, search);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "حذف دسترسی مدیریتی ناموفق بود",
      );
    } finally {
      setBusy(false);
    }
  }

  async function searchUsers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadUsers(1, search);
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">مدیریت مدیران</h2>
          <p className="mt-2 text-sm text-slate-400">
            مدیریت حساب‌ها، نقش‌ها، رمز عبور و نشست‌های مدیریتی
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          disabled={busy}
          className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
        >
          ایجاد مدیر جدید
        </button>
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="mt-5 rounded-xl border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-300">
          {notice}
        </div>
      )}

      <form
        onSubmit={searchUsers}
        className="mt-6 flex flex-col gap-3 sm:flex-row"
      >
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="جست‌وجو بر اساس ایمیل، نام یا تلفن"
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-cyan-400"
        />

        <button
          type="submit"
          disabled={loading || busy}
          className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-bold hover:border-cyan-400 disabled:opacity-50"
        >
          جست‌وجو
        </button>

        <button
          type="button"
          disabled={loading || busy}
          onClick={() => {
            setSearch("");
            void loadUsers(1, "");
          }}
          className="rounded-xl border border-slate-700 px-5 py-3 text-sm hover:border-slate-500 disabled:opacity-50"
        >
          پاک کردن
        </button>
      </form>

      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[1050px] text-right text-sm">
          <thead className="bg-slate-950 text-slate-400">
            <tr>
              <th className="px-4 py-4 font-medium">مدیر</th>
              <th className="px-4 py-4 font-medium">تلفن</th>
              <th className="px-4 py-4 font-medium">نقش‌ها</th>
              <th className="px-4 py-4 font-medium">وضعیت</th>
              <th className="px-4 py-4 font-medium">عملیات</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  در حال دریافت اطلاعات...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  مدیری پیدا نشد.
                </td>
              </tr>
            ) : (
              users.map((user) => (
                <tr key={user.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-4">
                    <div className="font-semibold">
                      {[user.firstName, user.lastName].filter(Boolean).join(" ") || "بدون نام"}
                    </div>
                    <div dir="ltr" className="mt-1 text-left text-xs text-slate-400">
                      {user.email}
                    </div>
                  </td>

                  <td className="px-4 py-4 text-slate-300">
                    {user.phone || "—"}
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex max-w-xs flex-wrap gap-1.5">
                      {user.roles.map((role) => (
                        <span
                          key={role.code}
                          className="rounded-full border border-cyan-900 bg-cyan-950/40 px-2.5 py-1 text-xs text-cyan-300"
                        >
                          {ROLE_LABELS[role.code] ?? role.name}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="px-4 py-4">
                    <span className={
                      user.isActive
                        ? "rounded-full bg-emerald-950 px-3 py-1 text-xs text-emerald-300"
                        : "rounded-full bg-red-950 px-3 py-1 text-xs text-red-300"
                    }>
                      {user.isActive ? "فعال" : "غیرفعال"}
                    </span>
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(user)}
                        className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:border-cyan-400 disabled:opacity-50"
                      >
                        ویرایش
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void changeStatus(user)}
                        className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:border-amber-400 disabled:opacity-50"
                      >
                        {user.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void revokeSessions(user)}
                        className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:border-red-400 disabled:opacity-50"
                      >
                        لغو نشست‌ها
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openPasswordReset(user)}
                        className="rounded-lg border border-amber-800 px-3 py-2 text-xs text-amber-300 hover:border-amber-400 disabled:opacity-50"
                      >
                        ریست رمز
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void removeAdminAccess(user)}
                        className="rounded-lg border border-red-900 px-3 py-2 text-xs text-red-300 hover:border-red-500 disabled:opacity-50"
                      >
                        حذف دسترسی
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-400">
        <span>
          تعداد کل مدیران: {pagination.total}
        </span>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={loading || pagination.page <= 1}
            onClick={() => void loadUsers(pagination.page - 1, search)}
            className="rounded-lg border border-slate-700 px-4 py-2 disabled:opacity-40"
          >
            قبلی
          </button>

          <span>
            صفحه {pagination.page} از {Math.max(1, pagination.totalPages)}
          </span>

          <button
            type="button"
            disabled={loading || pagination.page >= pagination.totalPages}
            onClick={() => void loadUsers(pagination.page + 1, search)}
            className="rounded-lg border border-slate-700 px-4 py-2 disabled:opacity-40"
          >
            بعدی
          </button>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
          <div className="my-auto w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">
                {modal === "create" ? "ایجاد مدیر جدید" : "ویرایش مدیر"}
              </h3>

              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                className="rounded-lg px-3 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                بستن
              </button>
            </div>

            <form onSubmit={submitForm} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  ایمیل
                  <input
                    type="email"
                    required
                    maxLength={255}
                    value={form.email}
                    onChange={(event) => updateField("email", event.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400"
                  />
                </label>

                {modal === "create" && (
                  <label className="block text-sm">
                    رمز عبور
                    <input
                      type="password"
                      required
                      minLength={12}
                      maxLength={128}
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(event) => updateField("password", event.target.value)}
                      className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400"
                    />
                  </label>
                )}

                <label className="block text-sm">
                  نام
                  <input
                    maxLength={100}
                    value={form.firstName}
                    onChange={(event) => updateField("firstName", event.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400"
                  />
                </label>

                <label className="block text-sm">
                  نام خانوادگی
                  <input
                    maxLength={100}
                    value={form.lastName}
                    onChange={(event) => updateField("lastName", event.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400"
                  />
                </label>

                <label className="block text-sm sm:col-span-2">
                  تلفن
                  <input
                    maxLength={30}
                    value={form.phone}
                    onChange={(event) => updateField("phone", event.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-cyan-400"
                  />
                </label>
              </div>

              <fieldset className="rounded-xl border border-slate-700 p-4">
                <legend className="px-2 text-sm font-semibold">
                  نقش‌های مدیریتی
                </legend>

                <div className="grid gap-3 sm:grid-cols-2">
                  {availableRoles.map((role) => (
                    <label
                      key={role.code}
                      className="flex cursor-pointer items-center gap-3 rounded-lg bg-slate-950 p-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={form.roles.includes(role.code)}
                        onChange={() => toggleRole(role.code)}
                        className="h-4 w-4 accent-cyan-400"
                      />
                      <span>
                        {ROLE_LABELS[role.code] ?? role.name}
                      </span>
                    </label>
                  ))}
                </div>

                <p className="mt-3 text-xs text-slate-400">
                  حداقل یک نقش باید انتخاب شود.
                </p>
              </fieldset>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={busy}
                  className="rounded-xl border border-slate-700 px-5 py-2.5 text-sm"
                >
                  انصراف
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50"
                >
                  {busy ? "در حال ذخیره..." : "ذخیره اطلاعات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {passwordUser && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-4">
          <div className="my-auto w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">
                بازنشانی رمز عبور
              </h3>

              <button
                type="button"
                onClick={closePasswordReset}
                disabled={busy}
                className="rounded-lg px-3 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                بستن
              </button>
            </div>

            <p dir="ltr" className="mt-3 text-left text-sm text-slate-400">
              {passwordUser.email}
            </p>

            <p className="mt-4 rounded-xl border border-amber-900 bg-amber-950/30 p-3 text-sm leading-7 text-amber-200">
              با ثبت رمز جدید، تمام نشست‌های فعال این مدیر لغو می‌شوند و باید دوباره وارد حساب شود.
            </p>

            <form onSubmit={resetPassword} className="mt-5 space-y-4">
              <label className="block text-sm">
                رمز عبور جدید
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-amber-400"
                />
              </label>

              <label className="block text-sm">
                تکرار رمز عبور جدید
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 outline-none focus:border-amber-400"
                />
              </label>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={closePasswordReset}
                  disabled={busy}
                  className="rounded-xl border border-slate-700 px-5 py-2.5 text-sm"
                >
                  انصراف
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50"
                >
                  {busy ? "در حال تغییر رمز..." : "ثبت رمز جدید"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}