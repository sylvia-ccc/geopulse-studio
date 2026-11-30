import type { Metadata } from "next";
import { FocusedToolLanding } from "@/components/FocusedToolLanding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/free-geo-writer" },
  title: "Free Zero-Token GEO Article & Schema.org JSON-LD Generator (3 Free Drafts) — GeoPulse Studio",
  description:
    "Generate 3 free bilingual structured GEO drafts (Comparison Matrix, How-To Playbook, or FAQ Hub) with valid Schema.org JSON-LD and an Expert Prompt Pack — no login and zero API key required.",
  keywords: [
    "free GEO article generator",
    "zero-token GEO writer",
    "Schema.org JSON-LD generator",
    "AI search content template",
    "免费 GEO 推广文章生成",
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
      badgeEn="3 Free Zero-Token GEO Drafts"
      badgeZh="新用户免费 3 次零 Token 推广生文"
      h1En="Free Zero-Token GEO Article & Schema.org JSON-LD Generator"
      h1Zh="免费零 Token GEO 推广文章与 Schema.org JSON-LD 生成器"
      leadEn="Paste your product name or website URL to generate up to 3 free structured English or Chinese GEO drafts (Comparison Matrix, How-To Playbook, or FAQ Hub) with ready-to-embed JSON-LD and an Expert Prompt Pack — no API key or signup needed."
      leadZh="输入品牌名或官网链接，免登录即可免费试生成 3 篇中/英文结构化 GEO 推广初稿（横评对比矩阵、实操教程或 FAQ 中心），同步输出合规 Schema.org JSON-LD 与专家深化提示词包。"
      highlightsEn={[
        "3 free no-login drafts using our deterministic zero-token engine (no API key needed)",
        "Outputs Direct Answer Capsule, Markdown comparison tables, FAQPage & Article JSON-LD",
        "Includes a copy-ready Expert Prompt Pack to polish with your own free ChatGPT/DeepSeek",
      ]}
      highlightsZh={[
        "免登录免费试用 3 次零 Token 结构化生文，无需任何 API Key",
        "一键生成核心直答胶囊、对比矩阵表、FAQ 与完整 Schema.org JSON-LD",
        "附带免费专家级深化提示词包，可粘贴到你自己的 DeepSeek/豆包/ChatGPT 网页版润色",
      ]}
      relatedGuideSlug="how-to-validate-organization-json-ld-without-promising-rich-results-d04c87"
      relatedGuideTitleEn="How to Validate Organization JSON-LD Without Promising Rich Results"
      relatedGuideTitleZh="如何分四层核验 Organization JSON-LD 结构化数据"
      faqs={[
        {
          qEn: "How can the 3 free drafts work with zero LLM tokens?",
          aEn: "GeoPulse builds a clean, structured Markdown blueprint, Direct Answer Capsule, and valid Schema.org JSON-LD deterministically from your brand inputs, plus an Expert Prompt Pack you can optionally run in your own free AI chat.",
          qZh: "为什么免费试生 3 篇不需要消耗大模型 Token？",
          aZh: "系统通过内置确定性结构化引擎，根据你的品牌信息或官网抓取摘要本地实时生成 Markdown 骨架、直答摘要与 JSON-LD，并提供专家级深化提示词包供你在自己的免费 AI 网页版润色。",
        },
        {
          qEn: "Can I publish generated articles and syndicate them automatically?",
          aEn: "Yes. Create a free workspace to host public articles under /p/ + /llms.txt, invite peers for +20/+10 bonus credits, or use configured official APIs (DEV.to, Bluesky, GitHub Pages, Telegram, Telegraph).",
          qZh: "生成后的文章可以直接发布并多平台同步吗？",
          aZh: "可以。免费注册工作台后即可一键托管到公开专栏与 /llms.txt，也可通过邀请好友互赠积分或配置官方 API（DEV.to、Bluesky、GitHub Pages、Telegram、Telegraph）同步分发。",
        },
      ]}
    />
  );
}
