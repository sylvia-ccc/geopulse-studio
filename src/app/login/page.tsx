"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Gift, Loader2, Sparkles, Zap } from "lucide-react";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawLangParam = searchParams.get("lang");
  const initialLang: "en" | "zh" = rawLangParam === "en" ? "en" : "zh";
  const rawMode = searchParams.get("mode");
  const pendingSku = (searchParams.get("sku") || "").trim();
  const billingSuccess = searchParams.get("billing") === "success";
  const initialMode: "login" | "register" | "checkout" =
    rawMode === "checkout" || Boolean(pendingSku) || billingSuccess
      ? "checkout"
      : rawMode === "register"
        ? "register"
        : "login";
  const initialRef = (searchParams.get("ref") || "").trim().toUpperCase().slice(0, 24);
  const initialEmail = (searchParams.get("email") || "").trim().slice(0, 254);

  const [lang, setLang] = useState<"en" | "zh">(initialLang);
  const [mode, setMode] = useState<"login" | "register" | "checkout">(initialMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState(initialRef);
  const [showRefInput, setShowRefInput] = useState(Boolean(initialRef));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [magicBusy, setMagicBusy] = useState(false);
  const [magicSentMsg, setMagicSentMsg] = useState("");

  const isEn = lang === "en";

  const switchLang = (next: "en" | "zh") => {
    setLang(next);
    if (typeof document !== "undefined") {
      document.cookie = `geo_lang=${next}; path=/; max-age=31536000; samesite=lax`;
    }
  };

  useEffect(() => {
    if (rawLangParam === "en" || rawLangParam === "zh") {
      if (typeof document !== "undefined") {
        document.cookie = `geo_lang=${rawLangParam}; path=/; max-age=31536000; samesite=lax`;
      }
      return;
    }
    if (typeof document !== "undefined") {
      const m = document.cookie.match(/(?:^|;\s*)geo_lang=(en|zh)(?:;|$)/i);
      if (m?.[1]) {
        setLang(m[1].toLowerCase() === "en" ? "en" : "zh");
        return;
      }
    }
    if (typeof navigator !== "undefined") {
      const browserLang = (navigator.language || "").toLowerCase();
      if (browserLang && !browserLang.startsWith("zh")) {
        setLang("en");
      }
    }
  }, [rawLangParam]);

  const handleSendMagicLink = async () => {
    const clean = email.trim();
    if (!clean || !clean.includes("@")) {
      setError(
        isEn
          ? "Please enter the email address you used on Stripe Checkout first."
          : "请先输入您在 Stripe 付款时填写的邮箱地址。"
      );
      return;
    }
    setError("");
    setMagicSentMsg("");
    setMagicBusy(true);
    try {
      const res = await fetch("/api/auth/payment-signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: clean, locale: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (isEn ? "Request failed" : "发送失败"));
      setMagicSentMsg(
        data.message ||
          (isEn
            ? "1-click sign-in link sent! Please check your inbox."
            : "一键登录链接已发送，请查收您的邮箱。")
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? "Request failed" : "发送失败");
    } finally {
      setMagicBusy(false);
    }
  };

  useEffect(() => {
    if (searchParams.get("demo") === "1") router.replace(isEn ? "/?lang=en#free-audit" : "/#free-audit");
  }, [searchParams, router, isEn]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint =
        mode === "checkout"
          ? "/api/auth/checkout-auth"
          : mode === "login"
            ? "/api/auth/login"
            : "/api/auth/register";
      const payload = { email, password, referralCode: referralCode.trim() };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || (isEn ? "Request failed" : "操作失败"));

      // If coming from a Checkout button (not post-payment return), immediately launch Stripe Checkout bound to this account
      if (mode === "checkout" && pendingSku && !billingSuccess) {
        const chkRes = await fetch("/api/billing/stripe/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sku: pendingSku, locale: lang }),
        });
        const chkData = await chkRes.json();
        if (chkRes.ok && chkData.url) {
          window.location.href = String(chkData.url);
          return;
        }
        if (chkData.error) {
          setError(chkData.error);
          setLoading(false);
          return;
        }
      }

      const rawNext = (searchParams.get("next") || "").trim();
      const safeNext =
        rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.includes("://")
          ? rawNext
          : isEn
            ? "/app?lang=en"
            : "/app";
      router.push(safeNext);
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? "Request failed" : "请求失败");
      setLoading(false);
    }
  };

  return (
    <div lang={lang} className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-4 flex justify-end">
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-0.5 text-[11px] font-bold shadow-2xs">
            <button
              type="button"
              onClick={() => switchLang("en")}
              className={`rounded-full px-2.5 py-0.5 transition ${isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => switchLang("zh")}
              className={`rounded-full px-2.5 py-0.5 transition ${!isEn ? "bg-indigo-600 text-white" : "text-slate-600"}`}
            >
              中文
            </button>
          </div>
        </div>

        <div className="mb-8 text-center">
          <Link href={isEn ? "/?lang=en" : "/"} className="inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              WorkAgent GEO
            </span>
          </Link>
          <p className="mt-2 text-sm text-slate-600">
            {isEn
              ? "Open-source GEO technical audit, zero-token article studio & agency reporting workspace"
              : "中小企业、独立开发者与代理商 GEO 技术体检与零 Token 内容发布工作台"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          {/* P0: In register mode, show high-contrast +14 credits incentive instead of deflecting users back to /audit */}
          {mode === "register" ? (
            <div className="mb-5 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-indigo-50/70 px-4 py-3 text-xs leading-relaxed text-emerald-950">
              <div className="flex items-center gap-1.5 font-extrabold text-emerald-800">
                <Gift className="h-4 w-4 shrink-0 text-emerald-600" />
                {isEn
                  ? "10-Second Free Signup · Claim 14 Free Credits"
                  : "10 秒免费建号 · 立领 14 免费积分"}
              </div>
              <p className="mt-1 text-[11px] text-slate-700">
                {isEn
                  ? "6 instant signup credits + 8 welcome gift credits (1-click claim inside workspace) = draft 7 AI GEO articles & publish free to /llms.txt."
                  : "注册秒到 6 积分 + 进工作台一键领 +8 礼遇积分 = 免费精写 7 篇 AI 文章 + 永久上线 /llms.txt。"}
              </p>
            </div>
          ) : (
            <>
              <Link
                href={isEn ? "/audit?lang=en" : "/audit"}
                className="mb-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:from-indigo-700 hover:to-indigo-800"
              >
                <Zap className="h-4 w-4" />
                {isEn ? "Run Free 30s Website Audit (No Login)" : "免登录 30 秒免费体检官网 AI 收录分"}
              </Link>

              <div className="relative mb-5 flex items-center justify-center">
                <div className="w-full border-t border-slate-200" />
                <span className="absolute bg-white px-3 text-xs text-slate-400">
                  {isEn ? "Or sign in to your workspace" : "或使用账号登录"}
                </span>
              </div>
            </>
          )}

          {/* Mode Tabs */}
          <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-md py-2 transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {isEn ? "Sign in" : "账号登录"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setEmail("");
                setPassword("");
                setError("");
              }}
              className={`rounded-md py-2 transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {isEn ? "Create free account" : "注册免费工作区"}
            </button>
          </div>

          {mode === "checkout" && (
            <div className="mb-4 space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-relaxed text-emerald-900">
              {billingSuccess ? (
                <>
                  <p>
                    {isEn
                      ? "Payment succeeded! We automatically created your workspace account using your Stripe email & name, credited your purchase, and emailed your 1-click sign-in link + initial password."
                      : "您的 Stripe 付款已成功！系统已自动按付款邮箱与姓名创建账号并到账积分，同时已发送一键登录链接与初始密码到您的邮箱。"}
                  </p>
                  <button
                    type="button"
                    disabled={magicBusy}
                    onClick={() => void handleSendMagicLink()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {magicBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                    {isEn
                      ? "Email Me a 1-Click Sign-In Link →"
                      : "重发免密一键登录链接到付款邮箱 →"}
                  </button>
                  {magicSentMsg && (
                    <p className="font-semibold text-emerald-800">{magicSentMsg}</p>
                  )}
                </>
              ) : isEn ? (
                "Enter your email & password to bind your purchase: existing accounts sign in directly, and new emails are registered automatically before redirecting to Stripe Checkout."
              ) : (
                "绑定平台账号以接收积分：已注册邮箱将直接登录，未注册邮箱将自动为您创建账号，并直达 Stripe 收银台完成付款与自动到账。"
              )}
            </div>
          )}

          {mode === "register" && referralCode && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <Gift className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                {isEn
                  ? `Invite code ${referralCode} applied — you'll start with +10 bonus credits!`
                  : `已识别邀请码 ${referralCode} —— 注册即获 +10 额外新手积分！`}
              </span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isEn ? "Email address" : "邮箱地址"}
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isEn ? "Password" : "设置密码"}
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isEn ? "At least 6 characters" : "至少 6 位密码"}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {mode === "register" && (
              <div>
                {showRefInput ? (
                  <>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {isEn ? "Referral invite code (optional, +10 bonus credits)" : "好友邀请码（选填，双方各赠 +10 积分）"}
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      placeholder={isEn ? "e.g. GP12AB34" : "例如：GP12AB34"}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-xs uppercase outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowRefInput(true)}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    {isEn ? "+ Have a referral invite code? (+10 bonus credits)" : "+ 有好友邀请码？（选填，多领 +10 积分）"}
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:from-indigo-700 hover:to-emerald-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isEn
                ? mode === "checkout"
                  ? billingSuccess
                    ? "Sign in / Auto-create & Claim Credits"
                    : "Continue to Stripe Checkout"
                  : mode === "login"
                    ? "Sign in to workspace"
                    : "Create Free Account & Claim 14 Credits"
                : mode === "checkout"
                  ? billingSuccess
                    ? "登录 / 自动建号并领取积分"
                    : "确认账号（未注册自动建号）并去付款"
                  : mode === "login"
                    ? "登录工作台"
                    : "10 秒免费注册 · 立即领 14 积分"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            {isEn
              ? "Free workspace includes 14 starter credits, 0-token drafts, /llms.txt hosting & BYOK support."
              : "免费工作台含 14 新手积分、0-Token 结构化生文、永久 /llms.txt 托管与自备 Key 零加价。"}
          </p>
          {mode === "register" && (
            <div className="mt-3 text-center">
              <Link
                href={isEn ? "/audit?lang=en" : "/audit"}
                className="text-[11px] font-medium text-slate-400 underline underline-offset-4 hover:text-indigo-600"
              >
                {isEn ? "Or run a quick 30s website check without an account →" : "只想先看看分数？免注册 30 秒体检官网 →"}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
