import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v816-chinapay-"));
process.env.GEOPULSE_DATA_DIR = tmpDir;
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.SESSION_SECRET = "test-v816-china-pay-verification-secret-32-chars-minimum";
process.env.APP_URL = "https://geo.workagentpro.com";

const VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

interface CapturedEmail {
  to: string[];
  subject: string;
  text: string;
  html?: string;
}

describe("v8.16.0 China Pay Strict Receipt Verification, Proof Isolation & Email Alerts", () => {
  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("never grants credits or valid redemption codes on buyer submit, rejects WAG-* tracking code at /api/billing/redeem, and enforces proof + screenshot RBAC + pending cap", async () => {
    const { createUser, findUserById, getDb } = await import("@/lib/db");
    const { signSessionToken, SESSION_COOKIE_NAME } = await import("@/lib/auth");
    const { saveChinaPayQrImage, updateChinaPayAdminConfig } = await import("@/lib/china-pay");
    const { updateOutreachEmailConfig } = await import("@/lib/outreach");
    const { POST: postOrder, PATCH: reviewOrder } = await import(
      "@/app/api/billing/china/orders/route"
    );
    const { GET: getProof } = await import("@/app/api/billing/china/proof/route");
    const { POST: postRedeem } = await import("@/app/api/billing/redeem/route");
    const { GET: getAdminOverview } = await import("@/app/api/admin/overview/route");

    const capturedEmails: CapturedEmail[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.resend.com/emails")) {
        const payload = JSON.parse(String(init?.body || "{}")) as CapturedEmail;
        capturedEmails.push(payload);
        return new Response(JSON.stringify({ id: `re_mock_${capturedEmails.length}` }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    updateOutreachEmailConfig({
      provider: "resend",
      fromName: "WorkAgent GEO",
      fromEmail: "noreply@workagentpro.com",
      replyTo: "Sylviacccyu@gmail.com",
      apiKey: "re_test_mock_key_123456",
    });

    const admin = createUser({
      email: "owner-v816@workagentpro.com",
      name: "Owner",
      password: "Password123!",
    });
    getDb()
      .prepare("UPDATE users SET role = 'admin', is_super_admin = 1 WHERE id = ?")
      .run(admin.id);

    const buyer = createUser({
      email: "registered-buyer@example.com",
      name: "Registered Buyer",
      password: "Password123!",
    });
    const initialCredits = findUserById(buyer.id)!.creditsBalance;

    saveChinaPayQrImage("wechat", VALID_PNG);
    updateChinaPayAdminConfig({
      enabled: true,
      contactHint: "Sylviacccyu@gmail.com",
    });

    const buyerCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(buyer.id)}`;
    const adminCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(admin.id)}`;

    // 1. Missing or 1-char tradeNoLast4 must be rejected with 400
    const missingProofRes = await postOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: buyerCookie },
        body: JSON.stringify({
          sku: "credits_10",
          method: "wechat",
          buyerEmail: buyer.email,
          tradeNoLast4: "1",
        }),
      })
    );
    expect(missingProofRes.status).toBe(400);

    // 2. Malicious SVG payment proof screenshot must be rejected with 400
    const badForm = new FormData();
    badForm.append("sku", "credits_10");
    badForm.append("method", "wechat");
    badForm.append("buyerEmail", buyer.email);
    badForm.append("tradeNoLast4", "2927");
    badForm.append(
      "proof",
      new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], "xss.svg", {
        type: "image/svg+xml",
      })
    );
    const badUploadRes = await postOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "POST",
        headers: { cookie: buyerCookie },
        body: badForm,
      })
    );
    expect(badUploadRes.status).toBe(400);

    // 3. Valid multipart submission with PNG screenshot creates a strictly PENDING order
    const okForm = new FormData();
    okForm.append("sku", "credits_10");
    okForm.append("method", "wechat");
    okForm.append("buyerEmail", buyer.email);
    okForm.append("tradeNoLast4", "2927");
    okForm.append("payerNote", "实测 7 元体验包");
    okForm.append("proof", new File([VALID_PNG], "receipt.png", { type: "image/png" }));

    const createRes = await postOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "POST",
        headers: { cookie: buyerCookie },
        body: okForm,
      })
    );
    expect(createRes.status).toBe(201);
    const createJson = await createRes.json();
    const pendingOrder = createJson.order;

    expect(pendingOrder.status).toBe("pending");
    expect(pendingOrder.orderCode).toMatch(/^WAG-[A-F0-9]{6}$/);
    expect(pendingOrder.generatedCode).toBe("");
    expect(pendingOrder.actionTaken).toBe("");
    expect(pendingOrder.hasProofImage).toBe(true);
    expect(pendingOrder.buyerHasAccount).toBe(true);
    expect(createJson.adminNotified).toBe(true);

    // CRITICAL INVARIANT: ZERO credits granted and ZERO redemption codes minted on buyer submit!
    expect(findUserById(buyer.id)!.creditsBalance).toBe(initialCredits);
    expect(findUserById(buyer.id)!.plan).toBe("free");
    const codesBeforeConfirm = Number(
      getDb().prepare("SELECT COUNT(*) AS cnt FROM redemption_codes").get()?.cnt || 0
    );
    expect(codesBeforeConfirm).toBe(0);

    // Attempting to redeem the WAG-XXXXXX tracking number MUST fail with 400!
    const fakeRedeemRes = await postRedeem(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: buyerCookie },
        body: JSON.stringify({ code: pendingOrder.orderCode }),
      })
    );
    expect(fakeRedeemRes.status).toBe(400);
    expect(findUserById(buyer.id)!.creditsBalance).toBe(initialCredits);

    // Admin received instant verification email alert
    expect(capturedEmails.length).toBe(1);
    expect(capturedEmails[0].to).toContain("sylviacccyu@gmail.com");
    expect(capturedEmails[0].subject).toContain("¥7");
    expect(capturedEmails[0].subject).toContain(pendingOrder.orderCode);
    expect(capturedEmails[0].text).toContain("2927");
    expect(capturedEmails[0].text).toContain("/admin?subtab=billing");
    expect(capturedEmails[0].text).toContain("尚未发放任何积分或激活码");

    // Payment proof screenshot is strictly admin-only
    const anonProofRes = await getProof(
      new NextRequest(
        `https://geo.workagentpro.com/api/billing/china/proof?orderId=${encodeURIComponent(pendingOrder.id)}`
      )
    );
    expect(anonProofRes.status).toBe(403);

    const buyerProofRes = await getProof(
      new NextRequest(
        `https://geo.workagentpro.com/api/billing/china/proof?orderId=${encodeURIComponent(pendingOrder.id)}`,
        { headers: { cookie: buyerCookie } }
      )
    );
    expect(buyerProofRes.status).toBe(403);

    const adminProofRes = await getProof(
      new NextRequest(
        `https://geo.workagentpro.com/api/billing/china/proof?orderId=${encodeURIComponent(pendingOrder.id)}`,
        { headers: { cookie: adminCookie } }
      )
    );
    expect(adminProofRes.status).toBe(200);
    expect(adminProofRes.headers.get("content-type")).toBe("image/png");
    expect(adminProofRes.headers.get("x-content-type-options")).toBe("nosniff");
    const returnedPng = Buffer.from(await adminProofRes.arrayBuffer());
    expect(returnedPng.equals(VALID_PNG)).toBe(true);

    // Admin overview surfaces pendingChinaPay alert count and total CNY
    const ovRes = await getAdminOverview(
      new NextRequest("https://geo.workagentpro.com/api/admin/overview", {
        headers: { cookie: adminCookie },
      })
    );
    expect(ovRes.status).toBe(200);
    const ovJson = await ovRes.json();
    expect(ovJson.pendingChinaPay).toEqual({ count: 1, totalAmountCny: 7 });

    // Anti-spam cap: 2nd pending order allowed, 3rd concurrent pending order blocked with 429
    const secondRes = await postOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: buyerCookie },
        body: JSON.stringify({
          sku: "credits_10",
          method: "wechat",
          buyerEmail: buyer.email,
          tradeNoLast4: "3344",
        }),
      })
    );
    expect(secondRes.status).toBe(201);
    const secondOrder = (await secondRes.json()).order;

    const thirdSpamRes = await postOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: buyerCookie },
        body: JSON.stringify({
          sku: "credits_10",
          method: "wechat",
          buyerEmail: buyer.email,
          tradeNoLast4: "5566",
        }),
      })
    );
    expect(thirdSpamRes.status).toBe(429);

    // 4. Admin rejects the 2nd fake/duplicate order -> 0 credits added + polite rejection email sent
    const rejectRes = await reviewOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          orderId: secondOrder.id,
          action: "reject",
          reason: "未在微信收款账单查到 3344 对应入账",
        }),
      })
    );
    expect(rejectRes.status).toBe(200);
    const rejectJson = await rejectRes.json();
    expect(rejectJson.order.status).toBe("rejected");
    expect(rejectJson.buyerNotified).toBe(true);
    expect(findUserById(buyer.id)!.creditsBalance).toBe(initialCredits);
    const rejectMail = capturedEmails[capturedEmails.length - 1];
    expect(rejectMail.to).toContain(buyer.email);
    expect(rejectMail.text).toContain("未在微信收款账单查到 3344 对应入账");

    // 5. Admin verifies & confirms the 1st order -> registered buyer credited +10 directly & confirmation email sent
    const confirmRes = await reviewOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ orderId: pendingOrder.id, action: "confirm" }),
      })
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = await confirmRes.json();
    expect(confirmJson.order.status).toBe("confirmed");
    expect(confirmJson.order.generatedCode).toBe("");
    expect(confirmJson.buyerNotified).toBe(true);
    expect(findUserById(buyer.id)!.creditsBalance).toBe(initialCredits + 10);

    const confirmMail = capturedEmails[capturedEmails.length - 1];
    expect(confirmMail.to).toContain(buyer.email);
    expect(confirmMail.subject).toContain("到账通知");
    expect(confirmMail.text).toContain("直接充入");

    // 6. Unregistered buyer flow: zero code before confirm; ONLY after admin confirm is GP-* minted and emailed
    const guestEmail = "unregistered-guest@company.cn";
    const guestCreateRes = await postOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: "credits_10",
          method: "wechat",
          buyerEmail: guestEmail,
          tradeNoLast4: "7788",
        }),
      })
    );
    expect(guestCreateRes.status).toBe(201);
    const guestOrder = (await guestCreateRes.json()).order;
    expect(guestOrder.buyerHasAccount).toBe(false);
    expect(guestOrder.generatedCode).toBe("");
    expect(
      Number(getDb().prepare("SELECT COUNT(*) AS cnt FROM redemption_codes").get()?.cnt || 0)
    ).toBe(0);

    // Admin verifies real receipt and confirms -> mints GP-* code and emails it to guestEmail
    const guestConfirmRes = await reviewOrder(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ orderId: guestOrder.id, action: "confirm" }),
      })
    );
    expect(guestConfirmRes.status).toBe(200);
    const guestConfirmJson = await guestConfirmRes.json();
    const mintedCode: string = guestConfirmJson.order.generatedCode;
    expect(mintedCode).toMatch(/^GP-/);
    expect(guestConfirmJson.buyerNotified).toBe(true);

    const guestMail = capturedEmails[capturedEmails.length - 1];
    expect(guestMail.to).toContain(guestEmail);
    expect(guestMail.subject).toContain("专属激活码");
    expect(guestMail.text).toContain(mintedCode);

    // Guest registers later and redeems the minted code once (and second redeem must fail!)
    const guestUser = createUser({
      email: guestEmail,
      name: "Guest Later",
      password: "Password123!",
    });
    const guestInitCredits = findUserById(guestUser.id)!.creditsBalance;
    const guestCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(guestUser.id)}`;

    const redeemOk = await postRedeem(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: guestCookie },
        body: JSON.stringify({ code: mintedCode }),
      })
    );
    expect(redeemOk.status).toBe(200);
    expect(findUserById(guestUser.id)!.creditsBalance).toBe(guestInitCredits + 10);

    const redeemAgain = await postRedeem(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: guestCookie },
        body: JSON.stringify({ code: mintedCode }),
      })
    );
    expect(redeemAgain.status).toBe(400);
  });
});
