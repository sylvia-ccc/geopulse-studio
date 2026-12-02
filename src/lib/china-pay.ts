import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { decryptSecret, encryptSecret } from "./crypto-vault";
import { findUserByEmail, findUserById, getDb, newId } from "./db";
import { sendTransactionalEmail } from "./outreach";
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
      proof_image_ext TEXT NOT NULL DEFAULT '',
      admin_notified_at TEXT NOT NULL DEFAULT '',
      buyer_notified_at TEXT NOT NULL DEFAULT '',
      buyer_notify_error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_china_pay_orders_status ON china_payment_orders(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_china_pay_orders_email ON china_payment_orders(buyer_email, created_at DESC);
  `);

  // Safe idempotent column migration for existing SQLite databases
  const cols = new Set(
    (
      db.prepare("PRAGMA table_info(china_payment_orders)").all() as Array<{ name?: string }>
    ).map((c) => String(c.name || ""))
  );
  const additions: Array<[string, string]> = [
    ["proof_image_ext", "TEXT NOT NULL DEFAULT ''"],
    ["admin_notified_at", "TEXT NOT NULL DEFAULT ''"],
    ["buyer_notified_at", "TEXT NOT NULL DEFAULT ''"],
    ["buyer_notify_error", "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, def] of additions) {
    if (!cols.has(col)) {
      db.exec(`ALTER TABLE china_payment_orders ADD COLUMN ${col} ${def}`);
    }
  }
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

function resolveProofDir(): string {
  const baseDataDir = process.env.GEOPULSE_DATA_DIR || path.join(process.cwd(), "data");
  return path.join(baseDataDir, "payment-proofs");
}

/**
 * Stores a buyer's optional WeChat/Alipay transfer screenshot privately (chmod 600, max 3MB).
 * Strictly validates real PNG/JPEG/WEBP magic bytes (blocks SVG/HTML XSS).
 */
export function saveChinaPayProofImage(
  orderId: string,
  buf: Buffer
): { ok: true; ext: "png" | "jpg" | "webp" } | { ok: false; error: string } {
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(orderId)) {
    return { ok: false, error: "无效订单 ID" };
  }
  if (!buf || buf.length < 16 || buf.length > 3_000_000) {
    return { ok: false, error: "付款截图仅支持 PNG / JPG / WEBP，且不超过 3MB" };
  }
  let detected: { ext: "png" | "jpg" | "webp"; mime: string } | null = null;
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
    detected = { ext: "png", mime: "image/png" };
  } else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    detected = { ext: "jpg", mime: "image/jpeg" };
  } else if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    detected = { ext: "webp", mime: "image/webp" };
  }
  if (!detected) {
    return { ok: false, error: "付款截图格式非法，仅支持真实 PNG / JPG / WEBP 图片" };
  }
  const dir = resolveProofDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const targetPath = path.join(dir, `${orderId}.${detected.ext}`);
  fs.writeFileSync(targetPath, buf, { mode: 0o600 });
  ensureChinaPayTable();
  getDb()
    .prepare("UPDATE china_payment_orders SET proof_image_ext = ?, updated_at = ? WHERE id = ?")
    .run(detected.ext, new Date().toISOString(), orderId);
  return { ok: true, ext: detected.ext };
}

export function readChinaPayProofImage(orderId: string): { buffer: Buffer; mime: string } | null {
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(orderId)) return null;
  ensureChinaPayTable();
  const row = getDb()
    .prepare("SELECT proof_image_ext FROM china_payment_orders WHERE id = ?")
    .get(orderId) as { proof_image_ext?: string } | undefined;
  const ext = String(row?.proof_image_ext || "");
  if (!ext || !ALLOWED_QR_EXTENSIONS[ext]) return null;
  const targetPath = path.join(resolveProofDir(), `${orderId}.${ext}`);
  if (!fs.existsSync(targetPath)) return null;
  return { buffer: fs.readFileSync(targetPath), mime: ALLOWED_QR_EXTENSIONS[ext] };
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
  buyerHasAccount: boolean;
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
  hasProofImage: boolean;
  adminNotifiedAt: string;
  buyerNotifiedAt: string;
  buyerNotifyError: string;
  createdAt: string;
  updatedAt: string;
}

function mapOrderRow(r: Record<string, unknown>): ChinaPayOrderRecord {
  const sku = String(r.sku) as ChinaPaySku;
  const userId = String(r.user_id || "");
  const buyerEmail = String(r.buyer_email);
  const matchedUser =
    (userId ? findUserById(userId) : null) || findUserByEmail(buyerEmail);
  return {
    id: String(r.id),
    orderCode: String(r.order_code),
    userId,
    buyerEmail,
    buyerHasAccount: Boolean(matchedUser),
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
    hasProofImage: Boolean(String(r.proof_image_ext || "").trim()),
    adminNotifiedAt: String(r.admin_notified_at || ""),
    buyerNotifiedAt: String(r.buyer_notified_at || ""),
    buyerNotifyError: String(r.buyer_notify_error || ""),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function getChinaPayPendingSummary(): { count: number; totalAmountCny: number } {
  ensureChinaPayTable();
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_cny), 0) AS total_cny FROM china_payment_orders WHERE status = 'pending'"
    )
    .get() as { cnt?: number; total_cny?: number } | undefined;
  return {
    count: Number(row?.cnt || 0),
    totalAmountCny: Number(row?.total_cny || 0),
  };
}

export function countPendingChinaPayOrdersByEmail(buyerEmail: string): number {
  ensureChinaPayTable();
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) AS cnt FROM china_payment_orders WHERE status = 'pending' AND lower(buyer_email) = lower(?)"
    )
    .get(buyerEmail.trim()) as { cnt?: number } | undefined;
  return Number(row?.cnt || 0);
}

export function getChinaPayOrderById(orderId: string): ChinaPayOrderRecord | null {
  ensureChinaPayTable();
  const row = getDb().prepare("SELECT * FROM china_payment_orders WHERE id = ?").get(orderId);
  return row ? mapOrderRow(row) : null;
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

function resolveAdminAlertEmail(): string {
  const hint = getSiteVal("china_pay_contact_hint").trim();
  const hintMatch = hint.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (hintMatch?.[0]) return hintMatch[0];
  const envAdmin = (process.env.ADMIN_EMAIL || "").trim();
  if (envAdmin && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(envAdmin)) return envAdmin;
  const adminRow = getDb()
    .prepare(
      "SELECT email FROM users WHERE role = 'admin' AND email != 'demo@geopulse.ai' ORDER BY is_super_admin DESC, created_at ASC LIMIT 1"
    )
    .get() as { email?: string } | undefined;
  if (adminRow?.email) return String(adminRow.email);
  return "Sylviacccyu@gmail.com";
}

/**
 * Immediately alerts the administrator by email whenever a buyer submits a WeChat/Alipay payment claim.
 * Note: At this stage NO credits or redemption codes have been issued; admin must verify real receipt first.
 */
export async function notifyAdminNewChinaPayOrder(params: {
  order: ChinaPayOrderRecord;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; adminEmail: string; error?: string }> {
  const { order, baseUrl, fetchImpl } = params;
  const adminEmail = resolveAdminAlertEmail();
  const cleanBase = baseUrl.replace(/\/$/, "");
  const methodZh = order.method === "wechat" ? "微信支付" : "支付宝";
  const accountHint = order.buyerHasAccount
    ? "已注册账号（您核实点确认后，系统将直接为该账户充入积分/套餐并邮件通知买家）"
    : "尚未注册账号（您核实点确认后，系统将自动生成一次性专属激活码并邮件发给买家）";

  const subject = `【待核销收款】新收到 ¥${order.amountCny} ${methodZh} 付款申报（对账单号 ${order.orderCode}）`;
  const text = [
    `管理员你好，前台收到一笔新的 ${methodZh} 扫码付款核验申请（当前为待核对状态，尚未发放任何积分或激活码）：`,
    ``,
    `- 对账单号：${order.orderCode}`,
    `- 应付金额：¥${order.amountCny}（${order.skuLabel}）`,
    `- 付款渠道：${methodZh}`,
    `- 买家邮箱：${order.buyerEmail}`,
    `- 账号状态：${accountHint}`,
    `- 提交凭证（单号后位/昵称）：${order.tradeNoLast4 || "未填写"}`,
    `- 付款截图：${order.hasProofImage ? "已上传（可在后台查看原图核对）" : "未上传"}`,
    order.payerNote ? `- 买家备注：${order.payerNote}` : "",
    ``,
    `请先在手机「${methodZh}」收款账单中核实是否确实收到 ¥${order.amountCny}，确认实收后再前往后台放行：`,
    `${cleanBase}/admin?subtab=billing`,
    ``,
    `⚠️ 如未在手机查到对应收款，请直接在后台点击「未收到款 · 驳回」。`,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await sendTransactionalEmail({
    to: adminEmail,
    subject,
    text,
    replyTo: order.buyerEmail,
    idempotencyKey: `cnpay_admin_${order.id}`,
    fetchImpl,
  });

  if (res.ok) {
    ensureChinaPayTable();
    getDb()
      .prepare("UPDATE china_payment_orders SET admin_notified_at = ? WHERE id = ?")
      .run(new Date().toISOString(), order.id);
    return { ok: true, adminEmail };
  }
  return { ok: false, adminEmail, error: res.error };
}

/**
 * Emails the buyer ONLY AFTER admin has verified real WeChat/Alipay receipt and confirmed the order.
 */
export async function notifyBuyerChinaPayConfirmed(params: {
  order: ChinaPayOrderRecord;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; error?: string }> {
  const { order, baseUrl, fetchImpl } = params;
  const cleanBase = baseUrl.replace(/\/$/, "");
  const methodZh = order.method === "wechat" ? "微信支付" : "支付宝";
  const contactEmail = resolveAdminAlertEmail();

  let subject = `【WorkAgent GEO 到账通知】您的 ¥${order.amountCny} 付款已核实并开通成功`;
  let detailLines: string[] = [];

  if (order.sku === "dfy_geo_95") {
    subject = `【WorkAgent GEO 官网代部署确认】已核实您的 ¥${order.amountCny} 付款`;
    detailLines = [
      `我们已核实收到您的 ¥${order.amountCny}（${methodZh}，对账单号 ${order.orderCode}）官网 GEO 一次性代部署费用。`,
      order.payerNote
        ? `我们已记录您提交的备注/官网信息：${order.payerNote}`
        : `请直接回复本邮件（${contactEmail}）告知您要改造的官网网址，我们将在 48 小时内为您书面交付 95+ 分完整修复方案与验收报告。`,
    ];
  } else if (order.generatedCode) {
    subject = `【WorkAgent GEO 专属激活码】您的 ¥${order.amountCny} 付款已核实，请查收激活码`;
    detailLines = [
      `我们已核实收到您的 ¥${order.amountCny}（${methodZh}，对账单号 ${order.orderCode}），购买项目：${order.skuLabel}。`,
      `由于该邮箱尚未注册账户，系统已为您生成一次性专属激活码：`,
      ``,
      `👉 专属激活码：${order.generatedCode}`,
      ``,
      `使用方法：`,
      `1. 打开注册/登录页：${cleanBase}/login?mode=register&email=${encodeURIComponent(order.buyerEmail)}`,
      `2. 登录后在「工作台 → 账号与套餐 / 全平台高权分发」粘贴上方激活码即可立即到账。`,
    ];
  } else {
    detailLines = [
      `我们已核实收到您的 ¥${order.amountCny}（${methodZh}，对账单号 ${order.orderCode}），购买项目：${order.skuLabel}。`,
      `对应积分/套餐权益已直接充入您的 WorkAgent GEO 账户（${order.buyerEmail}），无需手动输码，立即登录即可使用：`,
      `${cleanBase}/app`,
    ];
  }

  const text = [
    `您好，`,
    ``,
    ...detailLines,
    ``,
    `如有任何问题，直接回复本邮件联系 ${contactEmail} 即可。`,
    `WorkAgent GEO 团队`,
  ].join("\n");

  const res = await sendTransactionalEmail({
    to: order.buyerEmail,
    subject,
    text,
    replyTo: contactEmail,
    idempotencyKey: `cnpay_buyer_ok_${order.id}`,
    fetchImpl,
  });

  ensureChinaPayTable();
  if (res.ok) {
    getDb()
      .prepare("UPDATE china_payment_orders SET buyer_notified_at = ?, buyer_notify_error = '' WHERE id = ?")
      .run(new Date().toISOString(), order.id);
    return { ok: true };
  }
  getDb()
    .prepare("UPDATE china_payment_orders SET buyer_notify_error = ? WHERE id = ?")
    .run(res.error.slice(0, 220), order.id);
  return { ok: false, error: res.error };
}

export async function notifyBuyerChinaPayRejected(params: {
  order: ChinaPayOrderRecord;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; error?: string }> {
  const { order, fetchImpl } = params;
  const contactEmail = resolveAdminAlertEmail();
  const methodZh = order.method === "wechat" ? "微信支付" : "支付宝";
  const subject = `【WorkAgent GEO 核对提醒】对账单号 ${order.orderCode} 暂未查到对应收款`;
  const text = [
    `您好，`,
    ``,
    `管理员在核对您的 ${methodZh} 付款申报（对账单号 ${order.orderCode}，金额 ¥${order.amountCny}）时，暂未在收款账单中查到对应入账记录，因此该订单已驳回（未发放积分/激活码）。`,
    `驳回说明：${order.rejectReason || "未核对到对应金额收款记录"}`,
    ``,
    `如果您确实已完成付款，请直接回复本邮件（${contactEmail}）附上微信/支付宝完整支付账单截图，我们核实后将立即为您补发充值。`,
    ``,
    `WorkAgent GEO 团队`,
  ].join("\n");

  const res = await sendTransactionalEmail({
    to: order.buyerEmail,
    subject,
    text,
    replyTo: contactEmail,
    idempotencyKey: `cnpay_buyer_rej_${order.id}`,
    fetchImpl,
  });
  ensureChinaPayTable();
  if (res.ok) {
    getDb()
      .prepare("UPDATE china_payment_orders SET buyer_notified_at = ?, buyer_notify_error = '' WHERE id = ?")
      .run(new Date().toISOString(), order.id);
    return { ok: true };
  }
  getDb()
    .prepare("UPDATE china_payment_orders SET buyer_notify_error = ? WHERE id = ?")
    .run(res.error.slice(0, 220), order.id);
  return { ok: false, error: res.error };
}
