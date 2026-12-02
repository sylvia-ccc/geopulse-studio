"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Globe2, Sparkles, Trophy } from "lucide-react";

interface Props {
  isEn?: boolean;
}

const SAMPLE_DOMAINS_EN = ["stripe.com", "figma.com", "canva.com"];
const SAMPLE_DOMAINS_ZH = ["shoplazza.com", "kingdee.com", "byd.com"];

export function HeroQuickAuditForm({ isEn = false }: Props) {
  const router = useRouter();
  const [rawUrl, setRawUrl] = useState("");
  const [error, setError] = useState("");
  const sampleDomains = isEn ? SAMPLE_DOMAINS_EN : SAMPLE_DOMAINS_ZH;

  const launchAudit = (input: string) => {
    const cleaned = input.trim();
    if (!cleaned) {
      setError(
        isEn
          ? "Please enter your website domain first (e.g. yourcompany.com)"
          : "请先输入你的官网网址（例如 yourcompany.com）"
      );
      return;
    }
    const normalized = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    try {
      const parsed = new URL(normalized);
      if (!parsed.hostname || !parsed.hostname.includes(".")) {
        throw new Error("invalid");
      }
    } catch {
      setError(
        isEn
          ? "Please enter a valid website domain (e.g. https://yourcompany.com)"
          : "请输入正确的官网域名（例如 yourcompany.com 或 https://www.example.com）"
      );
      return;
    }

    setError("");
    const params = new URLSearchParams({
      url: normalized,
      auto: "1",
      utm_source: "homepage_hero",
      utm_medium: "instant_input",
      utm_campaign: "30s_ai_audit",
    });
    if (isEn) params.set("lang", "en");
    router.push(`/audit?${params.toString()}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    launchAudit(rawUrl);
  };

  return (
    <div className="mx-auto mt-8 max-w-2xl">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border-2 border-indigo-200 bg-white p-2 shadow-lg shadow-indigo-100/70 transition focus-within:border-indigo-500"
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Globe2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={rawUrl}
              onChange={(e) => {
                setRawUrl(e.target.value);
                if (error) setError("");
              }}
              aria-label={isEn ? "Your website URL" : "输入你的官网网址"}
              placeholder={
                isEn
                  ? "Enter your website URL (e.g. yourcompany.com) — 30s free AI score"
                  : "输入你的官网网址，例如 yourcompany.com（无需注册，30 秒出分）"
              }
              className="w-full rounded-xl bg-slate-50 py-3.5 pl-10 pr-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:from-indigo-700 hover:to-emerald-700"
          >
            <Sparkles className="h-4 w-4" />
            {isEn ? "Free 30s AI Audit" : "30 秒免费测 AI 收录"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>

      {error && (
        <p className="mt-2 text-center text-xs font-semibold text-rose-600">{error}</p>
      )}

      {/* One-click zero-typing preview actions + Industry Peer Rank shortcut */}
      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
        <Link
          href={isEn ? "/rank?lang=en&utm_source=homepage_hero&utm_medium=rank_pill" : "/rank?utm_source=homepage_hero&utm_medium=rank_pill"}
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-900 shadow-2xs transition hover:bg-amber-100"
        >
          <Trophy className="h-3.5 w-3.5 text-amber-600" />
          {isEn ? "Test Your Industry Peer Rank →" : "🏆 测一测你的公司在同行排第几 →"}
        </Link>
        <span className="hidden text-slate-300 sm:inline">|</span>
        <span>{isEn ? "1-tap sample:" : "不想打字？点一下看实测："}</span>
        {sampleDomains.map((domain) => (
          <button
            key={domain}
            type="button"
            onClick={() => launchAudit(domain)}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50"
          >
            {domain}
          </button>
        ))}
      </div>

      {/* Zero-friction trust pills */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs font-medium text-slate-600">
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {isEn ? "No login required" : "无需注册登录 · 免费出分"}
        </span>
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {isEn ? "Checks GPTBot, ClaudeBot, PerplexityBot & Google AI" : "直查豆包 / DeepSeek / ChatGPT / Perplexity 抓取状态"}
        </span>
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {isEn ? "Copy-paste fix kit if score is low" : "分数低直接给「一键复制修改代码」"}
        </span>
      </div>
    </div>
  );
}
