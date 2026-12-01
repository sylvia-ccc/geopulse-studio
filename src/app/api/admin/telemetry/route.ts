import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { getTelemetrySummary } from "@/lib/telemetry";

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "analytics")) {
    return forbiddenAdminPermissionResponse("全站数据大盘与选题线索");
  }
  const requested = Number(req.nextUrl.searchParams.get("days") || 7);
  const days = Number.isFinite(requested) ? Math.max(1, Math.min(30, Math.floor(requested))) : 7;
  return NextResponse.json({ days, telemetry: getTelemetrySummary(days), identityBasis: "user-agent-claim" }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
