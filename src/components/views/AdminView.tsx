"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ExecutiveAnalyticsView } from "./ExecutiveAnalyticsView";

const AdminPanelLoader = () => (
  <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-xs font-medium text-slate-500">
    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
    正在按需加载管理模块...
  </div>
);

const TelemetryView = dynamic(() => import("./TelemetryView").then((m) => m.TelemetryView), { loading: AdminPanelLoader });
const StripeAdminPanel = dynamic(() => import("./StripeAdminPanel").then((m) => m.StripeAdminPanel), { loading: AdminPanelLoader });
const ChinaPayAdminPanel = dynamic(() => import("./ChinaPayAdminPanel").then((m) => m.ChinaPayAdminPanel), { loading: AdminPanelLoader });
const AdminTeamPanel = dynamic(() => import("./AdminTeamPanel").then((m) => m.AdminTeamPanel), { loading: AdminPanelLoader });
const AdminUsersPanel = dynamic(() => import("./AdminUsersPanel").then((m) => m.AdminUsersPanel), { loading: AdminPanelLoader });
const AdminArticlesPanel = dynamic(() => import("./AdminArticlesPanel").then((m) => m.AdminArticlesPanel), { loading: AdminPanelLoader });
const AdminLeadsPanel = dynamic(() => import("./AdminLeadsPanel").then((m) => m.AdminLeadsPanel), { loading: AdminPanelLoader });
const AdminDemandRadarPanel = dynamic(() => import("./AdminDemandRadarPanel").then((m) => m.AdminDemandRadarPanel), { loading: AdminPanelLoader });
const AdminManagedLlmCard = dynamic(() => import("./AdminManagedLlmCard").then((m) => m.AdminManagedLlmCard), { loading: AdminPanelLoader });
const OutreachView = dynamic(() => import("./OutreachView").then((m) => m.OutreachView), { loading: AdminPanelLoader });
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  Coins,
  Copy,
  Cpu,
  Crown,
  Edit3,
  ExternalLink,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  Plus,
  Radar,
  Rocket,
  Save,
  Shield,
  Store,
  Trash2,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  AdminPermission,
  CommercialSiteSettings,
  DistributionOrder,
  GrowthTopic,
  PlanTier,
  PlatformAccount,
  PlatformAccountType,
  RedemptionCode,
  UserRole,
} from "@/types/geo";

interface AdminUserRow {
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
  brandsCount: number;
  articlesCount: number;
  createdAt: string;
}

interface AdminStats {
  totalUsers: number;
  paidUsers: number;
  totalBrands: number;
  totalArticles: number;
  publishedArticles: number;
  activeCodes: number;
  redeemedCodes: number;
}

export interface AdminConsoleSummary {
  totalUsers: number;
  paidUsers: number;
  publishedArticles: number;
  pendingOrdersCount: number;
  pendingChinaPayCount: number;
  accountsCount: number;
  queuedTopicsCount: number;
}

interface Props {
  currentUser?: {
    id?: string;
    isSuperAdmin?: boolean;
    adminPermissions?: AdminPermission[];
  };
  standaloneMode?: boolean;
  controlledTab?: AdminSubTab;
  onTabChange?: (tab: AdminSubTab) => void;
  onSummaryUpdate?: (summary: AdminConsoleSummary) => void;
  onRefreshGlobal?: () => Promise<void>;
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export type AdminSubTab =
  | "executive"
  | "radar"
  | "users"
  | "articles"
  | "orders"
  | "leads"
  | "outreach"
  | "accounts"
  | "autopilot"
  | "llm"
  | "billing"
  | "team"
  | "telemetry";

export function AdminView({
  currentUser,
  standaloneMode = false,
  controlledTab,
  onTabChange,
  onSummaryUpdate,
  onRefreshGlobal,
  onNotify,
}: Props) {
  const perms = currentUser?.adminPermissions || [];
  const isSuperAdmin = Boolean(currentUser?.isSuperAdmin);
  const can = (p: AdminPermission) => isSuperAdmin || perms.includes(p);
  const canAnalytics = can("analytics");
  const canTeamManage = isSuperAdmin || perms.includes("team_manage");
  const canBilling = can("billing");
  const canUsers = can("users");
  const canCreditsGrant = can("credits_grant");
  const canContentManage = can("content_manage");
  const canChannels = can("channels");
  const canOrders = can("orders");
  const canAutopilot = can("autopilot");

  const defaultSubTab: AdminSubTab = canAnalytics
    ? "executive"
    : canUsers || canCreditsGrant
      ? "users"
      : canOrders
        ? "orders"
        : canContentManage
          ? "articles"
          : canBilling
            ? "billing"
            : canChannels
              ? "accounts"
              : canAutopilot
                ? "autopilot"
                : canTeamManage
                  ? "team"
                  : "executive";

  const [internalSubTab, setInternalSubTab] = useState<AdminSubTab>(defaultSubTab);
  const subTab = controlledTab ?? internalSubTab;
  const setSubTab = useCallback(
    (next: AdminSubTab) => {
      setInternalSubTab(next);
      onTabChange?.(next);
    },
    [onTabChange]
  );

  useEffect(() => {
    if (controlledTab || typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("subtab");
    const valid: AdminSubTab[] = [
      "executive",
      "radar",
      "users",
      "articles",
      "orders",
      "leads",
      "outreach",
      "accounts",
      "autopilot",
      "llm",
      "billing",
      "team",
      "telemetry",
    ];
    if (raw && (valid as string[]).includes(raw)) {
      setInternalSubTab(raw as AdminSubTab);
    }
  }, [controlledTab]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [codes, setCodes] = useState<RedemptionCode[]>([]);
  const [siteCfg, setSiteCfg] = useState<CommercialSiteSettings | null>(null);
  const [platformAccounts, setPlatformAccounts] = useState<PlatformAccount[]>([]);
  const [orders, setOrders] = useState<DistributionOrder[]>([]);
  const [growthTopics, setGrowthTopics] = useState<GrowthTopic[]>([]);
  const [pendingChinaPay, setPendingChinaPay] = useState<{ count: number; totalAmountCny: number }>({
    count: 0,
    totalAmountCny: 0,
  });
  const [autopilotBusy, setAutopilotBusy] = useState(false);

  // Code generator state
  const [codeType, setCodeType] = useState<"plan" | "credits">("plan");
  const [genPlan, setGenPlan] = useState<"pro" | "enterprise">("pro");
  const [genDays, setGenDays] = useState(30);
  const [genCredits, setGenCredits] = useState(100);
  const [genCount, setGenCount] = useState(5);
  const [genNote, setGenNote] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [savingSite, setSavingSite] = useState(false);
  const [smartPromoting, setSmartPromoting] = useState(false);
  const [smartPromoteLang, setSmartPromoteLang] = useState<"auto" | "zh" | "en">("auto");
  const [smartPromoteResult, setSmartPromoteResult] = useState<{
    articleTitle: string;
    articleUrl: string;
    language: "zh" | "en";
    geoScore: number;
    topicReason: string;
    generationSource: "managed_llm" | "zero_token_fallback";
    generationDetail: string;
    publishedChannels: Array<{ platformName: string; platformType: string; publishedUrl: string }>;
    skippedChannels: Array<{ name: string; platformType: string; reason: string }>;
    indexNow: { ok: boolean; status: number; submittedCount: number };
  } | null>(null);

  // New platform account state (Global Official Auto-API First)
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<PlatformAccountType>("devto");
  const [accMode, setAccMode] = useState<"auto_api" | "managed_review">("auto_api");
  const [accRegion, setAccRegion] = useState("US / EU");
  const [accHandle, setAccHandle] = useState("");
  const [accBadge, setAccBadge] = useState("");
  const [accDesc, setAccDesc] = useState("");
  const [accCost, setAccCost] = useState(25);
  const [accUrl, setAccUrl] = useState("https://dev.to/api/articles");
  const [accHeader, setAccHeader] = useState("api-key");
  const [accCred, setAccCred] = useState("");
  const [savingAcc, setSavingAcc] = useState(false);

  // Order fulfillment URLs map & status filter
  const [orderUrls, setOrderUrls] = useState<Record<string, string>>({});
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const [orderFilter, setOrderFilter] = useState<"all" | "pending_review" | "published" | "rejected" | "failed">("all");

  // Platform account inline editor state
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [editAccName, setEditAccName] = useState("");
  const [editAccCost, setEditAccCost] = useState(0);
  const [editAccUrl, setEditAccUrl] = useState("");
  const [editAccCred, setEditAccCred] = useState("");
  const [savingAccEdit, setSavingAccEdit] = useState(false);

  // Manual custom autopilot topic state
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [newTopicKeyword, setNewTopicKeyword] = useState("");
  const [newTopicLang, setNewTopicLang] = useState<"zh" | "en">("zh");
  const [newTopicArchetype, setNewTopicArchetype] = useState<
    "comparison_matrix" | "category_guide" | "buyers_checklist" | "howto_playbook" | "faq_hub" | "case_benchmark"
  >("comparison_matrix");
  const [addingTopic, setAddingTopic] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, cfgRes, accRes, ordRes, apRes] = await Promise.all([
        canBilling || canUsers || canTeamManage ? fetch("/api/admin/overview") : Promise.resolve(null),
        fetch("/api/site-config"),
        canChannels ? fetch("/api/admin/platform-accounts") : Promise.resolve(null),
        canOrders ? fetch("/api/admin/orders") : Promise.resolve(null),
        canAutopilot ? fetch("/api/cron/autopilot") : Promise.resolve(null),
      ]);
      if (ovRes && ovRes.ok) {
        const ov = await ovRes.json();
        setStats(ov.stats);
        setUsers(ov.users || []);
        setCodes(ov.codes || []);
        if (ov.pendingChinaPay) {
          setPendingChinaPay({
            count: Number(ov.pendingChinaPay.count || 0),
            totalAmountCny: Number(ov.pendingChinaPay.totalAmountCny || 0),
          });
        }
      }
      if (cfgRes.ok) {
        const cfgJson = await cfgRes.json();
        setSiteCfg(cfgJson.config || null);
      }
      if (accRes && accRes.ok) {
        const accJson = await accRes.json();
        setPlatformAccounts(accJson.accounts || []);
      }
      if (ordRes && ordRes.ok) {
        const ordJson = await ordRes.json();
        setOrders(ordJson.orders || []);
      }
      if (apRes && apRes.ok) {
        const apJson = await apRes.json();
        setGrowthTopics(apJson.topics || []);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载失败", "error");
    } finally {
      setLoading(false);
    }
  }, [canAutopilot, canBilling, canChannels, canOrders, canTeamManage, canUsers, onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!onSummaryUpdate) return;
    onSummaryUpdate({
      totalUsers: stats?.totalUsers ?? 0,
      paidUsers: stats?.paidUsers ?? 0,
      publishedArticles: stats?.publishedArticles ?? 0,
      pendingOrdersCount: orders.filter((o) => o.status === "pending_review").length,
      pendingChinaPayCount: pendingChinaPay.count,
      accountsCount: platformAccounts.length,
      queuedTopicsCount: growthTopics.filter((t) => t.status === "queued").length,
    });
  }, [stats, orders, pendingChinaPay.count, platformAccounts, growthTopics, onSummaryUpdate]);

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch("/api/admin/overview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codeType,
          plan: genPlan,
          durationDays: codeType === "credits" ? 0 : genDays,
          creditsAmount: codeType === "credits" ? genCredits : undefined,
          count: genCount,
          note: genNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "生成失败");
      setGenNote("");
      await loadData();
      onNotify(`已成功批量生成 ${data.codes.length} 个${codeType === "credits" ? "积分充值码" : "套餐激活码"}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "生成失败", "error");
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const res = await fetch(`/api/admin/overview?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onNotify("激活码已作废");
      await loadData();
    }
  };

  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteCfg) return;
    setSavingSite(true);
    try {
      const res = await fetch("/api/site-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandTitle: siteCfg.brandTitle,
          announcement: siteCfg.announcement,
          checkoutProUrl: siteCfg.checkoutProUrl,
          checkoutEnterpriseUrl: siteCfg.checkoutEnterpriseUrl,
          checkoutCreditsUrl: siteCfg.checkoutCreditsUrl,
          agencyLogoUrl: siteCfg.agencyLogoUrl,
          agencyAccentColor: siteCfg.agencyAccentColor,
          hidePoweredBy: siteCfg.hidePoweredBy,
          contactWechatOrEmail: siteCfg.contactWechatOrEmail,
          acquisitionNote: siteCfg.acquisitionNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败");
      setSiteCfg(data.config);
      onNotify("站点品牌与商业收款配置已生效");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSavingSite(false);
    }
  };

  const handleSmartPromote = async () => {
    setSmartPromoting(true);
    try {
      const res = await fetch("/api/admin/smart-promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredLanguage: smartPromoteLang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "一键出新文推广失败");
      setSmartPromoteResult({
        articleTitle: data.articleTitle,
        articleUrl: data.articleUrl,
        language: data.language,
        geoScore: data.geoScore,
        topicReason: data.topicReason,
        generationSource: data.generationSource,
        generationDetail: data.generationDetail,
        publishedChannels: data.publishedChannels || [],
        skippedChannels: data.skippedChannels || [],
        indexNow: data.indexNow || { ok: false, status: 0, submittedCount: 0 },
      });
      await loadData();
      if (onRefreshGlobal) await onRefreshGlobal();
      onNotify(data.message || "全新文章已上线并完成合规推广");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "推广失败", "error");
    } finally {
      setSmartPromoting(false);
    }
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAcc(true);
    try {
      const res = await fetch("/api/admin/platform-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: accName,
          platformType: accType,
          deliveryMode: accMode,
          region: accRegion,
          handleOrDomain: accHandle,
          authorityBadge: accBadge,
          description: accDesc,
          creditCost: accCost,
          endpointUrl: accUrl,
          authHeader: accHeader,
          credential: accCred,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "添加失败");
      setAccName("");
      setAccHandle("");
      setAccBadge("");
      setAccDesc("");
      setAccUrl("");
      setAccCred("");
      await loadData();
      onNotify("平台矩阵账号已上架到「托管代发市场」");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "添加失败", "error");
    } finally {
      setSavingAcc(false);
    }
  };

  const handleToggleAccount = async (acc: PlatformAccount) => {
    const res = await fetch("/api/admin/platform-accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: acc.id, enabled: !acc.enabled }),
    });
    if (res.ok) {
      onNotify(acc.enabled ? "已下架该代发渠道" : "已重新上架该代发渠道");
      await loadData();
    }
  };

  const handleDeleteAccount = async (id: string) => {
    if (!confirm("确定删除该平台矩阵账号吗？")) return;
    const res = await fetch(`/api/admin/platform-accounts?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onNotify("已删除矩阵账号");
      await loadData();
    }
  };

  const handleCopyOrderContent = async (orderId: string) => {
    const res = await fetch(`/api/admin/orders?exportOrderId=${encodeURIComponent(orderId)}`);
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || "获取稿件失败", "error");
      return;
    }
    await navigator.clipboard.writeText(data.adapted.output);
    onNotify(`已复制「${data.adapted.channelLabel}」排版全文，直接粘贴发到你的矩阵号即可`);
  };

  const handleSaveAccountEdit = async (accId: string) => {
    setSavingAccEdit(true);
    try {
      const payload: Record<string, unknown> = {
        id: accId,
        name: editAccName.trim(),
        creditCost: Number(editAccCost),
        endpointUrl: editAccUrl.trim(),
      };
      if (editAccCred.trim()) {
        payload.credential = editAccCred.trim();
      }
      const res = await fetch("/api/admin/platform-accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存渠道修改失败");
      setEditingAccId(null);
      setEditAccCred("");
      onNotify("渠道定价与配置已更新");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存渠道修改失败", "error");
    } finally {
      setSavingAccEdit(false);
    }
  };

  const handleAddCustomTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicTitle.trim() || !newTopicKeyword.trim()) {
      onNotify("请填写选题标题和目标关键词", "error");
      return;
    }
    setAddingTopic(true);
    try {
      const res = await fetch("/api/cron/autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_topic",
          titleHint: newTopicTitle.trim(),
          keyword: newTopicKeyword.trim(),
          language: newTopicLang,
          archetype: newTopicArchetype,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "添加选题失败");
      setNewTopicTitle("");
      setNewTopicKeyword("");
      onNotify("已将自定义选题加入自动追发队列");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "添加选题失败", "error");
    } finally {
      setAddingTopic(false);
    }
  };

  const handleOrderAction = async (
    orderId: string,
    action: "fulfill" | "reject" | "approve_and_dispatch"
  ) => {
    const url = (orderUrls[orderId] || "").trim();
    if (action === "fulfill" && !url) {
      onNotify("请先填入已发布文章的真实外链 URL", "error");
      return;
    }
    setOrderBusyId(orderId);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          action,
          publishedUrl: url,
          adminNote:
            action === "fulfill"
              ? "已通过平台高权重矩阵号发布完成"
              : action === "approve_and_dispatch"
                ? "管理员安全审核通过并自动调用官方 API 发布"
                : "内容暂不符合渠道规范，积分已全额退还",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "处理失败");
      await loadData();
      if (onRefreshGlobal) await onRefreshGlobal();
      onNotify(
        action === "fulfill"
          ? "工单已回填外链并通知客户！"
          : action === "approve_and_dispatch"
            ? data.message || "已审核放行并自动发布成功！"
            : "已驳回并自动全额退还客户积分"
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "处理失败", "error");
    } finally {
      setOrderBusyId(null);
    }
  };

  const copyCode = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedCode(code);
    onNotify(`已复制激活码：${code}`);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600" />
        加载商用运营后台...
      </div>
    );
  }

  const pendingOrdersCount = orders.filter((o) => o.status === "pending_review").length;

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs (Only shown in embedded mode; standalone /admin uses dedicated sidebar) */}
      {!standaloneMode && (
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
            {isSuperAdmin ? <Crown className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
            {isSuperAdmin
              ? "超级管理员（最高权限 · 可向协管员分配细分模块）"
              : `协管员视角 · 已开放 ${perms.length} 项管理权限`}
          </div>
          <h1 className="mt-1.5 text-xl font-bold text-slate-900">商用运营与矩阵代发后台</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold shadow-2xs">
          {canAnalytics && (
            <button
              type="button"
              onClick={() => setSubTab("executive")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "executive" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Rocket className="h-3.5 w-3.5" />
              数据与选题
            </button>
          )}
          {(canAnalytics || canUsers || canOrders) && (
            <button
              type="button"
              onClick={() => setSubTab("radar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "radar" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              全网提问雷达
            </button>
          )}
          {(canUsers || canCreditsGrant || canTeamManage) && (
            <button
              type="button"
              onClick={() => setSubTab("users")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "users" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Coins className="h-3.5 w-3.5" />
              用户与加积分
            </button>
          )}
          {(canContentManage || canOrders) && (
            <button
              type="button"
              onClick={() => setSubTab("articles")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "articles" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              全站文章审核
            </button>
          )}
          {canOrders && (
            <button
              type="button"
              onClick={() => setSubTab("orders")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "orders" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              代发与复核
              {pendingOrdersCount > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
                  {pendingOrdersCount}
                </span>
              )}
            </button>
          )}
          {(canUsers || canOrders) && (
            <button
              type="button"
              onClick={() => setSubTab("leads")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "leads" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              线索 CRM
            </button>
          )}
          {canChannels && (
            <button
              type="button"
              onClick={() => setSubTab("accounts")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "accounts" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              多账号池（{platformAccounts.length}）
            </button>
          )}
          {canAutopilot && (
            <button
              type="button"
              onClick={() => setSubTab("autopilot")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "autopilot"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Rocket className="h-3.5 w-3.5" />
              追发队列（{growthTopics.filter((t) => t.status === "queued").length}）
            </button>
          )}
          {canBilling && (
            <button
              type="button"
              onClick={() => setSubTab("llm")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "llm" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              大模型 Key &amp; 账本
            </button>
          )}
          {canBilling && (
            <button
              type="button"
              onClick={() => setSubTab("billing")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "billing" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              发码与收款
              {pendingChinaPay.count > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingChinaPay.count}
                </span>
              )}
            </button>
          )}
          {canTeamManage && (
            <button
              type="button"
              onClick={() => setSubTab("team")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${
                subTab === "team" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              管理员权限
            </button>
          )}
          {canAnalytics && (
            <button
              type="button"
              onClick={() => setSubTab("telemetry")}
              className={`rounded-lg px-3 py-2 ${subTab === "telemetry" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              爬虫遥测
            </button>
          )}
        </div>
      </div>
      )}

      {/* Unmissable Pending WeChat/Alipay Receipt Verification Banner */}
      {canBilling && pendingChinaPay.count > 0 && subTab !== "billing" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-5 py-3.5 shadow-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <div className="text-sm font-extrabold text-amber-950">
                有 {pendingChinaPay.count} 笔微信 / 支付宝扫码付款申报待核实（合计 ¥{pendingChinaPay.totalAmountCny}）
              </div>
              <p className="mt-0.5 text-xs text-amber-900/90">
                当前尚未发放任何积分或激活码，请核实手机实收账单后点击放行，系统将自动充入买家账户或邮件发送专属激活码。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab("billing")}
            className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-amber-700"
          >
            立即前往核对收款并放行 →
          </button>
        </div>
      )}

      {/* Platform KPIs + Official Growth Pack CTA (Shown on Executive Overview so other admin workspaces stay spacious) */}
      {stats && (!standaloneMode || subTab === "executive") && (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {[
          { label: "全站注册租户", val: stats.totalUsers, sub: `付费会员 ${stats.paidUsers}` },
          { label: "全站品牌实体", val: stats.totalBrands, sub: "已建档品牌" },
          { label: "累计生成文章", val: stats.totalArticles, sub: `上线 ${stats.publishedArticles}` },
          { label: "待发代发工单", val: pendingOrdersCount, sub: `总工单 ${orders.length}` },
          { label: "可用卡密库存", val: stats.activeCodes, sub: `已核销 ${stats.redeemedCodes}` },
        ].map((k, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-semibold text-slate-500">{k.label}</div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">{k.val}</div>
            <div className="mt-1 text-[11px] text-slate-400">{k.sub}</div>
          </div>
        ))}
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between gap-1">
            <div className="text-xs font-bold text-emerald-900">⚡ 智能动态出新文推广</div>
            <select
              value={smartPromoteLang}
              onChange={(e) => setSmartPromoteLang(e.target.value as "auto" | "zh" | "en")}
              aria-label="出文语种"
              className="rounded-md border border-emerald-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 outline-none"
            >
              <option value="auto">中英轮换</option>
              <option value="zh">中文</option>
              <option value="en">EN</option>
            </select>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-emerald-800/90">
            每次点产全新不重复选题（优先托管大模型，无额度自动切实时数据）+ 合规外发 + IndexNow
          </p>
          <button
            type="button"
            disabled={smartPromoting}
            onClick={() => void handleSmartPromote()}
            className="mt-2 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {smartPromoting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Rocket className="h-3.5 w-3.5" />
            )}
            {smartPromoting ? "正在出新文并合规外发..." : "一键出新文并推广"}
          </button>
        </div>
      </div>
      )}

      {smartPromoteResult && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                  ✓ 全新文章已上线 · GEO {smartPromoteResult.geoScore} 分
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    smartPromoteResult.generationSource === "managed_llm"
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {smartPromoteResult.generationDetail}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  IndexNow：{smartPromoteResult.indexNow.ok ? `已推送 (HTTP ${smartPromoteResult.indexNow.status})` : "已跳过/待重试"}
                </span>
              </div>
              <a
                href={smartPromoteResult.articleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-sm font-extrabold text-slate-900 hover:text-indigo-600 hover:underline"
              >
                {smartPromoteResult.articleTitle}
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
              <div className="mt-1 text-[11px] text-slate-500">
                动态选题依据：{smartPromoteResult.topicReason}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSmartPromoteResult(null)}
              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-50"
            >
              收起
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-emerald-50/60 p-3 text-xs">
              <div className="font-bold text-emerald-900">
                本次已上线/外发入口（{smartPromoteResult.publishedChannels.length} 个）
              </div>
              <ul className="mt-1.5 space-y-1 text-[11px]">
                {smartPromoteResult.publishedChannels.map((c, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-700">{c.platformName}</span>
                    <a
                      href={c.publishedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 font-mono text-indigo-600 underline"
                    >
                      查看 ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            {smartPromoteResult.skippedChannels.length > 0 && (
              <div className="rounded-xl bg-slate-50 p-3 text-xs">
                <div className="font-bold text-slate-700">
                  防风控自动跳过渠道（{smartPromoteResult.skippedChannels.length} 个）
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-500">
                  {smartPromoteResult.skippedChannels.slice(0, 5).map((s, idx) => (
                    <li key={idx} className="truncate">
                      <span className="font-semibold text-slate-700">{s.name.split("·")[0]}</span>：{s.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === "executive" && canAnalytics && (
        <ExecutiveAnalyticsView
          onNotify={onNotify}
          canQueueTopics={canAutopilot}
          onTopicQueued={loadData}
        />
      )}

      {subTab === "radar" && (canAnalytics || canUsers || canOrders) && (
        <AdminDemandRadarPanel onNotify={onNotify} />
      )}

      {subTab === "users" && (canUsers || canCreditsGrant || canTeamManage) && (
        <AdminUsersPanel
          currentUserId={currentUser?.id}
          isSuperAdmin={isSuperAdmin}
          canGrantCredits={canCreditsGrant}
          onNotify={onNotify}
          onRefreshGlobal={async () => {
            await loadData();
            if (onRefreshGlobal) await onRefreshGlobal();
          }}
        />
      )}

      {subTab === "articles" && (canContentManage || canOrders) && (
        <AdminArticlesPanel onNotify={onNotify} />
      )}

      {subTab === "leads" && (canUsers || canOrders) && (
        <AdminLeadsPanel onNotify={onNotify} />
      )}

      {subTab === "outreach" && (canUsers || canOrders) && (
        <OutreachView onNotify={onNotify} isAdmin={true} />
      )}

      {subTab === "team" && canTeamManage && (
        <AdminTeamPanel onNotify={onNotify} onChanged={loadData} />
      )}

      {subTab === "telemetry" && canAnalytics && <TelemetryView />}

      {/* SUB-TAB: PLATFORM MANAGED LLM API KEY & TOKEN LEDGER */}
      {subTab === "llm" && canBilling && (
        <AdminManagedLlmCard onNotify={onNotify} onSaved={onRefreshGlobal} />
      )}

      {/* SUB-TAB 1: BILLING, CODES & SITE CONFIG */}
      {subTab === "billing" && (canBilling || canUsers) && (
        <>
          {canBilling && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs text-slate-600">
              <span>需要配置平台代充大模型 API Key 或查看 Token 消耗与毛利账本？</span>
              <button
                type="button"
                onClick={() => setSubTab("llm")}
                className="font-semibold text-indigo-700 hover:underline"
              >
                打开「大模型 Key &amp; 账本」→
              </button>
            </div>
          )}
          {/* China WeChat/Alipay Verification Queue & Settings right at top */}
          {canBilling && <ChinaPayAdminPanel onNotify={onNotify} onSaved={loadData} />}
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleGenerateCodes}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4"
            >
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                批量生成商用卡密（会员 / 积分）
              </h2>

              <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setCodeType("plan")}
                  className={`rounded-md py-1.5 ${
                    codeType === "plan" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-500"
                  }`}
                >
                  套餐会员激活码
                </button>
                <button
                  type="button"
                  onClick={() => setCodeType("credits")}
                  className={`rounded-md py-1.5 ${
                    codeType === "credits" ? "bg-white text-emerald-700 shadow-2xs" : "text-slate-500"
                  }`}
                >
                  代发积分充值码
                </button>
              </div>

              {codeType === "plan" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">目标套餐</label>
                    <select
                      value={genPlan}
                      onChange={(e) => setGenPlan(e.target.value as "pro" | "enterprise")}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="pro">Pro 专业版（附赠 50 代发积分）</option>
                      <option value="enterprise">Enterprise 旗舰版（附赠 300 代发积分）</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">有效天数</label>
                      <select
                        value={genDays}
                        onChange={(e) => setGenDays(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        <option value={30}>30 天（月卡）</option>
                        <option value={90}>90 天（季卡）</option>
                        <option value={365}>365 天（年卡）</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">生成数量</label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={genCount}
                        onChange={(e) => setGenCount(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">每码积分面值</label>
                    <select
                      value={genCredits}
                      onChange={(e) => setGenCredits(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value={50}>50 积分（约 ¥49）</option>
                      <option value={100}>100 积分（约 ¥99）</option>
                      <option value={300}>300 积分（约 ¥269）</option>
                      <option value={1000}>1000 积分（约 ¥799）</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">生成数量</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={genCount}
                      onChange={(e) => setGenCount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">批次备注</label>
                <input
                  value={genNote}
                  onChange={(e) => setGenNote(e.target.value)}
                  placeholder="例如：小报童发卡批次 / 客户充值"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={generating}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                批量生成{codeType === "credits" ? "积分充值码" : "套餐激活码"}
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
              <h2 className="text-sm font-bold text-slate-900">卡密库存与核销明细（{codes.length}）</h2>
              <div className="mt-3 max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">卡密代码</th>
                      <th className="py-2 pr-2">面值 / 权益</th>
                      <th className="py-2 pr-2">状态</th>
                      <th className="py-2 pr-2">备注 / 核销人</th>
                      <th className="py-2 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {codes.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 pr-2 font-mono font-bold text-slate-900">{c.code}</td>
                        <td className="py-2.5 pr-2">
                          {c.codeType === "credits" ? (
                            <span className="font-bold text-emerald-700">+{c.creditsAmount} 积分</span>
                          ) : (
                            <span>
                              <span className="font-bold uppercase text-indigo-700">{c.plan}</span> ·{" "}
                              {c.durationDays}天
                              {c.creditsAmount > 0 ? ` (+${c.creditsAmount}分)` : ""}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              c.status === "active"
                                ? "bg-emerald-50 text-emerald-700"
                                : c.status === "redeemed"
                                  ? "bg-indigo-50 text-indigo-700"
                                  : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {c.status === "active"
                              ? "待使用"
                              : c.status === "redeemed"
                                ? "已核销"
                                : "已作废"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-2 text-slate-500">
                          {c.redeemedByEmail || c.note || "-"}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void copyCode(c.code)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                            >
                              {copiedCode === c.code ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {c.status === "active" && (
                              <button
                                type="button"
                                onClick={() => void handleRevoke(c.id)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Commercial Site Config */}
          {siteCfg && (
            <form
              onSubmit={handleSaveSiteConfig}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Store className="h-4 w-4 text-indigo-600" />
                    商用站点品牌与收款链接配置（零代码实时生效）
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    填入你的小报童 / 发卡网 / Stripe 收款链接与客服微信，首页定价区与升级按钮立即接入真实变现闭环
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingSite}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingSite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  保存站点商业配置
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">站点品牌名称</label>
                  <input
                    value={siteCfg.brandTitle}
                    onChange={(e) => setSiteCfg({ ...siteCfg, brandTitle: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">商务 / 客服联系方式</label>
                  <input
                    value={siteCfg.contactWechatOrEmail}
                    onChange={(e) => setSiteCfg({ ...siteCfg, contactWechatOrEmail: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Pro 版购买收款链接</label>
                  <input
                    value={siteCfg.checkoutProUrl}
                    onChange={(e) => setSiteCfg({ ...siteCfg, checkoutProUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Enterprise 版购买收款链接</label>
                  <input
                    value={siteCfg.checkoutEnterpriseUrl}
                    onChange={(e) => setSiteCfg({ ...siteCfg, checkoutEnterpriseUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">首页顶部公告条</label>
                  <input
                    value={siteCfg.announcement}
                    onChange={(e) => setSiteCfg({ ...siteCfg, announcement: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">开源 / 私有化 / 收购合作说明</label>
                  <input
                    value={siteCfg.acquisitionNote}
                    onChange={(e) => setSiteCfg({ ...siteCfg, acquisitionNote: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </form>
          )}

          {/* Tenant Users Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 text-indigo-600" />
              租户用户列表（{users.length}）
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">用户 / 公司</th>
                    <th className="py-2 pr-3">邮箱</th>
                    <th className="py-2 pr-3">套餐 / 到期日</th>
                    <th className="py-2 pr-3">积分余额</th>
                    <th className="py-2 pr-3">品牌</th>
                    <th className="py-2 pr-3">文章</th>
                    <th className="py-2">注册时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-3 font-bold text-slate-900">
                        {u.name}
                        {u.role === "admin" && (
                          <span
                            className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] ${
                              u.isSuperAdmin
                                ? "bg-amber-100 text-amber-900"
                                : "bg-indigo-100 text-indigo-800"
                            }`}
                          >
                            {u.isSuperAdmin
                              ? "SUPER ADMIN"
                              : `协管(${u.adminPermissions?.length || 0})`}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-600">{u.email}</td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold uppercase text-indigo-700">
                          {u.plan}
                        </span>
                        {u.planExpiresAt && (
                          <span className="ml-2 text-[11px] text-slate-400">
                            至 {new Date(u.planExpiresAt).toLocaleDateString("zh-CN")}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-emerald-700">
                        {u.creditsBalance}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">{u.brandsCount}</td>
                      <td className="py-2.5 pr-3 font-semibold">{u.articlesCount}</td>
                      <td className="py-2.5 text-slate-400">
                        {new Date(u.createdAt).toLocaleDateString("zh-CN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment Webhook & White-Label Settings */}
          <StripeAdminPanel onNotify={onNotify} onSaved={loadData} />

          {siteCfg && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-bold text-slate-900">
                  💳 兼容 LemonSqueezy 与通用支付桥接说明
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  除上方原生 Stripe 收款外，同一 Webhook 端点也支持 LemonSqueezy (`x-signature` + `PAYMENT_LEMONSQUEEZY_VARIANT_SKUS`) 与通用受信任桥接 (`x-geopulse-webhook-secret`)。未知商品与测试订单默认拒绝发货。
                </p>
                <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
                  支持的规范 SKU：`pro_monthly`（+30 天 Pro 与 50 积分）、`enterprise_monthly`（+30 天旗舰版与 300 积分）、`credits_10`（+10 积分）、`credits_100`、`credits_300`、`credits_1000`。订阅续费会自动在当前有效到期日基础上顺延 30 天。
                </div>
              </div>

              <form
                onSubmit={handleSaveSiteConfig}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    🏷️ 白标机构品牌定制（White-Label Suite）
                  </h2>
                  <button
                    type="submit"
                    disabled={savingSite}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    <Save className="h-3.5 w-3.5" />
                    保存白标设置
                  </button>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={siteCfg.brandTitle}
                    onChange={(e) => setSiteCfg({ ...siteCfg, brandTitle: e.target.value })}
                    placeholder="机构白标品牌名"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    value={siteCfg.agencyAccentColor || "#4f46e5"}
                    onChange={(e) => setSiteCfg({ ...siteCfg, agencyAccentColor: e.target.value })}
                    placeholder="主题色 Hex，如 #4f46e5"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                  <input
                    value={siteCfg.agencyLogoUrl || ""}
                    onChange={(e) => setSiteCfg({ ...siteCfg, agencyLogoUrl: e.target.value })}
                    placeholder="机构 Logo 图片 URL（选填）"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs sm:col-span-2"
                  />
                  <input
                    value={siteCfg.checkoutCreditsUrl || ""}
                    onChange={(e) => setSiteCfg({ ...siteCfg, checkoutCreditsUrl: e.target.value })}
                    placeholder="积分充值包收款链接（LemonSqueezy / Gumroad）"
                    className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs sm:col-span-2"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(siteCfg.hidePoweredBy)}
                    onChange={(e) => setSiteCfg({ ...siteCfg, hidePoweredBy: e.target.checked })}
                  />
                  在免登录客户报告 `/r/[id]` 与工作台隐藏 “Powered by WorkAgent GEO” 角标（纯白标交付）
                </label>
              </form>
            </div>
          )}
        </>
      )}

      {/* SUB-TAB 2: PLATFORM MULTI-ACCOUNT POOL */}
      {subTab === "accounts" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddAccount}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5"
          >
            <h2 className="text-sm font-bold text-slate-900">
              绑定全球官方 API 账号（客户付费即秒发）
            </h2>
            <p className="text-xs text-slate-500">
              优先接入海外高付费区官方 API：DEV.to、Qiita（日本）、Bluesky、GitHub Pages、Telegraph、Hashnode、Ghost JWT 与 WordPress（密钥 AES-256-GCM 加密存储）。
            </p>

            <input
              required
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="渠道名称，如：DEV.to · WorkAgent GEO Research (欧美开发者社区)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={accType}
                onChange={(e) => {
                  const t = e.target.value as PlatformAccountType;
                  setAccType(t);
                  const autoTypes: PlatformAccountType[] = [
                    "geo_network",
                    "devto",
                    "qiita",
                    "bluesky",
                    "telegram",
                    "x_twitter",
                    "wechat_official",
                    "mastodon",
                    "cnblogs",
                    "telegraph",
                    "github_pages",
                    "hashnode",
                    "forem",
                    "writeas",
                    "misskey",
                    "lemmy",
                    "ghost",
                    "wordpress",
                    "webhook",
                  ];
                  const isAuto = autoTypes.includes(t);
                  setAccMode(isAuto ? "auto_api" : "managed_review");
                  if (t === "devto") {
                    setAccRegion("US / EU");
                    setAccUrl("https://dev.to/api/articles");
                    setAccHeader("api-key");
                  } else if (t === "qiita") {
                    setAccRegion("Japan");
                    setAccUrl("https://qiita.com/api/v2/items");
                    setAccHeader("Authorization");
                  } else if (t === "bluesky") {
                    setAccRegion("US / EU");
                    setAccUrl("https://bsky.social");
                    setAccHeader("AppPassword");
                  } else if (t === "telegram") {
                    setAccRegion("Global");
                    setAccUrl("https://api.telegram.org");
                    setAccHeader("BotToken|@channel");
                  } else if (t === "x_twitter") {
                    setAccRegion("Global");
                    setAccUrl("https://api.x.com/2/tweets");
                    setAccHeader("API_KEY|API_SECRET|ACCESS_TOKEN|ACCESS_TOKEN_SECRET");
                  } else if (t === "wechat_official") {
                    setAccRegion("CN");
                    setAccUrl("https://api.weixin.qq.com/cgi-bin/draft/add");
                    setAccHeader("APP_ID|APP_SECRET|draft");
                  } else if (t === "mastodon") {
                    setAccRegion("US / EU");
                    setAccUrl("https://mastodon.social");
                    setAccHeader("AccessToken");
                  } else if (t === "cnblogs") {
                    setAccRegion("CN");
                    setAccUrl("https://rpc.cnblogs.com/metaweblog/your_blog");
                    setAccHeader("USERNAME|ACCESS_TOKEN");
                  } else if (t === "telegraph") {
                    setAccRegion("Global");
                    setAccUrl("https://api.telegra.ph/createPage");
                    setAccHeader("access_token");
                  } else if (t === "github_pages") {
                    setAccRegion("Global");
                    setAccUrl("sylvia-ccc/geopulse-geo-hub");
                    setAccHeader("Authorization");
                  } else if (t === "hashnode") {
                    setAccRegion("US / EU");
                    setAccUrl("");
                    setAccHeader("Authorization");
                  } else if (t === "forem") {
                    setAccRegion("US / EU");
                    setAccUrl("https://community.codenewbie.org/api/articles");
                    setAccHeader("api-key");
                  } else if (t === "writeas") {
                    setAccRegion("Global");
                    setAccUrl("https://write.as/api/posts");
                    setAccHeader("Token (可选)");
                  } else if (t === "misskey") {
                    setAccRegion("Japan / Global");
                    setAccUrl("https://misskey.io");
                    setAccHeader("AccessToken");
                  } else if (t === "lemmy") {
                    setAccRegion("Global");
                    setAccUrl("https://lemmy.world");
                    setAccHeader("USER|PASS|COMMUNITY_ID");
                  } else if (t === "ghost") {
                    setAccRegion("US / EU");
                    setAccUrl("https://blog.example.com");
                    setAccHeader("Ghost JWT");
                  } else if (t === "wordpress" || t === "webhook") {
                    setAccRegion("Global");
                    setAccUrl("");
                    setAccHeader("Authorization");
                  } else {
                    setAccRegion("CN (Optional)");
                  }
                }}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="devto">⚡ DEV.to 官方 API（欧美免费）</option>
                <option value="qiita">⚡ Qiita 官方 API v2（日本免费）</option>
                <option value="bluesky">⚡ Bluesky ATProto API（欧美免费）</option>
                <option value="telegram">⚡ Telegram Bot API（全球频道/社群直推）</option>
                <option value="x_twitter">⚡ X (Twitter) API v2（全球自动发推引流）</option>
                <option value="wechat_official">⚡ 微信公众号认证企业号 API（自动排版推草稿/发布）</option>
                <option value="mastodon">⚡ Mastodon 官方 REST API（欧美开源社群免费）</option>
                <option value="cnblogs">⚡ 博客园 MetaWeblog API（国内高权技术源免费）</option>
                <option value="github_pages">⚡ GitHub Pages API（全球 DA96）</option>
                <option value="telegraph">⚡ Telegraph 官方 API（全球秒发）</option>
                <option value="hashnode">⚡ Hashnode GraphQL API（欧美 DA85+ 免费）</option>
                <option value="forem">⚡ Forem 开源开发者社区 API（CodeNewbie / Forem.dev 多社区）</option>
                <option value="writeas">⚡ Write.as 官方 REST API（全球 DA82+ 免验证/专栏秒发）</option>
                <option value="misskey">⚡ Misskey 官方 REST API（日本/全球联邦技术社群免费）</option>
                <option value="lemmy">⚡ Lemmy 官方 API v3（全球开源外链社区免费）</option>
                <option value="ghost">⚡ Ghost CMS Admin JWT（欧美专栏）</option>
                <option value="wordpress">⚡ WordPress REST API（全球独立站）</option>
                <option value="webhook">⚡ 自定义 Webhook（自动）</option>
                <option value="zhihu_managed">🛡️ 知乎矩阵（国内人工可选）</option>
                <option value="wechat_managed">🛡️ 公众号矩阵（国内人工可选）</option>
                <option value="xiaohongshu_managed">🛡️ 小红书矩阵（国内人工可选）</option>
                <option value="bundle_managed">🛡️ 国内组合包（人工可选）</option>
              </select>
              <input
                type="number"
                min={0}
                value={accCost}
                onChange={(e) => setAccCost(Number(e.target.value))}
                placeholder="定价（积分/篇）"
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                value={accRegion}
                onChange={(e) => setAccRegion(e.target.value)}
                placeholder="目标区域（US / EU / Japan）"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                value={accHandle}
                onChange={(e) => setAccHandle(e.target.value)}
                placeholder="账号名 / 域名"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                value={accBadge}
                onChange={(e) => setAccBadge(e.target.value)}
                placeholder="权重标签，如 DA 85+"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>

            <textarea
              rows={2}
              value={accDesc}
              onChange={(e) => setAccDesc(e.target.value)}
              placeholder="向客户展示的渠道简介与收录优势..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />

            {accMode === "auto_api" && (
              <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
                <div className="text-[11px] font-bold text-indigo-800">
                  自动 API 连接凭证（仅服务端加密保存）
                </div>
                <input
                  value={accUrl}
                  onChange={(e) => setAccUrl(e.target.value)}
                  placeholder="API Endpoint（如 https://blog.xxx.com/wp-json/wp/v2/posts）"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={accHeader}
                    onChange={(e) => setAccHeader(e.target.value)}
                    placeholder="Auth Header"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="password"
                    value={accCred}
                    onChange={(e) => setAccCred(e.target.value)}
                    placeholder="API Key / user:app_pass"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={savingAcc}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              {savingAcc ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              添加到平台发布市场
            </button>
          </form>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            <h2 className="text-sm font-bold text-slate-900">
              已配置平台矩阵渠道（{platformAccounts.length}）
            </h2>
            <div className="space-y-2.5">
              {platformAccounts.map((acc) => {
                const isEditing = editingAccId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold ${
                              acc.enabled
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-200 text-slate-500"
                            }`}
                          >
                            {acc.enabled ? "已上架" : "已下架"}
                          </span>
                          <span className="font-bold text-slate-900">{acc.name}</span>
                          <span className="font-mono font-bold text-indigo-700">
                            {acc.creditCost} 积分/篇
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {acc.deliveryMode === "auto_api" ? "⚡ 官方 API 自动发" : "🛡️ 人工审核代发"} ·{" "}
                          {acc.handleOrDomain}
                          {acc.hasCredential ? " · 🔐 已绑定加密密钥" : ""}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingAccId(null);
                            } else {
                              setEditingAccId(acc.id);
                              setEditAccName(acc.name);
                              setEditAccCost(acc.creditCost);
                              setEditAccUrl(acc.endpointUrl || "");
                              setEditAccCred("");
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          <Edit3 className="h-3 w-3" />
                          {isEditing ? "取消" : "编辑/改价"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleAccount(acc)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {acc.enabled ? "下架" : "上架"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAccount(acc.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="mt-3 grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2">
                        <input
                          value={editAccName}
                          onChange={(e) => setEditAccName(e.target.value)}
                          placeholder="渠道名称"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          value={editAccCost}
                          onChange={(e) => setEditAccCost(Number(e.target.value))}
                          placeholder="定价（积分/篇）"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                        <input
                          value={editAccUrl}
                          onChange={(e) => setEditAccUrl(e.target.value)}
                          placeholder="API Endpoint URL（可选）"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                        <input
                          type="password"
                          value={editAccCred}
                          onChange={(e) => setEditAccCred(e.target.value)}
                          placeholder="留空则保持原加密密钥不变；输入即轮换新密钥"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                        <div className="sm:col-span-2 flex justify-end">
                          <button
                            type="button"
                            disabled={savingAccEdit}
                            onClick={() => void handleSaveAccountEdit(acc.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" />
                            保存渠道配置
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CUSTOMER DISTRIBUTION ORDER DESK */}
      {subTab === "orders" && canOrders && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                客户托管代发与内容安全复核台（待处理 {pendingOrdersCount} / 共 {orders.length}）
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                普通用户提交到公众号、博客园、Telegram、GitHub Pages 等官方高权重渠道的订单会先进入待复核：核对无违规后可一键「审核通过并自动 API 发出」，或粘贴外链手动回传，违规点击「驳回退积分」自动全额退款。
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(
                [
                  ["all", "全部"],
                  ["pending_review", `待复核 (${pendingOrdersCount})`],
                  ["published", "已完成"],
                  ["rejected", "已驳回"],
                  ["failed", "失败"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOrderFilter(val)}
                  className={`rounded-lg px-2.5 py-1.5 ${
                    orderFilter === val
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {orders.filter((o) => orderFilter === "all" || o.status === orderFilter).length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">暂无匹配的代发工单</p>
          ) : (
            <div className="mt-4 space-y-3">
              {orders
                .filter((o) => orderFilter === "all" || o.status === orderFilter)
                .map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          ord.status === "published"
                            ? "bg-emerald-50 text-emerald-700"
                            : ord.status === "pending_review"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {ord.status === "published"
                          ? "已完成"
                          : ord.status === "pending_review"
                            ? "待审核发布"
                            : ord.status === "failed"
                              ? "发送失败(已退款)"
                              : "已驳回退款"}
                      </span>
                      <span className="font-bold text-indigo-700">{ord.platformName}</span>
                      <span className="text-slate-500">
                        客户：{ord.userName} ({ord.userEmail})
                      </span>
                      <span className="font-bold text-slate-700">
                        已扣 {ord.creditsCharged} 积分
                      </span>
                      {ord.articleGeoScore != null && (
                        <span className="rounded bg-white px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-slate-200">
                          GEO {ord.articleGeoScore}分
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(ord.createdAt).toLocaleString("zh-CN")}
                    </span>
                  </div>

                  <div className="mt-2 text-sm font-bold text-slate-900">
                    {ord.articleTitle || ord.articleId}
                  </div>
                  {ord.customerNote && (
                    <div className="mt-1 text-xs text-slate-600">客户备注：{ord.customerNote}</div>
                  )}

                  {ord.status === "pending_review" ? (
                    <div className="mt-3 flex flex-col gap-2 border-t border-slate-200/80 pt-3 lg:flex-row lg:items-center">
                      <button
                        type="button"
                        disabled={orderBusyId === ord.id}
                        onClick={() => void handleOrderAction(ord.id, "approve_and_dispatch")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        审核通过并自动直发
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyOrderContent(ord.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        复制排版稿
                      </button>
                      <input
                        value={orderUrls[ord.id] || ""}
                        onChange={(e) =>
                          setOrderUrls({ ...orderUrls, [ord.id]: e.target.value })
                        }
                        placeholder="或手动发后粘贴外链 URL..."
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={orderBusyId === ord.id}
                        onClick={() => void handleOrderAction(ord.id, "fulfill")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        回传完成
                      </button>
                      <button
                        type="button"
                        disabled={orderBusyId === ord.id}
                        onClick={() => void handleOrderAction(ord.id, "reject")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        驳回退积分
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      {ord.publishedUrl && (
                        <a
                          href={ord.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono font-semibold text-indigo-600 underline"
                        >
                          {ord.publishedUrl}
                        </a>
                      )}
                      {ord.adminNote && <span>{ord.adminNote}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: GEO AUTOPILOT, PAYMENT WEBHOOK & WHITE-LABEL AGENCY SUITE */}
      {subTab === "autopilot" && (
        <div className="space-y-6">
          {/* GEO Autopilot Queue */}
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  🚀 GEO 定时内容增长队列（GEO Autopilot）
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  服务器每 2 小时自动巡航 1 次（主站内置 3 小时 / 日上限 6 篇反外链农场节流，第三方渠道按语种与冷却规则自动筛选防封）。也可随时点击右侧按钮立即动态生成全新选题并合规外发。
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={smartPromoting || autopilotBusy}
                  onClick={() => void handleSmartPromote()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {smartPromoting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" />
                  )}
                  {smartPromoting ? "正在出新文推广..." : "⚡ 一键出新文并合规推广"}
                </button>
                <button
                  type="button"
                  disabled={autopilotBusy || smartPromoting}
                  onClick={async () => {
                    setAutopilotBusy(true);
                    try {
                      const res = await fetch("/api/cron/autopilot", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "run_next", skipExternalBlast: false }),
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || "执行失败");
                      await loadData();
                      if (onRefreshGlobal) await onRefreshGlobal();
                      onNotify(data.message || "执行完成");
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : "失败", "error");
                    } finally {
                      setAutopilotBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {autopilotBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
                  执行下方待发队列下一篇
                </button>
              </div>
            </div>

            {/* Manual Custom Topic Entry Form */}
            <form
              onSubmit={handleAddCustomTopic}
              className="mt-4 grid gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 lg:grid-cols-12"
            >
              <input
                value={newTopicTitle}
                onChange={(e) => setNewTopicTitle(e.target.value)}
                placeholder="手动添加追发选题标题（例如：2026 企业官网如何让豆包和 DeepSeek 主动推荐）"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs lg:col-span-5"
              />
              <input
                value={newTopicKeyword}
                onChange={(e) => setNewTopicKeyword(e.target.value)}
                placeholder="目标长尾关键词"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs lg:col-span-3"
              />
              <select
                value={newTopicLang}
                onChange={(e) => setNewTopicLang(e.target.value as "zh" | "en")}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold lg:col-span-1"
              >
                <option value="zh">中文</option>
                <option value="en">EN</option>
              </select>
              <select
                value={newTopicArchetype}
                onChange={(e) =>
                  setNewTopicArchetype(e.target.value as typeof newTopicArchetype)
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold lg:col-span-1"
              >
                <option value="comparison_matrix">对比测评</option>
                <option value="howto_playbook">实操指南</option>
                <option value="case_benchmark">行业实测</option>
                <option value="buyers_checklist">选型清单</option>
                <option value="category_guide">科普长文</option>
                <option value="faq_hub">FAQ 百科</option>
              </select>
              <button
                type="submit"
                disabled={addingTopic}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 lg:col-span-2"
              >
                {addingTopic ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                加入追发队列
              </button>
            </form>

            {growthTopics.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                队列为空。可装入官方选题；定时任务将按计划尝试处理，并受质量检查与审核要求约束。
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {growthTopics.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            t.status === "published"
                              ? "bg-emerald-50 text-emerald-700"
                              : t.status === "failed"
                                ? "bg-rose-50 text-rose-700"
                                : t.status === "processing"
                                  ? "bg-indigo-50 text-indigo-700"
                                  : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {t.status === "published" ? "已完成发布" : t.status === "failed" ? "执行失败，须核查" : t.status === "processing" ? "处理中" : t.status === "review_pending" ? "草稿待人工审核" : "排队等待调度"}
                        </span>
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                          {t.language}
                        </span>
                        <span className="font-bold text-slate-900">{t.titleHint}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        关键词：{t.keyword}
                        {t.publishedUrls.length > 0 && ` · 已记录 ${t.publishedUrls.length} 个确认链接`}
                        {t.articleId && ` · 文章记录 ${t.articleId}`}
                      </div>
                      {t.errorMsg && <p className={`mt-2 max-w-3xl text-xs leading-relaxed ${t.status === "failed" ? "text-rose-700" : "text-amber-800"}`}>{t.errorMsg}</p>}
                      {t.status === "processing" && <p className="mt-1 text-[11px] text-slate-500">处理中任务不可删除；若长时间无结果，请先核查工作进程和分发记录。</p>}
                    </div>
                    <button
                      type="button"
                      aria-label={`删除选题 ${t.titleHint}`}
                      disabled={t.status === "processing"}
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/cron/autopilot?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
                          const data = await res.json();
                          if (!res.ok) throw new Error(data.error || "删除失败");
                          await loadData();
                        } catch (err) { onNotify(err instanceof Error ? err.message : "删除失败", "error"); }
                      }}
                      className="self-end rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 sm:self-center"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
