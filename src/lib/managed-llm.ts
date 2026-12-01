import { getDb, newId } from "./db";
import { decryptSecret, encryptSecret } from "./crypto-vault";
import { assertSafeExternalUrl } from "./ssrf";

export type ManagedLlmProvider = "deepseek" | "gemini" | "openai" | "custom";

export interface ManagedLlmPublicConfig {
  enabled: boolean;
  configured: boolean;
  provider: ManagedLlmProvider;
  baseUrl: string;
  model: string;
  creditCost: number;
  apiKeyMasked: string;
  source: "admin_db" | "env" | "none";
}

export interface ManagedLlmRuntimeConfig extends ManagedLlmPublicConfig {
  apiKey: string;
}

const PROVIDER_DEFAULTS: Record<ManagedLlmProvider, { baseUrl: string; model: string }> = {
  deepseek: {
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  custom: {
    baseUrl: "https://api.openai.com/v1",
    model: "deepseek-chat",
  },
};

function maskSecret(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (clean.length <= 8) return "****";
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

function readSettingsMap(): Map<string, string> {
  const rows = getDb()
    .prepare("SELECT key, value FROM site_settings WHERE key LIKE 'managedLlm_%'")
    .all() as Array<{ key: string; value: string }>;
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(String(r.key), String(r.value));
  }
  return map;
}

function normalizeProvider(raw: string | undefined): ManagedLlmProvider {
  if (raw === "deepseek" || raw === "gemini" || raw === "openai" || raw === "custom") {
    return raw;
  }
  return "deepseek";
}

export function getManagedLlmRuntimeConfig(): ManagedLlmRuntimeConfig {
  const map = readSettingsMap();
  const hasDbRow = map.size > 0;

  const envProviderRaw = process.env.GLOBAL_LLM_PROVIDER?.trim();
  const envApiKey = process.env.GLOBAL_LLM_API_KEY?.trim() || "";
  const envBaseUrl = process.env.GLOBAL_LLM_BASE_URL?.trim() || "";
  const envModel = process.env.GLOBAL_LLM_MODEL?.trim() || "";

  const dbProvider = map.get("managedLlm_provider");
  const provider = normalizeProvider(dbProvider || envProviderRaw || "deepseek");
  const defaults = PROVIDER_DEFAULTS[provider];

  const dbEncKey = map.get("managedLlm_apiKeyEnc") || "";
  const dbApiKey = dbEncKey ? decryptSecret(dbEncKey).trim() : "";

  const apiKey = dbApiKey || envApiKey;
  const source: ManagedLlmPublicConfig["source"] = dbApiKey
    ? "admin_db"
    : envApiKey
      ? "env"
      : "none";

  const enabledRaw = map.get("managedLlm_enabled");
  const enabled =
    enabledRaw !== undefined
      ? enabledRaw === "true"
      : Boolean(envApiKey && envProviderRaw && envProviderRaw !== "none");

  const rawCost = Number(map.get("managedLlm_creditCost") || "2");
  const creditCost = Number.isFinite(rawCost)
    ? Math.max(1, Math.min(20, Math.round(rawCost)))
    : 2;

  const baseUrl =
    (map.get("managedLlm_baseUrl") || "").trim() ||
    (source === "env" && envBaseUrl ? envBaseUrl : defaults.baseUrl);
  const model =
    (map.get("managedLlm_model") || "").trim() ||
    (source === "env" && envModel ? envModel : defaults.model);

  void hasDbRow;

  return {
    enabled,
    configured: Boolean(apiKey),
    provider,
    baseUrl: baseUrl.replace(/\/$/, ""),
    model,
    creditCost,
    apiKeyMasked: maskSecret(apiKey),
    source,
    apiKey,
  };
}

export function getManagedLlmPublicConfig(): ManagedLlmPublicConfig {
  const { apiKey: _secret, ...pub } = getManagedLlmRuntimeConfig();
  void _secret;
  return pub;
}

export function updateManagedLlmConfig(updates: {
  enabled?: boolean;
  provider?: ManagedLlmProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  creditCost?: number;
}): ManagedLlmPublicConfig {
  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO site_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  const del = db.prepare("DELETE FROM site_settings WHERE key = ?");

  const current = getManagedLlmRuntimeConfig();
  const nextProvider = updates.provider ? normalizeProvider(updates.provider) : current.provider;
  const defaults = PROVIDER_DEFAULTS[nextProvider];

  if (updates.enabled !== undefined) {
    upsert.run("managedLlm_enabled", updates.enabled ? "true" : "false");
  }
  if (updates.provider !== undefined) {
    upsert.run("managedLlm_provider", nextProvider);
  }
  if (updates.baseUrl !== undefined) {
    const cleanUrl = updates.baseUrl.trim().replace(/\/$/, "");
    upsert.run("managedLlm_baseUrl", cleanUrl || defaults.baseUrl);
  }
  if (updates.model !== undefined) {
    const cleanModel = updates.model.trim();
    upsert.run("managedLlm_model", cleanModel || defaults.model);
  }
  if (updates.creditCost !== undefined) {
    const clamped = Math.max(1, Math.min(20, Math.round(updates.creditCost)));
    upsert.run("managedLlm_creditCost", String(clamped));
  }
  if (updates.clearApiKey) {
    del.run("managedLlm_apiKeyEnc");
  } else if (typeof updates.apiKey === "string" && updates.apiKey.trim()) {
    upsert.run("managedLlm_apiKeyEnc", encryptSecret(updates.apiKey.trim()));
  }

  return getManagedLlmPublicConfig();
}

export async function testManagedLlmConnection(override?: {
  provider?: ManagedLlmProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}): Promise<{ ok: boolean; latencyMs: number; model: string; message: string }> {
  const runtime = getManagedLlmRuntimeConfig();
  const provider = override?.provider ? normalizeProvider(override.provider) : runtime.provider;
  const defaults = PROVIDER_DEFAULTS[provider];
  const baseUrl = (override?.baseUrl?.trim() || runtime.baseUrl || defaults.baseUrl).replace(
    /\/$/,
    ""
  );
  const model = override?.model?.trim() || runtime.model || defaults.model;
  const apiKey = override?.apiKey?.trim() || runtime.apiKey;

  if (!apiKey) {
    return {
      ok: false,
      latencyMs: 0,
      model,
      message: "请先填写平台托管大模型的 API Key 再测试连通性",
    };
  }

  const endpoint = `${baseUrl}/chat/completions`;
  await assertSafeExternalUrl(endpoint);

  const t0 = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 16,
        temperature: 0,
        messages: [{ role: "user", content: "Reply with OK only." }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const latencyMs = Date.now() - t0;
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return {
        ok: false,
        latencyMs,
        model,
        message: `上游模型返回 HTTP ${res.status}：${txt.slice(0, 120)}`,
      };
    }
    return {
      ok: true,
      latencyMs,
      model,
      message: `连通成功（${model} · ${latencyMs}ms）`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      model,
      message: `连接失败：${err instanceof Error ? err.message : "网络或密钥异常"}`,
    };
  }
}

export interface ManagedLlmUsageRow {
  id: string;
  userId: string;
  userEmail: string;
  articleId: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsCharged: number;
  status: "success" | "failed_refunded";
  errorMessage: string;
  createdAt: string;
}

export interface ManagedLlmUsageSummary {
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
  recentLogs: ManagedLlmUsageRow[];
}

export function estimateLlmCostUsd(params: {
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}): number {
  const m = params.model.toLowerCase();
  const p = params.provider.toLowerCase();
  // Conservative per-1M-token USD pricing estimates
  let inputPerM = 0.27;
  let outputPerM = 1.1;
  if (p === "gemini" || m.includes("gemini")) {
    inputPerM = 0.15;
    outputPerM = 0.6;
  } else if (m.includes("gpt-4o-mini")) {
    inputPerM = 0.15;
    outputPerM = 0.6;
  } else if (m.includes("gpt-4o")) {
    inputPerM = 2.5;
    outputPerM = 10.0;
  } else if (p === "deepseek" || m.includes("deepseek")) {
    inputPerM = 0.27;
    outputPerM = 1.1;
  }
  const usd = (params.promptTokens * inputPerM + params.completionTokens * outputPerM) / 1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

export function recordManagedLlmUsage(params: {
  userId: string;
  userEmail: string;
  articleId?: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens?: number;
  creditsCharged: number;
  status: "success" | "failed_refunded";
  errorMessage?: string;
}): ManagedLlmUsageRow {
  const db = getDb();
  const id = newId("llu");
  const totalTokens = params.totalTokens ?? params.promptTokens + params.completionTokens;
  const estimatedCostUsd = estimateLlmCostUsd({
    provider: params.provider,
    model: params.model,
    promptTokens: params.promptTokens,
    completionTokens: params.completionTokens,
  });
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO llm_usage_logs (
      id, user_id, user_email, article_id, provider, model,
      prompt_tokens, completion_tokens, total_tokens,
      estimated_cost_usd, credits_charged, status, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.userEmail,
    params.articleId || "",
    params.provider,
    params.model,
    params.promptTokens,
    params.completionTokens,
    totalTokens,
    estimatedCostUsd,
    params.creditsCharged,
    params.status,
    (params.errorMessage || "").slice(0, 220),
    now
  );

  return {
    id,
    userId: params.userId,
    userEmail: params.userEmail,
    articleId: params.articleId || "",
    provider: params.provider,
    model: params.model,
    promptTokens: params.promptTokens,
    completionTokens: params.completionTokens,
    totalTokens,
    estimatedCostUsd,
    creditsCharged: params.creditsCharged,
    status: params.status,
    errorMessage: (params.errorMessage || "").slice(0, 220),
    createdAt: now,
  };
}

export function getManagedLlmUsageSummary(): ManagedLlmUsageSummary {
  const db = getDb();
  const now = Date.now();
  const since1d = new Date(now - 86400_000).toISOString();
  const since7d = new Date(now - 7 * 86400_000).toISOString();
  const since30d = new Date(now - 30 * 86400_000).toISOString();

  const aggSince = (sinceIso?: string) => {
    const sql = sinceIso
      ? `SELECT COUNT(*) AS calls,
          COALESCE(SUM(total_tokens), 0) AS total_tokens,
          COALESCE(SUM(estimated_cost_usd), 0) AS cost_usd,
          COALESCE(SUM(CASE WHEN status = 'success' THEN credits_charged ELSE 0 END), 0) AS credits
         FROM llm_usage_logs WHERE created_at >= ?`
      : `SELECT COUNT(*) AS calls,
          COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS ok_calls,
          COALESCE(SUM(CASE WHEN status != 'success' THEN 1 ELSE 0 END), 0) AS fail_calls,
          COALESCE(SUM(total_tokens), 0) AS total_tokens,
          COALESCE(SUM(estimated_cost_usd), 0) AS cost_usd,
          COALESCE(SUM(CASE WHEN status = 'success' THEN credits_charged ELSE 0 END), 0) AS credits
         FROM llm_usage_logs`;
    return (sinceIso ? db.prepare(sql).get(sinceIso) : db.prepare(sql).get()) as Record<
      string,
      number
    >;
  };

  const t1 = aggSince(since1d);
  const t7 = aggSince(since7d);
  const t30 = aggSince(since30d);
  const all = aggSince();

  const totalCost = Math.round(Number(all?.cost_usd || 0) * 10000) / 10000;
  const totalCredits = Number(all?.credits || 0);
  // Reference credit value: $0.10 per credit ($1 starter pack = 10 credits)
  const estimatedRevenueUsd = Math.round(totalCredits * 0.1 * 100) / 100;
  const grossMarginPct =
    estimatedRevenueUsd > 0
      ? Math.max(0, Math.min(100, Math.round(((estimatedRevenueUsd - totalCost) / estimatedRevenueUsd) * 1000) / 10))
      : 0;

  const recentRows = db
    .prepare("SELECT * FROM llm_usage_logs ORDER BY created_at DESC LIMIT 15")
    .all() as Array<Record<string, unknown>>;

  return {
    today: {
      calls: Number(t1?.calls || 0),
      totalTokens: Number(t1?.total_tokens || 0),
      estimatedCostUsd: Math.round(Number(t1?.cost_usd || 0) * 10000) / 10000,
      creditsCharged: Number(t1?.credits || 0),
    },
    last7d: {
      calls: Number(t7?.calls || 0),
      totalTokens: Number(t7?.total_tokens || 0),
      estimatedCostUsd: Math.round(Number(t7?.cost_usd || 0) * 10000) / 10000,
      creditsCharged: Number(t7?.credits || 0),
    },
    last30d: {
      calls: Number(t30?.calls || 0),
      totalTokens: Number(t30?.total_tokens || 0),
      estimatedCostUsd: Math.round(Number(t30?.cost_usd || 0) * 10000) / 10000,
      creditsCharged: Number(t30?.credits || 0),
    },
    allTime: {
      calls: Number(all?.calls || 0),
      successCalls: Number(all?.ok_calls || 0),
      failedCalls: Number(all?.fail_calls || 0),
      totalTokens: Number(all?.total_tokens || 0),
      estimatedCostUsd: totalCost,
      creditsCharged: totalCredits,
      estimatedRevenueUsd,
      grossMarginPct,
    },
    recentLogs: recentRows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      userEmail: String(r.user_email || ""),
      articleId: String(r.article_id || ""),
      provider: String(r.provider),
      model: String(r.model),
      promptTokens: Number(r.prompt_tokens || 0),
      completionTokens: Number(r.completion_tokens || 0),
      totalTokens: Number(r.total_tokens || 0),
      estimatedCostUsd: Number(r.estimated_cost_usd || 0),
      creditsCharged: Number(r.credits_charged || 0),
      status: String(r.status) === "failed_refunded" ? "failed_refunded" : "success",
      errorMessage: String(r.error_message || ""),
      createdAt: String(r.created_at),
    })),
  };
}
