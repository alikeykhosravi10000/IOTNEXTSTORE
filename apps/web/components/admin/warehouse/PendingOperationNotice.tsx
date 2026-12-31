"use client";

import type { PendingOperation } from "@/lib/warehouse-operation";

const TITLES = {
  "stock-in": "ورود کالا",
  "stock-out": "خروج کالا",
  transfer: "انتقال کالا",
};

type Props = {
  action: PendingOperation;
  warehouses: { id: string; name: string }[];
  disabled: boolean;
  onResend: () => void;
  onDiscard: () => void;
};

export default function PendingOperationNotice({
  action,
  warehouses,
  disabled,
  onResend,
  onDiscard,
}: Props) {
  const { body } = action;
  const name = (id: string | number) =>
    warehouses.find((warehouse) => warehouse.id === id)?.name ?? id;

  return (
    <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-7 text-amber-200">
      <p className="font-bold">
        نتیجه این عملیات مشخص نیست: {TITLES[action.operation]}، تعداد{" "}
        {body.quantity}
      </p>

      <p>
        {action.operation === "transfer"
          ? `از ${name(body.sourceWarehouseId)} به ${name(body.destinationWarehouseId)}`
          : `انبار: ${name(body.warehouseId)}`}
        {" · "}
        {new Date(action.createdAt).toLocaleString("fa-IR")}
        {body.reason ? ` · ${body.reason}` : ""}
      </p>

      <p dir="ltr" className="text-xs">
        {body.variantId}
      </p>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onResend}
          disabled={disabled}
          className="rounded-xl bg-amber-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50"
        >
          ارسال دوباره همان عملیات
        </button>

        <button
          type="button"
          onClick={onDiscard}
          disabled={disabled}
          className="rounded-xl border border-amber-500/40 px-4 py-2 disabled:opacity-50"
        >
          لغو این عملیات
        </button>
      </div>
    </div>
  );
}
