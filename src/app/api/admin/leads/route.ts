import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  forbiddenAdminPermissionResponse,
  hasAnyAdminPermission,
} from "@/lib/admin-permissions";
import { findUserByEmail, getDb } from "@/lib/db";
import {
  approveOutreachLead,
  buildPersonalizedAuditEmail,
  createOutreachLead,
  getOutreachEmailConfig,
  getOutreachLeadById,
  sendOutreachEmailToLead,
  updateOutreachLead,
} from "@/lib/outreach";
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
              last_sent_at, click_count, created_at, updated_at
       FROM outreach_leads
       ORDER BY updated_at DESC, created_at DESC
       LIMIT 200`
    )
    .all();

  const leads = rows
    .map((r) => {
      const id = String(r.id);
      const email = String(r.email || "");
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
        status: String(r.status || "new"),
        source: String(r.source || ""),
        consentStatus: String(r.consent_status || "unknown"),
        contactIntent: String(r.contact_intent || ""),
        sourceNote: String(r.source_note || ""),
        sourceUrl: String(r.source_url || ""),
        lastSentAt: r.last_sent_at ? String(r.last_sent_at) : null,
        clickCount: Number(r.click_count || 0),
        reportUrl: email ? buildShareableAuditReportUrl(baseUrl, id, email) : "",
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at || r.created_at),
      };
    })
    .filter((l) => {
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
    visitorSessions,
    visitorStats,
    emailProviderReady:
      emailCfg.provider !== "none" &&
      (emailCfg.provider === "webhook"
        ? Boolean(emailCfg.webhookUrl)
        : Boolean(emailCfg.apiKeySecret && emailCfg.fromEmail)),
  });
}

const promoteSchema = z.object({
  action: z.literal("promote_prospect"),
  websiteUrl: z.string().trim().min(3).max(260),
  companyName: z.string().trim().max(120).optional().default(""),
  auditScore: z.number().int().min(0).max(100).nullable().optional(),
  auditGrade: z.string().trim().max(8).optional().default(""),
  behaviorNote: z.string().trim().max(400).optional().default(""),
});

const followupSchema = z.object({
  action: z.literal("send_followup"),
  leadId: z.string().trim().min(1),
  email: z.string().trim().max(254).email("请输入合法的收件邮箱").optional(),
  locale: z.enum(["zh", "en"]).optional().default("zh"),
});

const postSchema = z.discriminatedUnion("action", [promoteSchema, followupSchema]);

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

    const primaryEmail = contactInfo.emails[0] || "";
    const now = new Date().toISOString();
    const noteParts = [
      parsed.data.behaviorNote,
      contactInfo.emails.length > 0
        ? `自动探测公开商务邮箱：${contactInfo.emails.join(", ")}`
        : `未在首页检测到公开邮箱，联系页：${contactInfo.contactPageUrl}`,
    ].filter(Boolean);
    const mergedNote = noteParts.join(" | ").slice(0, 480);

    let leadId = existingRow?.id || "";
    if (leadId) {
      const existing = getOutreachLeadById(leadId);
      if (existing) {
        const nextEmail = existing.email || primaryEmail;
        db.prepare(
          `UPDATE outreach_leads
           SET email = CASE WHEN email = '' AND ? != '' THEN ? ELSE email END,
               audit_score = COALESCE(?, audit_score),
               audit_grade = CASE WHEN ? != '' THEN ? ELSE audit_grade END,
               source_url = CASE WHEN source_url = '' THEN ? ELSE source_url END,
               source_note = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(
          nextEmail,
          nextEmail,
          parsed.data.auditScore ?? null,
          parsed.data.auditGrade || "",
          parsed.data.auditGrade || "",
          contactInfo.contactPageUrl,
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
             status = 'audited',
             source_url = ?,
             source_note = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        parsed.data.auditScore ?? null,
        parsed.data.auditGrade || "",
        contactInfo.contactPageUrl,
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
      reportUrl,
      message:
        contactInfo.emails.length > 0
          ? `已转入潜客库并自动探测到公开邮箱：${contactInfo.emails[0]}（可直接一键发送诊断邮件）`
          : `已转入潜客库（该站未公开邮箱，已附联系页链接，可手动补充邮箱或通过联系页触达）`,
    });
  }

  // action === "send_followup"
  const lead = getOutreachLeadById(parsed.data.leadId);
  if (!lead) {
    return NextResponse.json({ ok: false, error: "潜客线索不存在" }, { status: 404 });
  }
  const targetEmail = (parsed.data.email || lead.email || "").trim().toLowerCase();
  if (!targetEmail) {
    return NextResponse.json(
      { ok: false, error: "该潜客暂无联系邮箱，请先在列表中填写或探测邮箱后再发送" },
      { status: 400 }
    );
  }

  const emailCfg = getOutreachEmailConfig();
  const reportUrl = buildShareableAuditReportUrl(baseUrl, lead.id, targetEmail);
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
  });

  const consentEvidence =
    lead.consentEvidence?.trim() ||
    `admin-1click-followup:${actor.email}:${new Date().toISOString()}`;

  // Update email + fresh diagnosis draft + explicit operator confirmation on the lead
  const updated = updateOutreachLead(lead.id, lead.userId, {
    email: targetEmail,
    emailSubject: draft.subject,
    emailBody: draft.body,
    consentStatus: "opted_in",
    consentEvidence,
    sourceUrl: lead.sourceUrl || lead.websiteUrl,
  });
  if (!updated) {
    return NextResponse.json({ ok: false, error: "更新潜客草稿失败" }, { status: 500 });
  }

  // Record explicit administrator approval hash before sending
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
    message: `已成功向 ${targetEmail} 发送专属诊断报告邮件（附 PDF 报告链接）`,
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
