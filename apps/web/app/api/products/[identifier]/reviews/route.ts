import { NextRequest, NextResponse } from "next/server";
import { API_BASE, WEB_ORIGIN } from "@/lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

type RouteContext = {
  params: Promise<{ identifier: string }>;
};

async function proxyReviews(
  request: NextRequest,
  context: RouteContext,
) {
  const isPost = request.method === "POST";
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (isPost && !accessToken) {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 },
    );
  }

  if (isPost) {
    const origin = request.headers.get("origin");

    if (origin !== WEB_ORIGIN) {
      return NextResponse.json(
        { message: "Invalid request origin." },
        { status: 403 },
      );
    }
  }

  try {
    const { identifier } = await context.params;
    const baseUrl = API_BASE.replace(/\/+$/, "");
    const targetUrl = `${baseUrl}/api/products/${encodeURIComponent(identifier)}/reviews${request.nextUrl.search}`;

    const headers = new Headers({
      Accept: request.headers.get("accept") || "application/json",
    });

    if (isPost) {
      headers.set("Authorization", `Bearer ${accessToken}`);
      headers.set(
        "Content-Type",
        request.headers.get("content-type") || "application/json",
      );
    }

    const options: RequestInit = {
      method: request.method,
      headers,
      cache: "no-store",
    };

    if (isPost) {
      options.body = await request.arrayBuffer();
    }

    const upstream = await apiFetch(request, targetUrl, options);

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Cache-Control": "no-store",
        ...retryAfterHeaders(upstream),
      },
    });
  } catch {
    return NextResponse.json(
      { message: "Could not connect to the reviews server." },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyReviews(request, context);
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyReviews(request, context);
}

