import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Sparkles } from "lucide-react";
import { PublicAuditWidget } from "@/components/PublicAuditWidget";
import { AUDIT_COPY, getAuditLocale } from "@/lib/geo/audit-localization";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const params = await context.searchParams;
  const locale = getAuditLocale(params?.lang);
  const copy = AUDIT_COPY[locale];
  const canonical = locale === "en" ? "/audit?lang=en" : "/audit";
  return {
    title: `${copy.pageTitle} — GeoPulse Studio`,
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
  const locale = getAuditLocale(params?.lang);
  const copy = AUDIT_COPY[locale];

  return (
    <div lang={locale} className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            {copy.home}
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {copy.login}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 grid gap-2.5 rounded-2xl border border-indigo-100 bg-white p-4 text-xs shadow-2xs sm:grid-cols-3">
          <div className="rounded-xl bg-indigo-50/60 p-3">
            <div className="font-extrabold text-indigo-800">
              {locale === "en" ? "Step 1 · 30s Live Scan (Free)" : "第 1 步 · 30 秒免费体检（0 注册）"}
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              {locale === "en"
                ? "Enter your domain to inspect 6 AI bots, /llms.txt, JSON-LD & SSR HTML."
                : "输入官网网址，实测 6 大 AI 爬虫放行、/llms.txt、JSON-LD 与首屏文本。"}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/60 p-3">
            <div className="font-extrabold text-emerald-800">
              {locale === "en" ? "Step 2 · Copy or Email Fix Kit" : "第 2 步 · 领专属修复代码包"}
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              {locale === "en"
                ? "Get tailored copy-paste robots.txt & /llms.txt fixes delivered to your inbox."
                : "分数低不用懂代码，一键把专属 robots.txt + /llms.txt 修复包秒发邮箱照贴。"}
            </p>
          </div>
          <div className="rounded-xl bg-amber-50/60 p-3">
            <div className="font-extrabold text-amber-800">
              {locale === "en" ? "Step 3 · Zero-Token Draft & Blast" : "第 3 步 · 0 Token 写文与多平台分发"}
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              {locale === "en"
                ? "Generate 3 free zero-token GEO drafts or syndicate across 9 channels from $1."
                : "免 Token 试写 3 篇精准 GEO 文章，或用 $1 新手包体验 9 平台官方 API 联发。"}
            </p>
          </div>
        </div>
        <PublicAuditWidget initialLocale={locale} initialMode="site" />
      </main>
    </div>
  );
}
