import { NextRequest, NextResponse } from "next/server";
import { API_BASE } from "@/lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

type RouteContext = {
  params: Promise<{ identifier: string }>;
};

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    const { identifier } = await context.params;
    const baseUrl = API_BASE.replace(/\/+$/, "");

    const targetUrl =
      `${baseUrl}/api/products/${encodeURIComponent(identifier)}` +
      request.nextUrl.search;

    const upstream = await apiFetch(request, targetUrl, {
      method: "GET",
      headers: {
        Accept: request.headers.get("accept") || "application/json",
      },
      cache: "no-store",
    });

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") || "application/json",
        "Cache-Control": "no-store",
        ...retryAfterHeaders(upstream),
      },
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور محصولات برقرار نشد." },
      { status: 502 },
    );
  }
}
