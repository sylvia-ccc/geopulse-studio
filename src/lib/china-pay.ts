import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { decryptSecret, encryptSecret } from "./crypto-vault";
import { getDb, newId } from "./db";
import {
  processVerifiedPaymentEvent,
  type NormalizedPaymentEvent,
} from "./payment-webhooks";

export type ChinaPayMethod = "wechat" | "alipay";
export type ChinaPaySku = NormalizedPaymentEvent["sku"] | "dfy_geo_95";

export interface ChinaPaySkuSpec {
  sku: ChinaPaySku;
  nameZh: string;
  nameEn: string;
  descriptionZh: string;
  amountCny: number;
  fulfillmentKind: "credits" | "plan" | "dfy_service";
}

export const CHINA_PAY_SKU_CATALOG: Record<ChinaPaySku, ChinaPaySkuSpec> = {
  credits_10: {
    sku: "credits_10",
    nameZh: "¥7 首单体验包（5 篇 AI 写文或 1 篇高权收录 · 限 1 次）",
    nameEn: "$1 Starter Pack (5 AI Articles or 1 Live Indexed Page · 1x)",
    descriptionZh:
      "一次性 ¥7（不自动续费，到账 10 积分）：可直接 AI 精写 5 篇行业 GEO 文章（免配大模型 Key），或上线 1 篇永久公开高权专栏页（自动进 /llms.txt + JSON-LD + IndexNow）；叠加注册免费送的 6 积分 = 跑通「3 篇 AI 写文 + 1 篇收录上线」完整闭环！",
    amountCny: 7,
    fulfillmentKind: "credits",
  },
  credits_100: {
    sku: "credits_100",
    nameZh: "100 积分加油包",
    nameEn: "100 Publishing Credits",
    descriptionZh: "适用于行业大模型精写与多平台官方 API 持续分发",
    amountCny: 199,
    fulfillmentKind: "credits",
  },
  credits_300: {
    sku: "credits_300",
    nameZh: "300 积分超值包",
    nameEn: "300 Publishing Credits",
    descriptionZh: "高频内容团队与多品牌矩阵首选积分包",
    amountCny: 549,
    fulfillmentKind: "credits",
  },
  credits_1000: {
    sku: "credits_1000",
    nameZh: "1,000 积分机构包",
    nameEn: "1,000 Agency Credits",
    descriptionZh: "代运营与多客户服务机构大额优惠积分包",
    amountCny: 1699,
    fulfillmentKind: "credits",
  },
  pro_monthly: {
    sku: "pro_monthly",
    nameZh: "中小企业专业版 Pro（30 天 + 50 积分）",
    nameEn: "Pro Plan (30 days + 50 credits)",
    descriptionZh: "20 品牌档案、300 篇/月额度、10 个渠道与每月附赠 50 积分",
    amountCny: 299,
    fulfillmentKind: "plan",
  },
  enterprise_monthly: {
    sku: "enterprise_monthly",
    nameZh: "机构多品牌旗舰版（30 天 + 300 积分）",
    nameEn: "Agency Enterprise (30 days + 300 credits)",
    descriptionZh: "200 品牌白标报告、5000 篇/月额度与每月附赠 300 积分",
    amountCny: 1299,
    fulfillmentKind: "plan",
  },
  dfy_geo_95: {
    sku: "dfy_geo_95",
    nameZh: "官网 GEO 一次性代部署到 95+ 分",
    nameEn: "Done-For-You 95+ GEO Website Setup",
    descriptionZh: "代写规范 /llms.txt + JSON-LD + 指导上线 + 免费收录进 200+ 行业权威榜",
    amountCny: 499,
    fulfillmentKind: "dfy_service",
  },
};

export const VALID_CHINA_PAY_SKUS = Object.keys(CHINA_PAY_SKU_CATALOG) as ChinaPaySku[];

function ensureChinaPayTable() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS china_payment_orders (
      id TEXT PRIMARY KEY,
      order_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL DEFAULT '',
      buyer_email TEXT NOT NULL,
      sku TEXT NOT NULL,
      amount_cny INTEGER NOT NULL,
      method TEXT NOT NULL,
      payer_note TEXT NOT NULL DEFAULT '',
      trade_no_last4 TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      action_taken TEXT NOT NULL DEFAULT '',
      generated_code TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      reject_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_china_pay_orders_status ON china_payment_orders(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_china_pay_orders_email ON china_payment_orders(buyer_email, created_at DESC);
  `);
}

function getSiteVal(key: string): string {
  const row = getDb().prepare("SELECT value FROM site_settings WHERE key = ?").get(key);
  return row ? String(row.value) : "";
}

function setSiteVal(key: string, value: string) {
  getDb()
    .prepare(
      `INSERT INTO site_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value);
}

function maskSecretHint(value: string): string {
  const clean = value.trim();
  if (!clean) return "";
  if (clean.length <= 8) return `${clean.slice(0, 2)}****`;
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

function resolveQrDir(): string {
  const baseDataDir = process.env.GEOPULSE_DATA_DIR || path.join(process.cwd(), "data");
  return path.join(baseDataDir, "payment-qr");
}

const ALLOWED_QR_EXTENSIONS: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

/**
 * Verifies real image magic bytes (PNG / JPEG / WEBP) to prevent SVG XSS or polyglot uploads.
 */
export function detectSafeQrImageType(buf: Buffer): { ext: "png" | "jpg" | "webp"; mime: string } | null {
  if (!buf || buf.length < 16 || buf.length > 1_500_000) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export function saveChinaPayQrImage(method: ChinaPayMethod, buf: Buffer): { ok: true; mime: string } | { ok: false; error: string } {
  const detected = detectSafeQrImageType(buf);
  if (!detected) {
    return {
      ok: false,
      error: "仅支持 PNG / JPG / WEBP 格式的真实收款码图片（单张不超过 1.5MB，禁止 SVG/HTML）",
    };
  }
  const dir = resolveQrDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Remove any previous format for this method
  for (const ext of Object.keys(ALLOWED_QR_EXTENSIONS)) {
    const oldPath = path.join(dir, `${method}.${ext}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  const targetPath = path.join(dir, `${method}.${detected.ext}`);
  fs.writeFileSync(targetPath, buf, { mode: 0o600 });
  setSiteVal(`china_pay_${method}_qr_ext`, detected.ext);
  setSiteVal(`china_pay_${method}_qr_updated_at`, new Date().toISOString());
  if (getSiteVal("china_pay_enabled") === "") {
    setSiteVal("china_pay_enabled", "1");
  }
  return { ok: true, mime: detected.mime };
}

export function readChinaPayQrImage(method: ChinaPayMethod): { buffer: Buffer; mime: string } | null {
  const dir = resolveQrDir();
  const savedExt = getSiteVal(`china_pay_${method}_qr_ext`);
  const candidates = savedExt && ALLOWED_QR_EXTENSIONS[savedExt]
    ? [savedExt]
    : Object.keys(ALLOWED_QR_EXTENSIONS);
  for (const ext of candidates) {
    const p = path.join(dir, `${method}.${ext}`);
    if (fs.existsSync(p)) {
      return { buffer: fs.readFileSync(p), mime: ALLOWED_QR_EXTENSIONS[ext] };
    }
  }
  return null;
}

export function deleteChinaPayQrImage(method: ChinaPayMethod) {
  const dir = resolveQrDir();
  for (const ext of Object.keys(ALLOWED_QR_EXTENSIONS)) {
    const p = path.join(dir, `${method}.${ext}`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  setSiteVal(`china_pay_${method}_qr_ext`, "");
  setSiteVal(`china_pay_${method}_qr_updated_at`, "");
}

function getEncryptedOrEnv(envKey: string, settingKey: string): { value: string; fromEnv: boolean } {
  const envVal = (process.env[envKey] || "").trim();
  if (envVal) return { value: envVal, fromEnv: true };
  return { value: decryptSecret(getSiteVal(settingKey)), fromEnv: false };
}

export interface ChinaPayPublicConfig {
  enabled: boolean;
  wechatQrAvailable: boolean;
  alipayQrAvailable: boolean;
  wechatApiConfigured: boolean;
  alipayApiConfigured: boolean;
  payeeDisplayName: string;
  instructions: string;
  contactHint: string;
  wechatQrUpdatedAt: string;
  alipayQrUpdatedAt: string;
  skus: ChinaPaySkuSpec[];
}

export function getChinaPayPublicConfig(): ChinaPayPublicConfig {
  const enabled = getSiteVal("china_pay_enabled") === "1";
  const wechatQr = Boolean(readChinaPayQrImage("wechat"));
  const alipayQr = Boolean(readChinaPayQrImage("alipay"));
  const wxMchId = getEncryptedOrEnv("WECHAT_PAY_MCH_ID", "china_pay_wx_mch_id").value;
  const wxApiV3 = getEncryptedOrEnv("WECHAT_PAY_API_V3_KEY", "china_pay_wx_api_v3_key").value;
  const wxPriv = getEncryptedOrEnv("WECHAT_PAY_PRIVATE_KEY", "china_pay_wx_private_key").value;
  const aliAppId = getEncryptedOrEnv("ALIPAY_APP_ID", "china_pay_ali_app_id").value;
  const aliPriv = getEncryptedOrEnv("ALIPAY_PRIVATE_KEY", "china_pay_ali_private_key").value;

  return {
    enabled: enabled && (wechatQr || alipayQr),
    wechatQrAvailable: wechatQr,
    alipayQrAvailable: alipayQr,
    wechatApiConfigured: Boolean(wxMchId && wxApiV3 && wxPriv),
    alipayApiConfigured: Boolean(aliAppId && aliPriv),
    payeeDisplayName: getSiteVal("china_pay_payee_name") || "WorkAgent GEO 官方收款",
    instructions:
      getSiteVal("china_pay_instructions") ||
      "请使用微信或支付宝扫码支付对应金额，付款时在备注里填写您的账号邮箱或下方订单号，然后提交单号后 4 位等待秒级核销到账。",
    contactHint: getSiteVal("china_pay_contact_hint") || "",
    wechatQrUpdatedAt: getSiteVal("china_pay_wechat_qr_updated_at") || "",
    alipayQrUpdatedAt: getSiteVal("china_pay_alipay_qr_updated_at") || "",
    skus: VALID_CHINA_PAY_SKUS.map((k) => CHINA_PAY_SKU_CATALOG[k]),
  };
}

export interface ChinaPayAdminConfig {
  enabled: boolean;
  payeeDisplayName: string;
  instructions: string;
  contactHint: string;
  wechatQrAvailable: boolean;
  alipayQrAvailable: boolean;
  wechatQrUpdatedAt: string;
  alipayQrUpdatedAt: string;
  officialApi: {
    wechat: {
      configured: boolean;
      mchIdMasked: string;
      appIdMasked: string;
      serialNoMasked: string;
      apiV3KeyConfigured: boolean;
      privateKeyConfigured: boolean;
      envManaged: boolean;
    };
    alipay: {
      configured: boolean;
      appIdMasked: string;
      privateKeyConfigured: boolean;
      alipayPublicKeyConfigured: boolean;
      envManaged: boolean;
    };
  };
}

export function getChinaPayAdminConfig(): ChinaPayAdminConfig {
  const pub = getChinaPayPublicConfig();
  const wxMchId = getEncryptedOrEnv("WECHAT_PAY_MCH_ID", "china_pay_wx_mch_id");
  const wxAppId = getEncryptedOrEnv("WECHAT_PAY_APP_ID", "china_pay_wx_app_id");
  const wxSerial = getEncryptedOrEnv("WECHAT_PAY_SERIAL_NO", "china_pay_wx_serial_no");
  const wxApiV3 = getEncryptedOrEnv("WECHAT_PAY_API_V3_KEY", "china_pay_wx_api_v3_key");
  const wxPriv = getEncryptedOrEnv("WECHAT_PAY_PRIVATE_KEY", "china_pay_wx_private_key");

  const aliAppId = getEncryptedOrEnv("ALIPAY_APP_ID", "china_pay_ali_app_id");
  const aliPriv = getEncryptedOrEnv("ALIPAY_PRIVATE_KEY", "china_pay_ali_private_key");
  const aliPub = getEncryptedOrEnv("ALIPAY_PUBLIC_KEY", "china_pay_ali_public_key");

  return {
    enabled: getSiteVal("china_pay_enabled") === "1",
    payeeDisplayName: pub.payeeDisplayName,
    instructions: pub.instructions,
    contactHint: pub.contactHint,
    wechatQrAvailable: pub.wechatQrAvailable,
    alipayQrAvailable: pub.alipayQrAvailable,
    wechatQrUpdatedAt: pub.wechatQrUpdatedAt,
    alipayQrUpdatedAt: pub.alipayQrUpdatedAt,
    officialApi: {
      wechat: {
        configured: Boolean(wxMchId.value && wxApiV3.value && wxPriv.value),
        mchIdMasked: maskSecretHint(wxMchId.value),
        appIdMasked: maskSecretHint(wxAppId.value),
        serialNoMasked: maskSecretHint(wxSerial.value),
        apiV3KeyConfigured: Boolean(wxApiV3.value),
        privateKeyConfigured: Boolean(wxPriv.value),
        envManaged: wxMchId.fromEnv || wxApiV3.fromEnv || wxPriv.fromEnv,
      },
      alipay: {
        configured: Boolean(aliAppId.value && aliPriv.value),
        appIdMasked: maskSecretHint(aliAppId.value),
        privateKeyConfigured: Boolean(aliPriv.value),
        alipayPublicKeyConfigured: Boolean(aliPub.value),
        envManaged: aliAppId.fromEnv || aliPriv.fromEnv,
      },
    },
  };
}

export function updateChinaPayAdminConfig(input: {
  enabled?: boolean;
  payeeDisplayName?: string;
  instructions?: string;
  contactHint?: string;
  wechatMchId?: string;
  wechatAppId?: string;
  wechatSerialNo?: string;
  wechatApiV3Key?: string;
  wechatPrivateKey?: string;
  alipayAppId?: string;
  alipayPrivateKey?: string;
  alipayPublicKey?: string;
}): ChinaPayAdminConfig {
  if (typeof input.enabled === "boolean") {
    setSiteVal("china_pay_enabled", input.enabled ? "1" : "0");
  }
  if (typeof input.payeeDisplayName === "string") {
    setSiteVal("china_pay_payee_name", input.payeeDisplayName.trim().slice(0, 80));
  }
  if (typeof input.instructions === "string") {
    setSiteVal("china_pay_instructions", input.instructions.trim().slice(0, 500));
  }
  if (typeof input.contactHint === "string") {
    setSiteVal("china_pay_contact_hint", input.contactHint.trim().slice(0, 140));
  }
  // All merchant credentials are strictly encrypted via AES-256-GCM before hitting SQLite
  const encFields: Array<[string | undefined, string]> = [
    [input.wechatMchId, "china_pay_wx_mch_id"],
    [input.wechatAppId, "china_pay_wx_app_id"],
    [input.wechatSerialNo, "china_pay_wx_serial_no"],
    [input.wechatApiV3Key, "china_pay_wx_api_v3_key"],
    [input.wechatPrivateKey, "china_pay_wx_private_key"],
    [input.alipayAppId, "china_pay_ali_app_id"],
    [input.alipayPrivateKey, "china_pay_ali_private_key"],
    [input.alipayPublicKey, "china_pay_ali_public_key"],
  ];
  for (const [val, key] of encFields) {
    if (typeof val === "string" && val.trim()) {
      setSiteVal(key, encryptSecret(val.trim()));
    }
  }
  return getChinaPayAdminConfig();
}

export interface ChinaPayOrderRecord {
  id: string;
  orderCode: string;
  userId: string;
  buyerEmail: string;
  sku: ChinaPaySku;
  skuLabel: string;
  amountCny: number;
  method: ChinaPayMethod;
  payerNote: string;
  tradeNoLast4: string;
  status: "pending" | "confirmed" | "rejected";
  actionTaken: string;
  generatedCode: string;
  reviewedBy: string;
  rejectReason: string;
  createdAt: string;
  updatedAt: string;
}

function mapOrderRow(r: Record<string, unknown>): ChinaPayOrderRecord {
  const sku = String(r.sku) as ChinaPaySku;
  return {
    id: String(r.id),
    orderCode: String(r.order_code),
    userId: String(r.user_id || ""),
    buyerEmail: String(r.buyer_email),
    sku,
    skuLabel: CHINA_PAY_SKU_CATALOG[sku]?.nameZh || sku,
    amountCny: Number(r.amount_cny || 0),
    method: String(r.method) === "alipay" ? "alipay" : "wechat",
    payerNote: String(r.payer_note || ""),
    tradeNoLast4: String(r.trade_no_last4 || ""),
    status:
      r.status === "confirmed" || r.status === "rejected" ? r.status : "pending",
    actionTaken: String(r.action_taken || ""),
    generatedCode: String(r.generated_code || ""),
    reviewedBy: String(r.reviewed_by || ""),
    rejectReason: String(r.reject_reason || ""),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function createChinaPayOrder(input: {
  userId?: string;
  buyerEmail: string;
  sku: ChinaPaySku;
  method: ChinaPayMethod;
  payerNote?: string;
  tradeNoLast4?: string;
}): ChinaPayOrderRecord {
  ensureChinaPayTable();
  const spec = CHINA_PAY_SKU_CATALOG[input.sku];
  if (!spec) throw new Error("无效的商品套餐 SKU");

  const id = newId("cnord");
  const codeSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  const orderCode = `WAG-${codeSuffix}`;
  const now = new Date().toISOString();

  getDb()
    .prepare(
      `INSERT INTO china_payment_orders
        (id, order_code, user_id, buyer_email, sku, amount_cny, method, payer_note, trade_no_last4, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
    .run(
      id,
      orderCode,
      input.userId || "",
      input.buyerEmail.trim().toLowerCase(),
      input.sku,
      spec.amountCny,
      input.method,
      (input.payerNote || "").trim().slice(0, 140),
      (input.tradeNoLast4 || "").trim().slice(0, 24),
      now,
      now
    );

  const row = getDb().prepare("SELECT * FROM china_payment_orders WHERE id = ?").get(id);
  return mapOrderRow(row!);
}

export function listChinaPayOrders(params?: {
  userId?: string;
  buyerEmail?: string;
  limit?: number;
}): ChinaPayOrderRecord[] {
  ensureChinaPayTable();
  const limit = Math.max(1, Math.min(100, params?.limit ?? 50));
  if (params?.userId || params?.buyerEmail) {
    const rows = getDb()
      .prepare(
        `SELECT * FROM china_payment_orders
         WHERE (user_id != '' AND user_id = ?) OR lower(buyer_email) = lower(?)
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(params.userId || "__none__", params.buyerEmail || "__none__", limit);
    return rows.map(mapOrderRow);
  }
  const rows = getDb()
    .prepare("SELECT * FROM china_payment_orders ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT ?")
    .all(limit);
  return rows.map(mapOrderRow);
}

/**
 * Atomically and idempotently confirms a WeChat/Alipay order and fulfills credits/plan.
 * Reuses processVerifiedPaymentEvent so double-crediting is structurally impossible.
 */
export function confirmChinaPayOrder(
  orderId: string,
  adminUserId: string
): { ok: true; order: ChinaPayOrderRecord; duplicate?: boolean } | { ok: false; error: string } {
  ensureChinaPayTable();
  const db = getDb();
  const existingRow = db.prepare("SELECT * FROM china_payment_orders WHERE id = ?").get(orderId);
  if (!existingRow) return { ok: false, error: "订单不存在" };
  const existing = mapOrderRow(existingRow);

  if (existing.status === "confirmed") {
    return { ok: true, order: existing, duplicate: true };
  }
  if (existing.status === "rejected") {
    return { ok: false, error: "该订单已被驳回，不能重复确认" };
  }

  let actionTaken = "";
  let generatedCode = "";

  if (existing.sku === "dfy_geo_95") {
    actionTaken = `dfy_service_paid:${existing.buyerEmail}:¥${existing.amountCny}`;
  } else {
    const fulfillment = processVerifiedPaymentEvent({
      eventId: `cn_${existing.id}`,
      provider: "generic",
      buyerEmail: existing.buyerEmail,
      buyerUserId: existing.userId || undefined,
      sku: existing.sku,
    });
    actionTaken = fulfillment.actionTaken || "fulfilled";
    generatedCode = fulfillment.generatedCode || "";
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE china_payment_orders
     SET status = 'confirmed', action_taken = ?, generated_code = ?, reviewed_by = ?, updated_at = ?
     WHERE id = ? AND status = 'pending'`
  ).run(actionTaken, generatedCode, adminUserId, now, orderId);

  const updated = db.prepare("SELECT * FROM china_payment_orders WHERE id = ?").get(orderId);
  return { ok: true, order: mapOrderRow(updated!) };
}

export function rejectChinaPayOrder(
  orderId: string,
  adminUserId: string,
  reason: string
): { ok: true; order: ChinaPayOrderRecord } | { ok: false; error: string } {
  ensureChinaPayTable();
  const db = getDb();
  const existingRow = db.prepare("SELECT * FROM china_payment_orders WHERE id = ?").get(orderId);
  if (!existingRow) return { ok: false, error: "订单不存在" };
  const existing = mapOrderRow(existingRow);
  if (existing.status !== "pending") {
    return { ok: false, error: "仅待核销订单可驳回" };
  }
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE china_payment_orders
     SET status = 'rejected', reject_reason = ?, reviewed_by = ?, updated_at = ?
     WHERE id = ? AND status = 'pending'`
  ).run((reason || "未核对到对应收款记录").trim().slice(0, 200), adminUserId, now, orderId);
  const updated = db.prepare("SELECT * FROM china_payment_orders WHERE id = ?").get(orderId);
  return { ok: true, order: mapOrderRow(updated!) };
}
