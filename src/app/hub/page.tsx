import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight, Bot, Building2, FileText, Sparkles } from "lucide-react";
import { listAllPublicBrands, listPublishedArticleSummaries } from "@/lib/db";
import { AI_ENGINES } from "@/lib/geo/weights";
import { resolveRequestLocale } from "@/lib/geo/request-locale";

export const dynamic = "force-dynamic";
const title = "Public GEO Guides & Brand Directory";
const description =
  "Browse published technical GEO guides, structured brand documentation, FAQs, and machine-readable /llms.txt indexes.";
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/hub" },
  openGraph: {
    type: "website",
    url: "/hub",
    title,
    description,
    images: [{ url: "/api/og?title=Public%20GEO%20Article%20Hub", width: 1200, height: 630, alt: title }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/api/og?title=Public%20GEO%20Article%20Hub"],
  },
};

export default async function PublicHubPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  let reqHeaders: Headers | null = null;
  try {
    reqHeaders = await headers();
  } catch {
    reqHeaders = null;
  }
  const isEn = resolveRequestLocale(reqHeaders, sp?.lang, "zh") === "en";
  const brands = listAllPublicBrands();
  const rawArticles = listPublishedArticleSummaries();
  const articles = isEn
    ? [
        ...rawArticles.filter((a) => !/[\u4e00-\u9fff]/.test(a.title)),
        ...rawArticles.filter((a) => /[\u4e00-\u9fff]/.test(a.title)),
      ]
    : rawArticles;
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const enEngineShort: Record<string, string> = {
    chatgpt: "ChatGPT",
    perplexity: "Perplexity",
    gemini: "Gemini / AIO",
    doubao: "Global AI",
    deepseek: "Claude / Reasoning",
  };

  return (
    <div lang={isEn ? "en" : "zh"} className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <Link href={isEn ? "/?lang=en" : "/"} className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-bold text-slate-900">
              {isEn ? "WorkAgent GEO Public GEO Hub" : "WorkAgent GEO 公开 GEO 专栏"}
            </span>
          </Link>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
              <Link
                href="/hub?lang=en"
                className={`rounded-full px-2.5 py-0.5 transition ${isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                EN
              </Link>
              <Link
                href="/hub?lang=zh"
                className={`rounded-full px-2.5 py-0.5 transition ${!isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                中文
              </Link>
            </div>
            <a href="/llms.txt" target="_blank" className="hover:text-indigo-600">
              /llms.txt
            </a>
            <a href="/llms-full.txt" target="_blank" className="hover:text-indigo-600">
              /llms-full.txt
            </a>
            <a href="/sitemap.xml" target="_blank" className="hover:text-indigo-600">
              /sitemap.xml
            </a>
            <Link
              href={isEn ? "/audit?lang=en" : "/audit"}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              {isEn ? "Free Audit & 3x Trial" : "免费体检 & 试生文"}
            </Link>
            <Link
              href={isEn ? "/login?lang=en" : "/login"}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
            >
              {isEn ? "Workspace" : "管理后台"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12">
        <div className="mb-10 flex flex-col justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-6 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700">
              <Bot className="h-4 w-4" />
              {isEn ? "Public Technical GEO Guides & Structured Index" : "公开 GEO 技术指南与结构化知识库"}
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">
              {isEn
                ? "Published Guides, Brand Entities & Machine-Readable Documentation"
                : "结构化品牌知识库与公开发布的 GEO 技术文章"}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
              {isEn
                ? "Server-rendered HTML pages with Schema.org JSON-LD and /llms.txt links. Technical heuristic scores describe structure only and do not guarantee indexing or AI citations."
                : "所有页面均采用 SSR 直出、语义化 HTML5 与 Schema.org JSON-LD，同步至 /llms.txt 与 /sitemap.xml。内容评分仅反映结构启发式检查，不承诺收录或 AI 引用。"}
            </p>
          </div>
          <Link
            href={isEn ? "/audit?lang=en&utm_source=hub&utm_medium=banner" : "/audit?utm_source=hub&utm_medium=banner"}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            {isEn ? "Try Free Audit & 3x Zero-Token Drafts" : "免费体检官网 & 零 Token 试用 3 次生文"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Brand Entities */}
        {brands.length > 0 && (
          <section className="mb-12">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
              <Building2 className="h-5 w-5 text-indigo-600" />
              {isEn ? `Published Brand Entities (${brands.length})` : `已收录品牌实体（${brands.length}）`}
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              {brands.map((brand) => (
                <div
                  key={brand.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {brand.name} · {brand.productName}
                    </h3>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {brand.category}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{brand.oneLiner}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                    <span>
                      {isEn ? "Audience:" : "适用："} {brand.targetAudience}
                    </span>
                    {brand.pricingInfo && (
                      <span>
                        · {isEn ? "Pricing:" : "价格："} {brand.pricingInfo}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Published Articles */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
            <FileText className="h-5 w-5 text-indigo-600" />
            {isEn ? `Published Articles (${articles.length})` : `已发布 GEO 结构化文章（${articles.length}）`}
          </h2>

          {articles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
              {isEn
                ? "No public articles published yet. Sign in to create and publish your first guide."
                : "暂无公开文章，请前往工作台生成并发布。"}
            </div>
          ) : (
            <div className="space-y-4">
              {articles.map((art) => {
                const b = brandMap.get(art.brandId);
                return (
                  <Link
                    key={art.id}
                    href={`/p/${art.slug}`}
                    prefetch={false}
                    className="group block rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {b && (
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                          {b.name}
                        </span>
                      )}
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                        {isEn ? `Score ${art.geoScore}/100` : `结构评分 ${art.geoScore}/100`}
                      </span>
                      {(isEn
                        ? Array.from(new Set(art.targetEngines.map((e) => enEngineShort[e] || e)))
                        : art.targetEngines.map((e) => AI_ENGINES[e as keyof typeof AI_ENGINES]?.shortName || e)
                      ).map((label) => (
                        <span
                          key={label}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                    <h3 className="mt-3 text-lg font-bold text-slate-900 group-hover:text-indigo-600">
                      {art.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                      {art.directAnswerCapsule.slice(0, 260)}
                    </p>
                    <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                      <span>
                        {isEn ? "Updated " : "更新于 "}
                        {new Date(art.updatedAt).toLocaleDateString(isEn ? "en-US" : "zh-CN")}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-indigo-600">
                        {isEn ? "Read full guide →" : "阅读完整结构化文档 →"}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
