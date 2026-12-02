"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Gift,
  Globe2,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Radar,
  Rocket,
  Send,
  Settings,
  Shield,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  AdminPermission,
  BrandProfile,
  CitationCheck,
  CommercialSiteSettings,
  GeoArticle,
  PlanQuota,
  PlanTier,
  PublishChannelConfig,
  PublishLog,
  UserRole,
} from "@/types/geo";
import { DashboardView } from "./views/DashboardView";
import { PageGuideBanner } from "./PageGuideBanner";
import { ChinaPayCheckoutButton } from "./ChinaPayCheckoutButton";
import { StripeCheckoutButton } from "./StripeCheckoutButton";

const TabLoader = () => (
  <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-xs font-medium text-slate-500">
    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
    Loading module...
  </div>
);

const BrandsView = dynamic(() => import("./views/BrandsView").then((m) => m.BrandsView), { loading: TabLoader });
const StudioView = dynamic(() => import("./views/StudioView").then((m) => m.StudioView), { loading: TabLoader });
const PublishView = dynamic(() => import("./views/PublishView").then((m) => m.PublishView), { loading: TabLoader });
const MarketplaceView = dynamic(() => import("./views/MarketplaceView").then((m) => m.MarketplaceView), { loading: TabLoader });
const OutreachView = dynamic(() => import("./views/OutreachView").then((m) => m.OutreachView), { loading: TabLoader });
const MonitorView = dynamic(() => import("./views/MonitorView").then((m) => m.MonitorView), { loading: TabLoader });
const SiteAuditView = dynamic(() => import("./views/SiteAuditView").then((m) => m.SiteAuditView), { loading: TabLoader });
const SettingsView = dynamic(() => import("./views/SettingsView").then((m) => m.SettingsView), { loading: TabLoader });

interface MeResponse {
  user: {
    id: string;
    email: string;
    name: string;
    company: string;
    role: UserRole;
    isSuperAdmin?: boolean;
    adminPermissions?: AdminPermission[];
    plan: PlanTier;
    planExpiresAt: string | null;
    creditsBalance: number;
    apiKey: string;
    llmProvider: "none" | "openai" | "deepseek" | "gemini" | "custom";
    llmBaseUrl: string;
    llmApiKeyMasked: string;
    hasLlmApiKey: boolean;
    serverLlmEnabled: boolean;
    llmModel: string;
  };
  quota: PlanQuota;
  managedLlm?: {
    enabled: boolean;
    configured: boolean;
    provider: "deepseek" | "gemini" | "openai" | "custom";
    model: string;
    creditCost: number;
  };
  unclaimedWelcomeGift?: {
    code: string;
    creditsAmount: number;
  } | null;
  referral?: {
    referralCode: string;
    referredCount: number;
    rewardedCreditsTotal: number;
    monthlyRewardedCount: number;
    monthlyCap: number;
  };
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
}

type TabId =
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

interface NavItemDef {
  id: TabId;
  label: string;
  labelEn: string;
  badgeZh?: string;
  badgeEn?: string;
  icon: typeof LayoutDashboard;
}

interface NavGroupDef {
  id: string;
  titleZh: string;
  titleEn: string;
  items: NavItemDef[];
}

const BASE_NAV_GROUPS: NavGroupDef[] = [
  {
    id: "diagnose",
    titleZh: "效果与官网诊断",
    titleEn: "Growth & Site Audit",
    items: [
      { id: "dashboard", label: "效果与收录看板", labelEn: "Growth & Indexing", icon: LayoutDashboard },
      { id: "audit", label: "官网 AI 收录诊断", labelEn: "Site AI Audit", icon: Globe2 },
      { id: "brands", label: "品牌事实库建模", labelEn: "Brand Fact Profiles", icon: Building2 },
    ],
  },
  {
    id: "growth",
    titleZh: "权重提分与分发",
    titleEn: "Authority & Distribution",
    items: [
      { id: "studio", label: "GEO 权重文章撰写", labelEn: "GEO Authority Writer", icon: Sparkles },
      {
        id: "marketplace",
        label: "全平台高权分发",
        labelEn: "High-Authority Syndication",
        badgeZh: "省心",
        badgeEn: "Hot",
        icon: Rocket,
      },
      { id: "publish", label: "自有媒体同步", labelEn: "Own Media Sync", icon: Send },
    ],
  },
  {
    id: "results",
    titleZh: "收录监测与线索",
    titleEn: "Citations & Leads",
    items: [
      { id: "monitor", label: "AI 引用排名监测", labelEn: "AI Citation Rank", icon: Radar },
      { id: "outreach", label: "潜在客户线索库", labelEn: "Prospect Leads", icon: Mail },
    ],
  },
  {
    id: "account",
    titleZh: "账号与接入设置",
    titleEn: "Account & Settings",
    items: [{ id: "settings", label: "套餐与大模型设置", labelEn: "Plan & LLM Setup", icon: Settings }],
  },
];

export function AppShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRedeemCode = (searchParams.get("redeem") || "").trim().toUpperCase().slice(0, 64);
  const initialTab =
    (searchParams.get("tab") as TabId) || (initialRedeemCode ? "marketplace" : "dashboard");
  const explicitLang = searchParams.get("lang");
  const initialLocale: "en" | "zh" = explicitLang === "en" ? "en" : "zh";

  const [tab, setTab] = useState<TabId>(initialTab);
  const [locale, setLocale] = useState<"en" | "zh">(initialLocale);

  const switchLocale = useCallback((next: "en" | "zh") => {
    setLocale(next);
    if (typeof document !== "undefined") {
      document.cookie = `geo_lang=${next}; path=/; max-age=31536000; samesite=lax`;
    }
  }, []);

  useEffect(() => {
    if (explicitLang === "en" || explicitLang === "zh") {
      if (typeof document !== "undefined") {
        document.cookie = `geo_lang=${explicitLang}; path=/; max-age=31536000; samesite=lax`;
      }
      return;
    }
    if (typeof document !== "undefined") {
      const m = document.cookie.match(/(?:^|;\s*)geo_lang=(en|zh)(?:;|$)/i);
      if (m?.[1]) {
        setLocale(m[1].toLowerCase() === "en" ? "en" : "zh");
        return;
      }
    }
    if (typeof navigator !== "undefined" && navigator.language && !/^zh/i.test(navigator.language)) {
      setLocale("en");
    }
  }, [explicitLang]);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [brands, setBrands] = useState<BrandProfile[]>([]);
  const [articles, setArticles] = useState<GeoArticle[]>([]);
  const [channels, setChannels] = useState<PublishChannelConfig[]>([]);
  const [logs, setLogs] = useState<PublishLog[]>([]);
  const [checks, setChecks] = useState<CitationCheck[]>([]);
  const [plans, setPlans] = useState<PlanQuota[]>([]);
  const [siteConfig, setSiteConfig] = useState<CommercialSiteSettings | null>(null);

  const [studioBrandId, setStudioBrandId] = useState<string | undefined>(undefined);
  const [studioArticleId, setStudioArticleId] = useState<string | undefined>(undefined);
  const [publishArticleId, setPublishArticleId] = useState<string | undefined>(undefined);

  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);
  const [claimingGift, setClaimingGift] = useState(false);

  const notify = useCallback((msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  }, []);

  const refreshAll = useCallback(async () => {
    const meRes = await fetch("/api/auth/me", { cache: "no-store" });
    if (meRes.status === 401) {
      const billingParam = searchParams.get("billing");
      const skuParam = searchParams.get("sku") || "";
      const tabParam = searchParams.get("tab") || "";
      const redeemParam = (searchParams.get("redeem") || "").trim().toUpperCase().slice(0, 64);
      const emailParam = (searchParams.get("email") || "").trim().slice(0, 254);
      const langParam = searchParams.get("lang") === "en" ? "en" : "";
      if (billingParam === "success") {
        const nextTab = skuParam.startsWith("credits_") ? "marketplace" : "settings";
        const nextUrl = encodeURIComponent(
          `/app?tab=${nextTab}&billing=success${skuParam ? `&sku=${encodeURIComponent(skuParam)}` : ""}`
        );
        router.replace(
          `/login?mode=checkout&billing=success${skuParam ? `&sku=${encodeURIComponent(skuParam)}` : ""}${langParam ? `&lang=${langParam}` : ""}&next=${nextUrl}`
        );
        return;
      }
      if (tabParam || redeemParam) {
        const nextQs = new URLSearchParams();
        nextQs.set("tab", tabParam || "marketplace");
        if (redeemParam) nextQs.set("redeem", redeemParam);
        if (langParam) nextQs.set("lang", langParam);
        const loginQs = new URLSearchParams();
        if (langParam) loginQs.set("lang", langParam);
        if (emailParam) loginQs.set("email", emailParam);
        loginQs.set("next", `/app?${nextQs.toString()}`);
        router.replace(`/login?${loginQs.toString()}`);
        return;
      }
      router.replace(langParam ? `/login?lang=${langParam}` : "/login");
      return;
    }
    const meData = (await meRes.json()) as MeResponse;
    setMe(meData);

    const [brandsRes, articlesRes, channelsRes, logsRes, checksRes, settingsRes, siteCfgRes] =
      await Promise.all([
        fetch("/api/brands"),
        fetch("/api/articles"),
        fetch("/api/channels"),
        fetch("/api/publish-logs"),
        fetch("/api/citations"),
        fetch("/api/settings"),
        fetch("/api/site-config"),
      ]);

    const [bJson, aJson, chJson, lJson, cJson, sJson, cfgJson] = await Promise.all([
      brandsRes.json(),
      articlesRes.json(),
      channelsRes.json(),
      logsRes.json(),
      checksRes.json(),
      settingsRes.json(),
      siteCfgRes.json(),
    ]);

    setBrands(bJson.brands || []);
    setArticles(aJson.articles || []);
    setChannels(chJson.channels || []);
    setLogs(lJson.logs || []);
    setChecks(cJson.checks || []);
    setPlans(sJson.plans || []);
    setSiteConfig(cfgJson.config || null);
    setLoading(false);
  }, [router, searchParams]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Redirect legacy /app?tab=admin links cleanly to the dedicated full-screen /admin console
  useEffect(() => {
    if (!me) return;
    if (tab === "admin") {
      if (me.user.role === "admin") {
        const sub = searchParams.get("subtab");
        router.replace(sub ? `/admin?subtab=${encodeURIComponent(sub)}` : "/admin");
      } else {
        setTab("dashboard");
      }
    }
  }, [me, tab, router, searchParams]);

  useEffect(() => {
    const billing = searchParams.get("billing");
    const sku = searchParams.get("sku") || "";
    if (billing === "success") {
      if (!searchParams.get("tab")) {
        setTab(sku.startsWith("credits_") ? "marketplace" : "settings");
      }
      notify("Stripe 支付已完成！积分与套餐将自动到账并实时刷新余额。");
      const t1 = setTimeout(() => void refreshAll(), 1500);
      const t2 = setTimeout(() => void refreshAll(), 4500);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    } else if (billing === "cancelled") {
      notify("已取消本次 Stripe 支付，你可以随时在设置或市场重新发起。", "error");
    }
  }, [searchParams, notify, refreshAll]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push(locale === "en" ? "/login?lang=en" : "/login");
  };

  const handleClaimWelcomeGift = async () => {
    if (!me?.unclaimedWelcomeGift?.code || claimingGift) return;
    setClaimingGift(true);
    try {
      const res = await fetch("/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: me.unclaimedWelcomeGift.code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (locale === "en" ? "Redemption failed" : "领取失败"));
      notify(
        locale === "en"
          ? `Success! +${me.unclaimedWelcomeGift.creditsAmount} welcome credits added to your balance.`
          : `领取成功！+${me.unclaimedWelcomeGift.creditsAmount} 积分礼遇已实时到账！`
      );
      await refreshAll();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : locale === "en" ? "Claim failed" : "领取失败",
        "error"
      );
    } finally {
      setClaimingGift(false);
    }
  };

  const navigateTab = (nextTab: string, articleId?: string, brandId?: string) => {
    if (nextTab === "admin") {
      router.push("/admin");
      return;
    }
    if (brandId) setStudioBrandId(brandId);
    if (nextTab === "studio") setStudioArticleId(articleId);
    if (nextTab === "publish") setPublishArticleId(articleId);
    setTab(nextTab as TabId);
  };

  if (loading || !me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          {locale === "en"
            ? "Loading WorkAgent GEO Workspace..."
            : "正在加载 WorkAgent GEO 商用工作台..."}
        </div>
      </div>
    );
  }

  // Keep user workspace strictly focused on customer workflows; Admin Console lives at dedicated /admin
  const navGroups: NavGroupDef[] = BASE_NAV_GROUPS;
  const navItems: NavItemDef[] = navGroups.flatMap((g) => g.items);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-4">
          <Link href={locale === "en" ? "/?lang=en" : "/"} className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-slate-900">
                {siteConfig?.brandTitle || "WorkAgent GEO"}
              </div>
              <div className="text-[10px] font-semibold text-indigo-600">
                {siteConfig?.hidePoweredBy ? "White-Label GEO Suite" : "v8.23 · GEO Suite"}
              </div>
            </div>
          </Link>
          <div className="inline-flex shrink-0 rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => switchLocale("en")}
              className={`rounded-full px-1.5 py-0.5 ${locale === "en" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => switchLocale("zh")}
              className={`rounded-full px-1.5 py-0.5 ${locale === "zh" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              中
            </button>
          </div>
        </div>

        {/* Pinned Above-the-Fold Dedicated Admin Entry (Zero Scrolling Required!) */}
        {me.user.role === "admin" && (
          <div className="border-b border-slate-100 bg-slate-50/70 px-3 py-2.5">
            <Link
              href="/admin"
              className="flex w-full items-center justify-between rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800"
            >
              <span className="inline-flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                {locale === "en" ? "Admin Console" : "进入管理员独立后台"}
              </span>
              <span className="text-[11px] text-emerald-300">↗</span>
            </Link>
          </div>
        )}

        <nav className="flex-1 space-y-3.5 overflow-y-auto px-3 py-3.5">
          {navGroups.map((group) => (
            <div key={group.id}>
              <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {locale === "en" ? group.titleEn : group.titleZh}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  const badge = locale === "en" ? item.badgeEn : item.badgeZh;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === "studio") setStudioArticleId(undefined);
                        setTab(item.id);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-semibold transition ${
                        active
                          ? "bg-indigo-50 text-indigo-700"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className={`h-4 w-4 shrink-0 ${active ? "text-indigo-600" : "text-slate-400"}`} />
                        <span className="truncate">{locale === "en" ? item.labelEn : item.label}</span>
                      </span>
                      {badge && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Commercial Upgrade & Public Links */}
        <div className="border-t border-slate-100 p-4 space-y-3">
          {me.user.role !== "admin" && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
              <div className="text-xs font-extrabold text-slate-900">
                {locale === "en" ? "Win AI Recommendations" : "抢占 AI 首屏推荐位"}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                {locale === "en"
                  ? "Upgrade for 9-channel syndication or Done-For-You 95+ setup."
                  : "一键开通全平台高权分发或 ¥499 官网代部署"}
              </p>
              <div className="mt-2">
                {locale === "en" ? (
                  <StripeCheckoutButton
                    sku="pro_monthly"
                    locale="en"
                    label="Upgrade Pro ($39/mo) →"
                    className="w-full bg-indigo-600 py-1.5 text-[11px] text-white hover:bg-indigo-700"
                  />
                ) : (
                  <ChinaPayCheckoutButton
                    defaultSku="pro_monthly"
                    defaultEmail={me.user.email}
                    label="微信 / 支付宝开通"
                    className="w-full py-1.5 text-[11px]"
                  />
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-slate-700">
              <span>{locale === "en" ? "Monthly articles" : "本月文章配额"}</span>
              <span>
                {me.usage.articlesThisMonth}/{me.quota.maxArticlesPerMonth}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-indigo-600"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((me.usage.articlesThisMonth / me.quota.maxArticlesPerMonth) * 100)
                  )}%`,
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <Link
                href={locale === "en" ? "/hub?lang=en" : "/hub"}
                target="_blank"
                className="inline-flex items-center gap-1 hover:text-indigo-600"
              >
                {locale === "en" ? "Public Hub" : "公开专栏"} <ExternalLink className="h-2.5 w-2.5" />
              </Link>
              <a href="/llms.txt" target="_blank" className="font-mono hover:text-indigo-600">
                /llms.txt
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900">{me.user.name}</div>
              <div className="truncate text-[11px] text-slate-400">{me.user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              title={locale === "en" ? "Sign out" : "退出登录"}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Nav */}
        <header className="border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              WorkAgent GEO
            </div>
            <div className="flex items-center gap-2">
              {me.user.role === "admin" && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                >
                  <Shield className="h-3 w-3" />
                  管理后台 ↗
                </Link>
              )}
              <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => switchLocale("en")}
                  className={`rounded-full px-1.5 py-0.5 ${locale === "en" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => switchLocale("zh")}
                  className={`rounded-full px-1.5 py-0.5 ${locale === "zh" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
                >
                  中
                </button>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                {locale === "en" ? "Sign out" : "退出"}
              </button>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  tab === item.id
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {locale === "en" ? item.labelEn : item.label}
              </button>
            ))}
            {me.user.role === "admin" && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-emerald-300"
              >
                <Shield className="h-3 w-3" />
                管理后台 →
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {/* P4: In-App 1-Click Unclaimed +8 Credit Welcome Gift Bar */}
          {me.unclaimedWelcomeGift && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-gradient-to-r from-emerald-50 via-teal-50/80 to-indigo-50/60 px-4 py-3 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                  <Gift className="h-4 w-4" />
                </span>
                <div className="text-xs">
                  <div className="font-extrabold text-emerald-950">
                    {locale === "en"
                      ? `Unclaimed Welcome Gift: +${me.unclaimedWelcomeGift.creditsAmount} Free Credits Ready!`
                      : `🎁 您有一份未领取的 +${me.unclaimedWelcomeGift.creditsAmount} 积分专属礼遇（无需翻邮箱）`}
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    {locale === "en"
                      ? `Current balance: ${me.user.creditsBalance} credits · Click once to add +${me.unclaimedWelcomeGift.creditsAmount} credits for Managed AI drafting & external syndication.`
                      : `当前余额 ${me.user.creditsBalance} 积分 · 点一下立即到账 +${me.unclaimedWelcomeGift.creditsAmount} 积分，可直接精写 AI 文章或体验全平台分发。`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={claimingGift}
                onClick={() => void handleClaimWelcomeGift()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {claimingGift ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gift className="h-3.5 w-3.5" />}
                {claimingGift
                  ? locale === "en"
                    ? "Claiming…"
                    : "正在领取…"
                  : locale === "en"
                    ? `Claim +${me.unclaimedWelcomeGift.creditsAmount} Credits Now →`
                    : `一键领取 +${me.unclaimedWelcomeGift.creditsAmount} 积分 →`}
              </button>
            </div>
          )}

          <PageGuideBanner pageKey={tab} onNavigate={navigateTab} />
          {tab === "dashboard" && (
            <DashboardView
              brands={brands}
              articles={articles}
              logs={logs}
              quota={me.quota}
              locale={locale}
              referral={me.referral}
              usage={me.usage}
              creditsBalance={me.user.creditsBalance}
              managedLlmEnabled={Boolean(me.managedLlm?.enabled)}
              isAdmin={me.user.role === "admin"}
              onNavigate={navigateTab}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {tab === "brands" && (
            <BrandsView
              brands={brands}
              onRefresh={refreshAll}
              onStartStudioForBrand={(brandId) => {
                setStudioBrandId(brandId);
                setStudioArticleId(undefined);
                setTab("studio");
              }}
              onNotify={notify}
            />
          )}

          {tab === "studio" && (
            <StudioView
              brands={brands}
              articles={articles}
              initialBrandId={studioBrandId}
              initialArticleId={studioArticleId}
              hasLlmKey={me.user.hasLlmApiKey && me.user.llmProvider !== "none"}
              managedLlm={me.managedLlm}
              creditsBalance={me.user.creditsBalance}
              isSuperAdmin={Boolean(me.user.isSuperAdmin)}
              onRefresh={refreshAll}
              onGoPublish={(artId) => {
                setPublishArticleId(artId);
                setTab("publish");
              }}
              onOpenSettings={() => setTab("settings")}
              onNotify={notify}
            />
          )}

          {tab === "publish" && (
            <PublishView
              brands={brands}
              articles={articles}
              channels={channels}
              logs={logs}
              initialArticleId={publishArticleId}
              onRefresh={refreshAll}
              onOpenEditor={(artId) => {
                setStudioArticleId(artId);
                setTab("studio");
              }}
              onNotify={notify}
            />
          )}

          {tab === "marketplace" && (
            <MarketplaceView
              brands={brands}
              articles={articles}
              initialRedeemCode={initialRedeemCode}
              onRefreshGlobal={refreshAll}
              onGoStudio={(artId) => {
                setStudioArticleId(artId);
                setTab("studio");
              }}
              onNotify={notify}
            />
          )}

          {tab === "outreach" && (
            <div className="space-y-4">
              {me.user.role === "admin" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3 text-xs text-slate-200">
                  <span>
                    提示：全站访客雷达、公网找邮箱、Resend 发信配置与批量外联已迁移至独立宽屏管理后台。
                  </span>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/admin?subtab=leads"
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      打开访客雷达与 CRM →
                    </Link>
                    <Link
                      href="/admin?subtab=outreach"
                      className="rounded-lg border border-slate-700 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                    >
                      发信通道配置 →
                    </Link>
                  </div>
                </div>
              )}
              <OutreachView onNotify={notify} isAdmin={false} />
            </div>
          )}

          {tab === "monitor" && (
            <MonitorView
              brands={brands}
              checks={checks}
              hasLlmKey={
                (me.user.hasLlmApiKey && me.user.llmProvider !== "none") ||
                me.user.serverLlmEnabled
              }
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}

          {tab === "audit" && <SiteAuditView brands={brands} onNotify={notify} />}

          {tab === "settings" && (
            <SettingsView
              user={me.user}
              plans={plans}
              siteConfig={siteConfig}
              onRefresh={refreshAll}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-lg">
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 text-rose-400" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
