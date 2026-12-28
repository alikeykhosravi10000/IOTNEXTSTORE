
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  WEB_ORIGIN,
  extractRefreshCookie,
  readJson,
  readObject,
  setAuthCookies,
  clearAuthCookies,
} from "../../../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get("iotnext_access")?.value;
  const refreshToken = request.cookies.get("iotnext_refresh")?.value;

  if (accessToken) {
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

      if (upstream.status !== 401) {
        return NextResponse.json(
          { message: "خطا در دریافت اطلاعات حساب." },
          { status: upstream.status },
        );
      }
    } catch {
      return NextResponse.json(
        { message: "ارتباط با سرور برقرار نشد." },
        { status: 502 },
      );
    }
  }

  if (!refreshToken) {
    const response = NextResponse.json(
      { message: "احراز هویت لازم است." },
      { status: 401 },
    );

    clearAuthCookies(response);
    return response;
  }

  try {
    const refreshResponse = await fetch(
      `${API_BASE}/api/auth/refresh`,
      {
        method: "POST",
        headers: {
          Origin: WEB_ORIGIN,
          Cookie: `iotnext_refresh=${refreshToken}`,
        },
        cache: "no-store",
      },
    );

    const refreshData = await readJson(refreshResponse);
    const newAccessToken = readObject(refreshData).accessToken;

    const newRefresh = extractRefreshCookie(
      refreshResponse.headers,
    );

    if (
      !refreshResponse.ok ||
      typeof newAccessToken !== "string" ||
      !newRefresh
    ) {
      const response = NextResponse.json(
        { message: "نشست منقضی شده است؛ دوباره وارد شوید." },
        { status: 401 },
      );

      clearAuthCookies(response);
      return response;
    }

    const profileResponse = await fetch(`${API_BASE}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${newAccessToken}`,
      },
      cache: "no-store",
    });

    if (!profileResponse.ok) {
      const response = NextResponse.json(
        { message: "اعتبارسنجی حساب انجام نشد." },
        { status: profileResponse.status },
      );

      if (profileResponse.status === 401) {
        clearAuthCookies(response);
      }

      return response;
    }

    const response = NextResponse.json(
      await readJson(profileResponse),
    );

    setAuthCookies(
      response,
      newAccessToken,
      newRefresh.value,
      newRefresh.maxAge,
    );

    return response;
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور برقرار نشد." },
      { status: 502 },
    );
  }
}