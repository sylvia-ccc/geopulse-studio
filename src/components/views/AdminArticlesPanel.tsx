"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  EyeOff,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";

interface AdminArticleRow {
  id: string;
  userId: string;
  authorEmail: string;
  authorName: string;
  brandName: string;
  title: string;
  slug: string;
  targetKeyword: string;
  geoScore: number;
  status: "published" | "draft";
  views: number;
  publishedAt: string | null;
  updatedAt: string;
  safetyPassed: boolean;
  safetyRiskLevel: "safe" | "warning" | "blocked";
  safetyBlockers: string[];
  safetyWarnings: string[];
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
}

export function AdminArticlesPanel({ onNotify }: Props) {
  const [articles, setArticles] = useState<AdminArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/articles?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载全站文章失败");
      setArticles(json.articles || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载全站文章失败", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify, q, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleStatus = async (art: AdminArticleRow) => {
    const action = art.status === "published" ? "unpublish" : "publish";
    setBusyId(art.id);
    try {
      const res = await fetch("/api/admin/articles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: art.id, action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "状态更新失败");
      onNotify(json.message || "文章状态已更新");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "状态更新失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handlePushIndexNow = async (art: AdminArticleRow) => {
    setBusyId(art.id);
    try {
      const url = `${window.location.origin}/p/${art.slug}`;
      const res = await fetch("/api/admin/indexnow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: [url] }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "IndexNow 推送失败");
      onNotify(`已将该文章推送至 IndexNow：/p/${art.slug}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "IndexNow 推送失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (art: AdminArticleRow) => {
    if (!confirm(`确定永久删除文章《${art.title}》吗？此操作不可撤销！`)) return;
    setBusyId(art.id);
    try {
      const res = await fetch(`/api/admin/articles?id=${encodeURIComponent(art.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "删除失败");
      onNotify(json.message || "文章已删除");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const flaggedCount = articles.filter((a) => !a.safetyPassed).length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="h-4 w-4 text-indigo-600" />
            全站文章内容安全审核与上下架（{articles.length} 篇
            {flaggedCount > 0 ? ` · 含 ${flaggedCount} 篇拦截风险` : ""}）
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            跨所有注册用户统一巡查公开发布的文章，支持一键强制下架违规内容、重新上线、单篇推 IndexNow 收录或永久删除。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜标题 / Slug / 作者邮箱..."
              className="rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <select
            aria-label="筛选文章状态"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="">全部文章</option>
            <option value="published">仅已上线</option>
            <option value="draft">仅草稿/已下架</option>
            <option value="flagged">仅存在安全拦截风险</option>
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

      {loading && articles.length === 0 ? (
        <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          正在扫描全站文章与内容安全状态...
        </div>
      ) : articles.length === 0 ? (
        <p className="py-10 text-center text-xs text-slate-400">暂无匹配文章</p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {articles.map((art) => (
            <div
              key={art.id}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-4 lg:flex-row lg:items-center ${
                !art.safetyPassed
                  ? "border-rose-300 bg-rose-50/40"
                  : "border-slate-200 bg-slate-50/50"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      art.status === "published"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {art.status === "published" ? "已上线" : "草稿/下架"}
                  </span>
                  {art.safetyPassed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      安全通过
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                      <ShieldAlert className="h-3 w-3" />
                      风险：{art.safetyBlockers.join(" / ")}
                    </span>
                  )}
                  <span className="font-mono text-[11px] font-bold text-indigo-700">
                    GEO {art.geoScore}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    作者：{art.authorEmail || art.authorName}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="truncate text-sm font-bold text-slate-900">{art.title}</span>
                  {art.status === "published" && (
                    <a
                      href={`/p/${art.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-indigo-600 hover:text-indigo-800"
                      title="打开文章页"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  /p/{art.slug} · 更新于 {new Date(art.updatedAt).toLocaleString("zh-CN")}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {art.status === "published" && (
                  <button
                    type="button"
                    disabled={busyId === art.id}
                    onClick={() => void handlePushIndexNow(art)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    推收录
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === art.id}
                  onClick={() => void handleToggleStatus(art)}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                    art.status === "published"
                      ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  {art.status === "published" ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      强制下架
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      重新上架
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busyId === art.id}
                  onClick={() => void handleDelete(art)}
                  title="永久删除文章"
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
