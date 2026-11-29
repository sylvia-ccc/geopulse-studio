import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  approveOutreachLead,
  auditLeadAndGenerateDraft,
  createOutreachLead,
  deleteOutreachLead,
  draftFollowupForLead,
  listOutreachLeads,
  updateOutreachLead,
} from "@/lib/outreach";

const optionalEmailSchema = z
  .union([z.literal(""), z.string().trim().email("请输入合法的收件人邮箱")])
  .optional()
  .default("");

const createLeadSchema = z
  .object({
    companyName: z.string().trim().max(120).optional().default(""),
    contactName: z.string().trim().max(80).optional().default(""),
    email: optionalEmailSchema,
    websiteUrl: z.string().trim().max(260).optional().default(""),
    sourceUrl: z.string().trim().max(300).optional().default(""),
    sourceNote: z.string().trim().max(600).optional().default(""),
    contactIntent: z.enum(["agency_pilot", "audit_followup"]).optional().default("agency_pilot"),
    segment: z
      .enum(["agency_white_label", "saas_growth", "strategic_acquirer"])
      .optional()
      .default("agency_white_label"),
  })
  .refine(
    (data) => Boolean(data.email) || Boolean(data.companyName && data.websiteUrl),
    { message: "请填写公司名称与官网，或提供一个已核对的有效邮箱" }
  );

const bulkSchema = z.object({
  bulkText: z.string().min(3).max(20000),
  sourceUrl: z.string().trim().max(300).optional().default(""),
  sourceNote: z.string().trim().max(600).optional().default(""),
  contactIntent: z.enum(["agency_pilot", "audit_followup"]).optional().default("agency_pilot"),
  segment: z
    .enum(["agency_white_label", "saas_growth", "strategic_acquirer"])
    .optional()
    .default("agency_white_label"),
});

function csvCell(value: unknown): string {
  const raw = String(value ?? "").replace(/\r?\n/g, " ");
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  const leads = listOutreachLeads(user.id);
  if (req.nextUrl.searchParams.get("format") === "csv") {
    const header = [
      "id",
      "company_name",
      "contact_name",
      "email",
      "website_url",
      "segment",
      "source",
      "contact_intent",
      "consent_status",
      "consent_evidence",
      "audit_score",
      "audit_grade",
      "priority_tier",
      "status",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "referrer_host",
      "updated_at",
    ];
    const rows = leads.map((lead) =>
      [
        lead.id,
        lead.companyName,
        lead.contactName,
        lead.email,
        lead.websiteUrl,
        lead.segment,
        lead.source || "manual",
        lead.contactIntent || "audit_followup",
        lead.consentStatus || "unknown",
        lead.consentEvidence || "",
        lead.auditScore ?? "",
        lead.auditGrade || "",
        lead.priorityTier || "",
        lead.status,
        lead.attribution?.source || "",
        lead.attribution?.medium || "",
        lead.attribution?.campaign || "",
        lead.attribution?.referrerHost || "",
        lead.updatedAt,
      ]
        .map(csvCell)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n") + "\n";
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="geopulse-outreach-leads.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return NextResponse.json({ leads });
}

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "请求参数无效" }, { status: 400 });
  }

  if (typeof body.bulkText === "string") {
    const parsed = bulkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "批量导入文本格式无效" }, { status: 400 });
    }
    const lines = parsed.data.bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 50);

    const created = [];
    for (const line of lines) {
      // Supported format: Company, ContactName, Email (optional), WebsiteUrl
      const parts = line.split(/[,\t]/).map((p) => p.trim());
      const rawEmail = parts.find((p) => p.includes("@")) || "";
      const emailPart = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : "";
      const urlPart =
        parts.find(
          (p) =>
            /^https?:\/\//i.test(p) ||
            (p.includes(".") && !p.includes("@") && p !== parts[0])
        ) || "";
      const companyName =
        parts[0] && parts[0] !== emailPart && parts[0] !== urlPart
          ? parts[0]
          : emailPart
            ? emailPart.split("@")[1]
            : urlPart.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
      const contactName =
        parts[1] && parts[1] !== emailPart && parts[1] !== urlPart ? parts[1] : "";

      if (!emailPart && !(companyName && urlPart)) continue;

      created.push(
        createOutreachLead(user.id, {
          companyName,
          contactName,
          email: emailPart,
          websiteUrl: urlPart,
          segment: parsed.data.segment,
          sourceUrl: parsed.data.sourceUrl,
          sourceNote: parsed.data.sourceNote,
          contactIntent: parsed.data.contactIntent,
        })
      );
    }

    if (created.length === 0) {
      return NextResponse.json(
        { error: "未解析到有效记录，请按「公司名, 联系人, 邮箱(可留空), 官网URL」每行一条填写" },
        { status: 400 }
      );
    }
    return NextResponse.json({ createdCount: created.length, leads: created }, { status: 201 });
  }

  const parsed = createLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "线索参数无效" },
      { status: 400 }
    );
  }
  const companyName =
    parsed.data.companyName || parsed.data.email.split("@")[1] || "Research Candidate";
  const lead = createOutreachLead(user.id, { ...parsed.data, companyName });
  return NextResponse.json({ lead }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const rawBody = await req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return NextResponse.json({ error: "请求参数无效" }, { status: 400 });
  }
  const body = rawBody as {
    id?: string;
    ids?: string[];
    action?: "audit_and_draft" | "batch_audit" | "draft_followup" | "approve" | "update";
    expectedSnapshot?: unknown;
  };

  if (body.action === "batch_audit") {
    const parsedIds = z.array(z.string().min(1).max(100)).min(1).max(8).safeParse(body.ids);
    if (!parsedIds.success) {
      return NextResponse.json({ error: "请选择1至8条线索进行体检" }, { status: 400 });
    }
    const baseUrl = getBaseUrl(req);
    const allLeads = listOutreachLeads(user.id);
    const targetLeads = allLeads.filter((l) => parsedIds.data.includes(l.id));

    if (targetLeads.length === 0) {
      return NextResponse.json(
        { error: "没有需要体检的新线索（请确保填写了官网 URL）" },
        { status: 400 }
      );
    }

    let okCount = 0;
    let failCount = 0;
    for (const lead of targetLeads) {
      const r = await auditLeadAndGenerateDraft(lead.id, user.id, baseUrl);
      if (r.ok) okCount += 1;
      else failCount += 1;
    }
    return NextResponse.json({
      ok: true,
      auditedCount: okCount,
      failedCount: failCount,
      leads: listOutreachLeads(user.id),
    });
  }

  if (!body.id) {
    return NextResponse.json({ error: "缺少线索 id" }, { status: 400 });
  }

  if (body.action === "audit_and_draft") {
    const res = await auditLeadAndGenerateDraft(body.id, user.id, getBaseUrl(req));
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ lead: res.lead });
  }

  if (body.action === "draft_followup") {
    const res = draftFollowupForLead(body.id, user.id, getBaseUrl(req));
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ lead: res.lead });
  }

  if (body.action === "approve") {
    const snapshot = z
      .object({
        email: z.string().email(),
        emailSubject: z.string().max(200),
        emailBody: z.string().max(20000),
        consentStatus: z.enum(["unknown", "opted_in"]),
        consentEvidence: z.string().max(1000),
        contactIntent: z.enum(["agency_pilot", "audit_followup"]).optional(),
        sourceUrl: z.string().max(300).optional(),
        sourceNote: z.string().max(600).optional(),
      })
      .safeParse(body.expectedSnapshot);
    if (!snapshot.success) {
      return NextResponse.json(
        { error: "缺少已检查的草稿快照或有效收件邮箱，请重新打开审核" },
        { status: 400 }
      );
    }
    const result = approveOutreachLead(body.id, user.id, snapshot.data);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  const fields = z
    .object({
      companyName: z.string().trim().min(1).max(120).optional(),
      contactName: z.string().trim().max(80).optional(),
      email: z.union([z.literal(""), z.string().trim().email("请输入合法的邮箱")]).optional(),
      websiteUrl: z.string().trim().max(260).optional(),
      sourceUrl: z.string().trim().max(300).optional(),
      sourceNote: z.string().trim().max(600).optional(),
      contactIntent: z.enum(["agency_pilot", "audit_followup"]).optional(),
      segment: z.enum(["agency_white_label", "saas_growth", "strategic_acquirer"]).optional(),
      emailSubject: z
        .string()
        .max(200)
        .refine((v) => !/[\r\n]/.test(v))
        .optional(),
      emailBody: z.string().max(20000).optional(),
      status: z.enum(["new", "audited", "emailed", "replied", "converted", "unsubscribed"]).optional(),
      consentStatus: z.enum(["unknown", "opted_in"]).optional(),
      consentEvidence: z.string().max(1000).optional(),
    })
    .safeParse(rawBody);
  if (!fields.success) {
    return NextResponse.json(
      { error: fields.error.issues[0]?.message || "线索更新参数无效" },
      { status: 400 }
    );
  }
  const updated = updateOutreachLead(body.id, user.id, fields.data);
  if (!updated) return NextResponse.json({ error: "线索不存在" }, { status: 404 });
  return NextResponse.json({ lead: updated });
}

export async function DELETE(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  return NextResponse.json({ ok: deleteOutreachLead(id, user.id) });
}
