import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { InlineQuickAuditBar } from "@/components/InlineQuickAuditBar";
import {
  ALL_CHECK_BENCHMARKS,
  BENCHMARK_OBSERVATIONS,
  BENCHMARK_SNAPSHOT_DATE,
  findBenchmarkByDomain,
} from "@/lib/geo/benchmarks-dataset";
import { recordTelemetryEvent } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  params: Promise<{ domain: string }>;
}): Promise<Metadata> {
  const { domain } = await context.params;
  const item = findBenchmarkByDomain(domain);
  if (!item) {
    return { title: "Domain Audit Not Found — WorkAgent GEO" };
  }

  const llmsState = item.hasLlmsTxt ? "Yes" : "No";
  const canonical = `/check/${encodeURIComponent(item.domain)}`;
  const cnMatch = item.name.match(/[（(]([^()（）]*[\u4e00-\u9fff][^()（）]*)[）)]/);
  const cnAlias = cnMatch ? cnMatch[1].trim() : "";
  const title = cnAlias
    ? `${item.name} AI Search & /llms.txt Audit (${item.score}/100) — ${cnAlias} GEO 实测`
    : `Does ${item.name} Have /llms.txt? ${item.name} AI Crawler Audit (${item.score}/100) — 2026`;
  const description = cnAlias
    ? `Live ${item.auditedAt} HTTP audit of ${item.name} (${item.domain}): ${item.score}/100 (Grade ${item.grade}), /llms.txt (${llmsState}), JSON-LD (${item.hasJsonLd ? "Yes" : "No"}), GPTBot (${item.gptBotAllowed ? "Allowed" : "Blocked"}). ${cnAlias} 官网 AI 搜索收录与 GEO 免费复测报告。`
    : `Live ${item.auditedAt} HTTP audit of ${item.domain}: /llms.txt (${llmsState}), Schema.org JSON-LD (${item.hasJsonLd ? "Yes" : "No"}), OAI-SearchBot (${item.oaiSearchBotAllowed ? "Allowed" : "Blocked"}), GPTBot (${item.gptBotAllowed ? "Allowed" : "Blocked"}), score ${item.score}/100 (Grade ${item.grade}). Re-audit live free.`;
  const ogImage = `/api/og?title=${encodeURIComponent(`${item.name} AI Crawler Audit: ${item.score}/100`)}`;

  return {
    alternates: { canonical },
    title,
    description,
    keywords: [
      `${item.name} llms.txt`,
      `does ${item.name} block GPTBot`,
      `${item.domain} robots.txt AI`,
      `${item.name} OAI-SearchBot`,
      `${item.name} GEO audit`,
      ...(cnAlias
        ? [`${cnAlias} GEO`, `${cnAlias} AI 搜索收录`, `${cnAlias} llms.txt`, `${cnAlias} 官网体检`]
        : []),
      "WorkAgent GEO",
      "free AI crawler audit",
    ],
    openGraph: {
      type: "article",
      url: canonical,
      title,
      description,
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function DomainCheckReportPage(context: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { domain } = await context.params;
  const sp = await context.searchParams;
  const item = findBenchmarkByDomain(domain);
  if (!item) {
    notFound();
  }

  const isEn = sp?.lang !== "zh";
  const hdrs = await headers();
  recordTelemetryEvent({
    headers: hdrs,
    eventType: "article_view",
    path: `/check/${item.domain}`,
    userAgent: hdrs.get("user-agent") || "",
    referer: hdrs.get("referer") || "",
    meta: `Check ${item.domain} ${item.score}/100`,
  });

  const baseUrl = (process.env.APP_URL || "https://geo.workagentpro.com").replace(/\/$/, "");
  const pageUrl = `${baseUrl}/check/${encodeURIComponent(item.domain)}`;
  const reAuditHref = `/audit?url=${encodeURIComponent(item.url)}&auto=1&lang=${isEn ? "en" : "zh"}&utm_source=check_page&utm_medium=reaudit&utm_campaign=${encodeURIComponent(item.domain)}`;
  const badgeUrl = `/api/badge?domain=${encodeURIComponent(item.domain)}&score=${item.score}&grade=${encodeURIComponent(item.grade)}`;

  const bots = [
    {
      bot: "OAI-SearchBot",
      role: isEn ? "ChatGPT Search live web citation crawler" : "ChatGPT Search 实时联网搜索引用爬虫",
      allowed: item.oaiSearchBotAllowed,
    },
    {
      bot: "GPTBot",
      role: isEn ? "OpenAI foundation model training crawler" : "OpenAI 大模型训练抓取爬虫",
      allowed: item.gptBotAllowed,
    },
    {
      bot: "PerplexityBot",
      role: isEn ? "Perplexity AI real-time search & citation crawler" : "Perplexity AI 实时搜索引用爬虫",
      allowed: item.perplexityBotAllowed,
    },
    {
      bot: "ClaudeBot",
      role: isEn ? "Anthropic Claude web retrieval & training crawler" : "Anthropic Claude 网页检索与抓取爬虫",
      allowed: item.claudeBotAllowed,
    },
  ];

  const signals = [
    { label: "/llms.txt (plain-text AI guide)", ok: item.hasLlmsTxt },
    { label: "/robots.txt (explicit crawler policy)", ok: item.hasRobotsTxt },
    { label: "/sitemap.xml (XML discovery index)", ok: item.hasSitemapXml },
    { label: "Schema.org JSON-LD (structured entities)", ok: item.hasJsonLd },
    { label: "SSR Readable HTML (non-empty raw markup)", ok: item.isSsrRich },
  ];

  const faqs = [
    {
      q: isEn
        ? `Does ${item.name} (${item.domain}) have an /llms.txt file?`
        : `${item.name}（${item.domain}）官网部署了 /llms.txt 吗？`,
      a: item.hasLlmsTxt
        ? isEn
          ? `Yes. In our live HTTP audit on ${item.auditedAt}, ${item.domain} served a valid plain-text /llms.txt file for AI crawlers.`
          : `已部署。我们在 ${item.auditedAt} 的实时 HTTP 抓测中确认 ${item.domain} 提供了有效的纯文本 /llms.txt 文件。`
        : isEn
          ? `No. In our live HTTP audit on ${item.auditedAt}, ${item.domain} did not serve a valid plain-text /llms.txt file on its root domain.`
          : `暂未部署。我们在 ${item.auditedAt} 的实时 HTTP 抓测中发现 ${item.domain} 根域名尚未提供有效的纯文本 /llms.txt。`,
    },
    {
      q: isEn
        ? `Does ${item.name} block GPTBot, OAI-SearchBot, ClaudeBot, or PerplexityBot?`
        : `${item.name} 是否在 robots.txt 中拦截了 GPTBot、OAI-SearchBot、ClaudeBot 或 PerplexityBot？`,
      a: isEn
        ? `On ${item.auditedAt}, ${item.domain} allowed OAI-SearchBot (${item.oaiSearchBotAllowed ? "Yes" : "No"}), PerplexityBot (${item.perplexityBotAllowed ? "Yes" : "No"}), GPTBot (${item.gptBotAllowed ? "Yes" : "No"}), and ClaudeBot (${item.claudeBotAllowed ? "Yes" : "No"}). Click "Re-Audit Live" above to verify current live rules.`
        : `截至 ${item.auditedAt} 实测，${item.domain} 放行策略为：OAI-SearchBot（${item.oaiSearchBotAllowed ? "放行" : "拦截"}）、PerplexityBot（${item.perplexityBotAllowed ? "放行" : "拦截"}）、GPTBot（${item.gptBotAllowed ? "放行" : "拦截"}）、ClaudeBot（${item.claudeBotAllowed ? "放行" : "拦截"}）。可点击上方「现场复测」验证最新实时状态。`,
    },
    {
      q: isEn
        ? `What is ${item.name}'s 2026 technical GEO readiness score?`
        : `${item.name} 在 2026 年的技术 GEO 就绪度得分是多少？`,
      a: isEn
        ? `${item.name} scored ${item.score}/100 (Grade ${item.grade}) with ${item.ttfbMs} ms TTFB on ${item.auditedAt}. Technical crawlability scores measure public machine-readability signals and do not guarantee AI citation volume.`
        : `${item.name} 在 ${item.auditedAt} 实测得分为 ${item.score}/100（${item.grade} 级，首字节响应 ${item.ttfbMs} ms）。该评分反映公开页面的技术可抓取性与结构化质量，不代表商业排名或 AI 引用承诺。`,
    },
  ];

  const related = BENCHMARK_OBSERVATIONS.filter((x) => x.domain !== item.domain)
    .sort((a, b) => (a.category === item.category ? -1 : 1) - (b.category === item.category ? -1 : 1))
    .slice(0, 8);

  const sectorPeers = BENCHMARK_OBSERVATIONS.filter((x) => x.category === item.category).sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name)
  );
  const sectorRankIdx = sectorPeers.findIndex((x) => x.domain === item.domain);
  const sectorRank = sectorRankIdx >= 0 ? sectorRankIdx + 1 : null;
  const sectorLeader = sectorPeers[0] || null;
  const gapToLeader = sectorLeader ? Math.max(0, sectorLeader.score - item.score) : 0;
  const claimAuditHref = `/audit?url=${encodeURIComponent(item.url)}&auto=1&lang=${isEn ? "en" : "zh"}&utm_source=check_claim&utm_medium=brand_owner_cta&utm_campaign=${encodeURIComponent(item.domain)}`;
  const evergreenBadgeUrl = `${baseUrl}/api/badge?domain=${encodeURIComponent(item.domain)}`;
  const badgeMarkdown = `[![${item.name} GEO Score ${item.score}/100](${evergreenBadgeUrl})](${pageUrl})`;

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: `Does ${item.name} Have /llms.txt? ${item.name} AI Crawler & GEO Audit (${item.score}/100)`,
        datePublished: BENCHMARK_SNAPSHOT_DATE,
        dateModified: item.auditedAt,
        mainEntityOfPage: pageUrl,
        about: { "@type": "WebSite", name: item.name, url: item.url },
        author: { "@type": "Organization", name: "WorkAgent GEO", url: baseUrl },
        publisher: { "@type": "Organization", name: "WorkAgent GEO", url: baseUrl },
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  }).replace(/<\/script/gi, "<\\/script");

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3 text-sm">
            <Link
              href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"}
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              {isEn
                ? `All ${BENCHMARK_OBSERVATIONS.length} Benchmarks`
                : `返回 ${BENCHMARK_OBSERVATIONS.length} 站实测榜`}
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-mono text-xs font-bold text-slate-900">{item.domain}</span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              href={isEn ? `/check/${item.domain}?lang=zh` : `/check/${item.domain}`}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 hover:border-indigo-300"
            >
              {isEn ? "中文" : "EN"}
            </Link>
            <Link
              href={isEn ? "/audit?lang=en" : "/audit"}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "Audit Your Site Free" : "免费测我的网站"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-7 px-6 py-10">
        {/* Hero Summary + Direct Compare Input */}
        <section className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-7 text-white shadow-sm sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
                <Bot className="h-3.5 w-3.5" />
                {isEn
                  ? `Live HTTP Audit Snapshot · ${item.auditedAt}`
                  : `实时 HTTP 抓取快照 · ${item.auditedAt}`}
              </div>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                {isEn
                  ? `${item.name} (${item.domain}) AI Crawler & /llms.txt Audit`
                  : `${item.name}（${item.domain}）AI 爬虫与 /llms.txt 实测报告`}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-300">
                {isEn
                  ? `Observed score: ${item.score}/100 (Grade ${item.grade})${sectorRank ? ` · #${sectorRank} of ${sectorPeers.length} in sector` : ""} · /llms.txt: ${item.hasLlmsTxt ? "Present" : "Missing"} · Schema.org JSON-LD: ${item.hasJsonLd ? "Present" : "Missing"} · TTFB: ${item.ttfbMs} ms.`
                  : `实测得分：${item.score}/100（${item.grade} 级${sectorRank ? ` · 同行业第 ${sectorRank}/${sectorPeers.length} 名` : ""}）· /llms.txt：${item.hasLlmsTxt ? "已部署" : "缺失"} · Schema.org JSON-LD：${item.hasJsonLd ? "完整" : "缺失"} · TTFB：${item.ttfbMs} ms。`}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="rounded-2xl border border-white/15 bg-white/10 px-5 py-3 text-center">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  {isEn ? "GEO Score" : "实测得分"}
                </div>
                <div className="mt-0.5 text-3xl font-black text-emerald-300">
                  {item.score}
                  <span className="text-base font-bold text-slate-300">/100</span>
                </div>
                <div className="text-xs font-bold text-white">Grade {item.grade}</div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={badgeUrl} alt={`${item.domain} GEO Score ${item.score}/100`} height={20} />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3 text-xs">
            <Link
              href={reAuditHref}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 font-bold text-slate-950 hover:bg-emerald-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {isEn ? `Re-Audit ${item.domain} Live Now` : `立即现场复测 ${item.domain}`}
            </Link>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 font-bold text-white hover:bg-white/20"
            >
              {item.domain}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <InlineQuickAuditBar
            locale={isEn ? "en" : "zh"}
            campaignSlug={`check-${item.domain}`}
            variant="dark"
          />
        </section>

        {/* Per-Bot Crawler Table + Technical Signals */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-indigo-600" />
              {isEn ? `AI Crawler Policy on ${item.domain}` : `${item.domain} 各主流 AI 爬虫放行策略`}
            </h2>
            <div className="mt-4 divide-y divide-slate-100">
              {bots.map((b) => (
                <div key={b.bot} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-mono font-bold text-slate-900">{b.bot}</div>
                    <div className="mt-0.5 text-slate-500">{b.role}</div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-bold ${
                      b.allowed
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {b.allowed ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {b.allowed ? (isEn ? "Allowed" : "放行") : isEn ? "Blocked" : "拦截"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-5">
            <h2 className="text-base font-extrabold text-slate-900">
              {isEn ? "Technical Readiness Signals" : "核心机器可读信号实测"}
            </h2>
            <div className="mt-4 space-y-2.5">
              {signals.map((s) => (
                <div
                  key={s.label}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-medium text-slate-700">{s.label}</span>
                  {s.ok ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> {isEn ? "Pass" : "通过"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                      <XCircle className="h-4 w-4" /> {isEn ? "Missing" : "缺失"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Brand-Owner Claim / Fix CTA & Embeddable Live GEO Badge */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-7">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">
                <Sparkles className="h-3 w-3" />
                {isEn ? "For the Brand & Growth Team" : "品牌与增长团队专属入口"}
              </div>
              <h2 className="text-base font-extrabold text-slate-900">
                {isEn
                  ? `Work at ${item.name}? ${gapToLeader > 0 && sectorLeader ? `Close the ${gapToLeader}-point gap to ${sectorLeader.name} (${sectorLeader.score}/100)` : "Keep your S-Grade AI search readiness live"}`
                  : `你是 ${item.name} 品牌、SEO 或技术团队成员？${gapToLeader > 0 && sectorLeader ? `距离同行业第一名 ${sectorLeader.name}（${sectorLeader.score} 分）仅差 ${gapToLeader} 分` : "可一键刷新实测分并展示实时徽章"}`}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600">
                {isEn
                  ? `Run a live re-audit on ${item.domain} to generate a tailored, copy-paste /llms.txt, robots.txt & Schema.org JSON-LD remediation pack for free — or benchmark your own competitors side by side.`
                  : `点击下方立即对 ${item.domain} 执行现场复测，系统将免费生成可直接部署的 /llms.txt、robots.txt 与 Schema.org JSON-LD 修复代码包，也支持同步对比你的核心竞品官网。`}
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1 text-xs">
                <Link
                  href={claimAuditHref}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {isEn ? `Get Free Fix Pack for ${item.domain}` : `免费获取 ${item.domain} 修复代码包`}
                </Link>
                <Link
                  href={`${claimAuditHref}&intent=dfy#dfy-service`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 font-bold text-indigo-800 hover:bg-indigo-100"
                >
                  {isEn ? "Done-For-You 95+ Setup" : "不想自己改？预约 ¥499 代部署到 95+ 分"}
                </Link>
                <Link
                  href={isEn ? `/benchmarks?report=${item.category}` : `/benchmarks?report=${item.category}&lang=zh`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                >
                  {isEn ? "View Full Industry Ranking →" : "查看本行业完整排名 →"}
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  {isEn ? "Embed Live GEO Badge (README / Docs)" : "嵌入实时 GEO 评分徽章（文档 / GitHub）"}
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={badgeUrl} alt={`${item.name} Live GEO Badge`} height={20} />
              </div>
              <pre className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] leading-relaxed text-slate-700 select-all">
                {badgeMarkdown}
              </pre>
              <p className="mt-2 text-[11px] text-slate-500">
                {isEn
                  ? "Select and copy the Markdown above to display an auto-updating badge linked to this live audit."
                  : "选中复制上方 Markdown 代码，即可在官网文档、新闻稿或 GitHub README 展示自动更新的 GEO 实测徽章。"}
              </p>
            </div>
          </div>
        </section>

        {/* Visible FAQ matching JSON-LD */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="text-base font-extrabold text-slate-900">
            {isEn ? `Frequently Asked Questions: ${item.name}` : `常见问题：${item.name} AI 爬虫与 GEO 实测`}
          </h2>
          <dl className="mt-4 space-y-3">
            {faqs.map((f, idx) => (
              <div key={idx} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <dt className="text-sm font-bold text-slate-900">{f.q}</dt>
                <dd className="mt-1.5 text-xs leading-relaxed text-slate-600">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Peer Internal Link Mesh */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">
              {isEn ? "Compare Other Audited AI & SEO Domains" : "对比更多已实测标杆官网"}
            </h2>
            <Link
              href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"}
              className="text-xs font-bold text-indigo-600 hover:underline"
            >
              {isEn ? `View All ${ALL_CHECK_BENCHMARKS.length - 1} Sites →` : `查看全部 ${ALL_CHECK_BENCHMARKS.length - 1} 站 →`}
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((r) => (
              <Link
                key={r.domain}
                href={`/check/${r.domain}${isEn ? "" : "?lang=zh"}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3 text-xs transition hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <div>
                  <div className="font-bold text-slate-900">{r.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">{r.domain}</div>
                </div>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-extrabold text-slate-800">
                  {r.score}
                </span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
