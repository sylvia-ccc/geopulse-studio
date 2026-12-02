import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowLeft, BarChart3, Sparkles, Trophy } from "lucide-react";
import { PeerRankWidget } from "@/components/PeerRankWidget";
import { getAuditLocale } from "@/lib/geo/audit-localization";
import { resolveRequestLocale } from "@/lib/geo/request-locale";
import { PEER_RANK_INDUSTRIES } from "@/lib/geo/peer-ranking";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const sp = await context.searchParams;
  const isEn = getAuditLocale(sp?.lang) === "en";
  const title = isEn
    ? "AI Search Industry Peer Rank Test — Where Does Your Company Rank?"
    : "测一测你的公司在同行里排第几 — 2026 企业官网 AI 搜索排名实测";
  const description = isEn
    ? "Test your website live against 200 audited companies across 20 industries. See your exact AI readiness rank for ChatGPT Search, Claude, Perplexity & Google AI Overviews."
    : "30 秒免费实测贵司官网在 20 大行业 200 家标杆企业中排第几名，对比排在你正前方的竞争对手，并给出最快反超修复清单。";
  const canonical = isEn ? "/rank?lang=en" : "/rank";
  return {
    title,
    description,
    alternates: {
      canonical,
      languages: { en: "/rank?lang=en", zh: "/rank" },
    },
    openGraph: {
      type: "website",
      url: canonical,
      title,
      description,
      images: [
        {
          url: "/api/og?title=AI%20Industry%20Peer%20Rank%20Test",
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
  };
}

export default async function IndustryPeerRankPage(context: {
  searchParams: Promise<{ lang?: string; industry?: string }>;
}) {
  const sp = await context.searchParams;
  let reqHeaders: Headers | null = null;
  try {
    reqHeaders = await headers();
  } catch {
    reqHeaders = null;
  }
  const locale = resolveRequestLocale(reqHeaders, sp?.lang, "zh");
  const isEn = locale === "en";

  const baseUrl = (process.env.APP_URL || "https://geo.workagentpro.com").replace(/\/$/, "");
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: isEn
      ? "WorkAgent GEO Industry Peer Rank Test"
      : "WorkAgent GEO 企业官网同行业 AI 搜索排名测试",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: `${baseUrl}${isEn ? "/rank?lang=en" : "/rank"}`,
    offers: { "@type": "Offer", price: "0", priceCurrency: isEn ? "USD" : "CNY" },
    publisher: { "@type": "Organization", name: "WorkAgent GEO", url: baseUrl },
  });

  const highlightIndustries = PEER_RANK_INDUSTRIES.filter((i) => i.id !== "all").slice(0, 8);

  return (
    <div lang={locale} className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2 text-sm sm:gap-3">
            <Link
              href={isEn ? "/?lang=en" : "/"}
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{isEn ? "WorkAgent GEO" : "返回首页"}</span>
              <span className="sm:hidden">{isEn ? "Home" : "首页"}</span>
            </Link>
            <span className="text-slate-300">/</span>
            <span className="inline-flex items-center gap-1 font-bold text-slate-900">
              <Trophy className="h-4 w-4 text-amber-500" />
              <span className="truncate">{isEn ? "Peer Rank Test" : "测同行排第几"}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold sm:gap-3">
            <Link
              href={isEn ? "/rank?lang=zh" : "/rank?lang=en"}
              className="rounded-lg border border-slate-200 px-2 py-1.5 text-slate-700 hover:border-indigo-300 sm:px-2.5"
            >
              {isEn ? "中文" : "EN"}
            </Link>
            <Link
              href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"}
              className="hidden items-center gap-1 text-slate-600 hover:text-indigo-600 sm:inline-flex"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              {isEn ? "200-Site Index" : "200 站总榜"}
            </Link>
            <Link
              href={isEn ? "/login?mode=register&lang=en" : "/login?mode=register"}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-white hover:bg-indigo-700 sm:px-3"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "14 Free Credits" : "领 14 积分"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-3 py-4 sm:space-y-8 sm:px-6 sm:py-8">
        <PeerRankWidget initialLocale={locale} initialIndustry={sp?.industry || "auto"} />

        {/* Industry Snapshot Overview Cards (desktop; keeps mobile razor-focused on test + share) */}
        <section className="hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs md:block">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {isEn
                  ? "Live Industry Baselines (Where Competitors Stand Today)"
                  : "各大行业当前 AI 收录均分一览（看看你的同行有多卷）"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? "Audited live across 200 flagship websites. Low-average industries offer the fastest overtake opportunity."
                  : "基于 200 家真实官网实测统计，均分越低的行业越容易通过补齐 /llms.txt 与 JSON-LD 实现弯道超车。"}
              </p>
            </div>
            <Link
              href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"}
              className="text-xs font-bold text-indigo-600 hover:underline"
            >
              {isEn ? "Explore all 20 industries →" : "查看全部 20 个行业明细 →"}
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {highlightIndustries.map((ind) => (
              <Link
                key={ind.id}
                href={`/rank?industry=${ind.id}${isEn ? "&lang=en" : ""}`}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-indigo-300 hover:bg-white"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-bold text-slate-900">
                    {isEn ? ind.labelEn : ind.labelZh}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-extrabold text-indigo-700">
                    {ind.avgScore} {isEn ? "avg" : "均分"}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      ind.avgScore >= 80
                        ? "bg-emerald-500"
                        : ind.avgScore >= 60
                          ? "bg-indigo-500"
                          : "bg-amber-500"
                    }`}
                    style={{ width: `${Math.min(100, ind.avgScore)}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {isEn ? `Leader: ${ind.leaderName}` : `第 1 名：${ind.leaderName}`}
                  </span>
                  <span className="font-mono font-bold text-slate-700">/llms.txt {ind.llmsPct}%</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
