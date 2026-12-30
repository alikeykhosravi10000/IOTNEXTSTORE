
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  WEB_ORIGIN,
  readJson,
  safeError,
} from "../../../../../lib/server-auth";
import { apiFetch, retryAfterHeaders } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    path?: string[];
  }>;
};

function jsonError(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

function invalidOrigin(request: NextRequest) {
  return request.headers.get("origin") !== WEB_ORIGIN;
}

async function proxyRequest(
  request: NextRequest,
  context: RouteContext,
  method: "GET" | "POST" | "PATCH",
) {
  const accessToken = request.cookies.get("iotnext_access")?.value;

  if (!accessToken) {
    return jsonError("Authentication is required.", 401);
  }

  if (method !== "GET" && invalidOrigin(request)) {
    return jsonError("Invalid request origin.", 403);
  }

  try {
    const params = await context.params;
    const path = params.path ?? [];

    if (
      !Array.isArray(path) ||
      path.some((segment) => !/^[a-zA-Z0-9_-]+$/.test(segment))
    ) {
      return jsonError("Invalid warehouse request path.", 400);
    }

    const apiPath = path.length > 0 ? `/${path.join("/")}` : "";
    const query = request.nextUrl.searchParams.toString();

    const url =
      `${API_BASE}/api/admin/warehouse${apiPath}` +
      (query ? `?${query}` : "");

    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    };

    let body: string | undefined;

    if (method !== "GET") {
      let requestBody: unknown;

      try {
        requestBody = await request.json();
      } catch {
        return jsonError("Invalid request body.", 400);
      }

      headers["Content-Type"] = "application/json";
      headers["Origin"] = WEB_ORIGIN;

      body = JSON.stringify(requestBody);
    }

    const upstream = await apiFetch(request, url, {
      method,
      headers,
      body,
      cache: "no-store",
    });

    const data = await readJson(upstream);

    if (!upstream.ok) {
      return NextResponse.json(
        {
          message: safeError(
            data,
            "Warehouse request failed.",
          ),
        },
        {
          status: upstream.status,
        headers: retryAfterHeaders(upstream),
        },
      );
    }

    return NextResponse.json(data, {
      status: upstream.status,
      headers: retryAfterHeaders(upstream),
    });
  } catch (error) {
    console.error("[Warehouse Proxy Error]", error);

    return jsonError(
      "Could not connect to the API server.",
      502,
    );
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyRequest(request, context, "GET");
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyRequest(request, context, "POST");
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  return proxyRequest(request, context, "PATCH");
}
