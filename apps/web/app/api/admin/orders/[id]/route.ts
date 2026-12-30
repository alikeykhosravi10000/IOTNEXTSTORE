
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  readJson,
  safeError,
} from "../../../../../lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return NextResponse.json(
      { message: "احراز هویت لازم است" },
      { status: 401 },
    );
  }

  const { id } = await context.params;

  try {
    const upstream = await apiFetch(
      request,
      `${API_BASE}/api/admin/orders/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      },
    );

    const data = await readJson(upstream);

    if (!upstream.ok) {
      return NextResponse.json(
        {
          message: safeError(
            data,
            "دریافت جزئیات سفارش ناموفق بود",
          ),
        },
        { status: upstream.status, headers: retryAfterHeaders(upstream) },
      );
    }

    return NextResponse.json(data, {
      status: upstream.status,
      headers: retryAfterHeaders(upstream),
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور برقرار نشد" },
      { status: 502 },
    );
  }
}