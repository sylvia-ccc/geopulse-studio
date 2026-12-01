"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Coins,
  Crown,
  History,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import type { AdminPermission, CreditTransaction, PlanTier, UserRole } from "@/types/geo";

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
  ordersCount: number;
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

  return (
    <div className="space-y-6">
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
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                        <span>
                          积分余额：
                          <strong className="font-mono text-sm text-emerald-700">
                            {u.isSuperAdmin ? `∞ ${u.creditsBalance.toLocaleString()}` : u.creditsBalance.toLocaleString()}
                          </strong>
                        </span>
                        <span>品牌 {u.brandsCount}</span>
                        <span>文章 {u.articlesCount}</span>
                        <span>分发单 {u.ordersCount}</span>
                        <span>注册于 {new Date(u.createdAt).toLocaleDateString("zh-CN")}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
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
