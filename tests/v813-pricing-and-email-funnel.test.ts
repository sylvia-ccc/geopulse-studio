import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v813-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v813.sqlite");
process.env.SESSION_SECRET = "v813-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v813@geopulse.test";

const dbMod = await import("@/lib/db");
const mktMod = await import("@/lib/marketplace");

describe("v8.13.0 High-Authority Channel Repricing & Async Email Contact Defaults", () => {
  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`DELETE FROM platform_accounts;`);
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("reprices underpriced high-authority auto_api channels to scarcity-aligned floors without lowering premium prices", () => {
    const wechat = mktMod.createPlatformAccount({
      name: "微信公众号企业号",
      platformType: "wechat_official",
      deliveryMode: "auto_api",
      region: "CN",
      handleOrDomain: "wx_official",
      authorityBadge: "企业认证",
      description: "Official WeChat",
      creditCost: 5,
    });
    const cnblogs = mktMod.createPlatformAccount({
      name: "博客园技术源",
      platformType: "cnblogs",
      deliveryMode: "auto_api",
      region: "CN",
      handleOrDomain: "cnblogs.com/test",
      authorityBadge: "DA 82",
      description: "Cnblogs",
      creditCost: 5,
    });
    const qiita = mktMod.createPlatformAccount({
      name: "Qiita JP",
      platformType: "qiita",
      deliveryMode: "auto_api",
      region: "Japan",
      handleOrDomain: "qiita.com/test",
      authorityBadge: "DA 90",
      description: "Qiita",
      creditCost: 25,
    });
    const premiumDevto = mktMod.createPlatformAccount({
      name: "Premium DEV.to",
      platformType: "devto",
      deliveryMode: "auto_api",
      region: "US / EU",
      handleOrDomain: "dev.to/test",
      authorityBadge: "DA 85",
      description: "Custom higher price",
      creditCost: 60,
    });

    const changed = mktMod.repriceUnderpricedAuthorityChannels();
    expect(changed.find((c) => c.id === wechat.id)?.newCost).toBe(45);
    expect(changed.find((c) => c.id === cnblogs.id)?.newCost).toBe(25);
    expect(changed.find((c) => c.id === qiita.id)?.newCost).toBe(35);
    // Custom higher price must NOT be lowered
    expect(changed.find((c) => c.id === premiumDevto.id)).toBeUndefined();
    expect(mktMod.getPlatformAccountWithSecret(premiumDevto.id)?.creditCost).toBe(60);

    // Idempotent second run produces 0 changes
    expect(mktMod.repriceUnderpricedAuthorityChannels()).toHaveLength(0);
  });

  it("defaults commercial contact copy to async email Sylviacccyu@gmail.com without 1v1 chat wording", () => {
    const cfg = dbMod.getCommercialSiteSettings();
    expect(cfg.contactWechatOrEmail).toContain("Sylviacccyu@gmail.com");
    expect(cfg.contactWechatOrEmail).toContain("纯邮件异步");
  });
});
