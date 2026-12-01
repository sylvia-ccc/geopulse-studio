"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Sparkles, X } from "lucide-react";

interface Props {
  locale: "zh" | "en";
  campaignSlug: string;
}

export function StickyArticleAuditBar({ locale, campaignSlug }: Props) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [domain, setDomain] = useState("");

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY > 260) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (dismissed || !visible) return null;

  const isEn = locale === "en";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = domain.trim();
    const qs = new URLSearchParams({
      utm_source: "article_sticky",
      utm_medium: "floating_bar",
      utm_campaign: campaignSlug.slice(0, 60),
    });
    if (isEn) qs.set("lang", "en");
    if (raw) {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      qs.set("url", normalized);
      qs.set("auto", "1");
    }
    router.push(`/audit?${qs.toString()}`);
  };

  return (
    <div
      role="region"
      aria-label={isEn ? "Quick 30-second AI visibility audit" : "30 秒免费测官网 AI 收录悬浮栏"}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-indigo-200/80 bg-white/95 px-3 py-2.5 shadow-[0_-8px_30px_rgba(15,23,42,0.12)] backdrop-blur-md sm:px-6"
    >
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-emerald-500 text-white shadow-xs">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold text-slate-900">
              {isEn
                ? "Will ChatGPT & Perplexity recommend your site?"
                : "30 秒免费测一测：DeepSeek / 豆包 / ChatGPT 会推荐你的官网吗？"}
            </div>
            <div className="hidden truncate text-[11px] text-slate-500 sm:block">
              {isEn
                ? "Free no-signup check · Instant robots.txt & /llms.txt fix kit sent to your email"
                : "免注册立出分 · 自动生成专属 robots.txt + /llms.txt 修复代码包秒发到邮箱"}
            </div>
          </div>
        </div>

        <div className="flex w-full items-center gap-1.5 sm:w-auto sm:shrink-0">
          <input
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder={isEn ? "yourdomain.com" : "输入你的官网域名（如 yoursite.com）"}
            aria-label={isEn ? "Your website domain" : "你的官网域名"}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white sm:w-52"
          />
          <button
            type="submit"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:from-indigo-700 hover:to-emerald-700"
          >
            {isEn ? "Free 30s Check" : "免费测收录"}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={isEn ? "Dismiss audit bar" : "关闭悬浮体检栏"}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
