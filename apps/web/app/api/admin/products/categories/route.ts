
import { NextRequest, NextResponse } from "next/server";
import { API_BASE } from "@/lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const baseUrl = API_BASE.replace(/\/+$/, "");

  try {
    const upstream = await apiFetch(
      request,
      `${baseUrl}/api/products/categories`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
      },
    );

    const data = await upstream.arrayBuffer();

    return new NextResponse(data, {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ||
          "application/json",
        "Cache-Control": "no-store",
        ...retryAfterHeaders(upstream),
      },
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور دسته‌بندی‌ها برقرار نشد." },
      { status: 502 },
    );
  }
}