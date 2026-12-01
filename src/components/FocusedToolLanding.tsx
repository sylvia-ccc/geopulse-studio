import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Sparkles } from "lucide-react";
import { PublicAuditWidget } from "@/components/PublicAuditWidget";

export interface FocusedToolFaq {
  qEn: string;
  aEn: string;
  qZh: string;
  aZh: string;
}

export interface FocusedToolLandingProps {
  slug: string;
  locale: "en" | "zh";
  initialMode: "site" | "content" | "article";
  badgeEn: string;
  badgeZh: string;
  h1En: string;
  h1Zh: string;
  leadEn: string;
  leadZh: string;
  highlightsEn: string[];
  highlightsZh: string[];
  faqs: FocusedToolFaq[];
  relatedGuideSlug: string;
  relatedGuideTitleEn: string;
  relatedGuideTitleZh: string;
}

export function FocusedToolLanding(props: FocusedToolLandingProps) {
  const isEn = props.locale === "en";
  const baseUrl = (process.env.APP_URL || "https://geo.workagentpro.com").replace(/\/$/, "");
  const pageUrl = `${baseUrl}/tools/${props.slug}${isEn ? "" : "?lang=zh"}`;

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: isEn ? props.h1En : props.h1Zh,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web",
        url: pageUrl,
        description: isEn ? props.leadEn : props.leadZh,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        publisher: {
          "@type": "Organization",
          name: "WorkAgent GEO",
          url: baseUrl,
        },
      },
      {
        "@type": "FAQPage",
        mainEntity: props.faqs.map((f) => ({
          "@type": "Question",
          name: isEn ? f.qEn : f.qZh,
          acceptedAnswer: {
            "@type": "Answer",
            text: isEn ? f.aEn : f.aZh,
          },
        })),
      },
    ],
  });

  const siblingTools = [
    {
      slug: "llms-txt-checker",
      labelEn: "Free llms.txt Checker & Generator",
      labelZh: "免费 llms.txt 检测与生成",
    },
    {
      slug: "ai-crawler-audit",
      labelEn: "AI Crawler Audit (GPTBot / PerplexityBot)",
      labelZh: "AI 爬虫权限体检 (GPTBot / ClaudeBot)",
    },
    {
      slug: "free-geo-writer",
      labelEn: "3 Free Zero-Token GEO Drafts",
      labelZh: "免费 3 次零 Token GEO 生文",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3 text-sm">
            <Link
              href={isEn ? "/?lang=en" : "/"}
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              {isEn ? "WorkAgent GEO" : "返回 WorkAgent GEO 首页"}
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-bold text-slate-900">{isEn ? props.badgeEn : props.badgeZh}</span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              href={`/tools/${props.slug}${isEn ? "?lang=zh" : ""}`}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 hover:border-indigo-300"
            >
              {isEn ? "中文" : "EN"}
            </Link>
            <Link
              href={isEn ? "/proof?lang=en" : "/proof"}
              className="hidden text-slate-600 hover:text-indigo-600 sm:inline"
            >
              {isEn ? "Live Proof" : "实时实证"}
            </Link>
            <Link
              href={isEn ? "/login?mode=register&lang=en" : "/login?mode=register"}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isEn ? "Free Workspace" : "免费注册工作台"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <section className="space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            {isEn ? props.badgeEn : props.badgeZh} · MIT Open Source
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {isEn ? props.h1En : props.h1Zh}
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-slate-600">
            {isEn ? props.leadEn : props.leadZh}
          </p>
          <ul className="grid gap-2.5 pt-1 text-xs text-slate-700 sm:grid-cols-3">
            {(isEn ? props.highlightsEn : props.highlightsZh).map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3 font-medium"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Live Interactive Tool Widget */}
        <section id="tool-runner">
          <PublicAuditWidget initialLocale={props.locale} initialMode={props.initialMode} />
        </section>

        {/* Related Evidence-Backed Guide & Cross-Tools */}
        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600">
              <BookOpen className="h-4 w-4" />
              {isEn ? "Source-Backed Technical Guide" : "配套有来源技术实测指南"}
            </div>
            <h2 className="mt-2 text-base font-extrabold text-slate-900">
              {isEn ? props.relatedGuideTitleEn : props.relatedGuideTitleZh}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {isEn
                ? "Read the full step-by-step verification checklist with primary documentation references and bounded evidence definitions."
                : "查看完整分步实操清单、官方文档引用以及爬虫权限与真实引用的边界说明。"}
            </p>
            <Link
              href={`/p/${props.relatedGuideSlug}`}
              className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
            >
              {isEn ? "Read technical guide" : "阅读完整指南"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              {isEn ? "More Free Open-Source GEO Tools" : "更多免费开源 GEO 工具"}
            </div>
            <div className="mt-3 space-y-2">
              {siblingTools.map((t) => (
                <Link
                  key={t.slug}
                  href={`/tools/${t.slug}${isEn ? "" : "?lang=zh"}`}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
                    t.slug === props.slug
                      ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white"
                  }`}
                >
                  <span>{isEn ? t.labelEn : t.labelZh}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Structured Visible FAQ */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-extrabold text-slate-900">
            {isEn ? "Frequently Asked Questions" : "常见问题解答"}
          </h2>
          <dl className="mt-4 space-y-4">
            {props.faqs.map((faq, idx) => (
              <div key={idx} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <dt className="text-sm font-bold text-slate-900">
                  {isEn ? faq.qEn : faq.qZh}
                </dt>
                <dd className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {isEn ? faq.aEn : faq.aZh}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}
