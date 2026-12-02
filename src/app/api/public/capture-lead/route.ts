import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl } from "@/lib/api-auth";
import { AUDIT_COPY, getAuditLocale } from "@/lib/geo/audit-localization";
import { autoFulfillInboundAuditLead, captureInboundAuditLead } from "@/lib/outreach";
import { shouldExcludeTelemetry, verifyAuditReceipt } from "@/lib/telemetry";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildShareableAuditReportUrl } from "@/lib/white-label";
import { attachLeadEmailToVisitorSession } from "@/lib/visitor-tracking";

const snapshotSchema = z
  .object({
    origin: z.string().max(240).optional(),
    targetUrl: z.string().max(300).optional(),
    ttfbMs: z.number().int().min(0).max(120000).optional(),
    checks: z
      .array(
        z.object({
          id: z.string().max(64).optional(),
          label: z.string().max(160),
          passed: z.boolean(),
          detail: z.string().max(400),
        })
      )
      .max(20)
      .optional(),
    botPermissions: z
      .union([
        z.record(z.string().max(40), z.string().max(40)),
        z
          .array(
            z.object({
              bot: z.string().max(40),
              engine: z.string().max(80).optional(),
              allowed: z.boolean(),
            })
          )
          .max(20),
      ])
      .optional(),
    topRecommendations: z
      .array(
        z.object({
          severity: z.string().max(32),
          title: z.string().max(200),
          detail: z.string().max(600),
        })
      )
      .max(12)
      .optional(),
    industryPk: z
      .object({
        sectorNameZh: z.string().max(120),
        sectorNameEn: z.string().max(120),
        leaderName: z.string().max(120),
        leaderDomain: z.string().max(160),
        leaderScore: z.number().int().min(0).max(100),
        sectorAvgScore: z.number().int().min(0).max(100),
        scoreGap: z.number().int().min(-100).max(100),
        potentialScore: z.number().int().min(0).max(100),
        businessSummaryZh: z.string().max(600),
        businessSummaryEn: z.string().max(600),
      })
      .nullable()
      .optional(),
    remediationPreview: z
      .object({
        title: z.string().max(200),
        filename: z.string().max(120),
        code: z.string().max(5000),
      })
      .nullable()
      .optional(),
  })
  .optional();

const captureSchema = z.object({
  email: z.string().trim().max(254).email("请输入有效的接收邮箱"),
  companyName: z.string().trim().max(120).optional().default(""),
  contactIntent: z.enum(["audit_followup", "agency_pilot"]).optional().default("audit_followup"),
  locale: z.enum(["en", "zh"]).optional(),
  consent: z.literal(true, {
    error: "请先同意保存邮箱和本次体检结果，以便联系你提供修复建议",
  }),
  auditToken: z.string().min(1, "请先完成体检").max(8192),
  sessionId: z.string().max(52).optional(),
  reportSnapshot: snapshotSchema,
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

  const baseUrl = getBaseUrl(req);
  const normalizedBots = parsed.data.reportSnapshot?.botPermissions
    ? Array.isArray(parsed.data.reportSnapshot.botPermissions)
      ? Object.fromEntries(
          parsed.data.reportSnapshot.botPermissions.map((b) => [
            b.bot,
            b.allowed ? "allowed" : "blocked",
          ])
        )
      : parsed.data.reportSnapshot.botPermissions
    : undefined;
  const snapshotJson = parsed.data.reportSnapshot
    ? JSON.stringify({
        ...parsed.data.reportSnapshot,
        ...(normalizedBots ? { botPermissions: normalizedBots } : {}),
        // Always anchor canonical target & score to the server-signed audit receipt
        targetUrl: receipt.websiteUrl || parsed.data.reportSnapshot.targetUrl || "",
        overallScore: receipt.auditScore,
        grade: receipt.auditGrade,
        locale,
        capturedAt: new Date().toISOString(),
      }).slice(0, 19_500)
    : undefined;

  const lead = captureInboundAuditLead({
    email: parsed.data.email,
    companyName: parsed.data.companyName || undefined,
    contactIntent: parsed.data.contactIntent,
    websiteUrl: receipt.websiteUrl,
    auditScore: receipt.auditScore,
    auditGrade: receipt.auditGrade,
    auditMissing: receipt.auditMissing,
    ...(snapshotJson ? { auditSnapshotJson: snapshotJson } : {}),
    attribution: receipt.attribution,
    consent: true,
    consentEvidence: `public-audit-${parsed.data.contactIntent}-v2 (${locale})`,
    baseUrl,
    telemetryHeaders: req.headers,
  });

  if (!lead) {
    return NextResponse.json({ error: "线索保存暂不可用" }, { status: 500 });
  }

  const reportEmail = lead.email || parsed.data.email;
  if (parsed.data.sessionId && !shouldExcludeTelemetry(req.headers)) {
    attachLeadEmailToVisitorSession(parsed.data.sessionId, reportEmail);
  }
  const reportUrl = buildShareableAuditReportUrl(baseUrl, lead.id, reportEmail);

  let autoEmailSent = false;
  if (!shouldExcludeTelemetry(req.headers)) {
    const autoRes = await autoFulfillInboundAuditLead({
      leadId: lead.id,
      locale,
      baseUrl,
    }).catch(() => ({ sent: false, reason: "auto_send_error" }));
    autoEmailSent = autoRes.sent;
  }

  return NextResponse.json({
    ok: true,
    autoEmailSent,
    reportUrl,
    message: autoEmailSent
      ? locale === "en"
        ? "Saved and emailed your full PDF diagnosis report! Open it below or check your inbox."
        : "完整诊断报告已生成并同步发送至你的邮箱，可立即点击下方按钮打开或保存为 PDF。"
      : AUDIT_COPY[locale].success,
  });
}
