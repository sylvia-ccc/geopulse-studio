"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Scale,
  Sparkles,
} from "lucide-react";
import {
  CHANNEL_WEIGHT_MATRIX,
  LONG_VS_TWEET_SPLIT,
} from "@/lib/geo/channel-weights";

export type GuidePageKey =
  | "dashboard"
  | "brands"
  | "studio"
  | "publish"
  | "marketplace"
  | "outreach"
  | "monitor"
  | "audit"
  | "settings"
  | "admin";

interface PageGuideConfig {
  title: string;
  summary: string;
  costBadge: string;
  costTone: "free" | "credits" | "mixed";
  showChannelWeights?: boolean;
  steps: Array<{
    step: string;
    detail: string;
    actionLabel?: string;
    actionTab?: GuidePageKey;
  }>;
}

const PAGE_GUIDES: Record<GuidePageKey, PageGuideConfig> = {
  dashboard: {
    title: "总览工作台导览 · 3 分钟跑通你的 GEO 获客闭环",
    summary:
      "这里汇总你的品牌档案、文章 GEO 得分、多平台分发记录与积分余额。按下面 3 步走，零大模型 Token 也能完成官网体检 → 精准生文 → 全球联发。",
    costBadge: "0 Token · 0 积分浏览",
    costTone: "free",
    steps: [
      {
        step: "1. 先建品牌档案（含竞品与实测卖点）",
        detail: "把产品定位、核心数据、竞品写清楚，后面生成文章才精准不空洞。",
        actionLabel: "去品牌实体库",
        actionTab: "brands",
      },
      {
        step: "2. 零 Token 生成精准长文 + 配套短推文",
        detail: "无需外部 API Key，直接选目标受众、竞品和真实数据锚点秒出高分结构化文章。",
        actionLabel: "去创作工坊",
        actionTab: "studio",
      },
      {
        step: "3. 一键同步多平台（长文 70% + 短推 30%）",
        detail: "主站免费发布，再用积分一键联发 GitHub Pages / DEV.to / 公众号 / 社媒短推。",
        actionLabel: "去托管代发",
        actionTab: "marketplace",
      },
    ],
  },
  brands: {
    title: "品牌实体库导览 · 让文章精准不泛泛的「事实底座」",
    summary:
      "AI 搜索最怕空泛形容词。你在这里填写的「一句话定位、核心对比竞品、真实量化证据、禁用词」会被创作工坊和 Schema JSON-LD 自动引用。",
    costBadge: "0 Token · 0 积分",
    costTone: "free",
    steps: [
      {
        step: "1. 输入官网自动抓取，或手动建档",
        detail: "支持直接拉取官网标题与简介，30 秒建好标准品牌实体卡。",
      },
      {
        step: "2. 重点补齐「竞品列表」与「量化证据」",
        detail: "例如写清具体对比对手和可验证数字，文章横向对比表会立刻精准 3 倍。",
      },
      {
        step: "3. 点击「开始精准写文」进入创作工坊",
        detail: "选中品牌后直接带入实体词库生成针对性文章。",
        actionLabel: "进入创作工坊",
        actionTab: "studio",
      },
    ],
  },
  studio: {
    title: "GEO 创作工坊导览 · 0 Token 也能写精准长文 + 配套短推文",
    summary:
      "支持「内置 0 Token 结构化精写引擎」与「自带 API Key (BYOK)」双模式。生文本身不扣积分，也不消耗平台大模型 Token。",
    costBadge: "生文 0 积分 · 支持 0 Token 本地精写 / BYOK",
    costTone: "free",
    showChannelWeights: true,
    steps: [
      {
        step: "1. 填「精准度增强卡」锁定读者与数据",
        detail: "指定细分受众、对比竞品、必须写入的真实数据锚点与写作口吻，拒绝模板腔。",
      },
      {
        step: "2. 勾选目标 AI 引擎权重并一键生成",
        detail: "自动输出：直答胶囊 + 对比表 + FAQ + Schema JSON-LD + 配套 Bluesky/Mastodon/Telegram 短推文。",
      },
      {
        step: "3. 实时诊断并一键推送至主站与外链矩阵",
        detail: "通过内置内容安全防火墙检查后，直达主站或跨平台一键联发。",
        actionLabel: "去多渠道发布",
        actionTab: "publish",
      },
    ],
  },
  publish: {
    title: "多渠道发布中心导览 · 长文正本与格式转换中心",
    summary:
      "先将文章发布到你的 GeoPulse 公开主站（权重 100，自动带 JSON-LD、/llms.txt 与 IndexNow），再一键转为微信公众号富文本、知乎/小红书/CSDN 或短推文格式。",
    costBadge: "主站发布与格式转换均 0 积分 · 0 Token",
    costTone: "free",
    showChannelWeights: true,
    steps: [
      {
        step: "1. 先点「发布至公开 GEO 专栏」上线正本",
        detail: "确立唯一 Canonical 原文地址，供所有外部平台规范回链。",
      },
      {
        step: "2. 按渠道权重选择长文排版或短推文复制",
        detail: "长文主攻公众号/知乎/博客园/DEV.to，短推主攻 Bluesky/Mastodon/Telegram 快速触发爬虫。",
      },
      {
        step: "3. 想全自动免手动？直接用托管代发市场",
        detail: "不用逐个注册平台，一键调用官方 API 同步多平台并拿回链回执。",
        actionLabel: "去一键全平台联发",
        actionTab: "marketplace",
      },
    ],
  },
  marketplace: {
    title: "托管代发市场导览 · 积分按渠道权重透明计费",
    summary:
      "积分仅在调用高权重外部平台官方 API 分发时按渠道扣除（生文不扣积分）。管理员使用自有官方通道默认免扣积分，所有外发自动经过安全防火墙检测。",
    costBadge: "仅外部高权通道按次扣积分（主超管自有通道 0 积分）",
    costTone: "credits",
    showChannelWeights: true,
    steps: [
      {
        step: "1. 选定已通过安全自检的精写文章",
        detail: "中文文章优先配微信公众号 + 博客园 + 短推；英文文章优先配 GitHub Pages + DEV.to + 短推。",
      },
      {
        step: "2. 勾选目标渠道组合（长文 + 短推黄金配比）",
        detail: "系统自动在文末附带「30 秒测 AI 收录」UTM 引流钩子，并遵守单日防封号配速。",
      },
      {
        step: "3. 提交后秒拿外链回执并追踪自然流量",
        detail: "所有公开链接可直接在数据大盘追踪人类阅读与 AI 爬虫抓取。",
      },
    ],
  },
  outreach: {
    title: "体检获客触达导览 · 合规 Mode A 体检报告留资闭环",
    summary:
      "严格采用许可制（Mode A）：访客在免费体检页输入域名并主动留邮后，系统自动通过已验证的 Resend 域名发送含定制 robots.txt / llms.txt 修复代码包的报告邮件。",
    costBadge: "0 大模型 Token · 合规许可制发信",
    costTone: "free",
    steps: [
      {
        step: "1. 确认 Resend 发信域名保持 Verified 绿灯",
        detail: "只给明确勾选同意的留资访客发信，绝不群发陌生冷邮保护发信域名信誉。",
      },
      {
        step: "2. 在线索库跟进高意向企业与机构需求",
        detail: "查看每位客户测出的官网得分与缺失项，一键发送定制复盘邮件。",
      },
      {
        step: "3. 结合全网提问雷达主动截流精准买家",
        detail: "在公开技术社区给出干货解答并引导对方自测官网留邮。",
        actionLabel: "去后台提问雷达",
        actionTab: "admin",
      },
    ],
  },
  monitor: {
    title: "AI 收录与声量（SOV）导览 · 追踪真实引用与可见度",
    summary:
      "围绕核心业务提问记录 DeepSeek、豆包、ChatGPT、Perplexity 是否提及你的品牌，量化每轮发文与外链铺设后的真实声量变化。",
    costBadge: "人工核验 0 Token · 实时探测支持 BYOK",
    costTone: "mixed",
    steps: [
      {
        step: "1. 添加 5–10 个客户最常问的采购决策问题",
        detail: "如「2026 哪款 XX 工具性价比最高？」「XX 和 XX 怎么选？」",
      },
      {
        step: "2. 定期核对品牌是否被点名与引用来源 URL",
        detail: "找到竞品被引用但你缺席的问题，直接反推下一篇对比文章选题。",
      },
      {
        step: "3. 回到创作工坊补齐缺失对比页",
        detail: "把 AI 缺口问题做成带对比表与 FAQ 的精准文章。",
        actionLabel: "去补写对比文",
        actionTab: "studio",
      },
    ],
  },
  audit: {
    title: "官网 AI 体检导览 · 30 秒查出 AI 为什么不推荐你",
    summary:
      "实时发送真实 HTTP 请求检查目标网站的 robots.txt（6 大 AI 爬虫放行情况）、/llms.txt、/sitemap.xml、JSON-LD 与首屏 SSR 文本，并直接生成可复制修复代码。",
    costBadge: "0 Token · 0 积分无限体检",
    costTone: "free",
    steps: [
      {
        step: "1. 输入自家官网或竞品域名一键扫描",
        detail: "30 秒看清 0–100 技术就绪分与具体哪个 AI 爬虫被拦。",
      },
      {
        step: "2. 一键复制专属 robots.txt / llms.txt 修复代码",
        detail: "无需懂代码，发给建站或运维粘贴上线即可显著提分。",
      },
      {
        step: "3. 导出白标 Markdown / 打印版报告发给客户",
        detail: "代理商与代运营可直接作为免费诊断钩子拿单。",
      },
    ],
  },
  settings: {
    title: "设置与配额导览 · 搞清积分、套餐与 0 Token / BYOK 逻辑",
    summary:
      "零 Token 引擎完全免费按月配额使用；如需接自己的大模型精写，可在此配置 BYOK API Key（加密保存）；积分用于跨平台高权分发，可随时充值或兑换卡密。",
    costBadge: "计费规则透明 · 0 隐性 Token 扣费",
    costTone: "mixed",
    steps: [
      {
        step: "1. 不填 LLM Key 也能 100% 正常生文与分发",
        detail: "内置零 Token 引擎自动产出完整结构化 GEO 文章与短推文，零额外 API 费。",
      },
      {
        step: "2. 可选填入自己的 DeepSeek / OpenAI Key",
        detail: "适合需要极致长文文采的用户，直连你自己的密钥，平台不加价抽成。",
      },
      {
        step: "3. 按需购买 $1 体验包或积分包解锁多平台联发",
        detail: "新账号限购 1 次 $1（+10 积分），付款后 Stripe Webhook 秒到账。",
      },
    ],
  },
  admin: {
    title: "超级运营中台导览 · 全站数据、0 Token 定时巡航与主动获客",
    summary:
      "一站式掌控全站真实阅读/爬虫大盘、全网提问雷达、服务器 0 Token 自动发文追发队列、内容安全审核、多管理员权限分配与无限充能。",
    costBadge: "超管自有通道 0 积分 · 服务器原生定时 0 Token",
    costTone: "free",
    showChannelWeights: true,
    steps: [
      {
        step: "1. 在「全站数据大盘」看爆款并一键追发",
        detail: "看到高阅读话题点「+ 追发类似爆款」，服务器原生定时任务会自动 0 Token 生产并防封号配速外发。",
      },
      {
        step: "2. 在「全网提问雷达」点「全扫 4 套」精准截流",
        detail: "每天花 5 分钟复制中/英/日干货回复去原帖解答，把精准买家引流到免费体检页。",
      },
      {
        step: "3. 在「数据大盘 → 已体检外部官网」合规跟进",
        detail: "复制含该域名复测链接的礼貌话术，通过对方官网公开渠道送出免费修复报告。",
      },
    ],
  },
};

interface Props {
  pageKey: GuidePageKey;
  onNavigate?: (tab: GuidePageKey) => void;
}

export function PageGuideBanner({ pageKey, onNavigate }: Props) {
  const config = PAGE_GUIDES[pageKey];
  const storageKey = `geopulse_guide_collapsed_${pageKey}`;
  const [collapsed, setCollapsed] = useState(false);
  const [showWeights, setShowWeights] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      setCollapsed(saved === "1");
    } catch {
      setCollapsed(false);
    }
    setShowWeights(false);
  }, [storageKey]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(storageKey, next ? "1" : "0");
    } catch {
      // ignore storage quota errors
    }
  };

  if (!config) return null;

  const badgeCls =
    config.costTone === "free"
      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
      : config.costTone === "credits"
        ? "bg-amber-100 text-amber-800 border-amber-200"
        : "bg-indigo-100 text-indigo-800 border-indigo-200";

  if (collapsed) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <Compass className="h-4 w-4 text-indigo-600" />
          <span className="font-bold text-slate-800">{config.title}</span>
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
            <Coins className="h-3 w-3" />
            {config.costBadge}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {config.showChannelWeights && (
            <button
              type="button"
              onClick={() => {
                setCollapsed(false);
                setShowWeights(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
            >
              <Scale className="h-3 w-3" />
              发文/推文权重表
            </button>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
          >
            <BookOpen className="h-3 w-3" />
            展开本页导览
            <ChevronDown className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="页面功能导览"
      className="mb-5 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/40 p-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
              <Compass className="h-3 w-3" />
              页面导览
            </span>
            <h2 className="text-sm font-extrabold text-slate-900">{config.title}</h2>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
              <Coins className="h-3 w-3" />
              {config.costBadge}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">{config.summary}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {config.showChannelWeights && (
            <button
              type="button"
              onClick={() => setShowWeights((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50"
            >
              <Scale className="h-3.5 w-3.5" />
              {showWeights ? "收起权重表" : "查看推文/发文权重"}
            </button>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            收起导览
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid gap-2.5 md:grid-cols-3">
        {config.steps.map((s) => (
          <div
            key={s.step}
            className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white/90 p-3 text-xs"
          >
            <div>
              <div className="font-bold text-slate-900">{s.step}</div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{s.detail}</p>
            </div>
            {s.actionLabel && s.actionTab && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate(s.actionTab!)}
                className="mt-2 inline-flex w-fit items-center gap-1 text-[11px] font-extrabold text-indigo-600 hover:text-indigo-800"
              >
                {s.actionLabel}
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      {showWeights && config.showChannelWeights && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              推文（{LONG_VS_TWEET_SPLIT.shortTweetWeightPct}% 发现触发）vs 发文（
              {LONG_VS_TWEET_SPLIT.longArticleWeightPct}% 深度引用）全渠道权重矩阵
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              防封号日配速与最佳 AI 引擎适配一目了然
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
            {LONG_VS_TWEET_SPLIT.summary}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[11px]">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-1.5 pr-2">渠道平台</th>
                  <th className="py-1.5 pr-2">形态与层级</th>
                  <th className="py-1.5 pr-2 text-right">GEO 权重</th>
                  <th className="py-1.5 pr-2">主要影响的 AI 引擎</th>
                  <th className="py-1.5 pr-2">建议篇幅</th>
                  <th className="py-1.5">防封号安全上限</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CHANNEL_WEIGHT_MATRIX.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2 pr-2 font-bold text-slate-900">{c.name}</td>
                    <td className="py-2 pr-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          c.format === "long_article"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {c.formatLabel} · {c.tier}
                      </span>
                    </td>
                    <td className="py-2 pr-2 text-right font-mono font-extrabold text-indigo-700">
                      {c.geoWeight}/100
                    </td>
                    <td className="py-2 pr-2 text-slate-600">{c.bestEngines.join(" / ")}</td>
                    <td className="py-2 pr-2 text-slate-600">{c.recommendedLength}</td>
                    <td className="py-2 text-slate-600">{c.creditHint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
