import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { getArticleById, getBrandById } from "@/lib/db";
import { inspectArticleContentSafety, inspectGeoArticleSafety } from "@/lib/content-safety";

export const dynamic = "force-dynamic";

const checkSchema = z.object({
  articleId: z.string().optional(),
  brandId: z.string().optional(),
  title: z.string().max(240).optional(),
  summary: z.string().max(400).optional(),
  directAnswerCapsule: z.string().max(800).optional(),
  markdownContent: z.string().max(120000).optional(),
  faqs: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .max(20)
    .optional(),
  mode: z.enum(["draft", "publish", "external_dispatch"]).optional().default("publish"),
});

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const parsed = checkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "安全检测参数无效" }, { status: 400 });
  }

  const isAdmin = user.role === "admin";
  if (parsed.data.articleId) {
    const article = getArticleById(parsed.data.articleId);
    if (!article || article.userId !== user.id) {
      return NextResponse.json({ error: "文章不存在或无权检测" }, { status: 404 });
    }
    const brand = getBrandById(article.brandId);
    const report = inspectGeoArticleSafety(article, {
      brand,
      mode: parsed.data.mode,
      isAdmin,
    });
    return NextResponse.json({ report });
  }

  const brand = parsed.data.brandId ? getBrandById(parsed.data.brandId) : null;
  const safeBrand = brand && brand.userId === user.id ? brand : null;
  const report = inspectArticleContentSafety({
    title: parsed.data.title || "",
    summary: parsed.data.summary || "",
    directAnswerCapsule: parsed.data.directAnswerCapsule || "",
    markdownContent: parsed.data.markdownContent || "",
    faqs: parsed.data.faqs || [],
    brand: safeBrand,
    mode: parsed.data.mode,
    isAdmin,
  });
  return NextResponse.json({ report });
}
