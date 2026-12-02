"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";

type ManagedProvider = "deepseek" | "gemini" | "openai" | "custom";

interface ManagedLlmConfig {
  enabled: boolean;
  configured: boolean;
  provider: ManagedProvider;
  platformLabel: string;
  baseUrl: string;
  model: string;
  creditCost: number;
  dailyCallCap: number;
  dailyBudgetUsd: number;
  paidOnly: boolean;
  freeUserMaxCalls: number;
  apiKeyMasked: string;
  source: "admin_db" | "env" | "none";
}

interface ManagedLlmUsageSummary {
  today: { calls: number; totalTokens: number; estimatedCostUsd: number; creditsCharged: number };
  last7d: { calls: number; totalTokens: number; estimatedCostUsd: number; creditsCharged: number };
  last30d: { calls: number; totalTokens: number; estimatedCostUsd: number; creditsCharged: number };
  allTime: {
    calls: number;
    successCalls: number;
    failedCalls: number;
    totalTokens: number;
    estimatedCostUsd: number;
    creditsCharged: number;
    estimatedRevenueUsd: number;
    grossMarginPct: number;
  };
  recentLogs: Array<{
    id: string;
    userEmail: string;
    model: string;
    totalTokens: number;
    estimatedCostUsd: number;
    creditsCharged: number;
    status: "success" | "failed_refunded";
    createdAt: string;
  }>;
}

const QUICK_URLS = [
  { label: "DeepSeek 官方", url: "https://api.deepseek.com/v1" },
  { label: "硅基流动", url: "https://api.siliconflow.cn/v1" },
  { label: "智谱 GLM", url: "https://open.bigmodel.cn/api/paas/v4" },
  { label: "Gemini OpenAI兼容", url: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { label: "通义千问", url: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  { label: "OpenAI", url: "https://api.openai.com/v1" },
  { label: "OpenRouter", url: "https://openrouter.ai/api/v1" },
];

function estimateArticleCostCny(modelName: string): number {
  const m = modelName.toLowerCase();
  // Average GEO article: ~1,500 prompt + ~2,800 completion tokens, USD/CNY ≈ 7.2
  let inputPerM = 0.27;
  let outputPerM = 1.1;
  if (m.includes("claude") && m.includes("opus")) {
    inputPerM = 15.0;
    outputPerM = 75.0;
  } else if (m.includes("claude") && m.includes("sonnet")) {
    inputPerM = 3.0;
    outputPerM = 15.0;
  } else if (m.includes("claude") && m.includes("haiku")) {
    inputPerM = 0.8;
    outputPerM = 4.0;
  } else if (m.includes("gpt-4o-mini") || m.includes("gpt-4.1-mini") || m.includes("gemini")) {
    inputPerM = 0.15;
    outputPerM = 0.6;
  } else if (m.includes("gpt-4o") || m.includes("gpt-4.1")) {
    inputPerM = 2.5;
    outputPerM = 10.0;
  } else if (m.includes("deepseek-reasoner") || m.includes("deepseek-r1")) {
    inputPerM = 0.55;
    outputPerM = 2.19;
  } else if (m.includes("glm-4-flash") || m.includes("qwen-turbo")) {
    inputPerM = 0.05;
    outputPerM = 0.15;
  } else if (m.includes("qwen-max") || m.includes("glm-4-plus")) {
    inputPerM = 0.4;
    outputPerM = 1.2;
  }
  const usd = (1500 * inputPerM + 2800 * outputPerM) / 1_000_000;
  return Math.round(usd * 7.2 * 1000) / 1000;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onSaved?: () => Promise<void>;
}

export function AdminManagedLlmCard({ onNotify, onSaved }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [testing, setTesting] = useState(false);
  const [cfg, setCfg] = useState<ManagedLlmConfig | null>(null);
  const [usage, setUsage] = useState<ManagedLlmUsageSummary | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [baseUrl, setBaseUrl] = useState("https://api.deepseek.com/v1");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [provider, setProvider] = useState<ManagedProvider>("deepseek");
  const [platformLabel, setPlatformLabel] = useState("DeepSeek");
  const [model, setModel] = useState("deepseek-chat");
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [discoverNote, setDiscoverNote] = useState("");

  // Anti-abuse & profit guardrails
  const [creditCost, setCreditCost] = useState(2);
  const [dailyCallCap, setDailyCallCap] = useState(100);
  const [dailyBudgetUsd, setDailyBudgetUsd] = useState(5);
  const [paidOnly, setPaidOnly] = useState(false);
  const [freeUserMaxCalls, setFreeUserMaxCalls] = useState(3);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/managed-llm", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        config: ManagedLlmConfig;
        usage?: ManagedLlmUsageSummary;
      };
      setCfg(json.config);
      setUsage(json.usage || null);
      setEnabled(json.config.enabled);
      setProvider(json.config.provider);
      setPlatformLabel(json.config.platformLabel || json.config.provider);
      setBaseUrl(json.config.baseUrl);
      setModel(json.config.model);
      setCreditCost(json.config.creditCost);
      setDailyCallCap(json.config.dailyCallCap ?? 100);
      setDailyBudgetUsd(json.config.dailyBudgetUsd ?? 5);
      setPaidOnly(Boolean(json.config.paidOnly));
      setFreeUserMaxCalls(json.config.freeUserMaxCalls ?? 3);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAutoDiscover = async () => {
    if (!baseUrl.trim()) {
      onNotify("请先填写大模型 API 接口地址（URL）", "error");
      return;
    }
    if (!apiKeyInput.trim() && !cfg?.configured) {
      onNotify("请先填入平台资产池 API Key", "error");
      return;
    }
    setDiscovering(true);
    setTestResult(null);
    setDiscoverNote("");
    try {
      const res = await fetch("/api/admin/managed-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discover",
          baseUrl: baseUrl.trim(),
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.discovered) {
        throw new Error(json.message || json.error || "自动识别失败");
      }
      const d = json.discovered as {
        provider: ManagedProvider;
        platformLabel: string;
        normalizedBaseUrl: string;
        recommendedModel: string;
        availableModels: string[];
        source: string;
        warning?: string;
      };
      setBaseUrl(d.normalizedBaseUrl);
      setProvider(d.provider);
      setPlatformLabel(d.platformLabel);
      setModel(d.recommendedModel);
      setDiscoveredModels(d.availableModels || []);
      setDiscoverNote(
        d.warning ||
          `已自动识别为 ${d.platformLabel}，实时拉取 ${d.availableModels.length} 个可用对话模型，并默认推荐 ${d.recommendedModel}`
      );
      onNotify(`自动识别成功：${d.platformLabel} · 已选定 ${d.recommendedModel}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "自动识别模型失败", "error");
    } finally {
      setDiscovering(false);
    }
  };

  const handleSave = async (clearApiKey = false) => {
    setSaving(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/managed-llm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: clearApiKey ? false : enabled,
          baseUrl: baseUrl.trim(),
          model: model.trim() || undefined,
          creditCost: Number(creditCost) || 2,
          dailyCallCap: Number(dailyCallCap) || 100,
          dailyBudgetUsd: Number(dailyBudgetUsd) || 5,
          paidOnly,
          freeUserMaxCalls: Number(freeUserMaxCalls),
          apiKey: apiKeyInput.trim() || undefined,
          clearApiKey: clearApiKey || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      setCfg(json.config);
      setEnabled(json.config.enabled);
      setProvider(json.config.provider);
      setPlatformLabel(json.config.platformLabel || json.config.provider);
      setBaseUrl(json.config.baseUrl);
      setModel(json.config.model);
      setApiKeyInput("");
      onNotify(json.message || "平台托管大模型资产池已保存");
      if (onSaved) await onSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/managed-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          baseUrl: baseUrl.trim(),
          model: model.trim() || undefined,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      setTestResult({ ok: Boolean(json.ok), message: json.message || "测试完成" });
      if (json.ok && json.model) setModel(json.model);
      onNotify(json.message || "连通性测试完成", json.ok ? "success" : "error");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "测试失败";
      setTestResult({ ok: false, message: msg });
      onNotify(msg, "error");
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500">
        正在加载平台托管大模型资产池配置...
      </div>
    );
  }

  const estArticleCostCny = estimateArticleCostCny(model || "deepseek-chat");
  // Lowest paid credit price: ¥7 / 10 credits = ¥0.70/credit; regular pack ≈ ¥1.83–¥1.99/credit
  const minStarterRevenueCny = Math.round(creditCost * 0.7 * 100) / 100;
  const standardPackRevenueCny = Math.round(creditCost * 1.99 * 100) / 100;
  const minMarginPct =
    minStarterRevenueCny > 0
      ? Math.round(((minStarterRevenueCny - estArticleCostCny) / minStarterRevenueCny) * 1000) / 10
      : 0;
  const isHighCostModel = estArticleCostCny >= minStarterRevenueCny * 0.4;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header: Clearly Distinguished as Platform Asset Pool */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Cpu className="h-4 w-4 text-indigo-600" />
              平台资产池 · 站长托管大模型（供客户扣积分 AI 生文）
            </h2>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200">
              仅管理员配置 · 与客户个人自带 Key 彻底隔离
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            只需填入 <strong>API 地址（URL）</strong> 与 <strong>平台 API Key</strong>，系统自动识别接口厂商、拉取可用模型并测算单篇毛利。客户未自带 Key 时消耗积分调用此处资产，失败自动全额退还积分。
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          {enabled ? "✅ 已对外开启积分调用" : "当前关闭"}
        </label>
      </div>

      {/* Step 1: 2-Field Zero-Friction Auto-Discover (URL + Key ONLY) */}
      <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-950">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            第一步：仅填接口地址与平台 Key，一键自动获取模型
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_URLS.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setBaseUrl(q.url)}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                  baseUrl.replace(/\/$/, "") === q.url
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              API 接口地址（URL）
            </label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="粘贴任意 OpenAI 兼容接口地址，如 https://api.deepseek.com/v1"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-5">
            <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1">
                <KeyRound className="h-3 w-3 text-slate-400" />
                平台资产 API Key（AES-256 加密存储）
              </span>
              {cfg?.configured && (
                <span className="font-mono text-[10px] font-normal text-emerald-700">
                  已存：{cfg.apiKeyMasked}
                </span>
              )}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="password"
                autoComplete="new-password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={cfg?.configured ? "已加密保存（留空则沿用原 Key，填入即替换）" : "sk-..."}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500"
              />
              {cfg?.configured && cfg.source === "admin_db" && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(true)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-400 hover:border-rose-200 hover:text-rose-600"
                  title="清空平台托管密钥并关闭"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-end md:col-span-2">
            <button
              type="button"
              disabled={discovering || saving}
              onClick={() => void handleAutoDiscover()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-60"
            >
              {discovering ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              自动获取模型
            </button>
          </div>
        </div>

        {/* Auto-detected Platform & Model Selector */}
        <div className="mt-3 grid gap-3 border-t border-indigo-100/80 pt-3 sm:grid-cols-2">
          <div>
            <div className="text-[11px] font-semibold text-slate-600">
              自动识别结果：<strong className="text-indigo-700">{platformLabel}</strong>（当前生效模型）
            </div>
            {discoveredModels.length > 0 ? (
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500"
              >
                {!discoveredModels.includes(model) && model && (
                  <option value={model}>{model}（当前）</option>
                )}
                {discoveredModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="点右侧「自动获取模型」自动填入，也可微调"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 outline-none focus:border-indigo-500"
              />
            )}
            {discoverNote && (
              <p className="mt-1 text-[11px] text-emerald-700">{discoverNote}</p>
            )}
          </div>

          {/* Live Unit Economics & Profit Safety Meter */}
          <div
            className={`rounded-xl border p-3 text-xs ${
              isHighCostModel
                ? "border-amber-200 bg-amber-50/70 text-amber-950"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
            }`}
          >
            <div className="flex items-center justify-between font-bold">
              <span className="inline-flex items-center gap-1">
                {isHighCostModel ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                )}
                单篇成本与毛利安全测算
              </span>
              <span className="font-mono">
                {minMarginPct >= 0 ? `最低毛利 ${minMarginPct}%` : "⚠️ 低于成本"}
              </span>
            </div>
            <div className="mt-1 text-[11px] leading-relaxed">
              单篇均耗 ~4,300 tokens（上限锁死 4,096 输出），当前模型成本约{" "}
              <strong className="font-mono">¥{estArticleCostCny.toFixed(3)}/篇</strong>；
              扣 <strong>{creditCost} 积分/篇</strong> 折合体验包收{" "}
              <strong className="font-mono">¥{minStarterRevenueCny.toFixed(2)}</strong>、常规包收{" "}
              <strong className="font-mono">¥{standardPackRevenueCny.toFixed(2)}</strong>。
              {isHighCostModel
                ? "（高价旗舰模型，建议将单篇扣分调至 3–5 积分）"
                : "（不会亏本，健康高毛利）"}
            </div>
          </div>
        </div>
      </div>

      {/* Step 2: Anti-Abuse & Budget Circuit-Breaker Guardrails */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          第二步：防恶意白嫖与熔断安全护栏（保护你的 API 账单）
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              单篇扣除积分（1–20）
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={creditCost}
              onChange={(e) => setCreditCost(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              全站每日调用熔断（次/天）
            </label>
            <input
              type="number"
              min={1}
              max={5000}
              value={dailyCallCap}
              onChange={(e) =>
                setDailyCallCap(Math.max(1, Math.min(5000, Number(e.target.value) || 100)))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              全站每日成本熔断（USD/天）
            </label>
            <input
              type="number"
              step="0.5"
              min={0.5}
              max={500}
              value={dailyBudgetUsd}
              onChange={(e) =>
                setDailyBudgetUsd(Math.max(0.5, Math.min(500, Number(e.target.value) || 5)))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              未充值新号终身体验上限（篇）
            </label>
            <input
              type="number"
              min={0}
              max={20}
              disabled={paidOnly}
              value={paidOnly ? 0 : freeUserMaxCalls}
              onChange={(e) =>
                setFreeUserMaxCalls(Math.max(0, Math.min(20, Number(e.target.value) || 0)))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={paidOnly}
              onChange={(e) => setPaidOnly(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
            />
            严格模式：仅允许已充值/付费会员调用平台 Key（未充值用户仅用 0-Token 引擎或自带 Key）
          </label>
          <span className="text-slate-500">
            已内置：同 IP 每天限注册 3 号 · 拦截临时邮箱 · 原子扣分防并发 · 单篇输出锁死 4,096 tokens
          </span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          公共体验号禁止调用 · 超管自用 0 积分 · 上游异常自动 100% 退还积分
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={testing || saving || discovering}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            测试连通性
          </button>
          <button
            type="button"
            disabled={saving || testing || discovering}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            保存平台托管配置
          </button>
        </div>
      </div>

      {testResult && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
            testResult.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {testResult.message}
        </div>
      )}

      {/* Token Usage & Credit Margin Ledger */}
      {usage && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800">
              平台资产池 Token 消耗与积分收支监控
            </h3>
            <span className="text-[11px] text-slate-500">
              今日安全额度：{usage.today.calls}/{dailyCallCap} 次 · ${usage.today.estimatedCostUsd.toFixed(4)}/${dailyBudgetUsd}
            </span>
          </div>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">今日 24h 消耗</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {usage.today.totalTokens.toLocaleString()} tokens
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {usage.today.calls} 次 · 约 ¥{(usage.today.estimatedCostUsd * 7.2).toFixed(3)} · 收{" "}
                {usage.today.creditsCharged} 分
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">近 7 天消耗</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {usage.last7d.totalTokens.toLocaleString()} tokens
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {usage.last7d.calls} 次 · 约 ¥{(usage.last7d.estimatedCostUsd * 7.2).toFixed(3)} · 收{" "}
                {usage.last7d.creditsCharged} 分
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">累计 API 成本估算</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                ¥{(usage.allTime.estimatedCostUsd * 7.2).toFixed(3)}（${usage.allTime.estimatedCostUsd.toFixed(4)}）
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                共 {usage.allTime.totalTokens.toLocaleString()} tokens（成功{" "}
                {usage.allTime.successCalls} / 退分 {usage.allTime.failedCalls}）
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">累计实收积分与估算毛利</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {usage.allTime.creditsCharged} 分（≈ ¥{(usage.allTime.estimatedRevenueUsd * 7.2).toFixed(2)}）
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {usage.allTime.creditsCharged > 0
                  ? `估算毛利率 ${usage.allTime.grossMarginPct}%`
                  : "暂无外部付费调用"}
              </div>
            </div>
          </div>

          {usage.recentLogs.length > 0 && (
            <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-2.5 py-1.5">用户</th>
                    <th className="px-2.5 py-1.5">模型</th>
                    <th className="px-2.5 py-1.5 text-right">Tokens</th>
                    <th className="px-2.5 py-1.5 text-right">成本估算</th>
                    <th className="px-2.5 py-1.5 text-right">扣分</th>
                    <th className="px-2.5 py-1.5 text-right">状态 / 时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {usage.recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-2.5 py-1.5 text-slate-700">{log.userEmail}</td>
                      <td className="px-2.5 py-1.5 font-mono text-slate-600">{log.model}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-700">
                        {log.totalTokens.toLocaleString()}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-600">
                        ¥{(log.estimatedCostUsd * 7.2).toFixed(4)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-slate-800">
                        {log.creditsCharged}
                      </td>
                      <td className="px-2.5 py-1.5 text-right text-slate-500">
                        {log.status === "success" ? "成功" : "已退分"} ·{" "}
                        {new Date(log.createdAt).toLocaleString("zh-CN", {
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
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
