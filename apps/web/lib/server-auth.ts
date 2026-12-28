
import { NextResponse } from "next/server";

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
    maxAge: 60 * 10,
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
  response.cookies.set("iotnext_refresh", "", {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/api/auth",
    maxAge: 0,
  });
}