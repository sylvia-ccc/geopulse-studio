import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v810-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v810.sqlite");
process.env.SESSION_SECRET = "v810-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v810@geopulse.test";

const dbMod = await import("@/lib/db");
const managedLlmMod = await import("@/lib/managed-llm");
const marketplaceMod = await import("@/lib/marketplace");
const adminManagedLlmRoute = await import("@/app/api/admin/managed-llm/route");
const registerRoute = await import("@/app/api/auth/register/route");

describe("v8.10.0 Admin Managed LLM Auto-Discover, Token Economics & Anti-Abuse Guardrails", () => {
  let adminApiKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM llm_usage_logs;
      DELETE FROM credit_transactions;
      DELETE FROM site_settings;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const owner = dbMod.provisionConfiguredOwner({
      email: "owner-v810@geopulse.test",
      password: "OwnerV810SuperLongPassword123!",
      name: "Owner v810",
      migrateDemoWorkspace: false,
    }).user;
    adminApiKey = owner.apiKey;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("auto-discovers admin managed LLM provider and models using only Base URL + API Key", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ id: "deepseek-reasoner" }, { id: "deepseek-chat" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const res = await adminManagedLlmRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/managed-llm", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": adminApiKey },
        body: JSON.stringify({
          action: "discover",
          baseUrl: "https://api.deepseek.com/v1/chat/completions",
          apiKey: "sk-admin-asset-key-99999",
        }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.discovered.provider).toBe("deepseek");
    expect(json.discovered.normalizedBaseUrl).toBe("https://api.deepseek.com/v1");
    expect(json.discovered.recommendedModel).toBe("deepseek-chat");
    expect(json.discovered.availableModels).toContain("deepseek-reasoner");
    expect(json.discovered.estimatedArticleCostCny).toBeLessThan(0.1);

    // Save using ONLY baseUrl + apiKey + guardrails (provider & model auto-inferred)
    const patchRes = await adminManagedLlmRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/managed-llm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-api-key": adminApiKey },
        body: JSON.stringify({
          enabled: true,
          baseUrl: "https://api.deepseek.com",
          apiKey: "sk-admin-asset-key-99999",
          creditCost: 2,
          dailyCallCap: 80,
          dailyBudgetUsd: 3.5,
          paidOnly: true,
          freeUserMaxCalls: 2,
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchJson = await patchRes.json();
    expect(patchJson.config.enabled).toBe(true);
    expect(patchJson.config.provider).toBe("deepseek");
    expect(patchJson.config.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(patchJson.config.model).toBe("deepseek-chat");
    expect(patchJson.config.dailyCallCap).toBe(80);
    expect(patchJson.config.dailyBudgetUsd).toBe(3.5);
    expect(patchJson.config.paidOnly).toBe(true);
    expect(patchJson.config.freeUserMaxCalls).toBe(2);
    // Raw secret never leaked
    expect(JSON.stringify(patchJson)).not.toContain("sk-admin-asset-key-99999");
  });

  it("enforces anti-abuse guardrails: paidOnly gate, unpaid lifetime cap, and global daily circuit breaker", () => {
    const freeUser = dbMod.createUser({
      email: "free-user@example.com",
      password: "Password123456!",
      name: "Free User",
      plan: "free",
    });

    managedLlmMod.updateManagedLlmConfig({
      enabled: true,
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      apiKey: "sk-guardrail-test-key-123456",
      dailyCallCap: 50,
      dailyBudgetUsd: 5,
      paidOnly: true,
      freeUserMaxCalls: 2,
    });

    // 1. paidOnly blocks unpaid free account
    const blockedPaidOnly = managedLlmMod.checkManagedLlmGuardrails(
      freeUser,
      managedLlmMod.getManagedLlmRuntimeConfig()
    );
    expect(blockedPaidOnly.allowed).toBe(false);
    if (!blockedPaidOnly.allowed) expect(blockedPaidOnly.status).toBe(403);

    // 2. When paidOnly=false, unpaid account allowed up to freeUserMaxCalls=2 then blocked
    managedLlmMod.updateManagedLlmConfig({ paidOnly: false, freeUserMaxCalls: 2 });
    expect(
      managedLlmMod.checkManagedLlmGuardrails(freeUser, managedLlmMod.getManagedLlmRuntimeConfig())
        .allowed
    ).toBe(true);

    managedLlmMod.recordManagedLlmUsage({
      userId: freeUser.id,
      userEmail: freeUser.email,
      provider: "deepseek",
      model: "deepseek-chat",
      promptTokens: 1500,
      completionTokens: 2500,
      creditsCharged: 2,
      status: "success",
    });
    managedLlmMod.recordManagedLlmUsage({
      userId: freeUser.id,
      userEmail: freeUser.email,
      provider: "deepseek",
      model: "deepseek-chat",
      promptTokens: 1500,
      completionTokens: 2500,
      creditsCharged: 2,
      status: "success",
    });

    const cappedFree = managedLlmMod.checkManagedLlmGuardrails(
      freeUser,
      managedLlmMod.getManagedLlmRuntimeConfig()
    );
    expect(cappedFree.allowed).toBe(false);
    if (!cappedFree.allowed) expect(cappedFree.status).toBe(403);

    // 3. Once user purchases credits, free-user lifetime cap is lifted!
    marketplaceMod.adjustUserCredits({
      userId: freeUser.id,
      delta: 10,
      reason: "微信支付购买新手体验包",
      refId: "pay_order_1",
    });
    expect(
      managedLlmMod.checkManagedLlmGuardrails(freeUser, managedLlmMod.getManagedLlmRuntimeConfig())
        .allowed
    ).toBe(true);

    // 4. Global daily call cap circuit breaker trips for non-super-admin
    managedLlmMod.updateManagedLlmConfig({ dailyCallCap: 2 });
    const tripped = managedLlmMod.checkManagedLlmGuardrails(
      freeUser,
      managedLlmMod.getManagedLlmRuntimeConfig()
    );
    expect(tripped.allowed).toBe(false);
    if (!tripped.allowed) expect(tripped.status).toBe(503);
  });

  it("enforces atomic non-negative credit deduction and blocks disposable temp emails on register", async () => {
    const user = dbMod.createUser({
      email: "atomic-credit@example.com",
      password: "Password123456!",
      name: "Atomic User",
      plan: "free",
    });
    // User starts with 6 credits; deduct 6 succeeds, next deduct -1 must fail cleanly
    const ok = marketplaceMod.adjustUserCredits({
      userId: user.id,
      delta: -6,
      reason: "test deduct",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.balanceAfter).toBe(0);

    const fail = marketplaceMod.adjustUserCredits({
      userId: user.id,
      delta: -1,
      reason: "overdraft attempt",
    });
    expect(fail.ok).toBe(false);

    // Disposable email rejected on registration
    const tempReg = await registerRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "bot123@mailinator.com",
          password: "BotPassword123!",
          name: "Bot",
        }),
      })
    );
    expect(tempReg.status).toBe(400);
  });
});
