import type { Metadata } from "next";
import { FocusedToolLanding } from "@/components/FocusedToolLanding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/free-geo-writer" },
  title: "Industry-Aware GEO Article & Schema.org JSON-LD Generator — WorkAgent GEO",
  description:
    "Auto-detect your brand industry from your website and generate structured bilingual GEO articles with valid Schema.org JSON-LD. Free 30-second website audit without login; create a free account (+20 starter credits) to generate articles.",
  keywords: [
    "free GEO article generator",
    "zero-token GEO writer",
    "Schema.org JSON-LD generator",
    "AI search content template",
    "全行业 GEO 推广文章生成",
  ],
};

export default async function FreeGeoWriterPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const locale = sp?.lang === "zh" ? "zh" : "en";

  return (
    <FocusedToolLanding
      slug="free-geo-writer"
      locale={locale}
      initialMode="article"
      badgeEn="Free Registration · +6 Starter Credits"
      badgeZh="免费注册解锁 · 新账号送 6 积分"
      h1En="Industry-Aware GEO Article & Schema.org JSON-LD Generator"
      h1Zh="全行业适配 GEO 推广文章与 Schema.org JSON-LD 生成器"
      leadEn="Start with a free 30-second website audit (no login), then create a free WorkAgent GEO account to auto-detect your industry (cultural creative, ecommerce, manufacturing, local services, SaaS) and generate accurate GEO articles with Schema.org JSON-LD."
      leadZh="官网 30 秒体检免登录免费开放；免费注册工作台后，系统自动识别您的品牌所属行业（文创/电商/制造/本地服务/软件等）并匹配行业亮点，一键生成结构化 GEO 文章与合规 Schema.org JSON-LD。"
      highlightsEn={[
        "Auto-detects your industry from your website URL and suggests matching selling points",
        "0 credits for deterministic structured drafts · 2 credits/article for Managed LLM polishing",
        "Outputs Direct Answer Capsule, industry comparison tables, FAQPage & Article JSON-LD",
      ]}
      highlightsZh={[
        "输入官网自动识别所属行业并推荐对应亮点，告别模板错位",
        "0-Token 结构化初稿永久 0 积分；平台大模型深度精写仅 2 积分/篇",
        "一键输出核心直答胶囊、行业对比矩阵表、FAQ 与完整 Schema.org JSON-LD",
      ]}
      relatedGuideSlug="how-to-validate-organization-json-ld-without-promising-rich-results-d04c87"
      relatedGuideTitleEn="How to Validate Organization JSON-LD Without Promising Rich Results"
      relatedGuideTitleZh="如何分四层核验 Organization JSON-LD 结构化数据"
      faqs={[
        {
          qEn: "Why does article generation require a free account while website audit is no-login?",
          aEn: "The 30-second website audit is open without login so you can inspect your AI crawler access and get a tailored fix kit right away. Generating articles requires a free account so WorkAgent GEO can save your brand profile, detect your industry accurately, and protect managed LLM credits from automated abuse.",
          qZh: "为什么官网体检免登录，而生成文章需要免费注册？",
          aZh: "官网 30 秒体检与修复包完全免登录开放，方便您第一时间发现 AI 收录问题；生成文章需要免费注册账号，用于保存您的品牌行业档案、一键匹配对应行业亮点，并防止平台算力与内容安全被匿名滥用。",
        },
        {
          qEn: "Can I publish generated articles and syndicate them automatically?",
          aEn: "Yes. Every free workspace includes +20 starter credits, public hosting under /p/ + /llms.txt, referral bonuses (+20/+10 credits), and configured official APIs (DEV.to, Bluesky, GitHub Pages, Telegram, Telegraph).",
          qZh: "生成后的文章可以直接发布并多平台同步吗？",
          aZh: "可以。免费注册即送 20 积分，支持一键托管到公开专栏与 /llms.txt，也可使用官方 API（公众号草稿、博客园、DEV.to、Bluesky、GitHub Pages、Telegram、Telegraph）同步分发。",
        },
      ]}
    />
  );
}
