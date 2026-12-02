"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Globe2,
  Loader2,
  Mail,
  MousePointerClick,
  Radar,
  RefreshCw,
  Save,
  Search,
  Send,
  Smartphone,
  Monitor,
  Trash2,
  UserPlus,
} from "lucide-react";

interface AdminLeadRow {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  websiteUrl: string;
  segment: string;
  auditScore: number | null;
  auditGrade: string;
  status: string;
  source: string;
  consentStatus: string;
  contactIntent: string;
  sourceNote: string;
  sourceUrl: string;
  lastSentAt: string | null;
  clickCount: number;
  reportUrl: string;
  createdAt: string;
}

interface VisitorClickEvent {
  at: string;
  label: string;
  path: string;
  target?: string;
}

interface VisitorAuditedDomain {
  domain: string;
  url: string;
  score: number;
  grade: string;
  at: string;
}

interface VisitorSessionRow {
  sessionId: string;
  firstPath: string;
  lastPath: string;
  landingReferrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: "desktop" | "mobile";
  dwellSeconds: number;
  pageViews: number;
  clicks: VisitorClickEvent[];
  auditedDomains: VisitorAuditedDomain[];
  leadEmail: string;
  intentLevel: "hot" | "warm" | "cold";
  sourceLabel: string;
  createdAt: string;
  updatedAt: string;
  isHistoricalTelemetry?: boolean;
}

interface VisitorStats {
  totalAuditSessions: number;
  avgDwellSeconds: number;
  highIntentCount: number;
  withEmailCount: number;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
}

const LEAD_STATUSES = [
  { id: "new", label: "新线索" },
  { id: "audited", label: "已体检" },
  { id: "emailed", label: "已自动发报告" },
  { id: "contacted", label: "已主动跟进" },
  { id: "qualified", label: "高意向" },
  { id: "replied", label: "已回复" },
  { id: "won", label: "已成交" },
  { id: "archived", label: "已归档" },
  { id: "unsubscribed", label: "已退订" },
];

function formatDwell(sec: number): string {
  if (!sec || sec <= 0) return "< 5 秒";
  if (sec < 60) return `${sec} 秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分钟`;
}

export function AdminLeadsPanel({ onNotify }: Props) {
  const [subTab, setSubTab] = useState<"radar" | "crm">("radar");
  const [leads, setLeads] = useState<AdminLeadRow[]>([]);
  const [sessions, setSessions] = useState<VisitorSessionRow[]>([]);
  const [stats, setStats] = useState<VisitorStats>({
    totalAuditSessions: 0,
    avgDwellSeconds: 0,
    highIntentCount: 0,
    withEmailCount: 0,
  });
  const [emailProviderReady, setEmailProviderReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [draftEmail, setDraftEmail] = useState<Record<string, string>>({});
  const [draftStatus, setDraftStatus] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/leads?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载潜客与访客雷达失败");
      const list = (json.leads || []) as AdminLeadRow[];
      setLeads(list);
      setSessions((json.visitorSessions || []) as VisitorSessionRow[]);
      if (json.visitorStats) setStats(json.visitorStats as VisitorStats);
      setEmailProviderReady(Boolean(json.emailProviderReady));

      const em: Record<string, string> = {};
      const st: Record<string, string> = {};
      const nt: Record<string, string> = {};
      for (const l of list) {
        em[l.id] = l.email || "";
        st[l.id] = l.status;
        nt[l.id] = l.sourceNote || "";
      }
      setDraftEmail(em);
      setDraftStatus(st);
      setDraftNotes(nt);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载潜客数据失败", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify, q, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePromoteProspect = async (session: VisitorSessionRow, audited: VisitorAuditedDomain) => {
    const key = `promote:${session.sessionId}:${audited.domain}`;
    setBusyKey(key);
    try {
      const topClicks = session.clicks
        .slice(-4)
        .map((c) => c.label)
        .join(" / ");
      const behaviorNote = [
        `来源：${session.sourceLabel}`,
        session.dwellSeconds > 0 ? `停留：${formatDwell(session.dwellSeconds)}` : "",
        `浏览：${session.pageViews}页`,
        topClicks ? `点击：${topClicks}` : "",
      ]
        .filter(Boolean)
        .join("；");

      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: audited.url,
          companyName: audited.domain,
          auditScore: audited.score,
          auditGrade: audited.grade,
          behaviorNote,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "转入潜客库失败");
      onNotify(json.message || "已转入潜客库");
      await load();
      setSubTab("crm");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "转入潜客库失败", "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleOneClickFollowup = async (lead: AdminLeadRow) => {
    const email = (draftEmail[lead.id] ?? lead.email ?? "").trim();
    if (!email) {
      onNotify("请先填写该潜客的联系邮箱，或点击「一键探测邮箱」后再发送", "error");
      return;
    }
    if (
      !confirm(
        `确认立即通过官方邮件通道向 ${email} 发送《${lead.companyName || lead.websiteUrl} 专属 AI 诊断报告（含 PDF 链接）》吗？`
      )
    ) {
      return;
    }
    setBusyKey(`send:${lead.id}`);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_followup",
          leadId: lead.id,
          email,
          locale: "zh",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "发送跟进邮件失败");
      onNotify(json.message || "诊断跟进邮件已发出");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "发送跟进邮件失败", "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyOutreachPitch = (lead: AdminLeadRow) => {
    const domain = lead.websiteUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || lead.companyName;
    const pitch = `您好！我们刚帮 ${domain} 做了 2026 主流 AI 搜索引擎（ChatGPT / DeepSeek / 豆包 / Perplexity）收录技术检测，当前得分 ${lead.auditScore ?? "待测"}/100，发现缺少关键的 /llms.txt 或结构化标记，导致客户问 AI 时更容易推荐同行业竞品。${
      lead.reportUrl ? `\n完整可存 PDF 诊断报告：${lead.reportUrl}` : ""
    }\n我们已整理好可直接复制上线的 3 分钟修复代码包，也可以提供 ¥499 一次性代部署直冲 95+ 分，方便发您一份参考吗？`;
    navigator.clipboard?.writeText(pitch).catch(() => {});
    onNotify("已复制定制跟进话术（含 PDF 报告链接），可直接粘贴到微信 / 领英 / 官网表单");
  };

  const handleSave = async (id: string) => {
    setBusyKey(`save:${id}`);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          email: draftEmail[id] ?? "",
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
      setBusyKey(null);
    }
  };

  const handleDelete = async (lead: AdminLeadRow) => {
    if (!confirm(`确定删除线索 ${lead.email || lead.companyName} 吗？`)) return;
    setBusyKey(`del:${lead.id}`);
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
      setBusyKey(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Email",
      "Company",
      "Website",
      "AuditScore",
      "Status",
      "Source",
      "PDFReportUrl",
      "Note",
      "CreatedAt",
    ];
    const escape = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = leads.map((l) =>
      [
        l.email,
        l.companyName,
        l.websiteUrl,
        l.auditScore ?? "",
        l.status,
        l.source,
        l.reportUrl,
        l.sourceNote,
        l.createdAt,
      ]
        .map(escape)
        .join(",")
    );
    const blob = new Blob(["\uFEFF" + [header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `workagent-prospects-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已导出 ${leads.length} 条潜客跟进台账 CSV`);
  };

  const trackedLeadDomains = new Set(
    leads
      .map((l) => l.websiteUrl.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "").toLowerCase())
      .filter(Boolean)
  );

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Radar className="h-3.5 w-3.5 text-indigo-600" />
            近 30 天体检访客
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900">
            {stats.totalAuditSessions}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            其中已主动留邮 {stats.withEmailCount} 位
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Clock className="h-3.5 w-3.5 text-sky-600" />
            平均页面停留时长
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900">
            {stats.avgDwellSeconds > 0 ? formatDwell(stats.avgDwellSeconds) : "统计中"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">仅计入活跃可见停留时间</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Flame className="h-3.5 w-3.5 text-rose-500" />
            高意向行为访客
          </div>
          <div className="mt-1.5 text-2xl font-black text-rose-600">{stats.highIntentCount}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">点击收银台 / 注册 / PDF / 复制代码</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Mail className="h-3.5 w-3.5 text-emerald-600" />
            统一潜客池（CRM）
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900">{leads.length}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                emailProviderReady
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              {emailProviderReady ? "一键发信通道已就绪" : "请先配置发信 API"}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">支持自动探测公开邮箱 + 一键触发跟进</div>
        </div>
      </div>

      {/* Main Unified Follow-Up Workspace */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSubTab("radar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                subTab === "radar"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              体检访客行为雷达（{sessions.length}）
            </button>
            <button
              type="button"
              onClick={() => setSubTab("crm")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                subTab === "crm"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              统一潜客 CRM 跟进台（{leads.length}）
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === "crm" && (
              <>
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
              </>
            )}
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

        {/* SUB-TAB 1: VISITOR BEHAVIOR RADAR */}
        {subTab === "radar" && (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-slate-500">
              实时追踪每一位公开体验访客的<strong>体检官网与分数、访问来源、有效停留时长与点击轨迹</strong>。对高意向未留邮企业，可点击右侧<strong>「一键转入潜客并探测公开邮箱」</strong>统一跟进。
            </p>

            {loading && sessions.length === 0 ? (
              <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                正在加载访客行为雷达...
              </div>
            ) : sessions.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">暂无访客体检会话记录</p>
            ) : (
              sessions.map((s) => {
                const primaryAudit = s.auditedDomains[0];
                const cleanDom = primaryAudit?.domain.replace(/^www\./i, "").toLowerCase() || "";
                const alreadyInCrm = Boolean(cleanDom && trackedLeadDomains.has(cleanDom));
                const promoteKey = primaryAudit
                  ? `promote:${s.sessionId}:${primaryAudit.domain}`
                  : "";

                return (
                  <div
                    key={s.sessionId}
                    className={`rounded-2xl border p-4 transition ${
                      s.intentLevel === "hot"
                        ? "border-rose-200 bg-rose-50/30"
                        : "border-slate-200 bg-slate-50/50"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              s.intentLevel === "hot"
                                ? "bg-rose-600 text-white"
                                : s.intentLevel === "warm"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {s.intentLevel === "hot"
                              ? "🔥 高意向"
                              : s.intentLevel === "warm"
                                ? "⚡ 中意向"
                                : "👀 体验浏览"}
                          </span>

                          <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-700 ring-1 ring-slate-200">
                            来源：{s.sourceLabel}
                            {s.landingReferrer && s.landingReferrer !== s.sourceLabel
                              ? ` (${s.landingReferrer})`
                              : ""}
                          </span>

                          <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                            <Clock className="h-3 w-3 text-sky-600" />
                            {s.isHistoricalTelemetry
                              ? "历史体检记录"
                              : `停留 ${formatDwell(s.dwellSeconds)} · ${s.pageViews} 页`}
                          </span>

                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            {s.deviceType === "mobile" ? (
                              <Smartphone className="h-3 w-3" />
                            ) : (
                              <Monitor className="h-3 w-3" />
                            )}
                            {s.firstPath}
                            {s.lastPath !== s.firstPath ? ` → ${s.lastPath}` : ""}
                          </span>

                          {s.leadEmail ? (
                            <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                              ✓ 已留邮：{s.leadEmail}
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                              未留邮
                            </span>
                          )}
                        </div>

                        {/* Audited Domains */}
                        {s.auditedDomains.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[11px] font-semibold text-slate-500">
                              体检官网：
                            </span>
                            {s.auditedDomains.map((d) => (
                              <a
                                key={`${s.sessionId}-${d.domain}`}
                                href={d.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:border-indigo-400"
                              >
                                <Globe2 className="h-3.5 w-3.5 text-indigo-600" />
                                {d.domain}
                                <span
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                                    d.score < 60
                                      ? "bg-rose-100 text-rose-700"
                                      : d.score < 85
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-emerald-100 text-emerald-700"
                                  }`}
                                >
                                  {d.score}/100 ({d.grade})
                                </span>
                                <ExternalLink className="h-3 w-3 text-slate-400" />
                              </a>
                            ))}
                          </div>
                        )}

                        {/* Click Timeline */}
                        {s.clicks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                              <MousePointerClick className="h-3 w-3 text-indigo-500" />
                              点击轨迹：
                            </span>
                            {s.clicks.slice(-8).map((c, idx) => (
                              <span
                                key={`${c.at}-${idx}`}
                                title={`${c.path} · ${new Date(c.at).toLocaleTimeString("zh-CN")}`}
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                              >
                                {c.label}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <span className="text-[11px] text-slate-400">
                          {new Date(s.updatedAt).toLocaleString("zh-CN")}
                        </span>
                        {primaryAudit && (
                          <button
                            type="button"
                            disabled={busyKey === promoteKey}
                            onClick={() => void handlePromoteProspect(s, primaryAudit)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow-2xs transition disabled:opacity-50 ${
                              alreadyInCrm
                                ? "border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
                                : "bg-indigo-600 text-white hover:bg-indigo-700"
                            }`}
                          >
                            {busyKey === promoteKey ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <UserPlus className="h-3.5 w-3.5" />
                            )}
                            {alreadyInCrm
                              ? "更新潜客并重新探测邮箱"
                              : "一键转入潜客 + 探测公开邮箱"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* SUB-TAB 2: UNIFIED PROSPECT CRM */}
        {subTab === "crm" && (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-slate-500">
              统一管理主动留资客户与从访客雷达转入的潜在企业：可直接补充/核对联系邮箱，<strong>一键触发发送带专属 PDF 诊断书的跟进邮件</strong>，或一键复制定制话术用于微信/官网表单触达。
            </p>

            {loading && leads.length === 0 ? (
              <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                加载线索列表中...
              </div>
            ) : leads.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">暂无匹配潜客线索</p>
            ) : (
              leads.map((l) => (
                <div key={l.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900">
                        {l.companyName || l.contactName || "访客"}
                      </span>
                      {l.websiteUrl && (
                        <a
                          href={l.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-700 underline"
                        >
                          {l.websiteUrl}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {l.auditScore !== null && (
                        <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-slate-200">
                          体检 {l.auditScore}/100
                        </span>
                      )}
                      <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {l.source === "inbound_audit"
                          ? "主动留邮"
                          : l.source === "visitor_radar"
                            ? "访客雷达转入"
                            : l.source || "手工录入"}
                      </span>
                      {l.lastSentAt && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          已发信 {new Date(l.lastSentAt).toLocaleDateString("zh-CN")}
                        </span>
                      )}
                      {l.clickCount > 0 && (
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          回访点击 {l.clickCount} 次
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(l.createdAt).toLocaleString("zh-CN")}
                    </span>
                  </div>

                  {/* Row 2: Editable Email + 1-Click Outreach Actions */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="email"
                      value={draftEmail[l.id] ?? ""}
                      onChange={(e) => setDraftEmail({ ...draftEmail, [l.id]: e.target.value })}
                      placeholder="填写或确认联系邮箱（如 contact@company.com）"
                      className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={busyKey === `send:${l.id}` || !emailProviderReady}
                      onClick={() => void handleOneClickFollowup(l)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                      title={emailProviderReady ? "通过 Resend 立即发送定制诊断报告邮件" : "请先配置发信 API"}
                    >
                      {busyKey === `send:${l.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      一键发送诊断邮件
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyOutreachPitch(l)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      复制话术
                    </button>
                    {l.reportUrl && (
                      <a
                        href={l.reportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        PDF 诊断书
                      </a>
                    )}
                    {l.sourceUrl && l.sourceUrl !== l.websiteUrl && (
                      <a
                        href={l.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-indigo-700"
                      >
                        联系页 <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {/* Row 3: Stage + Behavior/Follow-up Note + Save/Delete */}
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <select
                      value={draftStatus[l.id] || l.status}
                      onChange={(e) => setDraftStatus({ ...draftStatus, [l.id]: e.target.value })}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      {LEAD_STATUSES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={draftNotes[l.id] ?? ""}
                      onChange={(e) => setDraftNotes({ ...draftNotes, [l.id]: e.target.value })}
                      placeholder="来源/停留/点击行为记录与跟进备注..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={busyKey === `save:${l.id}`}
                      onClick={() => void handleSave(l.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      保存
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `del:${l.id}`}
                      onClick={() => void handleDelete(l)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
