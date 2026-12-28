
import { NextRequest, NextResponse } from "next/server";
import {
  API_BASE,
  readJson,
  safeError,
} from "../../../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return NextResponse.json(
      { message: "احراز هویت لازم است" },
      { status: 401 },
    );
  }

  try {
    const query = request.nextUrl.searchParams.toString();

    const upstream = await fetch(
      `${API_BASE}/api/admin/orders${query ? `?${query}` : ""}`,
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
            "دریافت فهرست سفارش‌ها ناموفق بود",
          ),
        },
        { status: upstream.status },
      );
    }

    return NextResponse.json(data, {
      status: upstream.status,
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور برقرار نشد" },
      { status: 502 },
    );
  }
}