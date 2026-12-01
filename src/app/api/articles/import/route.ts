import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { createArticle, getBrandById } from "@/lib/db";
import { auditGeoContent } from "@/lib/geo/scorer";
import { buildGeoJsonLd, buildSemanticArticleSlug } from "@/lib/geo/schema";
import { blendEngineWeights } from "@/lib/geo/weights";
import { parseExternalAiMarkdown } from "@/lib/geo/prompt-pack";
import { formatSafetyBlockMessage, inspectArticleContentSafety } from "@/lib/content-safety";
import { checkRateLimit } from "@/lib/rate-limit";
import type { AIEngineId, ArticleArchetype } from "@/types/geo";

const importSchema = z.object({
  brandId: z.string().min(1),
  title: z.string().max(200).optional().default(""),
  slug: z.string().max(100).optional().default(""),
  summary: z.string().max(320).optional().default(""),
  directAnswerCapsule: z.string().max(600).optional().default(""),
  markdownContent: z.string().min(30, "请粘贴至少 30 字的文章正文"),
  archetype: z
    .enum([
      "category_guide",
      "comparison_matrix",
      "buyers_checklist",
      "howto_playbook",
      "faq_hub",
      "case_benchmark",
    ])
    .optional()
    .default("category_guide"),
  faqs: z
    .array(z.object({ question: z.string().min(1).max(240), answer: z.string().min(1).max(1200) }))
    .max(12)
    .optional(),
  status: z.enum(["draft", "published"]).optional().default("draft"),
  targetEngines: z
    .array(z.enum(["doubao", "deepseek", "chatgpt", "perplexity", "gemini"]))
    .min(1)
    .default(["doubao", "deepseek", "chatgpt"]),
  targetKeyword: z.string().max(160).optional().default(""),
  smartParse: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  if (user.role !== "admin") {
    const rl = checkRateLimit({ key: `import:${user.id}`, limit: 10, windowMs: 60 * 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `导入频率超出安全限制，请 ${rl.retryAfterSec} 秒后再试` },
        { status: 429 }
      );
    }
  }

  try {
    const body = await req.json();
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "导入内容格式有误" },
        { status: 400 }
      );
    }

    const brand = getBrandById(parsed.data.brandId);
    if (!brand || brand.userId !== user.id) {
      return NextResponse.json({ error: "品牌档案不存在" }, { status: 404 });
    }

    const engines = parsed.data.targetEngines as AIEngineId[];
    const weights = blendEngineWeights(engines);

    const extracted = parsed.data.smartParse
      ? parseExternalAiMarkdown(parsed.data.markdownContent)
      : {
          title: parsed.data.title,
          directAnswerCapsule: "",
          markdownContent: parsed.data.markdownContent,
          faqs: [],
        };

    const finalTitle = parsed.data.title.trim() || extracted.title || `${brand.name} GEO 文章`;
    const finalCapsule = parsed.data.directAnswerCapsule.trim() || extracted.directAnswerCapsule;
    const finalMarkdown = extracted.markdownContent;
    const finalFaqs =
      parsed.data.faqs && parsed.data.faqs.length > 0 ? parsed.data.faqs : extracted.faqs;

    const safety = inspectArticleContentSafety({
      title: finalTitle,
      summary: parsed.data.summary,
      directAnswerCapsule: finalCapsule,
      markdownContent: finalMarkdown,
      faqs: finalFaqs,
      brand,
      mode: parsed.data.status === "published" ? "publish" : "draft",
      isAdmin: user.role === "admin",
    });
    if (!safety.passed) {
      return NextResponse.json(
        { error: formatSafetyBlockMessage(safety), safety },
        { status: 422 }
      );
    }

    const slug = buildSemanticArticleSlug({
      explicitSlug: parsed.data.slug,
      title: finalTitle,
      targetKeyword: parsed.data.targetKeyword || brand.category,
      brandName: brand.name,
    });
    const summary =
      parsed.data.summary.trim() ||
      (finalCapsule || finalMarkdown).replace(/[#>*`|]/g, "").trim().slice(0, 160);

    const jsonLd = buildGeoJsonLd({
      title: finalTitle,
      slug,
      summary,
      directAnswerCapsule: finalCapsule,
      targetKeyword: parsed.data.targetKeyword || brand.category,
      faqs: finalFaqs,
      brand,
      baseUrl: getBaseUrl(req),
    });

    const audit = auditGeoContent({
      title: finalTitle,
      slug,
      summary,
      targetKeyword: parsed.data.targetKeyword || brand.category,
      directAnswerCapsule: finalCapsule,
      markdownContent: finalMarkdown,
      faqs: finalFaqs,
      jsonLd,
      brand,
      weights,
    });

    const article = createArticle(user.id, {
      brandId: brand.id,
      title: finalTitle,
      slug,
      summary,
      archetype: parsed.data.archetype as ArticleArchetype,
      targetEngines: engines,
      customWeights: weights,
      targetChannel: "geo_hub",
      targetKeyword: parsed.data.targetKeyword || brand.category,
      directAnswerCapsule: finalCapsule,
      markdownContent: finalMarkdown,
      faqs: finalFaqs,
      comparisonTable: null,
      jsonLd,
      geoScore: audit.overallScore,
      engineScores: audit.engineScores,
      dimensionScores: audit.dimensionScores,
      status: parsed.data.status,
      generationMode: "builtin",
      publishedAt: parsed.data.status === "published" ? new Date().toISOString() : null,
    });

    return NextResponse.json(
      {
        article,
        audit,
        extractedFaqCount: finalFaqs.length,
        extractedCapsule: Boolean(finalCapsule),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "文章导入失败" },
      { status: 500 }
    );
  }
}
