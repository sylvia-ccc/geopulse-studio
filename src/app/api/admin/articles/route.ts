import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  forbiddenAdminPermissionResponse,
  hasAnyAdminPermission,
} from "@/lib/admin-permissions";
import { inspectGeoArticleSafety } from "@/lib/content-safety";
import { getArticleById, getBrandById, getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["content_manage", "orders"])) {
    return forbiddenAdminPermissionResponse("全站文章内容审核与上下架");
  }

  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const statusFilter = (req.nextUrl.searchParams.get("status") || "").trim().toLowerCase();

  const rows = getDb()
    .prepare(
      `SELECT a.id, a.user_id, a.brand_id, a.title, a.slug, a.summary, a.target_keyword,
              a.geo_score, a.status, a.views, a.published_at, a.created_at, a.updated_at,
              u.email AS author_email, u.name AS author_name, b.name AS brand_name
       FROM articles a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN brands b ON b.id = a.brand_id
       ORDER BY a.updated_at DESC
       LIMIT 150`
    )
    .all();

  const items = rows
    .map((r) => {
      const id = String(r.id);
      const art = getArticleById(id);
      const brand = art ? getBrandById(art.brandId) : null;
      const safety = art
        ? inspectGeoArticleSafety(art, { brand, mode: "publish", isAdmin: false })
        : null;
      return {
        id,
        userId: String(r.user_id),
        authorEmail: String(r.author_email || ""),
        authorName: String(r.author_name || ""),
        brandName: String(r.brand_name || ""),
        title: String(r.title),
        slug: String(r.slug),
        targetKeyword: String(r.target_keyword || ""),
        geoScore: Number(r.geo_score || 0),
        status: String(r.status) as "published" | "draft",
        views: Number(r.views || 0),
        publishedAt: r.published_at ? String(r.published_at) : null,
        updatedAt: String(r.updated_at),
        safetyPassed: safety ? safety.passed : true,
        safetyRiskLevel: safety ? safety.riskLevel : "safe",
        safetyBlockers: safety
          ? safety.violations.filter((v) => v.severity === "block").map((v) => v.category)
          : [],
        safetyWarnings: safety
          ? safety.violations.filter((v) => v.severity === "warn").map((v) => v.category)
          : [],
      };
    })
    .filter((item) => {
      if (statusFilter === "published" && item.status !== "published") return false;
      if (statusFilter === "draft" && item.status !== "draft") return false;
      if (statusFilter === "flagged" && item.safetyPassed) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) ||
          item.authorEmail.toLowerCase().includes(q) ||
          item.targetKeyword.toLowerCase().includes(q)
        );
      }
      return true;
    });

  return NextResponse.json({ articles: items });
}

const patchSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["unpublish", "publish", "safety_scan"]),
});

export async function PATCH(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["content_manage", "orders"])) {
    return forbiddenAdminPermissionResponse("全站文章内容审核与上下架");
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "文章审核操作参数无效" }, { status: 400 });
  }

  const article = getArticleById(parsed.data.id);
  if (!article) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }
  const brand = getBrandById(article.brandId);
  const safety = inspectGeoArticleSafety(article, {
    brand,
    mode: "publish",
    isAdmin: false,
  });

  if (parsed.data.action === "safety_scan") {
    return NextResponse.json({ ok: true, safety });
  }

  const now = new Date().toISOString();
  if (parsed.data.action === "unpublish") {
    getDb()
      .prepare("UPDATE articles SET status = 'draft', updated_at = ? WHERE id = ?")
      .run(now, article.id);
    return NextResponse.json({
      ok: true,
      status: "draft",
      message: `已强制下架《${article.title}》为草稿状态`,
    });
  }

  // publish
  getDb()
    .prepare(
      "UPDATE articles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?"
    )
    .run(now, now, article.id);
  return NextResponse.json({
    ok: true,
    status: "published",
    safety,
    message: `已重新上架《${article.title}》至公开专栏`,
  });
}

export async function DELETE(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["content_manage", "orders"])) {
    return forbiddenAdminPermissionResponse("全站文章内容审核与上下架");
  }

  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "缺少文章 id" }, { status: 400 });
  const article = getArticleById(id);
  if (!article) return NextResponse.json({ error: "文章不存在" }, { status: 404 });

  getDb().prepare("DELETE FROM articles WHERE id = ?").run(id);
  return NextResponse.json({
    ok: true,
    message: `已永久删除文章《${article.title}》`,
  });
}
