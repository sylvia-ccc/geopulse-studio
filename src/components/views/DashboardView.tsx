"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Gift,
  Globe2,
  Loader2,
  Radar,
  Rocket,
  Send,
  Sparkles,
} from "lucide-react";
import type { BrandProfile, GeoArticle, PlanQuota, PublishLog } from "@/types/geo";
import { AI_ENGINE_LIST } from "@/lib/geo/weights";

interface ReferralSummary {
  referralCode: string;
  referredCount: number;
  rewardedCreditsTotal: number;
  monthlyRewardedCount: number;
  monthlyCap: number;
}

interface Props {
  brands: BrandProfile[];
  articles: GeoArticle[];
  logs: PublishLog[];
  quota: PlanQuota;
  locale?: "en" | "zh";
  referral?: ReferralSummary | null;
  usage: {
    brandsCount: number;
    articlesTotal: number;
    articlesThisMonth: number;
    publishedCount: number;
    channelsCount: number;
    avgGeoScore: number;
    citationHitRate: number;
    citationsCount: number;
  };
  onNavigate: (tab: string, articleId?: string, brandId?: string) => void;
  onRefresh?: () => Promise<void>;
  onNotify?: (msg: string, type?: "success" | "error") => void;
}

export function DashboardView({
  brands,
  articles,
  logs,
  quota,
  locale = "zh",
  referral,
  usage,
  onNavigate,
  onRefresh,
  onNotify,
}: Props) {
  const isEn = locale === "en";
  const [quickUrl, setQuickUrl] = useState("");
  const [quickName, setQuickName] = useState("");
  const [quickOneLiner, setQuickOneLiner] = useState("");
  const [quickArchetype, setQuickArchetype] = useState<
    "comparison_matrix" | "howto_playbook" | "faq_hub"
  >("comparison_matrix");
  const [quickBusy, setQuickBusy] = useState(false);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const handleQuickStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUrl.trim() && !(quickName.trim() && quickOneLiner.trim())) {
      onNotify?.(
        isEn
          ? "Enter your website URL, or a brand name + one-line description."
          : "请填写官网网址，或输入品牌名与一句话简介",
        "error"
      );
      return;
    }
    setQuickBusy(true);
    try {
      let brandPayload = {
        name: quickName.trim(),
        companyName: quickName.trim(),
        productName: quickName.trim(),
        category: isEn ? "Digital Product / SaaS" : "数字化产品与服务",
        oneLiner: quickOneLiner.trim(),
        targetAudience: isEn ? "Small teams, agencies & builders" : "中小企业、代理商与个人创作者",
        coreAdvantages: [quickOneLiner.trim() || "Fast zero-config setup"],
        proofPoints: [] as string[],
        pricingInfo: "",
        competitors: [] as string[],
        websiteUrl: quickUrl.trim(),
        forbiddenWords: [] as string[],
        regionFocus: isEn ? "Global" : "CN",
      };

      if (quickUrl.trim() && (!brandPayload.name || !brandPayload.oneLiner)) {
        const ingRes = await fetch("/api/brands/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: quickUrl.trim() }),
        });
        const ingData = await ingRes.json();
        if (ingRes.ok && ingData.draft) {
          brandPayload = {
            ...brandPayload,
            name: brandPayload.name || ingData.draft.name,
            companyName: brandPayload.companyName || ingData.draft.companyName || ingData.draft.name,
            productName: brandPayload.productName || ingData.draft.productName || ingData.draft.name,
            category: ingData.draft.category || brandPayload.category,
            oneLiner: brandPayload.oneLiner || ingData.draft.oneLiner,
            targetAudience: ingData.draft.targetAudience || brandPayload.targetAudience,
            coreAdvantages:
              Array.isArray(ingData.draft.coreAdvantages) && ingData.draft.coreAdvantages.length
                ? ingData.draft.coreAdvantages
                : brandPayload.coreAdvantages,
            websiteUrl: ingData.draft.websiteUrl || brandPayload.websiteUrl,
          };
        }
      }

      if (!brandPayload.name) {
        brandPayload.name = quickUrl.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").slice(0, 40) || "My Brand";
        brandPayload.companyName = brandPayload.name;
        brandPayload.productName = brandPayload.name;
      }
      if (!brandPayload.oneLiner) {
        brandPayload.oneLiner = `${brandPayload.name} — ${brandPayload.category}`;
      }

      // Reuse existing brand if user already hit brand quota, otherwise create a new brand
      let targetBrandId = brands[0]?.id || "";
      if (usage.brandsCount < quota.maxBrands) {
        const bRes = await fetch("/api/brands", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(brandPayload),
        });
        const bData = await bRes.json();
        if (!bRes.ok) throw new Error(bData.error || (isEn ? "Failed to create brand" : "创建品牌失败"));
        targetBrandId = bData.brand.id;
      } else if (!targetBrandId) {
        throw new Error(isEn ? "Brand slot limit reached" : "品牌槽位已达上限");
      }

      // Generate first zero-token structured GEO article
      const aRes = await fetch("/api/articles/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId: targetBrandId,
          archetype: quickArchetype,
          targetEngines: isEn ? ["chatgpt", "perplexity", "gemini"] : ["doubao", "deepseek", "chatgpt"],
          targetChannel: "geo_hub",
          preferBuiltin: true,
          autoPublish: false,
        }),
      });
      const aData = await aRes.json();
      if (!aRes.ok) throw new Error(aData.error || (isEn ? "Failed to generate draft" : "生成初稿失败"));
      await onRefresh?.();
      onNotify?.(
        isEn
          ? "Created brand + zero-token GEO draft! Review and click Publish when ready."
          : "已 1 键完成建档并零 Token 生成首篇 GEO 推广草稿，核对后即可发布！"
      );
      onNavigate("studio", aData.article?.id, targetBrandId);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : isEn ? "Quick start failed" : "快速上手执行失败", "error");
    } finally {
      setQuickBusy(false);
    }
  };

  const avgByEngine = AI_ENGINE_LIST.map((engine) => {
    const score =
      articles.length > 0
        ? Math.round(
            articles.reduce((acc, a) => acc + (a.engineScores[engine.id] ?? a.geoScore), 0) /
              articles.length
          )
        : 0;
    return { engine, score };
  });

  const siteOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://geo.workagentpro.com";
  const enRefLink = referral
    ? `${siteOrigin}/?lang=en&ref=${encodeURIComponent(referral.referralCode)}`
    : "";
  const zhRefLink = referral
    ? `${siteOrigin}/?ref=${encodeURIComponent(referral.referralCode)}`
    : "";

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-600 to-indigo-700 p-6 text-white shadow-sm md:flex-row md:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Sparkles className="h-3.5 w-3.5" />
            {quota.label}
          </div>
          <h1 className="mt-2.5 text-2xl font-bold tracking-tight">
            {isEn ? "GEO Workspace & Content Readiness Overview" : "GEO 品牌内容权重总览"}
          </h1>
          <p className="mt-1 text-sm text-indigo-100">
            {isEn
              ? "Run website audits with tailored remediation kits, generate zero-token structured GEO drafts, and publish via configured official APIs."
              : "支持 60 秒极速零 Token 出稿、定制技术修复代码包、公开 SSR 专栏托管与官方 API 多渠道发布。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate("audit")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/25"
          >
            <Globe2 className="h-4 w-4" />
            {isEn ? "Site Audit & Fix Kit" : "官网体检与修复包"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("studio")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-50"
          >
            <Sparkles className="h-4 w-4" />
            {isEn ? "Open Content Studio" : "进入 GEO 创作工坊"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 60-Second Zero-Friction Quick Start Wizard */}
      <form
        onSubmit={handleQuickStart}
        className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-indigo-50/40 p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              <Rocket className="h-3.5 w-3.5" />
              {isEn
                ? "60-Second Quick Start · Zero API Key / Zero Server Token Cost"
                : "60 秒一键极速上手 · 免 API Key · 0 Token 消耗"}
            </div>
            <h2 className="mt-1.5 text-base font-extrabold text-slate-900">
              {isEn
                ? "Paste your URL (or 1-line intro) → Create brand & first GEO draft in one click"
                : "只需贴官网或写一句话 → 1 键建档并生成你的第一篇 GEO 推广草稿"}
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {isEn
              ? `Monthly quota: ${usage.articlesThisMonth} / ${quota.maxArticlesPerMonth}`
              : `本月已用：${usage.articlesThisMonth} / ${quota.maxArticlesPerMonth} 篇`}
          </span>
        </div>

        <div className="mt-3.5 grid gap-2.5 md:grid-cols-12">
          <input
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder={
              isEn
                ? "Website URL (optional, auto-extracts brand)"
                : "官网链接（选填，填了自动抓简介）"
            }
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500 md:col-span-3"
          />
          <input
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder={isEn ? "Brand name (if no URL)" : "品牌名（不填网址时填）"}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500 md:col-span-2"
          />
          <input
            value={quickOneLiner}
            onChange={(e) => setQuickOneLiner(e.target.value)}
            placeholder={
              isEn
                ? "One-line summary of your product"
                : "一句话说明你做什么、面向谁"
            }
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500 md:col-span-3"
          />
          <select
            value={quickArchetype}
            onChange={(e) =>
              setQuickArchetype(
                e.target.value as "comparison_matrix" | "howto_playbook" | "faq_hub"
              )
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-indigo-500 md:col-span-2"
          >
            <option value="comparison_matrix">{isEn ? "Comparison Guide" : "竞品对比指南"}</option>
            <option value="howto_playbook">{isEn ? "4-Step Playbook" : "4 步实操手册"}</option>
            <option value="faq_hub">{isEn ? "Buyer FAQ Hub" : "客户高频问答"}</option>
          </select>
          <button
            type="submit"
            disabled={quickBusy}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 md:col-span-2"
          >
            {quickBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {isEn ? "1-Click Generate" : "1 键生成草稿"}
          </button>
        </div>
      </form>

      {/* Referral / Invite Loop Card (Zero LLM Token Cost) */}
      {referral && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Gift className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {isEn
                    ? "Invite Friends & Earn Free Publishing Credits (+20 You / +10 Friend)"
                    : "邀请新用户双方互赠免费积分（你得 +20 积分 / 好友得 +10 积分）"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEn
                    ? `Your code: ${referral.referralCode} · Invited: ${referral.referredCount} · Earned: +${referral.rewardedCreditsTotal} credits (${referral.monthlyRewardedCount}/${referral.monthlyCap} rewarded this month)`
                    : `专属邀请码：${referral.referralCode} · 已成功邀请 ${referral.referredCount} 人 · 累计获赠 +${referral.rewardedCreditsTotal} 积分（本月奖励名额 ${referral.monthlyRewardedCount}/${referral.monthlyCap}）`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(enRefLink);
                  setCopiedRef("en");
                  onNotify?.(isEn ? "Copied English invite link!" : "已复制英文专属邀请链接");
                  setTimeout(() => setCopiedRef(null), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
              >
                {copiedRef === "en" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {isEn ? "Copy EN Invite Link" : "复制英文邀请链"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(zhRefLink);
                  setCopiedRef("zh");
                  onNotify?.(isEn ? "Copied Chinese invite link!" : "已复制中文专属邀请链接");
                  setTimeout(() => setCopiedRef(null), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                {copiedRef === "zh" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {isEn ? "Copy ZH Invite Link" : "复制中文邀请链"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>平均 GEO 权重评分</span>
            <BarChart3 className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {usage.avgGeoScore}
            </span>
            <span className="text-xs font-medium text-slate-400">/ 100</span>
          </div>
          <p className="mt-1.5 text-xs text-emerald-600">
            {usage.avgGeoScore >= 85
              ? "优秀 · 具备高 AI 摘录就绪度"
              : usage.avgGeoScore >= 70
                ? "良好 · 建议进入工坊一键补全"
                : "待生成首篇高权重内容"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>已发布收录文章</span>
            <Globe2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {usage.publishedCount}
            </span>
            <span className="text-xs font-medium text-slate-400">
              / 共 {usage.articlesTotal} 篇
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-3 text-xs">
            <Link href="/hub" target="_blank" className="font-medium text-indigo-600 hover:underline">
              查看公开专栏 ↗
            </Link>
            <a href="/llms.txt" target="_blank" className="text-slate-500 hover:text-indigo-600">
              /llms.txt
            </a>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>AI 回答品牌提及率</span>
            <Radar className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {usage.citationHitRate}%
            </span>
            <span className="text-xs font-medium text-slate-400">
              ({usage.citationsCount} 次监测)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("monitor")}
            className="mt-1.5 text-xs font-medium text-indigo-600 hover:underline"
          >
            前往 AI 收录监测台 →
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>本月套餐配额</span>
            <FileText className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {usage.articlesThisMonth}
            </span>
            <span className="text-xs font-medium text-slate-400">
              / {quota.maxArticlesPerMonth} 篇
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            品牌槽位：{usage.brandsCount} / {quota.maxBrands} 个
          </p>
        </div>
      </div>

      {/* Main 2-Column Section */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* 5 AI Engines Readiness */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">5 大 AI 引擎平均收录就绪度</h2>
          <p className="mt-1 text-xs text-slate-500">
            基于您当前所有内容按各引擎独立权重矩阵测算
          </p>
          <div className="mt-5 space-y-4">
            {avgByEngine.map(({ engine, score }) => (
              <div key={engine.id}>
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">{engine.name}</span>
                    <span className="ml-2 text-[11px] text-slate-400">
                      {engine.region === "CN" ? "国内" : "海外"}
                    </span>
                  </div>
                  <span
                    className={`font-bold ${
                      score >= 85
                        ? "text-emerald-600"
                        : score >= 70
                          ? "text-indigo-600"
                          : "text-amber-600"
                    }`}
                  >
                    {score} 分
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      score >= 85
                        ? "bg-emerald-500"
                        : score >= 70
                          ? "bg-indigo-600"
                          : "bg-amber-500"
                    }`}
                    style={{ width: `${score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Articles */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">近期 GEO 文章资产</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                点击任意文章进入双栏实时诊断编辑，或直接打开公开托管页面
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("publish")}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              全部文章与发布 →
            </button>
          </div>

          {articles.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">还没有生成 GEO 文章</p>
              <button
                type="button"
                onClick={() => onNavigate("studio")}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                立即生成第一篇
              </button>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {articles.slice(0, 5).map((art) => {
                const b = brands.find((x) => x.id === art.brandId);
                return (
                  <div
                    key={art.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            art.status === "published"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {art.status === "published" ? "已上线" : "草稿"}
                        </span>
                        {b && (
                          <span className="font-medium text-indigo-600">{b.name}</span>
                        )}
                        <span className="font-semibold text-slate-700">
                          GEO {art.geoScore} 分
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate("studio", art.id)}
                        className="mt-1 block w-full max-w-full truncate text-left text-sm font-bold text-slate-900 hover:text-indigo-600"
                        title={art.title}
                      >
                        {art.title}
                      </button>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate("studio", art.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        诊断编辑
                      </button>
                      {art.status === "published" && (
                        <a
                          href={`/p/${art.slug}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          公开页
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Publish Logs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Send className="h-4 w-4 text-indigo-600" />
            最近发布与 AI 索引同步记录
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("publish")}
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            管理分发渠道 →
          </button>
        </div>
        {logs.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">暂无发布记录</p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {logs.slice(0, 4).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    className={`h-4 w-4 ${
                      log.status === "success" ? "text-emerald-600" : "text-rose-500"
                    }`}
                  />
                  <div>
                    <span className="font-semibold text-slate-800">{log.channelName}</span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="text-slate-600">{log.articleTitle || log.articleId}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-slate-500">
                  <span>{log.message}</span>
                  <span className="text-slate-400">
                    {new Date(log.createdAt).toLocaleString("zh-CN")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
