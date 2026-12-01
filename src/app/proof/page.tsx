import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe2,
  Send,
  Share2,
  Sparkles,
  Target,
} from "lucide-react";
import { getDb, listPublishedArticles } from "@/lib/db";
import { getTelemetrySummary } from "@/lib/telemetry";
import { SEARCH_VISIBILITY_BENCHMARKS } from "@/lib/geo/visibility-benchmarks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/proof" },
  title: "Live GEO Proof & Search Visibility Log — GeoPulse Studio",
  description:
    "Live non-test production telemetry, UA-claimed crawler observations, and timestamped cross-platform search visibility audits for geo.workagentpro.com.",
};

export default async function PublicProofPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const isEn = sp?.lang === "en";
  const baseUrl = (process.env.APP_URL || "https://geo.workagentpro.com").replace(/\/$/, "");

  const telemetry7d = getTelemetrySummary(7);
  const telemetry30d = getTelemetrySummary(30);
  const publishedArticles = listPublishedArticles();
  const db = getDb();
  const userCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE email != 'demo@geopulse.ai'")
    .get() as { cnt?: number } | undefined;
  const publishedOrdersRow = db
    .prepare("SELECT COUNT(*) as cnt FROM distribution_orders WHERE status = 'published'")
    .get() as { cnt?: number } | undefined;

  const publishedDeliveries = Number(publishedOrdersRow?.cnt || 0);
  const registeredAccounts = Number(userCountRow?.cnt || 0);
  const proofUrl = isEn ? `${baseUrl}/proof?lang=en` : `${baseUrl}/proof`;

  const shareSummary = isEn
    ? `Building GEO in public: ${publishedArticles.length} verified guides, ${publishedDeliveries} syndicated API entries, ${telemetry7d.aiCrawlerHits7d} UA-claimed crawler hits & ${telemetry7d.publicAudits7d} live site audits (7d) on geo.workagentpro.com — full transparent log:`
    : `公开实测 GEO 真实运营数据：geo.workagentpro.com 已上线 ${publishedArticles.length} 篇核验指南、${publishedDeliveries} 次官方 API 联发、近 7 天 ${telemetry7d.aiCrawlerHits7d} 次爬虫声明抓取与 ${telemetry7d.publicAudits7d} 次公开官网体检。实时透明看板：`;

  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    `${shareSummary} ${proofUrl}?utm_source=x&utm_medium=proof_share #GEO #BuildInPublic`
  )}`;
  const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(
    `${proofUrl}?utm_source=telegram&utm_medium=proof_share`
  )}&text=${encodeURIComponent(shareSummary)}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Link
              href={isEn ? "/?lang=en" : "/"}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              {isEn ? "Home" : "返回首页"}
            </Link>
            <span className="text-slate-300">/</span>
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Activity className="h-4 w-4 text-emerald-600" />
              {isEn ? "Live GEO Proof" : "实时 GEO 推广实证看板"}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              href={isEn ? "/proof" : "/proof?lang=en"}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            >
              {isEn ? "中文" : "EN"}
            </Link>
            <Link
              href={isEn ? "/audit?lang=en&mode=article" : "/audit?mode=article"}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "Free Audit & 3 Drafts" : "免费体检 & 3次试生文"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        {/* Hero */}
        <section className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-7 text-white shadow-sm sm:p-9">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
            <Activity className="h-3.5 w-3.5" />
            {isEn
              ? "Dogfooding in Public · Real Production SQLite Telemetry (Test Traffic Excluded)"
              : "用自己官网做真实 GEO 实证 · 实时生产库数据（自动排除测试与预取流量）"}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {isEn
              ? "Live Growth, Crawler & Search Visibility Proof for geo.workagentpro.com"
              : "GeoPulse Studio 自身官网的实时爬虫、收录与多平台推广实证"}
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">
            {isEn
              ? "Instead of promising guaranteed AI rankings, we publish our own real numbers: what is already indexed and cited, what is not ranked yet, and every verifiable API distribution channel we use to grow authority."
              : "我们不承诺虚假的“保证 AI 首推”，而是直接公开 GeoPulse Studio 自身官网的真实运行数据：哪些关键词已经被搜索引擎收录引用、哪些商业大词仍在攻坚，以及我们正在使用的全网官方 API 权重通道。"}
          </p>

          <div className="mt-5 flex flex-wrap gap-3 text-xs">
            <a
              href={xShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 font-bold text-slate-900 hover:bg-slate-100"
            >
              <Share2 className="h-3.5 w-3.5" />
              {isEn ? "Share Live Proof on X" : "一键分享实测数据到 X"}
            </a>
            <a
              href={tgShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-bold text-white hover:bg-sky-400"
            >
              <Send className="h-3.5 w-3.5" />
              {isEn ? "Share to Telegram" : "一键转发到 Telegram"}
            </a>
            <Link
              href={isEn ? "/audit?lang=en" : "/audit"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 font-bold text-white hover:bg-white/20"
            >
              {isEn ? "Verify geo.workagentpro.com in Free Audit" : "用免费体检亲自验证本官网"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* Live Telemetry Metric Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: isEn ? "Published Guides / API Deliveries" : "公开核验指南 / 官方 API 联发",
              value: `${publishedArticles.length} / ${publishedDeliveries}`,
              sub: isEn
                ? "GeoPulse Hub, DEV.to, Bluesky, GitHub Pages, Telegraph"
                : "主站专栏 + DEV.to + Bluesky + GitHub Pages + Telegraph",
            },
            {
              label: isEn ? "7-Day Real Article Views" : "近 7 天真实文章阅读",
              value: String(telemetry7d.articleViews7d),
              sub: isEn
                ? `30-day total: ${telemetry30d.articleViews7d} (test probes excluded)`
                : `近 30 天累计：${telemetry30d.articleViews7d}（已剔除测试请求）`,
            },
            {
              label: isEn ? "7-Day UA-Claimed Crawler Hits" : "近 7 天 AI/搜索爬虫抓取",
              value: String(telemetry7d.aiCrawlerHits7d),
              sub: isEn
                ? "Self-reported User-Agent claims (Googlebot, GPTBot, etc.)"
                : "按 User-Agent 声明分类统计（不冒充独立身份验证）",
            },
            {
              label: isEn ? "Public Audits (7d) / Workspaces" : "近 7 天公开体检 / 注册工作区",
              value: `${telemetry7d.publicAudits7d} / ${registeredAccounts}`,
              sub: isEn
                ? "Real no-login site checks & non-demo accounts"
                : "真实免登录官网检测与非演示注册账号数",
            },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="text-xs font-semibold text-slate-500">{card.label}</div>
              <div className="mt-2 text-3xl font-black text-slate-900">{card.value}</div>
              <div className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{card.sub}</div>
            </div>
          ))}
        </section>

        {/* Observed Crawler Breakdown */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Bot className="h-4 w-4 text-indigo-600" />
                {isEn
                  ? "Observed User-Agent Crawler Breakdown (Last 7 Days)"
                  : "近 7 天实测抓取爬虫分布（按 User-Agent 声明）"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isEn
                  ? "Raw counts from live production SQLite. A crawler hit shows a request was logged, not a guaranteed search ranking or AI citation."
                  : "直接读取生产数据库实时聚合结果。爬虫访问仅代表日志记录到抓取请求，不等同于排名或 AI 引用保证。"}
              </p>
            </div>
            <div className="flex gap-2 text-xs">
              <a
                href="/robots.txt"
                target="_blank"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-mono text-slate-700 hover:border-indigo-300"
              >
                /robots.txt <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="/llms.txt"
                target="_blank"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-mono text-slate-700 hover:border-indigo-300"
              >
                /llms.txt <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="/sitemap.xml"
                target="_blank"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-mono text-slate-700 hover:border-indigo-300"
              >
                /sitemap.xml <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {telemetry7d.botBreakdown.length > 0 ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {telemetry7d.botBreakdown.map((bot) => (
                <div
                  key={bot.botName}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-900">{bot.botName}</span>
                    <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-extrabold text-indigo-800">
                      {bot.count}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    {isEn ? "Last seen: " : "最近抓取："}
                    {bot.lastSeen ? bot.lastSeen.slice(0, 16).replace("T", " ") + " UTC" : "—"}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">
              {isEn
                ? "No UA-claimed crawler requests logged in the last 7 days yet."
                : "近 7 天暂未记录到外部爬虫声明抓取。"}
            </p>
          )}
        </section>

        {/* Cross-Platform Search Visibility Audit Table */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Target className="h-4 w-4 text-emerald-600" />
                {isEn
                  ? "Cross-Platform Search Visibility Audit (Honest Baseline)"
                  : "各大平台关键词搜索可见度实测记录（如实披露现状）"}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isEn
                  ? "We run periodic real web search checks for both brand and non-brand commercial keywords to guide our next SEO/GEO authority sprints."
                  : "我们定期实测品牌词与高商业价值非品牌大词在真实搜索中的收录表现，用真实差距驱动下一轮内容、外链与多平台权重建设。"}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
              <Clock className="h-3 w-3" />
              {isEn ? "JSON API: /api/public/proof" : "公开 JSON 接口：/api/public/proof"}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-bold">{isEn ? "Query" : "实测搜索词"}</th>
                  <th className="py-2.5 pr-4 font-bold">{isEn ? "Checked" : "核验日期"}</th>
                  <th className="py-2.5 pr-4 font-bold">{isEn ? "Status" : "当前状态"}</th>
                  <th className="py-2.5 pr-4 font-bold">{isEn ? "Observed Sources" : "当前头部引用来源"}</th>
                  <th className="py-2.5 font-bold">{isEn ? "Authority Action" : "权重攻坚动作"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {SEARCH_VISIBILITY_BENCHMARKS.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="py-3 pr-4 font-mono font-semibold text-slate-900">{row.query}</td>
                    <td className="py-3 pr-4 whitespace-nowrap text-slate-500">{row.checkedAt}</td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          row.foundOurSite
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {row.foundOurSite ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Globe2 className="h-3 w-3" />
                        )}
                        {isEn ? row.statusLabelEn : row.statusLabelZh}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-600">{row.observedSources.join(", ")}</td>
                    <td className="py-3 text-slate-600">
                      {isEn ? row.actionPlanEn : row.actionPlanZh}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Public 4-Week Growth Challenge Tracker */}
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {isEn
                  ? "Public 4-Week Organic GEO Challenge (Zero Paid Ads)"
                  : "公开 4 周自然流 GEO 实战挑战赛（0 广告费实时追踪）"}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {isEn
                  ? "Focused niche targets: “open source llms.txt checker” (EN) and “免费 AI 爬虫体检” (ZH). Every milestone below reflects live verifiable shipments and telemetry."
                  : "聚焦攻坚 2 个高意向细分词条：「open source llms.txt checker」（英文）与「免费 AI 爬虫体检」（中文）。所有进展按真实上线与真实遥测如实记录。"}
              </p>
            </div>
            <Link
              href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              {isEn ? "View 30-Site Benchmark Study →" : "查看 30 站实测基准报告 →"}
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              {
                stage: isEn ? "Week 1 · Foundation (Done)" : "第 1 周 · 基础与首秀（已完成）",
                detail: isEn
                  ? "Brand indexed on Google AI Grounding, 100/100 self-audit, Bing/ChatGPT IndexNow HTTP 200, 3 focused /tools/* pages, 30-site benchmark study, and 2 Awesome-GEO GitHub PRs."
                  : "品牌词已获 Google AI 收录引用、本站自测 100/100、Bing/IndexNow HTTP 200、上线 3 个垂直工具页与 30 站实测榜，并提交 2 个开源 GEO 目录 PR。",
              },
              {
                stage: isEn ? "Week 2 · Off-Site Authority (In Progress)" : "第 2 周 · 站外权重与裂变（进行中）",
                detail: isEn
                  ? "Grow external backlinks via embeddable /api/badge SVG badges, Hacker News / Reddit / X benchmark distribution, AlternativeTo listing, and opted-in agency audit invites."
                  : "通过动态 /api/badge 评分徽章换取外链、在 X/Reddit/HN/社区分发 30 站基准报告、提交 AlternativeTo 竞品替代目录并跟进意向机构。",
              },
              {
                stage: isEn ? "Weeks 3–4 · Non-Brand Ranking & Revenue" : "第 3–4 周 · 非品牌词命中与首批付费",
                detail: isEn
                  ? "Re-test non-brand commercial queries, publish updated crawler growth curves here, and validate first external Stripe Pro/Agency subscribers."
                  : "复测非品牌大词收录变化，在本页公开真实爬虫与体检增长曲线，验证首批外部 Stripe Pro/机构订阅转化。",
              },
            ].map((m) => (
              <div key={m.stage} className="rounded-xl border border-emerald-200/70 bg-white p-4">
                <div className="text-xs font-extrabold text-emerald-800">{m.stage}</div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{m.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom Conversion CTA */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-6">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {isEn
                ? "Want the same transparent GEO workflow for your website or agency clients?"
                : "想把这套透明、可核验的 GEO 与多平台推广引擎部署到你自己的网站？"}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {isEn
                ? "Start with a free 30-second website audit (no login), or create a free account (+20 credits) for industry-matched GEO drafting."
                : "免登录 30 秒免费体检官网 AI 收录分；免费注册即送 20 积分，解锁全行业 GEO 精准写文与多平台分发。"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href={isEn ? "/audit?lang=en" : "/audit"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              {isEn ? "Run Free 30s Audit →" : "免费 30 秒体检官网 →"}
            </Link>
            <Link
              href={isEn ? "/login?mode=register&lang=en&next=%2Fapp%3Ftab%3Dstudio" : "/login?mode=register&next=%2Fapp%3Ftab%3Dstudio"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
            >
              {isEn ? "Sign Up to Write (+20 Credits)" : "免费注册写文（送 20 积分）"}
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
