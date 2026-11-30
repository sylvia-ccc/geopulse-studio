import type { Metadata } from "next";
import { FocusedToolLanding } from "@/components/FocusedToolLanding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/ai-crawler-audit" },
  title: "Free AI Crawler Audit: Test GPTBot, OAI-SearchBot, PerplexityBot & ClaudeBot — GeoPulse Studio",
  description:
    "Run a free no-login AI crawler audit to check robots.txt rules for GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot, and Google-Extended plus initial HTML & JSON-LD.",
  keywords: [
    "free AI crawler audit",
    "GPTBot robots.txt checker",
    "PerplexityBot checker",
    "ClaudeBot robots.txt test",
    "OAI-SearchBot audit",
  ],
};

export default async function AiCrawlerAuditPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const locale = sp?.lang === "zh" ? "zh" : "en";

  return (
    <FocusedToolLanding
      slug="ai-crawler-audit"
      locale={locale}
      initialMode="site"
      badgeEn="Free AI Crawler Audit Tool"
      badgeZh="免费 AI 爬虫权限体检工具"
      h1En="Free AI Crawler Audit: Test GPTBot, OAI-SearchBot, PerplexityBot & ClaudeBot"
      h1Zh="免费官网 AI 爬虫体检：检测 GPTBot、PerplexityBot 与 ClaudeBot 放行规则"
      leadEn="Check your live robots.txt permissions across major AI search and training bots, inspect initial server-rendered HTML readability, and get copy-ready robots.txt & Schema.org remediation snippets."
      leadZh="免登录一键核验官网 robots.txt 是否误拦 GPTBot、OAI-SearchBot、PerplexityBot、ClaudeBot 与 Google-Extended，同步检查初始 HTML 正文与 JSON-LD，附定制修复代码。"
      highlightsEn={[
        "Evaluates GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot & Google-Extended",
        "Checks server-rendered HTML word count so JS-only blank pages are caught immediately",
        "Open-source MIT engine with copy-ready robots.txt remediation & shareable X/TG proof",
      ]}
      highlightsZh={[
        "逐一解析 GPTBot、OAI-SearchBot、PerplexityBot、ClaudeBot 等主流 AI 爬虫规则",
        "检测首屏静态 HTML 可读正文，快速定位纯 JS 渲染导致的抓取空白问题",
        "MIT 开源透明规则，输出一键可复制修复代码并支持历史前后对比",
      ]}
      relatedGuideSlug="how-to-check-ai-crawler-permissions-without-confusing-access-with-citati-d04c87"
      relatedGuideTitleEn="How to Check AI Crawler Permissions Without Confusing Access With Citations"
      relatedGuideTitleZh="如何科学核验 AI 爬虫权限：把放行规则与真实引用拆开验证"
      faqs={[
        {
          qEn: "What is the difference between GPTBot and OAI-SearchBot?",
          aEn: "OpenAI documents separate user-agents for model training (GPTBot), search indexing (OAI-SearchBot), and user-triggered live retrieval (ChatGPT-User). Your robots.txt can set distinct rules for each.",
          qZh: "GPTBot 和 OAI-SearchBot 有什么区别？",
          aZh: "OpenAI 官方文档区分了模型训练爬虫（GPTBot）、搜索发现爬虫（OAI-SearchBot）和用户实时提问抓取（ChatGPT-User），网站可以在 robots.txt 中分别精细配置放行策略。",
        },
        {
          qEn: "Is this AI crawler checker free to use without creating an account?",
          aEn: "Yes. You can audit public URLs immediately with no signup, preview tailored fix code, and optionally create a free workspace to track before/after audit deltas.",
          qZh: "这个 AI 爬虫检测工具需要注册登录吗？",
          aZh: "不需要。输入任意公开网址即可免费体检并预览修复代码；如需保存历史前后对比、导出白标客户报告或批量检测多站点，可免费注册工作台。",
        },
      ]}
    />
  );
}
