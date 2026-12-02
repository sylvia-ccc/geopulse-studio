import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import { WeChatShareBar } from "@/components/WeChatShareBar";
import {
  BENCHMARK_OBSERVATIONS,
  BENCHMARK_REPORTS,
  BENCHMARK_SNAPSHOT_DATE,
  SELF_BENCHMARK_REFERENCE,
  computeBenchmarkSummary,
  type BenchmarkCategory,
} from "@/lib/geo/benchmarks-dataset";
import { recordTelemetryEvent } from "@/lib/telemetry";
import { parseGeoLangCookie } from "@/lib/geo/request-locale";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/benchmarks" },
  title: "2026 Global 200-Company, 20-Industry AI Search Readiness Index",
  description:
    "Live reproducible 20-industry AI crawler & /llms.txt benchmark of 200 flagship websites across Data/AI Infra (avg 90.5, 93% /llms.txt), B2B FinTech (83.7), Cybersecurity (73.9), MedTech (69.0, 10% /llms.txt), GEO Platforms, China Outbound Brands, Cross-Border SaaS, Enterprise ERP, and Consumer Brands.",
  keywords: [
    "WorkAgent GEO 200 benchmark 2026",
    "which industries need GEO 2026",
    "data infra cybersecurity fintech medtech llms.txt benchmark",
    "Grafana PingCAP Brex Snyk Veeva Airwallex Kingdee GEO",
    "AI crawler benchmark 200 websites 20 industries",
    "2026 哪些行业最值得做 GEO 20大行业实测榜",
  ],
};

const CATEGORY_LABELS: Record<BenchmarkCategory, { en: string; zh: string }> = {
  data_ai_infra: { en: "Data & AI Infra", zh: "数据仓库与 AI 底座" },
  cybersecurity_cloud: { en: "Cybersecurity & Compliance", zh: "网络安全与合规" },
  wealth_fintech_b2b: { en: "B2B FinTech & Brokerage", zh: "B2B 金融与券商" },
  medtech_health_b2b: { en: "MedTech & Digital Health", zh: "医疗器械与智能健康" },
  crossborder_saas: { en: "Cross-Border SaaS & Pay", zh: "跨境 SaaS 与支付" },
  consumer_food_beauty: { en: "Beauty, Tea & Consumer", zh: "美妆 / 茶饮 / 新消费" },
  enterprise_crm_erp: { en: "Enterprise CRM / ERP", zh: "企业级 CRM / ERP" },
  geo_platforms: { en: "GEO & AI Search Vendor", zh: "GEO / AI 搜索平台" },
  china_outbound: { en: "China Outbound Brand", zh: "中国出海标杆品牌" },
  global_internet: { en: "Global Internet & AI App", zh: "全球热门互联网" },
  ai_dev: { en: "AI & Dev Platform", zh: "全球 AI 与开发平台" },
  cn_ai: { en: "China & Open-Weight AI", zh: "国产与开源 AI 模型" },
  ecommerce_growth: { en: "E-Commerce & Growth SaaS", zh: "跨境增长与支付 SaaS" },
  cloud_devtools: { en: "Cloud & Collaboration", zh: "云原生与协作设计" },
  saas_seo: { en: "SaaS & SEO Tool", zh: "SaaS 与 SEO 工具" },
  agency: { en: "SEO / GEO Agency", zh: "SEO / GEO 代理机构" },
  cultural_creative: { en: "Cultural & Creative", zh: "文创 / 潮玩 / 博物馆" },
  consumer_dtc: { en: "Consumer & DTC", zh: "出海硬件与 DTC 品牌" },
  manufacturing_ev: { en: "EV & Manufacturing", zh: "新能源与智能制造" },
  edtech_services: { en: "EdTech & Services", zh: "教育 / 医疗 / 咨询" },
  self: { en: "Self-Audit Ref", zh: "本站自测参照" },
};

export default async function BenchmarksPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string; report?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  let reqHeaders: Headers | null = null;
  try {
    reqHeaders = await headers();
  } catch {
    reqHeaders = null;
  }
  const cookieLang = parseGeoLangCookie(reqHeaders?.get("cookie"));
  const isEn =
    sp?.lang === "zh"
      ? false
      : sp?.lang === "en"
        ? true
        : cookieLang
          ? cookieLang === "en"
          : true;
  const rawReport = (sp?.report || "all").trim().toLowerCase();
  const activeReport =
    BENCHMARK_REPORTS.find((r) => r.id === rawReport) || BENCHMARK_REPORTS[0];
  try {
    if (reqHeaders) {
      recordTelemetryEvent({
        headers: reqHeaders,
        eventType: "article_view",
        path: activeReport.id === "all" ? "/benchmarks" : `/benchmarks?report=${activeReport.id}`,
        userAgent: reqHeaders.get("user-agent") || "",
        referer: reqHeaders.get("referer") || "",
        meta: `Benchmarks ${activeReport.id} (${isEn ? "en" : "zh"})`,
      });
    }
  } catch {
    // non-fatal telemetry fallback in unit test renders
  }
  const filteredRows =
    activeReport.id === "all"
      ? BENCHMARK_OBSERVATIONS
      : BENCHMARK_OBSERVATIONS.filter((row) => row.category === activeReport.id);

  const baseUrl = (process.env.APP_URL || "https://geo.workagentpro.com").replace(/\/$/, "");
  const summary = computeBenchmarkSummary(filteredRows);
  const sorted = [...filteredRows].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const buildReportHref = (reportId: string, zhMode: boolean) => {
    const qs = new URLSearchParams();
    qs.set("lang", zhMode ? "zh" : "en");
    if (reportId !== "all") qs.set("report", reportId);
    return `/benchmarks?${qs.toString()}`;
  };

  const pageUrl = `${baseUrl}${buildReportHref(activeReport.id, !isEn)}`;
  const shareText = isEn
    ? `2026 Live AI Crawler & /llms.txt Report (${activeReport.titleEn}, n=${summary.sampleSize}): ${summary.llmsTxtPercent}% serve /llms.txt, avg score ${summary.averageScore}/100. ${activeReport.findingEn} Full reproducible dataset:`
    : `2026 实时官网 AI 爬虫与 /llms.txt 实测报告（${activeReport.titleZh}，样本 n=${summary.sampleSize}）：${summary.llmsTxtPercent}% 已部署 /llms.txt，平均分 ${summary.averageScore}/100。${activeReport.findingZh} 完整可复测榜单：`;

  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    `${shareText} ${pageUrl}?utm_source=x&utm_medium=benchmark_share #GEO #AISEO`
  )}`;
  const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(
    `${pageUrl}?utm_source=telegram&utm_medium=benchmark_share`
  )}&text=${encodeURIComponent(shareText)}`;

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Dataset",
        name: `2026 Cross-Industry AI Crawler Readiness & /llms.txt Benchmark (${BENCHMARK_OBSERVATIONS.length} Flagship Websites)`,
        description: `Reproducible live HTTP audit of ${summary.sampleSize} public websites across ${BENCHMARK_REPORTS.length - 1} industries conducted on ${BENCHMARK_SNAPSHOT_DATE}. Observed ${summary.llmsTxtPercent}% /llms.txt adoption, ${summary.jsonLdPercent}% Schema.org JSON-LD presence, and ${summary.averageScore}/100 average technical readiness score.`,
        url: `${baseUrl}/benchmarks`,
        datePublished: BENCHMARK_SNAPSHOT_DATE,
        dateModified: BENCHMARK_SNAPSHOT_DATE,
        license: "https://opensource.org/licenses/MIT",
        creator: {
          "@type": "Organization",
          name: "WorkAgent GEO",
          url: baseUrl,
        },
        distribution: [
          {
            "@type": "DataDownload",
            encodingFormat: "application/json",
            contentUrl: `${baseUrl}/api/public/benchmarks`,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "What percentage of top AI SaaS and SEO agency websites serve /llms.txt in 2026?",
            acceptedAnswer: {
              "@type": "Answer",
              text: `In WorkAgent GEO's ${BENCHMARK_SNAPSHOT_DATE} live audit of ${summary.sampleSize} public AI, SaaS, and SEO agency homepages, ${summary.llmsTxtCount} of ${summary.sampleSize} (${summary.llmsTxtPercent}%) served a valid /llms.txt file, while ${summary.sampleSize - summary.llmsTxtCount} (${100 - summary.llmsTxtPercent}%) did not.`,
            },
          },
          {
            "@type": "Question",
            name: "How can I verify or reproduce a score in this GEO benchmark?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Every row in the benchmark table includes a 1-click Re-Audit Live link that runs WorkAgent GEO's open-source HTTP checker against the live domain in real time, with zero login required.",
            },
          },
        ],
      },
    ],
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3 text-sm">
            <Link
              href={isEn ? "/?lang=en" : "/"}
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              {isEn ? "WorkAgent GEO" : "返回首页"}
            </Link>
            <span className="text-slate-300">/</span>
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
              <BarChart3 className="h-4 w-4 text-indigo-600" />
              {isEn ? "2026 GEO Benchmark" : "2026 行业实测基准榜"}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              href={buildReportHref(activeReport.id, isEn)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 hover:border-indigo-300"
            >
              {isEn ? "中文" : "EN"}
            </Link>
            <Link
              href={isEn ? "/proof?lang=en" : "/proof"}
              className="hidden text-slate-600 hover:text-indigo-600 sm:inline"
            >
              {isEn ? "Live Proof" : "实时实证"}
            </Link>
            <Link
              href={isEn ? "/rank?lang=en" : "/rank"}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-slate-950 hover:bg-amber-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "Test Your Peer Rank" : "测我司排第几"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        {/* Hero */}
        <section className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-7 text-white shadow-sm sm:p-9">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
            <BarChart3 className="h-3.5 w-3.5" />
            {isEn
              ? `Open Reproducible Research · Audited Live on ${BENCHMARK_SNAPSHOT_DATE} (n = ${summary.sampleSize})`
              : `开源可复现一手实测研究 · ${BENCHMARK_SNAPSHOT_DATE} 实时抓取（样本 n = ${summary.sampleSize}）`}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">
            {isEn ? activeReport.titleEn : activeReport.titleZh}
          </h1>
          <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-slate-300">
            {isEn ? activeReport.subtitleEn : activeReport.subtitleZh}
          </p>
          <div className="mt-3 rounded-xl border border-emerald-400/30 bg-emerald-950/50 px-4 py-3 text-xs leading-relaxed text-emerald-100">
            <strong className="text-emerald-300">{isEn ? "Key Report Finding: " : "本行业报告核心实测发现："}</strong>
            {isEn ? activeReport.findingEn : activeReport.findingZh}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3 text-xs">
            <WeChatShareBar
              locale={isEn ? "en" : "zh"}
              shareTitle={isEn ? activeReport.titleEn : activeReport.titleZh}
              shareText={shareText}
              shareUrl={pageUrl}
              xIntentUrl={xShareUrl}
              telegramShareUrl={tgShareUrl}
              variant="dark"
            />
            <a
              href="/api/public/benchmarks"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 font-bold text-white hover:bg-white/20"
            >
              JSON Dataset <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>

        {/* Multi-Industry Report Switcher Tabs */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-slate-900">
              {isEn
                ? `Browse ${BENCHMARK_REPORTS.length - 1} Live-Audited Industry Reports (${BENCHMARK_OBSERVATIONS.length} Flagship Websites Total):`
                : `切换查看 ${BENCHMARK_REPORTS.length - 1} 份跨行业官网实测专项报告（共 ${BENCHMARK_OBSERVATIONS.length} 家真实官网）：`}
            </span>
            <Link
              href={isEn ? `/rank?industry=${activeReport.id}&lang=en` : `/rank?industry=${activeReport.id}`}
              className="font-bold text-indigo-600 hover:underline"
            >
              {isEn ? "Test where your company ranks in this sector →" : "30 秒测测你的公司在这个行业排第几 →"}
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {BENCHMARK_REPORTS.map((rep) => {
              const isActive = rep.id === activeReport.id;
              return (
                <Link
                  key={rep.id}
                  href={buildReportHref(rep.id, !isEn)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    isActive
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50"
                  }`}
                >
                  {isEn ? rep.titleEn : rep.titleZh}
                </Link>
              );
            })}
          </div>
        </section>

        {/* Headline KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: isEn ? "/llms.txt Adoption Rate" : "/llms.txt 官网覆盖率",
              value: `${summary.llmsTxtPercent}%`,
              sub: isEn
                ? `${summary.llmsTxtCount} of ${summary.sampleSize} sites (${100 - summary.llmsTxtPercent}% still missing)`
                : `${summary.llmsTxtCount}/${summary.sampleSize} 家已部署（仍有 ${100 - summary.llmsTxtPercent}% 缺失）`,
            },
            {
              label: isEn ? "Schema.org JSON-LD Coverage" : "Schema.org JSON-LD 覆盖率",
              value: `${summary.jsonLdPercent}%`,
              sub: isEn
                ? `${summary.jsonLdCount} of ${summary.sampleSize} root homepages include JSON-LD`
                : `${summary.jsonLdCount}/${summary.sampleSize} 家首页嵌入结构化实体数据`,
            },
            {
              label: isEn ? "Average Readiness Score" : `${summary.sampleSize} 站平均技术就绪分`,
              value: `${summary.averageScore}/100`,
              sub: isEn
                ? `${summary.perfect100Count} sites achieved a perfect 100/100 (Grade S)`
                : `共 ${summary.perfect100Count} 家拿到满分 100/100（S 级）`,
            },
            {
              label: isEn ? "Explicit AI Bot Blocks" : "明确拦截 AI 训练爬虫",
              value: `${summary.gptBotBlockedCount}/${summary.sampleSize}`,
              sub: isEn
                ? "Reddit (6), Spotify (23), Canva (24), Figma (48) & Airbnb (53) block GPTBot"
                : "Reddit（6）、Spotify（23）、Canva（24）、Figma（48）与 Airbnb（53）明确拦截 GPTBot",
            },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="text-xs font-semibold text-slate-500">{kpi.label}</div>
              <div className="mt-2 text-3xl font-black text-slate-900">{kpi.value}</div>
              <div className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{kpi.sub}</div>
            </div>
          ))}
        </section>

        {/* Key Observations */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
            <h2 className="text-sm font-extrabold text-emerald-950">
              {isEn ? "1. Developer-First SaaS Leads at 100/100" : "1. 开发者优先 SaaS 领跑满分榜"}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {isEn
                ? "Supabase, Cloudflare, Resend, Mintlify, Cal.com, and LoudFace all scored 100/100 — combining /llms.txt, full JSON-LD, clean SSR HTML, and permissive AI search crawler rules."
                : "Supabase、Cloudflare、Resend、Mintlify、Cal.com 与 LoudFace 全部拿到 100/100，完整配备 /llms.txt、JSON-LD 与清晰首屏 HTML。"}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
            <h2 className="text-sm font-extrabold text-amber-950">
              {isEn ? "2. Surprising Gaps on Major AI Labs & Agencies" : "2. 头部 AI 实验室与部分 GEO 机构反差明显"}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {isEn
                ? "OpenAI (61), Anthropic (61), Perplexity (44), Ahrefs (73), First Page Sage (58), and Spicy Margarita (55) all lacked /llms.txt on their root homepage during our 2026-11-30 snapshot."
                : "OpenAI（61）、Anthropic（61）、Perplexity（44）、Ahrefs（73）、First Page Sage（58）与 Spicy Margarita（55）在本次快照中首页均未检测到 /llms.txt。"}
            </p>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5">
            <h2 className="text-sm font-extrabold text-indigo-950">
              {isEn ? "3. Training vs. Search Crawler Splitting" : "3. 训练爬虫与检索爬虫精细分流"}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {isEn
                ? "Figma (48/100) demonstrates a selective robots.txt policy: disallowing GPTBot and ClaudeBot while keeping OAI-SearchBot and PerplexityBot allowed."
                : "Figma（48/100）采用典型精细化策略：在 robots.txt 中禁止 GPTBot 与 ClaudeBot 训练抓取，同时放行 OAI-SearchBot 与 PerplexityBot 搜索检索。"}
            </p>
          </div>
        </section>

        {/* Full 30-Domain Table */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {isEn
                  ? `Complete ${summary.sampleSize}-Domain Live Audit Table (${BENCHMARK_SNAPSHOT_DATE})`
                  : `完整 ${summary.sampleSize} 家官网实测明细表（${BENCHMARK_SNAPSHOT_DATE}）`}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isEn
                  ? "Scores measure technical crawler-readiness signals on public root URLs; they do not represent search rankings or AI citation volume."
                  : "评分仅反映根域名公开页面的技术可抓取配置，不代表品牌搜索排名或 AI 实际引用量。点击右侧即可实时复测。"}
              </p>
            </div>
            <Link
              href={isEn ? `/rank?industry=${activeReport.id}&lang=en` : `/rank?industry=${activeReport.id}`}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              {isEn ? "Test Your Peer Rank Now →" : "测测你的公司在同行排第几 →"}
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-bold">#</th>
                  <th className="py-2.5 pr-3 font-bold">{isEn ? "Website" : "网站"}</th>
                  <th className="py-2.5 pr-3 font-bold">{isEn ? "Segment" : "类别"}</th>
                  <th className="py-2.5 pr-3 font-bold">{isEn ? "Score" : "得分"}</th>
                  <th className="py-2.5 pr-3 text-center font-bold">/llms.txt</th>
                  <th className="py-2.5 pr-3 text-center font-bold">JSON-LD</th>
                  <th className="py-2.5 pr-3 text-center font-bold">GPTBot</th>
                  <th className="py-2.5 pr-3 text-center font-bold">ClaudeBot</th>
                  <th className="py-2.5 text-right font-bold">{isEn ? "Verify" : "现场复测"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((row, idx) => (
                  <tr key={row.domain} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-3 font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-3 pr-3">
                      <Link
                        href={`/check/${row.domain}${isEn ? "" : "?lang=zh"}`}
                        prefetch={false}
                        className="group block"
                      >
                        <div className="font-bold text-slate-900 group-hover:text-indigo-600">
                          {row.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">{row.domain}</div>
                      </Link>
                    </td>
                    <td className="py-3 pr-3 text-slate-600">
                      {isEn ? CATEGORY_LABELS[row.category].en : CATEGORY_LABELS[row.category].zh}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 font-extrabold ${
                          row.score >= 90
                            ? "bg-emerald-100 text-emerald-800"
                            : row.score >= 75
                              ? "bg-indigo-100 text-indigo-800"
                              : row.score >= 60
                                ? "bg-sky-100 text-sky-800"
                                : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {row.score}/100 ({row.grade})
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-center">
                      {row.hasLlmsTxt ? (
                        <span aria-label="Yes" className="text-sm font-black text-emerald-600">✓</span>
                      ) : (
                        <span aria-label="No" className="text-sm font-bold text-rose-400">✕</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-center">
                      {row.hasJsonLd ? (
                        <span aria-label="Yes" className="text-sm font-black text-emerald-600">✓</span>
                      ) : (
                        <span aria-label="No" className="text-sm font-bold text-rose-400">✕</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-center">
                      {row.gptBotAllowed ? (
                        <span aria-label="Allowed" className="text-sm font-black text-emerald-600">✓</span>
                      ) : (
                        <span aria-label="Blocked" className="text-sm font-bold text-rose-500">✕</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-center">
                      {row.claudeBotAllowed ? (
                        <span aria-label="Allowed" className="text-sm font-black text-emerald-600">✓</span>
                      ) : (
                        <span aria-label="Blocked" className="text-sm font-bold text-rose-500">✕</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <Link
                        href={`/audit?url=${encodeURIComponent(row.url)}&auto=1${isEn ? "&lang=en" : ""}&utm_source=benchmarks&utm_medium=table`}
                        prefetch={false}
                        className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                      >
                        {isEn ? "Re-Audit →" : "复测 →"}
                      </Link>
                    </td>
                  </tr>
                ))}
                {/* Self-Audit Reference Row */}
                <tr className="bg-indigo-50/60">
                  <td className="py-3 pr-3 font-mono font-bold text-indigo-700">REF</td>
                  <td className="py-3 pr-3">
                    <div className="font-bold text-indigo-950">{SELF_BENCHMARK_REFERENCE.name}</div>
                    <div className="font-mono text-[11px] text-indigo-700">
                      {SELF_BENCHMARK_REFERENCE.domain}
                    </div>
                  </td>
                  <td className="py-3 pr-3 font-semibold text-indigo-700">
                    {isEn ? CATEGORY_LABELS.self.en : CATEGORY_LABELS.self.zh}
                  </td>
                  <td className="py-3 pr-3">
                    <span className="inline-flex items-center rounded-md bg-emerald-600 px-2 py-0.5 font-extrabold text-white">
                      {SELF_BENCHMARK_REFERENCE.score}/100 ({SELF_BENCHMARK_REFERENCE.grade})
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-center">
                    <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                  </td>
                  <td className="py-3 pr-3 text-center">
                    <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                  </td>
                  <td className="py-3 pr-3 text-center">
                    <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                  </td>
                  <td className="py-3 pr-3 text-center">
                    <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                  </td>
                  <td className="py-3 text-right">
                    <Link
                      href={`/audit?url=${encodeURIComponent(SELF_BENCHMARK_REFERENCE.url)}&auto=1${isEn ? "&lang=en" : ""}&utm_source=benchmarks&utm_medium=self_ref`}
                      className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline"
                    >
                      {isEn ? "Verify Us" : "验证本站"} <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom CTA with Live Badge Pitch */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-6">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {isEn
                ? "Audit your website free & earn an embeddable GEO Readiness SVG badge"
                : "免费给你的官网跑一次体检，并领取可嵌入 GitHub / 官网页脚的动态 GEO 徽章"}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {isEn
                ? "Zero login required for the 30s site audit & peer ranking test; sign up free (14 credits: 6 instant + 8 welcome gift) to generate industry-matched GEO articles."
                : "免登录 30 秒体检出分并测行业排名；10 秒免费注册立领 14 积分（注册送 6 + 礼遇 +8），解锁全行业 GEO 精准写文。"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href={isEn ? "/tools/ai-crawler-audit" : "/tools/ai-crawler-audit?lang=zh"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              {isEn ? "Run Free Site Audit →" : "免费运行官网体检 →"}
            </Link>
            <Link
              href={isEn ? "/login?mode=register&lang=en&next=%2Fapp%3Ftab%3Dstudio" : "/login?mode=register&next=%2Fapp%3Ftab%3Dstudio"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
            >
              {isEn ? "Sign Up to Write Articles" : "免费注册生成 GEO 文章"}
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
