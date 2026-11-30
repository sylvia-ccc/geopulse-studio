import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl } from "@/lib/api-auth";
import { AUDIT_COPY, getAuditLocale } from "@/lib/geo/audit-localization";
import { autoFulfillInboundAuditLead, captureInboundAuditLead } from "@/lib/outreach";
import { shouldExcludeTelemetry, verifyAuditReceipt } from "@/lib/telemetry";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const captureSchema = z.object({
  email: z.string().trim().max(254).email("请输入有效的接收邮箱"),
  companyName: z.string().trim().max(120).optional().default(""),
  contactIntent: z.enum(["audit_followup", "agency_pilot"]).optional().default("audit_followup"),
  locale: z.enum(["en", "zh"]).optional(),
  consent: z.literal(true, {
    error: "请先同意保存邮箱和本次体检结果，以便联系你提供修复建议",
  }),
  auditToken: z.string().min(1, "请先完成体检").max(8192),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `lead-cap:${ip}`, limit: 6, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ error: "提交过于频繁，请稍后再试" }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = captureSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "请输入合法的邮箱地址" },
      { status: 400 }
    );
  }

  const locale = getAuditLocale(parsed.data.locale);
  const receipt = verifyAuditReceipt(parsed.data.auditToken);
  if (!receipt) {
    return NextResponse.json(
      {
        error:
          locale === "en"
            ? "Your audit token is invalid or expired. Run the audit again before submitting."
            : "体检结果已过期或无效，请重新运行体检后提交",
      },
      { status: 400 }
    );
  }

  const lead = captureInboundAuditLead({
    email: parsed.data.email,
    companyName: parsed.data.companyName || undefined,
    contactIntent: parsed.data.contactIntent,
    websiteUrl: receipt.websiteUrl,
    auditScore: receipt.auditScore,
    auditGrade: receipt.auditGrade,
    auditMissing: receipt.auditMissing,
    attribution: receipt.attribution,
    consent: true,
    consentEvidence: `public-audit-${parsed.data.contactIntent}-v2 (${locale})`,
    baseUrl: getBaseUrl(req),
    telemetryHeaders: req.headers,
  });

  if (!lead) {
    return NextResponse.json({ error: "线索保存暂不可用" }, { status: 500 });
  }

  let autoEmailSent = false;
  if (!shouldExcludeTelemetry(req.headers)) {
    const autoRes = await autoFulfillInboundAuditLead({
      leadId: lead.id,
      locale,
      baseUrl: getBaseUrl(req),
    }).catch(() => ({ sent: false, reason: "auto_send_error" }));
    autoEmailSent = autoRes.sent;
  }

  return NextResponse.json({
    ok: true,
    autoEmailSent,
    message: autoEmailSent
      ? locale === "en"
        ? "Saved and emailed your personalized audit remediation summary! Check your inbox (and spam folder)."
        : "已保存并自动发送定制修复报告邮件至你的邮箱，请查收（如未收到请检查垃圾箱）。"
      : AUDIT_COPY[locale].success,
  });
}
