
import { NextRequest, NextResponse } from "next/server";
import {
  API_BASE,
  WEB_ORIGIN,
  extractRefreshCookie,
  readJson,
  readObject,
  setAuthCookies,
  clearAuthCookies,
} from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ path?: string[] }>;
};

type RefreshedSession = {
  accessToken: string;
  refreshToken: string;
  maxAge: number;
};

async function refreshSession(
  refreshToken: string,
): Promise<RefreshedSession | null> {
  const response = await fetch(`${API_BASE}/api/auth/refresh`, {
    method: "POST",
    headers: {
      Origin: WEB_ORIGIN,
      Cookie: `iotnext_refresh=${refreshToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    return null;
  }

  const data = await readJson(response);
  const accessToken = readObject(data).accessToken;
  const refresh = extractRefreshCookie(response.headers);

  if (typeof accessToken !== "string" || !refresh) {
    return null;
  }

  return {
    accessToken,
    refreshToken: refresh.value,
    maxAge: refresh.maxAge,
  };
}

async function sendCartRequest(
  request: NextRequest,
  targetUrl: string,
  accessToken: string,
): Promise<Response> {
  const headers = new Headers({
    Authorization: `Bearer ${accessToken}`,
    Accept: request.headers.get("accept") || "application/json",
  });

  const contentType = request.headers.get("content-type");

  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  const options: RequestInit = {
    method: request.method,
    headers,
    cache: "no-store",
  };

  if (!["GET", "HEAD"].includes(request.method)) {
    options.body = await request.arrayBuffer();
  }

  return fetch(targetUrl, options);
}

async function proxyCart(
  request: NextRequest,
  context: RouteContext,
) {
  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");

    if (origin !== WEB_ORIGIN) {
      return NextResponse.json(
        { message: "Invalid request origin." },
        { status: 403 },
      );
    }
  }

  let accessToken = request.cookies.get("iotnext_access")?.value;
  const refreshToken = request.cookies.get("iotnext_refresh")?.value;

  let refreshedSession: RefreshedSession | null = null;

  try {
    // اگر Access Token وجود ندارد، ابتدا نشست را تمدید می‌کنیم.
    if (!accessToken) {
      if (!refreshToken) {
        const response = NextResponse.json(
          { message: "Authentication required." },
          { status: 401 },
        );

        clearAuthCookies(response);
        return response;
      }

      refreshedSession = await refreshSession(refreshToken);

      if (!refreshedSession) {
        const response = NextResponse.json(
          { message: "نشست شما منقضی شده است. لطفاً دوباره وارد شوید." },
          { status: 401 },
        );

        clearAuthCookies(response);
        return response;
      }

      accessToken = refreshedSession.accessToken;
    }

    const { path = [] } = await context.params;

    const apiPath = path
      .map((segment) => encodeURIComponent(segment))
      .join("/");

    const baseUrl = API_BASE.replace(/\/+$/, "");

    const targetUrl =
      `${baseUrl}/api/cart` +
      `${apiPath ? `/${apiPath}` : ""}` +
      request.nextUrl.search;

    let upstream = await sendCartRequest(
      request,
      targetUrl,
      accessToken,
    );

    // اگر Access Token منقضی شده باشد، یک بار تمدید و تکرار می‌کنیم.
    if (upstream.status === 401 && refreshToken && !refreshedSession) {
      refreshedSession = await refreshSession(refreshToken);

      if (refreshedSession) {
        accessToken = refreshedSession.accessToken;

        upstream = await sendCartRequest(
          request,
          targetUrl,
          accessToken,
        );
      } else {
        const response = NextResponse.json(
          { message: "نشست شما منقضی شده است. لطفاً دوباره وارد شوید." },
          { status: 401 },
        );

        clearAuthCookies(response);
        return response;
      }
    }

    const response = new NextResponse(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ||
          "application/json",
        "Cache-Control": "no-store",
      },
    });

    // کوکی‌های جدید را به مرورگر برمی‌گردانیم.
    if (refreshedSession) {
      setAuthCookies(
        response,
        refreshedSession.accessToken,
        refreshedSession.refreshToken,
        refreshedSession.maxAge,
      );
    }

    return response;
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور سبد خرید برقرار نشد." },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyCart(request, context);
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyCart(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyCart(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyCart(request, context);
}