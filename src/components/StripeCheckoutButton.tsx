"use client";

import { useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import type { StripeSku } from "@/lib/stripe";

interface Props {
  sku: StripeSku;
  label: string;
  locale?: "en" | "zh";
  prefilledEmail?: string;
  className?: string;
  onError?: (msg: string) => void;
}

export function StripeCheckoutButton({
  sku,
  label,
  locale = "zh",
  prefilledEmail,
  className = "",
  onError,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const handleCheckout = async () => {
    setBusy(true);
    setErrMsg("");
    try {
      const cleanEmail = (prefilledEmail || "").trim();
      const res = await fetch("/api/billing/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku,
          locale,
          ...(cleanEmail ? { email: cleanEmail } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 401 && typeof data.loginUrl === "string" && data.loginUrl.startsWith("/")) {
        window.location.href = data.loginUrl;
        return;
      }
      if (!res.ok || !data.url) {
        throw new Error(
          data.error ||
            (locale === "en" ? "Unable to open Stripe Checkout" : "无法创建 Stripe 支付会话")
        );
      }
      window.location.href = String(data.url);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : locale === "en"
            ? "Unable to start checkout"
            : "发起支付失败";
      setErrMsg(msg);
      if (onError) onError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full">
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleCheckout()}
        className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-center text-sm font-bold transition disabled:opacity-60 ${className}`}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <CreditCard className="h-4 w-4" />
        )}
        {busy ? (locale === "en" ? "Redirecting to Stripe..." : "正在跳转 Stripe 收银台...") : label}
      </button>
      {errMsg && !onError && (
        <p role="alert" className="mt-1.5 text-center text-[11px] font-medium text-rose-600">
          {errMsg}
        </p>
      )}
    </div>
  );
}
