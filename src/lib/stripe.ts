import crypto from "node:crypto";
import { decryptSecret, encryptSecret } from "./crypto-vault";
import { getCommercialSiteSettings, getDb, updateCommercialSiteSettings } from "./db";
import type { NormalizedPaymentEvent } from "./payment-webhooks";

export type StripeSku = NormalizedPaymentEvent["sku"];

export interface StripeSkuSpec {
  sku: StripeSku;
  mode: "subscription" | "payment";
  name: string;
  description: string;
  defaultAmountUsdCents: number;
  interval?: "month";
}

export const STRIPE_SKU_CATALOG: Record<StripeSku, StripeSkuSpec> = {
  pro_monthly: {
    sku: "pro_monthly",
    mode: "subscription",
    name: "WorkAgent GEO Pro (Monthly)",
    description: "20 brands, 300 GEO articles/month, 10 publishing channels, +50 monthly bonus credits.",
    defaultAmountUsdCents: 3900,
    interval: "month",
  },
  enterprise_monthly: {
    sku: "enterprise_monthly",
    mode: "subscription",
    name: "WorkAgent GEO Agency White-Label (Monthly)",
    description: "200 brands, 5,000 GEO articles/month, white-label reports, +300 monthly bonus credits.",
    defaultAmountUsdCents: 14900,
    interval: "month",
  },
  credits_10: {
    sku: "credits_10",
    mode: "payment",
    name: "WorkAgent GEO $1 Starter Pack — 5 AI GEO Articles or 1 Live Indexed Page (10 Credits · 1x)",
    description:
      "One-time $1 payment (no subscription, no auto-renew). Includes 10 credits: write 5 AI-crafted GEO authority articles (built-in LLM, no API key needed) OR publish 1 permanent /p/ page indexed into /llms.txt + IndexNow. Paired with 6 free signup credits (16 total) = 3 AI articles + 1 live indexed page.",
    defaultAmountUsdCents: 100,
  },
  credits_100: {
    sku: "credits_100",
    mode: "payment",
    name: "WorkAgent GEO Publishing Credits — 100 Credits",
    description: "One-time top-up of 100 credits for official API syndication and managed distribution.",
    defaultAmountUsdCents: 2900,
  },
  credits_300: {
    sku: "credits_300",
    mode: "payment",
    name: "WorkAgent GEO Publishing Credits — 300 Credits",
    description: "One-time top-up of 300 credits for official API syndication and managed distribution.",
    defaultAmountUsdCents: 7900,
  },
  credits_1000: {
    sku: "credits_1000",
    mode: "payment",
    name: "WorkAgent GEO Publishing Credits — 1,000 Credits",
    description: "One-time top-up of 1,000 agency publishing credits for multi-client syndication.",
    defaultAmountUsdCents: 24900,
  },
};

export const VALID_STRIPE_SKUS = Object.keys(STRIPE_SKU_CATALOG) as StripeSku[];

function getSiteVal(key: string): string {
  const row = getDb().prepare("SELECT value FROM site_settings WHERE key = ?").get(key);
  return row ? String(row.value) : "";
}

function setSiteVal(key: string, value: string) {
  getDb()
    .prepare(
      `INSERT INTO site_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value);
}

function parseJsonStringMap(raw: string): Record<string, string> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === "string" && k.trim() && typeof v === "string" && v.trim()) {
        out[k.trim()] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export interface StripeRuntimeConfig {
  secretKey: string;
  webhookSecret: string;
  /** Map of Stripe Price ID (price_...) -> canonical WorkAgent GEO SKU */
  priceSkus: Record<string, StripeSku>;
  /** Map of Stripe Payment Link ID (plink_...) -> canonical WorkAgent GEO SKU */
  paymentLinkSkus: Record<string, StripeSku>;
  allowTestMode: boolean;
  envManaged: {
    secretKey: boolean;
    webhookSecret: boolean;
  };
}

function filterValidSkuMap(raw: Record<string, string>): Record<string, StripeSku> {
  const out: Record<string, StripeSku> = {};
  const allowed = new Set<string>(VALID_STRIPE_SKUS);
  for (const [k, v] of Object.entries(raw)) {
    const sku = v.trim().toLowerCase();
    if (allowed.has(sku)) out[k.trim()] = sku as StripeSku;
  }
  return out;
}

export function getStripeConfig(): StripeRuntimeConfig {
  const envSecret = process.env.STRIPE_SECRET_KEY?.trim() || "";
  const envWebhook = process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
  const dbSecretEnc = getSiteVal("stripe_secretKey_enc");
  const dbWebhookEnc = getSiteVal("stripe_webhookSecret_enc");

  const secretKey = envSecret || (dbSecretEnc ? decryptSecret(dbSecretEnc) : "");
  const webhookSecret = envWebhook || (dbWebhookEnc ? decryptSecret(dbWebhookEnc) : "");

  // Merge DB mappings first, then env overrides
  const mergedPrices: Record<string, string> = {
    ...parseJsonStringMap(getSiteVal("stripe_priceSkus_json")),
    ...parseJsonStringMap(process.env.STRIPE_PRICE_SKUS || ""),
  };
  const envIndividualPrices: Array<[string | undefined, StripeSku]> = [
    [process.env.STRIPE_PRICE_PRO_MONTHLY, "pro_monthly"],
    [process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY, "enterprise_monthly"],
    [process.env.STRIPE_PRICE_CREDITS_10, "credits_10"],
    [process.env.STRIPE_PRICE_CREDITS_100, "credits_100"],
    [process.env.STRIPE_PRICE_CREDITS_300, "credits_300"],
    [process.env.STRIPE_PRICE_CREDITS_1000, "credits_1000"],
  ];
  for (const [priceId, sku] of envIndividualPrices) {
    if (priceId?.trim()) mergedPrices[priceId.trim()] = sku;
  }

  const mergedLinks: Record<string, string> = {
    ...parseJsonStringMap(getSiteVal("stripe_paymentLinkSkus_json")),
    ...parseJsonStringMap(process.env.STRIPE_PAYMENT_LINK_SKUS || ""),
  };

  const allowTestMode =
    process.env.STRIPE_ALLOW_TEST_MODE === "true" ||
    getSiteVal("stripe_allowTestMode") === "true";

  return {
    secretKey,
    webhookSecret,
    priceSkus: filterValidSkuMap(mergedPrices),
    paymentLinkSkus: filterValidSkuMap(mergedLinks),
    allowTestMode,
    envManaged: {
      secretKey: Boolean(envSecret),
      webhookSecret: Boolean(envWebhook),
    },
  };
}

export function getStripeKeyMode(secretKey: string): "live" | "test" | "none" {
  if (!secretKey) return "none";
  if (secretKey.startsWith("sk_live_") || secretKey.startsWith("rk_live_")) return "live";
  if (secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_test_")) return "test";
  return "none";
}

export function findPriceIdForSku(cfg: StripeRuntimeConfig, sku: StripeSku): string | null {
  for (const [priceId, mappedSku] of Object.entries(cfg.priceSkus)) {
    if (mappedSku === sku) return priceId;
  }
  return null;
}

export interface SanitizedStripeConfig {
  hasSecretKey: boolean;
  hasWebhookSecret: boolean;
  keyMode: "live" | "test" | "none";
  priceSkus: Record<string, StripeSku>;
  skuPrices: Partial<Record<StripeSku, string>>;
  paymentLinkSkus: Record<string, StripeSku>;
  allowTestMode: boolean;
  envManaged: { secretKey: boolean; webhookSecret: boolean };
  checkoutReadySkus: StripeSku[];
  paymentLinkUrls: {
    pro_monthly: string;
    enterprise_monthly: string;
    credits_10: string;
    credits_100: string;
    credits_300: string;
    credits_1000: string;
  };
}

function getStoredPaymentLinkUrls(): Record<StripeSku, string> {
  const site = getCommercialSiteSettings();
  const extra = parseJsonStringMap(getSiteVal("stripe_paymentLinkUrls_json"));
  return {
    pro_monthly: extra.pro_monthly || site.checkoutProUrl || "",
    enterprise_monthly: extra.enterprise_monthly || site.checkoutEnterpriseUrl || "",
    credits_10: extra.credits_10 || "",
    credits_100: extra.credits_100 || site.checkoutCreditsUrl || "",
    credits_300: extra.credits_300 || "",
    credits_1000: extra.credits_1000 || "",
  };
}

export function sanitizeStripeConfig(cfg = getStripeConfig()): SanitizedStripeConfig {
  const paymentLinkUrls = getStoredPaymentLinkUrls();
  const skuPrices: Partial<Record<StripeSku, string>> = {};
  for (const [priceId, sku] of Object.entries(cfg.priceSkus)) {
    skuPrices[sku] = priceId;
  }
  const checkoutReadySkus = VALID_STRIPE_SKUS.filter((sku) => {
    if (cfg.secretKey && skuPrices[sku]) return true;
    return Boolean(paymentLinkUrls[sku]);
  });

  return {
    hasSecretKey: Boolean(cfg.secretKey),
    hasWebhookSecret: Boolean(cfg.webhookSecret),
    keyMode: getStripeKeyMode(cfg.secretKey),
    priceSkus: cfg.priceSkus,
    skuPrices,
    paymentLinkSkus: cfg.paymentLinkSkus,
    allowTestMode: cfg.allowTestMode,
    envManaged: cfg.envManaged,
    checkoutReadySkus,
    paymentLinkUrls,
  };
}

export function getPublicStripeAvailability() {
  const safe = sanitizeStripeConfig();
  const hasCheckoutApi = safe.hasSecretKey && Object.keys(safe.skuPrices).length > 0;
  const hasAnyLink = VALID_STRIPE_SKUS.some((sku) => Boolean(safe.paymentLinkUrls[sku]));
  return {
    mode: hasCheckoutApi ? ("checkout_api" as const) : hasAnyLink ? ("payment_links" as const) : ("none" as const),
    keyMode: safe.keyMode,
    availableSkus: safe.checkoutReadySkus,
    webhookConfigured: safe.hasWebhookSecret,
  };
}

export function updateStripeConfig(updates: {
  secretKey?: string;
  webhookSecret?: string;
  skuPrices?: Partial<Record<StripeSku, string>>;
  paymentLinkSkus?: Record<string, string>;
  paymentLinkUrls?: Partial<Record<StripeSku, string>>;
  allowTestMode?: boolean;
}): SanitizedStripeConfig {
  if (updates.secretKey !== undefined && updates.secretKey.trim()) {
    const trimmed = updates.secretKey.trim();
    if (!/^(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]{16,}$/.test(trimmed)) {
      throw new Error("Stripe Secret Key 格式无效（应以 sk_live_ / sk_test_ / rk_live_ / rk_test_ 开头）");
    }
    setSiteVal("stripe_secretKey_enc", encryptSecret(trimmed));
  }
  if (updates.webhookSecret !== undefined && updates.webhookSecret.trim()) {
    const trimmed = updates.webhookSecret.trim();
    if (!/^whsec_[A-Za-z0-9_]{16,}$/.test(trimmed)) {
      throw new Error("Stripe Webhook Signing Secret 格式无效（应以 whsec_ 开头）");
    }
    setSiteVal("stripe_webhookSecret_enc", encryptSecret(trimmed));
  }
  if (updates.skuPrices !== undefined) {
    const nextPriceMap: Record<string, StripeSku> = {};
    for (const sku of VALID_STRIPE_SKUS) {
      const priceId = updates.skuPrices[sku]?.trim();
      if (!priceId) continue;
      if (!/^price_[A-Za-z0-9_]{6,}$/.test(priceId)) {
        throw new Error(`无效的 Stripe Price ID (${sku})：应以 price_ 开头`);
      }
      nextPriceMap[priceId] = sku;
    }
    setSiteVal("stripe_priceSkus_json", JSON.stringify(nextPriceMap));
  }
  if (updates.paymentLinkSkus !== undefined) {
    const cleaned: Record<string, StripeSku> = {};
    const allowed = new Set<string>(VALID_STRIPE_SKUS);
    for (const [linkId, sku] of Object.entries(updates.paymentLinkSkus)) {
      const cleanLink = linkId.trim();
      const cleanSku = sku.trim().toLowerCase();
      if (!cleanLink || !allowed.has(cleanSku)) continue;
      if (!/^plink_[A-Za-z0-9_]{6,}$/.test(cleanLink)) {
        throw new Error(`无效的 Stripe Payment Link ID：${cleanLink}`);
      }
      cleaned[cleanLink] = cleanSku as StripeSku;
    }
    setSiteVal("stripe_paymentLinkSkus_json", JSON.stringify(cleaned));
  }
  if (updates.paymentLinkUrls !== undefined) {
    const existing = getStoredPaymentLinkUrls();
    const nextUrls: Record<string, string> = { ...existing };
    const siteUpdates: Partial<{
      checkoutProUrl: string;
      checkoutEnterpriseUrl: string;
      checkoutCreditsUrl: string;
    }> = {};
    for (const sku of VALID_STRIPE_SKUS) {
      const val = updates.paymentLinkUrls[sku];
      if (val === undefined) continue;
      const trimmed = val.trim();
      if (trimmed && !/^https:\/\/[a-z0-9.-]+/i.test(trimmed)) {
        throw new Error(`无效的 Stripe Payment Link URL (${sku})`);
      }
      nextUrls[sku] = trimmed;
      if (sku === "pro_monthly") siteUpdates.checkoutProUrl = trimmed;
      if (sku === "enterprise_monthly") siteUpdates.checkoutEnterpriseUrl = trimmed;
      if (sku === "credits_100") siteUpdates.checkoutCreditsUrl = trimmed;
    }
    setSiteVal("stripe_paymentLinkUrls_json", JSON.stringify(nextUrls));
    if (Object.keys(siteUpdates).length > 0) updateCommercialSiteSettings(siteUpdates);
  }
  if (updates.allowTestMode !== undefined) {
    setSiteVal("stripe_allowTestMode", updates.allowTestMode ? "true" : "false");
  }
  return sanitizeStripeConfig();
}

export function buildStripePaymentLinkUrl(
  rawUrl: string,
  user?: { id: string; email: string } | null,
  options?: { locale?: "en" | "zh"; prefilledEmail?: string }
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!["https:", "http:"].includes(parsed.protocol)) return null;
    if (parsed.hostname === "buy.stripe.com" || parsed.hostname.endsWith(".buy.stripe.com")) {
      const emailToPrefill = (user?.email || options?.prefilledEmail || "").trim();
      if (emailToPrefill) parsed.searchParams.set("prefilled_email", emailToPrefill);
      if (user?.id) parsed.searchParams.set("client_reference_id", user.id);
      if (options?.locale) parsed.searchParams.set("locale", options.locale === "zh" ? "zh" : "en");
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function stripeApiRequest<T>(
  secretKey: string,
  method: "GET" | "POST",
  path: string,
  formParams?: Record<string, string>,
  idempotencyKey?: string
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
  };
  let body: string | undefined;
  if (method === "POST") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    body = new URLSearchParams(formParams || {}).toString();
  }
  try {
    const res = await fetch(`https://api.stripe.com${path}`, {
      method,
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; code?: string };
    } & T;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: json.error?.message || `Stripe API HTTP ${res.status}`,
      };
    }
    return { ok: true, data: json as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : "Stripe API 网络请求失败",
    };
  }
}

export async function createStripeCheckoutSession(params: {
  sku: StripeSku;
  baseUrl: string;
  user?: { id: string; email: string } | null;
  prefilledEmail?: string;
  locale?: "en" | "zh";
}): Promise<
  | { ok: true; url: string; mode: "checkout_api" | "payment_link"; sessionId?: string }
  | { ok: false; error: string }
> {
  const spec = STRIPE_SKU_CATALOG[params.sku];
  if (!spec) return { ok: false, error: "不支持的商品 SKU" };

  const cfg = getStripeConfig();
  const priceId = findPriceIdForSku(cfg, params.sku);
  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const langQs = params.locale === "en" ? "&lang=en" : params.locale === "zh" ? "&lang=zh" : "";

  // Prefer native Stripe Checkout Session when secret key + explicit Price ID are configured
  if (cfg.secretKey && priceId) {
    const targetTab = params.sku.startsWith("credits_") ? "marketplace" : "settings";
    const successUrl = params.user
      ? `${cleanBase}/app?tab=${targetTab}&billing=success&sku=${encodeURIComponent(params.sku)}${langQs}&session_id={CHECKOUT_SESSION_ID}`
      : `${cleanBase}/login?mode=checkout&billing=success&sku=${encodeURIComponent(params.sku)}${langQs}&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = params.user
      ? `${cleanBase}/app?tab=${targetTab}&billing=cancelled${langQs}`
      : `${cleanBase}/${params.locale === "en" ? "?lang=en" : params.locale === "zh" ? "?lang=zh" : ""}#pricing`;

    const form: Record<string, string> = {
      mode: spec.mode,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: "true",
      "metadata[sku]": params.sku,
      "metadata[app]": "geopulse-studio",
    };
    if (params.locale) form.locale = params.locale === "zh" ? "zh" : "en";
    if (params.user) {
      form.client_reference_id = params.user.id;
      form.customer_email = params.user.email;
      form["metadata[userId]"] = params.user.id;
    } else if (params.prefilledEmail?.trim()) {
      form.customer_email = params.prefilledEmail.trim().toLowerCase();
    }
    if (spec.mode === "subscription") {
      form["subscription_data[metadata][sku]"] = params.sku;
      if (params.user) form["subscription_data[metadata][userId]"] = params.user.id;
    }

    const res = await stripeApiRequest<{ id: string; url?: string }>(
      cfg.secretKey,
      "POST",
      "/v1/checkout/sessions",
      form,
      `gp_chk_${crypto.randomBytes(12).toString("hex")}`
    );
    if (!res.ok) return { ok: false, error: res.error };
    if (!res.data.url) return { ok: false, error: "Stripe 未返回收银台跳转链接" };
    return { ok: true, url: res.data.url, mode: "checkout_api", sessionId: res.data.id };
  }

  // Fallback to configured Payment Link URLs (zero-secret link mode for all 6 SKUs)
  const storedLinks = getStoredPaymentLinkUrls();
  const linkRaw = storedLinks[params.sku] || "";
  const linkUrl = buildStripePaymentLinkUrl(linkRaw, params.user, {
    locale: params.locale,
    prefilledEmail: params.prefilledEmail,
  });
  if (linkUrl) {
    return { ok: true, url: linkUrl, mode: "payment_link" };
  }

  return {
    ok: false,
    error: "Stripe 收款尚未完成配置，请先在管理员后台绑定 Stripe Secret Key 与 Price ID（或填写 Stripe Payment Link）",
  };
}

export async function testStripeConnection(): Promise<
  | {
      ok: true;
      accountId: string;
      businessName: string;
      country: string;
      defaultCurrency: string;
      chargesEnabled: boolean;
      keyMode: "live" | "test" | "none";
    }
  | { ok: false; error: string }
> {
  const cfg = getStripeConfig();
  if (!cfg.secretKey) {
    return { ok: false, error: "尚未配置 Stripe Secret Key" };
  }
  const res = await stripeApiRequest<{
    id?: string;
    country?: string;
    default_currency?: string;
    charges_enabled?: boolean;
    business_profile?: { name?: string };
    settings?: { dashboard?: { display_name?: string } };
  }>(cfg.secretKey, "GET", "/v1/account");
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    accountId: res.data.id || "",
    businessName:
      res.data.business_profile?.name || res.data.settings?.dashboard?.display_name || "",
    country: res.data.country || "",
    defaultCurrency: (res.data.default_currency || "usd").toUpperCase(),
    chargesEnabled: Boolean(res.data.charges_enabled),
    keyMode: getStripeKeyMode(cfg.secretKey),
  };
}

/**
 * Admin-triggered explicit setup: creates WorkAgent GEO products, prices, payment links,
 * and optional webhook endpoint via Stripe's official REST API and persists IDs/URLs.
 */
export async function provisionStripeCatalog(params: {
  baseUrl: string;
  createWebhook?: boolean;
}): Promise<
  | {
      ok: true;
      createdPrices: Partial<Record<StripeSku, string>>;
      createdPaymentLinks: Partial<Record<StripeSku, string>>;
      webhookRegistered: boolean;
      webhookUrl?: string;
      config: SanitizedStripeConfig;
    }
  | { ok: false; error: string }
> {
  const cfg = getStripeConfig();
  if (!cfg.secretKey) {
    return { ok: false, error: "请先保存 Stripe Secret Key 后再初始化商品目录" };
  }

  const nextSkuPrices: Partial<Record<StripeSku, string>> = {};
  for (const [priceId, sku] of Object.entries(cfg.priceSkus)) {
    nextSkuPrices[sku] = priceId;
  }
  const nextLinkSkus: Record<string, string> = { ...cfg.paymentLinkSkus };
  const createdPrices: Partial<Record<StripeSku, string>> = {};
  const createdPaymentLinks: Partial<Record<StripeSku, string>> = {};
  const siteUpdates: Partial<{
    checkoutProUrl: string;
    checkoutEnterpriseUrl: string;
    checkoutCreditsUrl: string;
  }> = {};

  const targetSkus: StripeSku[] = ["pro_monthly", "enterprise_monthly", "credits_100", "credits_300", "credits_1000"];
  for (const sku of targetSkus) {
    const spec = STRIPE_SKU_CATALOG[sku];
    let priceId = nextSkuPrices[sku];
    if (!priceId) {
      const prod = await stripeApiRequest<{ id: string }>(
        cfg.secretKey,
        "POST",
        "/v1/products",
        {
          name: spec.name,
          description: spec.description,
          "metadata[sku]": sku,
          "metadata[app]": "geopulse-studio",
        }
      );
      if (!prod.ok) return { ok: false, error: `创建商品 ${sku} 失败：${prod.error}` };

      const priceForm: Record<string, string> = {
        product: prod.data.id,
        currency: "usd",
        unit_amount: String(spec.defaultAmountUsdCents),
        "metadata[sku]": sku,
      };
      if (spec.mode === "subscription" && spec.interval) {
        priceForm["recurring[interval]"] = spec.interval;
      }
      const price = await stripeApiRequest<{ id: string }>(
        cfg.secretKey,
        "POST",
        "/v1/prices",
        priceForm
      );
      if (!price.ok) return { ok: false, error: `创建价格 ${sku} 失败：${price.error}` };
      priceId = price.data.id;
      nextSkuPrices[sku] = priceId;
      createdPrices[sku] = priceId;
    }

    if (sku === "pro_monthly" || sku === "enterprise_monthly" || sku === "credits_100") {
      const plForm: Record<string, string> = {
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        "metadata[sku]": sku,
        allow_promotion_codes: "true",
        "after_completion[type]": "redirect",
        "after_completion[redirect][url]": `${params.baseUrl.replace(/\/$/, "")}/app?tab=settings&billing=success&sku=${encodeURIComponent(sku)}`,
      };
      if (spec.mode === "subscription") {
        plForm["subscription_data[metadata][sku]"] = sku;
      }
      const pl = await stripeApiRequest<{ id: string; url: string }>(
        cfg.secretKey,
        "POST",
        "/v1/payment_links",
        plForm
      );
      if (pl.ok && pl.data.id && pl.data.url) {
        nextLinkSkus[pl.data.id] = sku;
        createdPaymentLinks[sku] = pl.data.url;
        if (sku === "pro_monthly") siteUpdates.checkoutProUrl = pl.data.url;
        if (sku === "enterprise_monthly") siteUpdates.checkoutEnterpriseUrl = pl.data.url;
        if (sku === "credits_100") siteUpdates.checkoutCreditsUrl = pl.data.url;
      }
    }
  }

  let webhookRegistered = false;
  let webhookSecret: string | undefined;
  const webhookUrl = `${params.baseUrl.replace(/\/$/, "")}/api/webhooks/payment`;
  if (params.createWebhook && !cfg.webhookSecret) {
    const wh = await stripeApiRequest<{ id: string; secret?: string }>(
      cfg.secretKey,
      "POST",
      "/v1/webhook_endpoints",
      {
        url: webhookUrl,
        "enabled_events[0]": "checkout.session.completed",
        "enabled_events[1]": "checkout.session.async_payment_succeeded",
        "enabled_events[2]": "invoice.paid",
        "enabled_events[3]": "charge.refunded",
        "enabled_events[4]": "customer.subscription.deleted",
        description: "WorkAgent GEO automated fulfillment webhook",
      }
    );
    if (wh.ok && wh.data.secret) {
      webhookRegistered = true;
      webhookSecret = wh.data.secret;
    }
  }

  if (Object.keys(siteUpdates).length > 0) {
    updateCommercialSiteSettings(siteUpdates);
  }
  const saved = updateStripeConfig({
    webhookSecret,
    skuPrices: nextSkuPrices,
    paymentLinkSkus: nextLinkSkus,
    allowTestMode: getStripeKeyMode(cfg.secretKey) === "test" ? true : undefined,
  });

  return {
    ok: true,
    createdPrices,
    createdPaymentLinks,
    webhookRegistered,
    webhookUrl: webhookRegistered ? webhookUrl : undefined,
    config: saved,
  };
}
