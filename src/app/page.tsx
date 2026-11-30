import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  FileCode2,
  Github,
  Globe2,
  Layers,
  Send,
  Sparkles,
  Zap,
} from "lucide-react";
import { AI_ENGINE_LIST, WEIGHT_DIMENSIONS } from "@/lib/geo/weights";
import { getCommercialSiteSettings, listPublishedArticles } from "@/lib/db";
import { PLAN_QUOTAS } from "@/lib/auth";
import { PublicAuditWidget } from "@/components/PublicAuditWidget";
import { StripeCheckoutButton } from "@/components/StripeCheckoutButton";
import { getPublicStripeAvailability } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    type: "website", url: "/", siteName: "GeoPulse Studio",
    title: "GeoPulse Studio — Open-Source GEO Publishing",
    description: "Audit crawler access, publish structured content, and manage official API syndication.",
    images: [{ url: "/api/og", width: 1200, height: 630, alt: "GeoPulse Studio" }],
  },
};

export default async function LandingPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string; ref?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const isEn = sp?.lang === "en";
  const refCode = (sp?.ref || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);
  const registerHref = `/login?mode=register${isEn ? "&lang=en" : ""}${refCode ? `&ref=${encodeURIComponent(refCode)}` : ""}`;
  const loginHref = `/login${isEn ? "?lang=en" : ""}${refCode ? `${isEn ? "&" : "?"}ref=${encodeURIComponent(refCode)}` : ""}`;
  const published = listPublishedArticles().slice(0, 6);
  const siteConfig = getCommercialSiteSettings();
  const stripeAvail = getPublicStripeAvailability();
  const plans = Object.values(PLAN_QUOTAS);
  const usdByTier: Record<string, number> = { free: 0, pro: 39, enterprise: 149 };
  const enPlanLabel: Record<string, string> = {
    free: "Free Starter",
    pro: "Pro Workspace",
    enterprise: "Agency White-Label",
  };

  const softwareJsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: siteConfig.brandTitle || "GeoPulse Studio",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, Docker, Linux",
        description:
          "开源商用 GEO（生成式引擎优化）内容架构、8维实时评分、官网AI爬虫体检与多渠道发布平台，支持豆包、DeepSeek、Kimi、ChatGPT Search、Perplexity 与 Google AI Overviews。",
        offers: {
          "@type": "AggregateOffer",
          lowPrice: "0",
          highPrice: String(Math.max(...plans.map((plan) => plan.priceMonthlyCny))),
          priceCurrency: "CNY",
        },
        url: process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://geo.workagentpro.com",
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "没有 API Key 也能使用 GeoPulse Studio 吗？",
            acceptedAnswer: {
              "@type": "Answer",
              text: "可以。系统支持 3 种零门槛模式：内置零配置 GEO 结构化引擎、一键复制专家级权重提示词包（直接粘贴到自己的 DeepSeek/豆包/ChatGPT 网页版后回填解析），以及一键接入 10 大国内外大模型（含智谱 GLM、硅基流动、Gemini 免费额度）。",
            },
          },
          {
            "@type": "Question",
            name: "GeoPulse Studio 提供哪些内容评分模板？",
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

      {/* Top Commercial Announcement Bar */}
      {siteConfig.announcement && (
        <div className="bg-slate-900 px-4 py-2 text-center text-xs font-medium text-slate-200">
          <span>
            {isEn
              ? "GeoPulse Studio v5.5: Free AI crawler audit, 3 free zero-token GEO drafts, live dogfooding proof, and X/Telegram distribution."
              : siteConfig.announcement}
          </span>
          <Link
            href={isEn ? "/audit?lang=en&mode=article" : "/audit?mode=article"}
            className="ml-2 font-bold text-emerald-400 underline hover:text-emerald-300"
          >
            {isEn ? "Try free now →" : "免费体验 →"}
          </Link>
        </div>
      )}

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href={isEn ? "/?lang=en" : "/"} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                {siteConfig.brandTitle}
              </span>
              <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                v5.8 · MIT
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-5 text-sm font-medium text-slate-600 md:flex">
            <a href="#free-audit" className="hover:text-indigo-600">
              {isEn ? "Free Audit & 3x Trial" : "免费体检 & 3次试生文"}
            </a>
            <Link href={isEn ? "/benchmarks" : "/benchmarks?lang=zh"} className="hover:text-indigo-600">
              {isEn ? "30-Site Benchmark" : "30站实测榜"}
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
                href={refCode ? `/?ref=${encodeURIComponent(refCode)}` : "/"}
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

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/70 px-3.5 py-1.5 text-xs font-semibold text-indigo-700">
              <Bot className="h-3.5 w-3.5" />
              {isEn
                ? "Open-Source Technical GEO Audit, Editorial & Agency Reporting Workspace"
                : "开源 GEO 内容创作、发布与体检平台"}
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.15]">
              {isEn ? (
                <>
                  Audit crawler readiness, generate{" "}
                  <span className="bg-gradient-to-r from-indigo-600 to-emerald-600 bg-clip-text text-transparent">
                    tailored fixes
                  </span>
                  , and deliver agency reports
                </>
              ) : (
                <>
                  输入品牌与产品，按
                  <span className="bg-gradient-to-r from-indigo-600 to-emerald-600 bg-clip-text text-transparent">
                    {" "}内容结构评分{" "}
                  </span>
                  创建并发布 GEO 文章
                </>
              )}
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              {isEn ? (
                <>
                  Built for SEO/GEO agencies, B2B SaaS teams, and indie builders: inspect{" "}
                  <strong className="font-semibold text-slate-800">
                    robots.txt crawler policies, /llms.txt, initial HTML, and Schema.org JSON-LD
                  </strong>
                  , export tailored remediation playbooks, track before/after audit snapshots, and publish through configured official platform APIs.
                </>
              ) : (
                <>
                  面向中小企业、独立开发者与代运营机构：覆盖{" "}
                  <strong className="font-semibold text-slate-800">
                    豆包/元宝、DeepSeek/Kimi、ChatGPT Search、Perplexity 与 Google AI Overviews
                  </strong>
                  。支持 10 大模型一键接入、零 API Key 专家提示词包、实时 8 维评分修复、JSON-LD + `/llms.txt` 托管与多渠道分发。
                </>
              )}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                href={isEn ? "/audit?lang=en" : "/audit"}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-700"
              >
                <Zap className="h-4 w-4" />
                {isEn ? "Run Free English Audit" : "免费体验 GEO 诊断"}
              </Link>
              <a
                href="#pricing"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Globe2 className="h-4 w-4" />
                {isEn ? "View USD Agency Plans" : "查看商用方案与体检"}
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {isEn
                  ? "Official API adapters: DEV.to · Bluesky · GitHub Pages · Qiita · Telegraph · Ghost · WordPress"
                  : "官方 API 一键联发：DEV.to · Bluesky · GitHub Pages · Qiita · Telegraph · Ghost · WP"}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {isEn
                  ? "Tailored Remediation Kit + before/after audit snapshots + white-label printable reports"
                  : "10 大模型 BYOK 加密直连 + 零 API Key 专家提示词包"}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {isEn
                  ? "MIT open-source & self-hostable with Docker + SQLite"
                  : "MIT 开源可白标私有化 · 支持代运营机构定制与整站商业合作"}
              </span>
            </div>
          </div>

          {/* Global Official Auto-API Distribution Strip */}
          <div className="mx-auto mt-10 max-w-5xl rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700">
                可配置的官方 API 发布渠道（需授权账户；可用功能取决于平台）：
              </span>
              <Link href="/login" className="font-bold text-indigo-600 hover:underline">
                进入托管代发市场体验一键联发 →
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                "🌍 GeoPulse SSR Hub (/llms.txt)",
                "DEV.to Official REST API",
                "Bluesky AT Protocol API",
                "GitHub Repository API / Pages",
                "Qiita Official API v2",
                "Telegraph API",
                "🇺🇸🇪🇺 Ghost Admin JWT",
                "🌍 WordPress REST & Webhook",
              ].map((ch) => (
                <span
                  key={ch}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* No-Login Interactive PLG Lead Magnet */}
      <section id="free-audit" className="mx-auto max-w-5xl px-6 py-14">
        <PublicAuditWidget initialLocale={isEn ? "en" : "zh"} />
      </section>

      {/* 5 AI Engines Weight Matrix */}
      <section id="weights" className="mx-auto max-w-7xl px-6 py-12">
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
          {AI_ENGINE_LIST.map((engine) => {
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
                    {isEn
                      ? engine.region === "CN"
                        ? "CN Ecosystem"
                        : "Global"
                      : engine.region === "CN"
                        ? "国内生态"
                        : "全球生态"}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {engine.crawlerAgent.split(" ")[0]}
                  </span>
                </div>
                <h3 className="mt-3 text-base font-bold text-slate-900">
                  {isEn ? engine.shortName : engine.name}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {isEn
                    ? "Heuristic structure profile; adjust dimension weights to match your editorial checklist."
                    : "适用于本系统的内容结构检查；可按编辑目标调整维度配比。"}
                </p>

                <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    {isEn ? "Top 3 Profile Weights" : "模板权重 TOP 3"}
                  </div>
                  {top3.map(([dimId, val]) => {
                    const meta = WEIGHT_DIMENSIONS[dimId as keyof typeof WEIGHT_DIMENSIONS];
                    return (
                      <div key={dimId}>
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {isEn ? dimId : meta.shortName}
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
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4-Step Commercial Workflow */}
      <section id="workflow" className="border-y border-slate-200 bg-white py-16">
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

      {/* Commercial Pricing Section */}
      <section id="pricing" className="mx-auto max-w-7xl px-6 py-16">
        <div className="mb-10 text-center">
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

        <div className="grid gap-6 lg:grid-cols-3">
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

                <div className="mt-7">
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
                      href="/login"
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
                </div>
              </div>
            );
          })}
        </div>

        {/* $1 New-User Starter Pack (Limit 1 per Account) */}
        {stripeAvail.availableSkus.includes("credits_10") && (
          <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border-2 border-emerald-400/70 bg-gradient-to-r from-emerald-50 via-white to-indigo-50 p-6 shadow-xs md:flex-row md:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
                {isEn ? "New Account Offer · Limit 1 per Account" : "新用户专属 · 每账号限购 1 次"}
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <h3 className="text-lg font-black text-slate-900">
                  {isEn
                    ? "$1 Starter Trial Pack — 10 Publishing Credits"
                    : "$1 新手体验包 — 10 积分一次性充值"}
                </h3>
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                  $1 USD · {isEn ? "One-time" : "限购 1 次"}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {isEn
                  ? "Experience live official-API multi-channel syndication and instant Stripe credit fulfillment for just $1 before upgrading to Pro or larger credit packs."
                  : "仅需 $1 即可实测全链路多渠道官方 API 自动分发与 Stripe 实时到账（登录免费账号后可领 1 次），满意后再升级 Pro 或更大积分包。"}
              </p>
            </div>
            <div className="w-full shrink-0 md:w-64">
              <StripeCheckoutButton
                sku="credits_10"
                locale={isEn ? "en" : "zh"}
                label={
                  isEn
                    ? "Claim $1 Starter Pack (+10 Credits) →"
                    : "领取 $1 新手体验包 (+10 积分) →"
                }
                className="bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
              />
            </div>
          </div>
        )}

        {/* Commercial Contact & Acquisition Banner */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-900 p-6 text-white md:flex-row md:items-center">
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
          <a
            href="https://github.com/sylvia-ccc/geopulse-studio"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
          >
            <Github className="h-4 w-4" />
            {isEn ? "Star & Inspect MIT Source" : "Star & 查看开源源码"}
          </a>
        </div>
      </section>

      {/* Live Published Examples */}
      {published.length > 0 && (
        <section className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-8 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  {isEn ? "Live Published Technical Guides" : "实时公开 GEO 托管样板文章"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {isEn
                    ? "Server-rendered public guides with Schema.org JSON-LD, canonical links, and /llms.txt indexing."
                    : "以下页面由本系统 SSR 直出，已嵌入完整 Schema.org JSON-LD 并同步至 /llms.txt"}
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
