import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ArrowLeft,
  Bot,
  Building2,
  CheckCircle2,
  ExternalLink,
  Send,
  Share2,
  Sparkles,
} from "lucide-react";
import { getBrandById, getPublishedArticleBySlug, incrementArticleViews } from "@/lib/db";
import { InlineQuickAuditBar } from "@/components/InlineQuickAuditBar";
import { StickyArticleAuditBar } from "@/components/StickyArticleAuditBar";
import { markdownToCleanHtml } from "@/lib/geo/generator";
import {
  BRAND_ANNOUNCEMENT_SLUG,
  enrichArticleJsonLdWithBrandContinuity,
  isOfficialPlatformBrand,
} from "@/lib/geo/schema";
import { buildArticleSocialPack } from "@/lib/geo/social-pack";
import { AI_ENGINES } from "@/lib/geo/weights";
import { shouldExcludeTelemetry, recordTelemetryEvent } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await context.params;
  const article = getPublishedArticleBySlug(slug);
  if (!article) {
    return { title: "Article Not Found — WorkAgent GEO" };
  }
  const canonical = `/p/${encodeURIComponent(article.slug)}`;
  const image = `/api/og?title=${encodeURIComponent(article.title)}`;
  return {
    alternates: { canonical },
    title: `${article.title} — WorkAgent GEO Hub`,
    description: article.summary || article.directAnswerCapsule,
    keywords: article.targetKeyword,
    openGraph: {
      title: article.title,
      description: article.summary || article.directAnswerCapsule,
      type: "article",
      url: canonical,
      images: [{ url: image, width: 1200, height: 630, alt: article.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description: article.summary || article.directAnswerCapsule,
      images: [image],
    },
  };
}

export default async function PublicGeoArticlePage(context: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await context.params;
  const article = getPublishedArticleBySlug(slug);
  if (!article) {
    notFound();
  }

  const hdrs = await headers();
  if (!shouldExcludeTelemetry(hdrs)) incrementArticleViews(article.id);
  recordTelemetryEvent({
    headers: hdrs,
    eventType: "article_view",
    path: `/p/${article.slug}`,
    userAgent: hdrs.get("user-agent") || "",
    referer: hdrs.get("referer") || "",
    meta: `GEO ${article.geoScore}/100`,
  });

  const isEnglish = !/[\u4e00-\u9fff]/.test(article.title);
  const brand = getBrandById(article.brandId);
  const bodyHtml = markdownToCleanHtml(article.markdownContent);
  const baseUrl = (process.env.APP_URL || "https://geo.workagentpro.com").replace(/\/$/, "");
  const canonicalUrl = `${baseUrl}/p/${encodeURIComponent(article.slug)}`;
  const socialPack = buildArticleSocialPack({
    title: article.title,
    capsule: article.directAnswerCapsule || article.summary,
    articleUrl: canonicalUrl,
    language: isEnglish ? "en" : "zh",
    geoScore: article.geoScore,
    campaign: article.slug.slice(0, 48),
  });

  const auditHref = isEnglish
    ? `/audit?lang=en&utm_source=article&utm_medium=cta&utm_campaign=${encodeURIComponent(article.slug.slice(0, 48))}`
    : `/audit?utm_source=article&utm_medium=cta&utm_campaign=${encodeURIComponent(article.slug.slice(0, 48))}`;

  const enrichedJsonLd = article.jsonLd
    ? enrichArticleJsonLdWithBrandContinuity(article.jsonLd)
    : "";
  const isOfficialArticle = !brand || isOfficialPlatformBrand(brand.name) || isOfficialPlatformBrand(brand.companyName);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Real Schema.org JSON-LD for AI & Search Crawlers (enriched with WorkAgent GEO + alternateName GeoPulse Studio) */}
      {enrichedJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: enrichedJsonLd }}
        />
      )}

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link
            href={isEnglish ? "/hub?lang=en" : "/hub"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            {isEnglish ? "Back to GEO Guides Hub" : "返回 GEO 专栏目录"}
          </Link>
          <div className="flex items-center gap-4 text-xs font-medium text-slate-500">
            <Link
              href={isEnglish ? "/proof?lang=en" : "/proof"}
              className="hover:text-indigo-600"
            >
              {isEnglish ? "Live Proof" : "真实实证"}
            </Link>
            <a href="/llms.txt" target="_blank" className="hover:text-indigo-600">
              /llms.txt
            </a>
            <Link
              href={isEnglish ? "/login?lang=en" : "/app"}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEnglish ? "WorkAgent GEO Workspace" : "WorkAgent GEO 工作台"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-8 px-6 py-10 lg:grid-cols-[1fr_290px]">
        <article className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs sm:p-10">
          <header className="border-b border-slate-100 pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {brand && (
                <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
                  {brand.category}
                </span>
              )}
              <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                {isEnglish
                  ? `Heuristic Structure Score ${article.geoScore}/100`
                  : `GEO 结构评分 ${article.geoScore}/100`}
              </span>
              <span className="text-slate-400">
                {isEnglish ? "Updated: " : "更新日期："}
                {new Date(article.updatedAt).toLocaleDateString(isEnglish ? "en-US" : "zh-CN")}
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
              {article.title}
            </h1>

            {/* Brand Continuity & Author Attribution Byline (preserves trust & entity mapping for crawlers/readers) */}
            {isOfficialArticle && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <span>
                  {isEnglish
                    ? "Published by WorkAgent GEO (formerly GeoPulse Studio · part of workagentpro.com)"
                    : "署名发布：WorkAgent GEO（原 GeoPulse Studio · 隶属 workagentpro.com）"}
                </span>
                {article.slug !== BRAND_ANNOUNCEMENT_SLUG && (
                  <Link
                    href={`/p/${BRAND_ANNOUNCEMENT_SLUG}`}
                    className="font-semibold text-indigo-700 hover:underline"
                  >
                    {isEnglish ? "Brand Unification Notice →" : "查看品牌升级声明 →"}
                  </Link>
                )}
              </div>
            )}

            {/* Direct Answer Citation Capsule */}
            <section
              aria-label="Direct Answer Summary"
              className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
                <Bot className="h-4 w-4" />
                {isEnglish ? "Direct Answer Summary" : "核心直答摘要（AI 引用胶囊）"}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-800">
                {article.directAnswerCapsule}
              </p>
            </section>

            {/* High-Conversion Inline 3s Audit Input Bar (zero extra click friction) */}
            <InlineQuickAuditBar
              locale={isEnglish ? "en" : "zh"}
              campaignSlug={article.slug}
              variant="light"
            />
          </header>

          {/* Main Semantic Body */}
          <div
            className="geo-prose mt-6"
            dangerouslySetInnerHTML={{ __html: bodyHtml }}
          />

          {/* Structured FAQ Schema Visible Block */}
          {article.faqs.length > 0 && (
            <section className="mt-10 border-t border-slate-200 pt-8">
              <h2 className="text-lg font-bold text-slate-900">
                {isEnglish
                  ? "Frequently Asked Questions (FAQPage Schema)"
                  : "结构化问答索引（FAQPage Schema）"}
              </h2>
              <dl className="mt-4 space-y-4">
                {article.faqs.map((faq, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <dt className="text-sm font-bold text-slate-900">
                      Q{idx + 1}: {faq.question}
                    </dt>
                    <dd className="mt-1.5 text-sm leading-relaxed text-slate-700">
                      {faq.answer}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* 1-Click Multi-Platform Social Distribution Bar (X & Telegram) */}
          <section className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <span className="font-semibold text-slate-700">
              {isEnglish
                ? "Found this guide useful? Share it with your team on X or Telegram:"
                : "觉得这篇实测指南有帮助？一键分享到 X 或 Telegram 社群："}
            </span>
            <div className="flex flex-wrap gap-2">
              <a
                href={socialPack.xIntentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
              >
                <Share2 className="h-3.5 w-3.5" />
                {isEnglish ? "Post on X" : "分享到 X"}
              </a>
              <a
                href={socialPack.telegramShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white hover:bg-sky-500"
              >
                <Send className="h-3.5 w-3.5" />
                {isEnglish ? "Share on Telegram" : "转发到 Telegram"}
              </a>
            </div>
          </section>

          {/* Language-Aware Conversion CTA (no inflated timing/ranking promises) */}
          <section className="mt-8 rounded-2xl border border-indigo-200 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 text-white">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              WorkAgent GEO · Open-Source Technical Audit & Zero-Token Draft Workspace
            </div>
            <h2 className="mt-1.5 text-lg font-extrabold">
              {isEnglish
                ? "Check your website’s AI readiness free in 30 seconds"
                : "30 秒免登录检测官网 AI 收录分，一键领取专属修复包"}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {isEnglish
                ? "Run a free, no-login check of robots.txt rules, /llms.txt, HTML readability, and JSON-LD — then sign up free (+6 credits) to generate industry-matched GEO articles."
                : "免登录即可免费体检 robots.txt、/llms.txt、HTML 首屏与 JSON-LD 配置；免费注册工作台（送 6 积分）即可解锁全行业 GEO 写文与 9 平台分发。"}
            </p>
            <InlineQuickAuditBar
              locale={isEnglish ? "en" : "zh"}
              campaignSlug={article.slug}
              variant="dark"
            />
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href={auditHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                {isEnglish ? "Run Free Technical Audit →" : "免费运行官网技术体检 →"}
              </Link>
              <Link
                href={isEnglish ? "/login?mode=register&lang=en&next=%2Fapp%3Ftab%3Dstudio" : "/login?mode=register&next=%2Fapp%3Ftab%3Dstudio"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-400"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {isEnglish ? "Sign Up to Write (+6 Credits)" : "免费注册写文（送 6 积分）"}
              </Link>
              <Link
                href={isEnglish ? "/?lang=en#pricing" : "/#pricing"}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20"
              >
                {isEnglish ? "Plans & Agency Workspace" : "查看商用方案与工作台"}
              </Link>
            </div>
          </section>
        </article>

        {/* Right Sidebar: Brand Entity Fact Card & AI Readiness */}
        <aside className="space-y-5">
          {brand && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600">
                <Building2 className="h-4 w-4" />
                {isEnglish ? "Brand Entity Profile" : "品牌实体知识卡片"}
              </div>
              <h2 className="mt-2 text-base font-bold text-slate-900">{brand.name}</h2>
              <p className="text-xs text-slate-500">
                {brand.companyName || brand.name} · {brand.productName}
              </p>
              <p className="mt-3 text-xs leading-relaxed text-slate-700">{brand.oneLiner}</p>

              <dl className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                <div>
                  <dt className="font-semibold text-slate-500">
                    {isEnglish ? "Target Audience" : "适用对象"}
                  </dt>
                  <dd className="mt-0.5 text-slate-800">{brand.targetAudience}</dd>
                </div>
                {brand.pricingInfo && (
                  <div>
                    <dt className="font-semibold text-slate-500">
                      {isEnglish ? "Pricing Note" : "参考定价"}
                    </dt>
                    <dd className="mt-0.5 text-slate-800">{brand.pricingInfo}</dd>
                  </div>
                )}
                {brand.websiteUrl && (
                  <div>
                    <dt className="font-semibold text-slate-500">
                      {isEnglish ? "Official Website" : "官方链接"}
                    </dt>
                    <dd className="mt-0.5">
                      <a
                        href={brand.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                      >
                        {isEnglish ? "Visit Website" : "访问官网"} <ExternalLink className="h-3 w-3" />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              {isEnglish ? "Heuristic Profile Breakdown" : "多 AI 引擎结构启发式评分"}
            </div>
            <div className="mt-3 space-y-2.5">
              {(Object.keys(AI_ENGINES) as Array<keyof typeof AI_ENGINES>).map((id) => {
                const score = article.engineScores[id] ?? article.geoScore;
                return (
                  <div key={id}>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600">{AI_ENGINES[id].shortName}</span>
                      <span className="font-semibold text-slate-900">{score}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              {isEnglish
                ? "Includes embedded Schema.org JSON-LD (Article + FAQPage). Scores reflect internal structural checks, not guaranteed search rankings."
                : "本页已嵌入 Schema.org JSON-LD（Article + FAQPage）。评分反映内部结构检查，不代表收录或排名保证。"}
            </div>
          </div>
        </aside>
      </main>
      <div className="h-20" aria-hidden="true" />
      <StickyArticleAuditBar locale={isEnglish ? "en" : "zh"} campaignSlug={article.slug} />
    </div>
  );
}
