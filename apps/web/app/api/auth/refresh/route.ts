
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  WEB_ORIGIN,
  extractRefreshCookie,
  readJson,
  readObject,
  safeError,
  setAuthCookies,
  clearAuthCookies,
} from "../../../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get("iotnext_refresh")?.value;

  if (!refreshToken) {
    const response = NextResponse.json(
      { message: "نشست معتبر نیست." },
      { status: 401 },
    );

    clearAuthCookies(response);
    return response;
  }

  try {
    const upstream = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: "POST",
      headers: {
        Origin: WEB_ORIGIN,
        Cookie: `iotnext_refresh=${refreshToken}`,
      },
      cache: "no-store",
    });

    const data = await readJson(upstream);

    if (!upstream.ok) {
      const response = NextResponse.json(
        { message: safeError(data, "نشست منقضی شده است.") },
        { status: upstream.status },
      );

      clearAuthCookies(response);
      return response;
    }

    const accessToken = readObject(data).accessToken;
    const refresh = extractRefreshCookie(upstream.headers);

    if (typeof accessToken !== "string" || !refresh) {
      const response = NextResponse.json(
        { message: "پاسخ تمدید نشست کامل نیست." },
        { status: 502 },
      );

      clearAuthCookies(response);
      return response;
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