"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Crown,
  Loader2,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { AdminPermission } from "@/types/geo";

interface PermissionCatalogItem {
  id: AdminPermission;
  label: string;
  description: string;
  superAdminOnly?: boolean;
}

interface AdminTeamMemberRow {
  id: string;
  email: string;
  name: string;
  company: string;
  isSuperAdmin: boolean;
  adminPermissions: AdminPermission[];
  plan: string;
  creditsBalance: number;
  createdAt: string;
}

interface CandidateUserRow {
  id: string;
  email: string;
  name: string;
  company: string;
  plan: string;
  createdAt: string;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onChanged?: () => Promise<void>;
}

const DEFAULT_DELEGABLE: AdminPermission[] = ["analytics", "orders"];

export function AdminTeamPanel({ onNotify, onChanged }: Props) {
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<AdminTeamMemberRow[]>([]);
  const [candidates, setCandidates] = useState<CandidateUserRow[]>([]);
  const [catalog, setCatalog] = useState<PermissionCatalogItem[]>([]);
  const [editingPerms, setEditingPerms] = useState<Record<string, AdminPermission[]>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add / promote form
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<AdminPermission[]>(DEFAULT_DELEGABLE);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/team", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载管理员团队失败");
      setMembers(json.members || []);
      setCandidates(json.candidates || []);
      setCatalog((json.permissionCatalog || []).filter((p: PermissionCatalogItem) => !p.superAdminOnly));
      const initialEdits: Record<string, AdminPermission[]> = {};
      for (const m of (json.members || []) as AdminTeamMemberRow[]) {
        initialEdits[m.id] = m.adminPermissions.filter((p) => p !== "team_manage");
      }
      setEditingPerms(initialEdits);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载管理员团队失败", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleNewPerm = (perm: AdminPermission) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const toggleMemberPerm = (userId: string, perm: AdminPermission) => {
    setEditingPerms((prev) => {
      const cur = prev[userId] || [];
      return {
        ...prev,
        [userId]: cur.includes(perm) ? cur.filter((p) => p !== perm) : [...cur, perm],
      };
    });
  };

  const handleGrantOrCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      onNotify("请输入协管员邮箱", "error");
      return;
    }
    if (selectedPerms.length === 0) {
      onNotify("请至少勾选 1 项管理权限", "error");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim(),
          password: password.trim(),
          permissions: selectedPerms,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "授权失败");
      setEmail("");
      setName("");
      setPassword("");
      setSelectedPerms(DEFAULT_DELEGABLE);
      onNotify(json.message || "已开放协管员权限");
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "授权失败", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMember = async (memberId: string) => {
    const perms = editingPerms[memberId] || [];
    if (perms.length === 0) {
      onNotify("请至少保留 1 项权限，如需彻底撤权请点击右侧撤销按钮", "error");
      return;
    }
    setBusyId(memberId);
    try {
      const res = await fetch("/api/admin/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: memberId, permissions: perms }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      onNotify(json.message || "权限已更新");
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (member: AdminTeamMemberRow) => {
    if (!confirm(`确定撤销 ${member.email} 的管理员权限并降级为普通用户吗？`)) return;
    setBusyId(member.id);
    try {
      const res = await fetch(`/api/admin/team?userId=${encodeURIComponent(member.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "撤销失败");
      onNotify(json.message || "已撤销管理员权限");
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "撤销失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        加载管理员团队与权限矩阵...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Add or Promote Collaborator Admin */}
      <form
        onSubmit={handleGrantOrCreate}
        className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
              <Crown className="h-3.5 w-3.5" />
              仅超级管理员可见 · 细粒度 RBAC 授权
            </div>
            <h2 className="mt-1.5 text-base font-bold text-slate-900">
              新增协管员 / 为已有用户开放后台权限
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              按需勾选模块权限（如仅开放「数据大盘 + 审稿放行」，不给看收款或账号凭据），支持随时调整或一键收回。
            </p>
          </div>
          {candidates.length > 0 && (
            <select
              aria-label="从已注册用户快捷选择"
              value=""
              onChange={(e) => {
                const picked = candidates.find((c) => c.email === e.target.value);
                if (picked) {
                  setEmail(picked.email);
                  setName(picked.name);
                  setPassword("");
                }
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="">快捷选择已有注册用户...</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.email}>
                  {c.name} ({c.email})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">协管员邮箱 *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ops@company.com"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">姓名 / 备注</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="运营同事 / 内容审核员"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              初始密码（仅未注册新邮箱需填，≥8位）
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="已有账号留空即可直接提权"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="mt-4">
          <div className="text-xs font-bold text-slate-700">选择要开放的后台管理模块：</div>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((perm) => {
              const checked = selectedPerms.includes(perm.id);
              return (
                <button
                  key={perm.id}
                  type="button"
                  onClick={() => toggleNewPerm(perm.id)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    checked
                      ? "border-indigo-500 bg-indigo-50/70"
                      : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <span>
                    <span className="block text-xs font-bold text-slate-900">{perm.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">
                      {perm.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            安全边界：协管员永远无法增删其他管理员或修改你的超级管理员身份。
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
            确认开放管理员权限
          </button>
        </div>
      </form>

      {/* Current Admin Team Roster */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              当前管理员团队（共 {members.length} 位）
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              勾选或取消任意协管员的细分模块后点击「保存权限」立即生效，后端 API 同步强制校验。
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {members.map((m) => {
            const draftPerms = editingPerms[m.id] || [];
            return (
              <div
                key={m.id}
                className={`rounded-xl border p-4 ${
                  m.isSuperAdmin
                    ? "border-amber-200 bg-amber-50/40"
                    : "border-slate-200 bg-slate-50/40"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{m.name}</span>
                      <span className="font-mono text-xs text-slate-500">{m.email}</span>
                      {m.isSuperAdmin ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          <Crown className="h-3 w-3" />
                          超级管理员（最高权限）
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                          <ShieldCheck className="h-3 w-3" />
                          协管员 · 已开放 {m.adminPermissions.length} 项权限
                        </span>
                      )}
                    </div>
                  </div>
                  {!m.isSuperAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void handleSaveMember(m.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-600 disabled:opacity-60"
                      >
                        {busyId === m.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Save className="h-3 w-3" />
                        )}
                        保存权限
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void handleRevoke(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        <Trash2 className="h-3 w-3" />
                        撤销管理权
                      </button>
                    </div>
                  )}
                </div>

                {m.isSuperAdmin ? (
                  <p className="mt-2 text-xs text-amber-900/80">
                    拥有全站最高权限（全站数据大盘、内容复核、渠道管理、收款配置、自动增长队列、用户管理、管理员团队授权），且受系统保护不可被他人降级。
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {catalog.map((perm) => {
                      const active = draftPerms.includes(perm.id);
                      return (
                        <button
                          key={perm.id}
                          type="button"
                          onClick={() => toggleMemberPerm(m.id, perm.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            active
                              ? "border-indigo-500 bg-indigo-600 text-white"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                          {perm.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
