import { getDb } from "./db";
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
