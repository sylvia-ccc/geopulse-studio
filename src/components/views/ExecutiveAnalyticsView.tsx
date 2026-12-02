"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  Building2,
  Check,
  Copy,
  CreditCard,
  Eye,
  ExternalLink,
  Flame,
  GitFork,
  Github,
  Globe2,
  Lightbulb,
  Linkedin,
  Loader2,
  MapPin,
  PlusCircle,
  RefreshCw,
  Send,
  Sparkles,
  Star,
  Terminal,
  TrendingUp,
  Users,
} from "lucide-react";
import type { GithubRepoAnalytics } from "@/lib/github-metrics";

interface TopicSuggestion {
  titleHint: string;
  keyword: string;
  language: "zh" | "en";
  archetype:
    | "comparison_matrix"
    | "category_guide"
    | "buyers_checklist"
    | "howto_playbook"
    | "faq_hub"
    | "case_benchmark";
  reason: string;
}

interface AnalyticsData {
  days: number;
  generatedAt: string;
  overview: {
    totalRequests: number;
    todayRequests: number;
    humanPageViews: number;
    articleViews: number;
    reportViews: number;
    aiCrawlerHits: number;
    activeCrawlerEngines: number;
    llmsTxtFetches: number;
    publicAudits: number;
    auditSnapshots: number;
    inboundLeads: number;
    realUsers: number;
    newUsers7d: number;
    newUsersPeriod: number;
    paidUsers: number;
    totalCreditsBalance: number;
    stripePaidOrders: number;
    stripeRevenueUsd: number;
    payingCustomers: number;
    queuedTopicsCount?: number;
  };
  indexing: {
    publishedArticles: number;
    programmaticCheckPages: number;
    staticCorePages: number;
    totalSitemapUrls: number;
    uniqueCrawledPaths: number;
    llmsTxtFetches: number;
    crawlerCoverage: Array<{
      botName: string;
      hits: number;
      distinctPaths: number;
      lastSeen: string;
    }>;
    citations: {
      total: number;
      cited: number;
      hitRate: number;
    };
  };
  funnel?: {
    stages: Array<{
      id: string;
      label: string;
      count: number;
      conversionPct: number | null;
      detail: string;
    }>;
    biggestBottleneckHint: string;
  };
  winningArticles?: Array<{
    articleId: string;
    slug: string;
    title: string;
    geoScore: number;
    targetKeyword: string;
    language: "zh" | "en";
    archetype: string;
    humanViews: number;
    crawlerHits: number;
    distinctBots: number;
    publishedChannels: number;
    topicClusterId: string;
    topicClusterLabel: string;
    replicationScore: number;
    suggestedFollowUp: TopicSuggestion;
  }>;
  topicClusters?: Array<{
    id: string;
    label: string;
    articleCount: number;
    totalHumanViews: number;
    avgHumanViews: number;
    totalCrawlerHits: number;
    recommendedAction: string;
    nextTopicSuggestion: TopicSuggestion;
  }>;
  channelRoi?: Array<{
    channel: string;
    visits: number;
    audits: number;
    leads: number;
    auditRatePct: number;
  }>;
  recentAuditedSites?: Array<{
    domain: string;
    score: number | null;
    locale: string;
    source: string;
    createdAt: string;
  }>;
  githubMetrics?: GithubRepoAnalytics;
  humanReaderGeo?: {
    countries: Array<{
      countryCode: string;
      countryName: string;
      flag: string;
      readers: number;
      audits: number;
      total: number;
      uniqueIps: number;
      realOfficeHits: number;
      cloudHits: number;
    }>;
    recentReaders: Array<{
      id: string;
      eventType: string;
      path: string;
      source: string;
      countryCode: string;
      countryName: string;
      flag: string;
      city: string;
      org: string;
      isCloudAsn: boolean;
      isLikelyRealOffice: boolean;
      originNote: string;
      auditedDomain: string;
      createdAt: string;
    }>;
    trackedIpEventsCount: number;
    uniqueCountriesCount: number;
  };
  dailySeries: Array<{
    date: string;
    total: number;
    humanViews: number;
    crawlerHits: number;
    audits: number;
    leads: number;
    newUsers: number;
  }>;
  topPages: Array<{
    path: string;
    total: number;
    humanViews: number;
    crawlerHits: number;
  }>;
  sourceBreakdown: Array<{
    source: string;
    medium: string;
    campaign: string;
    referrerHost: string;
    events: number;
    audits: number;
    leads: number;
  }>;
  channelReach: Array<{
    platformName: string;
    platformType: string;
    totalOrders: number;
    publishedCount: number;
    lastPublishedAt: string | null;
  }>;
  recentPayments: Array<{
    eventId: string;
    buyerEmail: string;
    productSku: string;
    amountUsd: number;
    actionTaken: string;
    createdAt: string;
  }>;
  recentLeads: Array<{
    id: string;
    companyName: string;
    contactName: string;
    email: string;
    websiteUrl: string;
    segment: string;
    auditScore: number | null;
    status: string;
    createdAt: string;
  }>;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
  canQueueTopics?: boolean;
  onTopicQueued?: () => Promise<void>;
}

export function ExecutiveAnalyticsView({ onNotify, canQueueTopics = true, onTopicQueued }: Props) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [pushingIndexNow, setPushingIndexNow] = useState(false);
  const [queueingKey, setQueueingKey] = useState<string | null>(null);
  const [queuedKeys, setQueuedKeys] = useState<Record<string, boolean>>({});
  const [copiedSiteDomain, setCopiedSiteDomain] = useState<string | null>(null);

  const load = useCallback(async (refreshGithub = false) => {
    setLoading(true);
    try {
      const qs = `days=${days}${refreshGithub ? "&refreshGithub=1" : ""}`;
      const res = await fetch(`/api/admin/analytics?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载全站数据大盘失败");
      setData(json as AnalyticsData);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载全站数据大盘失败", "error");
    } finally {
      setLoading(false);
    }
  }, [days, onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePushIndexNow = async () => {
    setPushingIndexNow(true);
    try {
      const res = await fetch("/api/admin/indexnow", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "IndexNow 推送失败");
      onNotify(`已向 Bing / ChatGPT Search IndexNow 提交 ${json.urlCount || json.submitted || "全站"} 个 URL！`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "IndexNow 推送失败", "error");
    } finally {
      setPushingIndexNow(false);
    }
  };

  const handleQueueSimilarTopic = async (key: string, suggestion: TopicSuggestion) => {
    setQueueingKey(key);
    try {
      const res = await fetch("/api/cron/autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_topic",
          titleHint: suggestion.titleHint,
          keyword: suggestion.keyword,
          language: suggestion.language,
          archetype: suggestion.archetype,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加入自动追发队列失败");
      setQueuedKeys((prev) => ({ ...prev, [key]: true }));
      onNotify(`已加入自动追发队列：《${suggestion.titleHint}》（下次全自动发文将优先执行）`);
      if (onTopicQueued) await onTopicQueued();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加入自动追发队列失败", "error");
    } finally {
      setQueueingKey(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        正在聚合全站访问量、收录覆盖、多渠道联发与 Stripe 营收数据...
      </div>
    );
  }

  if (!data) return null;

  const { overview, indexing, dailySeries, topPages, sourceBreakdown, channelReach, recentPayments, recentLeads } = data;
  const recent14 = dailySeries.slice(-14);
  const maxDayTotal = Math.max(1, ...recent14.map((d) => d.humanViews + d.crawlerHits));

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
        <div>
          <div className="text-sm font-extrabold text-slate-900">全站访问量 · 引擎抓取收录 · 营收经营大盘</div>
          <div className="text-[11px] text-slate-500">
            全部数据直连实时数据库（已排除测试流量与 Demo 演示账号）· 更新于 {new Date(data.generatedAt).toLocaleString("zh-CN")}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="统计周期"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value={7}>最近 7 天</option>
            <option value={14}>最近 14 天</option>
            <option value={30}>最近 30 天</option>
            <option value={90}>最近 90 天</option>
          </select>
          <button
            type="button"
            disabled={pushingIndexNow}
            title="向 Bing（ChatGPT Search 底层索引）与 Yandex 批量通报当前全站最新文章、测评页与 /llms.txt"
            onClick={() => void handlePushIndexNow()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {pushingIndexNow ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            全站 URL 催抓（IndexNow）
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新
          </button>
        </div>
      </div>

      {/* 8 Executive KPIs */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>全站访问事件（近 {days} 天）</span>
            <Activity className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{overview.totalRequests}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            今日 24h：<span className="font-bold text-indigo-700">{overview.todayRequests}</span> · 人工阅读 {overview.humanPageViews}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>AI & 搜索爬虫抓取</span>
            <Bot className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-700">{overview.aiCrawlerHits}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            活跃引擎 <span className="font-bold text-slate-800">{overview.activeCrawlerEngines}</span> 个 · 抓取去重路径 {indexing.uniqueCrawledPaths} 页
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>可收录页面资产（Sitemap）</span>
            <Globe2 className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{indexing.totalSitemapUrls}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            文章 {indexing.publishedArticles} · 诊断页 {indexing.programmaticCheckPages} · `/llms.txt` 抓取 {indexing.llmsTxtFetches} 次
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
            <span>Stripe 真实实付营收</span>
            <CreditCard className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-800">${overview.stripeRevenueUsd.toFixed(2)}</div>
          <div className="mt-1 text-[11px] text-emerald-800/80">
            成功实付 <span className="font-bold">{overview.stripePaidOrders}</span> 笔 · 付费买家 {overview.payingCustomers} 人
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>真实注册用户（不含 Demo）</span>
            <Users className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{overview.realUsers}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            近 7 天新增 +{overview.newUsers7d} · 付费会员 {overview.paidUsers} · 总积分池 {overview.totalCreditsBalance}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>公开免费官网体检</span>
            <TrendingUp className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{overview.publicAudits}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            历史深度快照 {overview.auditSnapshots} 份 · 留资线索 {overview.inboundLeads} 条
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">站内文章阅读 / 报告访问</div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            {overview.articleViews} <span className="text-sm font-bold text-slate-400">/ {overview.reportViews}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">非爬虫真实文章页与白标报告页访问次数</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">AI 引用追踪命中率（SOV）</div>
          <div className="mt-2 text-2xl font-black text-slate-900">{indexing.citations.hitRate}%</div>
          <div className="mt-1 text-[11px] text-slate-500">
            命中 {indexing.citations.cited} / 共检测 {indexing.citations.total} 次
          </div>
        </div>
      </div>

      {/* 5-Stage Conversion Funnel & Bottleneck Diagnosis */}
      {data.funnel && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/50 via-white to-emerald-50/40 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                获客全链路转化漏斗（近 {days} 天实测）
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                从文章自然阅读 → 30 秒免费官网体检 → 注册 → 留资 → Stripe 首单，直接定位掉队环节
              </p>
            </div>
            {typeof overview.queuedTopicsCount === "number" && (
              <span className="rounded-full bg-indigo-100 px-3 py-1 text-[11px] font-bold text-indigo-800">
                自动追发待发队列：{overview.queuedTopicsCount} 篇
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {data.funnel.stages.map((stage) => (
              <div key={stage.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <div className="text-[11px] font-bold text-slate-500">{stage.label}</div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-2xl font-black text-slate-900">{stage.count}</span>
                  {stage.conversionPct !== null && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {stage.conversionPct}%
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10px] text-slate-400">{stage.detail}</div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>当前最优增长动作：</strong>
              {data.funnel.biggestBottleneckHint}
            </span>
          </div>
        </div>
      )}

      {/* Winning Articles & One-Click Topic Replication Engine */}
      {data.winningArticles && data.winningArticles.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <Flame className="h-4 w-4 text-orange-500" />
                爆款文章线索 · 一键追发同类高转化文章（近 {days} 天）
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                系统自动把「人工浏览量最多 + AI 爬虫抓取最频繁」的文章排在最前，点击右侧按钮直接将同系列追投选题加入自动发文队列。
              </p>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">爆款文章 / 话题簇</th>
                  <th className="py-2 pr-2 text-right">人工浏览</th>
                  <th className="py-2 pr-2 text-right">AI 爬虫抓取</th>
                  <th className="py-2 pr-2 text-right">覆盖渠道</th>
                  <th className="py-2 pr-3">推荐继续追发同类选题</th>
                  <th className="py-2 text-right">动作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.winningArticles.slice(0, 8).map((art) => {
                  const qKey = `art:${art.articleId}`;
                  const isQueued = Boolean(queuedKeys[qKey]);
                  return (
                    <tr key={art.articleId} className="align-top">
                      <td className="max-w-xs py-2.5 pr-3">
                        <a
                          href={`/p/${art.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="line-clamp-2 font-bold text-slate-900 hover:text-indigo-600"
                        >
                          {art.title}
                        </a>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            {art.topicClusterLabel}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            GEO {art.geoScore}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 text-right">
                        <span className="text-sm font-black text-indigo-700">{art.humanViews}</span>
                      </td>
                      <td className="py-2.5 pr-2 text-right">
                        <div className="font-bold text-emerald-700">{art.crawlerHits}</div>
                        <div className="text-[10px] text-slate-400">{art.distinctBots} 引擎</div>
                      </td>
                      <td className="py-2.5 pr-2 text-right font-semibold text-slate-700">
                        {art.publishedChannels > 0 ? `${art.publishedChannels} 端` : "主站"}
                      </td>
                      <td className="max-w-xs py-2.5 pr-3">
                        <div className="font-semibold text-slate-800">
                          {art.suggestedFollowUp.titleHint}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          {art.suggestedFollowUp.reason}
                        </div>
                      </td>
                      <td className="py-2.5 text-right">
                        {canQueueTopics ? (
                          <button
                            type="button"
                            disabled={queueingKey === qKey || isQueued}
                            onClick={() => void handleQueueSimilarTopic(qKey, art.suggestedFollowUp)}
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                              isQueued
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                            }`}
                          >
                            {queueingKey === qKey ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isQueued ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <PlusCircle className="h-3 w-3" />
                            )}
                            {isQueued ? "已入追发队列" : "+ 追发类似爆款"}
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">仅查看</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Topic Clusters ROI Cards */}
          {data.topicClusters && data.topicClusters.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="text-xs font-bold text-slate-800">
                话题簇 ROI 排行（哪些方向平均阅读最高，最值得继续深挖）
              </div>
              <div className="mt-2.5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {data.topicClusters.map((c) => {
                  const cKey = `cluster:${c.id}`;
                  const isQueued = Boolean(queuedKeys[cKey]);
                  return (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">{c.label}</span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 shadow-2xs">
                            均读 {c.avgHumanViews}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-600">
                          <span>已发 {c.articleCount} 篇</span>
                          <span>总阅读 <strong className="text-indigo-700">{c.totalHumanViews}</strong></span>
                          <span>爬虫 <strong className="text-emerald-700">{c.totalCrawlerHits}</strong></span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                          {c.recommendedAction}
                        </p>
                      </div>
                      {canQueueTopics && (
                        <button
                          type="button"
                          disabled={queueingKey === cKey || isQueued}
                          onClick={() => void handleQueueSimilarTopic(cKey, c.nextTopicSuggestion)}
                          className={`mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                            isQueued
                              ? "bg-emerald-100 text-emerald-800"
                              : "border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
                          }`}
                        >
                          {isQueued ? <Check className="h-3 w-3" /> : <PlusCircle className="h-3 w-3" />}
                          {isQueued ? "已加入追发池" : `按此方向追发 1 篇 (${c.nextTopicSuggestion.language.toUpperCase()})`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Channel ROI & Real Audited External Domains */}
      {((data.channelRoi && data.channelRoi.length > 0) ||
        (data.recentAuditedSites && data.recentAuditedSites.length > 0)) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              各推广渠道实际引流与体检转化排行（近 {days} 天）
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              基于独立 utm_source 与自然来路归因，直观对比哪个外部平台带来最多体检用户
            </p>
            {data.channelRoi && data.channelRoi.length > 0 ? (
              <div className="mt-3 max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">渠道名称</th>
                      <th className="py-2 pr-2 text-right">访问</th>
                      <th className="py-2 pr-2 text-right">免费体检</th>
                      <th className="py-2 text-right">体检转化率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.channelRoi.map((ch) => (
                      <tr key={ch.channel}>
                        <td className="py-2 pr-2 font-semibold text-slate-900">{ch.channel}</td>
                        <td className="py-2 pr-2 text-right font-bold text-slate-700">{ch.visits}</td>
                        <td className="py-2 pr-2 text-right font-bold text-emerald-700">{ch.audits}</td>
                        <td className="py-2 text-right font-semibold text-indigo-700">
                          {ch.auditRatePct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">暂无渠道引流归因记录。</p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              最近真实用户体检过的外部官网线索（{data.recentAuditedSites?.length || 0}）
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              实时掌握哪些公司和行业正在测自己的 AI 收录分，用来反哺下一批行业定向选题
            </p>
            {data.recentAuditedSites && data.recentAuditedSites.length > 0 ? (
              <div className="mt-3 max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">被测官网域名</th>
                      <th className="py-2 pr-2 text-right">AI 收录分</th>
                      <th className="py-2 pr-2">引流来源</th>
                      <th className="py-2 pr-2 text-right">合规跟进工具</th>
                      <th className="py-2 text-right">时间</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentAuditedSites.slice(0, 15).map((site, idx) => (
                      <tr key={`${site.domain}-${idx}`}>
                        <td className="py-2 pr-2 font-mono font-bold text-indigo-700">
                          <a
                            href={`/audit?url=${encodeURIComponent(`https://${site.domain}`)}&auto=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline"
                          >
                            {site.domain}
                          </a>
                        </td>
                        <td className="py-2 pr-2 text-right">
                          {site.score !== null ? (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                site.score >= 80
                                  ? "bg-emerald-50 text-emerald-700"
                                  : site.score >= 55
                                    ? "bg-amber-50 text-amber-800"
                                    : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {site.score}/100
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 pr-2 text-[11px] text-slate-600">{site.source}</td>
                        <td className="py-2 pr-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                const reportUrl = `https://geo.workagentpro.com/audit?url=${encodeURIComponent(`https://${site.domain}`)}&auto=1&utm_source=audited_followup`;
                                const scoreLabel = site.score !== null ? `${site.score}/100 分` : "待补测";
                                const script =
                                  site.locale === "en"
                                    ? `Hi team at ${site.domain} — saw someone recently checked your site's AI search readiness (${scoreLabel}). Here's the live reproducible report + free copy-paste robots.txt & /llms.txt fix kit (no signup needed): ${reportUrl}`
                                    : `您好，看到贵司官网 ${site.domain} 刚在 WorkAgent GEO 测出 AI 搜索收录分 ${scoreLabel}，这里为您保留了在线复测报告与可直接复制粘贴的 robots.txt + /llms.txt 免费修复代码包（免注册查看，留邮箱还可自动发完整清单给技术同事）：${reportUrl}`;
                                await navigator.clipboard.writeText(script);
                                setCopiedSiteDomain(site.domain);
                                onNotify(`已复制 ${site.domain} 的合规体检复盘话术与在线报告链！`);
                                setTimeout(() => setCopiedSiteDomain(null), 2200);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                              title="复制给该官网的免费体检复盘话术（可发到对方官方客服/公众号/私信）"
                            >
                              {copiedSiteDomain === site.domain ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedSiteDomain === site.domain ? "已复制" : "复盘话术"}
                            </button>
                            <a
                              href={`https://${site.domain}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
                              title="打开对方官网查找官方公开联系渠道（客服/联系我们）"
                            >
                              官网
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          </div>
                        </td>
                        <td className="py-2 text-right text-[10px] text-slate-400">
                          {new Date(site.createdAt).toLocaleDateString("zh-CN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">
                当前周期暂无外部官网体检记录，首页首屏体检入口上线后将自动汇总在这里。
              </p>
            )}
          </div>
        </div>
      )}

      {/* GitHub Open-Source Traffic (Stars / Clones / Views) & Commercial Value Assessment */}
      {data.githubMetrics && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Github className="h-4 w-4 text-slate-900" />
                GitHub 开源数据与项目商业价值评估
                <a
                  href={data.githubMetrics.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 hover:bg-indigo-50"
                >
                  {data.githubMetrics.repo}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                自动追踪 Stars、Forks、近 14 天页面浏览与 Git 克隆趋势（按日永久存档至 SQLite，突破 GitHub 14 天清除限制），并结合营收与用户量客观评估商业价值。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  data.githubMetrics.trafficAccess === "live_token"
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                }`}
              >
                {data.githubMetrics.trafficAccess === "live_token"
                  ? "✓ 实时 Traffic API 已连通"
                  : data.githubMetrics.trafficAccess === "cached_snapshot"
                    ? "使用本地存档快照"
                    : "仅公开指标（未配 Traffic Token）"}
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void load(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                同步 GitHub
              </button>
            </div>
          </div>

          {/* 5 GitHub & Commercial KPIs */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
                <span>GitHub Stars</span>
                <Star className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900">
                {data.githubMetrics.stars}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                Watchers {data.githubMetrics.watchers} · Issues {data.githubMetrics.openIssues}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>Forks / 二开</span>
                <GitFork className="h-3.5 w-3.5 text-indigo-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-slate-900">
                {data.githubMetrics.forks}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                Releases {data.githubMetrics.releasesCount}
                {data.githubMetrics.latestReleaseTag ? ` · ${data.githubMetrics.latestReleaseTag}` : ""}
              </div>
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-sky-900">
                <span>近 14 天页面浏览</span>
                <Eye className="h-3.5 w-3.5 text-sky-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-sky-800">
                {data.githubMetrics.views14d !== null ? data.githubMetrics.views14d : "—"}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-600">
                独立访客{" "}
                <strong>
                  {data.githubMetrics.uniqueViews14d !== null
                    ? data.githubMetrics.uniqueViews14d
                    : "—"}
                </strong>{" "}
                人（真实开发者发现指标）
              </div>
            </div>

            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-violet-900">
                <span>近 14 天 Git 克隆</span>
                <Terminal className="h-3.5 w-3.5 text-violet-600" />
              </div>
              <div className="mt-1.5 text-2xl font-black text-violet-800">
                {data.githubMetrics.clones14d !== null ? data.githubMetrics.clones14d : "—"}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-600">
                独立克隆源{" "}
                <strong>
                  {data.githubMetrics.uniqueCloners14d !== null
                    ? data.githubMetrics.uniqueCloners14d
                    : "—"}
                </strong>
                {data.githubMetrics.commercial.ciOrBotDominatedClones ? "（含 CI/扫描器）" : ""}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-emerald-900">
                <span>综合商业成熟度</span>
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-emerald-700">
                  {data.githubMetrics.commercial.overallScore}
                </span>
                <span className="text-xs font-bold text-slate-400">/ 100</span>
              </div>
              <div className="mt-0.5 truncate text-[10px] font-semibold text-emerald-800" title={data.githubMetrics.commercial.stageLabel}>
                {data.githubMetrics.commercial.stageLabel}
              </div>
            </div>
          </div>

          {/* Anti-Illusion Clone Reality Diagnosis */}
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
              data.githubMetrics.commercial.ciOrBotDominatedClones
                ? "border-amber-200 bg-amber-50/70 text-amber-950"
                : "border-indigo-200 bg-indigo-50/50 text-slate-800"
            }`}
          >
            <AlertTriangle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                data.githubMetrics.commercial.ciOrBotDominatedClones
                  ? "text-amber-600"
                  : "text-indigo-600"
              }`}
            />
            <div>
              <div className="font-extrabold">
                {data.githubMetrics.commercial.ciOrBotDominatedClones
                  ? "克隆数据去水分提醒（避免误判自然热度）"
                  : "GitHub 真实活跃度诊断"}
              </div>
              <p className="mt-0.5">{data.githubMetrics.commercial.cloneRealitySummary}</p>
            </div>
          </div>

          {/* 4-Dimension Commercial Value Scorecard + 14-Day Clones/Views Trend */}
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
              <div className="text-xs font-extrabold text-slate-900">
                商业价值 4 维拆解（代码资产 vs 社区口碑 vs 变现验证）
              </div>
              <div className="mt-3 space-y-3">
                {data.githubMetrics.commercial.dimensions.map((dim) => (
                  <div key={dim.id}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{dim.label}</span>
                      <span
                        className={`font-mono font-extrabold ${
                          dim.score >= 70
                            ? "text-emerald-700"
                            : dim.score >= 35
                              ? "text-indigo-700"
                              : "text-amber-700"
                        }`}
                      >
                        {dim.score}/100
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${
                          dim.score >= 70
                            ? "bg-emerald-500"
                            : dim.score >= 35
                              ? "bg-indigo-500"
                              : "bg-amber-400"
                        }`}
                        style={{ width: `${Math.max(4, dim.score)}%` }}
                      />
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{dim.detail}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-700">
                <strong className="text-slate-900">商业估值参考：</strong>
                {data.githubMetrics.commercial.valuationNote}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  近 14 天克隆与页面访问明细（含来路与热门路径）
                </div>
                {data.githubMetrics.clonesSeries.length > 0 ? (
                  <div className="mt-3">
                    <div className="flex items-end gap-1.5 h-24">
                      {data.githubMetrics.clonesSeries.slice(-14).map((pt) => {
                        const maxClone = Math.max(
                          1,
                          ...data.githubMetrics!.clonesSeries.map((x) => x.count)
                        );
                        const hPct = Math.max(4, Math.round((pt.count / maxClone) * 100));
                        return (
                          <div
                            key={pt.date}
                            title={`${pt.date}: ${pt.count} 次克隆 (${pt.uniques} 独立源)`}
                            className="flex flex-1 flex-col items-center gap-1"
                          >
                            <div
                              className="w-full rounded-t bg-violet-500/80 transition hover:bg-violet-600"
                              style={{ height: `${pt.count > 0 ? hPct : 3}%` }}
                            />
                            <span className="text-[9px] text-slate-400">
                              {pt.date.slice(8)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                      <span>柱高 = 每日 Git 克隆次数（悬停看独立克隆源）</span>
                      <span>
                        热门路径：
                        {data.githubMetrics.popularPaths.length > 0
                          ? data.githubMetrics.popularPaths
                              .slice(0, 2)
                              .map((p) => `${p.title || p.path}(${p.uniques})`)
                              .join(" · ")
                          : "暂无"}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] text-slate-500">
                    暂无 14 天每日克隆曲线（点击右上角「同步 GitHub」拉取最新数据）。
                  </p>
                )}

                {data.githubMetrics.referrers.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-600">GitHub 外部来路：</span>
                    {data.githubMetrics.referrers.map((ref) => (
                      <span
                        key={ref.referrer}
                        className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                      >
                        {ref.referrer} ({ref.uniques}人 / {ref.count}次)
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <div className="text-[11px] font-extrabold text-emerald-900">
                  🚀 拉升项目商业价值的 3 个核心里程碑
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-emerald-950">
                  {data.githubMetrics.commercial.nextMilestones.map((m, idx) => (
                    <li key={idx}>• {m}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Granular Real Human Reader Country & IP Origin Telemetry */}
      {data.humanReaderGeo && (
        <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <MapPin className="h-4 w-4 text-sky-600" />
                真实个人阅读来源 · IP 国家 / 城市与企业网络分布（近 {days} 天）
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                自动剔除已知 AI 爬虫与机器抓取，解析真实个人阅读/体检访客的 IP 所在国家、城市与运营商/企业网络，帮助识别 B2B 公司本地访问。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-800 ring-1 ring-sky-200">
                已识别国家：{data.humanReaderGeo.uniqueCountriesCount} 个
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                带 IP 样本：{data.humanReaderGeo.trackedIpEventsCount} 次
              </span>
            </div>
          </div>

          {data.humanReaderGeo.countries.length > 0 ? (
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {data.humanReaderGeo.countries.slice(0, 10).map((c) => (
                <div
                  key={c.countryCode}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-extrabold text-slate-900">
                      {c.flag} {c.countryName}
                    </span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                      {c.countryCode}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-lg font-black text-indigo-700">{c.total}</span>
                    <span className="text-[10px] text-slate-500">
                      阅读 {c.readers} · 体检 {c.audits}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>独立 IP {c.uniqueIps}</span>
                    {c.realOfficeHits > 0 && (
                      <span className="font-bold text-emerald-700">
                        🏢 本地/企业 {c.realOfficeHits}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
              新上线的 IP 国家/城市追踪将从本次版本起实时记录每一位真实个人读者和体检访客（历史旧记录无 IP 归属）。
            </div>
          )}

          {data.humanReaderGeo.recentReaders.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">IP 国家 / 城市</th>
                    <th className="py-2 pr-2">网络 / 公司属性</th>
                    <th className="py-2 pr-2">引流来源</th>
                    <th className="py-2 pr-2">访问路径 / 体检域名</th>
                    <th className="py-2 text-right">时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.humanReaderGeo.recentReaders.slice(0, 15).map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap py-2 pr-2 font-bold text-slate-800">
                        <span>{r.flag}</span>{" "}
                        <span>{r.countryName}</span>
                        {r.city ? (
                          <span className="ml-1 font-normal text-slate-500">· {r.city}</span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex flex-wrap items-center gap-1">
                          {r.countryCode ? (
                            r.isLikelyRealOffice ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                <Building2 className="h-2.5 w-2.5" />
                                公司/本地网络
                              </span>
                            ) : r.isCloudAsn ? (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                机房/代理
                              </span>
                            ) : null
                          ) : null}
                          {r.org && (
                            <span className="max-w-[180px] truncate text-[11px] text-slate-500" title={r.org}>
                              {r.org}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-2 text-[11px] text-slate-600">
                        {r.source}
                      </td>
                      <td className="py-2 pr-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-700">{r.path}</span>
                          {r.auditedDomain && (
                            <>
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                                {r.auditedDomain}
                              </span>
                              <a
                                href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${r.auditedDomain.replace(/\.(com|io|ai|co|net|org|cn)$/i, "")} (CMO OR "VP Marketing" OR "Head of Growth" OR Founder)`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100"
                              >
                                <Linkedin className="h-2.5 w-2.5" />
                                领英找人
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2 text-right text-[10px] text-slate-400">
                        {new Date(r.createdAt).toLocaleString("zh-CN", {
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 14-Day Visual Daily Trend */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">近 14 天日访问量与 AI 爬虫趋势</h2>
            <p className="text-[11px] text-slate-500">蓝色 = 人工页面浏览（文章/报告）· 绿色 = AI / 搜索引擎爬虫抓取</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-indigo-700">
              <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" /> 人工浏览
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> 爬虫抓取
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-2 sm:grid-cols-14">
          {recent14.map((d) => {
            const hPct = Math.round((d.humanViews / maxDayTotal) * 100);
            const cPct = Math.round((d.crawlerHits / maxDayTotal) * 100);
            return (
              <div key={d.date} className="flex flex-col items-center">
                <div className="text-[10px] font-bold text-slate-700">{d.humanViews + d.crawlerHits}</div>
                <div
                  title={`${d.date}: 人工浏览 ${d.humanViews}, 爬虫 ${d.crawlerHits}, 体检 ${d.audits}, 新用户 ${d.newUsers}`}
                  className="mt-1 flex h-24 w-full max-w-8 flex-col justify-end overflow-hidden rounded-md bg-slate-100"
                >
                  {cPct > 0 && (
                    <div
                      style={{ height: `${Math.max(6, cPct)}%` }}
                      className="w-full bg-emerald-500 transition-all"
                    />
                  )}
                  {hPct > 0 && (
                    <div
                      style={{ height: `${Math.max(6, hPct)}%` }}
                      className="w-full bg-indigo-500 transition-all"
                    />
                  )}
                </div>
                <div className="mt-1 text-[10px] font-mono text-slate-400">{d.date.slice(5)}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Indexing Coverage + Multi-Channel Distribution */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">搜索引擎 & AI 爬虫抓取收录覆盖（近 {days} 天）</h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            按引擎统计总抓取频次与已抓去重页面数（基于真实 User-Agent 日志）
          </p>
          {indexing.crawlerCoverage.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">爬虫引擎</th>
                    <th className="py-2 pr-2">抓取次数</th>
                    <th className="py-2 pr-2">覆盖独立页面</th>
                    <th className="py-2">最近来访</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {indexing.crawlerCoverage.map((bot) => (
                    <tr key={bot.botName}>
                      <td className="py-2 pr-2 font-mono font-bold text-slate-900">{bot.botName}</td>
                      <td className="py-2 pr-2 font-bold text-emerald-700">{bot.hits}</td>
                      <td className="py-2 pr-2 font-semibold text-indigo-700">{bot.distinctPaths} 页</td>
                      <td className="py-2 text-[11px] text-slate-500">
                        {new Date(bot.lastSeen).toLocaleString("zh-CN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">当前周期内暂未记录到 AI 或搜索引擎爬虫请求。</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">多渠道官方 API 分发成果（全周期）</h2>
          <p className="mt-0.5 text-[11px] text-slate-500">各渠道成功联发的真实文章数与最近一次推送时间</p>
          {channelReach.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">分发渠道</th>
                    <th className="py-2 pr-2">类型</th>
                    <th className="py-2 pr-2">成功发文</th>
                    <th className="py-2">最近发文</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {channelReach.map((c) => (
                    <tr key={`${c.platformName}-${c.platformType}`}>
                      <td className="py-2 pr-2 font-semibold text-slate-900">{c.platformName}</td>
                      <td className="py-2 pr-2 font-mono text-[11px] text-slate-500">{c.platformType}</td>
                      <td className="py-2 pr-2 font-bold text-emerald-700">
                        {c.publishedCount} <span className="font-normal text-slate-400">/ {c.totalOrders}</span>
                      </td>
                      <td className="py-2 text-[11px] text-slate-500">
                        {c.lastPublishedAt ? new Date(c.lastPublishedAt).toLocaleString("zh-CN") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">暂无渠道联发记录。</p>
          )}
        </div>
      </div>

      {/* Top Pages & Traffic Sources */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">热门页面访问排行 Top 15（近 {days} 天）</h2>
          <div className="mt-3 max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-2">路径</th>
                  <th className="py-2 pr-2 text-right">人工</th>
                  <th className="py-2 pr-2 text-right">爬虫</th>
                  <th className="py-2 text-right">合计</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topPages.map((p) => (
                  <tr key={p.path}>
                    <td className="max-w-xs truncate py-2 pr-2 font-mono text-[11px] text-slate-800" title={p.path}>
                      {p.path}
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold text-indigo-700">{p.humanViews}</td>
                    <td className="py-2 pr-2 text-right font-semibold text-emerald-700">{p.crawlerHits}</td>
                    <td className="py-2 text-right font-bold text-slate-900">{p.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">流量来源与引流归因（UTM / Referrer）</h2>
          {sourceBreakdown.length > 0 ? (
            <div className="mt-3 max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">来源 / 媒介</th>
                    <th className="py-2 pr-2">Referrer</th>
                    <th className="py-2 pr-2 text-right">访问</th>
                    <th className="py-2 text-right">体检/线索</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sourceBreakdown.map((s, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2 font-mono text-[11px]">
                        {s.source || "—"} / {s.medium || "—"}
                      </td>
                      <td className="py-2 pr-2 font-mono text-[11px] text-slate-600">{s.referrerHost || "—"}</td>
                      <td className="py-2 pr-2 text-right font-bold text-slate-900">{s.events}</td>
                      <td className="py-2 text-right font-semibold text-emerald-700">
                        {s.audits} / {s.leads}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">暂无带 UTM 或 Referrer 的外部来源记录。</p>
          )}
        </div>
      </div>

      {/* Live Stripe Orders + Inbound Leads */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Stripe 实付订单明细（共 {overview.stripePaidOrders} 笔 · ${overview.stripeRevenueUsd.toFixed(2)}）
          </h2>
          {recentPayments.length > 0 ? (
            <div className="mt-3 max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">买家邮箱</th>
                    <th className="py-2 pr-2">SKU</th>
                    <th className="py-2 pr-2">金额</th>
                    <th className="py-2">入账结果</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentPayments.map((p) => (
                    <tr key={p.eventId}>
                      <td className="py-2 pr-2 font-mono text-[11px] text-slate-800">{p.buyerEmail}</td>
                      <td className="py-2 pr-2 font-mono font-bold text-indigo-700">{p.productSku}</td>
                      <td className="py-2 pr-2 font-bold text-emerald-700">${p.amountUsd.toFixed(2)}</td>
                      <td className="max-w-44 truncate py-2 font-mono text-[10px] text-slate-500" title={p.actionTaken}>
                        {p.actionTaken}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">暂无 Stripe 实付回执。</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">潜客线索与咨询列表（{recentLeads.length}）</h2>
          {recentLeads.length > 0 ? (
            <div className="mt-3 max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">公司 / 邮箱</th>
                    <th className="py-2 pr-2">官网 / 评分</th>
                    <th className="py-2">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentLeads.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-2">
                        <div className="font-semibold text-slate-900">{l.companyName || l.contactName || "访客"}</div>
                        <div className="font-mono text-[11px] text-slate-500">{l.email}</div>
                      </td>
                      <td className="py-2 pr-2">
                        <div className="max-w-40 truncate font-mono text-[11px] text-slate-600">{l.websiteUrl || "—"}</div>
                        {l.auditScore !== null && (
                          <div className="text-[10px] font-bold text-indigo-700">体检 {l.auditScore}/100</div>
                        )}
                      </td>
                      <td className="py-2">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {l.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">暂无留资记录。</p>
          )}
        </div>
      </div>
    </div>
  );
}
