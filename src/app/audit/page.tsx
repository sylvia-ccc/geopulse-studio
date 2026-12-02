import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { ArrowLeft, Sparkles } from "lucide-react";
import { PublicAuditWidget } from "@/components/PublicAuditWidget";
import { AUDIT_COPY } from "@/lib/geo/audit-localization";
import { resolveRequestLocale } from "@/lib/geo/request-locale";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const params = await context.searchParams;
  let reqHeaders: Headers | null = null;
  try {
    reqHeaders = await headers();
  } catch {
    reqHeaders = null;
  }
  const locale = resolveRequestLocale(reqHeaders, params?.lang, "zh");
  const copy = AUDIT_COPY[locale];
  const canonical = locale === "en" ? "/audit?lang=en" : "/audit";
  return {
    title: copy.pageTitle,
    description: copy.pageDescription,
    alternates: {
      canonical,
      languages: {
        en: "/audit?lang=en",
        zh: "/audit",
      },
    },
    openGraph: {
      type: "website",
      url: canonical,
      title: copy.pageTitle,
      description: copy.pageDescription,
      images: [
        {
          url: "/api/og?title=Free%20GEO%20Website%20Audit",
          width: 1200,
          height: 630,
          alt: copy.pageTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: copy.pageTitle,
      description: copy.pageDescription,
      images: ["/api/og?title=Free%20GEO%20Website%20Audit"],
    },
  };
}

export default async function PublicAuditPage(context: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const params = await context.searchParams;
  let reqHeaders: Headers | null = null;
  try {
    reqHeaders = await headers();
  } catch {
    reqHeaders = null;
  }
  const locale = resolveRequestLocale(reqHeaders, params?.lang, "zh");
  const copy = AUDIT_COPY[locale];

  return (
    <div lang={locale} className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <Link
            href={locale === "en" ? "/?lang=en" : "/"}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">{copy.home}</span>
            <span className="sm:hidden">{locale === "en" ? "Home" : "首页"}</span>
          </Link>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
              <Link
                href="/audit?lang=en"
                className={`rounded-full px-2 py-0.5 transition ${locale === "en" ? "bg-indigo-600 text-white" : "text-slate-600 hover:text-slate-900"}`}
              >
                EN
              </Link>
              <Link
                href="/audit?lang=zh"
                className={`rounded-full px-2 py-0.5 transition ${locale === "zh" ? "bg-indigo-600 text-white" : "text-slate-600 hover:text-slate-900"}`}
              >
                中文
              </Link>
            </div>
            <Link
              href={locale === "en" ? "/rank?lang=en" : "/rank"}
              className="inline-flex rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100 sm:px-3"
            >
              {locale === "en" ? "🏆 Peer Rank" : "🏆 测同行排第几"}
            </Link>
            <Link
              href={locale === "en" ? "/login?mode=register&lang=en" : "/login?mode=register"}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {locale === "en" ? "14 Free Credits" : "领 14 积分"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 py-4 sm:px-6 sm:py-8">
        <div className="mb-5 hidden gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs sm:grid sm:grid-cols-3 sm:divide-x sm:divide-slate-100">
          <div className="sm:pr-3">
            <div className="font-semibold text-slate-900">
              {locale === "en" ? "1. 30s Live Scan (Free)" : "第 1 步 · 30 秒免费体检（免注册）"}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {locale === "en"
                ? "Inspect 6 AI bots, /llms.txt, JSON-LD & raw HTML."
                : "实测 6 大 AI 爬虫放行、/llms.txt、JSON-LD 与首屏文本。"}
            </p>
          </div>
          <div className="sm:px-3">
            <div className="font-semibold text-slate-900">
              {locale === "en" ? "2. Copy or Email Fix Kit" : "第 2 步 · 获取专属修复代码包"}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {locale === "en"
                ? "Send tailored robots.txt & /llms.txt templates to your inbox."
                : "分数低一键把专属 robots.txt + /llms.txt 修复包发到邮箱。"}
            </p>
          </div>
          <div className="sm:pl-3">
            <div className="font-semibold text-slate-900">
              {locale === "en" ? "3. Sign Up to Write & Distribute" : "第 3 步 · 免费注册写文与多平台分发"}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {locale === "en"
                ? "Create a free account to unlock industry-matched drafting & 9-channel API publishing."
                : "注册后自动匹配品牌行业，支持 0-Token 结构化写文、平台大模型精写与 9 平台联发。"}
            </p>
          </div>
        </div>
        <PublicAuditWidget initialLocale={locale} initialMode="site" />
      </main>
    </div>
  );
}
