import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUser, findUserByEmail, findUserById } from "@/lib/db";
import {
  DEMO_EMAIL,
  getSessionSecret,
  sanitizeUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { applyReferralOnRegistration, ensureUserReferralCode } from "@/lib/referrals";
import { claimPendingPaymentCodesForUser } from "@/lib/payment-webhooks";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getBaseUrl } from "@/lib/api-auth";
import { ensureMemberWelcomeGiftCode, sendMemberWelcomeGiftEmail } from "@/lib/member-ops";

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.org",
  "sharklasers.com",
  "10minutemail.com",
  "10minutemail.net",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "trashmail.com",
  "dispostable.com",
  "maildrop.cc",
  "getnada.com",
  "mohmal.com",
  "fakeinbox.com",
  "throwawaymail.com",
  "linshiyouxiang.net",
  "bccto.me",
]);

const registerSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址"),
  password: z.string().min(6, "密码至少需要 6 位字符"),
  name: z.string().trim().max(50).optional().default(""),
  company: z.string().trim().max(80).optional().default(""),
  referralCode: z.string().trim().max(32).optional().default(""),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数格式有误" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (email === DEMO_EMAIL || email === process.env.ADMIN_EMAIL?.trim().toLowerCase()) {
      return NextResponse.json({ error: "此邮箱不可用于公开注册" }, { status: 403 });
    }
    const emailDomain = email.split("@")[1] || "";
    if (DISPOSABLE_EMAIL_DOMAINS.has(emailDomain)) {
      return NextResponse.json(
        { error: "请使用常用个人或企业邮箱注册（暂不支持一次性临时邮箱）" },
        { status: 400 }
      );
    }
    if (process.env.NODE_ENV !== "test") {
      const ip = getClientIp(req.headers);
      const rl = checkRateLimit({
        key: `auth-register-ip:${ip}`,
        limit: 3,
        windowMs: 24 * 60 * 60_000,
      });
      if (!rl.allowed) {
        return NextResponse.json(
          { error: "当前网络今日注册账号数已达上限（3 个/天），请明日再试或直接登录已有账号" },
          { status: 429 }
        );
      }
    }
    // Validate deployment configuration before creating an account.
    getSessionSecret();

    const existing = findUserByEmail(parsed.data.email);
    if (existing) {
      return NextResponse.json({ error: "该邮箱已注册，请直接登录" }, { status: 409 });
    }

    const derivedName =
      parsed.data.name.trim() ||
      email
        .split("@")[0]
        .replace(/[._-]+/g, " ")
        .trim()
        .slice(0, 40) ||
      "用户";

    const user = createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      name: derivedName,
      company: parsed.data.company,
      plan: "free",
    });

    ensureUserReferralCode(user.id);
    const referralResult = applyReferralOnRegistration({
      newUserId: user.id,
      newUserEmail: user.email,
      referralCode: parsed.data.referralCode,
    });
    const claimedPurchases = claimPendingPaymentCodesForUser(user.id, user.email);
    const refreshedUser = findUserById(user.id) || user;

    // Synchronously mint idempotent +8 credit welcome gift so /app can offer 1-click claim immediately,
    // and send the welcome email asynchronously in non-test environments.
    ensureMemberWelcomeGiftCode(refreshedUser.id, 8);
    if (process.env.NODE_ENV !== "test") {
      void sendMemberWelcomeGiftEmail({
        userId: refreshedUser.id,
        baseUrl: getBaseUrl(req),
        creditsAmount: 8,
      }).catch(() => {});
    }

    const token = signSessionToken(refreshedUser.id);
    const res = NextResponse.json(
      {
        user: sanitizeUser(refreshedUser),
        referralApplied: referralResult.applied,
        bonusCredits: referralResult.bonusCreditsReferred,
        claimedPurchases,
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "注册失败" },
      { status: 500 }
    );
  }
}
