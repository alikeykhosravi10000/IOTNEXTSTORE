
import { NextRequest, NextResponse } from "next/server";
import {
  API_BASE,
  WEB_ORIGIN,
  readJson,
  safeError,
} from "../../../../lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json(
    { message: "احراز هویت لازم است" },
    { status: 401 },
  );
}

function invalidOrigin(request: NextRequest) {
  return request.headers.get("origin") !== WEB_ORIGIN;
}

export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return unauthorized();
  }

  try {
    const query = request.nextUrl.searchParams.toString();

    const upstream = await apiFetch(
      request,
      `${API_BASE}/api/admin/users${query ? `?${query}` : ""}`,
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
        { message: safeError(data, "دریافت فهرست مدیران ناموفق بود") },
        { status: upstream.status, headers: retryAfterHeaders(upstream) },
      );
    }

    return NextResponse.json(data, {
      status: upstream.status,
      headers: retryAfterHeaders(upstream),
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور برقرار نشد" },
      { status: 502 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (invalidOrigin(request)) {
    return NextResponse.json(
      { message: "درخواست غیرمجاز است" },
      { status: 403 },
    );
  }

  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return unauthorized();
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "درخواست نامعتبر است" },
      { status: 400 },
    );
  }

  try {
    const upstream = await apiFetch(request, `${API_BASE}/api/admin/users`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Origin: WEB_ORIGIN,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const data = await readJson(upstream);

    if (!upstream.ok) {
      return NextResponse.json(
        { message: safeError(data, "ایجاد مدیر جدید ناموفق بود") },
        { status: upstream.status, headers: retryAfterHeaders(upstream) },
      );
    }

    return NextResponse.json(data, {
      status: upstream.status,
      headers: retryAfterHeaders(upstream),
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور برقرار نشد" },
      { status: 502 },
    );
  }
}