import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v54-")),
  "v54.sqlite"
);
process.env.SESSION_SECRET = "test-v54-session-secret-with-at-least-32-chars";
process.env.ADMIN_EMAIL = "owner@v54.example";

const db = await import("@/lib/db");
const trialLib = await import("@/lib/geo/public-trial");
const trialRoute = await import("@/app/api/public/try-generate/route");
const registerRoute = await import("@/app/api/auth/register/route");
const referralLib = await import("@/lib/referrals");
const meRoute = await import("@/app/api/auth/me/route");

let referrerId = "";
let referrerCode = "";

beforeAll(() => {
  const user = db.createUser({
    email: "inviter@v54.example",
    password: "inviter-password-long-enough",
    name: "Inviter",
  });
  referrerId = user.id;
  referrerCode = referralLib.ensureUserReferralCode(user.id);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("v5.4 zero-token 3x trial (gated behind registration since v7.3) and organic referral credit loop", () => {
  it("requires registration for anonymous callers, and allows authenticated users 3 deterministic bilingual GEO drafts with zero LLM calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    // Anonymous POST must be rejected with 401 requiresAuth: true
    const anonRes = await trialRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/try-generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.77",
        },
        body: JSON.stringify({
          locale: "zh",
          brandName: "Harbor Books",
          summary: "Simple cloud bookkeeping for small 2-20 person agencies with clean exports.",
        }),
      })
    );
    expect(anonRes.status).toBe(401);
    const anonData = await anonRes.json();
    expect(anonData.requiresAuth).toBe(true);
    expect(anonData.registerUrl).toContain("/login?mode=register");

    const inviterApiKey = db.findUserById(referrerId)!.apiKey;

    let cookieVal = "";
    for (let i = 1; i <= 3; i++) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "x-forwarded-for": "198.51.100.77",
        "x-api-key": inviterApiKey,
      };
      if (cookieVal) headers.cookie = `${trialLib.PUBLIC_TRIAL_COOKIE}=${cookieVal}`;

      const res = await trialRoute.POST(
        new NextRequest("https://geo.workagentpro.com/api/public/try-generate", {
          method: "POST",
          headers,
          body: JSON.stringify({
            locale: i % 2 === 1 ? "en" : "zh",
            archetype: i === 1 ? "comparison_matrix" : i === 2 ? "howto_playbook" : "faq_hub",
            brandName: "Harbor Books",
            category: "Bookkeeping SaaS",
            summary: "Simple cloud bookkeeping for small 2-20 person agencies with clean exports.",
          }),
        })
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.used).toBe(i);
      expect(data.remaining).toBe(3 - i);
      expect(data.article.markdownContent).toContain("Harbor Books");
      expect(data.article.jsonLd).toContain("FAQPage");
      expect(data.article.expertPrompt).toContain("Harbor Books");
      const setCookie = res.headers.get("set-cookie") || "";
      const match = setCookie.match(/gp_trial_v1=([^;]+)/);
      expect(match).toBeTruthy();
      cookieVal = match![1];
    }

    // Never invoked any external LLM API
    expect(fetchSpy).not.toHaveBeenCalled();

    // 4th attempt MUST be rejected with 429
    const fourth = await trialRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/try-generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.77",
          "x-api-key": inviterApiKey,
          cookie: `${trialLib.PUBLIC_TRIAL_COOKIE}=${cookieVal}`,
        },
        body: JSON.stringify({
          locale: "en",
          brandName: "Harbor Books",
          summary: "Trying a fourth generation beyond the free 3x trial cap.",
        }),
      })
    );
    expect(fourth.status).toBe(429);
    const fourthData = await fourth.json();
    expect(fourthData.limitReached).toBe(true);
    expect(fourthData.remaining).toBe(0);
  });

  it("rewards referrer (+20) and referred (+10) credits on signup, blocks self-referral, and exposes referral summary on /api/auth/me", async () => {
    const beforeBal = db.findUserById(referrerId)!.creditsBalance;

    const regRes = await registerRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "newbie@v54.example",
          password: "newbie-password-123",
          name: "Newbie",
          company: "Indie Co",
          referralCode: referrerCode,
        }),
      })
    );
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();
    expect(regData.referralApplied).toBe(true);
    expect(regData.bonusCredits).toBe(10);
    // Default 20 starter credits + 10 referral bonus = 30
    expect(regData.user.creditsBalance).toBe(30);
    expect(db.findUserById(referrerId)!.creditsBalance).toBe(beforeBal + 20);

    // Self-referral must not apply
    const selfAttempt = referralLib.applyReferralOnRegistration({
      newUserId: referrerId,
      newUserEmail: "inviter@v54.example",
      referralCode: referrerCode,
    });
    expect(selfAttempt.applied).toBe(false);

    // /api/auth/me returns referral summary
    const meRes = await meRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/auth/me", {
        headers: { "x-api-key": db.findUserById(referrerId)!.apiKey },
      })
    );
    expect(meRes.status).toBe(200);
    const meData = await meRes.json();
    expect(meData.referral).toMatchObject({
      referralCode: referrerCode,
      referredCount: 1,
      rewardedCreditsTotal: 20,
    });
  });
});
