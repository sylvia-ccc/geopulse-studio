import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-chinapay-"));
process.env.GEOPULSE_DATA_DIR = tmpDir;
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.SESSION_SECRET = "test-china-pay-vault-secret-32-chars-minimum-123456";

// Minimal valid 1x1 PNG bytes (magic bytes + IHDR + IDAT + IEND)
const VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

describe("v8.2.0 China Pay (WeChat & Alipay) Security, Encrypted Vault & Order Fulfillment", () => {
  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("blocks SVG/HTML uploads and only stores verified PNG/JPG/WEBP QR files outside Git", async () => {
    const { detectSafeQrImageType, saveChinaPayQrImage, readChinaPayQrImage, deleteChinaPayQrImage } =
      await import("@/lib/china-pay");

    const svgAttack = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(detectSafeQrImageType(svgAttack)).toBeNull();
    const badRes = saveChinaPayQrImage("wechat", svgAttack);
    expect(badRes.ok).toBe(false);

    const okRes = saveChinaPayQrImage("wechat", VALID_PNG);
    expect(okRes.ok).toBe(true);
    const readBack = readChinaPayQrImage("wechat");
    expect(readBack?.mime).toBe("image/png");
    expect(readBack?.buffer.equals(VALID_PNG)).toBe(true);

    // Ensure stored strictly inside GEOPULSE_DATA_DIR/payment-qr, never inside repo public/
    expect(fs.existsSync(path.join(tmpDir, "payment-qr", "wechat.png"))).toBe(true);
    deleteChinaPayQrImage("wechat");
    expect(readChinaPayQrImage("wechat")).toBeNull();
  });

  it("encrypts WeChat V3 & Alipay API keys with AES-256-GCM and never leaks plaintext in public or admin responses", async () => {
    const { updateChinaPayAdminConfig, getChinaPayAdminConfig, getChinaPayPublicConfig } =
      await import("@/lib/china-pay");
    const { getDb } = await import("@/lib/db");

    const rawWxKey = "wx_apiv3_super_secret_key_99887766";
    const rawAliPriv = "-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYw\n-----END PRIVATE KEY-----";

    updateChinaPayAdminConfig({
      enabled: true,
      payeeDisplayName: "WorkAgent GEO 测试收款",
      wechatMchId: "1600123456",
      wechatApiV3Key: rawWxKey,
      wechatPrivateKey: rawAliPriv,
      alipayAppId: "2021001234567890",
      alipayPrivateKey: rawAliPriv,
    });

    // Verify raw SQLite value is AES-256-GCM ciphertext (enc:v1:...)
    const dbRow = getDb()
      .prepare("SELECT value FROM site_settings WHERE key = ?")
      .get("china_pay_wx_api_v3_key");
    expect(String(dbRow?.value || "")).toMatch(/^enc:v1:/);
    expect(String(dbRow?.value || "")).not.toContain(rawWxKey);

    // Verify neither admin nor public JSON ever contains plaintext secrets
    const adminJson = JSON.stringify(getChinaPayAdminConfig());
    const publicJson = JSON.stringify(getChinaPayPublicConfig());
    expect(adminJson).not.toContain(rawWxKey);
    expect(adminJson).not.toContain("MIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYw");
    expect(publicJson).not.toContain("1600123456");
    expect(publicJson).not.toContain("2021001234567890");
    expect(getChinaPayAdminConfig().officialApi.wechat.configured).toBe(true);
    expect(getChinaPayAdminConfig().officialApi.alipay.configured).toBe(true);
  });

  it("enforces admin RBAC and idempotently fulfills user credits on order confirmation without double-crediting", async () => {
    const { createUser, findUserById, getDb } = await import("@/lib/db");
    const { signSessionToken, SESSION_COOKIE_NAME } = await import("@/lib/auth");
    const { saveChinaPayQrImage, updateChinaPayAdminConfig } = await import("@/lib/china-pay");
    const { POST: postOrder, PATCH: reviewOrder } = await import(
      "@/app/api/billing/china/orders/route"
    );

    const admin = createUser({
      email: "owner-chinapay@workagentpro.com",
      name: "Owner",
      password: "Password123!",
    });
    getDb()
      .prepare("UPDATE users SET role = 'admin', is_super_admin = 1 WHERE id = ?")
      .run(admin.id);

    const buyer = createUser({
      email: "buyer-cn@example.com",
      name: "Buyer CN",
      password: "Password123!",
    });

    const initialCredits = findUserById(buyer.id)?.creditsBalance ?? 0;
    saveChinaPayQrImage("wechat", VALID_PNG);
    updateChinaPayAdminConfig({ enabled: true });

    // Buyer creates a WeChat Pay order for credits_100
    const buyerCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(buyer.id)}`;
    const createReq = new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: buyerCookie },
      body: JSON.stringify({
        sku: "credits_100",
        method: "wechat",
        buyerEmail: buyer.email,
        tradeNoLast4: "8899",
        payerNote: "测试扫码",
      }),
    });
    const createRes = await postOrder(createReq);
    expect(createRes.status).toBe(201);
    const { order } = await createRes.json();
    expect(order.orderCode).toMatch(/^WAG-[A-F0-9]{6}$/);
    expect(order.amountCny).toBe(199);

    // Non-admin buyer CANNOT confirm their own order
    const hackRes = await reviewOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: buyerCookie },
        body: JSON.stringify({ orderId: order.id, action: "confirm" }),
      })
    );
    expect(hackRes.status).toBe(403);

    // Admin confirms order -> +100 credits credited automatically
    const adminCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(admin.id)}`;
    const confirmRes1 = await reviewOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ orderId: order.id, action: "confirm" }),
      })
    );
    expect(confirmRes1.status).toBe(200);
    expect(findUserById(buyer.id)?.creditsBalance).toBe(initialCredits + 100);

    // Second confirmation must be strictly idempotent (zero double credit!)
    const confirmRes2 = await reviewOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ orderId: order.id, action: "confirm" }),
      })
    );
    expect(confirmRes2.status).toBe(200);
    const confirmData2 = await confirmRes2.json();
    expect(confirmData2.duplicate).toBe(true);
    expect(findUserById(buyer.id)?.creditsBalance).toBe(initialCredits + 100);
  });
});
