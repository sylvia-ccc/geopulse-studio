"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Coins,
  Cpu,
  Crown,
  ExternalLink,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  Mail,
  Menu,
  Radar,
  Rocket,
  Send,
  Shield,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import type { AdminPermission, UserRole } from "@/types/geo";
import {
  AdminView,
  type AdminConsoleSummary,
  type AdminSubTab,
} from "./views/AdminView";

interface AdminMeUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isSuperAdmin?: boolean;
  adminPermissions?: AdminPermission[];
}

interface AdminNavItem {
  id: AdminSubTab;
  label: string;
  description: string;
  icon: typeof BarChart3;
  visible: boolean;
  badge?: number;
  badgeTone?: "rose" | "slate";
}

interface AdminNavGroup {
  id: string;
  title: string;
  items: AdminNavItem[];
}

const VALID_TABS: AdminSubTab[] = [
  "executive",
  "telemetry",
  "radar",
  "leads",
  "outreach",
  "billing",
  "llm",
  "articles",
  "orders",
  "accounts",
  "autopilot",
  "users",
  "team",
];

export function AdminConsoleShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AdminMeUser | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminSubTab>("executive");
  const [summary, setSummary] = useState<AdminConsoleSummary>({
    totalUsers: 0,
    paidUsers: 0,
    publishedArticles: 0,
    pendingOrdersCount: 0,
    pendingChinaPayCount: 0,
    accountsCount: 0,
    queuedTopicsCount: 0,
  });
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const notify = useCallback((msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        const sub = searchParams.get("subtab");
        const target = sub ? `/admin?subtab=${encodeURIComponent(sub)}` : "/admin";
        router.replace(`/login?next=${encodeURIComponent(target)}`);
        return;
      }
      const data = await res.json();
      const u = data?.user as AdminMeUser | undefined;
      if (!u || u.role !== "admin") {
        setForbidden(true);
        setLoading(false);
        return;
      }
      setUser(u);
      setForbidden(false);

      const requested = searchParams.get("subtab") as AdminSubTab | null;
      if (requested && VALID_TABS.includes(requested)) {
        setActiveTab(requested);
      } else {
        const isSuper = Boolean(u.isSuperAdmin);
        const perms = u.adminPermissions || [];
        const has = (p: AdminPermission) => isSuper || perms.includes(p);
        const fallback: AdminSubTab = has("analytics")
          ? "executive"
          : has("users") || has("orders")
            ? "leads"
            : has("billing")
              ? "billing"
              : has("content_manage")
                ? "articles"
                : has("channels")
                  ? "accounts"
                  : has("autopilot")
                    ? "autopilot"
                    : has("credits_grant")
                      ? "users"
                      : "team";
        setActiveTab(fallback);
      }
    } finally {
      setLoading(false);
    }
  }, [router, searchParams]);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const handleTabChange = useCallback(
    (next: AdminSubTab) => {
      setActiveTab(next);
      setMobileMenuOpen(false);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("subtab", next);
        window.history.replaceState({}, "", url.toString());
      }
    },
    []
  );

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  const navGroups: AdminNavGroup[] = useMemo(() => {
    if (!user) return [];
    const isSuper = Boolean(user.isSuperAdmin);
    const perms = user.adminPermissions || [];
    const can = (p: AdminPermission) => isSuper || perms.includes(p);

    const groups: AdminNavGroup[] = [
      {
        id: "insights",
        title: "全局数据与监控",
        items: [
          {
            id: "executive",
            label: "全站数据大盘",
            description: "访问量、AI 爬虫收录覆盖、转化漏斗、爆款选题与实付营收总览",
            icon: BarChart3,
            visible: can("analytics"),
          },
          {
            id: "telemetry",
            label: "AI 爬虫与遥测日志",
            description: "GPTBot、ClaudeBot、PerplexityBot、Googlebot 实时抓取明细与来源",
            icon: Activity,
            visible: can("analytics"),
          },
          {
            id: "radar",
            label: "全网高意图需求雷达",
            description: "监测公开社区高意向 GEO 提问与获客机会",
            icon: Radar,
            visible: can("analytics") || can("users") || can("orders"),
          },
        ],
      },
      {
        id: "crm",
        title: "客户跟进与触达",
        items: [
          {
            id: "leads",
            label: "访客雷达与潜客 CRM",
            description: "查看体检访客来源/停留/点击轨迹、全网公开查企业邮箱与一键定制发信",
            icon: Mail,
            visible: can("users") || can("orders"),
          },
          {
            id: "outreach",
            label: "发信通道与批量外联",
            description: "Resend / Brevo 官方邮件 API 配置、发信日限额、审核草稿与投递记录",
            icon: Send,
            visible: can("users") || can("orders"),
          },
        ],
      },
      {
        id: "revenue",
        title: "营收与算力配置",
        items: [
          {
            id: "billing",
            label: "收款、发码与站点白标",
            description: "微信/支付宝收款码核销队列、Stripe 链接配置、卡密生成与官网白标设置",
            icon: KeyRound,
            visible: can("billing") || can("users"),
            badge: summary.pendingChinaPayCount > 0 ? summary.pendingChinaPayCount : undefined,
            badgeTone: "rose",
          },
          {
            id: "llm",
            label: "平台算力池 Key & 账本",
            description: "托管大模型加密密钥配置、Token 消耗与毛利成本核算",
            icon: Cpu,
            visible: can("billing"),
          },
        ],
      },
      {
        id: "ops",
        title: "全站内容与渠道",
        items: [
          {
            id: "articles",
            label: "全站文章安全审核",
            description: "跨租户文章安全扫描、强制下架/上架、一键推 IndexNow 与清理",
            icon: FileText,
            visible: can("content_manage") || can("orders"),
          },
          {
            id: "orders",
            label: "代发工单与人工复核",
            description: "高权重渠道待审队列，支持一键审核放行自动发布或驳回退款",
            icon: ClipboardList,
            visible: can("orders"),
            badge: summary.pendingOrdersCount > 0 ? summary.pendingOrdersCount : undefined,
            badgeTone: "rose",
          },
          {
            id: "accounts",
            label: "官方渠道多账号池",
            description: "微信公众号、博客园、DEV.to、Bluesky、Telegram、GitHub Pages 密钥与定价管理",
            icon: Layers,
            visible: can("channels"),
            badge: summary.accountsCount > 0 ? summary.accountsCount : undefined,
            badgeTone: "slate",
          },
          {
            id: "autopilot",
            label: "自动巡航追发队列",
            description: "管理每日双轨自动发布选题队列、手动新增话题与立即触发巡航",
            icon: Rocket,
            visible: can("autopilot"),
            badge: summary.queuedTopicsCount > 0 ? summary.queuedTopicsCount : undefined,
            badgeTone: "slate",
          },
        ],
      },
      {
        id: "governance",
        title: "租户与系统权限",
        items: [
          {
            id: "users",
            label: "会员运维与内容透视",
            description: "查看每位注册会员建了什么品牌、生成了什么文章、卡在哪一步、一键发 +8 积分兑换码邮件与加减积分",
            icon: Coins,
            visible: can("users") || can("credits_grant") || isSuper || perms.includes("team_manage"),
          },
          {
            id: "team",
            label: "管理员权限分配",
            description: "超级管理员可创建协管员并按 8 大模块精细分配与回收操作权限",
            icon: Crown,
            visible: isSuper || perms.includes("team_manage"),
          },
        ],
      },
    ];

    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => i.visible) }))
      .filter((g) => g.items.length > 0);
  }, [user, summary]);

  const activeMeta = useMemo(() => {
    for (const g of navGroups) {
      const hit = g.items.find((i) => i.id === activeTab);
      if (hit) return { groupTitle: g.title, item: hit };
    }
    return null;
  }, [navGroups, activeTab]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">
        <div className="flex items-center gap-3 text-sm font-semibold">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
          正在加载 WorkAgent GEO 独立运营管理中心...
        </div>
      </div>
    );
  }

  if (forbidden || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-slate-900">仅限管理员访问</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            当前登录账号未开通系统运营后台权限。如需使用 GEO 诊断、写稿与多渠道发布功能，请返回普通用户工作台。
          </p>
          <div className="mt-6 flex items-center justify-center gap-2.5">
            <Link
              href="/app"
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              返回用户工作台
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              官网首页
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      {/* Brand Header */}
      <div className="border-b border-slate-800/80 px-5 py-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 shadow-sm">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-black tracking-tight text-white">WorkAgent GEO</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                Admin Operations
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="关闭导航"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-[11px]">
          {user.isSuperAdmin ? (
            <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          ) : (
            <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          )}
          <div className="min-w-0">
            <div className="truncate font-bold text-white">
              {user.isSuperAdmin ? "超级管理员" : "运营协管员"}
            </div>
            <div className="truncate text-[10px] text-slate-400">{user.email}</div>
          </div>
        </div>
      </div>

      {/* Grouped Admin Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navGroups.map((group) => (
          <div key={group.id}>
            <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTabChange(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-semibold transition ${
                      active
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-300 hover:bg-slate-900 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-white" : "text-slate-400"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          item.badgeTone === "rose"
                            ? "bg-rose-500 text-white"
                            : active
                              ? "bg-indigo-500 text-white"
                              : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Workspace Switcher */}
      <div className="space-y-2 border-t border-slate-800/80 p-4">
        <Link
          href="/app"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          切换至用户工作台 (/app)
        </Link>
        <div className="flex items-center justify-between gap-2 px-1 pt-1 text-[11px] text-slate-400">
          <Link href="/" target="_blank" className="inline-flex items-center gap-1 hover:text-white">
            官网首页 <ExternalLink className="h-3 w-3" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 hover:text-rose-400"
          >
            <LogOut className="h-3 w-3" />
            退出登录
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100/70 text-slate-900">
      {/* Desktop Dedicated Dark Admin Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-900 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/70 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="h-full w-72 max-w-[85vw] shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* Spacious Full-Width Admin Main Canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-5 py-3.5 backdrop-blur sm:px-8">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
                aria-label="打开管理菜单"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400">
                  <span>系统管理中心</span>
                  {activeMeta && (
                    <>
                      <span>/</span>
                      <span className="text-indigo-600">{activeMeta.groupTitle}</span>
                    </>
                  )}
                </div>
                <h1 className="truncate text-lg font-extrabold tracking-tight text-slate-900">
                  {activeMeta?.item.label || "全站数据大盘"}
                </h1>
                {activeMeta?.item.description && (
                  <p className="hidden truncate text-xs text-slate-500 sm:block">
                    {activeMeta.item.description}
                  </p>
                )}
              </div>
            </div>

            {/* Compact Live System Health Pills */}
            <div className="hidden items-center gap-2 xl:flex">
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                租户 <strong className="text-slate-900">{summary.totalUsers}</strong>
                <span className="ml-1 text-emerald-700">（付费 {summary.paidUsers}）</span>
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                公开文章 <strong className="text-slate-900">{summary.publishedArticles}</strong>
              </span>
              {summary.pendingOrdersCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleTabChange("orders")}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                >
                  待审工单 {summary.pendingOrdersCount} →
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-5 py-6 sm:px-8">
          <AdminView
            currentUser={{
              id: user.id,
              isSuperAdmin: user.isSuperAdmin,
              adminPermissions: user.adminPermissions,
            }}
            standaloneMode={true}
            controlledTab={activeTab}
            onTabChange={handleTabChange}
            onSummaryUpdate={setSummary}
            onRefreshGlobal={loadMe}
            onNotify={notify}
          />
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-white shadow-xl ${
            toast.type === "error" ? "bg-rose-600" : "bg-slate-900"
          }`}
        >
          {toast.type === "error" ? (
            <XCircle className="h-4 w-4 text-rose-200" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          )}
          {toast.msg}
        </div>
      )}
    </div>
  );
}
