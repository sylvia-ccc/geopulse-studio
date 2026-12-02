"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Globe2,
  Loader2,
  Radar,
  RefreshCw,
  Rocket,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { BrandProfile, GeoArticle, PlanQuota, PublishLog } from "@/types/geo";
import type { DashboardGrowthPayload } from "@/app/api/dashboard/growth/route";
import { AI_ENGINE_LIST } from "@/lib/geo/weights";

interface ReferralSummary {
  referralCode: string;
  referredCount: number;
  rewardedCreditsTotal: number;
  monthlyRewardedCount: number;
  monthlyCap: number;
}

interface Props {
  brands: BrandProfile[];
  articles: GeoArticle[];
  logs: PublishLog[];
  quota: PlanQuota;
  locale?: "en" | "zh";
  referral?: ReferralSummary | null;
  creditsBalance?: number;
  managedLlmEnabled?: boolean;
  isAdmin?: boolean;
  usage: {
    brandsCount: number;
    articlesTotal: number;
    articlesThisMonth: number;
    publishedCount: number;
    channelsCount: number;
    avgGeoScore: number;
    citationHitRate: number;
    citationsCount: number;
  };
  onNavigate: (tab: string, articleId?: string, brandId?: string) => void;
  onRefresh?: () => Promise<void>;
  onNotify?: (msg: string, type?: "success" | "error") => void;
}

export function DashboardView({
  brands,
  articles,
  logs,
  quota,
  locale = "zh",
  referral,
  creditsBalance = 0,
  managedLlmEnabled = false,
  isAdmin = false,
  usage,
  onNavigate,
  onRefresh,
  onNotify,
}: Props) {
  const isEn = locale === "en";
  const [growth, setGrowth] = useState<DashboardGrowthPayload | null>(null);
  const [loadingGrowth, setLoadingGrowth] = useState(true);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // P1: 60-Second New-User Quickstart Wizard state (for brands.length === 0)
  const [qsUrl, setQsUrl] = useState("");
  const [qsName, setQsName] = useState("");
  const [qsOneLiner, setQsOneLiner] = useState("");
  const [qsBusy, setQsBusy] = useState(false);
  const [qsStep, setQsStep] = useState<"brand" | "done">("brand");
  const [qsPublishedUrl, setQsPublishedUrl] = useState("");
  const [qsPublishedTitle, setQsPublishedTitle] = useState("");
  const [qsError, setQsError] = useState("");
  const [publishingDraftId, setPublishingDraftId] = useState<string | null>(null);

  const loadGrowth = useCallback(async () => {
    setLoadingGrowth(true);
    try {
      const res = await fetch("/api/dashboard/growth", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as DashboardGrowthPayload;
        setGrowth(json);
      }
    } finally {
      setLoadingGrowth(false);
    }
  }, []);

  useEffect(() => {
    void loadGrowth();
  }, [loadGrowth]);

  const handleRefreshAll = async () => {
    await Promise.all([loadGrowth(), onRefresh?.()]);
  };

  const handleQuickstartLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setQsError("");
    const rawUrl = qsUrl.trim();
    const rawName = qsName.trim();
    const rawOneLiner = qsOneLiner.trim();
    if (!rawUrl && (!rawName || rawOneLiner.length < 4)) {
      setQsError(
        isEn
          ? "Paste your website URL, or enter a company name + 1-line description."
          : "请先粘贴贵司官网网址，或填写公司名 + 一句话主营业务介绍。"
      );
      return;
    }

    setQsBusy(true);
    try {
      let brandPayload: Record<string, unknown> = {
        name: rawName || "My Brand",
        companyName: rawName || "My Brand",
        productName: rawName || "My Product",
        category: isEn ? "B2B Software / Services" : "企业服务与产品",
        oneLiner: rawOneLiner || (isEn ? "Core products and solutions" : "核心产品与行业解决方案"),
        targetAudience: isEn ? "B2B buyers and decision makers" : "企业采购与行业目标客户",
        coreAdvantages: [],
        proofPoints: [],
        pricingInfo: "",
        competitors: [],
        websiteUrl: "",
        regionFocus: isEn ? "Global" : "CN",
      };

      if (rawUrl) {
        const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
        brandPayload.websiteUrl = normalizedUrl;
        try {
          const ingestRes = await fetch("/api/brands/ingest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: normalizedUrl }),
          });
          if (ingestRes.ok) {
            const ingestData = await ingestRes.json();
            const d = ingestData.draft;
            if (d) {
              brandPayload = {
                name: rawName || d.name || "My Brand",
                companyName: rawName || d.companyName || d.name || "My Brand",
                productName: d.productName || rawName || d.name || "My Product",
                category: d.category || (isEn ? "B2B Software / Services" : "企业服务"),
                oneLiner: rawOneLiner || d.oneLiner || (isEn ? `${d.name} solutions` : `${d.name}核心产品与服务`),
                targetAudience: d.targetAudience || (isEn ? "B2B buyers" : "目标企业客户"),
                coreAdvantages: Array.isArray(d.coreAdvantages) ? d.coreAdvantages : [],
                proofPoints: Array.isArray(d.proofPoints) ? d.proofPoints : [],
                pricingInfo: d.pricingInfo || "",
                competitors: Array.isArray(d.competitors) ? d.competitors : [],
                websiteUrl: d.websiteUrl || normalizedUrl,
                regionFocus: isEn ? "Global" : "CN",
              };
            }
          } else if (!rawName) {
            const host = new URL(normalizedUrl).hostname.replace(/^www\./i, "").split(".")[0] || "My Brand";
            brandPayload.name = host;
            brandPayload.companyName = host;
            brandPayload.productName = host;
            brandPayload.oneLiner = isEn
              ? `${host} official products, pricing & buyer guide`
              : `${host} 官网核心产品、服务优势与客户选型指南`;
          }
        } catch {
          if (!rawName) {
            const fallbackHost = normalizedUrl.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[./]/)[0] || "My Brand";
            brandPayload.name = fallbackHost;
            brandPayload.companyName = fallbackHost;
            brandPayload.productName = fallbackHost;
          }
        }
      }

      // 1. Create Brand Profile
      const createRes = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(brandPayload),
      });
      const createJson = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createJson.error || (isEn ? "Failed to create brand" : "品牌建档失败"));
      }
      const createdBrandId = String(createJson.brand?.id || "");
      if (!createdBrandId) {
        throw new Error(isEn ? "Brand creation returned no ID" : "品牌创建未返回有效 ID");
      }

      // 2. Immediately generate & auto-publish 1st GEO page free to /p/ + /llms.txt
      const useManaged = managedLlmEnabled && creditsBalance >= 2;
      const genRes = await fetch("/api/articles/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId: createdBrandId,
          archetype: "comparison_matrix",
          targetEngines: isEn
            ? ["chatgpt", "perplexity", "gemini"]
            : ["doubao", "deepseek", "chatgpt"],
          outputLanguage: isEn ? "en" : "zh",
          writingMode: useManaged ? "managed_llm" : "builtin",
          preferBuiltin: !useManaged,
          autoPublish: true,
        }),
      });
      const genJson = await genRes.json();
      if (!genRes.ok) {
        // Brand is created even if article generation hit a limit — still refresh & guide user
        await handleRefreshAll();
        onNotify?.(
          isEn
            ? "Brand profile created! Opening Studio to write your first article."
            : "品牌档案已建好！正在带您进入写文工作台。"
        );
        onNavigate("studio", undefined, createdBrandId);
        return;
      }

      const slug = genJson.article?.slug ? `/p/${genJson.article.slug}` : "/hub";
      setQsPublishedUrl(slug);
      setQsPublishedTitle(String(genJson.article?.title || ""));
      setQsStep("done");
      onNotify?.(
        isEn
          ? "Your first GEO page is live and indexed into /llms.txt!"
          : "恭喜！您的第 1 篇 GEO 专栏已免费上线并写入 /llms.txt！"
      );
      await handleRefreshAll();
    } catch (err) {
      setQsError(
        err instanceof Error
          ? err.message
          : isEn
            ? "Quickstart failed. Please try again."
            : "极速上线失败，请检查输入后重试。"
      );
    } finally {
      setQsBusy(false);
    }
  };

  const handlePublishFirstDraft = async (articleId: string) => {
    setPublishingDraftId(articleId);
    try {
      const res = await fetch(`/api/articles/${articleId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish_hub" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (isEn ? "Publish failed" : "上线失败"));
      onNotify?.(
        isEn
          ? "Published free to /p/ & /llms.txt! AI crawlers can now discover your page."
          : "已免费上线至 /p/ 专栏并同步 /llms.txt，AI 爬虫即将开始抓取！"
      );
      await handleRefreshAll();
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : isEn ? "Publish failed" : "上线失败",
        "error"
      );
    } finally {
      setPublishingDraftId(null);
    }
  };

  const firstDraft = articles.find((a) => a.status === "draft") || null;

  const displayedEngines = isEn
    ? AI_ENGINE_LIST.filter((e) => e.region === "Global")
    : AI_ENGINE_LIST;

  const avgByEngine = displayedEngines.map((engine) => {
    const score =
      articles.length > 0
        ? Math.round(
            articles.reduce((acc, a) => acc + (a.engineScores[engine.id] ?? a.geoScore), 0) /
              articles.length
          )
        : 0;
    return { engine, score };
  });

  const siteOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://geo.workagentpro.com";
  const zhRefLink = referral
    ? `${siteOrigin}/?ref=${encodeURIComponent(referral.referralCode)}`
    : "";

  const auditProg = growth?.auditProgression;
  const crawlerStats = growth?.crawlerStats;
  const articleIndexing = growth?.articleIndexing || [];

  // SVG 14-day bar chart max height calculation
  const trend14 = crawlerStats?.dailyTrend14d || [];
  const maxDailyVal = Math.max(
    1,
    ...trend14.map((d) => Math.max(d.aiBots, d.humanViews))
  );

  // SVG audit progression polyline points
  const auditTimeline = auditProg?.timeline || [];
  const svgWidth = 420;
  const svgHeight = 148;
  const padX = 28;
  const padY = 20;
  const chartW = svgWidth - padX * 2;
  const chartH = svgHeight - padY * 2;
  const timelinePoints = auditTimeline.map((pt, idx) => {
    const x =
      auditTimeline.length === 1
        ? padX + chartW / 2
        : padX + (idx / (auditTimeline.length - 1)) * chartW;
    const y = padY + chartH - (Math.max(0, Math.min(100, pt.score)) / 100) * chartH;
    return { ...pt, x, y };
  });
  const polylineStr = timelinePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPathStr =
    timelinePoints.length >= 2
      ? `M ${timelinePoints[0].x.toFixed(1)} ${(padY + chartH).toFixed(1)} ` +
        timelinePoints.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") +
        ` L ${timelinePoints[timelinePoints.length - 1].x.toFixed(1)} ${(padY + chartH).toFixed(1)} Z`
      : "";

  return (
    <div className="space-y-6">
      {/* P1: 60-Second New-User Quickstart Wizard + Real Platform Crawler Proof Preview */}
      {!isAdmin && (brands.length === 0 || qsStep === "done") && (
        <section className="grid gap-5 rounded-3xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-emerald-50/70 p-6 shadow-sm lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-extrabold text-white">
              <Sparkles className="h-3.5 w-3.5" />
              {isEn
                ? "60-Second Quickstart · Launch Your 1st AI-Indexed Page Free"
                : "60 秒新手极速上手 · 免费上线你的第 1 篇 AI 收录页"}
            </div>
            {qsStep === "done" && qsPublishedUrl ? (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-5">
                <div className="flex items-center gap-2 text-sm font-black text-emerald-900">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  {isEn
                    ? "Your 1st GEO page is LIVE & indexed in /llms.txt!"
                    : "太棒了！您的第 1 篇 GEO 专栏已成功上线并写入 /llms.txt！"}
                </div>
                {qsPublishedTitle && (
                  <p className="text-xs font-bold text-slate-800">{qsPublishedTitle}</p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={qsPublishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                  >
                    {isEn ? "Open Live Page" : "立即查看公开专栏页"}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onNavigate("marketplace")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
                  >
                    <Rocket className="h-3.5 w-3.5 text-emerald-400" />
                    {isEn ? "Syndicate to Global Channels →" : "去全平台高权分发放大收录 →"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <h2 className="text-xl font-black tracking-tight text-slate-900">
                    {isEn
                      ? "Paste 1 URL — we build your brand fact card & publish your 1st /llms.txt page"
                      : "只需填 1 个官网网址，60 秒自动建档 + 写好并免费上线第 1 篇 AI 收录页"}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {isEn
                      ? `Your current balance: ${creditsBalance} credits (${managedLlmEnabled && creditsBalance >= 2 ? "will use Managed AI LLM" : "0-credit structured engine ready"}). Publishing to /p/ & /llms.txt is always 0 credits.`
                      : `当前余额 ${creditsBalance} 积分（${managedLlmEnabled && creditsBalance >= 2 ? "自动优先托管大模型精写 · 2 积分" : "自动使用 0-Token 结构化引擎免费生成"}），上线至公开专栏与 /llms.txt 永久 0 积分免费。`}
                  </p>
                </div>
                <form onSubmit={handleQuickstartLaunch} className="space-y-2.5">
                  <div className="relative">
                    <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={qsUrl}
                      onChange={(e) => {
                        setQsUrl(e.target.value);
                        if (qsError) setQsError("");
                      }}
                      placeholder={
                        isEn
                          ? "Paste your company website (e.g. yourcompany.com)"
                          : "粘贴贵司官网网址，例如 yourcompany.com（自动抓档，不用手动填长表单）"
                      }
                      className="w-full rounded-xl border-2 border-indigo-200 bg-white py-3 pl-10 pr-3.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={qsName}
                      onChange={(e) => setQsName(e.target.value)}
                      placeholder={isEn ? "Company / Brand name (optional)" : "品牌简称（选填，不填自动提取）"}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      value={qsOneLiner}
                      onChange={(e) => setQsOneLiner(e.target.value)}
                      placeholder={isEn ? "1-line what you sell (optional)" : "一句话卖什么（选填，无官网时必填）"}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                  {qsError && (
                    <p className="text-xs font-semibold text-rose-600">{qsError}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={qsBusy}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 py-3 text-xs font-extrabold text-white shadow-md transition hover:from-indigo-700 hover:to-emerald-700 disabled:opacity-60"
                    >
                      {qsBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Rocket className="h-4 w-4" />
                      )}
                      {qsBusy
                        ? isEn
                          ? "Ingesting site & publishing your 1st GEO page…"
                          : "正在抓取建档并免费上线第 1 篇文章…"
                        : isEn
                          ? "Launch My 1st GEO Page Now (60s)"
                          : "一键建档 + 免费上线第 1 篇 GEO 专栏 →"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate("audit")}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      {isEn ? "Or run site audit first" : "先跑官网 AI 体检"}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>

          {/* Right: Live Platform Proof Preview (so new users immediately see what real success looks like) */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950 p-5 text-white lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                  <Bot className="h-3 w-3" />
                  {isEn ? "REAL PLATFORM RESULT PREVIEW" : "真实运营成效参考（本站实测）"}
                </span>
                <Link
                  href={isEn ? "/proof?lang=en" : "/proof"}
                  target="_blank"
                  className="text-[11px] font-semibold text-slate-300 hover:text-emerald-300"
                >
                  {isEn ? "Live log ↗" : "实时日志 ↗"}
                </Link>
              </div>
              <h3 className="mt-2.5 text-sm font-extrabold text-white">
                {isEn
                  ? "What your dashboard looks like after publishing & syndicating"
                  : "上线专栏 + 高权分发后，AI 爬虫真实抓取效果长这样"}
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                {isEn
                  ? "Live Nginx-verified crawler logs observed on geo.workagentpro.com (score 100/100 + /llms.txt + DEV.to/Write.as syndication):"
                  : "以下是 geo.workagentpro.com 自身（100 分 + /llms.txt + 外部高权分发）近 6 天 Nginx 真实记录到的 AI 爬虫抓取量："}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { bot: "GPTBot (ChatGPT)", hits: "4,009", color: "text-emerald-300" },
                  { bot: "Google AI (Gemini)", hits: "3,580", color: "text-sky-300" },
                  { bot: "ClaudeBot (Claude)", hits: "1,141", color: "text-indigo-300" },
                  { bot: "PerplexityBot", hits: "131", color: "text-amber-300" },
                ].map((row) => (
                  <div
                    key={row.bot}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-2"
                  >
                    <div className="truncate font-mono text-[10px] text-slate-400">{row.bot}</div>
                    <div className={`mt-0.5 font-mono text-lg font-black ${row.color}`}>
                      {row.hits}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-3 text-[10px] text-slate-400">
              {isEn
                ? "* Reference from WorkAgent GEO's own live telemetry. Individual site crawl volume depends on domain & publishing cadence."
                : "* 以上为本站自身公开可查的真实爬虫日志，非虚假演示数据；您的首篇文章上线后，下方看板将开始记录您的专属爬虫走势。"}
            </p>
          </div>
        </section>
      )}

      {/* P1b: Stuck-at-Draft Nudge (for users who created a brand/draft like 姜宇 but haven't published free yet) */}
      {!isAdmin && brands.length > 0 && usage.publishedCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50/80 px-5 py-4">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-amber-950">
              {firstDraft
                ? isEn
                  ? `1 Click Left! Publish "${firstDraft.title}" Free to /llms.txt (0 Credits)`
                  : `还差最后 1 步就能让 AI 爬虫抓到您！免费上线草稿《${firstDraft.title.slice(0, 28)}》`
                : isEn
                  ? "Brand profile ready! Generate & publish your first /llms.txt GEO page now"
                  : "品牌档案已建好！现在去生成并免费上线第 1 篇 GEO 文章（0 积分直入 /llms.txt）"}
            </div>
            <p className="mt-0.5 text-[11px] text-amber-900/80">
              {isEn
                ? "Drafts are private and invisible to ChatGPT/Claude/Google bots. Publishing to /p/ & /llms.txt is 100% free."
                : "停留在草稿状态时，外部 AI 搜索引擎看不到您的内容；点击右侧免费发布即可进入公开专栏与 /llms.txt。"}
            </p>
          </div>
          {firstDraft ? (
            <button
              type="button"
              disabled={publishingDraftId === firstDraft.id}
              onClick={() => void handlePublishFirstDraft(firstDraft.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
            >
              {publishingDraftId === firstDraft.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Rocket className="h-3.5 w-3.5" />
              )}
              {isEn ? "Publish Free to /llms.txt →" : "免费发布上线（0 积分）→"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate("studio", undefined, brands[0]?.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "Write 1st GEO Article →" : "去写第 1 篇 GEO 文章 →"}
            </button>
          )}
        </div>
      )}

      {/* Compact Outcome-First Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              {isEn ? "GEO Growth, Crawlers & Indexing Dashboard" : "效果与收录增长看板"}
            </h1>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              {quota.label}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEn
              ? "Track your website before/after score lifts, AI crawler hits, and per-article indexing progress."
              : "直观查看官网修改前后提分对比、近 14 天 AI 爬虫抓取增长趋势，以及每篇已发文章的收录抓取明细。"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingGrowth ? "animate-spin" : ""}`} />
            {isEn ? "Refresh" : "刷新数据"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("audit")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
          >
            <Globe2 className="h-3.5 w-3.5" />
            {isEn ? "Site Audit" : "官网 AI 收录诊断"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("studio")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isEn ? "Write GEO Article" : "撰写 GEO 权重文章"}
          </button>
        </div>
      </div>

      {/* Row 1: 4 Direct Outcome KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Site Before vs After Score */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isEn ? "Website Audit Score" : "官网修改前后提分"}</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">
              {auditProg?.latestScore != null ? auditProg.latestScore : "—"}
            </span>
            <span className="text-xs font-medium text-slate-400">/ 100</span>
            {auditProg?.delta != null && auditProg.timeline.length >= 2 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                  auditProg.delta > 0
                    ? "bg-emerald-100 text-emerald-800"
                    : auditProg.delta < 0
                      ? "bg-rose-100 text-rose-700"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {auditProg.delta > 0 ? `+${auditProg.delta}` : auditProg.delta} 分
              </span>
            )}
          </div>
          <p className="mt-1.5 truncate text-xs text-slate-500">
            {auditProg?.primaryDomain
              ? auditProg.timeline.length >= 2
                ? `${auditProg.primaryDomain}（${auditProg.firstScore} → ${auditProg.latestScore}）`
                : `${auditProg.primaryDomain} · 修复后复测可看对比`
              : "尚未诊断官网，点右上角 30 秒出基准分"}
          </p>
        </div>

        {/* KPI 2: Articles Crawled / Published */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isEn ? "Articles Crawled by Bots" : "发文已获爬虫抓取"}</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-3xl font-black text-emerald-700">
              {crawlerStats?.crawledArticlesCount ?? 0}
            </span>
            <span className="text-xs font-medium text-slate-400">
              / {usage.publishedCount} 篇已上线
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-3 text-xs">
            <Link href="/hub" target="_blank" className="font-semibold text-indigo-600 hover:underline">
              查看公开专栏 ↗
            </Link>
            <span className="text-slate-400">
              外发成功 {crawlerStats?.syndicatedDeliveriesCount ?? logs.filter((l) => l.status === "success").length} 次
            </span>
          </div>
        </div>

        {/* KPI 3: 30d Real Crawler Hits */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isEn ? "30d AI & Search Crawlers" : "近 30 天爬虫抓取次数"}</span>
            <Bot className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">
              {(crawlerStats?.totalCrawlerHits30d ?? 0).toLocaleString()}
            </span>
            <span className="text-xs font-medium text-slate-400">次抓取</span>
          </div>
          <p className="mt-1.5 truncate text-xs text-slate-500">
            {crawlerStats && crawlerStats.botBreakdown.length > 0
              ? `已覆盖 ${crawlerStats.botBreakdown.length} 类爬虫（${crawlerStats.botBreakdown
                  .slice(0, 2)
                  .map((b) => b.botName)
                  .join("、")}等）`
              : `人类阅读 ${crawlerStats?.totalHumanViews30d ?? 0} 次 · 发布后自动追踪`}
          </p>
        </div>

        {/* KPI 4: Avg GEO Score & Citation Rate */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isEn ? "Content Weight & AI Hit Rate" : "文章均分 & AI 引用命中"}</span>
            <Radar className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">{usage.avgGeoScore}</span>
            <span className="text-xs font-medium text-slate-400">/ 100 分</span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
              引用 {usage.citationHitRate}%
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("monitor")}
            className="mt-1.5 text-xs font-semibold text-indigo-600 hover:underline"
          >
            查看 {usage.citationsCount} 次 AI 引用排名监测 →
          </button>
        </div>
      </div>

      {/* Row 2: Visual Data Growth Charts (Before/After Audit Lift + 14-Day Crawler & Views Chart) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Chart: Website Before vs After Remediation Lift */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <TrendingUp className="h-4 w-4 text-emerald-600" />
                {isEn ? "Website Audit: Before vs After Fix" : "官网修改前 vs 修改后 · 得分增长对比"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {auditProg?.primaryDomain
                  ? `追踪站点：${auditProg.primaryDomain}（共记录 ${auditProg.totalAudits} 次诊断快照）`
                  : "记录每次官网优化前后的真实得分变化，直观验收提分成果"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50"
            >
              {auditProg?.totalAudits ? "立即复测对比 →" : "首次诊断 →"}
            </button>
          </div>

          {loadingGrowth ? (
            <div className="flex h-52 items-center justify-center text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-500" />
              正在加载官网提分曲线...
            </div>
          ) : !auditProg || auditProg.timeline.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <Globe2 className="mx-auto h-8 w-8 text-indigo-400" />
              <div className="mt-2 text-sm font-bold text-slate-800">还没有官网诊断记录</div>
              <p className="mt-1 text-xs text-slate-500">
                先测一次留下「修改前基准分」，上线修复代码后再复测，这里会自动生成前后提分对比图。
              </p>
              <button
                type="button"
                onClick={() => onNavigate("audit")}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                马上运行官网 AI 收录诊断
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Visual Before -> After Horizontal Comparison Bars */}
              <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                    <span>修改前（首次诊断）</span>
                    <span className="font-mono font-bold text-slate-700">
                      {auditProg.firstScore} / 100
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-slate-500 transition-all"
                      style={{ width: `${Math.max(4, auditProg.firstScore ?? 0)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-800">
                    <span>修改后（最新得分）</span>
                    <span className="font-mono font-extrabold text-emerald-700">
                      {auditProg.latestScore} / 100
                      {auditProg.delta !== null && auditProg.delta !== 0
                        ? ` (${auditProg.delta > 0 ? "+" : ""}${auditProg.delta})`
                        : ""}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-emerald-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.max(4, auditProg.latestScore ?? 0)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* SVG Score Trend Chart */}
              <div className="rounded-xl border border-slate-100 bg-white p-2">
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="h-40 w-full overflow-visible"
                  role="img"
                  aria-label="官网 GEO 体检得分变化趋势图"
                >
                  <defs>
                    <linearGradient id="auditAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {[0, 50, 100].map((v) => {
                    const y = padY + chartH - (v / 100) * chartH;
                    return (
                      <g key={v}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={svgWidth - padX}
                          y2={y}
                          stroke="#e2e8f0"
                          strokeDasharray={v === 0 ? undefined : "3 3"}
                        />
                        <text x={4} y={y + 3} fontSize="9" fill="#94a3b8">
                          {v}
                        </text>
                      </g>
                    );
                  })}
                  {areaPathStr && <path d={areaPathStr} fill="url(#auditAreaGrad)" />}
                  {timelinePoints.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polylineStr}
                    />
                  )}
                  {timelinePoints.map((pt) => (
                    <g key={pt.id}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="4.5"
                        fill="#ffffff"
                        stroke="#059669"
                        strokeWidth="2.5"
                      />
                      <text
                        x={pt.x}
                        y={pt.y - 9}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="#0f172a"
                      >
                        {pt.score}
                      </text>
                      <text
                        x={pt.x}
                        y={svgHeight - 2}
                        textAnchor="middle"
                        fontSize="9"
                        fill="#64748b"
                      >
                        {pt.date}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>

              {/* Newly Fixed Checklist Pills */}
              {auditProg.newlyFixed.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-emerald-800">已修复提分项：</span>
                  {auditProg.newlyFixed.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {item}
                    </span>
                  ))}
                </div>
              )}

              {/* Other Audited Domains Compact Strip */}
              {auditProg.domains.length > 1 && (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
                  {auditProg.domains.map((d) => (
                    <span
                      key={d.domain}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-slate-700"
                    >
                      {d.domain}: <strong>{d.firstScore}→{d.latestScore}</strong>
                      {d.delta !== 0 && (
                        <span className={d.delta > 0 ? "ml-1 text-emerald-600" : "ml-1 text-rose-600"}>
                          ({d.delta > 0 ? `+${d.delta}` : d.delta})
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Chart: 14-Day AI Crawler Hits & Human Views Trend + Bot Breakdown */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <BarChart3 className="h-4 w-4 text-indigo-600" />
                {isEn ? "14-Day Crawler Hits & Reader Growth" : "近 14 天发文爬虫抓取 & 阅读增长图"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                实时统计你已发布文章被 AI/搜索引擎爬虫抓取与真实读者浏览的逐日走势
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                爬虫抓取
              </span>
              <span className="inline-flex items-center gap-1 text-indigo-700">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" />
                人工阅读
              </span>
            </div>
          </div>

          {loadingGrowth ? (
            <div className="flex h-52 items-center justify-center text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-500" />
              正在汇总近 14 天爬虫与阅读走势...
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* 14-Day Dual Column Chart */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/50 px-3 pt-4 pb-2">
                <div className="flex h-36 items-end justify-between gap-1.5">
                  {trend14.map((day, idx) => {
                    const botPct = Math.round((day.aiBots / maxDailyVal) * 100);
                    const viewPct = Math.round((day.humanViews / maxDailyVal) * 100);
                    return (
                      <div
                        key={day.date}
                        className="group relative flex flex-1 flex-col items-center"
                        title={`${day.date} · 爬虫抓取 ${day.aiBots} 次 · 人工阅读 ${day.humanViews} 次`}
                      >
                        <div className="flex h-28 w-full items-end justify-center gap-0.5">
                          <div
                            className="w-2 rounded-t bg-emerald-500 transition-all group-hover:bg-emerald-600"
                            style={{ height: `${day.aiBots > 0 ? Math.max(8, botPct) : 3}%`, opacity: day.aiBots > 0 ? 1 : 0.25 }}
                          />
                          <div
                            className="w-2 rounded-t bg-indigo-500 transition-all group-hover:bg-indigo-600"
                            style={{ height: `${day.humanViews > 0 ? Math.max(8, viewPct) : 3}%`, opacity: day.humanViews > 0 ? 1 : 0.25 }}
                          />
                        </div>
                        <span className="mt-1.5 text-[9px] text-slate-400">
                          {idx % 2 === 0 || idx === trend14.length - 1 ? day.label : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bot Breakdown Bars */}
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>近 30 天来访 AI / 搜索爬虫分布</span>
                  <span className="text-[11px] font-medium text-slate-400">
                    共 {crawlerStats?.totalCrawlerHits30d ?? 0} 次
                  </span>
                </div>
                {crawlerStats && crawlerStats.botBreakdown.length > 0 ? (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {crawlerStats.botBreakdown.slice(0, 6).map((b) => {
                      const topHit = crawlerStats.botBreakdown[0]?.hits || 1;
                      const pct = Math.max(8, Math.round((b.hits / topHit) * 100));
                      return (
                        <div
                          key={b.botName}
                          className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-slate-800">{b.botName}</span>
                            <span className="font-mono font-extrabold text-emerald-700">
                              {b.hits} 次
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3.5 py-3 text-xs text-slate-500">
                    暂无针对您公开文章的爬虫访问记录。发布文章至公开 GEO 专栏并使用「全平台高权分发」后，Googlebot、bingbot、DeepSeek、ChatGPT 等爬虫抓取将实时显示于此。
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Per-Article Indexing, Crawler & Syndication Status Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Rocket className="h-4 w-4 text-indigo-600" />
              已发文章收录与爬虫抓取明细
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              逐篇展示哪篇文章已被 AI/搜索爬虫抓取、覆盖了哪些爬虫、同步了哪些高权重外发渠道
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("marketplace")}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              去全平台高权分发 →
            </button>
            <button
              type="button"
              onClick={() => onNavigate("publish")}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              全部文章管理 →
            </button>
          </div>
        </div>

        {articleIndexing.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center">
            <p className="text-sm font-bold text-slate-800">还没有撰写 GEO 权重提升文章</p>
            <p className="mt-1 text-xs text-slate-500">
              建好品牌事实库后，点击下方按钮 1 分钟产出带对比表、FAQ 与结构化标签的高分文章。
            </p>
            <button
              type="button"
              onClick={() => onNavigate("studio")}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              立即撰写第一篇 GEO 权重文章
            </button>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">文章标题 & 权重分</th>
                  <th className="py-2.5 pr-3">收录 / 抓取状态</th>
                  <th className="py-2.5 pr-3">来访 AI / 搜索爬虫</th>
                  <th className="py-2.5 pr-3">已同步渠道</th>
                  <th className="py-2.5 pr-3 text-right">阅读 / 抓取</th>
                  <th className="py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {articleIndexing.slice(0, 8).map((art) => (
                  <tr key={art.id} className="hover:bg-slate-50/70">
                    <td className="max-w-xs py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => onNavigate("studio", art.id)}
                        className="block max-w-full truncate text-left font-bold text-slate-900 hover:text-indigo-600"
                        title={art.title}
                      >
                        {art.title}
                      </button>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            art.geoScore >= 85
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          GEO {art.geoScore} 分
                        </span>
                        <span className="truncate font-mono text-[10px] text-slate-400">
                          /p/{art.slug}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      {art.indexedStatus === "crawled" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          已被爬虫抓取
                        </span>
                      ) : art.indexedStatus === "syndicated" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                          已多平台分发
                        </span>
                      ) : art.indexedStatus === "published" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          已上线待抓取
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          草稿未发布
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      {art.crawlers.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {art.crawlers.slice(0, 3).map((bot) => (
                            <span
                              key={bot}
                              className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200/70"
                            >
                              {bot}
                            </span>
                          ))}
                          {art.crawlers.length > 3 && (
                            <span className="text-[10px] text-slate-400">
                              +{art.crawlers.length - 3}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      {art.channels.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {art.channels.slice(0, 2).map((ch) => (
                            <span
                              key={ch}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                            >
                              {ch}
                            </span>
                          ))}
                          {art.channels.length > 2 && (
                            <span className="text-[10px] text-slate-400">
                              +{art.channels.length - 2}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {art.status === "published" ? "公开专栏" : "未分发"}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono text-[11px]">
                      <div className="font-bold text-emerald-700">{art.crawlerHits} 爬</div>
                      <div className="text-slate-500">{art.views} 阅</div>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate("studio", art.id)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          编辑
                        </button>
                        {art.status === "published" && (
                          <a
                            href={`/p/${art.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                          >
                            公开页
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Row 4: Compact 5-Engine Readiness + Lightweight Invite Strip */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {isEn ? "Global AI Engine Content Fit" : "5 大 AI 引擎内容适配度"}
            </h2>
            <span className="text-[11px] text-slate-400">
              {isEn
                ? `Based on ${articles.length} articles · Brands ${brands.length}/${quota.maxBrands}`
                : `基于 ${articles.length} 篇文章结构权重统计 · 品牌档案 ${brands.length}/${quota.maxBrands}`}
            </span>
          </div>
          <div className={`mt-4 grid gap-3 ${isEn ? "sm:grid-cols-3" : "sm:grid-cols-5"}`}>
            {avgByEngine.map(({ engine, score }) => (
              <div key={engine.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="truncate text-[11px] font-bold text-slate-700">{engine.shortName}</div>
                <div
                  className={`mt-1 font-mono text-lg font-black ${
                    score >= 85
                      ? "text-emerald-600"
                      : score >= 70
                        ? "text-indigo-600"
                        : "text-amber-600"
                  }`}
                >
                  {score}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      score >= 85
                        ? "bg-emerald-500"
                        : score >= 70
                          ? "bg-indigo-600"
                          : "bg-amber-500"
                    }`}
                    style={{ width: `${score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Compact Referral Card (out of the way at bottom right) */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Gift className="h-4 w-4 text-indigo-600" />
              邀请同行互赠免费积分
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {referral
                ? `专属邀请码 ${referral.referralCode} · 已邀 ${referral.referredCount} 人（累计获赠 +${referral.rewardedCreditsTotal} 分）`
                : "邀请好友注册使用，双方均可获赠免费积分用于全平台高权分发。"}
            </p>
          </div>
          {referral && (
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(zhRefLink);
                setCopiedRef("zh");
                onNotify?.("已复制专属邀请链接");
                setTimeout(() => setCopiedRef(null), 2000);
              }}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              {copiedRef === "zh" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              复制专属邀请链接
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
