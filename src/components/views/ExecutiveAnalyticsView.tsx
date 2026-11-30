"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  CreditCard,
  Globe2,
  Loader2,
  RefreshCw,
  Send,
  TrendingUp,
  Users,
} from "lucide-react";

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
}

export function ExecutiveAnalyticsView({ onNotify }: Props) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [pushingIndexNow, setPushingIndexNow] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?days=${days}`, { cache: "no-store" });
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
            onClick={() => void handlePushIndexNow()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {pushingIndexNow ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            一键推送 IndexNow 收录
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
