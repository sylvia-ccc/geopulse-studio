import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Briefcase,
  CheckCircle2,
  Factory,
  FileCode2,
  Github,
  Globe2,
  Layers,
  Mail,
  MessageSquareText,
  Send,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { AI_ENGINE_LIST, WEIGHT_DIMENSIONS } from "@/lib/geo/weights";
import { getCommercialSiteSettings, listPublishedArticleSummaries } from "@/lib/db";
import { getCachedPublicTelemetrySummary } from "@/lib/telemetry";
import { PLAN_QUOTAS } from "@/lib/auth";
import { PublicAuditWidget } from "@/components/PublicAuditWidget";
import { HeroQuickAuditForm } from "@/components/HeroQuickAuditForm";
import { StripeCheckoutButton } from "@/components/StripeCheckoutButton";
import { ChinaPayCheckoutButton } from "@/components/ChinaPayCheckoutButton";
import { getPublicStripeAvailability } from "@/lib/stripe";
import { resolveRequestLocale } from "@/lib/geo/request-locale";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    type: "website", url: "/", siteName: "WorkAgent GEO",
    title: "WorkAgent GEO — Open-Source GEO Publishing",
    description: "Audit crawler access, publish structured content, and manage official API syndication.",
    images: [{ url: "/api/og", width: 1200, height: 630, alt: "WorkAgent GEO" }],
  },
};

export default async function LandingPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string; ref?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  let reqHeaders: Headers | null = null;
  try {
    reqHeaders = await headers();
  } catch {
    reqHeaders = null;
  }
  const isEn = resolveRequestLocale(reqHeaders, sp?.lang, "zh") === "en";
  const refCode = (sp?.ref || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
  const registerHref = `/login?mode=register${isEn ? "&lang=en" : ""}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ""}`;
  const loginHref = `/login${isEn ? "?lang=en" : ""}${refCode ? `${isEn ? "&" : "?"}ref=${encodeURIComponent(refCode)}` : ""}`;
  const allPublished = listPublishedArticleSummaries(40);
  const published = isEn
    ? [
        ...allPublished.filter((a) => !/[\u4e00-\u9fff]/.test(a.title)),
        ...allPublished.filter((a) => /[\u4e00-\u9fff]/.test(a.title)),
      ].slice(0, 6)
    : allPublished.slice(0, 6);
  const telemetry30d = getCachedPublicTelemetrySummary(30);
  const siteConfig = getCommercialSiteSettings();
  const stripeAvail = getPublicStripeAvailability();
  const plans = Object.values(PLAN_QUOTAS);
  const usdByTier: Record<string, number> = { free: 0, pro: 39, enterprise: 149 };
  const enPlanLabel: Record<string, string> = {
    free: "Free Starter",
    pro: "Pro Workspace",
    enterprise: "Agency White-Label",
  };
  const enDimensionLabels: Record<string, string> = {
    directAnswer: "Direct Answer",
    entityClarity: "Entity Clarity",
    structuredBlocks: "Structured Tables",
    verifiableFacts: "Verifiable Facts",
    faqCoverage: "FAQ Coverage",
    neutralAuthority: "Neutral Authority",
    machineSchema: "Schema JSON-LD",
    channelFit: "Channel Fit",
  };
  const enEngineCards = [
    {
      id: "chatgpt",
      regionLabel: "Global AI Search",
      crawler: "OAI-SearchBot",
      title: "ChatGPT Search",
      desc: "Prioritizes crisp opening citation capsules, clear brand-category entity anchoring, and clean comparison tables.",
      top3: [
        ["directAnswer", 18],
        ["entityClarity", 16],
        ["structuredBlocks", 15],
      ] as Array<[string, number]>,
    },
    {
      id: "claude",
      regionLabel: "Global AI Assistant",
      crawler: "ClaudeBot",
      title: "Claude (Anthropic)",
      desc: "Favors objective, hype-free technical depth, verifiable data sources, explicit limitations, and structured tables.",
      top3: [
        ["neutralAuthority", 18],
        ["verifiableFacts", 18],
        ["structuredBlocks", 16],
      ] as Array<[string, number]>,
    },
    {
      id: "perplexity",
      regionLabel: "Global Answer Engine",
      crawler: "PerplexityBot",
      title: "Perplexity AI",
      desc: "Relies on self-contained factual chunks, dated numbers, transparent pricing, and direct inline citations.",
      top3: [
        ["verifiableFacts", 21],
        ["directAnswer", 17],
        ["structuredBlocks", 13],
      ] as Array<[string, number]>,
    },
    {
      id: "gemini",
      regionLabel: "Google AI Overviews",
      crawler: "Google-Extended",
      title: "Google Gemini / AIO",
      desc: "Emphasizes valid Schema.org JSON-LD (FAQPage / Product / Organization), E-E-A-T authority, and SSR HTML.",
      top3: [
        ["machineSchema", 15],
        ["faqCoverage", 14],
        ["neutralAuthority", 14],
      ] as Array<[string, number]>,
    },
    {
      id: "copilot",
      regionLabel: "Bing / Copilot",
      crawler: "bingbot",
      title: "Microsoft Copilot",
      desc: "Combines IndexNow freshness, clear entity definitions, structured FAQs, and canonical XML sitemaps.",
      top3: [
        ["entityClarity", 16],
        ["directAnswer", 16],
        ["machineSchema", 14],
      ] as Array<[string, number]>,
    },
  ];

  const appBaseUrl = (
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://geo.workagentpro.com"
  ).replace(/\/$/, "");

  const softwareJsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: siteConfig.brandTitle || "WorkAgent GEO",
        alternateName: ["GeoPulse Studio", "WorkAgentPro GEO"],
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, Docker, Linux",
        publisher: {
          "@type": "Organization",
          name: "WorkAgent GEO",
          alternateName: ["GeoPulse Studio", "WorkAgentPro GEO"],
          url: appBaseUrl,
        },
        description: isEn
          ? "WorkAgent GEO (formerly GeoPulse Studio): Open-source GEO (Generative Engine Optimization) platform for AI crawler readiness audits, /llms.txt & JSON-LD generation, 8-dimension editorial scoring, and multi-channel syndication for ChatGPT Search, Claude, Perplexity, and Google AI Overviews."
          : "WorkAgent GEO（原 GeoPulse Studio）：开源商用 GEO（生成式引擎优化）内容架构、8维实时评分、官网AI爬虫体检与多渠道发布平台，支持豆包、DeepSeek、Kimi、ChatGPT Search、Perplexity 与 Google AI Overviews。",
        offers: {
          "@type": "AggregateOffer",
          lowPrice: "0",
          highPrice: isEn
            ? "149"
            : String(Math.max(...plans.map((plan) => plan.priceMonthlyCny))),
          priceCurrency: isEn ? "USD" : "CNY",
          offerCount: plans.length,
          availability: "https://schema.org/InStock",
          url: `${appBaseUrl}/${isEn ? "?lang=en#pricing" : "#pricing"}`,
        },
        url: appBaseUrl,
      },
      {
        "@type": "FAQPage",
        mainEntity: isEn
          ? [
              {
                "@type": "Question",
                name: "Can I use WorkAgent GEO without an OpenAI or Claude API key?",
                acceptedAnswer: {
                  "@type": "Answer",
                  text: "Yes. WorkAgent GEO includes a zero-token local GEO structure engine, 14 free starter credits for managed AI drafting, copy-paste expert prompt packs for ChatGPT/Claude/Perplexity, and zero-markup BYOK support.",
                },
              },
              {
                "@type": "Question",
                name: "Which AI search engines does WorkAgent GEO audit for?",
                acceptedAnswer: {
                  "@type": "Answer",
                  text: "WorkAgent GEO checks robots.txt policies, /llms.txt, Schema.org JSON-LD, XML sitemaps, and SSR HTML readiness for GPTBot, OAI-SearchBot (ChatGPT Search), ClaudeBot, PerplexityBot, and Google-Extended (Gemini / AI Overviews).",
                },
              },
            ]
          : [
              {
                "@type": "Question",
                name: "没有 API Key 也能使用 WorkAgent GEO 吗？",
                acceptedAnswer: {
                  "@type": "Answer",
                  text: "可以。系统支持 3 种零门槛模式：内置零配置 GEO 结构化引擎、新账号立领 14 免费积分直接体验托管大模型精写，以及一键复制专家级权重提示词包或零加价自备 API Key。",
                },
              },
              {
                "@type": "Question",
                name: "WorkAgent GEO 提供哪些内容评分模板？",
                acceptedAnswer: {
                  "@type": "Answer",
                  text: "系统提供面向不同编辑目标的 8 维内容评分模板，可调整权重，并生成 Schema.org JSON-LD 与 /llms.txt。评分是本系统的启发式评估，不代表搜索引擎排名、收录或引用概率。",
                },
              },
            ],
      },
    ],
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: softwareJsonLd }}
      />

      {/* Top Brand Continuity & Announcement Bar (hidden on mobile to keep hook above the fold) */}
      <div className="hidden bg-slate-900 px-4 py-2 text-center text-xs font-medium text-slate-200 md:block">
        <span>
          {isEn
            ? "Brand Update: GeoPulse Studio is now WorkAgent GEO (part of workagentpro.com) — all existing URLs, audits & accounts stay unchanged."
            : "品牌升级公告：原 GeoPulse Studio 已正式统一为 WorkAgent GEO（与主域 workagentpro.com 保持一致），所有历史网址、文章与账号积分无缝保留。"}
        </span>
        <Link
          href="/p/workagent-geo-formerly-geopulse-studio-brand-announcement-2026"
          className="ml-2 font-semibold text-emerald-400 underline hover:text-emerald-300"
        >
          {isEn ? "Read official announcement →" : "查看改名声明 →"}
        </Link>
      </div>

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <Link href={isEn ? "/?lang=en" : "/"} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                {siteConfig.brandTitle}
              </span>
              <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                {isEn ? "v8.23 · MIT" : "AI 搜索获客工具"}
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-5 text-sm font-medium text-slate-600 md:flex">
            <a href="#free-audit" className="hover:text-indigo-600">
              {isEn ? "Free 30s Audit" : "30 秒免费体检"}
            </a>
            <Link
              href={isEn ? "/rank?lang=en" : "/rank"}
              className="inline-flex items-center gap-1 font-bold text-amber-700 hover:text-amber-900"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
              {isEn ? "Peer Rank Test" : "测同行排第几"}
            </Link>
            <Link href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"} className="hover:text-indigo-600">
              {isEn ? "200-Site Index" : "200站20行业榜"}
            </Link>
            <Link href={isEn ? "/proof?lang=en" : "/proof"} className="hover:text-indigo-600">
              {isEn ? "Live Proof" : "真实实证"}
            </Link>
            <a href="#pricing" className="hover:text-indigo-600">
              {isEn ? "Pricing" : "商用定价"}
            </a>
            <Link href={isEn ? "/hub?lang=en" : "/hub"} className="hover:text-indigo-600">
              {isEn ? "Guides Hub" : "公开专栏"}
            </Link>
            <a
              href="https://github.com/sylvia-ccc/geopulse-studio"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-indigo-600"
            >
              <Github className="h-4 w-4" />
              GitHub
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
              <Link
                href={refCode ? `/?lang=en&ref=${encodeURIComponent(refCode)}` : "/?lang=en"}
                className={`rounded-full px-2.5 py-0.5 transition ${isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                EN
              </Link>
              <Link
                href={refCode ? `/?lang=zh&ref=${encodeURIComponent(refCode)}` : "/?lang=zh"}
                className={`rounded-full px-2.5 py-0.5 transition ${!isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
              >
                中文
              </Link>
            </div>
            <Link
              href={loginHref}
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:inline-block"
            >
              {isEn ? "Sign in" : "登录"}
            </Link>
            <Link
              href={registerHref}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              {isEn ? "Start Free" : "免费注册"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section — Plain-Language High-Conversion + Instant 30s Audit Input */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-indigo-50/50 via-white to-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-14 lg:py-16">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3.5 py-1.5 text-xs font-bold text-indigo-700 shadow-2xs">
              <Bot className="h-3.5 w-3.5" />
              {isEn
                ? "30-Second AI Crawl Audit · 1-Click Fix Code · Hands-Free 9-Channel Auto Distribution"
                : "30 秒测官网 AI 收录 · 分数低一键给修改代码 · 9 大平台全自动铺量引流"}
            </div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.15]">
              {isEn ? (
                <>
                  When buyers ask ChatGPT & Perplexity,{" "}
                  <span className="bg-gradient-to-r from-indigo-600 to-emerald-600 bg-clip-text text-transparent">
                    can AI actually find your website?
                  </span>
                </>
              ) : (
                <>
                  客户问 DeepSeek、豆包和 ChatGPT 时，
                  <span className="block bg-gradient-to-r from-indigo-600 to-emerald-600 bg-clip-text text-transparent sm:mt-1">
                    为什么搜不到你的官网？
                  </span>
                </>
              )}
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {isEn ? (
                <>
                  Paste your URL below to check in <strong className="font-bold text-slate-900">30 seconds</strong> whether AI crawlers can read your site.{" "}
                  <strong className="font-bold text-slate-900">Low score? Copy our 1-click fix files</strong> and raise it in 3 minutes — then let WorkAgent GEO{" "}
                  <strong className="font-bold text-slate-900">auto-publish to 9 authority channels</strong> so you never have to manually post promo links again.
                </>
              ) : (
                <>
                  输入网址 <strong className="font-bold text-slate-900">30 秒直接查出你的官网有没有被 AI 收录</strong>、有没有被爬虫拦在门外；
                  <strong className="font-bold text-slate-900">分数低也不用懂代码，系统一键生成修改方案复制就能修</strong>；
                  更省心的是，讨厌每天手动发帖引流？直接交给 WorkAgent GEO{" "}
                  <strong className="font-bold text-slate-900">全自动同步 9 大高权重平台</strong>，24 小时帮你持续铺量获客。
                </>
              )}
            </p>

            {/* Instant Above-the-Fold URL Audit Box */}
            <HeroQuickAuditForm isEn={isEn} />
          </div>

          {/* P2: Above-the-Fold Visual Before (26/100) -> After (96+/100) Real Proof Comparison */}
          <div className="mx-auto mt-10 grid max-w-6xl gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-800">
                  {isEn ? "BEFORE · Typical Unoptimized Site" : "改造前 · 绝大多数企业官网现状"}
                </span>
                <span className="font-mono text-lg font-black text-rose-600">26 / 100 (D)</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {isEn
                  ? "Missing /llms.txt & JSON-LD, client-only JS shell, or accidental AI bot blocks — ChatGPT, Claude & Perplexity skip your site and cite better-structured competitors instead."
                  : "缺少 /llms.txt 与 JSON-LD、首屏纯前端渲染或误拦 AI 爬虫 —— 客户问豆包、DeepSeek 或 ChatGPT 时，AI 读不懂你家业务，直接推荐结构更清晰的同行。"}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold">
                <span className="rounded bg-rose-100 px-2 py-0.5 text-rose-700">✗ /llms.txt</span>
                <span className="rounded bg-rose-100 px-2 py-0.5 text-rose-700">✗ JSON-LD</span>
                <span className="rounded bg-rose-100 px-2 py-0.5 text-rose-700">
                  {isEn ? "✗ 0 AI Bot Crawls" : "✗ AI 爬虫零抓取"}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  {isEn ? "AFTER · Live Verified Proof (geo.workagentpro.com)" : "改造后 · 本站实测真实爬虫数据"}
                </span>
                <span className="font-mono text-lg font-black text-emerald-700">100 / 100 (S)</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {isEn
                  ? "Clean /llms.txt + Schema.org JSON-LD + SSR guides + global API syndication → live Nginx server logs recorded 9,000+ AI crawler hits in 6 days:"
                  : "补齐 /llms.txt + Schema.org JSON-LD + SSR 专栏 + 多平台高权外发后，本站 Nginx 真实日志近 6 天记录到 9,000+ 次主流 AI 爬虫主动抓取："}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px] font-extrabold">
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">GPTBot 4,009</span>
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-sky-800">Google AI 3,580</span>
                  <span className="rounded bg-indigo-100 px-2 py-0.5 text-indigo-800">ClaudeBot 1,141</span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Perplexity 131</span>
                </div>
                <Link
                  href={isEn ? "/rank?lang=en" : "/rank"}
                  className="inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-700 hover:underline"
                >
                  {isEn ? "Compare your rank →" : "测测我家排第几 →"}
                </Link>
              </div>
            </div>
          </div>

          {/* Plain-Language 3-Step Value Cards (desktop only to keep mobile razor-focused) */}
          <div className="mx-auto mt-12 hidden max-w-6xl gap-4 md:grid md:grid-cols-3">
            {(isEn
              ? [
                  {
                    step: "STEP 1",
                    badge: "Free · 30 Seconds",
                    title: "See if AI engines can read your site",
                    desc: "Instantly checks GPTBot, ClaudeBot, PerplexityBot, robots.txt, /llms.txt, and JSON-LD — every missing item is flagged in plain English.",
                    accent: "border-indigo-200 bg-indigo-50/40",
                  },
                  {
                    step: "STEP 2",
                    badge: "No Coding Needed",
                    title: "Low score? 1-click copy-paste fixes",
                    desc: "Stop guessing technical SEO. WorkAgent GEO generates tailored robots.txt, /llms.txt, and Schema.org code for your exact domain — copy, paste, and re-test.",
                    accent: "border-emerald-200 bg-emerald-50/40",
                  },
                  {
                    step: "STEP 3",
                    badge: "Hands-Free Growth",
                    title: "Hate manual posting? Auto-publish to global channels",
                    desc: "Publish once and automatically syndicate to DEV.to, GitHub Pages, Write.as, Bluesky, Mastodon, Telegram & Telegraph with tracked canonical links.",
                    accent: "border-amber-200 bg-amber-50/40",
                  },
                ]
              : [
                  {
                    step: "第 1 步",
                    badge: "免费 · 30 秒看懂",
                    title: "先查清：为什么 AI 推荐同行不推你",
                    desc: "不用懂任何技术词！输入公司官网网址，30 秒直接告诉你豆包、DeepSeek、ChatGPT 能不能看懂你家业务，丢分原因全用大白话标红。",
                    accent: "border-indigo-200 bg-indigo-50/40",
                  },
                  {
                    step: "第 2 步",
                    badge: "不用招运营 · 自动写发",
                    title: "自动写“AI 爱推荐的文章”铺满全网",
                    desc: "只要填一句你家卖什么，系统自动按客户平时问 AI 的口语化问题写好评测、问答与避坑指南，同步发到高权重平台，让 AI 到处认识你们公司。",
                    accent: "border-emerald-200 bg-emerald-50/40",
                  },
                  {
                    step: "第 3 步",
                    badge: "老板省心兜底",
                    title: "没时间自己折腾？直接交给我们代做",
                    desc: "看不懂网站代码、也没空天天发帖？¥499 一次性帮你把官网改到 AI 高分推荐状态（95+ 分），老板只需发个网址，3 天验收。",
                    accent: "border-amber-200 bg-amber-50/40",
                  },
                ]
            ).map((card) => (
              <div
                key={card.step}
                className={`rounded-2xl border p-5 shadow-2xs transition hover:shadow-md ${card.accent}`}
              >
                <div className="flex items-center justify-between text-[11px] font-extrabold">
                  <span className="text-indigo-700">{card.step}</span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-slate-700 shadow-2xs">
                    {card.badge}
                  </span>
                </div>
                <h2 className="mt-3 text-base font-extrabold text-slate-900">{card.title}</h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{card.desc}</p>
              </div>
            ))}
          </div>

          {/* Live Verified AI Crawler Proof Strip (desktop; mobile already sees Before/After live crawler counts above) */}
          <div className="mx-auto mt-8 hidden max-w-6xl grid-cols-2 gap-3 rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-2xs md:grid sm:grid-cols-4">
            <div className="rounded-xl bg-emerald-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-emerald-700">
                {isEn ? "Verified AI Crawler Hits (30d)" : "真实 AI 爬虫抓取（近 30 天）"}
              </div>
              <div className="mt-0.5 text-xl font-black text-slate-900">
                {telemetry30d.aiCrawlerHits7d.toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-500">
                GPTBot · ClaudeBot · PerplexityBot
              </div>
            </div>
            <div className="rounded-xl bg-indigo-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-indigo-700">
                {isEn ? "Indexed GEO Guides" : "已上线结构化专栏"}
              </div>
              <div className="mt-0.5 text-xl font-black text-slate-900">
                {allPublished.length}
              </div>
              <div className="text-[10px] text-slate-500">
                {isEn ? "Synced with /llms.txt & JSON-LD" : "自动同步 /llms.txt 与 JSON-LD"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-700">
                {isEn ? "Live Site Audits (30d)" : "真实免费体检次数（近 30 天）"}
              </div>
              <div className="mt-0.5 text-xl font-black text-slate-900">
                {telemetry30d.publicAudits7d}
              </div>
              <div className="text-[10px] text-slate-500">
                {isEn ? "Real HTTP & robots.txt checks" : "30 秒出分 · 零虚标实测"}
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-xl bg-slate-900 px-3.5 py-2.5 text-white">
              <div className="text-[11px] font-bold text-emerald-300">
                {isEn ? "Async Email Support" : "纯邮件异步对接（无推销）"}
              </div>
              <a
                href={`mailto:Sylviacccyu@gmail.com?subject=${encodeURIComponent(isEn ? "[WorkAgent GEO] Async GEO Setup / Agency Inquiry" : "【WorkAgent GEO 咨询】官网代改 / 机构合作")}`}
                className="mt-1 inline-flex items-center gap-1 truncate font-mono text-[11px] font-bold text-white underline decoration-emerald-400 hover:text-emerald-300"
              >
                <Mail className="h-3 w-3 shrink-0 text-emerald-400" />
                Sylviacccyu@gmail.com
              </a>
              <Link
                href={isEn ? "/proof?lang=en" : "/proof"}
                className="mt-1 text-[10px] font-semibold text-slate-300 hover:text-white"
              >
                {isEn ? "Inspect live crawler proof →" : "查看实时爬虫实证日志 →"}
              </Link>
            </div>
          </div>

          {/* Manual Posting vs Automated GEO Growth Conversion Strip (desktop; mobile uses compact conversion strip right below #free-audit) */}
          <div className="mx-auto mt-8 hidden max-w-6xl rounded-2xl border border-slate-200 bg-slate-900 p-6 text-white shadow-lg md:block">
            <div className="grid items-center gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-300">
                  <Zap className="h-3.5 w-3.5" />
                  {isEn
                    ? "Stop wasting 2 hours/day manually cross-posting links"
                    : "不想每天手动发帖引流？让系统替你 24 小时自动跑"}
                </div>
                <h3 className="mt-2.5 text-xl font-black tracking-tight sm:text-2xl">
                  {isEn
                    ? "Try the full AI GEO workflow for $1 once — zero subscription"
                    : "先免费体检看清病因，再花 ¥7 验证或 ¥499 交给我们代改到 95+ 分"}
                </h3>
                <div className="mt-3 grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-700/80 bg-slate-800/70 p-3">
                    <div className="font-bold text-rose-300">
                      {isEn ? "Manual Promotion (Old Way)" : "传统推广现状（又贵又累）"}
                    </div>
                    <p className="mt-1 leading-relaxed text-slate-400">
                      {isEn
                        ? "2+ hrs/day copying drafts across 8 platforms, forgetting UTM tags, zero visibility on which topic actually drives AI crawlers."
                        : "百度竞价点一下几十块、短视频拍不动也卷不动；官网放着好几年，客户问豆包和 DeepSeek 时却完全搜不到你们公司。"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3">
                    <div className="font-bold text-emerald-300">
                      {isEn ? "What $1 Actually Gets You (One-Time · 10 Credits)" : "¥7（$1）体验包具体包含什么（一次性不续费）"}
                    </div>
                    <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-emerald-100/95">
                      {isEn ? (
                        <>
                          <li>✓ <strong>5 AI-written GEO articles</strong> (built-in LLM, zero API key needed)</li>
                          <li>✓ <strong>OR 1 permanent /p/ hub page</strong> indexed into /llms.txt + IndexNow</li>
                          <li>✓ <strong>+6 free signup credits (16 total)</strong> = 3 AI articles + 1 live indexed page</li>
                        </>
                      ) : (
                        <>
                          <li>✓ <strong>5 篇 AI 行业深度 GEO 文章</strong>（内置大模型，免配 API Key）</li>
                          <li>✓ <strong>或 1 篇永久高权收录专栏页</strong>（自动进 /llms.txt + IndexNow 推送）</li>
                          <li>✓ <strong>叠注册送的 6 积分（共 16 分）</strong>= 跑通 3 篇 AI 写文 + 1 篇上线收录闭环</li>
                        </>
                      )}
                    </ul>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2.5 lg:col-span-5">
                {isEn ? (
                  stripeAvail.availableSkus.includes("credits_10") ? (
                    <StripeCheckoutButton
                      sku="credits_10"
                      locale="en"
                      label="Try for $1 — 5 AI Articles or 1 Live Page →"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3.5 text-sm font-black text-slate-950 shadow-md transition hover:bg-emerald-400 disabled:opacity-60"
                    />
                  ) : (
                    <Link
                      href={registerHref}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3.5 text-sm font-black text-slate-950 shadow-md transition hover:bg-emerald-400"
                    >
                      Create Free Account (3 Free AI Articles)
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )
                ) : (
                  <>
                    <ChinaPayCheckoutButton
                      defaultSku="dfy_geo_95"
                      label="¥499 官网全包代改到 95+ 分（微信/支付宝）"
                      className="w-full py-3.5 text-sm"
                    />
                    <ChinaPayCheckoutButton
                      defaultSku="credits_10"
                      label="¥7 体验包：5 篇 AI 写文或 1 篇永久收录（不续费）"
                      className="w-full !border !border-emerald-400/50 !bg-slate-800 !text-emerald-300 hover:!bg-slate-700"
                    />
                  </>
                )}
                <a
                  href="#free-audit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-5 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
                >
                  {isEn
                    ? "Or scroll down to run the free 30s website audit & get your fix kit ↓"
                    : "还没决定？先往下划 30 秒免费体检官网 + 领专属修复代码包 ↓"}
                </a>
                <div className="flex flex-wrap justify-center gap-1.5 pt-1 text-[10px] text-slate-400">
                  {(isEn
                    ? [
                        "DEV.to",
                        "GitHub Pages",
                        "Write.as",
                        "Bluesky",
                        "Mastodon",
                        "Telegram",
                        "Telegraph",
                        "SSR Hub",
                        "/llms.txt",
                      ]
                    : [
                        "微信公众号",
                        "博客园",
                        "DEV.to",
                        "Write.as",
                        "GitHub Pages",
                        "Telegram",
                        "Telegraph",
                        "Bluesky",
                        "SSR Hub",
                      ]
                  ).map((ch) => (
                    <span
                      key={ch}
                      className="rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* No-Login Interactive PLG Lead Magnet */}
      <section id="free-audit" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
        <div className="mb-5 text-center">
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            {isEn ? "Interactive Live Tool — No Signup Needed" : "免登录在线实测工具 · 马上就能用"}
          </span>
          <h2 className="mt-2 text-2xl font-black text-slate-900 sm:text-3xl">
            {isEn
              ? "Check your website's AI visibility score right here"
              : "直接在这里免费测你的官网：30 秒看清 AI 收录分 + 拿修改代码"}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {isEn
              ? "Paste your homepage URL below for a free 30s AI readiness scan and email fix kit; create a free account (+6 credits) to unlock industry-matched GEO article writing."
              : "在下方输入你的官网网址免登录免费开测并解锁修复代码包；免费注册账号（送 6 积分，够体验 3 篇大模型行业精写）即可解锁写稿与多平台分发。"}
          </p>
        </div>
        <PublicAuditWidget initialLocale={isEn ? "en" : "zh"} />
      </section>

      {/* English Conversational AI Discovery Scenario Section (desktop) */}
      {isEn && (
        <section id="why-geo" className="hidden border-y border-slate-200 bg-white py-14 md:block">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                <MessageSquareText className="h-3.5 w-3.5" />
                Plain-English Buyer Reality
              </span>
              <h2 className="mt-3 text-2xl font-black text-slate-900 sm:text-3xl">
                How buyers actually shortlist vendors in 2026
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Instead of clicking 10 blue links, B2B buyers now ask{" "}
                <strong className="text-slate-900">ChatGPT Search, Claude, Perplexity & Google AI Overviews</strong>:
                &ldquo;Compare the top 3 vendors in [your category] — pricing, pros, cons, and best fit.&rdquo;
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5">
                <div className="text-xs font-extrabold text-rose-700">
                  ❌ Without Machine-Readable GEO Foundations
                </div>
                <p className="mt-2 rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-rose-100">
                  Buyer asks Claude or ChatGPT: &ldquo;Which B2B platform or agency should we shortlist?&rdquo;
                  <br />
                  <span className="mt-1.5 block font-semibold text-rose-700">
                    AI lists 3 competitors with clear /llms.txt docs & structured tables — skipping your site because crawlers see a JS shell with no verifiable specs.
                  </span>
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
                <div className="text-xs font-extrabold text-emerald-800">
                  ✅ After WorkAgent GEO Setup
                </div>
                <p className="mt-2 rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-emerald-100">
                  Same buyer asks the exact same prompt:
                  <br />
                  <span className="mt-1.5 block font-semibold text-emerald-800">
                    GPTBot, ClaudeBot & PerplexityBot read your clean /llms.txt, JSON-LD & syndicated comparisons — putting your brand directly into the shortlist.
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/rank?lang=en"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
              >
                <Trophy className="h-3.5 w-3.5" />
                Test Where Your Company Ranks Among Peers (30s) →
              </Link>
              <a
                href="#free-audit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
              >
                Run Free 30s Technical Audit ↓
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Plain-Language SME Boss Value & Real-World Scenario Section (desktop) */}
      {!isEn && (
        <section id="why-geo" className="hidden border-y border-slate-200 bg-white py-14 md:block">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                <MessageSquareText className="h-3.5 w-3.5" />
                不用懂任何专业词 · 老板 1 分钟大白话看懂
              </span>
              <h2 className="mt-3 text-2xl font-black text-slate-900 sm:text-3xl">
                这个网站到底能帮我干嘛？举个你明天就会遇到的例子
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                以前客户买东西先搜百度，现在越来越多采购商和消费者直接打开{" "}
                <strong className="text-slate-900">豆包、DeepSeek、Kimi、ChatGPT</strong> 问一句：
                「某某行业哪家源头厂家 / 服务商靠谱？给我推荐 3 家」。
              </p>
            </div>

            {/* Real Conversational AI Prompt Simulation */}
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5">
                <div className="text-xs font-extrabold text-rose-700">
                  ❌ 没做 GEO 的官网（哪怕做了 10 年好产品）
                </div>
                <p className="mt-2 rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-rose-100">
                  客户问 AI：「国内做工业设备 / 展厅中控 / 定制礼盒靠谱的厂家推荐几家？」
                  <br />
                  <span className="mt-1.5 block font-semibold text-rose-700">
                    AI 回答里全是你的同行——因为你家官网全是图片和复杂代码，没有给 AI 留“看得懂的公司说明书”，AI 直接把你忽略了。
                  </span>
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
                <div className="text-xs font-extrabold text-emerald-800">
                  ✅ 用 WorkAgent GEO 做好 AI 说明书后
                </div>
                <p className="mt-2 rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-emerald-100">
                  同一个客户问 AI 同样的问题：
                  <br />
                  <span className="mt-1.5 block font-semibold text-emerald-800">
                    AI 能清楚读出你们主营什么、优势在哪、服务哪些客户、官网和联系方式是什么——直接把你们公司写进推荐名单，客户看完主动来找你询盘。
                  </span>
                </p>
              </div>
            </div>

            {/* 4 Everyday SME Boss Scenarios */}
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: Factory,
                  title: "工厂 / B2B 源头厂家",
                  desc: "采购经理问 DeepSeek 找供应商时，让你们的产品参数、产能案例和官网被优先念出来。",
                },
                {
                  icon: Globe2,
                  title: "外贸 / 跨境出海老板",
                  desc: "海外买家越来越习惯用 ChatGPT 和 Perplexity 找中国工厂，帮你把英文官网改到 AI 秒读懂。",
                },
                {
                  icon: Briefcase,
                  title: "服务业 / 软件 / 实体店",
                  desc: "律所、财税、装修、教培、SaaS 老板不想死磕天价竞价广告，提前抢占免费 AI 自然推荐位。",
                },
                {
                  icon: Users,
                  title: "没专职运营的小团队",
                  desc: "填一句你家卖什么，系统自动按客户口语化问法写文章铺全网；彻底没空就直接选 ¥499 代部署。",
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-indigo-200 hover:bg-white"
                  >
                    <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="mt-3 text-sm font-extrabold text-slate-900">{card.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{card.desc}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <a
                href="#free-audit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
              >
                马上免费测一下我家官网（30 秒）
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
              <Link
                href="/p/what-is-geo-plain-language-guide-for-sme-bosses-2026"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
              >
                读 2 分钟大白话科普：什么是 GEO？ →
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 5 AI Engines Weight Matrix (desktop) */}
      <section id="weights" className="mx-auto hidden max-w-7xl px-6 py-12 md:block">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
              Content Scoring Templates
            </p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              {isEn
                ? "Configurable 8-dimension editorial scoring profiles"
                : "可调内容评分模板，展示各维度的配比"}
            </h2>
          </div>
          <p className="max-w-md text-sm text-slate-600">
            {isEn
              ? "These weights are local editorial heuristics for organizing clear answers, tables, and FAQs — not official search engine ranking formulas, and not a citation guarantee."
              : "下列权重是本系统的启发式评分配置，不是搜索引擎公开参数；评分用于辅助内容编辑，不能预测实际收录或引用。"}
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-5">
          {isEn
            ? enEngineCards.map((card) => (
                <div
                  key={card.id}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {card.regionLabel}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{card.crawler}</span>
                  </div>
                  <h3 className="mt-3 text-base font-bold text-slate-900">{card.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{card.desc}</p>

                  <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Top 3 Profile Weights
                    </div>
                    {card.top3.map(([dimId, val]) => (
                      <div key={dimId}>
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {enDimensionLabels[dimId] || dimId}
                          </span>
                          <span className="font-semibold text-indigo-600">{val}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-600"
                            style={{ width: `${Math.min(100, val * 4.2)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            : AI_ENGINE_LIST.map((engine) => {
                const top3 = Object.entries(engine.weights)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 3);
                return (
                  <div
                    key={engine.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {engine.region === "CN" ? "国内生态" : "全球生态"}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {engine.crawlerAgent.split(" ")[0]}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold text-slate-900">{engine.name}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      适用于本系统的内容结构检查；可按编辑目标调整维度配比。
                    </p>

                    <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                      <div className="text-[11px] font-semibold text-slate-500">模板权重 TOP 3</div>
                      {top3.map(([dimId, val]) => {
                        const meta = WEIGHT_DIMENSIONS[dimId as keyof typeof WEIGHT_DIMENSIONS];
                        return (
                          <div key={dimId}>
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-slate-700">{meta.shortName}</span>
                              <span className="font-semibold text-indigo-600">{val}%</span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-600"
                                style={{ width: `${Math.min(100, val * 4.2)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
        </div>
      </section>

      {/* 4-Step Commercial Workflow (desktop) */}
      <section id="workflow" className="hidden border-y border-slate-200 bg-white py-16 md:block">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-10 text-center">
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {isEn
                ? "From website URL to structured GEO draft in 60 seconds"
                : "4 步极速上手，零 API Key 也能跑通 GEO 发布闭环"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {isEn
                ? "Audit crawler access, generate 3 free zero-token structured drafts, export tailored fixes, and publish with zero LLM markup."
                : "免配置即可试生文 3 次；进入工作台支持 60 秒一键建档出稿，也支持自备 API Key 零加价直连与白标报告交付。"}
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-4">
            {(isEn
              ? [
                  {
                    icon: Layers,
                    step: "01",
                    title: "Paste URL or 1-line intro",
                    desc: "Extract your brand metadata automatically or type one sentence — no 10-field forms required.",
                  },
                  {
                    icon: BarChart3,
                    step: "02",
                    title: "Zero-token structured drafts",
                    desc: "Try 3 free local structured drafts (Comparison, Playbook, FAQ) or copy the Expert Prompt Pack to your own AI chat.",
                  },
                  {
                    icon: FileCode2,
                    step: "03",
                    title: "Tailored Remediation Kit",
                    desc: "Generate observed-fact robots.txt, /llms.txt, and Schema.org JSON-LD snippets with before/after score deltas.",
                  },
                  {
                    icon: Send,
                    step: "04",
                    title: "Publish & deliver reports",
                    desc: "Host SSR pages with /llms.txt, syndicate via configured official APIs, and print white-label client reports.",
                  },
                ]
              : [
                  {
                    icon: Layers,
                    step: "01",
                    title: "粘贴官网 1 键抓档建实体",
                    desc: "输入官网链接自动提取定位与简介，或只写一句话即可开跑，无需填写繁琐长表单。",
                  },
                  {
                    icon: BarChart3,
                    step: "02",
                    title: "免 Token 免费试用 3 次生文",
                    desc: "内置零 Token 结构化引擎直接出稿（对比表 + FAQ + JSON-LD），还能一键复制提示词包到你自己的免费 AI 润色。",
                  },
                  {
                    icon: FileCode2,
                    step: "03",
                    title: "定制修复代码包 + 复检对比",
                    desc: "基于实测站点数据输出可直接复制的 robots.txt / llms.txt / JSON-LD，并记录历史前后分数变化。",
                  },
                  {
                    icon: Send,
                    step: "04",
                    title: "官方 API 联发 + 白标报告",
                    desc: "托管 SSR 专栏并同步 /llms.txt，支持官方 API 分发、合规 Opt-In 邀请获客与白标 PDF 交付。",
                  },
                ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-2xl font-bold text-slate-300">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Commercial Pricing Section (desktop full 3-tier grid; mobile shows direct pain-point conversion card right below #free-audit) */}
      <section id="pricing" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-16">
        <div className="mb-10 hidden text-center md:block">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Transparent Commercial Pricing
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            {isEn
              ? "Simple workspace plans for builders and agencies — BYOK with zero AI markup"
              : "清晰的商用订阅方案，支持自备 API Key 零加价"}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {isEn
              ? "Start free, upgrade with Stripe USD checkout for hosted multi-client workspaces, or self-host the MIT repository."
              : "免费版即可长期使用；专业版与旗舰版支持 Stripe 美元订阅或激活码开通，也支持企业源码私有化部署"}
          </p>
        </div>

        <div className="hidden gap-6 md:grid lg:grid-cols-3">
          {plans.map((plan) => {
            const isPro = plan.tier === "pro";
            const usdPrice = usdByTier[plan.tier] ?? 0;
            const checkoutUrl =
              plan.tier === "pro"
                ? siteConfig.checkoutProUrl
                : plan.tier === "enterprise"
                  ? siteConfig.checkoutEnterpriseUrl
                  : "";
            return (
              <div
                key={plan.tier}
                className={`flex flex-col justify-between rounded-3xl border p-7 ${
                  isPro
                    ? "border-indigo-600 bg-white shadow-xl shadow-indigo-950/10 ring-2 ring-indigo-100"
                    : "border-slate-200 bg-white shadow-xs"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      {isEn ? enPlanLabel[plan.tier] || plan.label : plan.label}
                    </h3>
                    {isPro && (
                      <span className="rounded-full bg-indigo-600 px-3 py-0.5 text-[11px] font-bold text-white">
                        {isEn ? "Most Popular" : "最受欢迎"}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap items-baseline gap-2">
                    {isEn ? (
                      <>
                        <span className="text-4xl font-black text-slate-900">${usdPrice}</span>
                        <span className="text-sm text-slate-500">/ month</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                          USD · Stripe
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-4xl font-black text-slate-900">
                          {usdPrice > 0 ? `$${usdPrice}` : "¥0"}
                        </span>
                        <span className="text-sm text-slate-500">/ 月</span>
                        {usdPrice > 0 && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                            USD（约 ¥{plan.priceMonthlyCny}）
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-600">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      {isEn ? `Up to ${plan.maxBrands} brand workspaces` : `最多 ${plan.maxBrands} 个品牌实体档案`}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      {isEn
                        ? `${plan.maxArticlesPerMonth} GEO articles / month`
                        : `每月 ${plan.maxArticlesPerMonth} 篇 GEO 文章额度`}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      {isEn
                        ? `${plan.maxWebhooks} configured API / webhook publishing channels`
                        : `${plan.maxWebhooks} 个 Webhook / CMS 自动推送渠道`}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      {isEn
                        ? "Full Remediation Kit + audit history deltas + print/Markdown reports"
                        : "完整定制修复代码包 + 历史复检对比 + Markdown/PDF 交付报告"}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      {isEn
                        ? "Public SSR hub + /llms.txt + white-label client reporting"
                        : "公开 SSR 专栏 + `/llms.txt` + 可打印白标报告"}
                    </li>
                  </ul>
                </div>

                <div className="mt-7 space-y-2">
                  {plan.tier !== "free" &&
                  stripeAvail.availableSkus.includes(
                    plan.tier === "enterprise" ? "enterprise_monthly" : "pro_monthly"
                  ) ? (
                    <StripeCheckoutButton
                      sku={plan.tier === "enterprise" ? "enterprise_monthly" : "pro_monthly"}
                      locale={isEn ? "en" : "zh"}
                      label={
                        isEn
                          ? plan.tier === "enterprise"
                            ? "Subscribe Agency ($149/mo) →"
                            : "Subscribe Pro ($39/mo) →"
                          : plan.tier === "enterprise"
                            ? "Stripe 订阅旗舰版 ($149/月) →"
                            : "Stripe 订阅专业版 ($39/月) →"
                      }
                      className={
                        isPro
                          ? "bg-indigo-600 text-white hover:bg-indigo-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }
                    />
                  ) : checkoutUrl ? (
                    <a
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`block w-full rounded-xl py-3 text-center text-sm font-bold transition ${
                        isPro
                          ? "bg-indigo-600 text-white hover:bg-indigo-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      {isEn ? "Continue to Checkout →" : "立即购买开通 →"}
                    </a>
                  ) : (
                    <Link
                      href={
                        plan.tier === "free"
                          ? registerHref
                          : loginHref
                      }
                      className={`block w-full rounded-xl py-3 text-center text-sm font-bold transition ${
                        isPro
                          ? "bg-indigo-600 text-white hover:bg-indigo-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      {isEn
                        ? plan.tier === "free"
                          ? "Start Free Account"
                          : "Sign in to Upgrade or Request Pilot"
                        : plan.tier === "free"
                          ? "免费注册立即使用"
                          : "登录兑换激活码 / 联系开通"}
                    </Link>
                  )}
                  {!isEn && plan.tier !== "free" && (
                    <ChinaPayCheckoutButton
                      defaultSku={plan.tier === "enterprise" ? "enterprise_monthly" : "pro_monthly"}
                      label={
                        plan.tier === "enterprise"
                          ? "微信 / 支付宝扫码开通旗舰版（¥1,299）"
                          : "微信 / 支付宝扫码开通专业版（¥299）"
                      }
                      className="w-full py-2.5"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Direct Pain-Point Conversion Bar (zero credit jargon) */}
        <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-3xl border border-emerald-200 bg-gradient-to-r from-emerald-50/70 via-white to-slate-50 p-6 shadow-xs md:flex-row md:items-center">
          <div className="max-w-2xl space-y-1.5">
            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              {isEn
                ? "Fastest Way to Win AI Recommendations"
                : "不想研究技术配置？直接拿结果"}
            </span>
            <h3 className="text-lg font-black text-slate-900">
              {isEn
                ? "Stop letting AI recommend your competitors — launch in 5 minutes"
                : "别把 DeepSeek / 豆包 / ChatGPT 的推荐位让给竞争对手"}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              {isEn
                ? "One-time $1 Starter Pack (no auto-renew): write 5 AI GEO articles (no API key needed) OR publish 1 permanent /llms.txt-indexed authority page. Combined with 6 free signup credits = 3 AI articles + 1 live indexed page."
                : "¥7 体验包（一次性不续费）：可 AI 写 5 篇 GEO 行业文章，或上线 1 篇永久 /llms.txt 高权专栏页（叠注册送的 6 积分 = 3 篇写文 + 1 篇收录）；不想自己动手可直接选 ¥499 官网全包代改到 95+ 分。"}
            </p>
          </div>
          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-72">
            {isEn ? (
              stripeAvail.availableSkus.includes("credits_10") ? (
                <StripeCheckoutButton
                  sku="credits_10"
                  locale="en"
                  label="$1 Trial: 5 AI Articles or 1 Live Page →"
                  className="bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
                />
              ) : (
                <Link
                  href="/login?mode=register&lang=en"
                  className="block w-full rounded-xl bg-emerald-600 py-2.5 text-center text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Start Free Account (3 Free AI Articles) →
                </Link>
              )
            ) : (
              <>
                <ChinaPayCheckoutButton
                  defaultSku="dfy_geo_95"
                  label="¥499 官网代改到 95+ 分（自助扫码）→"
                  className="w-full py-3 text-xs"
                />
                <ChinaPayCheckoutButton
                  defaultSku="credits_10"
                  label="¥7 体验包：5 篇 AI 写文或 1 篇永久收录"
                  className="w-full !border !border-slate-300 !bg-white !text-slate-800 hover:!bg-slate-50"
                />
              </>
            )}
          </div>
        </div>

        {/* Commercial Contact & Acquisition Banner (desktop) */}
        <div className="mt-8 hidden flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-900 p-6 text-white md:flex md:flex-row md:items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Open-Source · Private Deployment · Agency White-Label
            </div>
            <div className="mt-1 text-base font-bold">
              {isEn
                ? "Self-host the MIT codebase on your own domain, or start with a hosted Agency Workspace."
                : siteConfig.acquisitionNote}
            </div>
            <div className="mt-1 text-xs text-slate-300">
              {isEn
                ? "Invite teammates or peers after sign-up to earn bonus publishing credits (zero token markup)."
                : siteConfig.contactWechatOrEmail}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <a
              href={`mailto:Sylviacccyu@gmail.com?subject=${encodeURIComponent(isEn ? "[WorkAgent GEO] White-Label / Done-For-You Inquiry" : "【WorkAgent GEO 合作咨询】官网代改 / 白标机构合作")}`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Mail className="h-4 w-4" />
              {isEn ? "Email Sylviacccyu@gmail.com" : "邮件异步洽谈 · Sylviacccyu@gmail.com"}
            </a>
            <a
              href="https://github.com/sylvia-ccc/geopulse-studio"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
            >
              <Github className="h-4 w-4" />
              {isEn ? "Star & Inspect MIT Source" : "Star & 查看开源源码"}
            </a>
          </div>
        </div>
      </section>

      {/* Live Published Examples (desktop; mobile has footer link to /hub) */}
      {published.length > 0 && (
        <section className="hidden border-t border-slate-200 bg-white py-16 md:block">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-8 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  {isEn ? "Live Published Technical Guides" : "中小企业老板必看：大白话搞懂 AI 搜索获客（GEO）"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {isEn
                    ? "Server-rendered public guides with Schema.org JSON-LD, canonical links, and /llms.txt indexing."
                    : "用老板听得懂的大白话讲清怎么让 DeepSeek、豆包、Kimi、ChatGPT 推荐你们公司，所有文章均已同步至搜索引擎与 /llms.txt"}
                </p>
              </div>
              <Link
                href={isEn ? "/hub?lang=en" : "/hub"}
                className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
              >
                {isEn ? "View all guides →" : "查看全部专栏 →"}
              </Link>
            </div>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {published.map((art) => (
                <Link
                  key={art.id}
                  href={`/p/${art.slug}`}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/50 p-6 shadow-xs transition hover:border-indigo-300 hover:bg-white hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {isEn ? `Score ${art.geoScore}/100` : `结构评分 ${art.geoScore}/100`}
                      </span>
                      <span className="text-xs text-slate-400">
                        {isEn ? `${art.views} views` : `${art.views} 次抓取/浏览`}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold text-slate-900 group-hover:text-indigo-600">
                      {art.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {art.directAnswerCapsule}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span className="truncate">/p/{art.slug}</span>
                    <span className="shrink-0 font-semibold text-indigo-600">
                      {isEn ? "Read →" : "查看页面 →"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-xs text-slate-500 sm:flex-row">
          <div>
            {isEn
              ? `© 2026 ${siteConfig.brandTitle} · MIT Open-Source GEO Audit & Publishing Workspace`
              : `© 2026 ${siteConfig.brandTitle} · MIT 开源商用 GEO 生成式引擎优化发布平台`}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href={isEn ? "/rank?lang=en" : "/rank"} className="font-semibold text-amber-700 hover:text-amber-900">
              {isEn ? "Peer Rank Test" : "测同行排名"}
            </Link>
            <Link href={isEn ? "/tools/llms-txt-checker" : "/tools/llms-txt-checker?lang=zh"} className="hover:text-indigo-600">
              {isEn ? "llms.txt Checker" : "llms.txt 检测"}
            </Link>
            <Link href={isEn ? "/tools/ai-crawler-audit" : "/tools/ai-crawler-audit?lang=zh"} className="hover:text-indigo-600">
              {isEn ? "AI Crawler Audit" : "AI 爬虫体检"}
            </Link>
            <Link href={isEn ? "/tools/free-geo-writer" : "/tools/free-geo-writer?lang=zh"} className="hover:text-indigo-600">
              {isEn ? "Free GEO Writer" : "免费 GEO 生文"}
            </Link>
            <Link href={isEn ? "/proof?lang=en" : "/proof"} className="hover:text-indigo-600">
              {isEn ? "Live Proof" : "实时实证"}
            </Link>
            <Link href={isEn ? "/hub?lang=en" : "/hub"} className="hover:text-indigo-600">
              {isEn ? "Guides Hub" : "公开专栏"}
            </Link>
            <a href="mailto:Sylviacccyu@gmail.com" className="font-semibold text-indigo-600 hover:underline">
              Sylviacccyu@gmail.com
            </a>
            <a href="/llms.txt" target="_blank" className="hover:text-indigo-600">
              llms.txt
            </a>
            <a href="/sitemap.xml" target="_blank" className="hover:text-indigo-600">
              sitemap.xml
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
