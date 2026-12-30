
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  WEB_ORIGIN,
  extractRefreshCookie,
  readJson,
  readObject,
  safeError,
  setAuthCookies,
} from "../../../../lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "درخواست نامعتبر است." },
      { status: 400 },
    );
  }

  const input = readObject(body);

  if (
    typeof input.email !== "string" ||
    typeof input.password !== "string" ||
    !input.email.trim() ||
    !input.password
  ) {
    return NextResponse.json(
      { message: "ایمیل و رمز عبور الزامی هستند." },
      { status: 400 },
    );
  }

  try {
    const upstream = await apiFetch(request, `${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: WEB_ORIGIN,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const data = await readJson(upstream);

    if (!upstream.ok) {
      return NextResponse.json(
        { message: safeError(data, "ورود ناموفق بود.") },
        { status: upstream.status, headers: retryAfterHeaders(upstream) },
      );
    }

    const accessToken = readObject(data).accessToken;
    const refresh = extractRefreshCookie(upstream.headers);

    if (typeof accessToken !== "string" || !refresh) {
      return NextResponse.json(
        { message: "پاسخ احراز هویت سرور کامل نیست." },
        { status: 502 },
      );
    }

    const response = NextResponse.json({ success: true });

    setAuthCookies(
      response,
      accessToken,
      refresh.value,
      refresh.maxAge,
    );

    return response;
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور احراز هویت برقرار نشد." },
      { status: 502 },
    );
  }
}