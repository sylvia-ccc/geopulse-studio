"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Globe2,
  History,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { BrandProfile } from "@/types/geo";
import type { AuditLocale } from "@/lib/geo/audit-localization";
import type { RemediationSnippet, SiteAuditComparison } from "@/lib/geo/remediation-kit";
import type { SiteGeoAuditResult } from "@/lib/geo/site-auditor";
import type { SiteAuditSnapshot } from "@/lib/site-audit-history";

interface Props {
  brands: BrandProfile[];
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export function SiteAuditView({ brands, onNotify }: Props) {
  const [url, setUrl] = useState("");
  const [locale, setLocale] = useState<AuditLocale>("zh");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<SiteGeoAuditResult | null>(null);
  const [comparison, setComparison] = useState<SiteAuditComparison | null>(null);
  const [remediationKit, setRemediationKit] = useState<RemediationSnippet[]>([]);
  const [markdownPlaybook, setMarkdownPlaybook] = useState("");
  const [history, setHistory] = useState<SiteAuditSnapshot[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/site-audit?limit=15");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.history)) setHistory(data.history);
    } catch {
      // Ignore transient history fetch errors
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const runAudit = async (targetUrl?: string, runLocale: AuditLocale = locale) => {
    const finalUrl = (targetUrl ?? url).trim();
    if (!finalUrl) {
      onNotify("请输入需要体检的官网网址", "error");
      return;
    }
    if (targetUrl) setUrl(targetUrl);
    setLoading(true);
    try {
      const res = await fetch("/api/site-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: finalUrl, locale: runLocale }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "体检失败");
      setReport(data.report);
      setComparison(data.comparison || null);
      setRemediationKit(Array.isArray(data.remediationKit) ? data.remediationKit : []);
      setMarkdownPlaybook(typeof data.markdownPlaybook === "string" ? data.markdownPlaybook : "");
      if (Array.isArray(data.history)) setHistory(data.history);
      onNotify(
        `官网技术体检完成：启发式评分 ${data.report.overallScore}/100（已自动记录快照并生成 ${Array.isArray(data.remediationKit) ? data.remediationKit.length : 0} 项修复代码）`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "官网体检失败", "error");
    } finally {
      setLoading(false);
    }
  };

  const copyText = async (text: string, key: string, msg = "修复代码已复制到剪贴板") => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(msg);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const downloadPlaybook = () => {
    if (!markdownPlaybook || !report) return;
    const host = report.origin.replace(/^https?:\/\//i, "").replace(/[^a-z0-9.-]/gi, "-");
    const blob = new Blob([markdownPlaybook], { type: "text/markdown;charset=utf-8" });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = dlUrl;
    a.download = `geopulse-remediation-${host}-${report.auditedAt.slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(dlUrl);
    onNotify("已下载客户技术修复交付清单 (.md)");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end print:hidden">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
            <Bot className="h-3.5 w-3.5" />
            官网技术就绪检查与代理商修复交付工作台
          </div>
          <h1 className="mt-1.5 text-xl font-bold text-slate-900">
            官网 AI 爬虫策略检测、修复代码包与前后对比
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            实时检查授权目标站点的 robots.txt、/llms.txt、HTML 可读性与 Schema JSON-LD，自动生成基于实测元数据的定制修复包，并保存历史快照追踪月度修复进度。
          </p>
        </div>
        <div className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold">
          <span className="px-2 text-[11px] font-medium text-slate-500">交付语言</span>
          <button
            type="button"
            onClick={() => setLocale("zh")}
            className={`rounded-lg px-2.5 py-1 ${locale === "zh" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
          >
            中文
          </button>
          <button
            type="button"
            onClick={() => setLocale("en")}
            className={`rounded-lg px-2.5 py-1 ${locale === "en" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
          >
            EN
          </button>
        </div>
      </div>

      {/* URL Input Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs print:hidden">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAudit();
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="输入任意公网域名或文章链接，例如 https://example.com"
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            开始 AI 技术体检
          </button>
        </form>

        {/* Quick Brand Website Shortcuts */}
        {brands.some((b) => b.websiteUrl) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">快捷检测品牌官网：</span>
            {brands
              .filter((b) => b.websiteUrl)
              .map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => void runAudit(b.websiteUrl)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {b.name} ({b.websiteUrl.replace(/^https?:\/\//, "")})
                </button>
              ))}
          </div>
        )}
      </div>

      {!report && !loading && (
        <div className="grid gap-4 md:grid-cols-3 print:hidden">
          {[
            {
              title: "1. AI 爬虫策略核验",
              desc: "逐项解析根路径 robots.txt，核验 GPTBot、OAI-SearchBot、PerplexityBot、ClaudeBot、Google-Extended 与 Bytespider 声明策略（权限不等于已引用）。",
            },
            {
              title: "2. 定制化修复代码包",
              desc: "基于页面真实观测到的标题、摘要与域名，自动生成可复制的 robots.txt、/llms.txt、JSON-LD 与 Canonical 修复片段，不虚构任何未核验数据。",
            },
            {
              title: "3. 客户交付清单与前后对比",
              desc: "自动留存站点体检快照，再次复检时展示分数变化与已修复项，支持一键导出 Markdown 修复包与浏览器打印 PDF 交付给客户。",
            },
          ].map((item, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      )}

      {/* Audit Result */}
      {report && (
        <div className="space-y-6">
          {/* Action Bar for Client Delivery */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 px-5 py-3.5 print:hidden">
            <div className="text-xs text-slate-700">
              <span className="font-bold text-slate-900">客户交付工具：</span>
              目标站点 <span className="font-mono">{report.origin}</span>（检查时间{" "}
              {new Date(report.auditedAt).toLocaleString("zh-CN")}）
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {markdownPlaybook && (
                <>
                  <button
                    type="button"
                    onClick={() => void copyText(markdownPlaybook, "playbook", "完整 Markdown 交付清单已复制")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === "playbook" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    复制 Markdown 清单
                  </button>
                  <button
                    type="button"
                    onClick={downloadPlaybook}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载修复交付包 (.md)
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                打印 / 导出 PDF 报告
              </button>
            </div>
          </div>

          {/* Before / After Delta Comparison Banner */}
          {comparison && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-xs ${
                comparison.scoreDelta > 0
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                  : comparison.scoreDelta < 0
                    ? "border-rose-200 bg-rose-50/70 text-rose-900"
                    : "border-slate-200 bg-slate-50 text-slate-800"
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {comparison.scoreDelta >= 0 ? (
                  <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ArrowDownRight className="h-4 w-4 text-rose-600" />
                )}
                <span>
                  较上次体检（{new Date(comparison.previousAuditedAt).toLocaleString("zh-CN")}）评分变化：
                  {comparison.previousScore} → {report.overallScore}（
                  {comparison.scoreDelta > 0 ? `+${comparison.scoreDelta}` : comparison.scoreDelta} 分）
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {comparison.newlyFixed.length > 0 && (
                  <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800">
                    已修复：{comparison.newlyFixed.join("、")}
                  </span>
                )}
                {comparison.regressed.length > 0 && (
                  <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-semibold text-rose-800">
                    需复查（回退）：{comparison.regressed.join("、")}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Score Overview */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-4">
              <div>
                <div className="text-xs font-semibold text-slate-500">站点技术就绪启发式评分</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold text-slate-900">
                    {report.overallScore}
                  </span>
                  <span className="text-sm text-slate-400">/ 100</span>
                </div>
                <div className="mt-2 text-xs text-slate-500">
                  HTTP {report.httpStatus} · TTFB {report.ttfbMs}ms · 正文 {report.checks.wordCount} 字
                </div>
              </div>
              <div
                className={`flex h-16 w-16 items-center justify-center rounded-2xl text-3xl font-black ${
                  report.grade === "S" || report.grade === "A"
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : report.grade === "B"
                      ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
                      : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                }`}
              >
                {report.grade}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:grid-cols-4 lg:col-span-8">
              {[
                { label: "/llms.txt 索引", ok: report.checks.hasLlmsTxt },
                { label: "JSON-LD Schema", ok: report.checks.hasJsonLd },
                { label: "HTML 初始正文", ok: report.checks.isSsrRich },
                { label: "/sitemap.xml", ok: report.checks.hasSitemapXml },
                { label: "robots.txt", ok: report.checks.hasRobotsTxt },
                { label: "Meta Description", ok: report.checks.hasMetaDescription },
                { label: "Canonical 规范链", ok: report.checks.hasCanonical },
                { label: "/llms-full.txt", ok: report.checks.hasLlmsFullTxt },
              ].map((chk, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                    chk.ok
                      ? "border-emerald-200 bg-emerald-50/50 text-emerald-800"
                      : "border-rose-200 bg-rose-50/40 text-rose-800"
                  }`}
                >
                  {chk.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  )}
                  <span className="truncate">{chk.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 6 AI Bot Permissions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              6 大主流 AI 爬虫根路径策略观察（{report.origin}/robots.txt）
            </h2>
            <p className="mt-1 text-[11px] text-slate-500">
              说明：仅检查根路径声明规则；放行不代表已被抓取、收录或引用。Google-Extended 控制 AI 训练/生成用途，并非搜索收录开关。
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {report.botPermissions.map((b) => (
                <div
                  key={b.bot}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <div className="font-mono text-xs font-bold text-slate-900">{b.bot}</div>
                    <div className="text-[11px] text-slate-500">{b.engine}</div>
                    <div className="mt-1 text-[11px] text-slate-600">{b.rule}</div>
                  </div>
                  {b.allowed ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      未拦截
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      拦截
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Tailored Remediation Kit */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Code2 className="h-4 w-4 text-indigo-600" />
                定制化修复代码包（{remediationKit.length} 项可直接部署）
              </h2>
              <span className="text-[11px] text-slate-500">
                全部内容基于实测页面元数据生成，部署前请核对 [TODO] 占位项
              </span>
            </div>

            {remediationKit.length === 0 ? (
              <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
                当前基础技术检查项均已检测到，未触发额外代码修复片段。请继续核查正文事实准确性、Schema 有效性及内容更新节奏。
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {remediationKit.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 text-xs ${
                      item.severity === "critical"
                        ? "border-rose-200 bg-rose-50/30"
                        : item.severity === "warning"
                          ? "border-amber-200 bg-amber-50/30"
                          : "border-slate-200 bg-slate-50/50"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          item.severity === "critical"
                            ? "text-rose-600"
                            : item.severity === "warning"
                              ? "text-amber-600"
                              : "text-indigo-600"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-slate-900">
                            {item.title}{" "}
                            <span className="ml-1 rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                              {item.filename}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void copyText(item.code, item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-slate-800 print:hidden"
                          >
                            {copiedKey === item.id ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedKey === item.id ? "已复制" : "复制代码"}
                          </button>
                        </div>
                        <p className="mt-1 text-slate-600">{item.summary}</p>
                        <pre className="mt-2.5 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                          {item.code}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent Audit Snapshots History */}
      {history.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs print:hidden">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-indigo-600" />
              近期站点体检快照（用于客户月度前后复检对比）
            </h2>
            <span className="text-[11px] text-slate-400">最近 {history.length} 条</span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">站点</th>
                  <th className="py-2 pr-3">评分 / 等级</th>
                  <th className="py-2 pr-3">核心资产</th>
                  <th className="py-2 pr-3">时间</th>
                  <th className="py-2 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {history.map((snap) => (
                  <tr key={snap.id} className="border-b border-slate-100">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800">
                      {snap.origin}
                    </td>
                    <td className="py-2.5 pr-3 font-bold text-slate-900">
                      {snap.overallScore}/100 ({snap.grade})
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-slate-600">
                      llms:{snap.checks.hasLlmsTxt ? "✓" : "✗"} · JSON-LD:
                      {snap.checks.hasJsonLd ? "✓" : "✗"} · robots:
                      {snap.checks.hasRobotsTxt ? "✓" : "✗"} · sitemap:
                      {snap.checks.hasSitemapXml ? "✓" : "✗"}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                      {new Date(snap.createdAt).toLocaleString("zh-CN")}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void runAudit(snap.targetUrl)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        复检对比
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
