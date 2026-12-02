"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Globe2, Loader2, ShieldCheck, XCircle } from "lucide-react";
import type { ContentSafetyReport, DetectedArticleLanguage } from "@/lib/content-safety";

interface Props {
  articleId: string;
  mode?: "publish" | "external_dispatch";
  autoRun?: boolean;
  detectedLanguage?: DetectedArticleLanguage;
}

const LANG_LABEL: Record<DetectedArticleLanguage, string> = {
  zh: "中文内容",
  en: "English 英文内容",
  ja: "日本語 日文内容",
};

export function ContentSafetyCheckCard({
  articleId,
  mode = "publish",
  autoRun = false,
  detectedLanguage,
}: Props) {
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState<ContentSafetyReport | null>(null);
  const [error, setError] = useState("");

  const handleCheck = useCallback(async () => {
    if (!articleId) return;
    setChecking(true);
    setError("");
    try {
      const res = await fetch("/api/articles/safety-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articleId, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "安全检测失败");
      setReport(data.report as ContentSafetyReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : "安全检测失败");
    } finally {
      setChecking(false);
    }
  }, [articleId, mode]);

  useEffect(() => {
    setReport(null);
    setError("");
    if (autoRun && articleId) {
      void handleCheck();
    }
  }, [autoRun, articleId, handleCheck]);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
          <span className="font-bold text-slate-800">发布前合规与反垃圾预检</span>
          {detectedLanguage && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
              <Globe2 className="h-3 w-3" />
              语种识别：{LANG_LABEL[detectedLanguage]}
            </span>
          )}
          <span className="text-[11px] text-slate-500">
            自动校验违禁词、语种匹配（Qiita 仅限日语 · DEV.to/Hashnode 仅限英文）、硬广密度与防连发冷却
          </span>
        </div>
        <button
          type="button"
          disabled={checking || !articleId}
          onClick={() => void handleCheck()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {checking ? "自动检测中..." : "重新安全自检"}
        </button>
      </div>

      {error && (
        <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {report && (
        <div
          className={`mt-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
            report.riskLevel === "safe"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : report.riskLevel === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
            <span className="inline-flex items-center gap-1.5">
              {report.riskLevel === "safe" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : report.riskLevel === "warning" ? (
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-600" />
              )}
              {report.riskLevel === "safe"
                ? `合规自检通过（安全分 ${report.score}/100）`
                : report.riskLevel === "warning"
                  ? `存在提醒项（安全分 ${report.score}/100，建议优化后发布）`
                  : `自检未通过，禁止发布（安全分 ${report.score}/100）`}
            </span>
            <span className="font-mono text-[11px] font-normal opacity-80">
              正文 {report.stats.textLength} 字 · 外链 {report.stats.externalLinkCount} 条（{report.stats.uniqueExternalDomains} 个域名）
            </span>
          </div>
          {report.violations.length > 0 && (
            <ul className="mt-2 space-y-1">
              {report.violations.map((v, idx) => (
                <li key={idx} className="leading-relaxed">
                  <span className="font-bold">[{v.severity === "block" ? "拦截" : "提示"} · {v.category}]</span>{" "}
                  {v.message}
                  {v.excerpt ? <span className="ml-1 font-mono opacity-80">（命中：{v.excerpt}）</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
