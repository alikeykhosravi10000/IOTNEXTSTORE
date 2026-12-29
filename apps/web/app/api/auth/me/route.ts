import { NextRequest, NextResponse } from "next/server";

import { API_BASE, readJson } from "../../../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// proxy.ts has already renewed the session when that was needed
export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return NextResponse.json(
      { message: "احراز هویت لازم است." },
      { status: 401 },
    );
  }

  try {
    const upstream = await fetch(`${API_BASE}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });

    if (upstream.ok) {
      return NextResponse.json(await readJson(upstream));
    }

    return NextResponse.json(
      { message: "خطا در دریافت اطلاعات حساب." },
      { status: upstream.status },
    );
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور برقرار نشد." },
      { status: 502 },
    );
  }
}
