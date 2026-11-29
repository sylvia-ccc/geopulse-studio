import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser } from "@/lib/api-auth";
import {
  getEmailProviderStatus,
  refreshResendDeliveryStatuses,
  triggerResendDomainVerification,
} from "@/lib/email-provider-status";

export const dynamic = "force-dynamic";

async function requireAdmin(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || user.role !== "admin" || user.email === "demo@geopulse.ai") return null;
  return user;
}

const forbidden = () =>
  NextResponse.json({ error: "邮件服务商域名与投递核查仅限站点管理员" }, { status: 403 });

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return forbidden();
  const status = await getEmailProviderStatus();
  return NextResponse.json({ status });
}

const actionSchema = z.object({
  action: z.enum(["verify_domain", "refresh_delivery"]),
});

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return forbidden();
  const body = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "无效的操作类型" }, { status: 400 });
  }

  if (parsed.data.action === "verify_domain") {
    const result = await triggerResendDomainVerification();
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  const result = await refreshResendDeliveryStatuses(admin.id);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
