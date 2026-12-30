import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  clearAuthCookies,
  readJson,
  readObject,
  refreshSession,
  sessionExpiredResponse,
  sessionUnavailableResponse,
  setAuthCookies,
  type RefreshedSession,
} from "./lib/server-auth";
import { apiFetch } from "./lib/client-ip";

const ADMIN_ROLES = [
  "SUPER_ADMIN",
  "PRODUCT_MANAGER",
  "ORDER_MANAGER",
  "WAREHOUSE_MANAGER",
];

// true or false when the API answered, null when it could not be asked
async function hasAdminRole(
  request: NextRequest,
  accessToken: string,
): Promise<boolean | null> {
  try {
    const response = await apiFetch(request, `${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });

    if (response.status === 401 || response.status === 403) {
      return false;
    }

    if (!response.ok) {
      return null;
    }

    const roles = readObject(await readJson(response)).roles;

    return (
      Array.isArray(roles) &&
      roles.some((role) => ADMIN_ROLES.includes(String(role)))
    );
  } catch {
    return null;
  }
}

// Access to an admin page could not be verified. The session is kept.
function adminUnavailableResponse(): NextResponse {
  return new NextResponse(
    "بررسی دسترسی موقتاً ممکن نیست؛ کمی بعد دوباره تلاش کنید.",
    {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

// The only place that renews the session for pages and proxied API calls
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const isLoginPage = pathname === "/admin/login";

  const forward = () =>
    NextResponse.next({ request: { headers: request.headers } });

  const toLogin = () =>
    NextResponse.redirect(new URL("/admin/login", request.url));

  let accessToken = request.cookies.get("iotnext_access")?.value;
  const refreshToken = request.cookies.get("iotnext_refresh")?.value;
  let session: RefreshedSession | null = null;

  if (!accessToken && refreshToken) {
    const result = await refreshSession(request, refreshToken);

    if (result.status === "invalid") {
      if (isApi) return sessionExpiredResponse();

      const response = isLoginPage ? forward() : toLogin();
      clearAuthCookies(response);
      return response;
    }

    if (result.status === "unavailable") {
      // Keep the cookies; the next request tries again
      if (isApi) {
        return sessionUnavailableResponse(
          result.httpStatus,
          result.retryAfter,
        );
      }

      return isLoginPage ? forward() : adminUnavailableResponse();
    }

    session = result.session;
    accessToken = session.accessToken;

    // The route handler behind this proxy must see the new tokens
    request.cookies.set("iotnext_access", session.accessToken);
    request.cookies.set("iotnext_refresh", session.refreshToken);
  }

  let response: NextResponse;

  if (isApi) {
    response = forward();
  } else if (!accessToken) {
    response = isLoginPage ? forward() : toLogin();
  } else {
    // Route handlers are protected by the API itself; this check only
    // decides which admin page to show.
    const admin = await hasAdminRole(request, accessToken);

    if (isLoginPage) {
      response =
        admin === true
          ? NextResponse.redirect(new URL("/admin", request.url))
          : forward();
    } else if (admin === null) {
      // Fail closed. A renewed session is still stored in the cookies below.
      response = adminUnavailableResponse();
    } else {
      response = admin ? forward() : toLogin();
    }
  }

  if (session) {
    setAuthCookies(
      response,
      session.accessToken,
      session.refreshToken,
      session.maxAge,
    );
  }

  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/admin/:path*",
    "/api/cart/:path*",
    "/api/orders/:path*",
    "/api/auth/me",
  ],
};
