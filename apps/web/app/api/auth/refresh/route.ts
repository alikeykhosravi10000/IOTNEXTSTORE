import { NextRequest, NextResponse } from "next/server";

import {
  refreshSession,
  sessionExpiredResponse,
  sessionUnavailableResponse,
  setAuthCookies,
} from "../../../../lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get("iotnext_refresh")?.value;

  if (!refreshToken) {
    return sessionExpiredResponse();
  }

  const result = await refreshSession(request, refreshToken);

  if (result.status === "invalid") {
    return sessionExpiredResponse();
  }

  if (result.status === "unavailable") {
    return sessionUnavailableResponse(
      result.httpStatus,
      result.retryAfter,
    );
  }

  const response = NextResponse.json({ success: true });

  setAuthCookies(
    response,
    result.session.accessToken,
    result.session.refreshToken,
    result.session.maxAge,
  );

  return response;
}
