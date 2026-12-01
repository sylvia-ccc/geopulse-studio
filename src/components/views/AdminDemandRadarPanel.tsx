"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Radar,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";

interface RadarPreset {
  id: string;
  label: string;
  queryEn: string;
  queryZh: string;
  description: string;
}

interface ChineseLauncher {
  platform: string;
  label: string;
  url: string;
  suggestedAngle: string;
}

interface RadarItem {
  id: string;
  platform: "hackernews" | "github" | "reddit" | "devto" | "v2ex";
  title: string;
  url: string;
  author: string;
  snippet: string;
  matchedKeyword: string;
  intentScore: number;
  language: "en" | "zh" | "ja";
  replyDraft: string;
  status: "new" | "replied" | "skipped";
  publishedAt: string;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
}

const PLATFORM_BADGES: Record<RadarItem["platform"], { label: string; cls: string }> = {
  hackernews: { label: "Hacker News", cls: "bg-orange-100 text-orange-800" },
  github: { label: "GitHub Issues", cls: "bg-slate-200 text-slate-800" },
  reddit: { label: "Reddit", cls: "bg-rose-100 text-rose-800" },
  devto: { label: "DEV.to", cls: "bg-indigo-100 text-indigo-800" },
  v2ex: { label: "V2EX 中文", cls: "bg-emerald-100 text-emerald-800" },
};

const ZH_QUICK_REPLY = `分享一个实测经验，供参考：
1. 先排查技术底座：很多官网被 DeepSeek / 豆包 / ChatGPT 漏抓，不是文章写少了，而是 robots.txt 或 CDN 把 AI 检索爬虫（如 OAI-SearchBot / PerplexityBot）挡在外面，或者纯前端渲染让爬虫看到空白页。
2. 补齐 /llms.txt 和 Schema JSON-LD：我们刚实测了 60 家头部网站（硅基流动 94 分 vs DeepSeek 58 分、Canva 24 分），配齐这两个文件的站点平均分高出 30 分以上。
3. 多做第三方高权重信源交叉验证（技术专栏、问答、行业对比表），比只在官网堆形容词有效得多。

（透明说明：我维护了一个 MIT 开源的免费体检工具，不用注册 30 秒可测官网 AI 爬虫状态并直接给复制即用的修复代码：https://geo.workagentpro.com/audit?utm_source=zh_community&utm_medium=demand_radar&utm_campaign=qa_reply ）`;

export function AdminDemandRadarPanel({ onNotify }: Props) {
  const [items, setItems] = useState<RadarItem[]>([]);
  const [presets, setPresets] = useState<RadarPreset[]>([]);
  const [launchers, setLaunchers] = useState<ChineseLauncher[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  const [presetId, setPresetId] = useState("all_geo");
  const [customQuery, setCustomQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("new");
  const [platformFilter, setPlatformFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [lastScanStats, setLastScanStats] = useState<Record<string, number> | null>(null);

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (platformFilter) qs.set("platform", platformFilter);
      if (languageFilter) qs.set("language", languageFilter);
      const res = await fetch(`/api/admin/demand-radar?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "加载全网提问雷达失败");
      const list = (json.items || []) as RadarItem[];
      setItems(list);
      setPresets(json.presets || []);
      setLaunchers(json.chineseLaunchers || []);
      const nextDrafts: Record<string, string> = {};
      for (const it of list) nextDrafts[it.id] = it.replyDraft;
      setDrafts(nextDrafts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "加载失败", "error");
    } finally {
      setLoading(false);
    }
  }, [languageFilter, onNotify, platformFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const runScan = async (scanAllPresets: boolean) => {
    setScanning(true);
    try {
      const res = await fetch("/api/admin/demand-radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presetId,
          customQuery: scanAllPresets ? undefined : customQuery.trim() || undefined,
          scanAllPresets,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "扫描失败");
      setLastScanStats(json.byPlatform || null);
      onNotify(json.message || "全网高意向提问扫描完成");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "扫描失败", "error");
    } finally {
      setScanning(false);
    }
  };

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    await runScan(false);
  };

  const handleUpdate = async (
    id: string,
    updates: { status?: "new" | "replied" | "skipped"; replyDraft?: string },
    successMsg: string
  ) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/demand-radar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...updates }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "操作失败");
      onNotify(successMsg);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "操作失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/demand-radar?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("删除失败");
      onNotify("已移除该条雷达线索");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyAndOpen = async (item: RadarItem) => {
    const text = drafts[item.id] ?? item.replyDraft;
    await navigator.clipboard.writeText(text);
    setCopiedId(item.id);
    onNotify("已复制纯干货回复草稿，并为你打开原帖页面！");
    window.open(item.url, "_blank", "noopener,noreferrer");
    setTimeout(() => setCopiedId(null), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Live Multi-Community Scanner Control */}
      <form
        onSubmit={handleScan}
        className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/60 via-white to-emerald-50/50 p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
              <Radar className="h-3.5 w-3.5" />
              100% 合规主动获客 · 公开问答精准截流（绝不爬隐私邮箱发垃圾冷邮）
            </div>
            <h2 className="mt-1.5 text-base font-extrabold text-slate-900">
              全网高意向提问雷达（Demand Radar）
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              实时扫描 Hacker News、GitHub Issues、Reddit、DEV.to 与 V2EX 公开讨论中正在问「怎么让 AI 搜到官网 / llms.txt / GEO 工具」的高意向帖子，并自动生成去广告味专业解答草稿，一键复制去原帖精准引流。
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 lg:grid-cols-12">
          <select
            aria-label="选择高意向关键词包"
            value={presetId}
            onChange={(e) => setPresetId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 lg:col-span-4"
          >
            {(presets.length > 0
              ? presets
              : [{ id: "all_geo", label: "全网 GEO & AI 收录核心词（推荐）", queryEn: "", queryZh: "", description: "" }]
            ).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <input
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="或输入自定义搜索词（留空则用左侧预设，如：PerplexityBot OR DeepSeek SEO）"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 lg:col-span-5"
          />
          <div className="flex flex-wrap gap-2 lg:col-span-3">
            <button
              type="submit"
              disabled={scanning}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm hover:from-indigo-700 hover:to-emerald-700 disabled:opacity-60"
            >
              {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />}
              {scanning ? "扫描中..." : "扫当前词"}
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => void runScan(true)}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
              title="一次并发扫描全部 4 套高意向关键词预设并自动校正日语草稿"
            >
              <Sparkles className="h-3.5 w-3.5" />
              全扫 4 套
            </button>
          </div>
        </div>

        {lastScanStats && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
            <span>本次各平台抓取：</span>
            {Object.entries(lastScanStats).map(([k, v]) => (
              <span key={k} className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5">
                {k}: <strong className="text-indigo-700">{v}</strong>
              </span>
            ))}
          </div>
        )}
      </form>

      {/* Chinese Community 1-Click High-Intent Launchers */}
      {launchers.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                中文高意向问答快捷直达（知乎 / V2EX / 掘金 / SegmentFault）
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                一键直达国内社区最新「怎么让 DeepSeek/豆包搜到官网」「GEO 优化」提问帖，附带去广告味干货回复模板一键复制。
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(ZH_QUICK_REPLY);
                setCopiedId("zh_tpl");
                onNotify("已复制中文通用干货回复模板（带 30 秒免费体检 UTM 链接）");
                setTimeout(() => setCopiedId(null), 2000);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {copiedId === "zh_tpl" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === "zh_tpl" ? "已复制中文模板" : "一键复制中文干货回复模板"}
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {launchers.map((l) => (
              <a
                key={l.label}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 transition hover:border-emerald-400 hover:bg-emerald-50/40"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700">
                  <span>{l.platform}</span>
                  <ExternalLink className="h-3 w-3 opacity-60 group-hover:opacity-100" />
                </div>
                <div className="mt-1 text-xs font-bold text-slate-900 group-hover:text-indigo-700">
                  {l.label}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{l.suggestedAngle}</p>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Radar Queue List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            高意向公开提问线索池（{items.length} 条）
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="按状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700"
            >
              <option value="new">仅待回复</option>
              <option value="replied">已回复</option>
              <option value="skipped">已忽略</option>
              <option value="">全部状态</option>
            </select>
            <select
              aria-label="按来源平台筛选"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700"
            >
              <option value="">全部平台</option>
              <option value="hackernews">Hacker News</option>
              <option value="github">GitHub Issues</option>
              <option value="reddit">Reddit</option>
              <option value="devto">DEV.to</option>
              <option value="v2ex">V2EX 中文</option>
            </select>
            <select
              aria-label="按语言筛选"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700"
            >
              <option value="">全部语言</option>
              <option value="en">English (EN)</option>
              <option value="zh">中文 (ZH)</option>
              <option value="ja">日本語 (JA)</option>
            </select>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              刷新
            </button>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            正在加载雷达线索池...
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            当前筛选下暂无线索，点击上方「一键实时扫描全网提问」即可立即发现最新高意向帖子！
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {items.map((it) => {
              const badge = PLATFORM_BADGES[it.platform] || PLATFORM_BADGES.hackernews;
              return (
                <div
                  key={it.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          it.intentScore >= 80
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        意向分 {it.intentScore}/100
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-slate-200">
                        {it.matchedKeyword}
                      </span>
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {it.language === "ja" ? "日本語" : it.language === "zh" ? "中文" : "EN"}
                      </span>
                      {it.author && <span className="text-[11px] text-slate-500">@{it.author}</span>}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(it.publishedAt).toLocaleDateString("zh-CN")}
                    </span>
                  </div>

                  <a
                    href={it.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-indigo-600"
                  >
                    {it.title}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                  {it.snippet && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{it.snippet}</p>
                  )}

                  <div className="mt-3">
                    <label className="block text-[11px] font-bold text-slate-600">
                      去广告味纯干货回复草稿（可自由微调后一键复制）：
                    </label>
                    <textarea
                      rows={4}
                      value={drafts[it.id] ?? it.replyDraft}
                      onChange={(e) => setDrafts({ ...drafts, [it.id]: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyAndOpen(it)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        {copiedId === it.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === it.id ? "已复制并打开原帖" : "复制回复并打开原帖"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === it.id}
                        onClick={() =>
                          void handleUpdate(
                            it.id,
                            { status: "replied", replyDraft: drafts[it.id] ?? it.replyDraft },
                            "已标为「已回复」"
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        标为已回复
                      </button>
                      <button
                        type="button"
                        disabled={busyId === it.id}
                        onClick={() =>
                          void handleUpdate(
                            it.id,
                            { replyDraft: drafts[it.id] ?? it.replyDraft },
                            "回复草稿已保存"
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Save className="h-3 w-3" />
                        存草稿
                      </button>
                      {it.status !== "skipped" && (
                        <button
                          type="button"
                          disabled={busyId === it.id}
                          onClick={() => void handleUpdate(it.id, { status: "skipped" }, "已忽略该条线索")}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300"
                        >
                          <XCircle className="h-3 w-3" />
                          忽略
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busyId === it.id}
                      onClick={() => void handleDelete(it.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="删除线索"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
