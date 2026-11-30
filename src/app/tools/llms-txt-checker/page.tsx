import type { Metadata } from "next";
import { FocusedToolLanding } from "@/components/FocusedToolLanding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/llms-txt-checker" },
  title: "Free llms.txt Checker, Validator & Generator (2026) — GeoPulse Studio",
  description:
    "Inspect any website for a live /llms.txt index, validate structure, check AI crawler access, and copy a tailored /llms.txt remediation snippet with no login.",
  keywords: ["llms.txt checker", "llms.txt validator", "llms.txt generator", "free GEO audit", "AI search readiness"],
};

export default async function LlmsTxtCheckerPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const locale = sp?.lang === "zh" ? "zh" : "en";

  return (
    <FocusedToolLanding
      slug="llms-txt-checker"
      locale={locale}
      initialMode="site"
      badgeEn="Free /llms.txt Checker & Generator"
      badgeZh="免费 /llms.txt 检测与生成器"
      h1En="Free /llms.txt Checker, Validator & Generator"
      h1Zh="免费 /llms.txt 检测、规范核验与一键生成工具"
      leadEn="Test whether any public domain serves a readable /llms.txt index alongside robots.txt, /sitemap.xml, and Schema.org JSON-LD — and get a tailored, observed-fact /llms.txt template ready to deploy."
      leadZh="免登录实时检测任意官网是否部署可读的 /llms.txt 索引文件，同步核验 robots.txt、/sitemap.xml 与 Schema.org JSON-LD，并直接输出可复制的定制修复片段。"
      highlightsEn={[
        "Checks live HTTP status and Markdown structure at /llms.txt with zero login",
        "Generates a site-specific /llms.txt remediation snippet from observed metadata",
        "Transparent scope: explains what /llms.txt helps with vs. unverified citation hype",
      ]}
      highlightsZh={[
        "免登录实时检测 /llms.txt 响应状态与可读结构",
        "基于真实抓取信息自动生成贴合本站的 /llms.txt 模板",
        "如实说明适用范围：将技术索引与 AI 引用效果分开评估",
      ]}
      relatedGuideSlug="how-to-publish-an-llms-txt-guide-with-clear-limits-and-useful-links-d04c87"
      relatedGuideTitleEn="How to Publish an llms.txt Guide With Clear Limits and Useful Links"
      relatedGuideTitleZh="如何规范发布 /llms.txt 指南：清晰边界与可核验链接"
      faqs={[
        {
          qEn: "What does a free /llms.txt checker inspect?",
          aEn: "It fetches your public /llms.txt endpoint, checks HTTP status and readable Markdown content, inspects robots.txt permissions for major AI bots, verifies /sitemap.xml and JSON-LD, and produces copy-ready fix snippets.",
          qZh: "免费 /llms.txt 检测工具具体检查哪些项目？",
          aZh: "工具会实时抓取公开的 /llms.txt 文件状态与内容结构，同时检测主流 AI 爬虫的 robots.txt 放行规则、/sitemap.xml、初始 HTML 可读性与 JSON-LD，并输出定制修复代码。",
        },
        {
          qEn: "Does adding /llms.txt guarantee ChatGPT or Perplexity citations?",
          aEn: "No. /llms.txt is an optional Markdown index proposal (llmstxt.org) that helps LLM tools and agents discover canonical documentation quickly. It is not a guaranteed ranking signal.",
          qZh: "部署 /llms.txt 后能保证被 ChatGPT 或 DeepSeek 推荐吗？",
          aZh: "不能保证。/llms.txt 是帮助大模型与 AI Agent 快速理解站点核心文档的开放提案，属于低成本基础设施，不构成排名或引用承诺。",
        },
      ]}
    />
  );
}
