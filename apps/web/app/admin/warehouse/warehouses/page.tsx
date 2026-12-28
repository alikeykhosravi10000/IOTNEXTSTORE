
"use client";

import { useEffect, useState } from "react";

type Warehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  _count?: {
    inventories: number;
    stockMovements: number;
  };
};

type WarehouseForm = {
  code: string;
  name: string;
};

const EMPTY_FORM: WarehouseForm = {
  code: "",
  name: "",
};

async function readResponse(response: Response) {
  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      result &&
      typeof result === "object" &&
      "message" in result &&
      typeof result.message === "string"
        ? result.message
        : "درخواست با خطا مواجه شد.";

    throw new Error(message);
  }

  return result;
}

function formatDate(value: string) {
  if (!value) return "-";

  return new Date(value).toLocaleDateString("fa-IR");
}

export default function WarehousesPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] =
    useState<Warehouse | null>(null);

  const [form, setForm] = useState<WarehouseForm>(EMPTY_FORM);

  const [detailsWarehouse, setDetailsWarehouse] =
    useState<Warehouse | null>(null);

  const [detailsLoading, setDetailsLoading] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);

  async function fetchWarehouses(): Promise<Warehouse[]> {
    const response = await fetch("/api/admin/warehouse", {
      method: "GET",
      cache: "no-store",
    });

    const result: unknown = await readResponse(response);

    if (Array.isArray(result)) {
      return result as Warehouse[];
    }

    if (
      result !== null &&
      typeof result === "object" &&
      "data" in result &&
      Array.isArray(result.data)
    ) {
      return result.data as Warehouse[];
    }

    return [];
  }

  function refreshWarehouses() {
    setRefreshKey((current) => current + 1);
  }

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const list = await fetchWarehouses();

        if (!active) return;
        setWarehouses(list);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "دریافت فهرست انبارها ناموفق بود.",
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
  }, [refreshKey]);

  function openCreateModal() {
    setEditingWarehouse(null);
    setForm(EMPTY_FORM);
    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  function openEditModal(warehouse: Warehouse) {
    setEditingWarehouse(warehouse);
    setForm({
      code: warehouse.code,
      name: warehouse.name,
    });
    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  function closeModal() {
    if (saving) return;

    setModalOpen(false);
    setEditingWarehouse(null);
    setForm(EMPTY_FORM);
  }

  async function submitForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    const name = form.name.trim();
    const code = form.code.trim().toUpperCase();

    if (name.length < 2) {
      setError("نام انبار باید حداقل ۲ کاراکتر باشد.");
      return;
    }

    if (!editingWarehouse) {
      if (!/^[A-Z0-9_-]{2,50}$/.test(code)) {
        setError(
          "کد انبار باید بین ۲ تا ۵۰ کاراکتر و شامل حروف انگلیسی، عدد، خط تیره یا زیرخط باشد.",
        );
        return;
      }
    }

    setSaving(true);

    try {
      const isEditing = Boolean(editingWarehouse);

      const response = await fetch(
        isEditing
          ? `/api/admin/warehouse/${editingWarehouse!.id}`
          : "/api/admin/warehouse",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            isEditing
              ? { name }
              : {
                  code,
                  name,
                },
          ),
        },
      );

      await readResponse(response);

      setModalOpen(false);
      setEditingWarehouse(null);
      setForm(EMPTY_FORM);

      setSuccess(
        isEditing
          ? "اطلاعات انبار با موفقیت ویرایش شد."
          : "انبار جدید با موفقیت ایجاد شد.",
      );

      refreshWarehouses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "ذخیره اطلاعات انبار ناموفق بود.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleWarehouse(warehouse: Warehouse) {
    const action = warehouse.isActive ? "غیرفعال" : "فعال";

    const confirmed = window.confirm(
      `آیا از ${action} کردن انبار «${warehouse.name}» مطمئن هستید؟`,
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `/api/admin/warehouse/${warehouse.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isActive: !warehouse.isActive,
          }),
        },
      );

      await readResponse(response);

      setSuccess(`انبار با موفقیت ${action} شد.`);
      refreshWarehouses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تغییر وضعیت انبار ناموفق بود.",
      );
    }
  }

  async function showDetails(warehouse: Warehouse) {
    setDetailsWarehouse(warehouse);
    setDetailsLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/admin/warehouse/${warehouse.id}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );

      const result = await readResponse(response);

      if (
        result !== null &&
        typeof result === "object" &&
        "id" in result
      ) {
        setDetailsWarehouse(result as Warehouse);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "دریافت جزئیات انبار ناموفق بود.",
      );
    } finally {
      setDetailsLoading(false);
    }
  }

  const activeCount = warehouses.filter(
    (item) => item.isActive,
  ).length;

  const inactiveCount = warehouses.length - activeCount;

  return (
    <main dir="rtl" className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-6">

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 text-sm text-cyan-400">
              مدیریت انبار و موجودی
            </div>

            <h1 className="text-2xl font-black sm:text-3xl">
              مدیریت انبارها
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              ایجاد، مشاهده، ویرایش و مدیریت وضعیت انبارها
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={refreshWarehouses}
              disabled={loading}
              className="rounded-xl border border-slate-700 px-4 py-3 text-sm font-bold hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? "در حال دریافت..." : "بروزرسانی"}
            </button>

            <button
              onClick={openCreateModal}
              className="rounded-xl bg-cyan-500 px-5 py-3 text-sm font-black text-slate-950 hover:bg-cyan-400"
            >
              + ایجاد انبار جدید
            </button>
          </div>
        </div>

        {/* Messages */}
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            {success}
          </div>
        )}

        {/* Statistics */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">کل انبارها</p>
            <p className="mt-3 text-3xl font-black">
              {warehouses.length.toLocaleString("fa-IR")}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">انبارهای فعال</p>
            <p className="mt-3 text-3xl font-black text-emerald-400">
              {activeCount.toLocaleString("fa-IR")}
            </p>
          </div>

          <div className="rounded-2xl border border-red-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">انبارهای غیرفعال</p>
            <p className="mt-3 text-3xl font-black text-red-400">
              {inactiveCount.toLocaleString("fa-IR")}
            </p>
          </div>
        </section>

        {/* Warehouse Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-800 p-5">
            <div>
              <h2 className="font-black">فهرست انبارها</h2>
              <p className="mt-1 text-xs text-slate-400">
                اطلاعات ثبت‌شده در سیستم
              </p>
            </div>

            <span className="rounded-lg bg-slate-800 px-3 py-2 text-xs text-slate-300">
              {warehouses.length.toLocaleString("fa-IR")} انبار
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-slate-400">
              در حال دریافت اطلاعات انبارها...
            </div>
          ) : warehouses.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-4xl">🏬</div>
              <p className="mt-4 font-bold">
                هنوز انباری ثبت نشده است.
              </p>
              <button
                onClick={openCreateModal}
                className="mt-4 rounded-xl bg-cyan-500 px-5 py-3 text-sm font-bold text-slate-950"
              >
                ایجاد اولین انبار
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-right text-sm">
                <thead className="bg-slate-950/70 text-slate-400">
                  <tr>
                    <th className="px-5 py-4">نام انبار</th>
                    <th className="px-5 py-4">کد انبار</th>
                    <th className="px-5 py-4">اقلام موجودی</th>
                    <th className="px-5 py-4">گردش کالا</th>
                    <th className="px-5 py-4">تاریخ ایجاد</th>
                    <th className="px-5 py-4">وضعیت</th>
                    <th className="px-5 py-4">عملیات</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800">
                  {warehouses.map((warehouse) => (
                    <tr
                      key={warehouse.id}
                      className="hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-4 font-bold">
                        {warehouse.name}
                      </td>

                      <td className="px-5 py-4">
                        <span className="rounded-lg bg-slate-800 px-3 py-1 font-mono text-cyan-300">
                          {warehouse.code}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        {(warehouse._count?.inventories ?? 0).toLocaleString("fa-IR")}
                      </td>

                      <td className="px-5 py-4">
                        {(warehouse._count?.stockMovements ?? 0).toLocaleString("fa-IR")}
                      </td>

                      <td className="px-5 py-4 text-slate-400">
                        {formatDate(warehouse.createdAt)}
                      </td>

                      <td className="px-5 py-4">
                        {warehouse.isActive ? (
                          <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400">
                            فعال
                          </span>
                        ) : (
                          <span className="rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold text-red-400">
                            غیرفعال
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => void showDetails(warehouse)}
                            className="rounded-lg bg-slate-800 px-3 py-2 text-xs hover:bg-slate-700"
                          >
                            جزئیات
                          </button>

                          <button
                            onClick={() => openEditModal(warehouse)}
                            className="rounded-lg bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300 hover:bg-cyan-500/20"
                          >
                            ویرایش
                          </button>

                          <button
                            onClick={() => void toggleWarehouse(warehouse)}
                            className={`rounded-lg px-3 py-2 text-xs ${
                              warehouse.isActive
                                ? "bg-red-500/10 text-red-300 hover:bg-red-500/20"
                                : "bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                            }`}
                          >
                            {warehouse.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Create / Edit Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-lg font-black">
                  {editingWarehouse ? "ویرایش انبار" : "ایجاد انبار جدید"}
                </h2>

                <button
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-800"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={submitForm} className="space-y-5">
                {!editingWarehouse && (
                  <div>
                    <label className="mb-2 block text-sm text-slate-300">
                      کد انبار
                    </label>

                    <input
                      value={form.code}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          code: event.target.value.toUpperCase(),
                        }))
                      }
                      required
                      minLength={2}
                      maxLength={50}
                      dir="ltr"
                      placeholder="MAIN"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-left outline-none focus:border-cyan-500"
                    />

                    <p className="mt-2 text-xs text-slate-500">
                      فقط حروف انگلیسی، اعداد، خط تیره و زیرخط مجاز است.
                    </p>
                  </div>
                )}

                <div>
                  <label className="mb-2 block text-sm text-slate-300">
                    نام انبار
                  </label>

                  <input
                    value={form.name}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        name: event.target.value,
                      }))
                    }
                    required
                    minLength={2}
                    maxLength={150}
                    placeholder="مثلاً انبار اصلی"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-500"
                  />
                </div>

                {error && (
                  <div className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
                    {error}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 rounded-xl bg-cyan-500 px-4 py-3 font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    {saving
                      ? "در حال ذخیره..."
                      : editingWarehouse
                        ? "ذخیره تغییرات"
                        : "ایجاد انبار"}
                  </button>

                  <button
                    type="button"
                    onClick={closeModal}
                    disabled={saving}
                    className="rounded-xl border border-slate-700 px-5 py-3 text-slate-300 hover:bg-slate-800"
                  >
                    انصراف
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Warehouse Details */}
        {detailsWarehouse && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-lg font-black">
                  جزئیات انبار
                </h2>

                <button
                  onClick={() => setDetailsWarehouse(null)}
                  className="rounded-lg px-3 py-2 text-slate-400 hover:bg-slate-800"
                >
                  ✕
                </button>
              </div>

              {detailsLoading ? (
                <div className="py-10 text-center text-slate-400">
                  در حال دریافت جزئیات...
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl bg-slate-950 p-4">
                    <p className="text-xs text-slate-500">نام انبار</p>
                    <p className="mt-2 font-bold">
                      {detailsWarehouse.name}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-950 p-4">
                    <p className="text-xs text-slate-500">کد انبار</p>
                    <p dir="ltr" className="mt-2 text-left font-mono text-cyan-300">
                      {detailsWarehouse.code}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-950 p-4">
                      <p className="text-xs text-slate-500">اقلام موجودی</p>
                      <p className="mt-2 text-xl font-black">
                        {(detailsWarehouse._count?.inventories ?? 0).toLocaleString("fa-IR")}
                      </p>
                    </div>

                    <div className="rounded-xl bg-slate-950 p-4">
                      <p className="text-xs text-slate-500">گردش کالا</p>
                      <p className="mt-2 text-xl font-black">
                        {(detailsWarehouse._count?.stockMovements ?? 0).toLocaleString("fa-IR")}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-950 p-4">
                    <p className="text-xs text-slate-500">تاریخ ایجاد</p>
                    <p className="mt-2">
                      {formatDate(detailsWarehouse.createdAt)}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-950 p-4">
                    <p className="text-xs text-slate-500">وضعیت</p>
                    <p className={`mt-2 font-bold ${
                      detailsWarehouse.isActive
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}>
                      {detailsWarehouse.isActive ? "فعال" : "غیرفعال"}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </main>
  );
}