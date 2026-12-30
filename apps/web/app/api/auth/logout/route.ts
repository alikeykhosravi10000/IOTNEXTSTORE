
import { NextRequest, NextResponse } from "next/server";

import {
  API_BASE,
  WEB_ORIGIN,
  clearAuthCookies,
} from "../../../../lib/server-auth";
import { apiFetch } from "@/lib/client-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get("iotnext_refresh")?.value;

  try {
    if (refreshToken) {
      await apiFetch(request, `${API_BASE}/api/auth/logout`, {
        method: "POST",
        headers: {
          Origin: WEB_ORIGIN,
          Cookie: `iotnext_refresh=${refreshToken}`,
        },
        cache: "no-store",
      });
    }
  } catch {
    // در صورت قطع بودن API، کوکی‌های مرورگر همچنان پاک می‌شوند.
  }

  const response = NextResponse.json({ success: true });

  clearAuthCookies(response);

  return response;
}