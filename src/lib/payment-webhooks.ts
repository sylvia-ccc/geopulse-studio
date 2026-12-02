import crypto from "crypto";
import { DEMO_EMAIL, getSessionSecret } from "./auth";
import {
  createRedemptionCodes,
  createUser,
  findUserByEmail,
  findUserById,
  getDb,
  redeemActivationCode,
} from "./db";
import { adjustUserCredits } from "./marketplace";
import { ensureUserReferralCode } from "./referrals";

export interface NormalizedPaymentEvent {
  eventId: string;
  provider: "lemonsqueezy" | "stripe" | "generic";
  buyerEmail: string;
  buyerName?: string;
  buyerUserId?: string;
  sku:
    | "pro_monthly"
    | "enterprise_monthly"
    | "credits_10"
    | "credits_100"
    | "credits_300"
    | "credits_1000";
}

/**
 * Derives a clean display name from Stripe's buyer name or falls back to
 * a human-friendly version of the email prefix (e.g. "alex.chen@acme.io" -> "Alex Chen").
 */
export function deriveBuyerDisplayName(buyerName: string | undefined | null, email: string): string {
  const cleanName = (buyerName || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 50);
  if (cleanName.length >= 2) return cleanName;

  const local = (email || "").split("@")[0] || "";
  const words = local
    .replace(/[^A-Za-z0-9\u4e00-\u9fa5._-]+/g, " ")
    .split(/[._\-\s]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w));
  const derived = words.join(" ").trim().slice(0, 40);
  return derived || "WorkAgent GEO User";
}

/**
 * Signs a short-lived HMAC token allowing a verified paying guest to 1-click sign in
 * exclusively via the link delivered to their Stripe checkout email inbox.
 */
export function signPaymentMagicLoginToken(params: {
  userId: string;
  email: string;
  sku?: string;
  ttlSec?: number;
}): string {
  const exp = Math.floor(Date.now() / 1000) + Math.max(300, Math.min(86400 * 3, params.ttlSec ?? 86400));
  const payloadObj = {
    uid: params.userId,
    em: params.email.trim().toLowerCase(),
    sku: params.sku || "",
    exp,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`payment-signin:v1:${payload}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyPaymentMagicLoginToken(
  token: string
): { userId: string; email: string; sku: string; exp: number } | null {
  if (!token || token.length > 2048) return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(`payment-signin:v1:${payload}`)
    .digest("base64url");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: string;
      em?: string;
      sku?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.em || typeof parsed.exp !== "number") return null;
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      userId: String(parsed.uid),
      email: String(parsed.em).toLowerCase(),
      sku: String(parsed.sku || ""),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function verifyLemonSqueezySignature(
  rawBody: string,
  signatureHeader: string,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf-8");
  const b = Buffer.from(signatureHeader.trim(), "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies official Stripe `Stripe-Signature` header (`t=<unix>,v1=<hex>,...`)
 * using constant-time HMAC-SHA256 over `${t}.${rawBody}` and timestamp tolerance window.
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
  options?: { toleranceSec?: number; nowSec?: number }
): boolean {
  if (!signatureHeader || !secret) return false;
  const parts = signatureHeader.split(",").map((part) => part.trim()).filter(Boolean);
  let timestampStr = "";
  const v1Signatures: string[] = [];
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === "t" && !timestampStr) timestampStr = val;
    if (key === "v1" && /^[a-f0-9]{64}$/i.test(val)) v1Signatures.push(val.toLowerCase());
  }
  if (!timestampStr || !/^\d{9,12}$/.test(timestampStr) || v1Signatures.length === 0) {
    return false;
  }
  const timestamp = Number(timestampStr);
  const toleranceSec = options?.toleranceSec ?? 300;
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSec - timestamp) > toleranceSec) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestampStr}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "utf-8");

  for (const candidate of v1Signatures) {
    const candidateBuf = Buffer.from(candidate, "utf-8");
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function verifyGenericWebhookSecret(headerVal: string, secret: string): boolean {
  if (!headerVal || !secret) return false;
  const a = Buffer.from(secret.trim(), "utf-8");
  const b = Buffer.from(headerVal.trim(), "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const PAYMENT_SKUS = new Set<NormalizedPaymentEvent["sku"]>([
  "pro_monthly",
  "enterprise_monthly",
  "credits_10",
  "credits_100",
  "credits_300",
  "credits_1000",
]);

export function normalizeSkuFromName(rawName: string): NormalizedPaymentEvent["sku"] {
  const sku = rawName.trim().toLowerCase() as NormalizedPaymentEvent["sku"];
  if (!PAYMENT_SKUS.has(sku)) {
    throw new Error("Unknown payment SKU; configure an explicit canonical product mapping");
  }
  return sku;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid payment payload object");
  }
  return value as Record<string, unknown>;
}

function optionalRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stableId(value: unknown): string {
  const id =
    typeof value === "number" && Number.isSafeInteger(value) && value > 0
      ? String(value)
      : typeof value === "string"
        ? value.trim()
        : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,159}$/.test(id)) {
    throw new Error("Missing stable payment receipt ID");
  }
  return id;
}

function optionalStableId(value: unknown): string {
  if (typeof value !== "string") return "";
  const id = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,159}$/.test(id) ? id : "";
}

export interface StripeNormalizeOptions {
  priceSkus?: Record<string, string>;
  paymentLinkSkus?: Record<string, string>;
  allowTestMode?: boolean;
}

function resolveStripeSku(
  candidates: {
    metadataSku?: unknown;
    priceIds?: unknown[];
    paymentLinkId?: unknown;
  },
  options?: StripeNormalizeOptions
): NormalizedPaymentEvent["sku"] {
  if (typeof candidates.metadataSku === "string" && candidates.metadataSku.trim()) {
    return normalizeSkuFromName(candidates.metadataSku);
  }
  const plId = optionalStableId(candidates.paymentLinkId);
  if (plId && options?.paymentLinkSkus && Object.hasOwn(options.paymentLinkSkus, plId)) {
    return normalizeSkuFromName(options.paymentLinkSkus[plId]);
  }
  if (options?.priceSkus && Array.isArray(candidates.priceIds)) {
    for (const rawId of candidates.priceIds) {
      const pid = optionalStableId(rawId);
      if (pid && Object.hasOwn(options.priceSkus, pid)) {
        return normalizeSkuFromName(options.priceSkus[pid]);
      }
    }
  }
  throw new Error("Stripe payment has no explicit canonical SKU mapping (configure metadata.sku, Price ID, or Payment Link mapping)");
}

/** Parse only after authenticating the raw webhook. No product-name guesses. */
export function normalizeVerifiedPaymentPayload(
  payloadValue: unknown,
  ingress: "lemonsqueezy" | "stripe" | "generic",
  variantMapJson = process.env.PAYMENT_LEMONSQUEEZY_VARIANT_SKUS || "",
  stripeOptions?: StripeNormalizeOptions
): { event: NormalizedPaymentEvent } | { ignored: string } {
  const payload = record(payloadValue);

  if (ingress === "stripe") {
    const eventType = typeof payload.type === "string" ? payload.type.trim() : "";
    if (!eventType) throw new Error("Missing Stripe event type");
    const allowTest = stripeOptions?.allowTestMode === true;
    if (payload.livemode !== true && !allowTest) {
      throw new Error("Stripe test-mode webhook rejected while live-only mode is active");
    }
    const data = record(payload.data);
    const obj = record(data.object);

    if (
      eventType === "checkout.session.completed" ||
      eventType === "checkout.session.async_payment_succeeded"
    ) {
      if (
        obj.payment_status !== "paid" ||
        typeof obj.amount_total !== "number" ||
        !Number.isSafeInteger(obj.amount_total) ||
        obj.amount_total <= 0
      ) {
        throw new Error("Only settled, paid Stripe Checkout sessions with positive total may be fulfilled");
      }
      const metadata = optionalRecord(obj.metadata);
      const customerDetails = optionalRecord(obj.customer_details);
      const buyerEmail =
        typeof customerDetails.email === "string" && customerDetails.email.trim()
          ? customerDetails.email.trim()
          : typeof obj.customer_email === "string"
            ? obj.customer_email.trim()
            : "";
      const buyerName =
        typeof customerDetails.name === "string" && customerDetails.name.trim()
          ? customerDetails.name.trim()
          : undefined;
      const buyerUserId =
        optionalStableId(obj.client_reference_id) || optionalStableId(metadata.userId) || undefined;

      // Extract optional line_items price IDs if expanded
      const lineItemsObj = optionalRecord(obj.line_items);
      const lineItemsData = Array.isArray(lineItemsObj.data) ? lineItemsObj.data : [];
      const priceIds = lineItemsData.map((li) => optionalRecord(optionalRecord(li).price).id);

      const sku = resolveStripeSku(
        {
          metadataSku: metadata.sku,
          paymentLinkId: obj.payment_link,
          priceIds,
        },
        stripeOptions
      );

      // Canonical monetary receipt key:
      // Subscriptions share `stripe_invoice_${invoice}` with `invoice.paid` so initial checkout + initial invoice never double-fulfill.
      const invoiceId = optionalStableId(obj.invoice);
      const paymentIntentId = optionalStableId(obj.payment_intent);
      const sessionId = stableId(obj.id);
      const canonicalKey = invoiceId
        ? `stripe_invoice_${invoiceId}`
        : paymentIntentId
          ? `stripe_pi_${paymentIntentId}`
          : `stripe_cs_${sessionId}`;

      return {
        event: {
          eventId: canonicalKey,
          provider: "stripe",
          buyerEmail,
          buyerName,
          buyerUserId,
          sku,
        },
      };
    }

    if (eventType === "invoice.paid") {
      if (
        obj.status !== "paid" ||
        typeof obj.amount_paid !== "number" ||
        !Number.isSafeInteger(obj.amount_paid) ||
        obj.amount_paid <= 0
      ) {
        throw new Error("Only paid Stripe invoices with positive amount_paid may be fulfilled");
      }
      const invoiceId = stableId(obj.id);
      const linesObj = optionalRecord(obj.lines);
      const linesData = Array.isArray(linesObj.data) ? linesObj.data : [];
      const firstLine = optionalRecord(linesData[0]);
      const firstLineMeta = optionalRecord(firstLine.metadata);
      const firstLinePricing = optionalRecord(firstLine.pricing);
      const firstLinePriceDetails = optionalRecord(firstLinePricing.price_details);
      const subDetails = optionalRecord(obj.subscription_details);
      const subMeta = optionalRecord(subDetails.metadata);
      const parentObj = optionalRecord(obj.parent);
      const parentSubDetails = optionalRecord(parentObj.subscription_details);
      const parentSubMeta = optionalRecord(parentSubDetails.metadata);

      const priceIds = linesData.flatMap((li) => {
        const rec = optionalRecord(li);
        const pricing = optionalRecord(rec.pricing);
        const priceDetails = optionalRecord(pricing.price_details);
        return [optionalRecord(rec.price).id, optionalRecord(rec.plan).id, priceDetails.price];
      });

      const sku = resolveStripeSku(
        {
          metadataSku: subMeta.sku || parentSubMeta.sku || firstLineMeta.sku,
          priceIds: [...priceIds, firstLinePriceDetails.price],
        },
        stripeOptions
      );

      const buyerEmail = typeof obj.customer_email === "string" ? obj.customer_email.trim() : "";
      const buyerName =
        typeof obj.customer_name === "string" && obj.customer_name.trim()
          ? obj.customer_name.trim()
          : undefined;
      const buyerUserId =
        optionalStableId(subMeta.userId) ||
        optionalStableId(parentSubMeta.userId) ||
        optionalStableId(firstLineMeta.userId) ||
        undefined;

      return {
        event: {
          eventId: `stripe_invoice_${invoiceId}`,
          provider: "stripe",
          buyerEmail,
          buyerName,
          buyerUserId,
          sku,
        },
      };
    }

    return { ignored: eventType };
  }

  if (ingress === "lemonsqueezy") {
    const meta = record(payload.meta);
    const data = record(payload.data);
    const attrs = record(data.attributes);
    // Subscription lifecycle and invoice notifications overlap with the initial
    // order. Native fulfillment has exactly one canonical source: paid orders.
    if (meta.event_name !== "order_created") {
      return { ignored: String(meta.event_name || "unsupported_event") };
    }
    if (
      data.type !== "orders" ||
      attrs.status !== "paid" ||
      attrs.test_mode !== false ||
      attrs.refunded !== false ||
      typeof attrs.total !== "number" ||
      !Number.isSafeInteger(attrs.total) ||
      attrs.total <= 0
    ) {
      throw new Error("Only settled, non-refunded, live paid orders may be fulfilled");
    }
    const orderId = stableId(data.id);
    const item = record(attrs.first_order_item);
    if (item.quantity !== 1) {
      throw new Error("Only single-quantity configured payment products are supported");
    }
    const variantId = stableId(item.variant_id);
    const mapping = record(JSON.parse(variantMapJson || "{}"));
    if (!Object.hasOwn(mapping, variantId) || typeof mapping[variantId] !== "string") {
      throw new Error("Payment variant has no configured SKU mapping");
    }
    return {
      event: {
        // Preserve the legacy canonical order key to prevent upgrade replays.
        eventId: `ls_${orderId}_order_created`,
        provider: "lemonsqueezy",
        buyerEmail: typeof attrs.user_email === "string" ? attrs.user_email : "",
        sku: normalizeSkuFromName(mapping[variantId] as string),
      },
    };
  }

  if (
    payload.status !== "paid" ||
    payload.testMode !== false ||
    payload.refunded !== false ||
    payload.quantity !== 1 ||
    typeof payload.amountTotal !== "number" ||
    !Number.isSafeInteger(payload.amountTotal) ||
    payload.amountTotal <= 0
  ) {
    throw new Error("Bridge must assert a live, settled, non-refunded single-quantity payment");
  }
  const provider =
    payload.provider === "stripe"
      ? "stripe"
      : payload.provider === "generic"
        ? "generic"
        : null;
  if (!provider) throw new Error("Unsupported normalized payment provider");
  const receiptId = stableId(payload.paymentId);
  if (typeof payload.sku !== "string") throw new Error("Missing canonical payment SKU");
  return {
    event: {
      // Different provider event IDs for the same monetary receipt map to one key.
      eventId: `${provider}_payment_${receiptId}`,
      provider,
      buyerEmail: typeof payload.buyerEmail === "string" ? payload.buyerEmail : "",
      buyerUserId: optionalStableId(payload.buyerUserId) || undefined,
      sku: normalizeSkuFromName(payload.sku),
    },
  };
}

export function hasClaimedStarterPack(buyer: {
  userId?: string | null;
  email?: string | null;
  excludeEventId?: string | null;
}): boolean {
  const cleanEmail = (buyer.email || "").trim().toLowerCase();
  const cleanUserId = (buyer.userId || "").trim();
  if (!cleanEmail && !cleanUserId) return false;

  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];
  if (cleanEmail) {
    clauses.push("LOWER(buyer_email) = ?");
    params.push(cleanEmail);
  }
  if (cleanUserId) {
    clauses.push("action_taken LIKE ?");
    params.push(`credited_user:${cleanUserId}:%`);
    clauses.push("action_taken LIKE ?");
    params.push(`%auto_claimed:${cleanUserId}%`);
  }

  let sql = `SELECT event_id FROM payment_webhook_events
    WHERE product_sku = 'credits_10'
      AND (action_taken LIKE 'credited_user:%' OR action_taken LIKE 'minted_credit_code:%')
      AND (${clauses.join(" OR ")})`;
  if (buyer.excludeEventId) {
    sql += " AND event_id != ?";
    params.push(buyer.excludeEventId);
  }
  sql += " LIMIT 1";

  return Boolean(db.prepare(sql).get(...params));
}

/**
 * Automatically redeems any unclaimed paid activation/credit codes minted for
 * `email` when a guest completed Stripe checkout before creating their account.
 */
export function claimPendingPaymentCodesForUser(
  userId: string,
  email: string
): {
  claimedCount: number;
  totalCreditsAdded: number;
  claimedCodes: string[];
} {
  const cleanEmail = email.trim().toLowerCase();
  if (!userId || !cleanEmail) {
    return { claimedCount: 0, totalCreditsAdded: 0, claimedCodes: [] };
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT event_id, action_taken
       FROM payment_webhook_events
       WHERE LOWER(buyer_email) = ?
         AND (action_taken LIKE 'minted_credit_code:%' OR action_taken LIKE 'minted_plan_code:%')
       ORDER BY created_at ASC`
    )
    .all(cleanEmail);

  let claimedCount = 0;
  let totalCreditsAdded = 0;
  const claimedCodes: string[] = [];

  for (const row of rows) {
    const action = String(row.action_taken || "");
    const match = action.match(/GP-[A-Z]+(?:-[A-F0-9]{4}){2,6}/);
    if (!match) continue;
    const code = match[0];
    const redeemed = redeemActivationCode(userId, code);
    if (!redeemed.ok) continue;

    claimedCount += 1;
    totalCreditsAdded += redeemed.creditsAdded || 0;
    claimedCodes.push(code);

    if (!action.includes("auto_claimed:")) {
      db.prepare("UPDATE payment_webhook_events SET action_taken = ? WHERE event_id = ?").run(
        `${action}->auto_claimed:${userId}`,
        String(row.event_id)
      );
    }
  }

  return { claimedCount, totalCreditsAdded, claimedCodes };
}

export function processVerifiedPaymentEvent(event: NormalizedPaymentEvent): {
  ok: true;
  duplicate?: boolean;
  limitReached?: boolean;
  actionTaken: string;
  generatedCode?: string;
  autoCreatedUser?: {
    id: string;
    email: string;
    name: string;
    initialPassword: string;
  };
} {
  if (!PAYMENT_SKUS.has(event.sku)) throw new Error("Unknown payment SKU");
  const db = getDb();
  const cleanEmail = event.buyerEmail.toLowerCase().trim();
  const userById = event.buyerUserId ? findUserById(event.buyerUserId) : null;
  const resolvedEmail = cleanEmail || userById?.email || "";
  if (!event.eventId.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail)) {
    throw new Error("Payment event requires a stable event ID and valid buyer email");
  }
  // The receipt insert obtains SQLite's write lock before reading or changing
  // balances. Receipt and fulfillment commit together, including guest account creation.
  db.exec("SAVEPOINT payment_fulfillment");
  try {
    const claimed = db
      .prepare(
        `INSERT INTO payment_webhook_events (event_id, provider, buyer_email, product_sku, action_taken, created_at)
         VALUES (?, ?, ?, ?, 'processing', ?)
         ON CONFLICT(event_id) DO NOTHING`
      )
      .run(event.eventId, event.provider, resolvedEmail, event.sku, new Date().toISOString());
    if (claimed.changes === 0) {
      const existing = db
        .prepare("SELECT * FROM payment_webhook_events WHERE event_id = ?")
        .get(event.eventId)!;
      if (
        existing.provider !== event.provider ||
        existing.buyer_email !== resolvedEmail ||
        existing.product_sku !== event.sku
      ) {
        throw new Error("Payment event ID conflicts with a different verified purchase");
      }
      db.exec("RELEASE SAVEPOINT payment_fulfillment");
      return { ok: true, duplicate: true, actionTaken: String(existing.action_taken) };
    }
    let user = userById || findUserByEmail(resolvedEmail);
    let autoCreatedUser:
      | { id: string; email: string; name: string; initialPassword: string }
      | undefined;
    let actionTaken = "";
    let generatedCode: string | undefined;
    let limitReached = false;

    const starterLimitHit =
      event.sku === "credits_10" &&
      hasClaimedStarterPack({
        userId: user?.id,
        email: resolvedEmail,
        excludeEventId: event.eventId,
      });

    // Payment-first auto-provisioning: when an unregistered buyer completes a verified Stripe
    // payment, automatically create their account using their Stripe email & buyer name.
    const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    if (
      !user &&
      !starterLimitHit &&
      event.provider === "stripe" &&
      resolvedEmail !== DEMO_EMAIL &&
      (!adminEmail || resolvedEmail !== adminEmail)
    ) {
      const initialPassword = `GP-${crypto.randomBytes(6).toString("hex")}`;
      const derivedName = deriveBuyerDisplayName(event.buyerName, resolvedEmail);
      const created = createUser({
        email: resolvedEmail,
        password: initialPassword,
        name: derivedName,
        company: "",
        plan: "free",
      });
      ensureUserReferralCode(created.id);
      user = created;
      autoCreatedUser = {
        id: created.id,
        email: created.email,
        name: created.name,
        initialPassword,
      };
    }

    if (starterLimitHit) {
      actionTaken = `starter_pack_limit_reached:${user ? user.id : resolvedEmail}`;
      limitReached = true;
    } else if (event.sku.startsWith("credits_")) {
      const creditAmounts: Record<string, number> = {
        credits_10: 10,
        credits_100: 100,
        credits_300: 300,
        credits_1000: 1000,
      };
      const amount = creditAmounts[event.sku];
      if (!amount) throw new Error(`Unsupported credit SKU: ${event.sku}`);
      if (user) {
        const creditResult = adjustUserCredits({
          userId: user.id,
          delta: amount,
          reason: `在线支付自动到账 (${event.provider} · ${event.sku})`,
          refId: event.eventId,
        });
        if (!creditResult.ok) throw new Error(creditResult.error);
        actionTaken = autoCreatedUser
          ? `credited_user:${user.id}:+${amount}:auto_created`
          : `credited_user:${user.id}:+${amount}`;
      } else {
        const [code] = createRedemptionCodes({
          codeType: "credits",
          creditsAmount: amount,
          count: 1,
          note: `Auto-minted for ${resolvedEmail} (${event.provider} ${event.eventId})`,
        });
        generatedCode = code.code;
        actionTaken = `minted_credit_code:${code.code}:+${amount}`;
      }
    } else {
      const plan = event.sku === "enterprise_monthly" ? "enterprise" : "pro";
      const bonusCredits = plan === "enterprise" ? 300 : 50;
      if (user) {
        // Extend existing active expiration instead of resetting remaining days.
        const currentExp = user.planExpiresAt ? Date.parse(user.planExpiresAt) : NaN;
        const baseMs = Number.isFinite(currentExp) && currentExp > Date.now() ? currentExp : Date.now();
        const expiresAt = new Date(baseMs + 30 * 86400 * 1000).toISOString();
        db.prepare("UPDATE users SET plan = ?, plan_expires_at = ? WHERE id = ?").run(
          plan,
          expiresAt,
          user.id
        );
        const creditResult = adjustUserCredits({
          userId: user.id,
          delta: bonusCredits,
          reason: `${plan.toUpperCase()} 支付自动开通附赠积分 (${event.provider})`,
          refId: event.eventId,
        });
        if (!creditResult.ok) throw new Error(creditResult.error);
        actionTaken = autoCreatedUser
          ? `upgraded_user:${user.id}:${plan}:+${bonusCredits}:auto_created`
          : `upgraded_user:${user.id}:${plan}:+${bonusCredits}`;
      } else {
        const [code] = createRedemptionCodes({
          codeType: "plan",
          plan,
          durationDays: 30,
          creditsAmount: bonusCredits,
          count: 1,
          note: `Auto-minted ${plan} for ${resolvedEmail} (${event.provider} ${event.eventId})`,
        });
        generatedCode = code.code;
        actionTaken = `minted_plan_code:${code.code}:${plan}`;
      }
    }

    db.prepare("UPDATE payment_webhook_events SET action_taken = ? WHERE event_id = ?").run(
      actionTaken,
      event.eventId
    );
    db.exec("RELEASE SAVEPOINT payment_fulfillment");
    return limitReached
      ? { ok: true, limitReached: true, actionTaken }
      : { ok: true, actionTaken, generatedCode, autoCreatedUser };
  } catch (error) {
    db.exec("ROLLBACK TO SAVEPOINT payment_fulfillment");
    db.exec("RELEASE SAVEPOINT payment_fulfillment");
    throw error;
  }
}

export function listPaymentWebhookEvents(limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = getDb()
    .prepare(
      `SELECT event_id, provider, buyer_email, product_sku, action_taken, created_at
       FROM payment_webhook_events
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(safeLimit);
  return rows.map((r) => ({
    eventId: String(r.event_id),
    provider: String(r.provider),
    buyerEmail: String(r.buyer_email),
    productSku: String(r.product_sku),
    actionTaken: String(r.action_taken),
    createdAt: String(r.created_at),
  }));
}
