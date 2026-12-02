"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  FileText,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mail,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { AUDIT_COPY, type AuditLocale } from "@/lib/geo/audit-localization";
import type { ZeroTokenTrialResult } from "@/lib/geo/public-trial";
import type { RemediationSnippet } from "@/lib/geo/remediation-kit";
import type { IndustryPkComparison } from "@/lib/geo/industry-pk";
import { buildBadgeEmbedSnippets } from "@/lib/geo/badge";
import { StripeCheckoutButton } from "@/components/StripeCheckoutButton";
import { ChinaPayCheckoutButton } from "@/components/ChinaPayCheckoutButton";
import { getOrCreateVisitorSessionId } from "@/components/VisitorBehaviorTracker";
import { buildAuditSocialPack } from "@/lib/geo/social-pack";
import { extractReferrerHost } from "@/lib/attribution";
import { buildSiteAuditPosterDataUrl } from "@/lib/geo/share-poster";
import { SharePosterModal } from "@/components/SharePosterModal";

interface SitePublicReport {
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
  remediationPreview?: RemediationSnippet | null;
  remediationTotalCount?: number;
  industryPk?: IndustryPkComparison | null;
}

interface ContentPublicAudit {
  overallScore: number;
  grade: string;
  topIssues: Array<{ id: string; severity: string; title: string; detail: string }>;
  totalIssues: number;
  strengths: string[];
}

interface Props {
  initialLocale?: AuditLocale;
  initialMode?: "site" | "content" | "article";
}

function readClientAttribution() {
  if (typeof window === "undefined") return undefined;
  const params = new URLSearchParams(window.location.search);
  const referrerHost = extractReferrerHost(document.referrer || "");
  const source = params.get("utm_source") || "";
  const medium = params.get("utm_medium") || "";
  const campaign = params.get("utm_campaign") || "";
  if (!source && !medium && !campaign && !referrerHost) return undefined;
  return { source, medium, campaign, referrerHost };
}

export function PublicAuditWidget({
  initialLocale = "zh",
  initialMode = "site",
}: Props) {
  const [locale, setLocale] = useState<AuditLocale>(initialLocale);
  const copy = AUDIT_COPY[locale];

  const [mode, setMode] = useState<"content" | "site" | "article">(initialMode);
  const [url, setUrl] = useState("");
  const [brandName, setBrandName] = useState("");
  const [category, setCategory] = useState("");
  const [content, setContent] = useState("");
  // Zero-token 3x free article trial state
  const [trialUrl, setTrialUrl] = useState("");
  const [trialBrand, setTrialBrand] = useState("");
  const [trialCategory, setTrialCategory] = useState("");
  const [trialSummary, setTrialSummary] = useState("");
  const [trialArchetype, setTrialArchetype] = useState<
    "comparison_matrix" | "howto_playbook" | "faq_hub"
  >("comparison_matrix");
  const [trialRemaining, setTrialRemaining] = useState<number>(3);
  const [trialLimit, setTrialLimit] = useState<number>(3);
  const [trialAuthenticated, setTrialAuthenticated] = useState<boolean>(false);
  const [trialResult, setTrialResult] = useState<ZeroTokenTrialResult | null>(null);
  const [copiedTrialKey, setCopiedTrialKey] = useState<string | null>(null);
  const [refCode, setRefCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [siteReport, setSiteReport] = useState<SitePublicReport | null>(null);
  const [contentAudit, setContentAudit] = useState<ContentPublicAudit | null>(null);
  const [auditToken, setAuditToken] = useState("");
  const [email, setEmail] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [contactIntent, setContactIntent] = useState<"audit_followup" | "agency_pilot">(
    "audit_followup"
  );
  const [consent, setConsent] = useState(true);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureMessage, setCaptureMessage] = useState("");
  const [captureReportUrl, setCaptureReportUrl] = useState("");
  const [captureError, setCaptureError] = useState("");
  const [copiedPreview, setCopiedPreview] = useState(false);
  const [posterUrl, setPosterUrl] = useState("");
  const [posterOpen, setPosterOpen] = useState(false);
  const autoRanRef = useRef(false);

  const openSitePosterModal = () => {
    if (!siteReport) return;
    const dataUrl = buildSiteAuditPosterDataUrl({
      locale,
      domain: siteReport.origin,
      score: siteReport.overallScore,
      grade: siteReport.grade,
      checks: siteReport.checks,
      blockedBotsCount: siteReport.botPermissions.filter((b) => !b.allowed).length,
      leaderName: siteReport.industryPk?.leaderName,
      leaderScore: siteReport.industryPk?.leaderScore,
      sectorName:
        locale === "en"
          ? siteReport.industryPk?.sectorNameEn
          : siteReport.industryPk?.sectorNameZh,
    });
    if (dataUrl) {
      setPosterUrl(dataUrl);
      setPosterOpen(true);
    }
  };

  const runSiteAuditDirect = useCallback(
    async (targetUrl: string, runLocale: AuditLocale) => {
      setError("");
      setLoading(true);
      setAuditToken("");
      setCaptureMessage("");
      setCaptureReportUrl("");
      setCaptureError("");
      setConsent(true);
      try {
        const params =
          typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const res = await fetch("/api/public/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "site",
            url: targetUrl,
            locale: runLocale,
            lid: params?.get("lid") || undefined,
            lsig: params?.get("lsig") || undefined,
            sessionId: getOrCreateVisitorSessionId() || undefined,
            attribution: readClientAttribution(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || AUDIT_COPY[runLocale].auditError);
        setAuditToken(data.auditToken || "");
        setSiteReport(data.report);
        setContentAudit(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : AUDIT_COPY[runLocale].auditError);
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
    const paramIntent = params.get("intent");
    if (paramIntent === "agency_pilot" || paramIntent === "dfy") {
      setContactIntent("agency_pilot");
    } else if (paramIntent === "audit_followup") {
      setContactIntent("audit_followup");
    }
    const paramMode = params.get("mode");
    if (paramMode === "article" || paramMode === "content" || paramMode === "site") {
      setMode(paramMode);
    }
    const qRef = (params.get("ref") || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
    if (qRef) setRefCode(qRef);
    fetch("/api/public/try-generate")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setTrialAuthenticated(Boolean(d.authenticated));
          if (typeof d.remaining === "number") {
            setTrialRemaining(d.remaining);
            setTrialLimit(typeof d.limit === "number" ? d.limit : 3);
          }
        }
      })
      .catch(() => {});
    const qUrl = params.get("url")?.trim();
    if (qUrl) {
      autoRanRef.current = true;
      setMode("site");
      setUrl(qUrl);
      if (params.get("auto") === "1") {
        void runSiteAuditDirect(qUrl, effectiveLocale);
      }
    }
  }, [initialLocale, locale, runSiteAuditDirect]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    setAuditToken("");
    setCaptureMessage("");
    setCaptureError("");
    setConsent(true);
    try {
      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      if (mode === "article") {
        const res = await fetch("/api/public/try-generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locale,
            archetype: trialArchetype,
            websiteUrl: trialUrl.trim(),
            brandName: trialBrand.trim(),
            category: trialCategory.trim(),
            summary: trialSummary.trim(),
            attribution: readClientAttribution(),
          }),
        });
        const data = await res.json();
        if (typeof data.remaining === "number") setTrialRemaining(data.remaining);
        if (!res.ok) throw new Error(data.error || copy.auditError);
        setTrialResult(data.article || null);
        setSiteReport(null);
        setContentAudit(null);
        return;
      }
      const payload =
        mode === "site"
          ? {
              mode: "site",
              url,
              locale,
              lid: params?.get("lid") || undefined,
              lsig: params?.get("lsig") || undefined,
              sessionId: getOrCreateVisitorSessionId() || undefined,
              attribution: readClientAttribution(),
            }
          : {
              mode: "content",
              locale,
              brandName,
              category,
              content,
              attribution: readClientAttribution(),
            };
      const res = await fetch("/api/public/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || copy.auditError);
      setAuditToken(data.auditToken || "");
      setTrialResult(null);
      if (mode === "site") {
        setSiteReport(data.report);
        setContentAudit(null);
      } else {
        setContentAudit(data.audit);
        setSiteReport(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.auditError);
    } finally {
      setLoading(false);
    }
  };

  const handleCapture = async (event: React.FormEvent) => {
    event.preventDefault();
    setCaptureBusy(true);
    setCaptureError("");
    try {
      const effectiveCompany =
        contactIntent === "agency_pilot"
          ? `[DFY] ${companyName.trim() || siteReport?.origin || "Site Owner"}`.slice(0, 120)
          : companyName.trim() || siteReport?.origin || "";
      const reportSnapshot = siteReport
        ? {
            origin: siteReport.origin,
            targetUrl: siteReport.targetUrl,
            ttfbMs: siteReport.ttfbMs,
            checks: [
              {
                id: "robots",
                label: locale === "en" ? "robots.txt Crawler Policy" : "robots.txt 爬虫访问协议",
                passed: siteReport.checks.hasRobotsTxt,
                detail: siteReport.checks.hasRobotsTxt
                  ? locale === "en"
                    ? "Public /robots.txt file detected"
                    : "已配置公开 robots.txt 文件"
                  : locale === "en"
                    ? "No standard /robots.txt detected; explicitly allow major AI search crawlers"
                    : "未检测到标准 /robots.txt，建议显式放行主流 AI 爬虫",
              },
              {
                id: "llms",
                label: locale === "en" ? "/llms.txt AI Index File" : "/llms.txt AI 事实索引文件",
                passed: siteReport.checks.hasLlmsTxt,
                detail: siteReport.checks.hasLlmsTxt
                  ? locale === "en"
                    ? "Plain-text /llms.txt detected for direct AI reading"
                    : "已部署纯文本 /llms.txt，便于大模型直接读取品牌定位"
                  : locale === "en"
                    ? "Missing /llms.txt (major gap) — place at your domain root"
                    : "缺失 /llms.txt（核心丢分项），建议立即放在网站根目录",
              },
              {
                id: "sitemap",
                label: locale === "en" ? "sitemap.xml Discovery Index" : "sitemap.xml 站点地图",
                passed: siteReport.checks.hasSitemapXml,
                detail: siteReport.checks.hasSitemapXml
                  ? locale === "en"
                    ? "Valid XML sitemap detected"
                    : "已提供 XML 站点地图便于批量索引"
                  : locale === "en"
                    ? "No /sitemap.xml detected; new pages may be discovered more slowly"
                    : "未检测到 /sitemap.xml，新页面被发现速度较慢",
              },
              {
                id: "jsonld",
                label: locale === "en" ? "Schema.org JSON-LD Structured Data" : "Schema.org JSON-LD 结构化数据",
                passed: siteReport.checks.hasJsonLd,
                detail: siteReport.checks.hasJsonLd
                  ? locale === "en"
                    ? "Structured entity markup detected"
                    : "已嵌入结构化实体标记，AI 更容易准确识别品牌信息"
                  : locale === "en"
                    ? "Missing JSON-LD entity markup (Organization / Product / FAQPage)"
                    : "缺少 JSON-LD 实体标记（Organization / Product / FAQPage）",
              },
              {
                id: "ssr",
                label: locale === "en" ? "Server-Rendered HTML Readability" : "首屏服务端渲染与文本丰度",
                passed: siteReport.checks.isSsrRich,
                detail: siteReport.checks.isSsrRich
                  ? locale === "en"
                    ? `Initial HTML contains ~${siteReport.checks.wordCount} readable characters`
                    : `首屏 HTML 直接包含可抓取正文（约 ${siteReport.checks.wordCount} 词）`
                  : locale === "en"
                    ? `Sparse initial HTML (~${siteReport.checks.wordCount} chars); many AI crawlers skip heavy client JS`
                    : `首屏直出文本偏少（约 ${siteReport.checks.wordCount} 词），部分 AI 爬虫不执行复杂 JS`,
              },
            ],
            botPermissions: Object.fromEntries(
              siteReport.botPermissions.map((b) => [b.bot, b.allowed ? "allowed" : "blocked"])
            ),
            topRecommendations: siteReport.topRecommendations.map((r) => ({
              severity: r.severity,
              title: r.title,
              detail: r.detail,
            })),
            industryPk: siteReport.industryPk || null,
            remediationPreview: siteReport.remediationPreview
              ? {
                  title: siteReport.remediationPreview.title,
                  filename: siteReport.remediationPreview.filename,
                  code: siteReport.remediationPreview.code,
                }
              : null,
          }
        : undefined;
      const response = await fetch("/api/public/capture-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          companyName: effectiveCompany,
          contactIntent,
          locale,
          consent,
          auditToken,
          sessionId: getOrCreateVisitorSessionId() || undefined,
          reportSnapshot,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || copy.captureError);
      setCaptureMessage(data.message || copy.success);
      setCaptureReportUrl(typeof data.reportUrl === "string" ? data.reportUrl : "");
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : copy.captureError);
    } finally {
      setCaptureBusy(false);
    }
  };

  return (
    <div
      lang={locale}
      className="rounded-3xl border border-slate-200 bg-white p-4 shadow-lg shadow-indigo-950/5 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-start">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              {copy.badge}
            </span>
            <div
              role="group"
              aria-label={copy.language}
              className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold"
            >
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  locale === "en" ? "bg-indigo-600 text-white" : "text-slate-600"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale("zh")}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  locale === "zh" ? "bg-indigo-600 text-white" : "text-slate-600"
                }`}
              >
                中文
              </button>
            </div>
          </div>
          <h2 className="mt-2.5 text-xl font-extrabold text-slate-900">{copy.title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{copy.intro}</p>
        </div>

        <div className="inline-flex flex-wrap shrink-0 rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("site");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 transition ${
              mode === "site" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            {copy.site}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("article");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 transition ${
              mode === "article" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
            }`}
          >
            {trialAuthenticated ? (
              <Sparkles className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            {trialAuthenticated
              ? locale === "en"
                ? `Write Article (${trialRemaining}/${trialLimit})`
                : `生成 GEO 文章 (${trialRemaining}/${trialLimit})`
              : locale === "en"
                ? "Write GEO Article (Sign Up)"
                : "生成 GEO 文章（需注册）"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("content");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 transition ${
              mode === "content" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            {copy.content}
          </button>
        </div>
      </div>

      <p className="mt-3 hidden rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 sm:block">
        {copy.limits}
      </p>

      <form onSubmit={handleRun} className="mt-5 space-y-4">
        {mode === "article" && !trialAuthenticated ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5 text-indigo-600" />
                {locale === "en" ? "Free Registration Required" : "免费注册后解锁写文"}
              </span>
              <span className="text-[11px] text-slate-500">
                {locale === "en"
                  ? "Website 30s audit stays 100% free without login"
                  : "官网 30 秒体检与邮箱修复包仍免登录免费使用"}
              </span>
            </div>
            <h3 className="mt-3 text-base font-bold text-slate-900 sm:text-lg">
              {locale === "en"
                ? "Create a free account to generate industry-matched GEO articles"
                : "30 秒免费注册账号，解锁全行业 GEO 精准写文与多平台分发"}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {locale === "en"
                ? "WorkAgent GEO auto-detects your industry from your website (cultural creative, ecommerce, manufacturing, local services, SaaS) and matches domain highlights automatically — no generic templates."
                : "注册后系统会自动识别您的官网所属行业（文创 IP、消费电商、工业制造、本地服务、企业软件等）并一键匹配行业核心卖点，避免行业错位；新账号即送体验积分，可直接体验平台大模型深度精写。"}
            </p>
            <ul className="mt-4 grid gap-2 text-xs text-slate-700 sm:grid-cols-3">
              <li className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-white p-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {locale === "en"
                    ? "Auto industry detection & 1-click domain highlights"
                    : "自动识别品牌行业 + 一键勾选行业亮点，减少手动填写"}
                </span>
              </li>
              <li className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-white p-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {locale === "en"
                    ? "0 credits for structured drafts · 2 credits/article for Managed LLM"
                    : "0-Token 结构化初稿 0 积分；平台大模型精写 2 积分/篇"}
                </span>
              </li>
              <li className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-white p-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {locale === "en"
                    ? "Host on /p/ + /llms.txt & syndicate across 9 official APIs"
                    : "永久保存文章，一键托管 /p/ 专栏、/llms.txt 与 9 平台联发"}
                </span>
              </li>
            </ul>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href={`/login?mode=register&next=${encodeURIComponent("/app?tab=studio")}${locale === "en" ? "&lang=en" : ""}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ""}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700"
              >
                {locale === "en" ? "Sign Up Free (+6 Credits)" : "免费注册并开始写文（送 6 积分）"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={`/login?next=${encodeURIComponent("/app?tab=studio")}${locale === "en" ? "&lang=en" : ""}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {locale === "en" ? "Already have an account? Sign in" : "已有账号？立即登录"}
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMode("site");
                  setError("");
                }}
                className="text-xs font-semibold text-slate-500 underline underline-offset-4 hover:text-indigo-600"
              >
                {locale === "en" ? "← Run free 30s website audit first" : "← 先免费 30 秒体检官网"}
              </button>
            </div>
          </div>
        ) : mode === "article" ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900">
              <span>
                {locale === "en"
                  ? `Zero-Token Local GEO Generator · ${trialRemaining} of ${trialLimit} free no-login trials left (0 API keys required).`
                  : `零 Token 本地结构化生文体验 · 剩余 ${trialRemaining} / ${trialLimit} 次免费额度（无需 API Key，不消耗大模型 Token）。`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setTrialBrand(locale === "en" ? "Harbor Books" : "轻舟云账");
                  setTrialCategory(locale === "en" ? "Bookkeeping SaaS" : "小微企业记账软件");
                  setTrialSummary(
                    locale === "en"
                      ? "Simple cloud bookkeeping and invoice tracking built for 2–20 person service agencies."
                      : "面向 2–20 人小微团队的轻量化云端记账与发票对账工具，5 分钟开箱即用。"
                  );
                  setTrialUrl("");
                }}
                className="font-bold text-emerald-700 underline hover:text-emerald-900"
              >
                {locale === "en" ? "Fill sample" : "一键填样例"}
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                {locale === "en"
                  ? "Website URL (optional — auto-extracts brand info)"
                  : "官网链接（选填，填了可自动抓取品牌简介）"}
                <input
                  value={trialUrl}
                  onChange={(e) => setTrialUrl(e.target.value)}
                  placeholder="https://your-product.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {locale === "en" ? "Article Format" : "文章结构模板"}
                <select
                  value={trialArchetype}
                  onChange={(e) =>
                    setTrialArchetype(
                      e.target.value as "comparison_matrix" | "howto_playbook" | "faq_hub"
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="comparison_matrix">
                    {locale === "en" ? "Comparison & Buying Guide" : "竞品对比与选型指南"}
                  </option>
                  <option value="howto_playbook">
                    {locale === "en" ? "4-Step Practical Playbook" : "4 步实操落地手册"}
                  </option>
                  <option value="faq_hub">
                    {locale === "en" ? "Buyer FAQ + Direct Answers" : "客户高频问答与直答胶囊"}
                  </option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {locale === "en" ? "Brand / Product Name" : "品牌或产品名"}
                <input
                  required={!trialUrl.trim()}
                  value={trialBrand}
                  onChange={(e) => setTrialBrand(e.target.value)}
                  placeholder={locale === "en" ? "e.g. Harbor Books" : "例如：轻舟云账"}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {locale === "en" ? "Category (optional)" : "所属品类（选填）"}
                <input
                  value={trialCategory}
                  onChange={(e) => setTrialCategory(e.target.value)}
                  placeholder={locale === "en" ? "e.g. B2B SaaS / SEO Agency" : "例如：SaaS 软件 / 代运营机构"}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              {locale === "en"
                ? "One-sentence product description (required if no URL)"
                : "一句话产品简介（未填官网时必填，至少 10 字）"}
              <textarea
                rows={2}
                required={!trialUrl.trim()}
                value={trialSummary}
                onChange={(e) => setTrialSummary(e.target.value)}
                placeholder={
                  locale === "en"
                    ? "What does it do, and who is it for?"
                    : "一句话说明你的产品解决什么痛点、面向谁？"
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 text-sm outline-none focus:border-indigo-500"
              />
            </label>
          </>
        ) : mode === "content" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                {copy.brand}
                <input
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder={copy.sampleBrand}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {copy.category}
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={copy.sampleCategory}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              {copy.draft}
              <textarea
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={copy.draftPlaceholder}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3.5 text-sm leading-relaxed outline-none focus:border-indigo-500"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>{copy.sampleNote}</span>
              <button
                type="button"
                onClick={() => {
                  setBrandName(copy.sampleBrand);
                  setCategory(copy.sampleCategory);
                  setContent(copy.sampleDraft);
                }}
                className="font-semibold text-indigo-600 underline hover:text-indigo-800"
              >
                {copy.sampleContent}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              {copy.website}
              <div className="relative mt-1">
                <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={copy.urlPlaceholder}
                  className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
                />
              </div>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>{copy.sampleNote}</span>
              <button
                type="button"
                onClick={() => setUrl("https://geo.workagentpro.com")}
                className="font-semibold text-indigo-600 underline hover:text-indigo-800"
              >
                {copy.sampleSite}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700"
          >
            {error}
          </div>
        )}

        {!(mode === "article" && !trialAuthenticated) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="max-w-xl text-xs text-slate-500">
              {mode === "article"
                ? locale === "en"
                  ? "Produces an industry-matched Markdown draft, Schema.org JSON-LD, and an Expert Prompt Pack locally with zero server LLM token cost."
                  : "本地即时输出行业适配的 Markdown 推广初稿、Schema.org JSON-LD 与专家提示词包，不消耗任何大模型额度。"
                : mode === "content"
                  ? copy.contentHelp
                  : copy.siteHelp}
            </span>
            <button
              type="submit"
              disabled={loading || (mode === "article" && trialRemaining <= 0)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "article" ? <Sparkles className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              {loading
                ? copy.loading
                : mode === "article"
                  ? locale === "en"
                    ? `Generate Draft (${trialRemaining} left)`
                    : `生成推广初稿（剩 ${trialRemaining} 次）`
                  : mode === "content"
                    ? copy.runContent
                    : copy.run}
            </button>
          </div>
        )}
      </form>

      {/* Zero-Token Trial Article Output */}
      {trialResult && (
        <div className="mt-6 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-emerald-800">
                {locale === "en"
                  ? `Zero-Token Structured Draft Ready · Heuristic Score ${trialResult.audit.overallScore}/100 (${trialResult.audit.grade})`
                  : `零 Token 结构化推广稿已生成 · 启发式评分 ${trialResult.audit.overallScore}/100（${trialResult.audit.grade} 级）`}
              </div>
              <h3 className="mt-1 text-base font-extrabold text-slate-900">{trialResult.title}</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { key: "md", labelEn: "Copy Markdown", labelZh: "复制全文 Markdown", val: trialResult.markdownContent },
                { key: "ld", labelEn: "Copy JSON-LD", labelZh: "复制 JSON-LD", val: `<script type="application/ld+json">\n${trialResult.jsonLd}\n</script>` },
                { key: "prompt", labelEn: "Copy Free AI Prompt", labelZh: "复制 AI 深化提示词", val: trialResult.expertPrompt },
              ].map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(btn.val);
                    setCopiedTrialKey(btn.key);
                    setTimeout(() => setCopiedTrialKey(null), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-slate-800"
                >
                  {copiedTrialKey === btn.key ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedTrialKey === btn.key
                    ? locale === "en"
                      ? "Copied"
                      : "已复制"
                    : locale === "en"
                      ? btn.labelEn
                      : btn.labelZh}
                </button>
              ))}
            </div>
          </div>
          <p className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-[11px] text-slate-600">
            {trialResult.zeroTokenNotice}
          </p>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 shadow-2xs">
            {trialResult.markdownContent}
          </pre>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-xs text-white">
            <span className="font-semibold">
              {locale === "en"
                ? "Want to publish this to /p/ + /llms.txt, invite friends for bonus credits, or unlock multi-brand agency plans?"
                : "想把文章直接发布到公开专栏与 /llms.txt、邀请好友互赠积分或开启多品牌代理商工作台？"}
            </span>
            <Link
              href={`/login?mode=register${locale === "en" ? "&lang=en" : ""}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ""}`}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
            >
              {locale === "en" ? "Create Free Account →" : "免费注册保存并发布 →"}
            </Link>
          </div>
        </div>
      )}

      {/* Content Audit Result */}
      {contentAudit && (
        <div className="mt-6 space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-indigo-700">
                {copy.contentSummary} · {copy.score}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-black text-slate-900">
                  {contentAudit.overallScore}
                </span>
                <span className="text-sm text-slate-500">
                  / 100 · {copy.grade} {contentAudit.grade}
                </span>
              </div>
            </div>
            {contentAudit.strengths.length > 0 && (
              <ul className="space-y-1 text-xs text-emerald-800">
                {contentAudit.strengths.map((s) => (
                  <li key={s} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    {s}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {contentAudit.topIssues.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                {copy.shown} {contentAudit.topIssues.length} {copy.of} {contentAudit.totalIssues}{" "}
                {copy.findingsCount}
              </div>
              {contentAudit.topIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="flex items-start gap-2 rounded-xl bg-white p-3 text-xs shadow-2xs"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  <div>
                    <div className="font-bold text-slate-900">{issue.title}</div>
                    <div className="mt-0.5 text-slate-600">{issue.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-600">{copy.noFindings}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-xs text-white">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              {copy.workspace}
            </span>
            <Link
              href={locale === "en" ? "/login?lang=en" : "/login"}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
            >
              {copy.login}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Site Audit Result */}
      {siteReport && (
        <div className="mt-6 space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-indigo-700">
                {siteReport.origin} · {copy.siteSummary}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-black text-slate-900">
                  {siteReport.overallScore}
                </span>
                <span className="text-sm text-slate-500">
                  / 100 · {copy.grade} {siteReport.grade} · {copy.responseTime} {siteReport.ttfbMs}ms
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { label: "/llms.txt", ok: siteReport.checks.hasLlmsTxt },
                { label: "JSON-LD", ok: siteReport.checks.hasJsonLd },
                { label: copy.html, ok: siteReport.checks.isSsrRich },
                { label: copy.sitemap, ok: siteReport.checks.hasSitemapXml },
                { label: copy.robots, ok: siteReport.checks.hasRobotsTxt },
              ].map((c) => (
                <span
                  key={c.label}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    c.ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {c.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  {c.label}: {c.ok ? copy.detected : copy.notDetected}
                </span>
              ))}
            </div>
          </div>

          {/* P3: First-Screen Dual-Track Conversion Strip (immediately below headline score, zero scrolling!) */}
          <div className="grid gap-3 rounded-2xl border-2 border-indigo-200 bg-white p-4 shadow-sm lg:grid-cols-12">
            {/* Left: 1-Field Email PDF Fix Kit */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-700">
                  <Mail className="h-3.5 w-3.5" />
                  {locale === "en"
                    ? "Free 1-Click PDF Diagnosis + All Copy-Paste Fix Files"
                    : "免注册 · 填 1 个邮箱立刻领完整 PDF 诊断书 + 全套修复代码"}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={openSitePosterModal}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                  >
                    <ImageIcon className="h-3 w-3 text-emerald-600" />
                    {locale === "en" ? "Save PNG" : "存图发朋友圈"}
                  </button>
                  <Link
                    href={`/rank?url=${encodeURIComponent(siteReport.origin)}&auto=1${locale === "en" ? "&lang=en" : ""}`}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
                  >
                    <Trophy className="h-3 w-3 text-amber-600" />
                    {locale === "en" ? "See Peer Rank →" : "测在同行排第几 →"}
                  </Link>
                </div>
              </div>
              {captureMessage ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                  <span className="font-bold text-emerald-800">✓ {captureMessage}</span>
                  {captureReportUrl && (
                    <a
                      href={captureReportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-emerald-600 px-3 py-1 font-extrabold text-white hover:bg-emerald-700"
                    >
                      {locale === "en" ? "Open PDF Report →" : "打开 PDF 诊断书 →"}
                    </a>
                  )}
                </div>
              ) : (
                <form onSubmit={handleCapture} className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      locale === "en"
                        ? "you@company.com (1 field — instant PDF + fix snippets)"
                        : "输入常用邮箱（QQ/163/企业邮箱，1 步直发 PDF + 修复代码）"
                    }
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-indigo-500 focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={captureBusy || loading}
                    className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {captureBusy
                      ? copy.saving
                      : locale === "en"
                        ? "Send PDF Fix Kit →"
                        : "免费发我 PDF 报告 →"}
                  </button>
                </form>
              )}
              {captureError && (
                <p role="alert" className="mt-1.5 text-[11px] font-semibold text-rose-700">
                  {captureError}
                </p>
              )}
            </div>

            {/* Right: Fast Self-Serve Checkout / Free 14 Credits */}
            <div className="flex flex-col justify-center gap-1.5 border-t border-slate-100 pt-3 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
              <div className="text-[11px] font-extrabold text-emerald-800">
                {locale === "en"
                  ? "Want to jump to 95+ fast?"
                  : "不想自己改代码？最快提分通道："}
              </div>
              {locale === "en" ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <StripeCheckoutButton
                    sku="credits_10"
                    locale="en"
                    prefilledEmail={email}
                    label="$1 Trial Pack"
                    className="w-full bg-emerald-600 py-2 text-[11px] text-white hover:bg-emerald-700"
                  />
                  <Link
                    href={`/login?mode=register&lang=en${refCode ? `&ref=${encodeURIComponent(refCode)}` : ""}`}
                    className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-2.5 py-2 text-[11px] font-extrabold text-emerald-300 hover:bg-slate-800"
                  >
                    14 Free Credits →
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <ChinaPayCheckoutButton
                    defaultSku="dfy_geo_95"
                    defaultEmail={email}
                    label="¥499 48h代改95+"
                    className="w-full !py-2 !text-[11px]"
                  />
                  <ChinaPayCheckoutButton
                    defaultSku="credits_10"
                    defaultEmail={email}
                    label="¥7 体验包"
                    className="w-full !border !border-emerald-300 !bg-emerald-50 !py-2 !text-[11px] !text-emerald-900 hover:!bg-emerald-100"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-800">{copy.policy}</div>
            <p className="text-[11px] text-slate-500">{copy.policyHelp}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {siteReport.botPermissions.map((b) => (
                <div
                  key={b.bot}
                  title={b.allowed ? copy.allowed : copy.blocked}
                  className="flex items-center justify-between rounded-lg bg-white px-2.5 py-2 text-[11px] font-semibold shadow-2xs"
                >
                  <span className="truncate font-mono text-slate-700">{b.bot}</span>
                  {b.allowed ? (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Boss-Friendly Industry Leader PK Card (auto-matched from 200-site 20-industry index) */}
          {siteReport.industryPk && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900">
                  {locale === "en"
                    ? `Industry Benchmark PK · ${siteReport.industryPk.sectorNameEn}`
                    : `同行业标杆 PK · ${siteReport.industryPk.sectorNameZh}`}
                </span>
                <Link
                  href={`/benchmarks?report=${siteReport.industryPk.sectorCategory}${locale === "en" ? "" : "&lang=zh"}`}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  {locale === "en"
                    ? `Sector avg ${siteReport.industryPk.sectorAvgScore} · /llms.txt ${siteReport.industryPk.sectorLlmsPct}% →`
                    : `行业均分 ${siteReport.industryPk.sectorAvgScore} · /llms.txt 覆盖率 ${siteReport.industryPk.sectorLlmsPct}% →`}
                </Link>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-slate-700">{siteReport.origin}</span>
                    <span className="font-black text-slate-900">{siteReport.overallScore}/100</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${siteReport.overallScore >= 80 ? "bg-emerald-500" : siteReport.overallScore >= 60 ? "bg-amber-500" : "bg-rose-500"}`}
                      style={{ width: `${Math.max(4, Math.min(100, siteReport.overallScore))}%` }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <Link
                      href={`/check/${encodeURIComponent(siteReport.industryPk.leaderDomain)}${locale === "en" ? "" : "?lang=zh"}`}
                      className="truncate font-semibold text-emerald-900 hover:underline"
                    >
                      {locale === "en"
                        ? `Leader: ${siteReport.industryPk.leaderName}`
                        : `同行业标杆：${siteReport.industryPk.leaderName}`}
                    </Link>
                    <span className="font-black text-emerald-700">
                      {siteReport.industryPk.leaderScore}/100
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-emerald-200/70">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${Math.max(4, Math.min(100, siteReport.industryPk.leaderScore))}%` }}
                    />
                  </div>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-700">
                {locale === "en"
                  ? siteReport.industryPk.businessSummaryEn
                  : siteReport.industryPk.businessSummaryZh}
              </p>
            </div>
          )}

          {/* Above-the-Fold 1-Field Instant Fix-Kit Email Unlock + Optional Done-For-You Remediation */}
          {auditToken && (
            <form
              id="dfy-service"
              onSubmit={handleCapture}
              className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setContactIntent("audit_followup")}
                    className={`rounded-lg px-3 py-1 transition ${
                      contactIntent === "audit_followup"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {locale === "en"
                      ? "Free PDF Diagnosis Report & Fix Code"
                      : "免费领完整 PDF 诊断书 + 修复代码"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setContactIntent("agency_pilot")}
                    className={`rounded-lg px-3 py-1 transition ${
                      contactIntent === "agency_pilot"
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {locale === "en"
                      ? "Done-For-You 95+ Setup / Agency"
                      : "不想自己改 · 预约 ¥499 代部署到 95+ 分"}
                  </button>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-500">
                  {siteReport.origin} · {siteReport.overallScore}/100
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                {contactIntent === "agency_pilot"
                  ? locale === "en"
                    ? `Done-For-You GEO Setup for ${siteReport.origin}: lift score to 95+ & join our 200+ Industry Index`
                    : `省心代部署服务：帮 ${siteReport.origin} 从 ${siteReport.overallScore} 分直冲 95+ 分并申请入驻 200+ 行业榜`
                  : locale === "en"
                    ? `Get your full printable PDF Diagnosis Report + copy-paste fix code for ${siteReport.origin}`
                    : `无需注册：输入邮箱，免费领取《${siteReport.origin} 完整 AI 诊断报告（可存 PDF + 修复代码）》`}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                {contactIntent === "agency_pilot"
                  ? locale === "en"
                    ? "Leave your email below — we send the full PDF report immediately and reply by email (Sylviacccyu@gmail.com) with an async Done-For-You quote ($99 one-time setup or agency white-label plan, no sales calls)."
                    : "留下邮箱立即生成专属完整 PDF 诊断报告，并通过邮件（Sylviacccyu@gmail.com）异步交付 ¥499 一次性官网 GEO 达标代部署方案（含 /llms.txt + JSON-LD + 上线文档 + 入榜认证，无需加微信、无电话推销）。"
                  : locale === "en"
                    ? "Enter your email once — immediately open your printable PDF diagnosis report (with all issues, crawler matrix & fix snippets) and get a copy emailed to forward to your team."
                    : "输入常用邮箱（QQ / 163 / 企业邮箱均可），立即生成可一键保存为 PDF 的完整诊断书并自动发到邮箱，方便直接转发老板或研发 3 分钟改好。"}
              </p>
              {captureMessage ? (
                <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5">
                  <p role="status" className="text-xs font-bold text-emerald-800">
                    ✓ {captureMessage}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {captureReportUrl && (
                      <a
                        href={captureReportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                      >
                        {locale === "en"
                          ? "Open Full Report / Save as PDF →"
                          : "立即打开完整诊断书 / 保存为 PDF →"}
                      </a>
                    )}
                    <Link
                      href={`/login?mode=register&email=${encodeURIComponent(email.trim())}&next=${encodeURIComponent("/app?tab=studio")}${locale === "en" ? "&lang=en" : ""}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ""}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                    >
                      {locale === "en"
                        ? "Open Free Workspace →"
                        : "用此邮箱免费进入工作台 →"}
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="email"
                      required
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
                      placeholder={
                        locale === "en"
                          ? "Enter work email (e.g. you@company.com)"
                          : "输入常用邮箱（QQ / 163 / 企业邮箱均可）"
                      }
                    />
                    <button
                      type="submit"
                      disabled={!consent || captureBusy || loading}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {captureBusy
                        ? copy.saving
                        : locale === "en"
                          ? "Get PDF Report & Email Copy →"
                          : "免费发送完整 PDF 诊断报告 →"}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <label className="flex items-start gap-2 leading-snug">
                      <input
                        type="checkbox"
                        required
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        className="mt-0.5 shrink-0"
                      />
                      <span>{copy.consent}</span>
                    </label>
                    <Link
                      href={`/login?mode=register&next=${encodeURIComponent("/app?tab=studio")}${locale === "en" ? "&lang=en" : ""}`}
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      {locale === "en"
                        ? "Prefer workspace? Free sign up →"
                        : "需要长期监测与代发？免费进入工作台 →"}
                    </Link>
                  </div>
                </>
              )}
              {captureError && (
                <p role="alert" className="text-xs font-semibold text-rose-700">
                  {captureError}
                </p>
              )}
            </form>
          )}

          {siteReport.topRecommendations.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                {captureMessage
                  ? locale === "en"
                    ? `Unlocked ${siteReport.topRecommendations.length} of ${siteReport.totalRecommendations} findings`
                    : `已解锁 ${siteReport.topRecommendations.length} / ${siteReport.totalRecommendations} 条核心丢分诊断`
                  : locale === "en"
                    ? `Showing priority issue #1 of ${siteReport.totalRecommendations} (enter email above to unlock all)`
                    : `展示第 1 条最严重丢分项（共 ${siteReport.totalRecommendations} 项，上方填邮箱免费解锁全部）`}
              </div>
              {(captureMessage
                ? siteReport.topRecommendations
                : siteReport.topRecommendations.slice(0, 1)
              ).map((r, i) => (
                <div key={r.id || i} className="rounded-xl bg-white p-3 text-xs shadow-2xs">
                  <div className="font-bold text-slate-900">{r.title}</div>
                  <div className="mt-0.5 text-slate-600">{r.detail}</div>
                </div>
              ))}
              {!captureMessage && siteReport.topRecommendations.length > 1 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white/70 px-3.5 py-2.5 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-slate-400" />
                    {locale === "en"
                      ? `${siteReport.topRecommendations.length - 1} more prioritized issues + tailored fix code locked`
                      : `还有 ${siteReport.topRecommendations.length - 1} 条丢分原因与定制修复代码已折叠，上方输入邮箱即刻免费查看`}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-600">{copy.noFindings}</p>
          )}

          {siteReport.remediationPreview && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-indigo-600" />
                  <span className="text-xs font-bold text-slate-900">
                    {locale === "en"
                      ? `Tailored Fix Code (${siteReport.remediationTotalCount || 1} files): ${siteReport.remediationPreview.title}`
                      : `专属修复代码包（共 ${siteReport.remediationTotalCount || 1} 份）：${siteReport.remediationPreview.title}`}
                  </span>
                </div>
                {captureMessage ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(siteReport.remediationPreview!.code);
                      setCopiedPreview(true);
                      setTimeout(() => setCopiedPreview(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-slate-800"
                  >
                    {copiedPreview ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedPreview
                      ? locale === "en"
                        ? "Copied"
                        : "已复制"
                      : locale === "en"
                        ? `Copy ${siteReport.remediationPreview.filename}`
                        : `复制 ${siteReport.remediationPreview.filename}`}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    <Lock className="h-3 w-3" />
                    {locale === "en" ? "Unlock via email above" : "上方填邮箱免费解锁复制"}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600">
                {siteReport.remediationPreview.summary}
              </p>
              {captureMessage ? (
                <pre className="max-h-56 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                  {siteReport.remediationPreview.code}
                </pre>
              ) : (
                <div className="relative overflow-hidden rounded-xl bg-slate-950 p-3">
                  <pre className="max-h-24 select-none overflow-hidden font-mono text-[11px] leading-relaxed text-emerald-300/60 blur-[2px]">
                    {siteReport.remediationPreview.code.split("\n").slice(0, 6).join("\n")}
                  </pre>
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/55 px-4 text-center">
                    <span className="rounded-lg bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-900 shadow-xs">
                      {locale === "en"
                        ? "Enter your email above to unlock full copy-paste code & inbox delivery"
                        : "在上方输入邮箱，立即免费解锁完整代码并同步发送到邮箱"}
                    </span>
                  </div>
                </div>
              )}
              {(siteReport.remediationTotalCount || 0) > 1 && (
                <p className="text-[11px] text-slate-500">
                  {locale === "en"
                    ? `Free account (+6 credits) unlocks all ${siteReport.remediationTotalCount} fix snippets, score tracking, and industry-matched GEO article generation.`
                    : `免费注册工作台（送 6 积分）还可保存全部 ${siteReport.remediationTotalCount} 份修复代码、历史复检对比与全行业 GEO 写文。`}
                </p>
              )}
            </div>
          )}

          {(() => {
            const sharePack = buildAuditSocialPack({
              origin: siteReport.origin,
              overallScore: siteReport.overallScore,
              grade: siteReport.grade,
              missingCount: siteReport.totalRecommendations,
              auditPageUrl:
                locale === "en"
                  ? "https://geo.workagentpro.com/audit?lang=en"
                  : "https://geo.workagentpro.com/audit",
              language: locale,
            });
            const badgePack = buildBadgeEmbedSnippets({
              origin: siteReport.origin,
              score: siteReport.overallScore,
              grade: siteReport.grade,
            });
            const cleanHostName = siteReport.origin.replace(/^https?:\/\//i, "").replace(/\/$/, "");
            const wechatShareCopy = `刚测了一下 ${cleanHostName} 的 2026 AI 搜索收录得分：${siteReport.overallScore}/100（${siteReport.grade} 级）！30 秒免费查豆包/DeepSeek/ChatGPT 能不能搜到自家官网：https://geo.workagentpro.com/audit?url=${encodeURIComponent(siteReport.origin)}&auto=1&utm_source=wechat_share`;
            return (
              <div className="space-y-2.5 rounded-xl border border-indigo-100 bg-white px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    {locale === "en"
                      ? "Share or save this AI readiness report:"
                      : "保存战报图片发朋友圈 / 转发给微信好友或团队："}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={openSitePosterModal}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-extrabold text-white shadow-2xs hover:bg-emerald-500"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      {locale === "en" ? "Save Score Card (PNG)" : "生成微信/朋友圈战报图"}
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-bold text-indigo-800 hover:bg-indigo-100"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      {locale === "en" ? "Save PDF" : "存为 PDF"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const textToCopy =
                          locale === "en"
                            ? `https://geo.workagentpro.com/audit?url=${encodeURIComponent(siteReport.origin)}&auto=1&lang=en&utm_source=share_report&utm_medium=copy_link`
                            : wechatShareCopy;
                        if (
                          locale === "zh" &&
                          typeof navigator !== "undefined" &&
                          typeof navigator.share === "function"
                        ) {
                          try {
                            await navigator.share({
                              title: `${cleanHostName} AI 搜索体检 ${siteReport.overallScore}/100`,
                              text: wechatShareCopy,
                              url: `https://geo.workagentpro.com/audit?url=${encodeURIComponent(siteReport.origin)}&auto=1`,
                            });
                            return;
                          } catch {
                            // fall back to clipboard
                          }
                        }
                        await navigator.clipboard.writeText(textToCopy);
                        setCopiedTrialKey("share_link");
                        setTimeout(() => setCopiedTrialKey(null), 2500);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-800 hover:bg-slate-50"
                    >
                      {copiedTrialKey === "share_link" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedTrialKey === "share_link"
                        ? locale === "en"
                          ? "Link Copied!"
                          : "已复制！去微信粘贴"
                        : locale === "en"
                          ? "Copy Live Audit Link"
                          : "一键分享/复制微信文案"}
                    </button>
                    {locale === "en" && (
                      <>
                        <a
                          href={sharePack.xIntentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
                        >
                          Share on X
                        </a>
                        <a
                          href={sharePack.telegramShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white hover:bg-sky-500"
                        >
                          Share on Telegram
                        </a>
                      </>
                    )}
                  </div>
                </div>
                <SharePosterModal
                  open={posterOpen}
                  locale={locale}
                  posterDataUrl={posterUrl}
                  filename={`${cleanHostName.replace(/[^a-z0-9.-]/gi, "_")}-geo-audit.png`}
                  shareTitle={
                    locale === "en"
                      ? `${cleanHostName} AI Search Score: ${siteReport.overallScore}/100`
                      : `${cleanHostName} AI 搜索体检战报：${siteReport.overallScore}/100`
                  }
                  shareText={
                    locale === "en"
                      ? `${cleanHostName} scored ${siteReport.overallScore}/100 (${siteReport.grade}) in AI Search Readiness. Audit yours free: https://geo.workagentpro.com/audit?lang=en`
                      : wechatShareCopy
                  }
                  onClose={() => setPosterOpen(false)}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700">
                      {locale === "en" ? "Embed Live GEO Badge (README / Footer):" : "嵌入动态 GEO 评分徽章（GitHub / 官网页脚）："}
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/badge?score=${siteReport.overallScore}&grade=${encodeURIComponent(siteReport.grade)}&label=GEO+Readiness`}
                      alt={`GEO Readiness ${siteReport.overallScore}/100`}
                      className="h-[22px]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(badgePack.markdown);
                        setCopiedTrialKey("badge_md");
                        setTimeout(() => setCopiedTrialKey(null), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                    >
                      {copiedTrialKey === "badge_md" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedTrialKey === "badge_md"
                        ? locale === "en"
                          ? "Copied MD"
                          : "已复制 MD"
                        : "Markdown Badge"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(badgePack.html);
                        setCopiedTrialKey("badge_html");
                        setTimeout(() => setCopiedTrialKey(null), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                    >
                      {copiedTrialKey === "badge_html" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedTrialKey === "badge_html"
                        ? locale === "en"
                          ? "Copied HTML"
                          : "已复制 HTML"
                        : "HTML Badge"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Post-Audit Direct Pain-Point Conversion Card (Self-Serve + Async Email Only, Zero 1v1 Chat) */}
          {(() => {
            const missingLabels: string[] = [];
            if (!siteReport.checks.hasLlmsTxt) missingLabels.push("/llms.txt");
            if (!siteReport.checks.hasJsonLd) missingLabels.push("JSON-LD");
            if (!siteReport.checks.hasRobotsTxt) missingLabels.push("robots.txt");
            if (!siteReport.checks.hasSitemapXml) missingLabels.push("sitemap.xml");
            const blockedBots = siteReport.botPermissions
              .filter((b) => !b.allowed)
              .map((b) => b.bot);
            const mailSubject =
              locale === "en"
                ? `[WorkAgent GEO] Async Remediation Request: ${siteReport.origin} (${siteReport.overallScore}/100)`
                : `【WorkAgent GEO 官网代改/方案咨询】${siteReport.origin}（当前 ${siteReport.overallScore}/100 分）`;
            const mailBody =
              locale === "en"
                ? `Hi WorkAgent GEO team,\n\nWebsite: ${siteReport.origin}\nCurrent GEO Score: ${siteReport.overallScore}/100 (Grade ${siteReport.grade})\nMissing signals: ${missingLabels.join(", ") || "None"}\nBlocked AI bots: ${blockedBots.join(", ") || "None"}\n\nPlease reply with an async fix quote or agency white-label details.`
                : `你好，我刚刚在 WorkAgent GEO 完成了官网体检：\n\n- 官网地址：${siteReport.origin}\n- 当前得分：${siteReport.overallScore}/100（${siteReport.grade} 级）\n- 缺失项：${missingLabels.join("、") || "无"}\n- 被拦爬虫：${blockedBots.join("、") || "无"}\n\n我希望通过邮件了解 ¥499 一次性代改到 95+ 分 / 月度代发方案，请回复书面说明即可。`;
            const mailtoHref = `mailto:Sylviacccyu@gmail.com?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`;
            return (
              <div className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-emerald-300/80 bg-gradient-to-r from-emerald-50/90 via-white to-indigo-50/60 px-5 py-4 sm:flex-row sm:items-center">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                    <Sparkles className="h-3.5 w-3.5" />
                    {locale === "en"
                      ? "Self-Serve Checkout or Async Email — Zero Sales Calls"
                      : siteReport.overallScore < 75
                        ? `当前仅 ${siteReport.overallScore} 分 · 别把 AI 推荐位拱手让给同行`
                        : "巩固高分优势 · 持续抢占 AI 推荐位"}
                  </div>
                  <div className="text-sm font-black text-slate-900">
                    {locale === "en"
                      ? `Lift ${siteReport.origin} to 95+ AI Readiness — Self-Serve or Async Email Delivery`
                      : `帮 ${siteReport.origin} 48 小时直冲 95+ 分（自助下单或纯邮件异步对接）`}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {locale === "en"
                      ? "One-time $1 trial (no auto-renew): generate 5 AI GEO articles or publish 1 permanent /llms.txt-indexed page (or combine with 6 free signup credits for 3 AI articles + 1 live page). Or email Sylviacccyu@gmail.com for async setup."
                      : "无需加微信、无 1 对 1 电话推销：可直接扫码 ¥499 交给我们 48 小时代写 /llms.txt + JSON-LD 并验收达标，或花 ¥7 体验包（5 篇 AI 写文或 1 篇永久收录页），也可直接发邮件至 Sylviacccyu@gmail.com 异步咨询。"}
                  </p>
                </div>
                <div className="flex w-full shrink-0 flex-col gap-2 sm:w-64">
                  {locale === "zh" ? (
                    <ChinaPayCheckoutButton
                      defaultSku="dfy_geo_95"
                      defaultEmail={email}
                      label="¥499 官网代改到 95+ 分（自助扫码）→"
                      className="w-full !py-2.5 !text-xs"
                    />
                  ) : (
                    <StripeCheckoutButton
                      sku="credits_10"
                      locale={locale}
                      prefilledEmail={email}
                      label="$1 Trial: 5 AI Articles or 1 Live Page →"
                      className="!py-2 !text-xs bg-emerald-600 text-white hover:bg-emerald-700"
                    />
                  )}
                  <a
                    href={mailtoHref}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-[11px] font-bold text-slate-800 transition hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-700"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                    {locale === "en"
                      ? "Email Sylviacccyu@gmail.com"
                      : "邮件异步咨询 · Sylviacccyu@gmail.com"}
                  </a>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-xs text-white">
            <span className="font-semibold">{copy.workspace}</span>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={locale === "en" ? "/?lang=en#pricing" : "/#pricing"}
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 font-bold text-white hover:bg-white/20"
              >
                {locale === "en" ? "View Pro / Agency plans" : "查看 Pro / 机构方案"}
              </Link>
              <Link
                href={locale === "en" ? "/login?lang=en" : "/login"}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
              >
                {copy.login}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {auditToken && contentAudit && !siteReport && (
        <form
          onSubmit={handleCapture}
          className="mt-5 space-y-3 rounded-2xl border-2 border-indigo-300 bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/60 p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-800">
              <Sparkles className="h-3.5 w-3.5" />
              {locale === "en"
                ? "Instant Email Delivery · Content GEO Checklist"
                : "免费秒发到邮箱 · 含文章 GEO 优化清单"}
            </span>
          </div>
          <h3 className="text-base font-black text-slate-900">{copy.contactTitle}</h3>
          <p className="text-xs leading-relaxed text-slate-600">{copy.contactIntro}</p>
          {captureMessage ? (
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-800">
              {captureMessage}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {copy.email}
                  <input
                    type="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                    placeholder="you@company.com"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  {copy.company}
                  <input
                    type="text"
                    maxLength={120}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                    placeholder={locale === "en" ? "Your Company / Brand (optional)" : "公司或品牌名（选填）"}
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                {copy.purpose}
                <select
                  value={contactIntent}
                  onChange={(e) =>
                    setContactIntent(e.target.value as "audit_followup" | "agency_pilot")
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="audit_followup">{copy.followup}</option>
                  <option value="agency_pilot">{copy.pilot}</option>
                </select>
              </label>
              {contactIntent === "agency_pilot" && (
                <p className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-[11px] leading-relaxed text-indigo-900">
                  {copy.pilotNote}
                </p>
              )}
              <label className="flex items-start gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  required
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5"
                />
                {copy.consent}
              </label>
              <button
                type="submit"
                disabled={!consent || captureBusy || loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:from-indigo-700 hover:to-emerald-700 disabled:opacity-50"
              >
                {captureBusy
                  ? copy.saving
                  : locale === "en"
                    ? "Send Free Fix Kit to My Email →"
                    : "免费秒发专属修复报告到我邮箱 →"}
              </button>
            </>
          )}
          {captureError && (
            <p role="alert" className="text-xs font-semibold text-rose-700">
              {captureError}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
