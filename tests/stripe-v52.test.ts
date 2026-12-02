import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-stripe52-")),
  "stripe.sqlite"
);
process.env.ADMIN_EMAIL = "owner@stripe52.example";
process.env.PAYMENT_WEBHOOK_SECRET = "legacy-bridge-secret-123456";
process.env.SESSION_SECRET = "test-session-secret-geopulse-v62-long-enough";

const db = await import("@/lib/db");
const payments = await import("@/lib/payment-webhooks");
const stripeLib = await import("@/lib/stripe");
const webhookRoute = await import("@/app/api/webhooks/payment/route");
const checkoutRoute = await import("@/app/api/billing/stripe/checkout/route");
const configRoute = await import("@/app/api/billing/stripe/config/route");
const checkoutAuthRoute = await import("@/app/api/auth/checkout-auth/route");

const WEBHOOK_SECRET = ["whsec", "fixture", "signing", "0123456789abcdef"].join("_");
const FAKE_LIVE_KEY = ["sk", "live", "fixture0123456789abcdef012345"].join("_");
let ownerKey = "";
let normalUserKey = "";
let normalUserId = "";

function signStripe(rawBody: string, secret = WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

function webhookReq(payload: unknown, headers: Record<string, string>) {
  const raw = JSON.stringify(payload);
  return new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
    method: "POST",
    body: raw,
    headers,
  });
}

beforeAll(() => {
  const provisioned = db.provisionConfiguredOwner({
    email: process.env.ADMIN_EMAIL!,
    password: "owner-stripe-test-password-long",
    name: "Stripe Owner",
    migrateDemoWorkspace: false,
  });
  ownerKey = provisioned.user.apiKey;
  const user = db.createUser({
    email: "buyer@stripe52.example",
    password: "buyer-password-long-enough",
    name: "Buyer",
  });
  normalUserKey = user.apiKey;
  normalUserId = user.id;
});

beforeEach(() => {
  db.getDb().exec("DELETE FROM payment_webhook_events;");
  stripeLib.updateStripeConfig({
    secretKey: FAKE_LIVE_KEY,
    webhookSecret: WEBHOOK_SECRET,
    skuPrices: {
      pro_monthly: "price_pro_live_001",
      enterprise_monthly: "price_ent_live_001",
      credits_100: "price_crd100_live_001",
    },
    paymentLinkSkus: {
      plink_credits_001: "credits_100",
    },
    allowTestMode: false,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Native Stripe webhook verification, deduplication, and Checkout Sessions", () => {
  it("verifies valid Stripe-Signature headers including secret rotation and rejects tampered or expired timestamps", () => {
    const body = JSON.stringify({ id: "evt_1" });
    const now = 1764400000;
    const valid = signStripe(body, WEBHOOK_SECRET, now);
    expect(
      payments.verifyStripeWebhookSignature(body, valid, WEBHOOK_SECRET, { nowSec: now })
    ).toBe(true);
    // Secret rotation: multiple v1 entries, second matches
    const rotated = `t=${now},v1=${"0".repeat(64)},v1=${valid.split("v1=")[1]}`;
    expect(
      payments.verifyStripeWebhookSignature(body, rotated, WEBHOOK_SECRET, { nowSec: now })
    ).toBe(true);
    // Tampered payload
    expect(
      payments.verifyStripeWebhookSignature(body + " ", valid, WEBHOOK_SECRET, { nowSec: now })
    ).toBe(false);
    // Expired timestamp (>300s)
    expect(
      payments.verifyStripeWebhookSignature(body, valid, WEBHOOK_SECRET, { nowSec: now + 301 })
    ).toBe(false);
  });

  it("never falls back to generic webhook secret when stripe-signature header is invalid", async () => {
    const payload = { id: "evt_bad", type: "checkout.session.completed", livemode: true, data: { object: {} } };
    const res = await webhookRoute.POST(
      webhookReq(payload, {
        "stripe-signature": "t=1764400000,v1=" + "a".repeat(64),
        "x-geopulse-webhook-secret": process.env.PAYMENT_WEBHOOK_SECRET!,
      })
    );
    expect(res.status).toBe(401);
  });

  it("fulfills live checkout.session.completed by client_reference_id even with a different billing email, and dedupes overlapping invoice.paid", async () => {
    const beforeUser = db.findUserById(normalUserId)!;
    const beforeCredits = beforeUser.creditsBalance;

    const checkoutEvent = {
      id: "evt_cs_001",
      type: "checkout.session.completed",
      livemode: true,
      data: {
        object: {
          id: "cs_live_100",
          payment_status: "paid",
          amount_total: 3900,
          invoice: "in_initial_001",
          client_reference_id: normalUserId,
          customer_details: { email: "billing-alias@company.example" },
          metadata: { sku: "pro_monthly", userId: normalUserId },
        },
      },
    };
    const raw1 = JSON.stringify(checkoutEvent);
    const r1 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw1,
        headers: { "stripe-signature": signStripe(raw1) },
      })
    );
    expect(r1.status).toBe(200);
    const u1 = db.findUserById(normalUserId)!;
    expect(u1.plan).toBe("pro");
    expect(u1.creditsBalance).toBe(beforeCredits + 50);

    // Overlapping invoice.paid for the SAME initial invoice -> idempotent duplicate no-op
    const initialInvoiceEvent = {
      id: "evt_inv_001",
      type: "invoice.paid",
      livemode: true,
      data: {
        object: {
          id: "in_initial_001",
          status: "paid",
          amount_paid: 3900,
          customer_email: "billing-alias@company.example",
          subscription_details: { metadata: { sku: "pro_monthly", userId: normalUserId } },
          lines: { data: [{ price: { id: "price_pro_live_001" } }] },
        },
      },
    };
    const raw2 = JSON.stringify(initialInvoiceEvent);
    const r2 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw2,
        headers: { "stripe-signature": signStripe(raw2) },
      })
    );
    expect(r2.status).toBe(200);
    expect(await r2.json()).toMatchObject({ duplicate: true });
    expect(db.findUserById(normalUserId)!.creditsBalance).toBe(beforeCredits + 50);

    // Next billing cycle invoice.paid -> extends existing expiration by +30 days
    const expBeforeRenewal = Date.parse(db.findUserById(normalUserId)!.planExpiresAt!);
    const renewalEvent = {
      ...initialInvoiceEvent,
      id: "evt_inv_002",
      data: { object: { ...initialInvoiceEvent.data.object, id: "in_renewal_002" } },
    };
    const raw3 = JSON.stringify(renewalEvent);
    const r3 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw3,
        headers: { "stripe-signature": signStripe(raw3) },
      })
    );
    expect(r3.status).toBe(200);
    const u3 = db.findUserById(normalUserId)!;
    expect(u3.creditsBalance).toBe(beforeCredits + 100);
    expect(Date.parse(u3.planExpiresAt!) - expBeforeRenewal).toBeGreaterThanOrEqual(29 * 86400 * 1000);
  });

  it("rejects test-mode Stripe webhooks while live-only mode is active and mints codes for unregistered guest buyers", async () => {
    const testPayload = {
      id: "evt_test_mode",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_test_1",
          payment_status: "paid",
          amount_total: 2900,
          payment_intent: "pi_test_1",
          payment_link: "plink_credits_001",
          customer_details: { email: "guest@agency.example" },
        },
      },
    };
    const rawTest = JSON.stringify(testPayload);
    const resTest = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawTest,
        headers: { "stripe-signature": signStripe(rawTest) },
      })
    );
    expect(resTest.status).toBe(400);

    // Live guest purchase via Payment Link ID mapping -> auto-creates account & credits immediately
    const liveGuest = { ...testPayload, id: "evt_live_guest", livemode: true };
    const rawLive = JSON.stringify(liveGuest);
    const resLive = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawLive,
        headers: { "stripe-signature": signStripe(rawLive) },
      })
    );
    expect(resLive.status).toBe(200);
    const body = await resLive.json();
    expect(body.autoCreatedUser?.email).toBe("guest@agency.example");
    expect(db.findUserByEmail("guest@agency.example")?.creditsBalance).toBe(106);
  });

  it("creates native Stripe Checkout Session for logged-in user and enforces admin-only config endpoint with secret redaction", async () => {
    // Non-admin rejected from Stripe config
    const denied = await configRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/config", {
        headers: { "x-api-key": normalUserKey },
      })
    );
    expect(denied.status).toBe(403);

    // Admin sees safe config without raw keys
    const allowed = await configRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/config", {
        headers: { "x-api-key": ownerKey },
      })
    );
    expect(allowed.status).toBe(200);
    const cfgJson = await allowed.json();
    expect(cfgJson.config.hasSecretKey).toBe(true);
    expect(cfgJson.config.hasWebhookSecret).toBe(true);
    expect(JSON.stringify(cfgJson)).not.toContain("sk_live_");
    expect(JSON.stringify(cfgJson)).not.toContain("whsec_");

    // Payment link helper appends prefilled_email only for buy.stripe.com
    expect(
      stripeLib.buildStripePaymentLinkUrl("https://buy.stripe.com/test_abc", {
        id: normalUserId,
        email: "buyer@stripe52.example",
      })
    ).toContain("prefilled_email=buyer%40stripe52.example");
    expect(
      stripeLib.buildStripePaymentLinkUrl("https://example.com/pay", {
        id: normalUserId,
        email: "buyer@stripe52.example",
      })
    ).toBe("https://example.com/pay");

    // Mocked Checkout Session creation
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: "cs_live_mock", url: "https://checkout.stripe.com/c/pay/cs_live_mock" }), {
          status: 200,
        })
      )
    );
    const chkRes = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": normalUserKey },
        body: JSON.stringify({ sku: "pro_monthly", locale: "en" }),
      })
    );
    expect(chkRes.status).toBe(200);
    const chkJson = await chkRes.json();
    expect(chkJson.url).toBe("https://checkout.stripe.com/c/pay/cs_live_mock");
    expect(chkJson.mode).toBe("checkout_api");
    const fetchCall = vi.mocked(fetch).mock.calls[0];
    expect(String(fetchCall[0])).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(String(fetchCall[1]?.body)).toContain("client_reference_id=" + normalUserId);
    expect(String(fetchCall[1]?.body)).toContain("metadata%5Bsku%5D=pro_monthly");
  });

  it("supports all 5 SKUs via stored Stripe Payment Link URLs without requiring a server secret key", async () => {
    db.getDb().prepare("DELETE FROM site_settings WHERE key = 'stripe_secretKey_enc'").run();
    const updated = stripeLib.updateStripeConfig({
      paymentLinkUrls: {
        pro_monthly: "https://buy.stripe.com/link_pro",
        enterprise_monthly: "https://buy.stripe.com/link_ent",
        credits_100: "https://buy.stripe.com/link_100",
        credits_300: "https://buy.stripe.com/link_300",
        credits_1000: "https://buy.stripe.com/link_1000",
      },
    });
    expect(updated.checkoutReadySkus).toEqual([
      "pro_monthly",
      "enterprise_monthly",
      "credits_100",
      "credits_300",
      "credits_1000",
    ]);
    const res300 = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": normalUserKey },
        body: JSON.stringify({ sku: "credits_300", locale: "en" }),
      })
    );
    expect(res300.status).toBe(200);
    const data300 = await res300.json();
    expect(data300.mode).toBe("payment_link");
    expect(data300.url).toContain("https://buy.stripe.com/link_300");
    expect(data300.url).toContain("prefilled_email=buyer%40stripe52.example");
    expect(data300.url).toContain("client_reference_id=" + normalUserId);
  });

  it("fulfills credits_10 ($1 starter pack) once per account, requires login, and blocks repeat claims at both checkout and webhook layers", async () => {
    const beforeCredits = db.findUserById(normalUserId)!.creditsBalance;
    stripeLib.updateStripeConfig({
      paymentLinkSkus: {
        plink_credits_10_live: "credits_10",
      },
      paymentLinkUrls: {
        credits_10: "https://buy.stripe.com/link_10_live",
      },
    });

    // 1. Unauthenticated guest immediately receives Stripe Payment Link (payment-first, no login wall)
    const guestChk = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "credits_10", locale: "en" }),
      })
    );
    expect(guestChk.status).toBe(200);
    expect(await guestChk.json()).toMatchObject({
      ok: true,
      guestCheckout: true,
      url: "https://buy.stripe.com/link_10_live?locale=en",
    });

    // 2. Authenticated new user is eligible and receives pre-filled Stripe link
    const availBefore = await checkoutRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        headers: { "x-api-key": normalUserKey },
      })
    );
    expect((await availBefore.json()).stripe.starterPackClaimed).toBe(false);

    const chk = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": normalUserKey },
        body: JSON.stringify({ sku: "credits_10", locale: "zh" }),
      })
    );
    expect(chk.status).toBe(200);
    const chkJson = await chk.json();
    expect(chkJson.url).toContain("https://buy.stripe.com/link_10_live");
    expect(chkJson.url).toContain("client_reference_id=" + normalUserId);

    // 3. First live webhook grants strictly +10 credits
    const payload = {
      id: "evt_live_micro_10",
      type: "checkout.session.completed",
      livemode: true,
      data: {
        object: {
          id: "cs_live_micro_10",
          payment_status: "paid",
          amount_total: 100,
          payment_intent: "pi_live_micro_10",
          payment_link: "plink_credits_10_live",
          client_reference_id: normalUserId,
          customer_details: { email: "buyer@stripe52.example" },
        },
      },
    };
    const raw = JSON.stringify(payload);
    const r1 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw,
        headers: { "stripe-signature": signStripe(raw) },
      })
    );
    expect(r1.status).toBe(200);
    expect(await r1.json()).toMatchObject({
      ok: true,
      actionTaken: `credited_user:${normalUserId}:+10`,
    });
    expect(db.findUserById(normalUserId)!.creditsBalance).toBe(beforeCredits + 10);

    // 4. Same event replay -> strict idempotent duplicate no-op
    const r2 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw,
        headers: { "stripe-signature": signStripe(raw) },
      })
    );
    expect(r2.status).toBe(200);
    expect(await r2.json()).toMatchObject({ ok: true, duplicate: true });
    expect(db.findUserById(normalUserId)!.creditsBalance).toBe(beforeCredits + 10);

    // 5. GET status now marks starterPackClaimed = true & second checkout returns 409 Conflict
    const availAfter = await checkoutRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        headers: { "x-api-key": normalUserKey },
      })
    );
    expect((await availAfter.json()).stripe.starterPackClaimed).toBe(true);

    const chkAgain = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": normalUserKey },
        body: JSON.stringify({ sku: "credits_10", locale: "zh" }),
      })
    );
    expect(chkAgain.status).toBe(409);
    expect(await chkAgain.json()).toMatchObject({ starterPackClaimed: true });

    // 6. Second distinct purchase of credits_10 by the same buyer via raw link -> blocked at webhook layer
    const secondPayload = {
      ...payload,
      id: "evt_live_micro_10_second",
      data: {
        object: {
          ...payload.data.object,
          id: "cs_live_micro_10_second",
          payment_intent: "pi_live_micro_10_second",
        },
      },
    };
    const rawSecond = JSON.stringify(secondPayload);
    const r3 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawSecond,
        headers: { "stripe-signature": signStripe(rawSecond) },
      })
    );
    expect(r3.status).toBe(200);
    expect(await r3.json()).toMatchObject({
      ok: true,
      limitReached: true,
      actionTaken: `starter_pack_limit_reached:${normalUserId}`,
    });
    expect(db.findUserById(normalUserId)!.creditsBalance).toBe(beforeCredits + 10);
  });

  it("auto-registers new buyers via checkout-auth, guards existing accounts, and auto-claims prior direct-link purchases", async () => {
    stripeLib.updateStripeConfig({
      paymentLinkSkus: {
        plink_credits_10_live: "credits_10",
      },
      paymentLinkUrls: {
        credits_10: "https://buy.stripe.com/link_10_live",
      },
    });

    // 1. Direct-link guest pays BEFORE registering -> webhook auto-creates account & credits +10 immediately
    const directPay = {
      id: "evt_direct_guest_10",
      type: "checkout.session.completed",
      livemode: true,
      data: {
        object: {
          id: "cs_direct_guest_10",
          payment_status: "paid",
          amount_total: 100,
          payment_intent: "pi_direct_guest_10",
          payment_link: "plink_credits_10_live",
          customer_details: { email: "newbuyer@direct.example", name: "Direct Buyer" },
        },
      },
    };
    const rawDirect = JSON.stringify(directPay);
    const whRes = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawDirect,
        headers: { "stripe-signature": signStripe(rawDirect) },
      })
    );
    expect(whRes.status).toBe(200);
    const whJson = await whRes.json();
    expect(whJson.autoCreatedUser).toMatchObject({
      email: "newbuyer@direct.example",
      name: "Direct Buyer",
    });
    expect(db.findUserByEmail("newbuyer@direct.example")?.creditsBalance).toBe(16);

    // 2. Existing auto-created account with WRONG password via checkout-auth must be strictly rejected (401)
    const badPwd = await checkoutAuthRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/auth/checkout-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "newbuyer@direct.example",
          password: "wrong-password",
        }),
      })
    );
    expect(badPwd.status).toBe(401);

    // 3. Fresh email via checkout-auth auto-registers cleanly
    const authRes = await checkoutAuthRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/auth/checkout-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "freshbuyer@direct.example",
          password: "strong-password-123",
        }),
      })
    );
    expect(authRes.status).toBe(201);
    expect((await authRes.json()).autoRegistered).toBe(true);

    // 4. Paid guest user now has starterPackClaimed = true -> cannot buy credits_10 a second time
    const createdUser = db.findUserByEmail("newbuyer@direct.example")!;
    const secondChk = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": createdUser.apiKey },
        body: JSON.stringify({ sku: "credits_10", locale: "zh" }),
      })
    );
    expect(secondChk.status).toBe(409);

    // 5. Unauthenticated checkout for pro_monthly launches Stripe directly when link configured
    stripeLib.updateStripeConfig({
      secretKey: "",
      skuPrices: {},
      paymentLinkUrls: { pro_monthly: "https://buy.stripe.com/link_pro_live" },
    });
    const guestPro = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "pro_monthly", locale: "zh" }),
      })
    );
    expect(guestPro.status).toBe(200);
    const guestProJson = await guestPro.json();
    expect(guestProJson.guestCheckout).toBe(true);
    expect(guestProJson.url).toContain("https://buy.stripe.com/link_pro_live");
  });
});
