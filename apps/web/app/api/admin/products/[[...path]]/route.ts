import { NextRequest, NextResponse } from "next/server";
import { API_BASE, WEB_ORIGIN } from "@/lib/server-auth";
import { apiFetch } from "@/lib/client-ip";

type RouteContext = {
  params: Promise<{
    path?: string[];
  }>;
};

async function proxyProductsRequest(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse> {
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return NextResponse.json(
      { message: "برای دسترسی به این بخش وارد حساب کاربری شوید." },
      { status: 401 },
    );
  }

  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");

    if (origin !== WEB_ORIGIN) {
      return NextResponse.json(
        { message: "درخواست غیرمجاز است." },
        { status: 403 },
      );
    }
  }

  const { path = [] } = await context.params;

  const apiPath = path
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const baseUrl = API_BASE.replace(/\/+$/, "");
  const query = request.nextUrl.search;

  const targetUrl = `${baseUrl}/api/admin/products${apiPath ? `/${apiPath}` : ""
    }${query}`;

  const headers = new Headers();

  headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("Accept", request.headers.get("accept") || "application/json");

  const contentType = request.headers.get("content-type");

  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  const requestOptions: RequestInit = {
    method: request.method,
    headers,
    cache: "no-store",
  };

  if (!["GET", "HEAD"].includes(request.method)) {
    requestOptions.body = await request.arrayBuffer();
  }

  try {
    const upstream = await apiFetch(request, targetUrl, requestOptions);

    const responseHeaders = new Headers();
    const upstreamContentType = upstream.headers.get("content-type");
    const contentDisposition = upstream.headers.get("content-disposition");

    if (upstreamContentType) {
      responseHeaders.set("Content-Type", upstreamContentType);
    }

    if (contentDisposition) {
      responseHeaders.set("Content-Disposition", contentDisposition);
    }

    responseHeaders.set("Cache-Control", "no-store");

  const retryAfter = upstream.headers.get("retry-after");

  if (retryAfter) {
    responseHeaders.set("Retry-After", retryAfter);
  }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      { message: "ارتباط با سرور محصولات برقرار نشد." },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyProductsRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyProductsRequest(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyProductsRequest(request, context);
}

export async function PUT(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyProductsRequest(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyProductsRequest(request, context);
}
