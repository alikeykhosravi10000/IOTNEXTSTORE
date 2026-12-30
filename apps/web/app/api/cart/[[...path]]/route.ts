import { NextRequest, NextResponse } from "next/server";
import { API_BASE, WEB_ORIGIN } from "@/lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ path?: string[] }>;
};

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

  return apiFetch(request, targetUrl, options);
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

  // proxy.ts has already renewed the session when that was needed
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 },
    );
  }

  try {
    const { path = [] } = await context.params;

    const apiPath = path
      .map((segment) => encodeURIComponent(segment))
      .join("/");

    const baseUrl = API_BASE.replace(/\/+$/, "");

    const targetUrl =
      `${baseUrl}/api/cart` +
      `${apiPath ? `/${apiPath}` : ""}` +
      request.nextUrl.search;

    const upstream = await sendCartRequest(
      request,
      targetUrl,
      accessToken,
    );

    return new NextResponse(upstream.body, {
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
