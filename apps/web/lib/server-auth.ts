
import { NextResponse } from "next/server";
import { apiFetch } from "./client-ip";

export const API_BASE =
  process.env.API_INTERNAL_URL || "http://127.0.0.1:3001";

export const WEB_ORIGIN =
  process.env.WEB_ORIGIN || "http://localhost:3000";

export async function readJson(
  response: Response,
): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export function readObject(
  data: unknown,
): Record<string, unknown> {
  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data)
  ) {
    return data as Record<string, unknown>;
  }

  return {};
}

export function safeError(
  data: unknown,
  fallback: string,
): string {
  const message = readObject(data).message;

  if (typeof message === "string") {
    return message;
  }

  if (Array.isArray(message)) {
    return message
      .filter((item): item is string => typeof item === "string")
      .join("، ");
  }

  return fallback;
}

export function extractRefreshCookie(
  headers: Headers,
): { value: string; maxAge: number } | null {
  const getSetCookie = (
    headers as Headers & {
      getSetCookie?: () => string[];
    }
  ).getSetCookie;

  const cookies =
    typeof getSetCookie === "function"
      ? getSetCookie.call(headers)
      : [headers.get("set-cookie") || ""];

  const refreshCookie = cookies.find((cookie) =>
    cookie.startsWith("iotnext_refresh="),
  );

  if (!refreshCookie) {
    return null;
  }

  const value = refreshCookie
    .split(";")[0]
    .slice("iotnext_refresh=".length);

  if (!value) {
    return null;
  }

  const maxAgeMatch = refreshCookie.match(/Max-Age=(\d+)/i);

  return {
    value,
    maxAge: maxAgeMatch
      ? Number(maxAgeMatch[1])
      : 60 * 60 * 24 * 30,
  };
}

export type RefreshedSession = {
  accessToken: string;
  refreshToken: string;
  maxAge: number;
};

export type RefreshResult =
  | { status: "ok"; session: RefreshedSession }
  // The refresh token is definitely not usable: the session is over
  | { status: "invalid" }
  // Temporary problem: the session must be kept
  | { status: "unavailable"; httpStatus: number; retryAfter?: string };

export async function refreshSession(
  request: { headers: Headers },
  refreshToken: string,
): Promise<RefreshResult> {
  try {
    const response = await apiFetch(request, `${API_BASE}/api/auth/refresh`, {
      method: "POST",
      headers: {
        Origin: WEB_ORIGIN,
        Cookie: `iotnext_refresh=${refreshToken}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (response.status === 401) {
      return { status: "invalid" };
    }

    if (!response.ok) {
      return {
        status: "unavailable",
        httpStatus: response.status === 429 ? 429 : 503,
        retryAfter: response.headers.get("retry-after") ?? undefined,
      };
    }

    const data = await readJson(response);
    const accessToken = readObject(data).accessToken;
    const refresh = extractRefreshCookie(response.headers);

    if (typeof accessToken !== "string" || !refresh) {
      return { status: "unavailable", httpStatus: 502 };
    }

    return {
      status: "ok",
      session: {
        accessToken,
        refreshToken: refresh.value,
        maxAge: refresh.maxAge,
      },
    };
  } catch {
    return { status: "unavailable", httpStatus: 502 };
  }
}

export function sessionExpiredResponse(): NextResponse {
  const response = NextResponse.json(
    { message: "نشست شما منقضی شده است؛ دوباره وارد شوید." },
    { status: 401 },
  );

  clearAuthCookies(response);
  return response;
}

export function sessionUnavailableResponse(
  status: number,
  retryAfter?: string,
): NextResponse {
  return NextResponse.json(
    {
      message:
        "ارتباط با سرور موقتاً برقرار نشد؛ کمی بعد دوباره تلاش کنید.",
    },
    {
      status,
      headers: retryAfter ? { "Retry-After": retryAfter } : undefined,
    },
  );
}

export function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string,
  refreshMaxAge: number,
): void {
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set("iotnext_access", accessToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    // Shorter than the 10 minute token, so it is refreshed before it expires
    maxAge: 60 * 9,
  });

  response.cookies.set("iotnext_refresh", refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: refreshMaxAge,
  });
}

export function clearAuthCookies(
  response: NextResponse,
): void {
  const secure = process.env.NODE_ENV === "production";

  response.cookies.set("iotnext_access", "", {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });

  response.cookies.set("iotnext_refresh", "", {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });

  // پاک‌سازی کوکی قدیمی با مسیر قبلی
  // cookies.set() keeps one cookie per name, so this one is appended
  // separately, after all cookies.set() calls.
  response.headers.append(
    "Set-Cookie",
    "iotnext_refresh=; Path=/api/auth; Max-Age=0; HttpOnly; SameSite=Strict" +
      (secure ? "; Secure" : ""),
  );
}
