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
  Loader2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AUDIT_COPY, type AuditLocale } from "@/lib/geo/audit-localization";
import type { RemediationSnippet } from "@/lib/geo/remediation-kit";
import { extractReferrerHost } from "@/lib/attribution";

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
  initialMode?: "site" | "content";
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

  const [mode, setMode] = useState<"content" | "site">(initialMode);
  const [url, setUrl] = useState("");
  const [brandName, setBrandName] = useState("");
  const [category, setCategory] = useState("");
  const [content, setContent] = useState("");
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
  const [consent, setConsent] = useState(false);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureMessage, setCaptureMessage] = useState("");
  const [captureError, setCaptureError] = useState("");
  const [copiedPreview, setCopiedPreview] = useState(false);
  const autoRanRef = useRef(false);

  const runSiteAuditDirect = useCallback(
    async (targetUrl: string, runLocale: AuditLocale) => {
      setError("");
      setLoading(true);
      setAuditToken("");
      setCaptureMessage("");
      setCaptureError("");
      setConsent(false);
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
    if (paramIntent === "agency_pilot" || paramIntent === "audit_followup") {
      setContactIntent(paramIntent);
    }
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
    setConsent(false);
    try {
      const params =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const payload =
        mode === "site"
          ? {
              mode: "site",
              url,
              locale,
              lid: params?.get("lid") || undefined,
              lsig: params?.get("lsig") || undefined,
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
      const response = await fetch("/api/public/capture-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          companyName,
          contactIntent,
          locale,
          consent,
          auditToken,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || copy.captureError);
      setCaptureMessage(data.message || copy.success);
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : copy.captureError);
    } finally {
      setCaptureBusy(false);
    }
  };

  return (
    <div
      lang={locale}
      className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg shadow-indigo-950/5 sm:p-8"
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

        <div className="inline-flex shrink-0 rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("site");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              mode === "site" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            {copy.site}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("content");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${
              mode === "content" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            {copy.content}
          </button>
        </div>
      </div>

      <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600">
        {copy.limits}
      </p>

      <form onSubmit={handleRun} className="mt-5 space-y-4">
        {mode === "content" ? (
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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="max-w-xl text-xs text-slate-500">
            {mode === "content" ? copy.contentHelp : copy.siteHelp}
          </span>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {loading ? copy.loading : mode === "content" ? copy.runContent : copy.run}
          </button>
        </div>
      </form>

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
              href="/login"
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

          {siteReport.topRecommendations.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">
                {copy.shown} {siteReport.topRecommendations.length} {copy.of}{" "}
                {siteReport.totalRecommendations} {copy.findingsCount}
              </div>
              {siteReport.topRecommendations.map((r, i) => (
                <div key={r.id || i} className="rounded-xl bg-white p-3 text-xs shadow-2xs">
                  <div className="font-bold text-slate-900">{r.title}</div>
                  <div className="mt-0.5 text-slate-600">{r.detail}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-600">{copy.noFindings}</p>
          )}

          {siteReport.remediationPreview && (
            <div className="space-y-2 rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-indigo-600" />
                  <span className="text-xs font-extrabold text-slate-900">
                    {locale === "en"
                      ? `Tailored Fix Preview (1 of ${siteReport.remediationTotalCount || 1}): ${siteReport.remediationPreview.title}`
                      : `定制修复代码预览（展示 1 / ${siteReport.remediationTotalCount || 1} 项）：${siteReport.remediationPreview.title}`}
                  </span>
                </div>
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
              </div>
              <p className="text-[11px] text-slate-600">
                {siteReport.remediationPreview.summary}
              </p>
              <pre className="max-h-56 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                {siteReport.remediationPreview.code}
              </pre>
              {(siteReport.remediationTotalCount || 0) > 1 && (
                <p className="text-[11px] text-indigo-700">
                  {locale === "en"
                    ? `Sign in to the workspace to unlock all ${siteReport.remediationTotalCount} tailored fix snippets, before/after score tracking, and downloadable Markdown / print-ready client audit reports.`
                    : `登录工作台即可解锁全部 ${siteReport.remediationTotalCount} 项定制修复代码、历史前后对比与可打印 / Markdown 客户交付清单。`}
                </p>
              )}
            </div>
          )}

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
                href="/login"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
              >
                {copy.login}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {auditToken && (siteReport || contentAudit) && (
        <form
          onSubmit={handleCapture}
          className="mt-5 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
        >
          <h3 className="text-sm font-bold text-slate-900">{copy.contactTitle}</h3>
          <p className="text-xs text-slate-600">{copy.contactIntro}</p>
          {captureMessage ? (
            <p role="status" className="text-sm font-medium text-emerald-700">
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
                    className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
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
                    className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    placeholder={locale === "en" ? "Acme Digital Agency" : "公司或机构名称"}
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
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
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
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {captureBusy ? copy.saving : copy.capture}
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
