
import { NextRequest } from "next/server";
import { proxyCustomerAuth } from "../../../../../../lib/server-customer-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return proxyCustomerAuth(request, "password/reset");
}
