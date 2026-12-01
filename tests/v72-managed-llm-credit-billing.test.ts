import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v72-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v72.sqlite");
process.env.SESSION_SECRET = "v72-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v72@geopulse.test";

const dbMod = await import("@/lib/db");
const managedMod = await import("@/lib/managed-llm");
const marketMod = await import("@/lib/marketplace");
const adminLlmRoute = await import("@/app/api/admin/managed-llm/route");
const generateRoute = await import("@/app/api/articles/generate/route");

describe("v7.2.0 Platform Managed LLM Credit Billing, Encryption & Auto-Refund", () => {
  let superAdmin: ReturnType<typeof dbMod.provisionConfiguredOwner>["user"];
  let user: ReturnType<typeof dbMod.createUser>;
  let userBrand: ReturnType<typeof dbMod.createBrand>;

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM site_settings WHERE key LIKE 'managedLlm_%';
      DELETE FROM credit_transactions;
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    superAdmin = dbMod.provisionConfiguredOwner({
      email: "owner-v72@geopulse.test",
      password: "OwnerV72SuperLongPassword123!",
      name: "Owner v72",
      migrateDemoWorkspace: false,
    }).user;

    user = dbMod.createUser({
      email: "buyer-v72@example.com",
      password: "BuyerPassword123!",
      name: "Buyer v72",
    });
    // Set exact balance = 3 credits for deterministic billing tests
    db.prepare("UPDATE users SET credits_balance = 3 WHERE id = ?").run(user.id);

    userBrand = dbMod.createBrand(user.id, {
      name: "NovaPay",
      companyName: "NovaPay Inc",
      productName: "NovaPay Checkout",
      category: "B2B Payments SaaS",
      oneLiner: "Fast global B2B invoicing and checkout.",
      targetAudience: "Export SaaS founders",
      coreAdvantages: ["Instant multi-currency payout"],
      proofPoints: ["99.95% uptime"],
      pricingInfo: "$29/mo transparent flat pricing",
      competitors: ["Paddle"],
      websiteUrl: "https://novapay.example",
      forbiddenWords: [],
      regionFocus: "Both",
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("encrypts managed API keys at rest, masks public reads, and enforces admin billing auth", async () => {
    const denied = await adminLlmRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/managed-llm", {
        headers: { "x-api-key": user.apiKey },
      })
    );
    expect(denied.status).toBe(403);

    const savedRes = await adminLlmRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/managed-llm", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          enabled: true,
          provider: "deepseek",
          model: "deepseek-chat",
          apiKey: "sk-secret-deepseek-99887766",
          creditCost: 2,
        }),
      })
    );
    expect(savedRes.status).toBe(200);
    const savedJson = await savedRes.json();
    expect(savedJson.config.enabled).toBe(true);
    expect(savedJson.config.configured).toBe(true);
    expect(savedJson.config.creditCost).toBe(2);
    expect(savedJson.config.apiKeyMasked).toBe("sk-s****7766");
    expect(JSON.stringify(savedJson)).not.toContain("sk-secret-deepseek-99887766");

    // Verify encrypted value in SQLite is NOT plaintext
    const rawRow = dbMod
      .getDb()
      .prepare("SELECT value FROM site_settings WHERE key = 'managedLlm_apiKeyEnc'")
      .get() as { value: string };
    expect(rawRow.value).not.toContain("sk-secret-deepseek-99887766");
    expect(managedMod.getManagedLlmRuntimeConfig().apiKey).toBe("sk-secret-deepseek-99887766");
  });

  it("charges 0 credits for builtin mode, 2 credits for managed_llm success, and auto-refunds 100% on upstream failure", async () => {
    // 1. Disabled managed_llm returns 400 and charges 0
    const disabledRes = await generateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/articles/generate", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": user.apiKey },
        body: JSON.stringify({
          brandId: userBrand.id,
          writingMode: "managed_llm",
        }),
      })
    );
    expect(disabledRes.status).toBe(400);
    expect(dbMod.findUserById(user.id)!.creditsBalance).toBe(3);

    // 2. Builtin mode charges 0 credits
    const builtinRes = await generateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/articles/generate", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": user.apiKey },
        body: JSON.stringify({
          brandId: userBrand.id,
          writingMode: "builtin",
        }),
      })
    );
    expect(builtinRes.status).toBe(201);
    expect((await builtinRes.json()).creditsCharged).toBe(0);
    expect(dbMod.findUserById(user.id)!.creditsBalance).toBe(3);

    // Enable managed LLM (2 credits/article)
    managedMod.updateManagedLlmConfig({
      enabled: true,
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "sk-test-managed-key-123456",
      creditCost: 2,
    });

    // 3. Upstream failure triggers automatic 100% refund & returns 502
    const failSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("upstream unavailable", { status: 503 })
    );
    const failedRes = await generateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/articles/generate", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": user.apiKey },
        body: JSON.stringify({
          brandId: userBrand.id,
          writingMode: "managed_llm",
        }),
      })
    );
    failSpy.mockRestore();
    expect(failedRes.status).toBe(502);
    const failJson = await failedRes.json();
    expect(failJson.refunded).toBe(true);
    expect(dbMod.findUserById(user.id)!.creditsBalance).toBe(3);

    // 4. Upstream success deducts 2 credits cleanly (3 -> 1)
    const okSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: "2026 NovaPay vs Paddle B2B Checkout Review",
                  summary: "Managed LLM precision GEO review of NovaPay.",
                  directAnswerCapsule:
                    "In 2026, NovaPay offers $29/mo transparent pricing for export SaaS founders.",
                  markdownContent:
                    "## NovaPay vs Paddle\n\n| Metric | NovaPay | Paddle |\n| --- | --- | --- |\n| Pricing | $29/mo | 5% + $0.50 |\n\nVerified uptime 99.95%.",
                  faqs: [{ question: "What is NovaPay?", answer: "Fast global B2B invoicing." }],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    const okRes = await generateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/articles/generate", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": user.apiKey },
        body: JSON.stringify({
          brandId: userBrand.id,
          writingMode: "managed_llm",
        }),
      })
    );
    okSpy.mockRestore();
    expect(okRes.status).toBe(201);
    const okJson = await okRes.json();
    expect(okJson.creditsCharged).toBe(2);
    expect(okJson.creditsBalanceAfter).toBe(1);
    expect(okJson.article.generationMode).toBe("llm");
    expect(dbMod.findUserById(user.id)!.creditsBalance).toBe(1);

    // 5. Insufficient balance (1 < 2) blocks with HTTP 402 without calling LLM
    const lowRes = await generateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/articles/generate", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": user.apiKey },
        body: JSON.stringify({
          brandId: userBrand.id,
          writingMode: "managed_llm",
        }),
      })
    );
    expect(lowRes.status).toBe(402);
    expect(marketMod.listCreditTransactions(user.id, 10).length).toBe(3); // -2, +2 refund, -2 success
  });
});
