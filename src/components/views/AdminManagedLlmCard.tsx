"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Cpu, Loader2, Save, ShieldCheck, Trash2 } from "lucide-react";

type ManagedProvider = "deepseek" | "gemini" | "openai" | "custom";

interface ManagedLlmConfig {
  enabled: boolean;
  configured: boolean;
  provider: ManagedProvider;
  baseUrl: string;
  model: string;
  creditCost: number;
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

const PRESETS: Record<ManagedProvider, { label: string; baseUrl: string; model: string }> = {
  deepseek: {
    label: "DeepSeek（推荐 · 约 $0.002/篇）",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  gemini: {
    label: "Gemini Flash（OpenAI 兼容接口）",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
  openai: {
    label: "OpenAI (gpt-4o-mini)",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  custom: {
    label: "自定义 OpenAI 兼容端点",
    baseUrl: "",
    model: "",
  },
};

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onSaved?: () => Promise<void>;
}

export function AdminManagedLlmCard({ onNotify, onSaved }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [cfg, setCfg] = useState<ManagedLlmConfig | null>(null);
  const [usage, setUsage] = useState<ManagedLlmUsageSummary | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<ManagedProvider>("deepseek");
  const [baseUrl, setBaseUrl] = useState(PRESETS.deepseek.baseUrl);
  const [model, setModel] = useState(PRESETS.deepseek.model);
  const [creditCost, setCreditCost] = useState(2);
  const [apiKeyInput, setApiKeyInput] = useState("");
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
      setBaseUrl(json.config.baseUrl);
      setModel(json.config.model);
      setCreditCost(json.config.creditCost);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleProviderChange = (next: ManagedProvider) => {
    setProvider(next);
    if (next !== "custom") {
      setBaseUrl(PRESETS[next].baseUrl);
      setModel(PRESETS[next].model);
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
          provider,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          creditCost: Number(creditCost) || 2,
          apiKey: apiKeyInput.trim() || undefined,
          clearApiKey: clearApiKey || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      setCfg(json.config);
      setEnabled(json.config.enabled);
      setApiKeyInput("");
      onNotify(json.message || "托管大模型配置已保存");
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
          provider,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      setTestResult({ ok: Boolean(json.ok), message: json.message || "测试完成" });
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
        正在加载平台托管大模型配置...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Cpu className="h-4 w-4 text-slate-700" />
            平台托管大模型精写（双轨积分变现）
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            0-Token 结构化精写保持 0 积分；开启后，用户可选择消耗平台积分（推荐 1–2 积分/篇）调用站长统一托管的 DeepSeek / Gemini Flash 精写，调用失败自动 100% 退还积分。
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-slate-900"
          />
          {enabled ? "已启用托管精写" : "当前关闭"}
        </label>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">模型厂商</label>
          <select
            value={provider}
            onChange={(e) => handleProviderChange(e.target.value as ManagedProvider)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-slate-500"
          >
            {(Object.keys(PRESETS) as ManagedProvider[]).map((k) => (
              <option key={k} value={k}>
                {PRESETS[k].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">模型名称</label>
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="deepseek-chat"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs outline-none focus:border-slate-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            单篇扣除积分（1–20）
          </label>
          <input
            type="number"
            min={1}
            max={20}
            value={creditCost}
            onChange={(e) => setCreditCost(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs outline-none focus:border-slate-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            当前密钥状态（AES-256 加密存储）
          </label>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700">
            <span className="truncate font-mono text-[11px]">
              {cfg?.configured ? cfg.apiKeyMasked : "未配置密钥"}
            </span>
            {cfg?.configured && cfg.source === "admin_db" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="ml-2 text-slate-400 hover:text-rose-600"
                title="清空已存托管密钥并关闭"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            API Base URL（OpenAI 兼容）
          </label>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.deepseek.com/v1"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs outline-none focus:border-slate-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            填入 / 轮换平台 API Key（留空保存则保留原密钥）
          </label>
          <input
            type="password"
            autoComplete="new-password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={cfg?.configured ? "已加密保存，如需更换请输入新 Key" : "sk-..."}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs outline-none focus:border-slate-500"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
          公共体验号禁止调用 · 超管自用 0 积分 · 上游异常自动全额退回积分
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={testing || saving}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            测试连通性
          </button>
          <button
            type="button"
            disabled={saving || testing}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            保存托管配置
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

      {/* Calm, Transparent Token Usage & Credit Margin Ledger */}
      {usage && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800">
              托管大模型 Token 消耗与积分收支监控
            </h3>
            <span className="text-[11px] text-slate-500">
              参考积分价值 $0.10/分 · 实时统计真实 API Token 与积分毛利
            </span>
          </div>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">今日 24h 消耗</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {usage.today.totalTokens.toLocaleString()} tokens
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {usage.today.calls} 次 · 约 ${usage.today.estimatedCostUsd.toFixed(4)} · 收{" "}
                {usage.today.creditsCharged} 分
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">近 7 天消耗</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {usage.last7d.totalTokens.toLocaleString()} tokens
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {usage.last7d.calls} 次 · 约 ${usage.last7d.estimatedCostUsd.toFixed(4)} · 收{" "}
                {usage.last7d.creditsCharged} 分
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">累计 Token 与估算 API 成本</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                ${usage.allTime.estimatedCostUsd.toFixed(4)}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                共 {usage.allTime.totalTokens.toLocaleString()} tokens（成功{" "}
                {usage.allTime.successCalls} / 退款 {usage.allTime.failedCalls}）
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] text-slate-500">累计实收积分与估算毛利</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {usage.allTime.creditsCharged} 分（≈ ${usage.allTime.estimatedRevenueUsd.toFixed(2)}）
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
                    <th className="px-2.5 py-1.5 text-right">API 成本</th>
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
                        ${log.estimatedCostUsd.toFixed(5)}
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
