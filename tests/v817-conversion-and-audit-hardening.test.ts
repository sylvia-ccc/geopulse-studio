import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v817-"));
process.env.GEOPULSE_DATA_DIR = tmpDir;
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.SESSION_SECRET = "test-v817-conversion-hardening-secret-32-chars-minimum";

const VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

describe("v8.17.0 Conversion Leak & Public Audit Hardening", () => {
  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("normalizes messy real-world WeChat/mobile URLs while preserving strict SSRF protection", async () => {
    const { normalizeAuditUrlInput } = await import("@/lib/geo/audit-url");
    const { assertSafeExternalUrl } = await import("@/lib/ssrf");

    expect(normalizeAuditUrlInput("  www。lgcdz。com  ")).toEqual({
      url: "https://www.lgcdz.com/",
      explicitProtocol: false,
    });
    expect(normalizeAuditUrlInput("https：//www.telishow.com/about？ref=wx")).toEqual({
      url: "https://www.telishow.com/about?ref=wx",
      explicitProtocol: true,
    });
    expect(normalizeAuditUrlInput("我的官网是 www.abearglobal.com，帮测一下！")).toEqual({
      url: "https://www.abearglobal.com/",
      explicitProtocol: false,
    });
    expect(normalizeAuditUrlInput("\u200Bhttps: //example.com/")).toEqual({
      url: "https://example.com/",
      explicitProtocol: true,
    });
    expect(() => normalizeAuditUrlInput("   ")).toThrow();

    // SSRF guard must still block private/metadata addresses after normalization
    const localNorm = normalizeAuditUrlInput("http：//169.254.169.254/latest/meta-data");
    expect(() => assertSafeExternalUrl(localNorm.url)).toThrow(/SSRF|禁止/);
  });

  it("blocks Baiduspider/GPTBot crawlers from triggering /api/public/audit and falls back to HTTP for HTTPS-broken SME sites", async () => {
    const { POST: postPublicAudit } = await import("@/app/api/public/audit/route");
    const { getDb } = await import("@/lib/db");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      // Simulate Chinese SME factory website where HTTPS fails TLS but HTTP works
      if (url.startsWith("https://sme-factory.example.cn")) {
        throw new Error("TLS handshake failed");
      }
      if (url === "http://sme-factory.example.cn/") {
        return new Response(
          `<!doctype html><html><head><title>深圳精密智造官网</title><meta name="description" content="专业 PCBA 与工业智造代工厂"></head><body><h1>深圳精密智造</h1><p>${"工业自动化设备与精密加工服务。".repeat(30)}</p></body></html>`,
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // 1. Automated crawlers MUST receive 403 and NEVER fetch target or log public_audit
    for (const botUa of [
      "Mozilla/5.0 (compatible; Baiduspider-render/2.0; +http://www.baidu.com/search/spider.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    ]) {
      const botRes = await postPublicAudit(
        new NextRequest("https://geo.workagentpro.com/api/public/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json", "user-agent": botUa },
          body: JSON.stringify({ mode: "site", url: "https://canva.com", locale: "zh" }),
        })
      );
      expect(botRes.status).toBe(403);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      Number(
        getDb().prepare("SELECT COUNT(*) AS cnt FROM telemetry_events WHERE event_type = 'public_audit'").get()
          ?.cnt || 0
      )
    ).toBe(0);

    // 2. Real human browser pasting messy full-width URL for an HTTP-only SME site succeeds with 200!
    const humanRes = await postPublicAudit(
      new NextRequest("https://geo.workagentpro.com/api/public/audit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        body: JSON.stringify({
          mode: "site",
          url: "官网：sme-factory。example。cn，麻烦测下",
          locale: "zh",
        }),
      })
    );
    expect(humanRes.status).toBe(200);
    const humanData = await humanRes.json();
    expect(humanData.report.origin).toBe("http://sme-factory.example.cn");
    expect(humanData.report.overallScore).toBeGreaterThan(0);
  });

  it("supports ?download=1 attachment header on WeChat/Alipay QR endpoint for mobile album saving", async () => {
    const { saveChinaPayQrImage, updateChinaPayAdminConfig } = await import("@/lib/china-pay");
    const { GET: getQr } = await import("@/app/api/billing/china/qr/route");

    saveChinaPayQrImage("wechat", VALID_PNG);
    updateChinaPayAdminConfig({ enabled: true });

    const inlineRes = await getQr(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/qr?method=wechat")
    );
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers.get("content-disposition")).toBeNull();

    const dlRes = await getQr(
      new NextRequest("https://geo.workagentpro.com/api/billing/china/qr?method=wechat&download=1")
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-type")).toBe("image/png");
    expect(dlRes.headers.get("content-disposition")).toBe(
      'attachment; filename="workagent-geo-wechat-pay.png"'
    );
  });
});
