"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Globe2,
  Linkedin,
  Loader2,
  Mail,
  MapPin,
  Monitor,
  MousePointerClick,
  Pencil,
  Radar,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import {
  buildLinkedInOutreachKit,
  getSiteLanguageMeta,
  SUPPORTED_SITE_LANGUAGES,
  type SiteLanguageCode,
} from "@/lib/geo/site-language";
import {
  classifyOutreachEmail,
  type OutreachEmailClassification,
} from "@/lib/outreach-email-filter";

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
  siteLanguage?: SiteLanguageCode;
  emailClassification?: OutreachEmailClassification | null;
  isBlockedEmail?: boolean;
  linkedinCompanyUrl?: string;
  consentStatus: string;
  contactIntent: string;
  sourceNote: string;
  sourceUrl: string;
  hasPreDraft?: boolean;
  unsubscribed?: boolean;
  readyToSend?: boolean;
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
  clientIp?: string;
  countryCode?: string;
  countryName?: string;
  countryFlag?: string;
  city?: string;
  ipOrg?: string;
  isCloudAsn?: boolean;
  isLikelyRealOffice?: boolean;
  originNote?: string;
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

interface DiscoveredEmailItem {
  email: string;
  roleLabel: string;
  sourceType: string;
  sourceLabel: string;
  sourceUrl: string;
  confidence: "high" | "medium";
  blockReason?: string;
}

interface PublicSearchResponse {
  result: {
    query: string;
    companyName: string;
    domain: string;
    websiteUrl: string;
    contactPageUrl: string;
    linkedinCompanyUrl?: string;
    siteLanguage?: SiteLanguageCode;
    mailServerProvider: string;
    hasValidMx: boolean;
    contacts: DiscoveredEmailItem[];
    blockedContacts?: DiscoveredEmailItem[];
    sourcesChecked: string[];
    quickSearchLinks: Array<{ label: string; url: string }>;
  };
  auditPreview: {
    score: number;
    grade: string;
    missing: string[];
  } | null;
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
  const [subTab, setSubTab] = useState<"radar" | "search" | "crm">("crm");
  const [crmQuickFilter, setCrmQuickFilter] = useState<"all" | "ready" | "missing_email" | "sent">("all");
  const [mounted, setMounted] = useState(false);
  const [leads, setLeads] = useState<AdminLeadRow[]>([]);
  const [readyToSendCount, setReadyToSendCount] = useState(0);
  const [autoHarvestedCount, setAutoHarvestedCount] = useState(0);
  const [blockedEmailLeadsCount, setBlockedEmailLeadsCount] = useState(0);
  const [syncingAudited, setSyncingAudited] = useState(false);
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

  // Public Web Contact Search State
  const [contactQuery, setContactQuery] = useState("");
  const [searchingContacts, setSearchingContacts] = useState(false);
  const [searchResult, setSearchResult] = useState<PublicSearchResponse | null>(null);

  // Targeted Outreach Email Composer Modal State
  const [composer, setComposer] = useState<{
    leadId: string;
    companyName: string;
    websiteUrl: string;
    email: string;
    subject: string;
    body: string;
    reportUrl: string;
    locale: SiteLanguageCode;
    sending: boolean;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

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
      setReadyToSendCount(Number(json.readyToSendCount || 0));
      setAutoHarvestedCount(Number(json.autoHarvestedCount || 0));
      setBlockedEmailLeadsCount(Number(json.blockedEmailLeadsCount || 0));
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

  const runPublicContactSearch = async (queryInput: string) => {
    const clean = queryInput.trim();
    if (!clean) {
      onNotify("请输入公司名称或官网域名（例如 abearglobal.com 或 PingCAP）", "error");
      return;
    }
    setContactQuery(clean);
    setSubTab("search");
    setSearchingContacts(true);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "search_public_contacts",
          query: clean,
          runAudit: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "公开邮箱搜索失败");
      setSearchResult({
        result: json.result,
        auditPreview: json.auditPreview || null,
      });
      const count = json.result?.contacts?.length || 0;
      onNotify(
        count > 0
          ? `已从公开信息中检出 ${count} 个企业邮箱（邮局：${json.result.mailServerProvider}）`
          : `该官网暂未公开明文邮箱，已整理联系页与快捷全网搜索入口`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "公开邮箱搜索失败", "error");
    } finally {
      setSearchingContacts(false);
    }
  };

  const openTargetedComposer = async (
    leadId: string,
    companyName: string,
    websiteUrl: string,
    email: string,
    locale?: SiteLanguageCode
  ) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      onNotify("请先填写或探测目标联系邮箱后再定制发送", "error");
      return;
    }
    setBusyKey(`draft:${leadId}`);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "draft_followup",
          leadId,
          email: cleanEmail,
          ...(locale ? { locale } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "生成邮件草稿失败");
      setComposer({
        leadId,
        companyName,
        websiteUrl,
        email: cleanEmail,
        subject: json.subject || "",
        body: json.body || "",
        reportUrl: json.reportUrl || "",
        locale: (json.resolvedLocale || locale || "en") as SiteLanguageCode,
        sending: false,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "生成邮件草稿失败", "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmSendComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composer) return;
    setComposer({ ...composer, sending: true });
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_followup",
          leadId: composer.leadId,
          email: composer.email.trim(),
          subject: composer.subject.trim(),
          body: composer.body.trim(),
          locale: composer.locale,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "发送失败");
      onNotify(json.message || "针对性诊断邮件已发出！");
      setComposer(null);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "发送失败", "error");
      setComposer((prev) => (prev ? { ...prev, sending: false } : null));
    }
  };

  const handlePromoteAllEmailsFromSearch = async () => {
    if (!searchResult || searchResult.result.contacts.length === 0) return;
    setBusyKey("search-promote-all");
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "promote_all_emails",
          websiteUrl: searchResult.result.websiteUrl,
          companyName: searchResult.result.companyName,
          emails: searchResult.result.contacts.map((c) => c.email),
          siteLanguage: searchResult.result.siteLanguage,
          auditScore: searchResult.auditPreview?.score ?? null,
          auditGrade: searchResult.auditPreview?.grade || "",
          auditMissing: searchResult.auditPreview?.missing || [],
          contactSourceUrl: searchResult.result.contactPageUrl,
          linkedinCompanyUrl: searchResult.result.linkedinCompanyUrl || "",
          behaviorNote: `全网批量导入 ${searchResult.result.contacts.length} 个安全业务邮箱`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "批量加入队列失败");
      onNotify(json.message || "已批量加入可发队列");
      await load();
      setSubTab("crm");
      setCrmQuickFilter("ready");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "批量加入队列失败", "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handlePromoteFromSearch = async (selectedEmail?: string, sourceUrl?: string, openComposerAfter = false) => {
    if (!searchResult) return;
    const key = `search-promote:${selectedEmail || "noemail"}`;
    setBusyKey(key);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: searchResult.result.websiteUrl,
          companyName: searchResult.result.companyName,
          preferredEmail: selectedEmail || "",
          siteLanguage: searchResult.result.siteLanguage,
          auditScore: searchResult.auditPreview?.score ?? null,
          auditGrade: searchResult.auditPreview?.grade || "",
          auditMissing: searchResult.auditPreview?.missing || [],
          contactSourceUrl: sourceUrl || searchResult.result.contactPageUrl,
          behaviorNote: `全网公开检索入库（来源：${sourceUrl || searchResult.result.websiteUrl}）`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "入库失败");
      onNotify(json.message || "已收录至统一潜客 CRM");
      await load();
      if (openComposerAfter && json.lead?.id && (selectedEmail || json.lead?.email)) {
        await openTargetedComposer(
          json.lead.id,
          json.lead.companyName || searchResult.result.companyName,
          json.lead.websiteUrl || searchResult.result.websiteUrl,
          selectedEmail || json.lead.email,
          searchResult.result.siteLanguage
        );
      } else {
        setSubTab("crm");
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "入库失败", "error");
    } finally {
      setBusyKey(null);
    }
  };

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

  const handleSyncAuditedProspects = async () => {
    setSyncingAudited(true);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_audited_prospects", limit: 8 }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "扫描体检官网失败");
      onNotify(json.message || "已完成体检官网自动扫描与邮箱收录");
      await load();
      setSubTab("crm");
      if (Number(json.withEmailCount || 0) > 0) {
        setCrmQuickFilter("ready");
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "扫描体检官网失败", "error");
    } finally {
      setSyncingAudited(false);
    }
  };

  const handleInstantOneClickSend = async (lead: AdminLeadRow) => {
    const targetEmail = (draftEmail[lead.id] ?? lead.email ?? "").trim();
    if (!targetEmail) {
      onNotify("该企业暂无联系邮箱，请先点「搜公开邮箱」或手工填写", "error");
      return;
    }
    if (lead.source !== "inbound_audit") {
      const cls = classifyOutreachEmail(targetEmail);
      if (!cls.sendable) {
        onNotify(`已拦截发送：${targetEmail} 属于${cls.roleLabel}（${cls.blockReason}）`, "error");
        return;
      }
    }
    if (!emailProviderReady) {
      onNotify("请先在「发信与渠道配置」绑定 Resend 发信通道", "error");
      return;
    }
    const langMeta = getSiteLanguageMeta(lead.siteLanguage);
    if (lead.lastSentAt) {
      const ok = confirm(
        `此前已于 ${new Date(lead.lastSentAt).toLocaleDateString("zh-CN")} 向 ${lead.companyName} (${targetEmail}) 发过邮件，确定再次一键发送（${langMeta.flag} ${langMeta.label}）吗？`
      );
      if (!ok) return;
    }
    setBusyKey(`instant:${lead.id}`);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_followup",
          leadId: lead.id,
          email: targetEmail,
          ...(lead.siteLanguage ? { locale: lead.siteLanguage } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "一键发送失败");
      onNotify(json.message || `已一键发送 ${langMeta.label} 诊断邮件至 ${targetEmail}`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "一键发送失败", "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyOutreachPitch = (lead: AdminLeadRow) => {
    const domain = lead.websiteUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || lead.companyName;
    const siteLang: SiteLanguageCode = lead.siteLanguage || "en";
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://geo.workagentpro.com";
    const liveAuditUrl = `${origin}/audit?url=${encodeURIComponent(lead.websiteUrl || `https://${domain}`)}&auto=1${siteLang === "zh" ? "" : "&lang=en"}`;
    const kit = buildLinkedInOutreachKit({
      companyName: lead.companyName || domain,
      domain,
      auditScore: lead.auditScore,
      auditGrade: lead.auditGrade,
      reportUrl: lead.reportUrl || undefined,
      liveAuditUrl,
      siteLanguage: siteLang,
      linkedinCompanyUrl: lead.linkedinCompanyUrl,
    });
    navigator.clipboard?.writeText(kit.fullDmPitch).catch(() => {});
    onNotify(
      `已复制 ${getSiteLanguageMeta(siteLang).flag} 领英决策人私信话术（含体检分与专属 PDF 报告链接），直接发给 CMO / 增长负责人即可`
    );
  };

  const handleCopyVisitorLinkedInDm = (session: VisitorSessionRow, audited: VisitorAuditedDomain) => {
    const isCn = session.countryCode === "CN" || session.countryCode === "HK" || session.countryCode === "TW";
    const siteLang: SiteLanguageCode = isCn || audited.domain.endsWith(".cn") ? "zh" : "en";
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://geo.workagentpro.com";
    const liveAuditUrl = `${origin}/audit?url=${encodeURIComponent(audited.url)}&auto=1${siteLang === "zh" ? "" : "&lang=en"}`;
    const kit = buildLinkedInOutreachKit({
      companyName: audited.domain,
      domain: audited.domain,
      auditScore: audited.score,
      auditGrade: audited.grade,
      liveAuditUrl,
      siteLanguage: siteLang,
    });
    navigator.clipboard?.writeText(kit.fullDmPitch).catch(() => {});
    onNotify(`已复制 ${audited.domain} 的领英决策人私信 + 免费诊断链接（${siteLang === "zh" ? "中文" : "English"}）`);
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

  const isLeadBlockedEmail = (l: AdminLeadRow) => {
    const em = (draftEmail[l.id] ?? l.email ?? "").trim();
    if (!em || l.source === "inbound_audit") return false;
    return !classifyOutreachEmail(em).sendable;
  };
  const isLeadReady = (l: AdminLeadRow) =>
    Boolean((draftEmail[l.id] ?? l.email ?? "").trim()) &&
    !l.unsubscribed &&
    !isLeadBlockedEmail(l) &&
    ["new", "audited"].includes(l.status.toLowerCase());
  const isLeadSent = (l: AdminLeadRow) =>
    Boolean(l.lastSentAt) ||
    ["emailed", "contacted", "replied", "converted", "won"].includes(l.status.toLowerCase());
  const isLeadMissingEmail = (l: AdminLeadRow) => !(draftEmail[l.id] ?? l.email ?? "").trim();

  const localReadyCount = leads.filter(isLeadReady).length;
  const localMissingCount = leads.filter(isLeadMissingEmail).length;
  const localSentCount = leads.filter(isLeadSent).length;
  const visibleLeads = leads.filter((l) => {
    if (crmQuickFilter === "ready") return isLeadReady(l);
    if (crmQuickFilter === "missing_email") return isLeadMissingEmail(l);
    if (crmQuickFilter === "sent") return isLeadSent(l);
    return true;
  });

  const composerModal =
    composer && mounted
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="定制针对性诊断跟进邮件"
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget && !composer.sending) setComposer(null);
            }}
          >
            <form
              onSubmit={handleConfirmSendComposer}
              className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    定制针对性诊断邮件 · {composer.companyName}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    可自由微调开场白与痛点，点击下方按钮立即通过 Resend 官方通道发出（附专属 PDF 报告链接）
                  </p>
                </div>
                <button
                  type="button"
                  disabled={composer.sending}
                  onClick={() => setComposer(null)}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4 p-6">
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-9">
                    <label className="mb-1 block text-xs font-bold text-slate-700">收件邮箱</label>
                    <input
                      type="email"
                      required
                      value={composer.email}
                      onChange={(e) => setComposer({ ...composer, email: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-bold text-slate-700">语言模板（自动匹配官网）</label>
                    <select
                      value={composer.locale}
                      onChange={(e) => {
                        const nextLoc = e.target.value as SiteLanguageCode;
                        void openTargetedComposer(
                          composer.leadId,
                          composer.companyName,
                          composer.websiteUrl,
                          composer.email,
                          nextLoc
                        );
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                    >
                      {SUPPORTED_SITE_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.flag} {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {composer.email.trim() && !classifyOutreachEmail(composer.email).sendable && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>
                      <strong>高垃圾邮件风险拦截：</strong>
                      {classifyOutreachEmail(composer.email).blockReason}。请更换为业务/市场/增长/创始人邮箱，或改用领英私信联系。
                    </span>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">邮件主题</label>
                  <input
                    required
                    value={composer.subject}
                    onChange={(e) => setComposer({ ...composer, subject: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">针对性邮件正文（已嵌入 PDF 诊断书链接）</label>
                    {composer.reportUrl && (
                      <a
                        href={composer.reportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                      >
                        预览对方将收到的 PDF 报告 <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <textarea
                    required
                    rows={12}
                    value={composer.body}
                    onChange={(e) => setComposer({ ...composer, body: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/40 p-3.5 font-mono text-xs leading-relaxed outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-[11px] text-slate-500">
                    发信自动附带退订链接并遵守每日安全限额
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={composer.sending}
                      onClick={() => setComposer(null)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={composer.sending || !emailProviderReady}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {composer.sending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      确认并立即发送邮件
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-4">
      {composerModal}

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
        <button
          type="button"
          onClick={() => {
            setSubTab("crm");
            setCrmQuickFilter(readyToSendCount > 0 ? "ready" : "all");
          }}
          className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white p-4 text-left shadow-xs transition hover:border-emerald-400"
        >
          <div className="flex items-center justify-between gap-1.5 text-xs font-semibold text-emerald-900">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-emerald-600" />
              待一键发送队列
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                emailProviderReady
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-50 text-amber-800"
              }`}
            >
              {emailProviderReady ? "发信就绪" : "待配发信"}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-700">{readyToSendCount}</span>
            <span className="text-xs font-semibold text-slate-500">/ 总潜客 {leads.length}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            已自动体检收录 {autoHarvestedCount} 家 · 点击直达待发池
          </div>
        </button>
      </div>

      {/* Main Unified Follow-Up Workspace */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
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
              一键发信 / 潜客 CRM（{leads.length}）
              {readyToSendCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    subTab === "crm"
                      ? "bg-emerald-400 text-slate-950"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {readyToSendCount} 待发
                </span>
              )}
            </button>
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
              体检访客雷达（{sessions.length}）
            </button>
            <button
              type="button"
              onClick={() => setSubTab("search")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                subTab === "search"
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              全网公开查公司邮箱
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingAudited}
              onClick={() => void handleSyncAuditedProspects()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {syncingAudited ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              {syncingAudited ? "正在自动扫描体检官网..." : "自动扫描历史体检官网并收录邮箱"}
            </button>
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
              实时追踪每一位公开体验访客的<strong>体检官网与分数、访问来源、有效停留时长与点击轨迹</strong>。对高意向未留邮企业，可一键深挖公开邮箱或直接入库跟进。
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

                          {s.countryCode && (
                            <span
                              title={s.originNote || s.ipOrg || s.countryName}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ${
                                s.isLikelyRealOffice
                                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                  : "bg-slate-100 text-slate-600 ring-slate-200"
                              }`}
                            >
                              <span>{s.countryFlag || "🌐"}</span>
                              <span>
                                {s.countryName || s.countryCode}
                                {s.city ? ` · ${s.city}` : ""}
                              </span>
                              {s.isLikelyRealOffice ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1 py-0.2 text-[9px] font-extrabold text-white">
                                  <Building2 className="h-2.5 w-2.5" />
                                  疑似公司本地
                                </span>
                              ) : s.isCloudAsn ? (
                                <span className="rounded bg-slate-300 px-1 py-0.2 text-[9px] font-bold text-slate-700">
                                  机房/代理
                                </span>
                              ) : null}
                            </span>
                          )}

                          {s.ipOrg && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-slate-500 ring-1 ring-slate-200">
                              <MapPin className="h-2.5 w-2.5 text-slate-400" />
                              {s.ipOrg.slice(0, 38)}
                            </span>
                          )}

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
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <a
                              href={
                                buildLinkedInOutreachKit({
                                  companyName: primaryAudit.domain,
                                  domain: primaryAudit.domain,
                                  auditScore: primaryAudit.score,
                                  auditGrade: primaryAudit.grade,
                                  liveAuditUrl: primaryAudit.url,
                                  siteLanguage:
                                    s.countryCode === "CN" || primaryAudit.domain.endsWith(".cn")
                                      ? "zh"
                                      : "en",
                                }).peopleSearchUrl
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
                              title="在领英一键检索该公司 CMO / VP Marketing / Head of Growth / Founder"
                            >
                              <Linkedin className="h-3.5 w-3.5" />
                              找领英负责人
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopyVisitorLinkedInDm(s, primaryAudit)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              title="复制带体检报告链接的领英私信开场白"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              复制领英私信
                            </button>
                            <button
                              type="button"
                              onClick={() => void runPublicContactSearch(primaryAudit.domain)}
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              <Search className="h-3.5 w-3.5" />
                              深搜公开邮箱
                            </button>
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
                              {alreadyInCrm ? "更新潜客" : "一键入库"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* SUB-TAB 2: MULTI-SOURCE PUBLIC COMPANY EMAIL SEARCH */}
        {subTab === "search" && (
          <div className="mt-4 space-y-5">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                全网公开商务邮箱检索 + 实时 GEO 体检 + 针对性发信
              </div>
              <p className="mt-1 text-xs text-slate-600">
                输入任意目标公司名或官网域名，系统自动多源检索其<strong>官网联系/关于/隐私/条款页、/llms.txt、security.txt、官方领英主页、GitHub 组织公开资料、IANA RDAP 公开注册信息与 DNS 企业邮局 MX 记录</strong>，同步跑出最新 AI 体检得分，挑中邮箱即可直接打开针对性邮件发送窗口。
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runPublicContactSearch(contactQuery);
                }}
                className="mt-3 flex flex-col gap-2 sm:flex-row"
              >
                <input
                  value={contactQuery}
                  onChange={(e) => setContactQuery(e.target.value)}
                  placeholder="输入公司名或官网域名（例如 abearglobal.com、PingCAP、shoplazza.com）"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs outline-none focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={searchingContacts}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                >
                  {searchingContacts ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  开始全网检索公开邮箱
                </button>
              </form>
            </div>

            {searchResult && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-black text-slate-900">
                        {searchResult.result.companyName}
                      </h3>
                      <a
                        href={searchResult.result.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs text-indigo-700 underline"
                      >
                        {searchResult.result.domain}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      {searchResult.result.siteLanguage && (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200">
                          官网语言：{getSiteLanguageMeta(searchResult.result.siteLanguage).flag}{" "}
                          {getSiteLanguageMeta(searchResult.result.siteLanguage).label}（自动匹配此语言发信）
                        </span>
                      )}
                      {searchResult.auditPreview && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold ${
                            searchResult.auditPreview.score < 60
                              ? "bg-rose-100 text-rose-700"
                              : searchResult.auditPreview.score < 85
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          实时体检 {searchResult.auditPreview.score}/100 ({searchResult.auditPreview.grade})
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2
                          className={`h-3.5 w-3.5 ${
                            searchResult.result.hasValidMx ? "text-emerald-600" : "text-amber-500"
                          }`}
                        />
                        企业邮局 MX：<strong>{searchResult.result.mailServerProvider}</strong>
                      </span>
                      <span>
                        已核查来源：{searchResult.result.sourcesChecked.slice(0, 5).join(" · ")}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {searchResult.result.contacts.length > 0 && (
                      <button
                        type="button"
                        disabled={busyKey === "search-promote-all"}
                        onClick={() => void handlePromoteAllEmailsFromSearch()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {busyKey === "search-promote-all" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Zap className="h-3.5 w-3.5" />
                        )}
                        一次全部加入可发队列（{searchResult.result.contacts.length} 个业务邮箱）
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyKey === "search-promote:noemail"}
                      onClick={() => void handlePromoteFromSearch(undefined, searchResult.result.contactPageUrl, false)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      仅收录到潜客库
                    </button>
                  </div>
                </div>

                {searchResult.result.contacts.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-800">
                      共检出 {searchResult.result.contacts.length} 个公开商务邮箱（点击右侧直接定制针对性诊断邮件）：
                    </div>
                    {searchResult.result.contacts.map((c) => (
                      <div
                        key={c.email}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-extrabold text-slate-900">
                              {c.email}
                            </span>
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                              {c.roleLabel}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                c.confidence === "high"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {c.confidence === "high" ? "同域名官方邮箱" : "关联公开邮箱"}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            来源：{c.sourceLabel} ·{" "}
                            <a
                              href={c.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-indigo-600 underline"
                            >
                              查看出处 ↗
                            </a>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyKey === `search-promote:${c.email}`}
                            onClick={() => void handlePromoteFromSearch(c.email, c.sourceUrl, true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {busyKey === `search-promote:${c.email}` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            收录并定制针对性发信
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-950">
                    <div className="font-bold">
                      该企业官网及公开组织页未直接展示安全业务邮箱（常见于仅用在线表单或只留了合规/客服邮箱的站点）
                    </div>
                    <p className="mt-1 text-amber-900">
                      你可以使用下方领英决策人入口直接联系 CMO / 增长负责人，或者点右上角「仅收录到潜客库」后在 CRM 中补充业务邮箱：
                    </p>
                  </div>
                )}

                {searchResult.result.blockedContacts && searchResult.result.blockedContacts.length > 0 && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 text-xs text-rose-900">
                    <div className="flex items-center gap-1.5 font-bold text-rose-800">
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                      已自动过滤拦截 {searchResult.result.blockedContacts.length} 个高垃圾邮件风险邮箱（数据合规/法务/安全/客服等，系统禁止发送）：
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {searchResult.result.blockedContacts.map((b) => (
                        <span
                          key={b.email}
                          title={b.blockReason || b.roleLabel}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-0.5 font-mono text-[11px] text-rose-700 line-through"
                        >
                          {b.email}
                          <span className="no-underline text-[10px] font-sans font-bold text-rose-600">
                            ({b.roleLabel})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick External Public Search Links */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[11px] font-semibold text-slate-500">补充全网检索入口：</span>
                  {searchResult.result.quickSearchLinks.map((lnk) => (
                    <a
                      key={lnk.label}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                    >
                      {lnk.label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                  <a
                    href={searchResult.result.contactPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                  >
                    打开官网联系页
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: UNIFIED PROSPECT CRM */}
        {subTab === "crm" && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 px-3.5 py-2.5 text-xs text-slate-700">
              <span>
                <strong>智能防垃圾邮件 + 多语种自动适配已开启：</strong>
                系统会自动过滤数据合规/隐私/法务/客服等高投诉邮箱（已拦截 {blockedEmailLeadsCount} 条风险线索），并自动按目标官网主页语种（中/英/日/韩/德/法/西）匹配开发信与海外英文 PDF 诊断书。
              </span>
            </div>

            {/* Quick Queue Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "ready" as const, label: `⚡ 待一键发送（${localReadyCount}）`, highlight: true },
                { id: "all" as const, label: `全部潜客（${leads.length}）` },
                { id: "missing_email" as const, label: `缺邮箱待补（${localMissingCount}）` },
                { id: "sent" as const, label: `已发送（${localSentCount}）` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setCrmQuickFilter(pill.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    crmQuickFilter === pill.id
                      ? pill.highlight
                        ? "bg-emerald-600 text-white shadow-2xs"
                        : "bg-slate-900 text-white shadow-2xs"
                      : pill.highlight && localReadyCount > 0
                        ? "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {loading && leads.length === 0 ? (
              <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                加载线索列表中...
              </div>
            ) : visibleLeads.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">
                {crmQuickFilter === "ready"
                  ? "当前没有待一键发送的潜客，可点右上角「自动扫描历史体检官网并收录邮箱」或切换到「全部潜客」"
                  : "暂无匹配潜客线索"}
              </p>
            ) : (
              visibleLeads.map((l) => {
                const currentEmail = (draftEmail[l.id] ?? l.email ?? "").trim();
                const emailCls = currentEmail ? classifyOutreachEmail(currentEmail) : null;
                const blockedNow = Boolean(
                  emailCls && !emailCls.sendable && l.source !== "inbound_audit"
                );
                const readyNow = isLeadReady(l);
                const siteLang: SiteLanguageCode = l.siteLanguage || "en";
                const langMeta = getSiteLanguageMeta(siteLang);
                const cleanDom =
                  l.websiteUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || l.companyName;
                const liKit = buildLinkedInOutreachKit({
                  companyName: l.companyName || cleanDom,
                  domain: cleanDom,
                  auditScore: l.auditScore,
                  auditGrade: l.auditGrade,
                  reportUrl: l.reportUrl || undefined,
                  liveAuditUrl: l.websiteUrl || `https://${cleanDom}`,
                  siteLanguage: siteLang,
                  linkedinCompanyUrl: l.linkedinCompanyUrl,
                });
                const hasLinkedin = Boolean(
                  l.linkedinCompanyUrl || l.sourceUrl?.toLowerCase().includes("linkedin.com")
                );
                return (
                <div
                  key={l.id}
                  className={`rounded-2xl border p-4 transition ${
                    blockedNow
                      ? "border-rose-200 bg-rose-50/30"
                      : readyNow
                        ? "border-emerald-200 bg-emerald-50/20"
                        : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900">
                        {l.companyName || l.contactName || "访客"}
                      </span>
                      <span
                        title={`将自动使用 ${langMeta.label} 模板发信`}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200"
                      >
                        {langMeta.flag} {langMeta.label}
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
                      {emailCls && (
                        <span
                          title={emailCls.blockReason || emailCls.roleLabel}
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            blockedNow
                              ? "bg-rose-100 text-rose-700 ring-1 ring-rose-200"
                              : emailCls.tier === "high_intent"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          {emailCls.roleLabel}
                        </span>
                      )}
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          l.source === "auto_audit_harvest"
                            ? "bg-emerald-100 text-emerald-800"
                            : l.source === "inbound_audit"
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-slate-200/80 text-slate-700"
                        }`}
                      >
                        {l.source === "auto_audit_harvest"
                          ? "⚡ 自动体检收录"
                          : l.source === "inbound_audit"
                            ? "主动留邮"
                            : l.source === "visitor_radar"
                              ? "雷达/检索入库"
                              : l.source || "手工录入"}
                      </span>
                      {readyNow && (
                        <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          已备好 {langMeta.label} 草稿与 PDF · 可一键发送
                        </span>
                      )}
                      {hasLinkedin && (
                        <a
                          href={l.linkedinCompanyUrl || l.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100"
                        >
                          领英公司页
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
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

                  {/* Row 2: Editable Email + Deep Search + Instant 1-Click Send + Edit Composer + LinkedIn */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="email"
                      value={draftEmail[l.id] ?? ""}
                      onChange={(e) => setDraftEmail({ ...draftEmail, [l.id]: e.target.value })}
                      placeholder="填写或通过右侧按钮深搜联系邮箱（如 contact@company.com）"
                      className={`min-w-[220px] flex-1 rounded-lg border px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500 ${
                        blockedNow
                          ? "border-rose-300 bg-rose-50/60 text-rose-800"
                          : "border-slate-300 bg-white"
                      }`}
                    />
                    {l.websiteUrl && (
                      <button
                        type="button"
                        onClick={() => void runPublicContactSearch(l.websiteUrl)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
                      >
                        <Search className="h-3.5 w-3.5" />
                        搜公开邮箱
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        busyKey === `instant:${l.id}` ||
                        !currentEmail ||
                        !emailProviderReady ||
                        blockedNow
                      }
                      onClick={() => void handleInstantOneClickSend(l)}
                      title={
                        blockedNow
                          ? `已拦截发送：${emailCls?.blockReason}`
                          : !currentEmail
                            ? "请先填写或深搜联系邮箱"
                            : `直接使用 ${langMeta.label} 专属诊断报告与 PDF 链接立即发出`
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold shadow-2xs disabled:opacity-50 ${
                        blockedNow
                          ? "bg-rose-200 text-rose-800"
                          : "bg-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {busyKey === `instant:${l.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : blockedNow ? (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      ) : (
                        <Zap className="h-3.5 w-3.5" />
                      )}
                      {blockedNow
                        ? "已拦截(防垃圾)"
                        : l.lastSentAt
                          ? `再次发送(${langMeta.code.toUpperCase()})`
                          : `一键发送(${langMeta.code.toUpperCase()})`}
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyKey === `draft:${l.id}` ||
                        !currentEmail ||
                        !emailProviderReady ||
                        blockedNow
                      }
                      onClick={() =>
                        void openTargetedComposer(
                          l.id,
                          l.companyName || l.websiteUrl,
                          l.websiteUrl,
                          currentEmail,
                          siteLang
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      {busyKey === `draft:${l.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Pencil className="h-3.5 w-3.5" />
                      )}
                      编辑后发
                    </button>
                    <a
                      href={liKit.peopleSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="在领英一键查找该公司的 CMO / VP Marketing / Head of Growth / 创始人"
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                    >
                      <Linkedin className="h-3.5 w-3.5" />
                      找领英负责人
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyOutreachPitch(l)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      复制领英私信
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
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
