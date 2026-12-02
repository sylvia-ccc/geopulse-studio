import { DEMO_EMAIL } from "./auth";
import { createRedemptionCodes, findUserById, getDb } from "./db";
import { listCreditTransactions } from "./marketplace";
import { getEmailSuppressionReason, sendTransactionalEmail } from "./outreach";
import type { CreditTransaction, PlanTier, UserRole } from "@/types/geo";

export type MemberActivationStageKey =
  | "no_brand"
  | "no_article"
  | "draft_only"
  | "published_no_dist"
  | "activated";

export interface MemberActivationInfo {
  stageKey: MemberActivationStageKey;
  stageLabel: string;
  stageTone: "amber" | "indigo" | "sky" | "emerald";
  stuckDiagnosis: string;
  nextBestAction: string;
}

export interface MemberGiftRecord {
  sent: boolean;
  code: string;
  codeStatus: string;
  creditsAmount: number;
  sentAt: string;
  redeemedAt: string | null;
  error: string;
}

export interface MemberOpsSnapshot {
  user: {
    id: string;
    email: string;
    name: string;
    company: string;
    role: UserRole;
    plan: PlanTier;
    planExpiresAt: string | null;
    creditsBalance: number;
    createdAt: string;
  };
  activation: MemberActivationInfo;
  welcomeGift: MemberGiftRecord;
  brands: Array<{
    id: string;
    name: string;
    companyName: string;
    category: string;
    websiteUrl: string;
    oneLiner: string;
    createdAt: string;
  }>;
  articles: Array<{
    id: string;
    brandId: string;
    title: string;
    slug: string;
    status: "draft" | "published";
    geoScore: number;
    generationMode: string;
    targetKeyword: string;
    directAnswerCapsule: string;
    markdownPreview: string;
    views: number;
    createdAt: string;
    publishedAt: string | null;
  }>;
  orders: Array<{
    id: string;
    platformName: string;
    platformType: string;
    status: string;
    creditsCharged: number;
    publishedUrl: string;
    createdAt: string;
  }>;
  transactions: CreditTransaction[];
}

let giftTableReady = false;

export function ensureMemberGiftTable(): void {
  if (giftTableReady) return;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS member_gift_emails (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL DEFAULT '',
      code TEXT NOT NULL DEFAULT '',
      credits_amount INTEGER NOT NULL DEFAULT 8,
      sent_at TEXT NOT NULL DEFAULT '',
      error TEXT NOT NULL DEFAULT ''
    );
  `);
  giftTableReady = true;
}

export function computeMemberActivationStage(stats: {
  brandsCount: number;
  articlesCount: number;
  publishedArticlesCount: number;
  ordersCount: number;
  plan: PlanTier;
}): MemberActivationInfo {
  if (stats.plan !== "free" || stats.ordersCount > 0) {
    return {
      stageKey: "activated",
      stageLabel: "已激活 · 外发/付费",
      stageTone: "emerald",
      stuckDiagnosis: "已跑通品牌建模、生成与外发/付费闭环，属于高价值活跃用户。",
      nextBestAction: "可关注其外链收录成效，择机跟进 Pro 月卡或官网代部署。",
    };
  }
  if (stats.brandsCount === 0) {
    return {
      stageKey: "no_brand",
      stageLabel: "卡在建档 · 未建品牌",
      stageTone: "amber",
      stuckDiagnosis: "已完成注册，但尚未创建第一个品牌档案，还未进入核心体验。",
      nextBestAction: "发送 +8 积分专属码邮件，引导点击链接直达工作台并 30 秒建档。",
    };
  }
  if (stats.articlesCount === 0) {
    return {
      stageKey: "no_article",
      stageLabel: "卡在写文 · 未生首文",
      stageTone: "amber",
      stuckDiagnosis: "已建好品牌档案，但尚未生成第一篇 GEO 权重文章。",
      nextBestAction: "发送 +8 积分礼遇，提示可用 2 积分/篇托管大模型直接精写首篇高分文章。",
    };
  }
  if (stats.publishedArticlesCount === 0) {
    return {
      stageKey: "draft_only",
      stageLabel: "卡在上线 · 仅留草稿",
      stageTone: "indigo",
      stuckDiagnosis: "已生成文章但全部停留在草稿状态，AI 爬虫暂无法抓取，未感受到收录反馈。",
      nextBestAction: "提醒站内专栏发布 0 积分免费进 /llms.txt，并附 +8 积分码用于外链首单体验。",
    };
  }
  return {
    stageKey: "published_no_dist",
    stageLabel: "已上线专栏 · 未外发",
    stageTone: "sky",
    stuckDiagnosis: "已发布主站专栏页，尚未尝试高权第三方平台分发。",
    nextBestAction: "赠送 +8 积分码帮其凑齐多平台分发积分，激发复购粘性。",
  };
}

export function getMemberGiftRecord(userId: string): MemberGiftRecord {
  ensureMemberGiftTable();
  const db = getDb();
  const noteKey = `welcome_gift_8c:${userId}`;
  const mailRow = db
    .prepare("SELECT * FROM member_gift_emails WHERE user_id = ?")
    .get(userId) as
    | { code?: string; credits_amount?: number; sent_at?: string; error?: string }
    | undefined;
  const codeRow = db
    .prepare("SELECT code, status, credits_amount, redeemed_at FROM redemption_codes WHERE note = ? ORDER BY created_at DESC LIMIT 1")
    .get(noteKey) as
    | { code?: string; status?: string; credits_amount?: number; redeemed_at?: string | null }
    | undefined;

  return {
    sent: Boolean(mailRow?.sent_at),
    code: String(codeRow?.code || mailRow?.code || ""),
    codeStatus: String(codeRow?.status || ""),
    creditsAmount: Number(codeRow?.credits_amount || mailRow?.credits_amount || 8),
    sentAt: String(mailRow?.sent_at || ""),
    redeemedAt: codeRow?.redeemed_at ? String(codeRow.redeemed_at) : null,
    error: String(mailRow?.error || ""),
  };
}

export function getMemberOpsSnapshotForAdmin(userId: string): MemberOpsSnapshot | null {
  const user = findUserById(userId);
  if (!user) return null;

  const db = getDb();
  const brands = db
    .prepare(
      `SELECT id, name, company_name, category, website_url, one_liner, created_at
       FROM brands WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`
    )
    .all(userId)
    .map((r) => ({
      id: String(r.id),
      name: String(r.name || ""),
      companyName: String(r.company_name || ""),
      category: String(r.category || ""),
      websiteUrl: String(r.website_url || ""),
      oneLiner: String(r.one_liner || ""),
      createdAt: String(r.created_at || ""),
    }));

  const articles = db
    .prepare(
      `SELECT id, brand_id, title, slug, status, geo_score, generation_mode, target_keyword,
              direct_answer_capsule, markdown_content, views, created_at, published_at
       FROM articles WHERE user_id = ? ORDER BY updated_at DESC LIMIT 40`
    )
    .all(userId)
    .map((r) => ({
      id: String(r.id),
      brandId: String(r.brand_id || ""),
      title: String(r.title || ""),
      slug: String(r.slug || ""),
      status: (r.status === "published" ? "published" : "draft") as "draft" | "published",
      geoScore: Number(r.geo_score || 0),
      generationMode: String(r.generation_mode || "builtin"),
      targetKeyword: String(r.target_keyword || ""),
      directAnswerCapsule: String(r.direct_answer_capsule || ""),
      markdownPreview: String(r.markdown_content || "").slice(0, 1200),
      views: Number(r.views || 0),
      createdAt: String(r.created_at || ""),
      publishedAt: r.published_at ? String(r.published_at) : null,
    }));

  const orders = db
    .prepare(
      `SELECT id, platform_name, platform_type, status, credits_charged, published_url, created_at
       FROM distribution_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`
    )
    .all(userId)
    .map((r) => ({
      id: String(r.id),
      platformName: String(r.platform_name || ""),
      platformType: String(r.platform_type || ""),
      status: String(r.status || ""),
      creditsCharged: Number(r.credits_charged || 0),
      publishedUrl: String(r.published_url || ""),
      createdAt: String(r.created_at || ""),
    }));

  const publishedArticlesCount = articles.filter((a) => a.status === "published").length;
  const activation = computeMemberActivationStage({
    brandsCount: brands.length,
    articlesCount: articles.length,
    publishedArticlesCount,
    ordersCount: orders.length,
    plan: user.plan,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      company: user.company,
      role: user.role,
      plan: user.plan,
      planExpiresAt: user.planExpiresAt,
      creditsBalance: user.creditsBalance,
      createdAt: user.createdAt,
    },
    activation,
    welcomeGift: getMemberGiftRecord(user.id),
    brands,
    articles,
    orders,
    transactions: listCreditTransactions(user.id, 25),
  };
}

/**
 * Mints (or reuses) a single idempotent +8 credit welcome/retention redemption code for a member.
 */
export function ensureMemberWelcomeGiftCode(
  userId: string,
  creditsAmount = 8
): { code: string; created: boolean; status: string } {
  const db = getDb();
  const noteKey = `welcome_gift_8c:${userId}`;
  const existing = db
    .prepare("SELECT code, status FROM redemption_codes WHERE note = ? ORDER BY created_at DESC LIMIT 1")
    .get(noteKey) as { code?: string; status?: string } | undefined;

  if (existing?.code) {
    return { code: String(existing.code), created: false, status: String(existing.status || "active") };
  }

  const [minted] = createRedemptionCodes({
    codeType: "credits",
    creditsAmount,
    count: 1,
    note: noteKey,
  });
  return { code: minted.code, created: true, status: minted.status };
}

export function buildMemberGiftRedeemUrl(baseUrl: string, code: string, email?: string): string {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const params = new URLSearchParams({
    tab: "marketplace",
    redeem: code,
  });
  if (email) params.set("email", email);
  return `${cleanBase}/app?${params.toString()}`;
}

export async function sendMemberWelcomeGiftEmail(params: {
  userId: string;
  baseUrl: string;
  creditsAmount?: number;
  forceResend?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  ok: boolean;
  skipped?: boolean;
  code: string;
  redeemUrl: string;
  email: string;
  error?: string;
}> {
  ensureMemberGiftTable();
  const creditsAmount = Math.max(1, Math.min(100, Math.round(params.creditsAmount ?? 8)));
  const user = findUserById(params.userId);
  if (!user) {
    return { ok: false, code: "", redeemUrl: "", email: "", error: "用户不存在" };
  }
  const cleanEmail = user.email.trim().toLowerCase();
  if (user.role === "admin" || cleanEmail === DEMO_EMAIL) {
    return {
      ok: false,
      skipped: true,
      code: "",
      redeemUrl: "",
      email: cleanEmail,
      error: "管理员或演示账号不发送会员礼遇邮件",
    };
  }
  const suppressedReason = getEmailSuppressionReason(cleanEmail);
  if (suppressedReason) {
    return {
      ok: false,
      skipped: true,
      code: "",
      redeemUrl: "",
      email: cleanEmail,
      error: `邮箱已在退订/抑制名单中（${suppressedReason}）`,
    };
  }

  const existingGift = getMemberGiftRecord(user.id);
  const { code } = ensureMemberWelcomeGiftCode(user.id, creditsAmount);
  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const redeemUrl = buildMemberGiftRedeemUrl(cleanBase, code, cleanEmail);

  if (existingGift.sent && !params.forceResend) {
    return {
      ok: true,
      skipped: true,
      code,
      redeemUrl,
      email: cleanEmail,
    };
  }

  const displayName = user.name?.trim() || "朋友";
  const subject = `【WorkAgent GEO 专属礼遇】送您 +${creditsAmount} 积分兑换码，点击直达工作台兑换`;
  const text = [
    `${displayName}，您好！`,
    ``,
    `感谢注册 WorkAgent GEO（AI 搜索收录与多平台 GEO 增长工作台）。为了帮您更顺畅地跑出第一批被 DeepSeek、豆包、ChatGPT 与 Perplexity 收录的高权重页面，我们为您准备了一枚专属 +${creditsAmount} 积分兑换码：`,
    ``,
    `🎁 专属 +${creditsAmount} 积分兑换码：${code}`,
    ``,
    `👉 点击下方链接，直达官网工作台兑换页（已自动帮您填好兑换码，登录后一键领取）：`,
    `${redeemUrl}`,
    ``,
    `💡 到账后推荐马上体验的 3 个动作：`,
    `1. 在「GEO 权重文章撰写」中，直接勾选「平台托管大模型精写」（仅 2 积分/篇，免配 API Key），一键精写行业对比/评测文；`,
    `2. 写完点击「发布到公开 GEO 专栏」——0 积分免费生成公开 SSR 页面并自动写入 /llms.txt 与 /sitemap.xml 供 AI 爬虫抓取；`,
    `3. 前往「全平台高权分发」，用您的积分一键同步至博客园、DEV.to、GitHub Pages、Telegraph 等全球高权社区。`,
    ``,
    `🌐 WorkAgent GEO 官网首页：${cleanBase}`,
    `如有任何使用问题或需要协助，直接回复本邮件联系 Sylviacccyu@gmail.com 即可。`,
    ``,
    `祝品牌早日霸榜 AI 推荐位！`,
    `WorkAgent GEO 团队`,
  ].join("\n");

  const res = await sendTransactionalEmail({
    to: cleanEmail,
    subject,
    text,
    replyTo: "Sylviacccyu@gmail.com",
    idempotencyKey: params.forceResend
      ? `member_gift_${user.id}_${Date.now()}`
      : `member_gift_${user.id}`,
    fetchImpl: params.fetchImpl,
  });

  const db = getDb();
  const now = new Date().toISOString();
  if (res.ok) {
    db.prepare(
      `INSERT INTO member_gift_emails (user_id, email, code, credits_amount, sent_at, error)
       VALUES (?, ?, ?, ?, ?, '')
       ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, code = excluded.code, credits_amount = excluded.credits_amount, sent_at = excluded.sent_at, error = ''`
    ).run(user.id, cleanEmail, code, creditsAmount, now);
    return { ok: true, code, redeemUrl, email: cleanEmail };
  }

  db.prepare(
    `INSERT INTO member_gift_emails (user_id, email, code, credits_amount, sent_at, error)
     VALUES (?, ?, ?, ?, '', ?)
     ON CONFLICT(user_id) DO UPDATE SET code = excluded.code, error = excluded.error`
  ).run(user.id, cleanEmail, code, creditsAmount, res.error.slice(0, 220));
  return { ok: false, code, redeemUrl, email: cleanEmail, error: res.error };
}
