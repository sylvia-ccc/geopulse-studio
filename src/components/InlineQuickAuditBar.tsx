"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, Sparkles } from "lucide-react";

interface Props {
  locale: "en" | "zh";
  campaignSlug: string;
  variant?: "light" | "dark";
}

export function normalizeAuditInputUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return "";
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `https://${cleaned}`;
}

export function buildInlineAuditRedirectHref(params: {
  rawUrl: string;
  locale: "en" | "zh";
  campaignSlug: string;
}): string {
  const normalized = normalizeAuditInputUrl(params.rawUrl);
  const qs = new URLSearchParams();
  if (normalized) {
    qs.set("url", normalized);
    qs.set("auto", "1");
  }
  qs.set("lang", params.locale);
  qs.set("utm_source", "article_inline");
  qs.set("utm_medium", "cta");
  if (params.campaignSlug) {
    qs.set("utm_campaign", params.campaignSlug.slice(0, 48));
  }
  return `/audit?${qs.toString()}`;
}

export function InlineQuickAuditBar({ locale, campaignSlug, variant = "light" }: Props) {
  const router = useRouter();
  const [inputUrl, setInputUrl] = useState("");
  const isEn = locale === "en";
  const isDark = variant === "dark";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = buildInlineAuditRedirectHref({
      rawUrl: inputUrl,
      locale,
      campaignSlug,
    });
    router.push(target);
  };

  return (
    <div
      className={
        isDark
          ? "mt-5 rounded-xl border border-white/15 bg-white/10 p-4"
          : "mt-6 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50/60 to-indigo-50/70 p-4"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={`inline-flex items-center gap-1.5 text-xs font-bold ${
            isDark ? "text-emerald-300" : "text-emerald-800"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {isEn
            ? "Check in 30s: Will ChatGPT, Perplexity & Claude index your site? (Free)"
            : "30 秒免费测一测：你的网站会不会被 AI 收录？（免登录）"}
        </div>
        <span className={`text-[11px] ${isDark ? "text-slate-300" : "text-slate-500"}`}>
          {isEn
            ? "Checks robots.txt, OAI-SearchBot, /llms.txt & JSON-LD"
            : "实时检测 robots.txt、DeepSeek / GPTBot 放行、/llms.txt 与 JSON-LD"}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${
              isDark ? "text-slate-400" : "text-slate-400"
            }`}
          />
          <input
            type="text"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            placeholder={
              isEn
                ? "Enter your domain, e.g. yoursite.com"
                : "输入你的官网域名，例如 yoursite.com"
            }
            aria-label={isEn ? "Website URL to audit" : "输入要体检的官网网址"}
            className={
              isDark
                ? "w-full rounded-xl border border-white/20 bg-slate-950/70 py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                : "w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
            }
          />
        </div>
        <button
          type="submit"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-500"
        >
          {isEn ? "Check My Site (Free)" : "30 秒免费测收录"}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </form>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className={isDark ? "text-slate-400" : "text-slate-500"}>
          {isEn ? "Or compare live:" : "或一键查看头部官网实测："}
        </span>
        {["openai.com", "supabase.com", "stripe.com"].map((demoDomain) => (
          <button
            key={demoDomain}
            type="button"
            onClick={() => router.push(`/check/${demoDomain}`)}
            className={
              isDark
                ? "rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-[10px] text-slate-200 hover:bg-white/15"
                : "rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            }
          >
            {demoDomain}
          </button>
        ))}
      </div>
    </div>
  );
}
