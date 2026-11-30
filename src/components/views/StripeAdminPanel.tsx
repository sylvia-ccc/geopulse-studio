"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Zap,
} from "lucide-react";
import type { SanitizedStripeConfig, StripeSku } from "@/lib/stripe";

interface PaymentReceipt {
  eventId: string;
  provider: string;
  buyerEmail: string;
  productSku: string;
  actionTaken: string;
  createdAt: string;
}

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onSaved?: () => Promise<void>;
}

const SKU_ROWS: Array<{ sku: StripeSku; label: string; defaultHint: string }> = [
  { sku: "pro_monthly", label: "Pro 月订阅", defaultHint: "$39/mo · +50 积分" },
  { sku: "enterprise_monthly", label: "Enterprise 机构白标月订阅", defaultHint: "$149/mo · +300 积分" },
  { sku: "credits_10", label: "10 积分小额体验/验链包", defaultHint: "$1 一次性" },
  { sku: "credits_100", label: "100 积分充值包", defaultHint: "$29 一次性" },
  { sku: "credits_300", label: "300 积分充值包", defaultHint: "$79 一次性" },
  { sku: "credits_1000", label: "1,000 积分机构充值包", defaultHint: "$249 一次性" },
];

export function StripeAdminPanel({ onNotify, onSaved }: Props) {
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg] = useState<SanitizedStripeConfig | null>(null);
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [secretKey, setSecretKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [allowTestMode, setAllowTestMode] = useState(false);
  const [skuPrices, setSkuPrices] = useState<Partial<Record<StripeSku, string>>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [accountStatus, setAccountStatus] = useState<string>("");

  const loadStripe = useCallback(async () => {
    try {
      const res = await fetch("/api/billing/stripe/config", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setCfg(data.config || null);
      setReceipts(data.receipts || []);
      if (data.config) {
        setSkuPrices(data.config.skuPrices || {});
        setAllowTestMode(Boolean(data.config.allowTestMode));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStripe();
  }, [loadStripe]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/billing/stripe/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secretKey: secretKey.trim() || undefined,
          webhookSecret: webhookSecret.trim() || undefined,
          skuPrices,
          allowTestMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存 Stripe 配置失败");
      setSecretKey("");
      setWebhookSecret("");
      setCfg(data.config);
      onNotify("Stripe 收款配置已加密保存！");
      if (onSaved) await onSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setAccountStatus("");
    try {
      const res = await fetch("/api/billing/stripe/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_connection" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "连通性测试失败");
      const msg = `已连接 Stripe 账号 ${data.accountId}${data.businessName ? ` (${data.businessName})` : ""} · 模式: ${data.keyMode} · 币种: ${data.defaultCurrency} · 收款状态: ${data.chargesEnabled ? "已开通" : "待完善资料"}`;
      setAccountStatus(msg);
      onNotify(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "测试失败";
      setAccountStatus(`连接失败：${msg}`);
      onNotify(msg, "error");
    } finally {
      setTesting(false);
    }
  };

  const handleProvision = async () => {
    setProvisioning(true);
    try {
      const res = await fetch("/api/billing/stripe/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "provision_catalog", createWebhook: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "自动初始化失败");
      setCfg(data.config);
      setSkuPrices(data.config.skuPrices || {});
      onNotify(
        `Stripe 商品目录初始化完成（新建 ${Object.keys(data.createdPrices || {}).length} 个价格、${Object.keys(data.createdPaymentLinks || {}).length} 条 Payment Link${data.webhookRegistered ? "，已自动注册 Webhook 并保存签名密钥" : ""}）`
      );
      if (onSaved) await onSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "初始化失败", "error");
    } finally {
      setProvisioning(false);
    }
  };

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/payment`
      : "https://geo.workagentpro.com/api/webhooks/payment";

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500">
        正在加载 Stripe 收款配置...
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CreditCard className="h-4 w-4 text-indigo-600" />
            原生 Stripe 收款与 Webhook 自动发货（Checkout + Payment Links）
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            原生支持 Stripe-Signature 防重放验签、Checkout Session 跳转、订阅到期顺延与积分自动到账；密钥经 AES-256-GCM 加密存储。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span
            className={`rounded-full px-2.5 py-1 ${
              cfg?.keyMode === "live"
                ? "bg-emerald-50 text-emerald-700"
                : cfg?.keyMode === "test"
                  ? "bg-amber-50 text-amber-800"
                  : "bg-slate-100 text-slate-600"
            }`}
          >
            Key：{cfg?.keyMode === "live" ? "Live 正式" : cfg?.keyMode === "test" ? "Test 沙盒" : "未绑定"}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 ${
              cfg?.hasWebhookSecret ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
            }`}
          >
            Webhook 密钥：{cfg?.hasWebhookSecret ? "已配置" : "未配置"}
          </span>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">
            已就绪 SKU：{cfg?.checkoutReadySkus.length || 0} / 5
          </span>
        </div>
      </div>

      {/* Webhook Endpoint */}
      <div className="rounded-xl bg-slate-50 p-3 text-xs">
        <div className="font-semibold text-slate-700">
          Stripe Webhook 接收地址（订阅事件：`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`）
        </div>
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs text-emerald-300">
          <span className="flex-1 truncate">{webhookUrl}</span>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(webhookUrl);
              onNotify("已复制 Stripe Webhook 接收地址");
            }}
            className="inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
          >
            <Copy className="h-3 w-3" />
            复制
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">
            Stripe Secret Key {cfg?.hasSecretKey ? "（🔐 已绑定，留空保持不变）" : ""}
            <input
              type="password"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder="sk_live_... 或 rk_live_...（测试可用 sk_test_...）"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Stripe Webhook Signing Secret {cfg?.hasWebhookSecret ? "（🔐 已绑定，留空保持不变）" : ""}
            <input
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder="whsec_..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </label>
        </div>

        <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {SKU_ROWS.map((row) => (
            <label key={row.sku} className="block text-xs font-semibold text-slate-700">
              {row.label} <span className="font-normal text-slate-400">({row.defaultHint})</span>
              <input
                value={skuPrices[row.sku] || ""}
                onChange={(e) => setSkuPrices((prev) => ({ ...prev, [row.sku]: e.target.value }))}
                placeholder="price_..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
              />
            </label>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={allowTestMode}
            onChange={(e) => setAllowTestMode(e.target.checked)}
          />
          允许处理 Stripe Test Mode 回调（仅测试卡联调时开启；正式收款请关闭）
        </label>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            保存 Stripe 配置
          </button>
          <button
            type="button"
            disabled={testing || !cfg?.hasSecretKey}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5 text-amber-500" />}
            测试 Stripe 连通性
          </button>
          <button
            type="button"
            disabled={provisioning || !cfg?.hasSecretKey}
            onClick={() => void handleProvision()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {provisioning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            一键在 Stripe 创建商品 / 价格 / Payment Links 与 Webhook
          </button>
          <button
            type="button"
            onClick={() => void loadStripe()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新回执
          </button>
        </div>

        {accountStatus && (
          <p role="status" className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            {accountStatus}
          </p>
        )}
      </form>

      {/* Verified Payment Receipts */}
      <div className="border-t border-slate-100 pt-4">
        <h3 className="text-xs font-bold text-slate-800">
          已验证支付回执与自动发货记录（最近 {receipts.length} 条）
        </h3>
        {receipts.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            尚无已验签支付回执。真实订单通过 Webhook 验签后将显示在此处（含未注册买家自动生成的激活码）。
          </p>
        ) : (
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 pr-3">时间</th>
                  <th className="py-1.5 pr-3">渠道 / SKU</th>
                  <th className="py-1.5 pr-3">买家邮箱</th>
                  <th className="py-1.5 pr-3">发货结果</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((r) => (
                  <tr key={r.eventId} className="border-b border-slate-100">
                    <td className="whitespace-nowrap py-1.5 pr-3">
                      {new Date(r.createdAt).toLocaleString("zh-CN")}
                    </td>
                    <td className="py-1.5 pr-3 font-mono">
                      {r.provider} · {r.productSku}
                    </td>
                    <td className="py-1.5 pr-3 font-mono">{r.buyerEmail}</td>
                    <td className="py-1.5 pr-3 font-mono text-emerald-700">{r.actionTaken}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
