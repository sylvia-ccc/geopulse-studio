"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, QrCode, X } from "lucide-react";
import type {
  ChinaPayMethod,
  ChinaPayPublicConfig,
  ChinaPaySku,
} from "@/lib/china-pay";

interface Props {
  defaultSku?: ChinaPaySku;
  defaultEmail?: string;
  label?: string;
  className?: string;
  onSuccess?: (orderCode: string) => void;
}

export function ChinaPayCheckoutButton({
  defaultSku = "credits_10",
  defaultEmail = "",
  label = "微信 / 支付宝扫码购买",
  className = "",
  onSuccess,
}: Props) {
  const [config, setConfig] = useState<ChinaPayPublicConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [sku, setSku] = useState<ChinaPaySku>(defaultSku);
  const [method, setMethod] = useState<ChinaPayMethod>("wechat");
  const [buyerEmail, setBuyerEmail] = useState(defaultEmail);
  const [tradeNoLast4, setTradeNoLast4] = useState("");
  const [payerNote, setPayerNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedCode, setSubmittedCode] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/billing/china/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d?.config) return;
        const cfg: ChinaPayPublicConfig = d.config;
        setConfig(cfg);
        if (!cfg.wechatQrAvailable && cfg.alipayQrAvailable) {
          setMethod("alipay");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!config?.enabled) {
    return null;
  }

  const activeSku = config.skus.find((s) => s.sku === sku) || config.skus[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/billing/china/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku,
          method,
          buyerEmail: buyerEmail.trim(),
          tradeNoLast4: tradeNoLast4.trim(),
          payerNote: payerNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "订单提交失败");
      const code = data.order?.orderCode || "";
      setSubmittedCode(code);
      onSuccess?.(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSku(defaultSku);
          setError("");
          setSubmittedCode("");
          setOpen(true);
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 ${className}`}
      >
        <QrCode className="h-3.5 w-3.5" />
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <QrCode className="h-5 w-5 text-emerald-600" />
              微信 / 支付宝扫码购买
            </div>
            <p className="mt-1 text-xs text-slate-500">{config.payeeDisplayName}</p>

            {submittedCode ? (
              <div className="mt-5 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
                <div className="text-sm font-bold text-emerald-900">付款凭证已提交，等待管理员快速核销</div>
                <div className="rounded-lg bg-white px-3 py-2 font-mono text-base font-black text-slate-900">
                  订单号：{submittedCode}
                </div>
                <p className="text-xs leading-relaxed text-emerald-800">
                  核销确认后，积分或套餐将自动充入邮箱 <strong>{buyerEmail}</strong> 对应账号（如尚未注册则自动发放专属激活码）。
                </p>
                {config.contactHint && (
                  <p className="text-[11px] text-slate-600">{config.contactHint}</p>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="mt-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  我知道了
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <label className="block text-xs font-semibold text-slate-700">
                  选择购买套餐 / 积分包
                  <select
                    value={sku}
                    onChange={(e) => setSku(e.target.value as ChinaPaySku)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-indigo-500"
                  >
                    {config.skus.map((item) => (
                      <option key={item.sku} value={item.sku}>
                        {item.nameZh} — ¥{item.amountCny}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center">
                  <div className="mb-3 flex justify-center gap-2">
                    {config.wechatQrAvailable && (
                      <button
                        type="button"
                        onClick={() => setMethod("wechat")}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                          method === "wechat"
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        微信支付
                      </button>
                    )}
                    {config.alipayQrAvailable && (
                      <button
                        type="button"
                        onClick={() => setMethod("alipay")}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                          method === "alipay"
                            ? "bg-sky-600 text-white"
                            : "border border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        支付宝
                      </button>
                    )}
                  </div>

                  <div className="text-xs text-slate-600">
                    请扫码支付{" "}
                    <span className="text-xl font-black text-emerald-700">
                      ¥{activeSku?.amountCny ?? 0}
                    </span>
                  </div>
                  <div className="mt-2.5 flex justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/billing/china/qr?method=${method}`}
                      alt={method === "wechat" ? "微信收款码" : "支付宝收款码"}
                      className="max-h-56 w-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs"
                    />
                  </div>
                  <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
                    {config.instructions}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    接收账号邮箱（必填）
                    <input
                      type="email"
                      required
                      value={buyerEmail}
                      onChange={(e) => setBuyerEmail(e.target.value)}
                      placeholder="your@email.com"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    付款单号后 4 位 / 微信昵称
                    <input
                      required
                      value={tradeNoLast4}
                      onChange={(e) => setTradeNoLast4(e.target.value)}
                      placeholder="例如：8821 或 张三"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                  </label>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  备注（选填，例如公司官网域名）
                  <input
                    value={payerNote}
                    onChange={(e) => setPayerNote(e.target.value)}
                    placeholder="选填：如需代部署请填您的官网域名"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                  />
                </label>

                {error && (
                  <p role="alert" className="text-xs font-semibold text-rose-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  我已完成扫码付款 · 提交核销订单
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
