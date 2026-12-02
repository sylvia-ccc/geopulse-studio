import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  forbiddenAdminPermissionResponse,
  hasAnyAdminPermission,
} from "@/lib/admin-permissions";
import { findUserByEmail, getDb } from "@/lib/db";
import { runLiveSiteGeoAudit } from "@/lib/geo/site-auditor";
import { localizeSiteRecommendations } from "@/lib/geo/audit-localization";
import {
  approveOutreachLead,
  buildPersonalizedAuditEmail,
  createOutreachLead,
  getOutreachEmailConfig,
  getOutreachLeadById,
  sendOutreachEmailToLead,
  updateOutreachLead,
} from "@/lib/outreach";
import { searchPublicBusinessContacts } from "@/lib/public-contact-search";
import { syncHistoricalAuditedProspects } from "@/lib/auto-prospect-harvest";
import {
  discoverPublicContactForDomain,
  listVisitorProspectSessions,
} from "@/lib/visitor-tracking";
import { buildShareableAuditReportUrl } from "@/lib/white-label";

export const dynamic = "force-dynamic";

function resolveOwnerAdminId(actorId: string): string {
  const ownerEmail = process.env.ADMIN_EMAIL || "";
  if (ownerEmail) {
    const owner = findUserByEmail(ownerEmail);
    if (owner) return owner.id;
  }
  return actorId;
}

export async function GET(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "orders", "analytics"])) {
    return forbiddenAdminPermissionResponse("潜客线索 CRM 管理");
  }

  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const statusFilter = (req.nextUrl.searchParams.get("status") || "").trim().toLowerCase();
  const days = Math.max(1, Math.min(90, Number(req.nextUrl.searchParams.get("days") || 30) || 30));
  const baseUrl = getBaseUrl(req);

  const rows = getDb()
    .prepare(
      `SELECT id, company_name, contact_name, email, website_url, segment, audit_score, audit_grade,
              status, source, consent_status, contact_intent, source_note, source_url,
              email_subject, unsubscribed, last_sent_at, click_count, created_at, updated_at
       FROM outreach_leads
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 200`
    )
    .all();

  const allLeads = rows.map((r) => {
    const id = String(r.id);
    const email = String(r.email || "");
    const status = String(r.status || "new");
    const unsubscribed = Boolean(Number(r.unsubscribed || 0));
    const readyToSend =
      Boolean(email.trim()) &&
      !unsubscribed &&
      ["new", "audited"].includes(status.toLowerCase());
    return {
      id,
      companyName: String(r.company_name || ""),
      contactName: String(r.contact_name || ""),
      email,
      websiteUrl: String(r.website_url || ""),
      segment: String(r.segment || ""),
      auditScore:
        r.audit_score !== null && r.audit_score !== undefined ? Number(r.audit_score) : null,
      auditGrade: String(r.audit_grade || ""),
      status,
      source: String(r.source || ""),
      consentStatus: String(r.consent_status || "unknown"),
      contactIntent: String(r.contact_intent || ""),
      sourceNote: String(r.source_note || ""),
      sourceUrl: String(r.source_url || ""),
      hasPreDraft: Boolean(String(r.email_subject || "").trim()),
      unsubscribed,
      readyToSend,
      lastSentAt: r.last_sent_at ? String(r.last_sent_at) : null,
      clickCount: Number(r.click_count || 0),
      reportUrl: email ? buildShareableAuditReportUrl(baseUrl, id, email) : "",
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at || r.created_at),
    };
  });

  const readyToSendCount = allLeads.filter((l) => l.readyToSend).length;
  const autoHarvestedCount = allLeads.filter((l) => l.source === "auto_audit_harvest").length;

  const leads = allLeads.filter((l) => {
      if (statusFilter && l.status.toLowerCase() !== statusFilter) return false;
      if (q) {
        return (
          l.email.toLowerCase().includes(q) ||
          l.companyName.toLowerCase().includes(q) ||
          l.contactName.toLowerCase().includes(q) ||
          l.websiteUrl.toLowerCase().includes(q) ||
          l.sourceNote.toLowerCase().includes(q)
        );
      }
      return true;
    });

  const { sessions: visitorSessions, stats: visitorStats } = listVisitorProspectSessions(days, 80);
  const emailCfg = getOutreachEmailConfig();

  return NextResponse.json({
    leads,
    readyToSendCount,
    autoHarvestedCount,
    visitorSessions,
    visitorStats,
    emailProviderReady:
      emailCfg.provider !== "none" &&
      (emailCfg.provider === "webhook"
        ? Boolean(emailCfg.webhookUrl)
        : Boolean(emailCfg.apiKeySecret && emailCfg.fromEmail)),
    webSearchEnhanced: Boolean(
      process.env.SERPER_API_KEY?.trim() || process.env.BRAVE_SEARCH_API_KEY?.trim()
    ),
  });
}

const searchContactsSchema = z.object({
  action: z.literal("search_public_contacts"),
  query: z.string().trim().min(2, "请输入公司名或官网域名").max(160),
  runAudit: z.boolean().optional().default(true),
});

const promoteSchema = z.object({
  action: z.literal("promote_prospect"),
  websiteUrl: z.string().trim().min(3).max(260),
  companyName: z.string().trim().max(120).optional().default(""),
  preferredEmail: z.string().trim().max(254).optional().default(""),
  auditScore: z.number().int().min(0).max(100).nullable().optional(),
  auditGrade: z.string().trim().max(8).optional().default(""),
  auditMissing: z.array(z.string().max(180)).max(8).optional(),
  behaviorNote: z.string().trim().max(400).optional().default(""),
  contactSourceUrl: z.string().trim().max(300).optional().default(""),
});

const draftFollowupSchema = z.object({
  action: z.literal("draft_followup"),
  leadId: z.string().trim().min(1),
  email: z.string().trim().max(254).optional(),
  locale: z.enum(["zh", "en"]).optional().default("zh"),
});

const followupSchema = z.object({
  action: z.literal("send_followup"),
  leadId: z.string().trim().min(1),
  email: z.string().trim().max(254).email("请输入合法的收件邮箱").optional(),
  subject: z.string().trim().min(3).max(200).optional(),
  body: z.string().trim().min(10).max(8000).optional(),
  locale: z.enum(["zh", "en"]).optional().default("zh"),
});

const syncAuditedSchema = z.object({
  action: z.literal("sync_audited_prospects"),
  limit: z.number().int().min(1).max(12).optional().default(8),
});

const postSchema = z.discriminatedUnion("action", [
  searchContactsSchema,
  promoteSchema,
  draftFollowupSchema,
  followupSchema,
  syncAuditedSchema,
]);

export async function POST(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "orders"])) {
    return forbiddenAdminPermissionResponse("潜客线索发现与一键跟进");
  }

  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "操作参数无效" },
      { status: 400 }
    );
  }

  const baseUrl = getBaseUrl(req);
  const ownerId = resolveOwnerAdminId(actor.id);

  // 0. Batch-scan recent external audited websites, harvest public emails & pre-draft WorkAgent GEO emails
  if (parsed.data.action === "sync_audited_prospects") {
    const summary = await syncHistoricalAuditedProspects(baseUrl, parsed.data.limit);
    return NextResponse.json({
      ok: true,
      ...summary,
      message:
        summary.scannedCount === 0
          ? "近 30 天体检过的外部官网均已收录并带有邮箱，无需重复扫描"
          : `已自动扫描 ${summary.scannedCount} 个体检官网，收录 ${summary.harvestedCount} 家企业（其中 ${summary.withEmailCount} 家已自动匹配公开邮箱并生成待发草稿）`,
    });
  }

  // 1. Multi-source public business email search (+ optional live GEO audit)
  if (parsed.data.action === "search_public_contacts") {
    try {
      const searchRes = await searchPublicBusinessContacts(parsed.data.query);
      let auditPreview: {
        score: number;
        grade: string;
        missing: string[];
      } | null = null;

      if (parsed.data.runAudit) {
        const audit = await runLiveSiteGeoAudit(searchRes.websiteUrl).catch(() => null);
        if (audit) {
          const recs = localizeSiteRecommendations(audit, "zh");
          auditPreview = {
            score: audit.overallScore,
            grade: audit.grade,
            missing: recs.slice(0, 5).map((r) => r.title),
          };
        }
      }

      return NextResponse.json({
        ok: true,
        result: searchRes,
        auditPreview,
      });
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "公开联系信息检索失败" },
        { status: 400 }
      );
    }
  }

  // 2. Promote prospect into unified CRM (auto-discovering public emails when preferredEmail omitted)
  if (parsed.data.action === "promote_prospect") {
    let contactInfo: Awaited<ReturnType<typeof discoverPublicContactForDomain>>;
    try {
      contactInfo = await discoverPublicContactForDomain(parsed.data.websiteUrl);
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "官网地址不合法" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existingRow = db
      .prepare(
        `SELECT id FROM outreach_leads
         WHERE LOWER(website_url) LIKE ? OR LOWER(company_name) = ?
         ORDER BY updated_at DESC LIMIT 1`
      )
      .get(`%${contactInfo.domain}%`, contactInfo.domain) as { id?: string } | undefined;

    const primaryEmail =
      parsed.data.preferredEmail?.trim().toLowerCase() || contactInfo.emails[0] || "";
    const now = new Date().toISOString();
    const noteParts = [
      parsed.data.behaviorNote,
      contactInfo.mailServerProvider ? `邮局：${contactInfo.mailServerProvider}` : "",
      contactInfo.emails.length > 0
        ? `全网公开探测邮箱：${contactInfo.emails.slice(0, 4).join(", ")}`
        : `未直接检出公开邮箱，联系页：${contactInfo.contactPageUrl}`,
    ].filter(Boolean);
    const mergedNote = noteParts.join(" | ").slice(0, 480);
    const missingJson =
      parsed.data.auditMissing && parsed.data.auditMissing.length > 0
        ? JSON.stringify(parsed.data.auditMissing)
        : "";
    const sourceUrl = parsed.data.contactSourceUrl || contactInfo.contactPageUrl;

    let leadId = existingRow?.id || "";
    if (leadId) {
      const existing = getOutreachLeadById(leadId);
      if (existing) {
        const nextEmail = parsed.data.preferredEmail?.trim().toLowerCase() || existing.email || primaryEmail;
        db.prepare(
          `UPDATE outreach_leads
           SET email = CASE WHEN ? != '' THEN ? ELSE email END,
               audit_score = COALESCE(?, audit_score),
               audit_grade = CASE WHEN ? != '' THEN ? ELSE audit_grade END,
               audit_missing_json = CASE WHEN ? != '' THEN ? ELSE audit_missing_json END,
               source_url = CASE WHEN ? != '' THEN ? ELSE source_url END,
               source_note = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(
          nextEmail,
          nextEmail,
          parsed.data.auditScore ?? null,
          parsed.data.auditGrade || "",
          parsed.data.auditGrade || "",
          missingJson,
          missingJson,
          sourceUrl,
          sourceUrl,
          mergedNote,
          now,
          leadId
        );
      }
    } else {
      const created = createOutreachLead(ownerId, {
        companyName: parsed.data.companyName || contactInfo.domain,
        email: primaryEmail,
        websiteUrl: contactInfo.websiteUrl,
        segment: "saas_growth",
        contactIntent: "audit_followup",
      });
      leadId = created.id;
      db.prepare(
        `UPDATE outreach_leads
         SET source = 'visitor_radar',
             audit_score = ?,
             audit_grade = ?,
             audit_missing_json = CASE WHEN ? != '' THEN ? ELSE audit_missing_json END,
             status = 'audited',
             source_url = ?,
             source_note = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        parsed.data.auditScore ?? null,
        parsed.data.auditGrade || "",
        missingJson,
        missingJson,
        sourceUrl,
        mergedNote,
        now,
        leadId
      );
    }

    const lead = getOutreachLeadById(leadId)!;
    const reportUrl = lead.email ? buildShareableAuditReportUrl(baseUrl, lead.id, lead.email) : "";
    return NextResponse.json({
      ok: true,
      lead,
      discoveredEmails: contactInfo.emails,
      contactPageUrl: contactInfo.contactPageUrl,
      mailServerProvider: contactInfo.mailServerProvider,
      reportUrl,
      message: primaryEmail
        ? `已转入潜客库并关联公开邮箱：${primaryEmail}（邮局：${contactInfo.mailServerProvider}），可立即定制发送针对性诊断邮件`
        : `已转入潜客库（该站未检出明文邮箱，已保留联系页与全网快捷搜链）`,
    });
  }

  // 3. Build editable targeted outreach email draft for admin composer
  if (parsed.data.action === "draft_followup") {
    const lead = getOutreachLeadById(parsed.data.leadId);
    if (!lead) {
      return NextResponse.json({ ok: false, error: "潜客线索不存在" }, { status: 404 });
    }
    const targetEmail = (parsed.data.email || lead.email || "").trim().toLowerCase();
    const emailCfg = getOutreachEmailConfig();
    const reportUrl = targetEmail
      ? buildShareableAuditReportUrl(baseUrl, lead.id, targetEmail)
      : "";
    const draft = buildPersonalizedAuditEmail({
      leadId: lead.id,
      companyName: lead.companyName || lead.websiteUrl,
      contactName: lead.contactName,
      websiteUrl: lead.websiteUrl,
      segment: lead.segment,
      auditScore: lead.auditScore ?? 0,
      auditGrade: lead.auditGrade || "C",
      auditMissing: lead.auditMissing,
      baseUrl,
      senderBrand: emailCfg.fromName || "WorkAgent GEO",
      locale: parsed.data.locale,
      reportUrl,
      isProactiveOutreach: lead.source !== "inbound_audit",
    });
    return NextResponse.json({
      ok: true,
      email: targetEmail,
      subject: draft.subject,
      body: draft.body,
      reportUrl,
    });
  }

  // 4. action === "send_followup" (supports both 1-click default and custom targeted subject/body)
  const lead = getOutreachLeadById(parsed.data.leadId);
  if (!lead) {
    return NextResponse.json({ ok: false, error: "潜客线索不存在" }, { status: 404 });
  }
  const targetEmail = (parsed.data.email || lead.email || "").trim().toLowerCase();
  if (!targetEmail) {
    return NextResponse.json(
      { ok: false, error: "该潜客暂无联系邮箱，请先通过「全网公开查邮箱」检索或手动填写" },
      { status: 400 }
    );
  }

  const emailCfg = getOutreachEmailConfig();
  const reportUrl = buildShareableAuditReportUrl(baseUrl, lead.id, targetEmail);
  const autoDraft = buildPersonalizedAuditEmail({
    leadId: lead.id,
    companyName: lead.companyName || lead.websiteUrl,
    contactName: lead.contactName,
    websiteUrl: lead.websiteUrl,
    segment: lead.segment,
    auditScore: lead.auditScore ?? 0,
    auditGrade: lead.auditGrade || "C",
    auditMissing: lead.auditMissing,
    baseUrl,
    senderBrand: emailCfg.fromName || "WorkAgent GEO",
    locale: parsed.data.locale,
    reportUrl,
    isProactiveOutreach: lead.source !== "inbound_audit",
  });

  const finalSubject = parsed.data.subject?.trim() || autoDraft.subject;
  const finalBody = parsed.data.body?.trim() || autoDraft.body;
  const consentEvidence =
    lead.consentEvidence?.trim() ||
    `admin-1click-followup:${actor.email}:${new Date().toISOString()}`;

  const updated = updateOutreachLead(lead.id, lead.userId, {
    email: targetEmail,
    emailSubject: finalSubject,
    emailBody: finalBody,
    consentStatus: "opted_in",
    consentEvidence,
    sourceUrl: lead.sourceUrl || lead.websiteUrl,
  });
  if (!updated) {
    return NextResponse.json({ ok: false, error: "更新潜客草稿失败" }, { status: 500 });
  }

  const approved = approveOutreachLead(updated.id, updated.userId, {
    email: updated.email,
    emailSubject: updated.emailSubject,
    emailBody: updated.emailBody,
    consentStatus: updated.consentStatus,
    consentEvidence: updated.consentEvidence,
    contactIntent: updated.contactIntent,
    sourceUrl: updated.sourceUrl,
    sourceNote: updated.sourceNote,
  });
  if (!approved.ok) {
    return NextResponse.json({ ok: false, error: approved.error }, { status: 400 });
  }

  const sendRes = await sendOutreachEmailToLead({
    leadId: approved.lead.id,
    userId: approved.lead.userId,
    baseUrl,
    approvalHash: approved.lead.approvalHash,
  });
  if (!sendRes.ok) {
    return NextResponse.json({ ok: false, error: sendRes.error }, { status: 502 });
  }

  getDb()
    .prepare("UPDATE outreach_leads SET status = 'contacted', updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), lead.id);

  return NextResponse.json({
    ok: true,
    messageId: sendRes.messageId,
    reportUrl,
    message: `已成功向 ${targetEmail} 发送针对性诊断邮件（含专属 PDF 报告链接）`,
  });
}

const patchSchema = z.object({
  id: z.string().min(1),
  email: z.string().trim().max(254).optional(),
  status: z
    .enum([
      "new",
      "audited",
      "emailed",
      "contacted",
      "qualified",
      "replied",
      "converted",
      "won",
      "archived",
      "unsubscribed",
    ])
    .optional(),
  sourceNote: z.string().max(500).optional(),
});

export async function PATCH(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "orders"])) {
    return forbiddenAdminPermissionResponse("潜客线索 CRM 管理");
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "线索更新参数无效" }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id, email, status, source_note FROM outreach_leads WHERE id = ?")
    .get(parsed.data.id) as { id: string; email: string; status: string; source_note: string } | undefined;
  if (!existing) {
    return NextResponse.json({ error: "线索不存在" }, { status: 404 });
  }

  const nextEmail =
    parsed.data.email !== undefined ? parsed.data.email.trim().toLowerCase() : String(existing.email || "");
  const nextStatus = parsed.data.status ?? String(existing.status || "new");
  const nextNote =
    parsed.data.sourceNote !== undefined
      ? parsed.data.sourceNote.trim()
      : String(existing.source_note || "");

  db.prepare(
    "UPDATE outreach_leads SET email = ?, status = ?, source_note = ?, updated_at = ? WHERE id = ?"
  ).run(nextEmail, nextStatus, nextNote, new Date().toISOString(), parsed.data.id);

  return NextResponse.json({
    ok: true,
    id: parsed.data.id,
    email: nextEmail,
    status: nextStatus,
    sourceNote: nextNote,
    message: "已保存线索信息与跟进状态",
  });
}

export async function DELETE(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "orders"])) {
    return forbiddenAdminPermissionResponse("潜客线索 CRM 管理");
  }

  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "缺少线索 id" }, { status: 400 });
  const res = getDb().prepare("DELETE FROM outreach_leads WHERE id = ?").run(id);
  if (!Number(res.changes || 0)) {
    return NextResponse.json({ error: "线索不存在" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, message: "已删除该条线索" });
}
