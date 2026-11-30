import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { getArticleById, getBrandById } from "@/lib/db";
import { formatArticleForWechatHtml } from "@/lib/geo/wechat-formatter";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  const { id } = await context.params;

  const article = getArticleById(id);
  if (!article || (article.userId !== user.id && user.role !== "admin")) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  const brand = getBrandById(article.brandId);
  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const canonicalUrl = `${baseUrl}/p/${article.slug}`;
  const ogImageUrl = `${baseUrl}/api/og?title=${encodeURIComponent(article.title.slice(0, 64))}`;
  const html = formatArticleForWechatHtml({
    title: article.title,
    directAnswerCapsule: article.directAnswerCapsule,
    markdownContent: article.markdownContent,
    faqs: article.faqs,
    canonicalUrl,
    brandName: brand?.name || "GeoPulse Studio",
  });

  const digest = (article.summary || article.directAnswerCapsule || article.title)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 118);

  return NextResponse.json({
    articleId: article.id,
    title: article.title.slice(0, 64),
    digest,
    canonicalUrl,
    ogImageUrl,
    html,
  });
}
