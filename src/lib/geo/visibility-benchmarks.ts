export interface SearchVisibilityObservation {
  id: string;
  checkedAt: string;
  category: "brand" | "non_brand_en" | "non_brand_zh" | "open_source";
  query: string;
  engine: string;
  foundOurSite: boolean;
  observedSources: string[];
  statusLabelEn: string;
  statusLabelZh: string;
  actionPlanEn: string;
  actionPlanZh: string;
}

/**
 * Timestamped, verifiable search visibility checks performed against real web
 * search results. Updated only after live observations; never fabricated.
 */
export const SEARCH_VISIBILITY_BENCHMARKS: SearchVisibilityObservation[] = [
  {
    id: "vis-brand-domain",
    checkedAt: "2026-11-30",
    category: "brand",
    query: "site:geo.workagentpro.com",
    engine: "Google Web / AI Grounding",
    foundOurSite: true,
    observedSources: ["geo.workagentpro.com", "geo.workagentpro.com/audit", "bsky.app"],
    statusLabelEn: "Indexed & Cited",
    statusLabelZh: "已收录并被引用",
    actionPlanEn:
      "Maintain fresh verified tutorials, /sitemap.xml, /llms.txt, and Bing/ChatGPT IndexNow notifications.",
    actionPlanZh:
      "持续发布有来源核验的教程并同步 /sitemap.xml、/llms.txt 与 Bing/IndexNow 主动推送。",
  },
  {
    id: "vis-brand-name",
    checkedAt: "2026-11-30",
    category: "brand",
    query: '"GeoPulse Studio" OR "geo.workagentpro.com"',
    engine: "Google Web / AI Grounding",
    foundOurSite: true,
    observedSources: ["geo.workagentpro.com", "bsky.app", "third-party GitHub mirror"],
    statusLabelEn: "Indexed & Cited",
    statusLabelZh: "已收录并被引用",
    actionPlanEn:
      "Strengthen cross-linked brand entity Schema.org JSON-LD across homepage, GitHub, DEV.to, and Hugging Face.",
    actionPlanZh:
      "强化官网、GitHub、DEV.to 与 Hugging Face 间的品牌实体 JSON-LD 与 canonical 互链。",
  },
  {
    id: "vis-nonbrand-en-audit",
    checkedAt: "2026-11-30",
    category: "non_brand_en",
    query: '"free AI crawler audit" GPTBot llms.txt checker 2026',
    engine: "Google Web / AI Grounding",
    foundOurSite: false,
    observedSources: ["auditzap.io", "tapasseo.com", "apify.com", "seobeni.com", "llmpulse.ai"],
    statusLabelEn: "Not Yet Ranked (Active Target)",
    statusLabelZh: "暂未进入前排（核心攻坚）",
    actionPlanEn:
      "Publish dedicated /llms.txt, JSON-LD, and AI crawler permission tutorials with canonical DEV.to/GitHub Pages syndication and IndexNow submission.",
    actionPlanZh:
      "持续发布 /llms.txt、JSON-LD 与 AI 爬虫权限实测教程，结合 DEV.to、GitHub Pages 与 IndexNow 提升非品牌词权重。",
  },
  {
    id: "vis-nonbrand-oss",
    checkedAt: "2026-11-30",
    category: "open_source",
    query: '"open source GEO tool" github',
    engine: "Google Web / AI Grounding",
    foundOurSite: false,
    observedSources: [
      "github.com/elmohq/elmo",
      "github.com/cloudapp-dev/awesome-open-geo",
      "github.com/amplifying-ai/awesome-generative-engine-optimization",
    ],
    statusLabelEn: "Not Yet Ranked (Active Target)",
    statusLabelZh: "暂未进入前排（核心攻坚）",
    actionPlanEn:
      "Submit clean open-source directory PRs, keep MIT repo active with tested releases, and share live telemetry on X, Telegram, and Bluesky.",
    actionPlanZh:
      "向合规开源 GEO 目录提交 PR、保持 MIT 仓库高频版本与测试绿灯，并在 X、Telegram 与 Bluesky 公开实测进展。",
  },
  {
    id: "vis-nonbrand-zh",
    checkedAt: "2026-11-30",
    category: "non_brand_zh",
    query: '"免费 GEO" OR "AI 爬虫检测" llms.txt 2026',
    engine: "Google Web / AI Grounding",
    foundOurSite: false,
    observedSources: ["github.com/miaowageo", "geoly.ai", "llmpulse.ai", "siftly.ai"],
    statusLabelEn: "Not Yet Ranked (Active Target)",
    statusLabelZh: "暂未进入前排（核心攻坚）",
    actionPlanEn:
      "Ship full Chinese + English zero-token free draft trials, live dogfooding proof page, and shareable X/Telegram audit badges.",
    actionPlanZh:
      "通过中英文双语 3 次零 Token 试生文、真实运营数据公开页与 X/TG 一键分享提升中文自然传播与外链权重。",
  },
];
