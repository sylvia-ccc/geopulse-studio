"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from "lucide-react";

interface AdminLeadRow {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  websiteUrl: string;
  segment: string;
  auditScore: number | null;
  status: string;
  source: string;
  consentStatus: string;
  contactIntent: string;
  sourceNote: string;
  createdAt: string;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
}

const LEAD_STATUSES = [
  { id: "new", label: "新线索" },
  { id: "audited", label: "已体检" },
  { id: "contacted", label: "已联系" },
  { id: "qualified", label: "高意向" },
  { id: "replied", label: "已回复" },
  { id: "won", label: "已成交" },
  { id: "archived", label: "已归档" },
  { id: "unsubscribed", label: "已退订" },
];

export function AdminLeadsPanel({ onNotify }: Props) {
  const [leads, setLeads] = useState<AdminLeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [draftStatus, setDraftStatus] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/leads?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载潜客线索失败");
      const list = (json.leads || []) as AdminLeadRow[];
      setLeads(list);
      const st: Record<string, string> = {};
      const nt: Record<string, string> = {};
      for (const l of list) {
        st[l.id] = l.status;
        nt[l.id] = l.sourceNote || "";
      }
      setDraftStatus(st);
      setDraftNotes(nt);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载潜客线索失败", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify, q, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          status: draftStatus[id],
          sourceNote: draftNotes[id] ?? "",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      onNotify(json.message || "线索状态已保存");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (lead: AdminLeadRow) => {
    if (!confirm(`确定删除线索 ${lead.email || lead.companyName} 吗？`)) return;
    setBusyId(lead.id);
    try {
      const res = await fetch(`/api/admin/leads?id=${encodeURIComponent(lead.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "删除失败");
      onNotify("线索已删除");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const header = ["Email", "Company", "Contact", "Website", "AuditScore", "Status", "Intent", "Note", "CreatedAt"];
    const escape = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = leads.map((l) =>
      [l.email, l.companyName, l.contactName, l.websiteUrl, l.auditScore ?? "", l.status, l.contactIntent, l.sourceNote, l.createdAt]
        .map(escape)
        .join(",")
    );
    const blob = new Blob(["\uFEFF" + [header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `geopulse-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已导出 ${leads.length} 条潜客线索 CSV`);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Mail className="h-4 w-4 text-indigo-600" />
            潜客留资 CRM 跟进台（{leads.length}）
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            管理从 30 秒免费体检页主动留资的客户，随时标记跟进阶段、记备注、导出 CSV 或清理测试线索。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜邮箱 / 公司 / 官网..."
              className="rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <select
            aria-label="筛选线索状态"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="">全部阶段</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={leads.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            导出 CSV
          </button>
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

      {loading && leads.length === 0 ? (
        <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          加载线索列表中...
        </div>
      ) : leads.length === 0 ? (
        <p className="py-10 text-center text-xs text-slate-400">暂无匹配留资线索</p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {leads.map((l) => (
            <div key={l.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{l.companyName || l.contactName || "访客"}</span>
                  <span className="font-mono text-indigo-700">{l.email}</span>
                  {l.websiteUrl && (
                    <a
                      href={l.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[11px] text-slate-500 underline"
                    >
                      {l.websiteUrl}
                    </a>
                  )}
                  {l.auditScore !== null && (
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-slate-200">
                      体检 {l.auditScore}/100
                    </span>
                  )}
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {l.consentStatus === "opted_in" ? "已合规授权 Opt-In" : l.consentStatus}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(l.createdAt).toLocaleString("zh-CN")}
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  value={draftStatus[l.id] || l.status}
                  onChange={(e) => setDraftStatus({ ...draftStatus, [l.id]: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                >
                  {LEAD_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.id})
                    </option>
                  ))}
                </select>
                <input
                  value={draftNotes[l.id] ?? ""}
                  onChange={(e) => setDraftNotes({ ...draftNotes, [l.id]: e.target.value })}
                  placeholder="填写跟进备注（如：已发修复方案，预约周四演示）..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void handleSave(l.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  保存
                </button>
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void handleDelete(l)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
