
import { NextRequest, NextResponse } from "next/server";
import {
  API_BASE,
  WEB_ORIGIN,
  readJson,
  safeError,
} from "../../../../../../lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  if (request.headers.get("origin") !== WEB_ORIGIN) {
    return NextResponse.json(
      { message: "درخواست غیرمجاز است" },
      { status: 403 },
    );
  }

  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return NextResponse.json(
      { message: "احراز هویت لازم است" },
      { status: 401 },
    );
  }

  const { id } = await context.params;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    return NextResponse.json(
      { message: "شناسه مدیر نامعتبر است" },
      { status: 400 },
    );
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
    const upstream = await apiFetch(
      request,
      `${API_BASE}/api/admin/users/${encodeURIComponent(id)}/roles`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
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
        {
          message: safeError(
            data,
            "تغییر نقش‌های مدیر ناموفق بود",
          ),
        },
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