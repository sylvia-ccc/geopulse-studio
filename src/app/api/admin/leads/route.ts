import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  forbiddenAdminPermissionResponse,
  hasAnyAdminPermission,
} from "@/lib/admin-permissions";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "orders", "analytics"])) {
    return forbiddenAdminPermissionResponse("潜客线索 CRM 管理");
  }

  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const statusFilter = (req.nextUrl.searchParams.get("status") || "").trim().toLowerCase();

  const rows = getDb()
    .prepare(
      `SELECT id, company_name, contact_name, email, website_url, segment, audit_score,
              status, source, consent_status, contact_intent, source_note, created_at, updated_at
       FROM outreach_leads
       ORDER BY created_at DESC
       LIMIT 200`
    )
    .all();

  const leads = rows
    .map((r) => ({
      id: String(r.id),
      companyName: String(r.company_name || ""),
      contactName: String(r.contact_name || ""),
      email: String(r.email || ""),
      websiteUrl: String(r.website_url || ""),
      segment: String(r.segment || ""),
      auditScore:
        r.audit_score !== null && r.audit_score !== undefined ? Number(r.audit_score) : null,
      status: String(r.status || "new"),
      source: String(r.source || ""),
      consentStatus: String(r.consent_status || "unknown"),
      contactIntent: String(r.contact_intent || ""),
      sourceNote: String(r.source_note || ""),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at || r.created_at),
    }))
    .filter((l) => {
      if (statusFilter && l.status.toLowerCase() !== statusFilter) return false;
      if (q) {
        return (
          l.email.toLowerCase().includes(q) ||
          l.companyName.toLowerCase().includes(q) ||
          l.contactName.toLowerCase().includes(q) ||
          l.websiteUrl.toLowerCase().includes(q)
        );
      }
      return true;
    });

  return NextResponse.json({ leads });
}

const patchSchema = z.object({
  id: z.string().min(1),
  status: z
    .enum(["new", "audited", "contacted", "qualified", "replied", "converted", "won", "archived", "unsubscribed"])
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
  const existing = db.prepare("SELECT id, status, source_note FROM outreach_leads WHERE id = ?").get(parsed.data.id);
  if (!existing) {
    return NextResponse.json({ error: "线索不存在" }, { status: 404 });
  }

  const nextStatus = parsed.data.status ?? String(existing.status || "new");
  const nextNote = parsed.data.sourceNote !== undefined ? parsed.data.sourceNote.trim() : String(existing.source_note || "");
  db.prepare(
    "UPDATE outreach_leads SET status = ?, source_note = ?, updated_at = ? WHERE id = ?"
  ).run(nextStatus, nextNote, new Date().toISOString(), parsed.data.id);

  return NextResponse.json({
    ok: true,
    id: parsed.data.id,
    status: nextStatus,
    sourceNote: nextNote,
    message: "已保存线索跟进状态",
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
