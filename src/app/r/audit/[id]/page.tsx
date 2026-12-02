import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  FileCode2,
  Globe2,
  ShieldCheck,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { getCommercialSiteSettings, getDb } from "@/lib/db";
import { getOutreachLeadAuditSnapshot, getOutreachLeadById } from "@/lib/outreach";
import { recordTelemetryEvent } from "@/lib/telemetry";
import { verifyAuditReportToken } from "@/lib/white-label";
import { PrintReportButton } from "@/app/r/[id]/PrintReportButton";
import { ChinaPayCheckoutButton } from "@/components/ChinaPayCheckoutButton";
import { StripeCheckoutButton } from "@/components/StripeCheckoutButton";
import { resolveRequestLocale } from "@/lib/geo/request-locale";
import { ensureIpGeoSchema } from "@/lib/ip-geo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "AI Search & GEO Diagnosis Report · WorkAgent GEO",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

function botLabel(status: string, isEn: boolean): { text: string; cls: string } {
  if (status === "allowed") {
    return {
      text: isEn ? "Allowed" : "已放行",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (status === "blocked") {
    return {
      text: isEn ? "Blocked" : "被拦截",
      cls: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  return {
    text: isEn ? "Unspecified" : "未显式声明",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  };
}

export default async function PrintableAuditDiagnosisReportPage(context: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; lang?: string }>;
}) {
  const { id } = await context.params;
  const { token, lang } = await context.searchParams;

  const lead = getOutreachLeadById(id);
  if (!lead || !token || !verifyAuditReportToken(lead.id, lead.email, token)) {
    notFound();
  }

  let hdrs: Headers | null = null;
  try {
    hdrs = await headers();
    recordTelemetryEvent({
      headers: hdrs,
      eventType: "report_view",
      path: `/r/audit/${lead.id}`,
      userAgent: hdrs.get("user-agent") || "",
      referer: hdrs.get("referer") || "",
      meta: `PDF Audit Report: ${lead.websiteUrl || lead.companyName}`,
    });
  } catch {
    // non-fatal outside request context
  }

  const siteCfg = getCommercialSiteSettings();
  const snapshot = getOutreachLeadAuditSnapshot(lead.id);

  // Read stored site_language if available
  let storedSiteLang = "";
  try {
    ensureIpGeoSchema();
    const row = getDb()
      .prepare("SELECT site_language FROM outreach_leads WHERE id = ?")
      .get(lead.id) as { site_language?: string } | undefined;
    storedSiteLang = String(row?.site_language || "").toLowerCase();
  } catch {
    storedSiteLang = "";
  }

  // Determine report language:
  // 1) Explicit ?lang=en/zh wins
  // 2) Overseas visitor (non-China IP / non-zh Accept-Language) -> EN
  // 3) Snapshot/site language non-zh -> EN
  const fallbackFromLead: "en" | "zh" =
    snapshot?.locale === "en" || (storedSiteLang && storedSiteLang !== "zh") ? "en" : "zh";
  const resolvedLocale = resolveRequestLocale(hdrs, lang, fallbackFromLead);
  const isEn = resolvedLocale === "en";

  const accent = /^#[0-9a-fA-F]{6}$/.test(siteCfg.agencyAccentColor || "")
    ? siteCfg.agencyAccentColor
    : "#4f46e5";

  const targetUrl = snapshot?.targetUrl || lead.websiteUrl || "";
  const domain =
    snapshot?.origin?.replace(/^https?:\/\//i, "") ||
    targetUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") ||
    lead.companyName;
  const score = snapshot?.overallScore ?? lead.auditScore ?? 0;
  const grade =
    snapshot?.grade ||
    lead.auditGrade ||
    (score >= 90 ? "S" : score >= 75 ? "A" : score >= 60 ? "B" : "C");
  const generatedAt = (snapshot?.capturedAt || lead.updatedAt || lead.createdAt).slice(0, 10);

  const robotsTemplate = `User-agent: OAI-SearchBot
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: GPTBot
Allow: /
User-agent: ClaudeBot
Allow: /
Sitemap: https://${domain}/sitemap.xml`;

  const llmsTemplate = isEn
    ? `# ${lead.companyName || domain}
> Concise 1-sentence factual description of your core product, target buyers, and key differentiators (for ChatGPT Search, Claude, and Perplexity).

## Core Pages
- Homepage: https://${domain}/
- Products & Solutions: https://${domain}/products
- Pricing & Plans: https://${domain}/pricing
- Documentation & FAQs: https://${domain}/docs`
    : `# ${lead.companyName || domain}
> 一句话清晰说明你们的主营产品、适用客户群与核心差异化优势（供豆包 / DeepSeek / ChatGPT 精准引用）。

## 核心页面
- 官网首页：https://${domain}/
- 产品与解决方案：https://${domain}/products
- 客户案例与定价：https://${domain}/pricing
- 常见问题与文档：https://${domain}/docs`;

  const botEntries = snapshot?.botPermissions
    ? Object.entries(snapshot.botPermissions).filter(
        ([bot]) => !(isEn && bot === "Bytespider")
      )
    : [
        ["OAI-SearchBot", "unspecified"],
        ["GPTBot", "unspecified"],
        ["PerplexityBot", "unspecified"],
        ["ClaudeBot", "unspecified"],
      ];

  const missingItems =
    snapshot?.topRecommendations && snapshot.topRecommendations.length > 0
      ? snapshot.topRecommendations
      : (lead.auditMissing || []).map((title) => ({
          severity: "high",
          title,
          detail: isEn
            ? "Recommended technical improvement to help AI search engines crawl and parse your pages cleanly."
            : "建议优先补齐此项配置，提升主流大模型检索抓取与事实引用率。",
        }));

  const toggleLangHref = `/r/audit/${encodeURIComponent(lead.id)}?token=${encodeURIComponent(token)}&lang=${isEn ? "zh" : "en"}`;

  return (
    <div
      lang={isEn ? "en" : "zh"}
      className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 print:bg-white print:p-0 sm:px-6"
    >
      <div className="mx-auto max-w-4xl">
        {/* Top Action Toolbar (Hidden when printing to PDF) */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: accent }}
            >
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-slate-900">
                {siteCfg.brandTitle || "WorkAgent GEO"}
              </div>
              <div className="text-[11px] text-slate-500">
                {isEn
                  ? "Private Diagnosis Report · Click Print / Save PDF on the right to share with your team"
                  : "专属加密诊断书 · 点击右侧可直接保存为 A4 PDF 转发团队"}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={toggleLangHref}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {isEn ? "中文" : "EN"}
            </Link>
            {targetUrl && (
              <Link
                href={`/audit?url=${encodeURIComponent(targetUrl)}&auto=1${isEn ? "&lang=en" : ""}`}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {isEn ? "Re-Audit Live" : "重新实时复测"}
              </Link>
            )}
            <PrintReportButton accent={accent} locale={isEn ? "en" : "zh"} />
          </div>
        </div>

        {/* Printable Executive Report Document */}
        <article className="rounded-3xl border border-slate-200 bg-white p-7 shadow-sm print:rounded-none print:border-0 print:p-6 print:shadow-none sm:p-10">
          {/* Header Banner */}
          <header className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
            <div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold text-white"
                style={{ backgroundColor: accent }}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isEn
                  ? "Website AI Search & GEO Technical Diagnosis Report"
                  : "企业官网 AI 搜索与 GEO 深度诊断报告"}
              </span>
              <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                {domain}
              </h1>
              <p className="mt-1.5 text-xs text-slate-500">
                {isEn
                  ? `Audited: ${generatedAt} · Recipient: ${lead.email}${snapshot?.ttfbMs ? ` · TTFB: ${snapshot.ttfbMs}ms` : ""}`
                  : `诊断日期：${generatedAt} · 接收对象：${lead.email}${snapshot?.ttfbMs ? ` · 首字节响应：${snapshot.ttfbMs}ms` : ""}`}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">
                  {isEn ? "AI Readiness Score" : "AI 可读性综合分"}
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="text-4xl font-black text-slate-900">{score}</span>
                  <span className="text-sm font-bold text-slate-400">/ 100</span>
                </div>
              </div>
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-2xl text-xl font-black ${
                  score >= 85
                    ? "bg-emerald-600 text-white"
                    : score >= 65
                      ? "bg-amber-500 text-white"
                      : "bg-rose-600 text-white"
                }`}
              >
                {grade}
              </div>
            </div>
          </header>

          {/* Section 1: Industry Leader PK Comparison */}
          {snapshot?.industryPk && (
            <section className="mt-6 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Trophy className="h-4 w-4 text-indigo-600" />
                  {isEn
                    ? `1. Industry Benchmark Gap (${snapshot.industryPk.sectorNameEn})`
                    : `一、同行业标杆 PK 差距（${snapshot.industryPk.sectorNameZh}）`}
                </h2>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200">
                  {isEn
                    ? `Sector Leader: ${snapshot.industryPk.leaderName} (${snapshot.industryPk.leaderScore}/100)`
                    : `行业第 1：${snapshot.industryPk.leaderName}（${snapshot.industryPk.leaderScore} 分）`}
                </span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
                  <div className="text-[11px] text-slate-500">
                    {isEn ? "Current Score" : "当前得分"}
                  </div>
                  <div className="mt-1 text-xl font-black text-slate-900">
                    {isEn ? `${score}/100` : `${score} 分`}
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
                  <div className="text-[11px] text-slate-500">
                    {isEn ? "Gap to Sector Leader" : "距行业榜首分差"}
                  </div>
                  <div className="mt-1 text-xl font-black text-rose-600">
                    {snapshot.industryPk.scoreGap > 0
                      ? isEn
                        ? `-${snapshot.industryPk.scoreGap} pts`
                        : `-${snapshot.industryPk.scoreGap} 分`
                      : isEn
                        ? "Leading"
                        : "已并列/领先"}
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
                  <div className="text-[11px] text-slate-500">
                    {isEn ? "Projected After Fixes" : "补齐后预计可达"}
                  </div>
                  <div className="mt-1 text-xl font-black text-emerald-600">
                    {isEn
                      ? `${snapshot.industryPk.potentialScore}+/100`
                      : `${snapshot.industryPk.potentialScore}+ 分`}
                  </div>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-700">
                {isEn
                  ? snapshot.industryPk.businessSummaryEn
                  : snapshot.industryPk.businessSummaryZh}
              </p>
            </section>
          )}

          {/* Section 2: Major AI Crawlers */}
          <section className="mt-6">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Bot className="h-4 w-4 text-indigo-600" />
              {isEn
                ? "AI Search Crawler Policies (Observed robots.txt)"
                : "主流 AI 检索爬虫放行状态（robots.txt 实测）"}
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {botEntries.map(([bot, status]) => {
                const badge = botLabel(status, isEn);
                return (
                  <div
                    key={bot}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div className="font-mono text-xs font-bold text-slate-900">{bot}</div>
                    <span
                      className={`mt-2 inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 3: Technical Check Matrix */}
          {snapshot?.checks && snapshot.checks.length > 0 && (
            <section className="mt-6">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Globe2 className="h-4 w-4 text-indigo-600" />
                {isEn ? "Technical AI Readability Checks" : "官网 AI 可读性逐项核验明细"}
              </h2>
              <div className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                {snapshot.checks.map((chk, idx) => (
                  <div key={chk.id || idx} className="flex items-start gap-3 px-4 py-3 text-xs">
                    {chk.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900">{chk.label}</div>
                      <div className="mt-0.5 text-slate-600">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section 4: Top Priority Issues */}
          <section className="mt-6">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              {isEn
                ? "Priority Remediation Checklist"
                : "优先修复清单（按对 AI 推荐权重影响排序）"}
            </h2>
            {missingItems.length > 0 ? (
              <div className="mt-3 space-y-2.5">
                {missingItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-amber-200/80 bg-amber-50/40 px-4 py-3 text-xs"
                  >
                    <div className="font-bold text-slate-900">
                      {idx + 1}. {item.title}
                    </div>
                    {item.detail && <p className="mt-1 text-slate-600">{item.detail}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-emerald-700">
                {isEn
                  ? "No major technical gaps triggered in this audit. Focus next on authoritative comparison pages and multi-channel citations."
                  : "本次技术核验未发现重大缺失项，建议继续保持高频权威外链与行业内容输出。"}
              </p>
            )}
          </section>

          {/* Section 5: Ready-to-Paste Engineering Fix Kit */}
          <section className="mt-6 break-before-auto">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <FileCode2 className="h-4 w-4 text-indigo-600" />
              {isEn
                ? "Copy-Paste Engineering Fix Templates (Deploy in 3 Minutes)"
                : "可直接转发研发上线的标准修复代码包（3 分钟提分）"}
            </h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
                <div className="mb-2 font-mono text-[11px] font-bold text-emerald-400">
                  {isEn
                    ? "1. /robots.txt (Allow Major AI Search Crawlers)"
                    : "1. /robots.txt（放行主流 AI 检索爬虫）"}
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                  {robotsTemplate}
                </pre>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
                <div className="mb-2 font-mono text-[11px] font-bold text-sky-400">
                  {isEn
                    ? "2. /llms.txt (Domain-Root AI Fact Card)"
                    : "2. /llms.txt（网站根目录 AI 事实卡片）"}
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                  {llmsTemplate}
                </pre>
              </div>
            </div>
            {snapshot?.remediationPreview?.code && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
                <div className="mb-2 font-mono text-[11px] font-bold text-amber-300">
                  3. {snapshot.remediationPreview.filename} — {snapshot.remediationPreview.title}
                </div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed print:max-h-none">
                  {snapshot.remediationPreview.code}
                </pre>
              </div>
            )}
          </section>

          {/* Footer Disclaimer */}
          <footer className="mt-8 border-t border-slate-100 pt-4 text-[11px] text-slate-500">
            {isEn
              ? `Scope & Notice: Generated from live public HTTP checks by ${siteCfg.brandTitle || "WorkAgent GEO"}. Technical readiness scores measure public crawler & schema signals and do not guarantee search rankings, AI citations, or traffic.`
              : `说明：本报告由 ${siteCfg.brandTitle || "WorkAgent GEO"} 基于公开网页实时抓测生成，反映官网对主流 AI 爬虫与结构化检索的技术就绪度，不构成任何第三方平台排名或流量保证。`}
          </footer>
        </article>

        {/* Screen-only Locale-Adapted Conversion Card (Stripe USD for EN; WeChat/Alipay RMB for ZH) */}
        <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-950 p-6 text-white shadow-lg print:hidden sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              {isEn
                ? "Fast-Track Your AI Search Readiness"
                : "不想自己折腾代码？交给我们一次性搞定"}
            </div>
            <h3 className="mt-1 text-lg font-black">
              {isEn
                ? "$1 One-Time Starter Pack · or Pro Workspace ($39/mo) with Global API Syndication"
                : "¥499 官网代改直冲 95+ 分 · 或 ¥7 体验包（5 篇 AI 写文 / 1 篇永久收录）"}
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              {isEn
                ? "Start free with 14 starter credits (6 instant + 8 welcome gift), grab the one-time $1 Starter Pack (zero auto-renew), or email Sylviacccyu@gmail.com for Done-For-You 95+ setup."
                : "包写规范 /llms.txt + JSON-LD + 异步验收交付，或一次性 ¥7（不续费）亲自跑通写文与 AI 爬虫收录闭环；纯邮件对接 Sylviacccyu@gmail.com。"}
            </p>
          </div>
          <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2.5 sm:mt-0">
            {isEn ? (
              <StripeCheckoutButton
                sku="credits_10"
                locale="en"
                prefilledEmail={lead.email}
                label="$1 Starter Pack (Stripe) →"
                className="bg-emerald-500 px-5 py-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              />
            ) : (
              <ChinaPayCheckoutButton
                defaultSku="dfy_geo_95"
                defaultEmail={lead.email}
                label="微信 / 支付宝开通代部署"
                className="px-5 py-3 text-xs"
              />
            )}
            <Link
              href={`/login?mode=register&email=${encodeURIComponent(lead.email)}${isEn ? "&lang=en" : ""}`}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-4 py-3 text-xs font-bold text-slate-200 hover:bg-slate-800"
            >
              {isEn ? "Claim 14 Free Credits" : "免费进入工作台"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
