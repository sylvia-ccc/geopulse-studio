import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { React: typeof React }).React = React;

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "cf-ipcountry": "US", "accept-language": "en-US,en;q=0.9" })),
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v823-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v823.sqlite");
process.env.SESSION_SECRET = "v823-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v823@geopulse.test";

const WEBHOOK_SECRET = "whsec_v823_live_test_secret_9988776655";

const dbMod = await import("@/lib/db");
const authMod = await import("@/lib/auth");
const stripeMod = await import("@/lib/stripe");
const payWhMod = await import("@/lib/payment-webhooks");
const localeMod = await import("@/lib/geo/request-locale");
const checkoutRoute = await import("@/app/api/billing/stripe/checkout/route");
const webhookRoute = await import("@/app/api/webhooks/payment/route");
const paymentSigninRoute = await import("@/app/api/auth/payment-signin/route");
const checkoutAuthRoute = await import("@/app/api/auth/checkout-auth/route");
const auditPageMod = await import("@/app/audit/page");

function signStripe(rawBody: string, secret = WEBHOOK_SECRET): string {
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`, "utf8").digest("hex");
  return `t=${ts},v1=${sig}`;
}

describe("v8.23.0 Payment-First Guest Stripe Checkout, Auto-Account Provisioning & Bi-Directional Language Switching", () => {
  let existingUserId = "";
  let existingUserKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM payment_webhook_events;
      DELETE FROM credit_transactions;
      DELETE FROM redemption_codes;
      DELETE FROM site_settings WHERE key LIKE 'stripe_%';
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    dbMod.provisionConfiguredOwner({
      email: "owner-v823@geopulse.test",
      password: "OwnerV823SuperLongPassword123!",
      name: "Owner v823",
      migrateDemoWorkspace: false,
    });
    const existing = dbMod.createUser({
      email: "existing@buyer.test",
      password: "ExistingPassword123!",
      name: "Existing Buyer",
    });
    existingUserId = existing.id;
    existingUserKey = existing.apiKey;

    stripeMod.updateStripeConfig({
      webhookSecret: WEBHOOK_SECRET,
      paymentLinkSkus: {
        plink_live_10: "credits_10",
        plink_live_pro: "pro_monthly",
        plink_live_ent: "enterprise_monthly",
      },
      paymentLinkUrls: {
        credits_10: "https://buy.stripe.com/live_credits_10",
        pro_monthly: "https://buy.stripe.com/live_pro_39",
        enterprise_monthly: "https://buy.stripe.com/live_ent_149",
      },
      allowTestMode: false,
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("launches Stripe Checkout immediately for unauthenticated guests across $1 / Pro / Agency without a login wall", async () => {
    // Guest clicks $1 Trial Pack on /audit?lang=en (zero login cookie, optional prefilled email)
    const guest1 = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: "credits_10",
          locale: "en",
          email: "guest.founder@saas.io",
        }),
      })
    );
    expect(guest1.status).toBe(200);
    const g1Json = await guest1.json();
    expect(g1Json.ok).toBe(true);
    expect(g1Json.guestCheckout).toBe(true);
    expect(g1Json.url).toContain("https://buy.stripe.com/live_credits_10");
    expect(g1Json.url).toContain("locale=en");
    expect(g1Json.url).toContain("prefilled_email=guest.founder%40saas.io");

    // Guest clicks $39 Pro with NO email at all -> STILL launches Stripe immediately
    const guestPro = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "pro_monthly", locale: "en" }),
      })
    );
    expect(guestPro.status).toBe(200);
    const gProJson = await guestPro.json();
    expect(gProJson.ok).toBe(true);
    expect(gProJson.guestCheckout).toBe(true);
    expect(gProJson.url).toContain("https://buy.stripe.com/live_pro_39");
  });

  it("auto-creates user account from Stripe buyer email & name, credits atomically, prevents double credit, and supports 1-click magic sign-in", async () => {
    const payload = {
      id: "evt_guest_auto_1",
      type: "checkout.session.completed",
      livemode: true,
      data: {
        object: {
          id: "cs_guest_auto_1",
          payment_status: "paid",
          amount_total: 100,
          payment_intent: "pi_guest_auto_1",
          payment_link: "plink_live_10",
          customer_details: {
            email: "sarah.connor@acme.io",
            name: "Sarah Connor",
          },
        },
      },
    };
    const raw = JSON.stringify(payload);
    const whRes = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw,
        headers: { "stripe-signature": signStripe(raw) },
      })
    );
    expect(whRes.status).toBe(200);
    const whJson = await whRes.json();
    expect(whJson.ok).toBe(true);
    expect(whJson.autoCreatedUser).toMatchObject({
      email: "sarah.connor@acme.io",
      name: "Sarah Connor",
    });
    // Secret hygiene: webhook HTTP response must NEVER leak initialPassword
    expect(JSON.stringify(whJson)).not.toContain("initialPassword");
    expect(whJson.autoCreatedUser.initialPassword).toBeUndefined();

    // User exists in DB with Stripe name + 6 welcome + 10 paid = 16 credits, unprivileged role
    const created = dbMod.findUserByEmail("sarah.connor@acme.io");
    expect(created).not.toBeNull();
    expect(created?.name).toBe("Sarah Connor");
    expect(created?.role).toBe("user");
    expect(created?.isSuperAdmin).toBe(false);
    expect(created?.creditsBalance).toBe(16);

    // Exact replay is strictly idempotent (balance stays 16)
    const replayRes = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw,
        headers: { "stripe-signature": signStripe(raw) },
      })
    );
    expect(replayRes.status).toBe(200);
    expect((await replayRes.json()).duplicate).toBe(true);
    expect(dbMod.findUserByEmail("sarah.connor@acme.io")?.creditsBalance).toBe(16);

    // Second distinct $1 purchase by same buyer -> blocked by 1x Starter Pack limit
    const secondPayload = {
      ...payload,
      id: "evt_guest_auto_2",
      data: {
        object: {
          ...payload.data.object,
          id: "cs_guest_auto_2",
          payment_intent: "pi_guest_auto_2",
        },
      },
    };
    const raw2 = JSON.stringify(secondPayload);
    const wh2 = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: raw2,
        headers: { "stripe-signature": signStripe(raw2) },
      })
    );
    expect(wh2.status).toBe(200);
    expect((await wh2.json()).limitReached).toBe(true);
    expect(dbMod.findUserByEmail("sarah.connor@acme.io")?.creditsBalance).toBe(16);

    // Guest checkout prefilled with already-claimed email returns 409
    const repeatChk = await checkoutRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "credits_10", locale: "en", email: "sarah.connor@acme.io" }),
      })
    );
    expect(repeatChk.status).toBe(409);

    // Wrong password attempt via checkout-auth is strictly rejected (401, no takeover)
    const takeoverAttempt = await checkoutAuthRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/auth/checkout-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "sarah.connor@acme.io", password: "guessed-password-999" }),
      })
    );
    expect(takeoverAttempt.status).toBe(401);

    // 1-Click Magic Sign-In Link works for verified buyer & sets HttpOnly session cookie
    const magicToken = payWhMod.signPaymentMagicLoginToken({
      userId: created!.id,
      email: created!.email,
      sku: "credits_10",
    });
    const signRes = await paymentSigninRoute.GET(
      new NextRequest(
        `https://geo.workagentpro.com/api/auth/payment-signin?token=${encodeURIComponent(magicToken)}&lang=en`
      )
    );
    expect(signRes.status).toBe(302);
    expect(signRes.headers.get("location")).toContain("/app?tab=marketplace&billing=success&sku=credits_10&lang=en");
    const cookieVal = signRes.cookies.get(authMod.SESSION_COOKIE_NAME)?.value || "";
    expect(authMod.verifySessionToken(cookieVal)).toBe(created!.id);

    // Tampered magic token must be rejected without setting session cookie
    const badSignRes = await paymentSigninRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/auth/payment-signin?token=tampered.sig&lang=en")
    );
    expect(badSignRes.status).toBe(302);
    expect(badSignRes.headers.get("location")).toContain("magic=expired");
    expect(badSignRes.cookies.get(authMod.SESSION_COOKIE_NAME)).toBeUndefined();

    // Resend magic link endpoint succeeds for paid buyer without leaking unknown emails
    const resendOk = await paymentSigninRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/auth/payment-signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "sarah.connor@acme.io", locale: "en" }),
      })
    );
    expect(resendOk.status).toBe(200);
    expect((await resendOk.json()).sent).toBe(true);
  });

  it("derives clean display name from email when Stripe omits customer name, and credits existing users without overwriting", async () => {
    // 1. Guest Pro subscription with NO customer_details.name -> derives name "David Park Growth"
    const proPayload = {
      id: "evt_guest_pro_noname",
      type: "checkout.session.completed",
      livemode: true,
      data: {
        object: {
          id: "cs_guest_pro_noname",
          payment_status: "paid",
          amount_total: 3900,
          invoice: "in_guest_pro_noname",
          payment_link: "plink_live_pro",
          customer_details: { email: "david.park_growth@startup.ai" },
        },
      },
    };
    const rawPro = JSON.stringify(proPayload);
    const proRes = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawPro,
        headers: { "stripe-signature": signStripe(rawPro) },
      })
    );
    expect(proRes.status).toBe(200);
    const david = dbMod.findUserByEmail("david.park_growth@startup.ai");
    expect(david).not.toBeNull();
    expect(david?.name).toBe("David Park Growth");
    expect(david?.plan).toBe("pro");
    expect(david?.creditsBalance).toBe(56); // 6 welcome + 50 Pro bonus

    // 2. Existing registered buyer pays via guest link -> credits EXISTING account directly (no duplicate, keeps password)
    const beforeBal = dbMod.findUserById(existingUserId)!.creditsBalance;
    const existPayload = {
      id: "evt_existing_guest_link",
      type: "checkout.session.completed",
      livemode: true,
      data: {
        object: {
          id: "cs_existing_guest_link",
          payment_status: "paid",
          amount_total: 100,
          payment_intent: "pi_existing_guest_link",
          payment_link: "plink_live_10",
          customer_details: { email: "existing@buyer.test", name: "Ignored Name" },
        },
      },
    };
    const rawExist = JSON.stringify(existPayload);
    const existRes = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawExist,
        headers: { "stripe-signature": signStripe(rawExist) },
      })
    );
    expect(existRes.status).toBe(200);
    const existJson = await existRes.json();
    expect(existJson.autoCreatedUser).toBeUndefined();
    const afterExisting = dbMod.findUserById(existingUserId)!;
    expect(afterExisting.creditsBalance).toBe(beforeBal + 10);
    expect(afterExisting.name).toBe("Existing Buyer");
    expect(existingUserKey).toBeTruthy();

    // 3. Invalid Stripe signature strictly rejected
    const badSig = await webhookRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/webhooks/payment", {
        method: "POST",
        body: rawExist,
        headers: { "stripe-signature": "t=1700000000,v1=deadbeef" },
      })
    );
    expect(badSig.status).toBe(401);
  });

  it("allows free bi-directional EN <-> 中文 switching via explicit ?lang= and geo_lang cookie even under overseas geo headers", async () => {
    const overseasHeaders = new Headers({
      "cf-ipcountry": "US",
      "accept-language": "en-US,en;q=0.9",
    });
    const overseasWithZhCookie = new Headers({
      "cf-ipcountry": "US",
      "accept-language": "en-US,en;q=0.9",
      cookie: "geo_lang=zh",
    });
    const cnWithEnCookie = new Headers({
      "cf-ipcountry": "CN",
      "accept-language": "zh-CN,zh;q=0.9",
      cookie: "geo_lang=en",
    });

    // 1. First visit overseas -> auto EN
    expect(localeMod.resolveRequestLocale(overseasHeaders, undefined, "zh")).toBe("en");
    // 2. Overseas clicks 中文 (?lang=zh) -> ZH
    expect(localeMod.resolveRequestLocale(overseasHeaders, "zh", "zh")).toBe("zh");
    // 3. Overseas navigates to next page with saved geo_lang=zh cookie -> stays ZH
    expect(localeMod.resolveRequestLocale(overseasWithZhCookie, undefined, "zh")).toBe("zh");
    // 4. Overseas switches back to EN (?lang=en) -> overrides geo_lang=zh cookie
    expect(localeMod.resolveRequestLocale(overseasWithZhCookie, "en", "zh")).toBe("en");
    // 5. China visitor switches to EN -> cookie keeps EN across navigation
    expect(localeMod.resolveRequestLocale(cnWithEnCookie, undefined, "zh")).toBe("en");

    // 6. /audit page renders explicit EN (/audit?lang=en) and 中文 (/audit?lang=zh) switcher links
    const jsx = await auditPageMod.default({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(jsx);
    expect(html).toContain('href="/audit?lang=en"');
    expect(html).toContain('href="/audit?lang=zh"');
  });
});
