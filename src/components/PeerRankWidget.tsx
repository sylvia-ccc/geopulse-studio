"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Check,
  CheckCircle2,
  Crown,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Mail,
  Printer,
  Send,
  Share2,
  Sparkles,
  TrendingUp,
  Trophy,
  XCircle,
} from "lucide-react";
import {
  PEER_RANK_INDUSTRIES,
  type IndustryPeerRankResult,
  type PeerRankIndustryId,
} from "@/lib/geo/peer-ranking";
import type { AuditLocale } from "@/lib/geo/audit-localization";
import { ChinaPayCheckoutButton } from "@/components/ChinaPayCheckoutButton";
import { StripeCheckoutButton } from "@/components/StripeCheckoutButton";
import { getOrCreateVisitorSessionId } from "@/components/VisitorBehaviorTracker";
import { extractReferrerHost } from "@/lib/attribution";
import { buildPeerRankPosterDataUrl } from "@/lib/geo/share-poster";
import { SharePosterModal } from "@/components/SharePosterModal";

interface PeerRankApiResponse {
  locale: AuditLocale;
  auditToken: string;
  report: {
    targetUrl: string;
    origin: string;
    overallScore: number;
    grade: string;
    ttfbMs: number;
    checks: {
      hasRobotsTxt: boolean;
      hasLlmsTxt: boolean;
      hasSitemapXml: boolean;
      hasJsonLd: boolean;
      isSsrRich: boolean;
      wordCount: number;
    };
    botPermissions: Array<{ bot: string; engine: string; allowed: boolean }>;
    topRecommendations: Array<{ id?: string; severity: string; title: string; detail: string }>;
    totalRecommendations: number;
    remediationPreview?: {
      title: string;
      filename: string;
      summary: string;
      code: string;
    } | null;
    remediationTotalCount?: number;
  };
  peerRanking: IndustryPeerRankResult;
}

interface Props {
  initialLocale?: AuditLocale;
  initialIndustry?: string;
}

const FEATURED_INDUSTRIES = PEER_RANK_INDUSTRIES.filter((i) => i.featured);

const QUICK_EXAMPLES_ZH: Array<{ label: string; domain: string; industry: PeerRankIndustryId }> = [
  { label: "店匠 Shoplazza (跨境SaaS)", domain: "shoplazza.com", industry: "crossborder_saas" },
  { label: "用友 (企业ERP)", domain: "yonyou.com", industry: "enterprise_crm_erp" },
  { label: "比亚迪 (新能源制造)", domain: "byd.com", industry: "manufacturing_ev" },
  { label: "名创优品 (新消费)", domain: "miniso.com", industry: "cultural_creative" },
];

const QUICK_EXAMPLES_EN: Array<{ label: string; domain: string; industry: PeerRankIndustryId }> = [
  { label: "Figma (SaaS)", domain: "figma.com", industry: "saas_seo" },
  { label: "Canva (Cloud & Design)", domain: "canva.com", industry: "cloud_devtools" },
  { label: "Vanta (Cybersecurity)", domain: "vanta.com", industry: "cybersecurity_cloud" },
  { label: "Stripe (AI & Dev)", domain: "stripe.com", industry: "ai_dev" },
];

export function PeerRankWidget({ initialLocale = "zh", initialIndustry = "auto" }: Props) {
  const [locale, setLocale] = useState<AuditLocale>(initialLocale);
  const [industryId, setIndustryId] = useState<string>(initialIndustry || "auto");
  const [url, setUrl] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PeerRankApiResponse | null>(null);

  // Instant 1-field email PDF report capture
  const [email, setEmail] = useState("");
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureSuccess, setCaptureSuccess] = useState("");
  const [captureReportUrl, setCaptureReportUrl] = useState("");
  const [captureError, setCaptureError] = useState("");
  const [copiedShare, setCopiedShare] = useState(false);
  const [posterUrl, setPosterUrl] = useState("");
  const [posterOpen, setPosterOpen] = useState(false);

  const autoRanRef = useRef(false);
  const isEn = locale === "en";

  const openRankPosterModal = () => {
    if (!result?.peerRanking) return;
    const rankInfo = result.peerRanking;
    const dataUrl = buildPeerRankPosterDataUrl({
      locale,
      companyName: rankInfo.targetName,
      domain: rankInfo.targetDomain,
      industryLabel: isEn ? rankInfo.industryLabelEn : rankInfo.industryLabelZh,
      rank: rankInfo.rank,
      totalPeers: rankInfo.totalPeers,
      percentile: rankInfo.percentile,
      score: rankInfo.targetScore,
      grade: rankInfo.targetGrade,
      sectorAvgScore: rankInfo.sectorAvgScore,
      peerAboveName: rankInfo.peerAbove?.name,
      peerAboveScore: rankInfo.peerAbove?.score,
      projectedRank: rankInfo.projectedRank,
      projectedScore: rankInfo.projectedScore,
      topGaps: rankInfo.overtakeSteps.map((s) => ({
        title: isEn ? s.titleEn : s.titleZh,
        pointsGain: s.pointsGain,
      })),
    });
    if (dataUrl) {
      setPosterUrl(dataUrl);
      setPosterOpen(true);
    }
  };

  const runPeerRankTest = useCallback(
    async (targetUrl: string, targetIndustry: string, runLocale: AuditLocale, customName = "") => {
      const cleaned = targetUrl.trim();
      if (!cleaned) {
        setError(
          runLocale === "en"
            ? "Please enter your company website domain (e.g. yourcompany.com)"
            : "请先输入贵司官网域名（例如 yourcompany.com）"
        );
        return;
      }
      setError("");
      setLoading(true);
      setCaptureSuccess("");
      setCaptureReportUrl("");
      setCaptureError("");
      try {
        const params =
          typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const attribution =
          typeof window !== "undefined"
            ? {
                source: params?.get("utm_source") || "peer_rank",
                medium: params?.get("utm_medium") || "rank_widget",
                campaign: params?.get("utm_campaign") || targetIndustry,
                referrerHost: extractReferrerHost(document.referrer || ""),
              }
            : undefined;

        const res = await fetch("/api/public/peer-rank", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: cleaned,
            industryId: targetIndustry || "auto",
            companyName: customName.trim() || undefined,
            locale: runLocale,
            sessionId: getOrCreateVisitorSessionId() || undefined,
            attribution,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data.error ||
              (runLocale === "en"
                ? "Could not complete peer ranking test. Check the domain and try again."
                : "未能完成同行排名测试，请检查官网域名可正常访问后重试。")
          );
        }
        setResult(data as PeerRankApiResponse);
        if (targetIndustry === "auto" && data.peerRanking?.industryId) {
          setIndustryId(data.peerRanking.industryId);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : runLocale === "en"
              ? "Peer ranking test failed"
              : "同行排名测试失败"
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (autoRanRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paramLang = params.get("lang");
    const effectiveLocale: AuditLocale =
      paramLang === "en" ? "en" : paramLang === "zh" ? "zh" : initialLocale;
    if (effectiveLocale !== locale) setLocale(effectiveLocale);
    const paramInd = params.get("industry");
    if (paramInd) setIndustryId(paramInd);
    const qUrl = params.get("url")?.trim();
    if (qUrl) {
      autoRanRef.current = true;
      setUrl(qUrl);
      if (params.get("auto") === "1") {
        void runPeerRankTest(qUrl, paramInd || initialIndustry || "auto", effectiveLocale);
      }
    }
  }, [initialIndustry, initialLocale, locale, runPeerRankTest]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runPeerRankTest(url, industryId, locale, companyName);
  };

  const handleEmailCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result?.auditToken || !email.trim()) return;
    setCaptureBusy(true);
    setCaptureError("");
    try {
      const r = result.report;
      const reportSnapshot = {
        origin: r.origin,
        targetUrl: r.targetUrl,
        ttfbMs: r.ttfbMs,
        checks: [
          {
            id: "robots",
            label: isEn ? "robots.txt AI Crawler Policy" : "robots.txt 爬虫访问协议",
            passed: r.checks.hasRobotsTxt,
            detail: r.checks.hasRobotsTxt
              ? isEn ? "Public /robots.txt detected" : "已配置公开 robots.txt 文件"
              : isEn ? "No /robots.txt detected" : "未检测到标准 /robots.txt",
          },
          {
            id: "llms",
            label: isEn ? "/llms.txt AI Index File" : "/llms.txt AI 事实索引文件",
            passed: r.checks.hasLlmsTxt,
            detail: r.checks.hasLlmsTxt
              ? isEn ? "Plain-text /llms.txt detected" : "已部署纯文本 /llms.txt"
              : isEn ? "Missing /llms.txt (-18 pts)" : "缺失 /llms.txt（核心丢分项 -18 分）",
          },
          {
            id: "jsonld",
            label: isEn ? "Schema.org JSON-LD Structured Data" : "Schema.org JSON-LD 结构化数据",
            passed: r.checks.hasJsonLd,
            detail: r.checks.hasJsonLd
              ? isEn ? "Structured entity markup detected" : "已嵌入结构化实体标记"
              : isEn ? "Missing JSON-LD entity markup (-15 pts)" : "缺少 JSON-LD 实体标记（-15 分）",
          },
          {
            id: "ssr",
            label: isEn ? "Server-Rendered HTML Readability" : "首屏服务端渲染与文本丰度",
            passed: r.checks.isSsrRich,
            detail: isEn
              ? `Initial HTML contains ~${r.checks.wordCount} characters`
              : `首屏 HTML 直出约 ${r.checks.wordCount} 字符`,
          },
        ],
        botPermissions: Object.fromEntries(
          r.botPermissions.map((b) => [b.bot, b.allowed ? "allowed" : "blocked"])
        ),
        topRecommendations: r.topRecommendations.map((item) => ({
          severity: item.severity,
          title: item.title,
          detail: item.detail,
        })),
        remediationPreview: r.remediationPreview
          ? {
              title: r.remediationPreview.title,
              filename: r.remediationPreview.filename,
              code: r.remediationPreview.code,
            }
          : null,
      };
      const res = await fetch("/api/public/capture-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          companyName: result.peerRanking.targetName,
          contactIntent: "audit_followup",
          locale,
          consent: true,
          auditToken: result.auditToken,
          sessionId: getOrCreateVisitorSessionId() || undefined,
          reportSnapshot,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (isEn ? "Failed to send report" : "发送报告失败"));
      setCaptureSuccess(
        data.message ||
          (isEn
            ? "PDF peer ranking & fix report sent to your email!"
            : "同行排名 PDF 报告与修复代码包已发至您的邮箱！")
      );
      setCaptureReportUrl(typeof data.reportUrl === "string" ? data.reportUrl : "");
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : isEn ? "Request failed" : "提交失败");
    } finally {
      setCaptureBusy(false);
    }
  };

  const buildSharePayload = () => {
    if (!result) return { url: "", text: "" };
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://geo.workagentpro.com";
    const qs = new URLSearchParams({
      url: result.report.origin,
      industry: result.peerRanking.industryId,
      auto: "1",
      utm_source: isEn ? "peer_rank_share" : "wechat_rank_share",
      utm_medium: "share",
    });
    if (isEn) qs.set("lang", "en");
    const shareUrl = `${origin}/rank?${qs.toString()}`;
    const shareSummary = isEn
      ? `${result.peerRanking.targetDomain} ranked #${result.peerRanking.rank}/${result.peerRanking.totalPeers} (${result.peerRanking.targetScore}/100) in ${result.peerRanking.industryLabelEn} AI Search Readiness — test your company free: ${shareUrl}`
      : `刚测了一下 ${result.peerRanking.targetDomain} 在「${result.peerRanking.industryLabelZh}」的 AI 搜索收录排名：第 ${result.peerRanking.rank}/${result.peerRanking.totalPeers} 名（${result.peerRanking.targetScore}/100 分，超过 ${result.peerRanking.percentile}% 同行）！测测你们公司排第几：${shareUrl}`;
    return { url: shareUrl, text: shareSummary };
  };

  const handleCopyShareLink = async () => {
    if (!result) return;
    const { url: shareUrl, text: shareSummary } = buildSharePayload();
    if (!isEn && typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${result.peerRanking.targetName} 行业排名第 ${result.peerRanking.rank}/${result.peerRanking.totalPeers} 名`,
          text: shareSummary,
          url: shareUrl,
        });
        return;
      } catch {
        // fall through to clipboard copy
      }
    }
    await navigator.clipboard.writeText(shareSummary);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2500);
  };

  const quickExamples = isEn ? QUICK_EXAMPLES_EN : QUICK_EXAMPLES_ZH;
  const pr = result?.peerRanking;

  return (
    <div lang={locale} className="space-y-6">
      {/* Main Input Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-lg shadow-indigo-950/5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-800 ring-1 ring-amber-200">
              <Trophy className="h-3.5 w-3.5 text-amber-600" />
              {isEn
                ? "Free Live Benchmark Test · 200 Real Companies · 20 Industries"
                : "免费在线实测 · 200 家真实企业基准库 · 20 大行业"}
            </div>
            <h2 className="mt-2.5 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
              {isEn
                ? "Where does your company rank among industry peers in AI Search?"
                : "测一测：你的公司在同行业 AI 搜索收录榜里排第几？"}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              {isEn
                ? "Enter your domain to live-audit your AI crawlability (ChatGPT Search, Claude, Perplexity, Google AI) and see your exact rank against audited peers — plus the fastest fixes to overtake the competitor right above you."
                : "输入公司官网，30 秒实时对比豆包 / DeepSeek / ChatGPT / Perplexity 可抓取表现，直接给出贵司在同行业实测榜的准确排名、排在你正前方的竞争对手，以及最快反超方案。"}
            </p>
          </div>
          <div className="inline-flex shrink-0 rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLocale("en")}
              className={`rounded-full px-2.5 py-0.5 transition ${isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLocale("zh")}
              className={`rounded-full px-2.5 py-0.5 transition ${!isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              中文
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Step 1: Industry Quick Pills + Full Dropdown */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700">
                {isEn ? "1. Choose your industry (or Auto-Detect):" : "1. 选择贵司所属行业（默认智能识别）："}
              </span>
              <select
                value={industryId}
                onChange={(e) => setIndustryId(e.target.value)}
                aria-label={isEn ? "Select industry" : "选择所属行业"}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
              >
                <option value="auto">
                  {isEn ? "✨ Auto-detect from website" : "✨ 根据官网自动匹配行业"}
                </option>
                {PEER_RANK_INDUSTRIES.map((ind) => (
                  <option key={ind.id} value={ind.id}>
                    {isEn
                      ? `${ind.labelEn} (${ind.peerCount} peers · avg ${ind.avgScore})`
                      : `${ind.labelZh}（${ind.peerCount} 家实测 · 均分 ${ind.avgScore}）`}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setIndustryId("auto")}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  industryId === "auto"
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300"
                }`}
              >
                {isEn ? "✨ Auto-detect" : "✨ 智能识别"}
              </button>
              {FEATURED_INDUSTRIES.map((ind) => (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => setIndustryId(ind.id)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    industryId === ind.id
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300"
                  }`}
                >
                  {isEn ? ind.labelEn : ind.labelZh}
                </button>
              ))}
            </div>
          </div>

          {/* Step 2: Website URL + Submit */}
          <div className="grid gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (error) setError("");
                }}
                placeholder={
                  isEn
                    ? "Enter your website (e.g. yourcompany.com)"
                    : "输入贵司官网网址，例如 yourcompany.com"
                }
                aria-label={isEn ? "Company website URL" : "公司官网网址"}
                className="w-full rounded-xl border-2 border-slate-200 bg-slate-50/50 py-3 pl-10 pr-3 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
            <div className="hidden sm:col-span-3 sm:block">
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder={isEn ? "Company name (optional)" : "公司简称（选填）"}
                aria-label={isEn ? "Company name (optional)" : "公司简称（选填）"}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-full w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow-md transition hover:from-indigo-700 hover:to-emerald-700 disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {isEn ? "Ranking…" : "正在测算排名…"}
                  </>
                ) : (
                  <>
                    <Trophy className="h-4 w-4" />
                    {isEn ? "Test My Rank" : "30 秒测行业排名"}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 1-Tap Zero-Typing Examples */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold">
              {isEn ? "No URL handy? Tap 1-click live ranking:" : "不想打字？点一下看真实企业排第几："}
            </span>
            {quickExamples.map((ex) => (
              <button
                key={ex.domain}
                type="button"
                disabled={loading}
                onClick={() => {
                  setUrl(ex.domain);
                  setIndustryId(ex.industry);
                  void runPeerRankTest(ex.domain, ex.industry, locale);
                }}
                className="rounded-full border border-indigo-200 bg-indigo-50/60 px-2.5 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100"
              >
                {ex.label}
              </button>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700"
            >
              {error}
            </div>
          )}
        </form>
      </div>

      {/* Live Result Panel */}
      {result && pr && (
        <div className="space-y-5">
          {/* 1. Dramatic Rank Scoreboard */}
          <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-xl sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-300">
                  <Award className="h-3.5 w-3.5" />
                  {isEn ? pr.industryLabelEn : pr.industryLabelZh}
                  {" · "}
                  {isEn ? `${pr.totalPeers} Live Audited Peers` : `共 ${pr.totalPeers} 家同行实测`}
                </div>
                <h3 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                  {isEn ? (
                    <>
                      <span className="text-emerald-300">{pr.targetName}</span> ranks{" "}
                      <span className="text-amber-300">
                        #{pr.rank} of {pr.totalPeers}
                      </span>{" "}
                      ({pr.percentile}th percentile)
                    </>
                  ) : (
                    <>
                      <span className="text-emerald-300">{pr.targetName}</span> 排行业第{" "}
                      <span className="text-amber-300">
                        {pr.rank} / {pr.totalPeers}
                      </span>{" "}
                      名（超过 {pr.percentile}% 同行）
                    </>
                  )}
                </h3>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-200 sm:text-sm">
                  {isEn ? pr.verdictEn : pr.verdictZh}
                </p>
              </div>

              {/* Big Rank + Score Badge */}
              <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-5 py-4">
                <div className="text-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {isEn ? "PEER RANK" : "行业排名"}
                  </div>
                  <div className="mt-0.5 text-4xl font-black text-amber-300">#{pr.rank}</div>
                  <div className="text-[11px] text-slate-300">/ {pr.totalPeers}</div>
                </div>
                <div className="h-12 w-px bg-white/15" />
                <div className="text-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {isEn ? "AI SCORE" : "实测得分"}
                  </div>
                  <div className="mt-0.5 text-4xl font-black text-white">{pr.targetScore}</div>
                  <div className="text-[11px] text-emerald-300">
                    {isEn ? `Grade ${pr.targetGrade}` : `${pr.targetGrade} 级 · 均分 ${pr.sectorAvgScore}`}
                  </div>
                </div>
              </div>
            </div>

            {/* Percentile Bar + Direct Rival Above / Below */}
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <div className="text-[11px] font-bold text-rose-300">
                  {isEn ? "Competitor Directly Above You" : "排在你正前方的同行（AI 优先推荐对象）"}
                </div>
                {pr.peerAbove ? (
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <Link
                      href={`/check/${encodeURIComponent(pr.peerAbove.domain)}${isEn ? "" : "?lang=zh"}`}
                      className="truncate text-sm font-extrabold text-white hover:text-amber-300 hover:underline"
                    >
                      #{pr.peerAbove.rank} {pr.peerAbove.name}
                    </Link>
                    <span className="shrink-0 font-mono text-xs font-black text-rose-300">
                      {pr.peerAbove.score} {isEn ? `(+${pr.peerAbove.gap})` : `（领先 ${pr.peerAbove.gap} 分）`}
                    </span>
                  </div>
                ) : (
                  <div className="mt-1.5 text-sm font-extrabold text-emerald-300">
                    {isEn ? "🏆 You are #1 in this sector!" : "🏆 你已是本行业第 1 名！"}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <div className="text-[11px] font-bold text-amber-300">
                  {isEn ? "Sector Top 3 Average" : "本行业 Top 3 均分 / 榜首"}
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-extrabold text-white">
                    {pr.leader.name} ({pr.leader.score})
                  </span>
                  <span className="shrink-0 font-mono text-xs font-black text-amber-300">
                    Top3: {pr.top3AvgScore}/100
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/15 p-3.5">
                <div className="text-[11px] font-bold text-emerald-300">
                  {isEn ? "Projected Rank After Fixing Gaps" : "补齐缺失项后预计冲刺排名"}
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-sm font-black text-white">
                    {isEn
                      ? `#${pr.rank} → #${pr.projectedRank}`
                      : `第 ${pr.rank} 名 → 冲进第 ${pr.projectedRank} 名`}
                  </span>
                  <span className="font-mono text-xs font-black text-emerald-300">
                    {pr.projectedScore}/100
                  </span>
                </div>
              </div>
            </div>

            {/* Share Bar (ZH: WeChat/Moments Poster + PDF + Copy; EN: PNG + X + Telegram + Copy) */}
            {(() => {
              const { url: shareUrl, text: shareSummary } = buildSharePayload();
              const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareSummary)}`;
              const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareSummary)}`;
              return (
                <>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs">
                    <span className="text-slate-300">
                      {isEn
                        ? "Share this ranking card with your founder, CMO, or community:"
                        : "一键存高清排名战报图发朋友圈，或直接转发微信好友 / 老板："}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={openRankPosterModal}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 font-extrabold text-slate-950 shadow-sm hover:bg-emerald-400"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        {isEn ? "Save Rank Card (PNG)" : "生成朋友圈/微信战报图"}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-3 py-2 font-bold text-white hover:bg-white/20"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {isEn ? "Save PDF" : "存为 PDF"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 font-extrabold text-slate-900 hover:bg-slate-100"
                      >
                        {copiedShare ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Share2 className="h-3.5 w-3.5 text-indigo-600" />
                        )}
                        {copiedShare
                          ? isEn
                            ? "Copied!"
                            : "已复制！去微信粘贴"
                          : isEn
                            ? "Copy Share Link"
                            : "转发微信 / 复制文案"}
                      </button>
                      {isEn && (
                        <>
                          <a
                            href={xUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-slate-950 px-3 py-2 font-bold text-white ring-1 ring-white/20 hover:bg-slate-800"
                          >
                            Share on X
                          </a>
                          <a
                            href={tgUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-sky-500 px-3 py-2 font-bold text-white hover:bg-sky-400"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Telegram
                          </a>
                        </>
                      )}
                      <Link
                        href={`/audit?url=${encodeURIComponent(result.report.origin)}&auto=1${isEn ? "&lang=en" : ""}`}
                        className="hidden items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 font-bold text-white hover:bg-white/20 sm:inline-flex"
                      >
                        {isEn ? "Full Technical Audit" : "查看完整技术代码"}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                  <SharePosterModal
                    open={posterOpen}
                    locale={locale}
                    posterDataUrl={posterUrl}
                    filename={`${pr.targetDomain.replace(/[^a-z0-9.-]/gi, "_")}-peer-rank.png`}
                    shareTitle={
                      isEn
                        ? `${pr.targetName} ranked #${pr.rank}/${pr.totalPeers} in ${pr.industryLabelEn}`
                        : `${pr.targetName} 排「${pr.industryLabelZh}」第 ${pr.rank}/${pr.totalPeers} 名`
                    }
                    shareText={shareSummary}
                    onClose={() => setPosterOpen(false)}
                  />
                </>
              );
            })()}
          </div>

          {/* 2. First-Screen Dual-Track Conversion Strip (Email PDF + Self-Serve Checkout) */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: 1-Field Email PDF Fix Kit */}
            <form
              onSubmit={handleEmailCapture}
              className="rounded-2xl border-2 border-indigo-200 bg-white p-5 shadow-xs lg:col-span-7"
            >
              <div className="flex items-center gap-2 text-xs font-extrabold text-indigo-700">
                <Mail className="h-4 w-4" />
                {isEn
                  ? "Step 1: Get Your Printable PDF Peer Rank & Copy-Paste Fix Kit"
                  : "免费领：贵司《同行排名 PDF 诊断书 + 3 分钟反超修复代码包》"}
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {isEn
                  ? "Enter 1 email address — receive the full printable PDF report with copy-paste /llms.txt, robots.txt & JSON-LD tailored to overtake the peer above you."
                  : "只填 1 个邮箱（QQ / 163 / 企业邮箱均可），立刻打开可保存 PDF 的完整同行差距报告与专属修复代码，直接发给技术就能改。"}
              </p>
              {captureSuccess ? (
                <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <div className="text-xs font-bold text-emerald-800">✓ {captureSuccess}</div>
                  <div className="flex flex-wrap gap-2">
                    {captureReportUrl && (
                      <a
                        href={captureReportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700"
                      >
                        {isEn ? "Open Printable PDF Report →" : "立即打开 PDF 诊断书 →"}
                      </a>
                    )}
                    <Link
                      href={`/login?mode=register&email=${encodeURIComponent(email.trim())}${isEn ? "&lang=en" : ""}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                    >
                      {isEn ? "Claim 14 Free Credits →" : "免费建号领 14 积分 →"}
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isEn ? "you@company.com" : "输入常用邮箱（免注册直发）"}
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={captureBusy}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {captureBusy
                      ? isEn
                        ? "Sending…"
                        : "发送中…"
                      : isEn
                        ? "Send PDF Fix Kit →"
                        : "免费发到我邮箱 →"}
                  </button>
                </div>
              )}
              {captureError && (
                <p className="mt-2 text-xs font-semibold text-rose-600">{captureError}</p>
              )}
            </form>

            {/* Right: Fast-Track Checkout / Free Signup */}
            <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-indigo-50/40 p-5 shadow-xs lg:col-span-5">
              <div>
                <div className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-800">
                  <TrendingUp className="h-3.5 w-3.5" />
                  {isEn ? "Fastest Way to Overtake Peers" : "不想自己改代码？最快反超通道"}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {isEn
                    ? "Start free with 14 credits (6 instant + 8 welcome email) to publish your first /llms.txt AI guide in 60s, or grab the $1 Starter Pack."
                    : "48 小时帮贵司把官网代改到 95+ 分冲进同行前 3，或先花 ¥7 体验包 / 免费领 14 积分自己试写 7 篇 AI 文章。"}
                </p>
              </div>
              <div className="mt-3 space-y-2">
                {isEn ? (
                  <>
                    <StripeCheckoutButton
                      sku="credits_10"
                      locale="en"
                      label="$1 Starter Pack: 5 AI Articles or 1 Live Page →"
                      className="w-full bg-emerald-600 py-2.5 text-xs text-white hover:bg-emerald-700"
                    />
                    <Link
                      href="/login?mode=register&lang=en"
                      className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-white py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Claim 14 Free Credits (10s Signup) →
                    </Link>
                  </>
                ) : (
                  <>
                    <ChinaPayCheckoutButton
                      defaultSku="dfy_geo_95"
                      defaultEmail={email}
                      label="¥499 48小时官网代改到 95+ 分（冲同行前三）"
                      className="w-full !py-2.5 !text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <ChinaPayCheckoutButton
                        defaultSku="credits_10"
                        defaultEmail={email}
                        label="¥7 体验包"
                        className="w-full !border !border-emerald-300 !bg-white !py-2 !text-xs !text-emerald-800 hover:!bg-emerald-50"
                      />
                      <Link
                        href="/login?mode=register"
                        className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        免费领 14 积分 →
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 3. Concrete Overtake Roadmap */}
          {pr.overtakeSteps.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  {isEn
                    ? `Overtake Plan: Fix ${pr.overtakeSteps.length} Gap(s) → Jump from #${pr.rank} to #${pr.projectedRank}`
                    : `反超路线图：补齐这 ${pr.overtakeSteps.length} 项 → 从第 ${pr.rank} 名预计冲进第 ${pr.projectedRank} 名`}
                </h3>
                <span className="rounded-full bg-emerald-100 px-3 py-0.5 font-mono text-xs font-extrabold text-emerald-800">
                  {pr.targetScore} → {pr.projectedScore} / 100
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {pr.overtakeSteps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">
                        {idx + 1}. {isEn ? step.titleEn : step.titleZh}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {isEn ? `Estimated effort: ${step.effortEn}` : `预计耗时：${step.effortZh}`}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-emerald-100 px-2.5 py-1 font-mono text-xs font-black text-emerald-800">
                      +{step.pointsGain}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Interactive Industry Peer Leaderboard */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <Crown className="h-4 w-4 text-amber-500" />
                  {isEn
                    ? `${pr.industryLabelEn} — Live Peer Leaderboard (${pr.totalPeers} Companies)`
                    : `「${pr.industryLabelZh}」完整同行实测排行榜（共 ${pr.totalPeers} 家）`}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEn
                    ? "Your company is highlighted in indigo. Technical readiness measures public AI crawlability signals, not guaranteed citation volume."
                    : "高亮行为贵司实时测算位置。榜单基于公开官网技术抓取实测，反映主流 AI 引擎读取与理解门槛。"}
                </p>
              </div>
              <Link
                href={`/benchmarks?report=${pr.industryId}${isEn ? "" : "&lang=zh"}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
              >
                {isEn ? "Open full 200-company index" : "查看 200 家总榜"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-3 font-bold">{isEn ? "Rank" : "排名"}</th>
                    <th className="py-2.5 pr-3 font-bold">{isEn ? "Company / Domain" : "企业 / 官网"}</th>
                    <th className="py-2.5 pr-3 font-bold">{isEn ? "AI Score" : "AI 收录分"}</th>
                    <th className="py-2.5 pr-3 text-center font-bold">/llms.txt</th>
                    <th className="py-2.5 text-center font-bold">JSON-LD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pr.rankedList.slice(0, 35).map((row) => (
                    <tr
                      key={`${row.domain}-${row.isTarget ? "target" : "peer"}`}
                      className={
                        row.isTarget
                          ? "bg-indigo-50/90 font-bold ring-1 ring-inset ring-indigo-300"
                          : "hover:bg-slate-50/80"
                      }
                    >
                      <td className="py-3 pr-3 font-mono font-extrabold text-slate-700">
                        {row.rank === 1 ? "🥇 #1" : row.rank === 2 ? "🥈 #2" : row.rank === 3 ? "🥉 #3" : `#${row.rank}`}
                      </td>
                      <td className="py-3 pr-3">
                        {row.isTarget ? (
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              {isEn ? "YOU" : "贵司"}
                            </span>
                            <div>
                              <div className="font-extrabold text-indigo-950">{row.name}</div>
                              <div className="font-mono text-[11px] text-indigo-700">{row.domain}</div>
                            </div>
                          </div>
                        ) : (
                          <Link
                            href={`/check/${encodeURIComponent(row.domain)}${isEn ? "" : "?lang=zh"}`}
                            className="group block"
                          >
                            <div className="font-bold text-slate-900 group-hover:text-indigo-600">
                              {row.name}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">{row.domain}</div>
                          </Link>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`inline-flex w-16 justify-center rounded-md px-2 py-0.5 font-mono font-extrabold ${
                              row.score >= 88
                                ? "bg-emerald-100 text-emerald-800"
                                : row.score >= 70
                                  ? "bg-indigo-100 text-indigo-800"
                                  : row.score >= 55
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {row.score}/100
                          </span>
                          <div className="hidden h-2 w-24 overflow-hidden rounded-full bg-slate-200 sm:block">
                            <div
                              className={`h-full rounded-full ${
                                row.isTarget
                                  ? "bg-indigo-600"
                                  : row.score >= 85
                                    ? "bg-emerald-500"
                                    : row.score >= 60
                                      ? "bg-sky-500"
                                      : "bg-rose-400"
                              }`}
                              style={{ width: `${Math.max(4, Math.min(100, row.score))}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-center">
                        {row.hasLlmsTxt ? (
                          <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                        ) : (
                          <XCircle className="mx-auto h-4 w-4 text-rose-400" />
                        )}
                      </td>
                      <td className="py-3 text-center">
                        {row.hasJsonLd ? (
                          <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                        ) : (
                          <XCircle className="mx-auto h-4 w-4 text-rose-400" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pr.rankedList.length > 35 && (
                <p className="mt-3 text-center text-[11px] text-slate-500">
                  {isEn
                    ? `Showing top 35 of ${pr.totalPeers} companies. Select a specific industry above to focus on your closest direct peers.`
                    : `当前展示前 35 名（总榜共 ${pr.totalPeers} 家）；选择上方细分行业可精准聚焦你的直接同行。`}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
