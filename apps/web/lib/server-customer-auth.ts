
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  WEB_ORIGIN,
  extractRefreshCookie,
  readJson,
  readObject,
  safeError,
  setAuthCookies,
} from "./server-auth";
import { apiFetch, retryAfterHeaders } from "./client-ip";

export async function proxyCustomerAuth(
  request: NextRequest,
  endpoint: string,
  createSession = false,
): Promise<NextResponse> {
  const origin = request.headers.get("origin");

  if (!origin || origin !== WEB_ORIGIN) {
    return NextResponse.json(
      { message: "مبدأ درخواست معتبر نیست." },
      { status: 403 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "درخواست نامعتبر است." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { message: "ساختار درخواست معتبر نیست." },
      { status: 400 },
    );
  }

  try {
    const upstream = await apiFetch(
      request,
      `${API_BASE}/api/auth/customer/${endpoint}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: WEB_ORIGIN,
        },
        body: JSON.stringify(body),
        cache: "no-store",
      },
    );

    const data = await readJson(upstream);

    if (!upstream.ok) {
      return NextResponse.json(
        { message: safeError(data, "درخواست انجام نشد.") },
        { status: upstream.status, headers: retryAfterHeaders(upstream) },
      );
    }

    if (!createSession) {
      return NextResponse.json(data, {
        status: upstream.status,
        headers: retryAfterHeaders(upstream),
      });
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
      { message: "ارتباط با سرور برقرار نشد." },
      { status: 502 },
    );
  }
}