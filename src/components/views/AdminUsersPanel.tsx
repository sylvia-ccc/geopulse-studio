"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Coins,
  Crown,
  ExternalLink,
  Eye,
  FileText,
  Gift,
  History,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { AdminPermission, CreditTransaction, PlanTier, UserRole } from "@/types/geo";
import type { MemberActivationInfo, MemberGiftRecord, MemberOpsSnapshot } from "@/lib/member-ops";

interface ManagedUserRow {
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
  publishedArticlesCount?: number;
  draftArticlesCount?: number;
  ordersCount: number;
  activation?: MemberActivationInfo;
  welcomeGift?: MemberGiftRecord;
  createdAt: string;
}

interface Props {
  currentUserId?: string;
  isSuperAdmin: boolean;
  canGrantCredits: boolean;
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefreshGlobal?: () => Promise<void>;
}

export function AdminUsersPanel({
  currentUserId,
  isSuperAdmin,
  canGrantCredits,
  onNotify,
  onRefreshGlobal,
}: Props) {
  const [users, setUsers] = useState<ManagedUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Super Admin self infinite top-up
  const [selfDelta, setSelfDelta] = useState(100000);

  // Expanded per-user action panel
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [creditDelta, setCreditDelta] = useState<number>(100);
  const [creditReason, setCreditReason] = useState("");
  const [editPlan, setEditPlan] = useState<PlanTier>("pro");
  const [editDays, setEditDays] = useState<number>(30);
  const [newPassword, setNewPassword] = useState("");

  // Transaction history drawer
  const [txUserId, setTxUserId] = useState<string | null>(null);
  const [txUserEmail, setTxUserEmail] = useState("");
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [txLoading, setTxLoading] = useState(false);

  // Member content & stuck-point ops inspector drawer
  const [inspectSnapshot, setInspectSnapshot] = useState<MemberOpsSnapshot | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(null);
  const [giftBatchBusy, setGiftBatchBusy] = useState(false);
  const [giftSendingId, setGiftSendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (planFilter) params.set("plan", planFilter);
      const res = await fetch(`/api/admin/users?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载用户列表失败");
      setUsers(json.users || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载用户列表失败", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify, planFilter, q]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadTransactions = async (u: ManagedUserRow) => {
    setTxUserId(u.id);
    setTxUserEmail(u.email);
    setTxLoading(true);
    try {
      const res = await fetch(`/api/admin/users?txUserId=${encodeURIComponent(u.id)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "获取积分流水失败");
      setTransactions(json.transactions || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "获取积分流水失败", "error");
    } finally {
      setTxLoading(false);
    }
  };

  const handleAdjustCredits = async (userId: string, delta: number, reason: string) => {
    if (!Number.isFinite(delta) || delta === 0) {
      onNotify("请输入非 0 的整数积分变动值", "error");
      return;
    }
    setBusyUserId(userId);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "adjust_credits",
          userId,
          delta: Math.trunc(delta),
          reason: reason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "调整积分失败");
      onNotify(json.message || "积分调整成功");
      setCreditReason("");
      await load();
      if (txUserId === userId) {
        const target = users.find((u) => u.id === userId);
        if (target) await loadTransactions(target);
      }
      if (onRefreshGlobal) await onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "调整积分失败", "error");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSetPlan = async (userId: string, plan: PlanTier, durationDays: number) => {
    setBusyUserId(userId);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_plan", userId, plan, durationDays }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "调整套餐失败");
      onNotify(json.message || "套餐调整成功");
      await load();
      if (onRefreshGlobal) await onRefreshGlobal();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "调整套餐失败", "error");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (userId: string) => {
    if (newPassword.trim().length < 8) {
      onNotify("新密码至少 8 位字符", "error");
      return;
    }
    setBusyUserId(userId);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_password",
          userId,
          newPassword: newPassword.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "重置密码失败");
      setNewPassword("");
      onNotify(json.message || "已重置密码");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "重置密码失败", "error");
    } finally {
      setBusyUserId(null);
    }
  };

  const loadMemberSnapshot = async (u: ManagedUserRow) => {
    setInspectLoading(true);
    setExpandedArticleId(null);
    try {
      const res = await fetch(`/api/admin/users?inspectUserId=${encodeURIComponent(u.id)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载会员内容明细失败");
      setInspectSnapshot(json.snapshot || null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载会员内容明细失败", "error");
    } finally {
      setInspectLoading(false);
    }
  };

  const handleSendGiftEmail = async (u: ManagedUserRow, forceResend = false) => {
    setGiftSendingId(u.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_gift_email",
          userId: u.id,
          creditsAmount: 8,
          forceResend,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "发送失败");
      onNotify(json.message || "已发送 +8 积分专属兑换码邮件");
      await load();
      if (inspectSnapshot?.user.id === u.id) {
        await loadMemberSnapshot(u);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "发送失败", "error");
    } finally {
      setGiftSendingId(null);
    }
  };

  const handleSendGiftEmailBatch = async () => {
    if (!window.confirm("确定向所有尚未收到过礼遇邮件的真实注册会员，批量发送「+8 积分专属兑换码 + 一键直达兑换页链接」邮件吗？（自动跳过管理员、演示号和已发送用户）")) {
      return;
    }
    setGiftBatchBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_gift_email_batch",
          creditsAmount: 8,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "批量发送失败");
      onNotify(json.message || "批量礼遇邮件发送完成");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "批量发送失败", "error");
    } finally {
      setGiftBatchBusy(false);
    }
  };

  const handleDeleteUser = async (u: ManagedUserRow) => {
    if (!confirm(`确定永久删除用户 ${u.email} 及其名下数据吗？此操作不可撤销！`)) return;
    setBusyUserId(u.id);
    try {
      const res = await fetch(`/api/admin/users?userId=${encodeURIComponent(u.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "删除失败");
      onNotify(json.message || "已删除用户");
      if (activeUserId === u.id) setActiveUserId(null);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setBusyUserId(null);
    }
  };

  const selfRow = users.find((u) => u.id === currentUserId) || users.find((u) => u.isSuperAdmin);
  const realMembers = users.filter(
    (u) => u.role !== "admin" && u.email.toLowerCase() !== "demo@geopulse.ai"
  );
  const stuckEarlyCount = realMembers.filter(
    (u) => u.activation?.stageKey === "no_brand" || u.activation?.stageKey === "no_article"
  ).length;
  const stuckDraftCount = realMembers.filter(
    (u) => u.activation?.stageKey === "draft_only"
  ).length;
  const unsentGiftCount = realMembers.filter((u) => !u.welcomeGift?.sent).length;

  return (
    <div className="space-y-6">
      {/* Member Activation Funnel Ops Strip + 1-Click Batch +8 Credit Retention Email */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">真实注册会员</div>
          <div className="mt-1.5 text-2xl font-black text-slate-900">{realMembers.length}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">不含管理员与演示号</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-amber-800">卡在建档 / 未写文</div>
          <div className="mt-1.5 text-2xl font-black text-amber-900">{stuckEarlyCount}</div>
          <div className="mt-0.5 text-[11px] text-amber-700">最需要首单邮件促活</div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-indigo-800">卡在草稿未上线</div>
          <div className="mt-1.5 text-2xl font-black text-indigo-900">{stuckDraftCount}</div>
          <div className="mt-0.5 text-[11px] text-indigo-700">已写文，待上线 /llms.txt</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-emerald-800">已发 +8 积分礼遇</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-900">
            {realMembers.length - unsentGiftCount} / {realMembers.length}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700">自动绑定新注册会员</div>
        </div>
        <div className="flex flex-col justify-between rounded-2xl border border-indigo-200 bg-slate-900 p-4 text-white shadow-xs">
          <div className="text-[11px] font-bold text-emerald-300">🎁 会员留存礼遇批处理</div>
          <button
            type="button"
            disabled={giftBatchBusy || unsentGiftCount === 0}
            onClick={() => void handleSendGiftEmailBatch()}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {giftBatchBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Gift className="h-3.5 w-3.5" />
            )}
            {unsentGiftCount > 0
              ? `向 ${unsentGiftCount} 位未发会员发 +8 积分码`
              : "全部注册会员均已发送"}
          </button>
        </div>
      </div>

      {/* Super Admin Infinite Credit Self-Top-Up Bar */}
      {isSuperAdmin && selfRow && (
        <div className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-white to-indigo-50/60 p-5 shadow-xs">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                <Crown className="h-3.5 w-3.5" />
                主超级管理员无限积分特权（全站配额无上限 · 自有官方渠道免扣积分）
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
                <span className="text-sm font-bold text-slate-800">{selfRow.email}</span>
                <span className="text-2xl font-black text-indigo-700">
                  ∞ {selfRow.creditsBalance.toLocaleString()} 积分
                </span>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-800">
                  {selfRow.plan} 无限版
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[10000, 100000, 1000000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={busyUserId === selfRow.id}
                  onClick={() =>
                    void handleAdjustCredits(selfRow.id, amt, `超级管理员一键无限加积分 +${amt.toLocaleString()}`)
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-extrabold text-amber-900 shadow-2xs transition hover:bg-amber-100 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />+{amt.toLocaleString()}
                </button>
              ))}
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  value={selfDelta}
                  onChange={(e) => setSelfDelta(Number(e.target.value))}
                  aria-label="主超管自定义加积分"
                  className="w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-bold"
                />
                <button
                  type="button"
                  disabled={busyUserId === selfRow.id}
                  onClick={() =>
                    void handleAdjustCredits(selfRow.id, selfDelta, "超级管理员自定义无限充值")
                  }
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  立即给自己加积分
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 text-indigo-600" />
              全站用户资产与积分操作中心（{users.length}）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {canGrantCredits
                ? "点击任意用户右侧「操作积分/套餐」即可直接加减积分、升降套餐、查流水、重置密码或删号。"
                : "当前账号仅有用户查看权限，如需加减积分请由超级管理员开放「加减积分与套餐调整」权限。"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜邮箱 / 姓名 / 公司..."
                className="rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <select
              aria-label="按套餐筛选"
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="">全部套餐</option>
              <option value="free">Free</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              刷新
            </button>
          </div>
        </div>

        {loading && users.length === 0 ? (
          <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            正在加载全站用户...
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {users.map((u) => {
              const isExpanded = activeUserId === u.id;
              const isDemo = u.email.toLowerCase() === "demo@geopulse.ai";
              return (
                <div
                  key={u.id}
                  className={`rounded-xl border p-4 transition ${
                    isExpanded
                      ? "border-indigo-300 bg-indigo-50/30"
                      : "border-slate-200 bg-slate-50/40"
                  }`}
                >
                  <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900">{u.name}</span>
                        <span className="font-mono text-slate-600">{u.email}</span>
                        {u.isSuperAdmin ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            SUPER ADMIN
                          </span>
                        ) : u.role === "admin" ? (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                            协管({u.adminPermissions?.length || 0})
                          </span>
                        ) : null}
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700 ring-1 ring-slate-200">
                          {u.plan}
                          {u.planExpiresAt
                            ? ` · 至 ${new Date(u.planExpiresAt).toLocaleDateString("zh-CN")}`
                            : ""}
                        </span>
                        {!u.isSuperAdmin && u.role !== "admin" && !isDemo && u.activation && (
                          <span
                            title={u.activation.stuckDiagnosis}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              u.activation.stageTone === "emerald"
                                ? "bg-emerald-100 text-emerald-800"
                                : u.activation.stageTone === "sky"
                                  ? "bg-sky-100 text-sky-800"
                                  : u.activation.stageTone === "indigo"
                                    ? "bg-indigo-100 text-indigo-800"
                                    : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {u.activation.stageLabel}
                          </span>
                        )}
                        {!isDemo && u.role !== "admin" && u.welcomeGift?.sent && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            <Gift className="h-2.5 w-2.5" />
                            +8 码{u.welcomeGift.codeStatus === "redeemed" ? "已核销" : "已发邮件"}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                        <span>
                          积分余额：
                          <strong className="font-mono text-sm text-emerald-700">
                            {u.isSuperAdmin ? `∞ ${u.creditsBalance.toLocaleString()}` : u.creditsBalance.toLocaleString()}
                          </strong>
                        </span>
                        <span>品牌 {u.brandsCount}</span>
                        <span>
                          文章 {u.articlesCount}
                          {typeof u.publishedArticlesCount === "number" && u.articlesCount > 0
                            ? `（已发 ${u.publishedArticlesCount} / 草稿 ${u.draftArticlesCount || 0}）`
                            : ""}
                        </span>
                        <span>分发单 {u.ordersCount}</span>
                        <span>注册于 {new Date(u.createdAt).toLocaleDateString("zh-CN")}</span>
                      </div>
                      {!isDemo && u.role !== "admin" && u.activation && (
                        <div className="mt-1 text-[11px] text-slate-500">
                          卡点诊断：{u.activation.stuckDiagnosis}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isDemo && (
                        <button
                          type="button"
                          onClick={() => void loadMemberSnapshot(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          看品牌与文章
                        </button>
                      )}
                      {!isDemo && u.role !== "admin" && (
                        <button
                          type="button"
                          disabled={giftSendingId === u.id}
                          onClick={() => void handleSendGiftEmail(u, Boolean(u.welcomeGift?.sent))}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          {giftSendingId === u.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Mail className="h-3.5 w-3.5" />
                          )}
                          {u.welcomeGift?.sent ? "重发 +8 积分码" : "发 +8 积分邮件"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadTransactions(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <History className="h-3.5 w-3.5" />
                        流水
                      </button>
                      {!isDemo && (canGrantCredits || isSuperAdmin) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isExpanded) {
                              setActiveUserId(null);
                            } else {
                              setActiveUserId(u.id);
                              setEditPlan(u.plan);
                              setCreditDelta(100);
                              setCreditReason("");
                              setNewPassword("");
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            isExpanded
                              ? "bg-slate-900 text-white"
                              : "bg-indigo-600 text-white hover:bg-indigo-700"
                          }`}
                        >
                          <Coins className="h-3.5 w-3.5" />
                          {isExpanded ? "收起操作" : "加积分 / 管账号"}
                        </button>
                      )}
                      {isSuperAdmin && !u.isSuperAdmin && !isDemo && (
                        <button
                          type="button"
                          disabled={busyUserId === u.id}
                          onClick={() => void handleDeleteUser(u)}
                          title="永久删除该账号"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded User Operation Controls */}
                  {isExpanded && !isDemo && (
                    <div className="mt-4 grid gap-4 border-t border-indigo-200/70 pt-4 lg:grid-cols-3">
                      {/* 1. Credits Grant / Deduct */}
                      {canGrantCredits && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                          <div className="text-xs font-bold text-slate-900">1. 加 / 扣积分（实时写流水）</div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {[10, 50, 100, 500, 1000, -50].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setCreditDelta(preset)}
                                className={`rounded-md border px-2 py-1 font-mono text-[11px] font-bold ${
                                  creditDelta === preset
                                    ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {preset > 0 ? `+${preset}` : preset}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2.5 flex gap-2">
                            <input
                              type="number"
                              value={creditDelta}
                              onChange={(e) => setCreditDelta(Number(e.target.value))}
                              placeholder="正数加 / 负数扣"
                              className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs font-bold"
                            />
                            <input
                              type="text"
                              value={creditReason}
                              onChange={(e) => setCreditReason(e.target.value)}
                              placeholder="原因备注（如线下付款补发）"
                              className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleAdjustCredits(u.id, creditDelta, creditReason)}
                            className="mt-2.5 w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {busyUserId === u.id ? "执行中..." : `确认执行 (${creditDelta > 0 ? `+${creditDelta}` : creditDelta} 积分)`}
                          </button>
                        </div>
                      )}

                      {/* 2. Plan & Expiry Control */}
                      {canGrantCredits && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                          <div className="text-xs font-bold text-slate-900">2. 调整会员套餐与有效期</div>
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <select
                              value={editPlan}
                              onChange={(e) => setEditPlan(e.target.value as PlanTier)}
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                            >
                              <option value="free">Free 起步版</option>
                              <option value="pro">Pro 专业版</option>
                              <option value="enterprise">Enterprise 旗舰版</option>
                            </select>
                            <select
                              value={editDays}
                              onChange={(e) => setEditDays(Number(e.target.value))}
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                            >
                              <option value={30}>30 天</option>
                              <option value={90}>90 天</option>
                              <option value={365}>365 天（1年）</option>
                              <option value={0}>永久有效</option>
                            </select>
                          </div>
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleSetPlan(u.id, editPlan, editDays)}
                            className="mt-3 w-full rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            确认修改套餐
                          </button>
                        </div>
                      )}

                      {/* 3. Super Admin Password Reset */}
                      {isSuperAdmin && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                          <div className="flex items-center gap-1 text-xs font-bold text-slate-900">
                            <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                            3. 重置登录密码（仅超管）
                          </div>
                          <input
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="输入新密码（至少 8 位）"
                            className="mt-2 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => void handleResetPassword(u.id)}
                            className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            立即重置密码
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Member Content & Stuck-Point Ops Inspector Drawer */}
      {(inspectLoading || inspectSnapshot) && (
        <div className="rounded-2xl border-2 border-indigo-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Eye className="h-4 w-4 text-indigo-600" />
                会员内容与卡点运维透视：
                {inspectSnapshot ? `${inspectSnapshot.user.name} (${inspectSnapshot.user.email})` : "加载中..."}
              </h3>
              {inspectSnapshot && (
                <p className="mt-1 text-xs text-slate-600">
                  当前阶段：<strong>{inspectSnapshot.activation.stageLabel}</strong> · 建议动作：
                  {inspectSnapshot.activation.nextBestAction}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setInspectSnapshot(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" /> 关闭透视
            </button>
          </div>

          {inspectLoading && !inspectSnapshot ? (
            <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              正在拉取该会员的品牌档案、生成文章与分发记录...
            </div>
          ) : inspectSnapshot ? (
            <div className="mt-4 space-y-5">
              {/* Welcome Gift Code Status */}
              {inspectSnapshot.welcomeGift.code && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-950">
                  <span>
                    🎁 专属 +8 积分码：<code className="font-mono font-bold">{inspectSnapshot.welcomeGift.code}</code>
                    {" · "}状态：{inspectSnapshot.welcomeGift.codeStatus === "redeemed" ? "已核销使用" : "待用户兑换"}
                    {inspectSnapshot.welcomeGift.sentAt
                      ? ` · 发信时间：${new Date(inspectSnapshot.welcomeGift.sentAt).toLocaleString("zh-CN")}`
                      : ""}
                  </span>
                </div>
              )}

              {/* Brands */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                  已建品牌档案（{inspectSnapshot.brands.length}）
                </h4>
                {inspectSnapshot.brands.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-amber-200 bg-amber-50/50 px-3.5 py-3 text-xs text-amber-900">
                    该会员尚未创建任何品牌（卡在第一步：建档）。
                  </p>
                ) : (
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {inspectSnapshot.brands.map((b) => (
                      <div key={b.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{b.name}</span>
                          {b.category && (
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                              {b.category}
                            </span>
                          )}
                        </div>
                        {b.websiteUrl && (
                          <a
                            href={b.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-indigo-600 hover:underline"
                          >
                            {b.websiteUrl} <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {b.oneLiner && <p className="mt-1 text-[11px] text-slate-600">{b.oneLiner}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Generated Articles */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  已生成文章内容（{inspectSnapshot.articles.length}）
                </h4>
                {inspectSnapshot.articles.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-amber-200 bg-amber-50/50 px-3.5 py-3 text-xs text-amber-900">
                    该会员尚未生成任何文章（卡在第二步：首次写文）。
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {inspectSnapshot.articles.map((art) => {
                      const openArt = expandedArticleId === art.id;
                      return (
                        <div key={art.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    art.status === "published"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {art.status === "published" ? "已上线专栏" : "草稿（未上线）"}
                                </span>
                                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                                  GEO {art.geoScore} 分
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                  {art.generationMode}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {new Date(art.createdAt).toLocaleString("zh-CN")}
                                </span>
                              </div>
                              <div className="mt-1 font-bold text-slate-900">{art.title}</div>
                              {art.directAnswerCapsule && (
                                <p className="mt-1 text-[11px] text-slate-600">
                                  摘要胶囊：{art.directAnswerCapsule}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {art.status === "published" && art.slug && (
                                <a
                                  href={`/p/${art.slug}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                                >
                                  看上线页 <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setExpandedArticleId(openArt ? null : art.id)}
                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                {openArt ? "收起正文" : "展开查看正文"}
                              </button>
                            </div>
                          </div>
                          {openArt && (
                            <pre className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans text-[11px] leading-relaxed text-slate-800">
                              {art.markdownPreview || "（文章正文为空）"}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Distribution Orders */}
              {inspectSnapshot.orders.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-extrabold text-slate-800">
                    多平台分发记录（{inspectSnapshot.orders.length}）
                  </h4>
                  <div className="space-y-1.5">
                    {inspectSnapshot.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[11px]"
                      >
                        <span className="font-semibold text-slate-800">
                          {ord.platformName} · {ord.status} · -{ord.creditsCharged} 积分
                        </span>
                        {ord.publishedUrl && (
                          <a
                            href={ord.publishedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-indigo-600 hover:underline"
                          >
                            {ord.publishedUrl.slice(0, 60)}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* Credit Transaction Audit Drawer */}
      {txUserId && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              积分账本明细：{txUserEmail}（最近 {transactions.length} 条）
            </h3>
            <button
              type="button"
              onClick={() => setTxUserId(null)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              关闭
            </button>
          </div>
          {txLoading ? (
            <div className="py-6 text-xs text-slate-400">加载流水中...</div>
          ) : transactions.length === 0 ? (
            <div className="py-6 text-xs text-slate-400">暂无积分变动记录</div>
          ) : (
            <div className="mt-3 max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">时间</th>
                    <th className="py-2 pr-2 text-right">变动</th>
                    <th className="py-2 pr-2 text-right">变动后余额</th>
                    <th className="py-2">说明与操作人</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 pr-2 text-[11px] text-slate-500">
                        {new Date(t.createdAt).toLocaleString("zh-CN")}
                      </td>
                      <td
                        className={`py-2 pr-2 text-right font-mono font-bold ${
                          t.delta > 0 ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {t.delta > 0 ? `+${t.delta}` : t.delta}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono font-semibold text-slate-800">
                        {t.balanceAfter}
                      </td>
                      <td className="py-2 text-slate-700">{t.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
