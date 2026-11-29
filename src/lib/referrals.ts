import crypto from "node:crypto";
import { DEMO_EMAIL } from "./auth";
import { getDb, newId } from "./db";

export const REFERRER_BONUS_CREDITS = 20;
export const REFERRED_BONUS_CREDITS = 10;
export const MAX_REWARDED_REFERRALS_PER_MONTH = 10;

export interface UserReferralSummary {
  referralCode: string;
  referredCount: number;
  rewardedCreditsTotal: number;
  monthlyRewardedCount: number;
  monthlyCap: number;
}

export function deriveReferralCode(userId: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`geopulse-ref-v1:${userId}`)
    .digest("hex")
    .toUpperCase();
  return `GP${hash.slice(0, 6)}`;
}

export function ensureUserReferralCode(userId: string): string {
  const db = getDb();
  const row = db.prepare("SELECT referral_code FROM users WHERE id = ?").get(userId);
  const existing = row?.referral_code ? String(row.referral_code).trim() : "";
  if (existing) return existing;
  const code = deriveReferralCode(userId);
  db.prepare("UPDATE users SET referral_code = ? WHERE id = ? AND (referral_code IS NULL OR referral_code = '')").run(
    code,
    userId
  );
  return code;
}

export function getUserReferralSummary(userId: string): UserReferralSummary {
  const db = getDb();
  const referralCode = ensureUserReferralCode(userId);
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(bonus_credits_referrer), 0) AS credits
       FROM user_referrals WHERE referrer_user_id = ?`
    )
    .get(userId);
  const monthRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM user_referrals
       WHERE referrer_user_id = ? AND created_at LIKE ? AND bonus_credits_referrer > 0`
    )
    .get(userId, `${monthPrefix}%`);
  return {
    referralCode,
    referredCount: Number(totalRow?.cnt || 0),
    rewardedCreditsTotal: Number(totalRow?.credits || 0),
    monthlyRewardedCount: Number(monthRow?.cnt || 0),
    monthlyCap: MAX_REWARDED_REFERRALS_PER_MONTH,
  };
}

/**
 * Safely applies a referral bonus on new user registration with zero LLM token cost.
 * Guards against self-referral, demo account referral, duplicate redemption, and monthly abuse.
 */
export function applyReferralOnRegistration(params: {
  newUserId: string;
  newUserEmail: string;
  referralCode?: string | null;
}): { applied: boolean; bonusCreditsReferred: number; referrerUserId?: string } {
  const cleanCode = (params.referralCode || "").trim().toUpperCase();
  if (!cleanCode || !/^[A-Z0-9_-]{4,24}$/.test(cleanCode)) {
    return { applied: false, bonusCreditsReferred: 0 };
  }

  const db = getDb();
  // Ensure all existing users have a populated referral_code before lookup
  const missingUsers = db
    .prepare("SELECT id FROM users WHERE referral_code IS NULL OR referral_code = ''")
    .all();
  for (const row of missingUsers) {
    ensureUserReferralCode(String(row.id));
  }

  const referrer = db
    .prepare("SELECT id, email, credits_balance FROM users WHERE UPPER(referral_code) = ? LIMIT 1")
    .get(cleanCode);
  if (!referrer) return { applied: false, bonusCreditsReferred: 0 };

  const referrerId = String(referrer.id);
  const referrerEmail = String(referrer.email || "").toLowerCase();
  if (
    referrerId === params.newUserId ||
    referrerEmail === DEMO_EMAIL ||
    referrerEmail === params.newUserEmail.toLowerCase().trim()
  ) {
    return { applied: false, bonusCreditsReferred: 0 };
  }

  const monthPrefix = new Date().toISOString().slice(0, 7);
  const monthCount = Number(
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM user_referrals
         WHERE referrer_user_id = ? AND created_at LIKE ? AND bonus_credits_referrer > 0`
      )
      .get(referrerId, `${monthPrefix}%`)?.cnt || 0
  );
  const referrerBonus = monthCount < MAX_REWARDED_REFERRALS_PER_MONTH ? REFERRER_BONUS_CREDITS : 0;
  const referredBonus = REFERRED_BONUS_CREDITS;
  const now = new Date().toISOString();
  const refId = newId("ref");

  db.exec("SAVEPOINT apply_referral");
  try {
    db.prepare(
      `INSERT INTO user_referrals (
        id, referrer_user_id, referred_user_id, ref_code,
        bonus_credits_referrer, bonus_credits_referred, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(refId, referrerId, params.newUserId, cleanCode, referrerBonus, referredBonus, now);

    if (referrerBonus > 0) {
      db.prepare("UPDATE users SET credits_balance = credits_balance + ? WHERE id = ?").run(
        referrerBonus,
        referrerId
      );
      const refBal = Number(
        db.prepare("SELECT credits_balance FROM users WHERE id = ?").get(referrerId)?.credits_balance || 0
      );
      db.prepare(
        `INSERT INTO credit_transactions (id, user_id, delta, balance_after, reason, ref_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId("ctx"),
        referrerId,
        referrerBonus,
        refBal,
        "邀请新用户注册奖励积分（零 Token 裂变激励）",
        refId,
        now
      );
    }

    if (referredBonus > 0) {
      db.prepare("UPDATE users SET credits_balance = credits_balance + ? WHERE id = ?").run(
        referredBonus,
        params.newUserId
      );
      const newBal = Number(
        db.prepare("SELECT credits_balance FROM users WHERE id = ?").get(params.newUserId)
          ?.credits_balance || 0
      );
      db.prepare(
        `INSERT INTO credit_transactions (id, user_id, delta, balance_after, reason, ref_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId("ctx"),
        params.newUserId,
        referredBonus,
        newBal,
        "受邀注册新手加赠积分",
        refId,
        now
      );
    }

    db.exec("RELEASE SAVEPOINT apply_referral");
    return { applied: true, bonusCreditsReferred: referredBonus, referrerUserId: referrerId };
  } catch {
    db.exec("ROLLBACK TO SAVEPOINT apply_referral");
    db.exec("RELEASE SAVEPOINT apply_referral");
    return { applied: false, bonusCreditsReferred: 0 };
  }
}
