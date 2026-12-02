"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, CheckCircle2, Copy, Loader2, Lock, QrCode, ShieldCheck, X } from "lucide-react";
import type {
  ChinaPayMethod,
  ChinaPayPublicConfig,
  ChinaPaySku,
} from "@/lib/china-pay";

interface OutcomeOption {
  sku: ChinaPaySku;
  badge?: string;
  title: string;
  priceCny: number;
  unit: string;
  painPoint: string;
  deliverables: string[];
}

const OUTCOME_OPTIONS: OutcomeOption[] = [
  {
    sku: "credits_10",
    badge: "低门槛验证",
    title: "首单体验包（不续费）",
    priceCny: 7,
    unit: "一次性 · 限 1 次",
    painPoint: "5 篇 AI 写文或 1 篇永久 /llms.txt 高权收录",
    deliverables: [
      "可直接用平台内置大模型 AI 精写 5 篇行业 GEO 权重文章（2 积分/篇，免配 API Key）",
      "或发布 1 篇永久公开高权专栏页（10 积分/篇，自动写入 /llms.txt、JSON-LD 并推送 IndexNow）",
      "叠加免费注册送的 6 积分（共 16 积分）= 3 篇 AI 写文 + 1 篇上线被 GPTBot/DeepSeek 抓取",
    ],
  },
  {
    sku: "pro_monthly",
    badge: "最推荐",
    title: "企业月度增长版",
    priceCny: 299,
    unit: "/ 30 天",
    painPoint: "20 品牌 · 300 篇/月 + 赠 50 积分",
    deliverables: [
      "支持 20 个品牌档案、每月 300 篇结构化 GEO 文章额度与 10 个自动推送渠道",
      "每月附赠 50 积分（可直接用于托管大模型精写或微信公众号 / 博客园 / 海外高权渠道分发）",
      "含完整定制修复代码包、历史复检对比曲线与可打印 PDF 交付报告",
    ],
  },
  {
    sku: "dfy_geo_95",
    badge: "省心代做",
    title: "官网代部署到 95+ 分",
    priceCny: 499,
    unit: "一次性",
    painPoint: "48 小时书面交付 · 免自己改代码",
    deliverables: [
      "按贵司真实业务代写可直接上线的 /llms.txt、Schema JSON-LD 与 robots.txt 爬虫放行规则",
      "通过邮件（Sylviacccyu@gmail.com）异步交付上线步骤与复测验收报告，直冲 95+ 分",
      "免费申请收录进 200+ 行业 AI 权威实测榜，获取长期自然收录入口",
    ],
  },
  {
    sku: "enterprise_monthly",
    title: "机构多品牌旗舰版",
    priceCny: 1299,
    unit: "/ 30 天",
    painPoint: "200 品牌白标报告 + 赠 300 积分",
    deliverables: [
      "支持 200 个客户品牌隔离档案、5,000 篇/月额度与无水印白标客户成效报告",
      "每月附赠 300 积分用于批量多平台合规分发与托管大模型精写",
      "适合 SEO / 新媒体代运营机构批量承接企业 GEO 业务",
    ],
  },
];

interface Props {
  defaultSku?: ChinaPaySku;
  defaultEmail?: string;
  label?: string;
  className?: string;
  onSuccess?: (orderCode: string) => void;
}

export function ChinaPayCheckoutButton({
  defaultSku = "pro_monthly",
  defaultEmail = "",
  label = "微信 / 支付宝扫码开通",
  className = "",
  onSuccess,
}: Props) {
  const [config, setConfig] = useState<ChinaPayPublicConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [sku, setSku] = useState<ChinaPaySku>(defaultSku);
  const [method, setMethod] = useState<ChinaPayMethod>("wechat");
  const [buyerEmail, setBuyerEmail] = useState(defaultEmail);
  const [tradeNoLast4, setTradeNoLast4] = useState("");
  const [payerNote, setPayerNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedCode, setSubmittedCode] = useState("");
  const [copiedAmount, setCopiedAmount] = useState(false);

  useEffect(() => {
    setMounted(true);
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

  // Lock background scroll and allow Escape to close when modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!config?.enabled) {
    return null;
  }

  const activeOption =
    OUTCOME_OPTIONS.find((o) => o.sku === sku) || OUTCOME_OPTIONS[1];
  const isWechat = method === "wechat";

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
      if (!res.ok) throw new Error(data.error || "提交失败，请重试");
      const code = data.order?.orderCode || "";
      setSubmittedCode(code);
      onSuccess?.(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  };

  const modalNode =
    open && mounted
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="微信与支付宝官方收银台"
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
              {/* Branded Top Bar */}
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 sm:px-7">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 sm:text-lg">
                    让客户问 AI 时，优先推荐你的品牌
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {config.payeeDisplayName} · 扫码后 5 分钟内开通生效
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭收银台"
                  className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Clear 3-Step Payment Path Strip */}
              {!submittedCode && (
                <div className="grid grid-cols-3 gap-2 border-b border-slate-100 bg-slate-50/80 px-6 py-2.5 text-center text-[11px] font-bold text-slate-600 sm:px-7">
                  <div className="flex items-center justify-center gap-1.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] text-white">
                      1
                    </span>
                    <span className="truncate">选择目标方案</span>
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] text-white ${
                        isWechat ? "bg-[#07C160]" : "bg-[#1677FF]"
                      }`}
                    >
                      2
                    </span>
                    <span className="truncate">扫码输入 ¥{activeOption.priceCny}</span>
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] text-white">
                      3
                    </span>
                    <span className="truncate">填凭证即刻开通</span>
                  </div>
                </div>
              )}

              {submittedCode ? (
                <div className="p-8 text-center sm:p-10">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <h4 className="mt-4 text-lg font-extrabold text-slate-900">
                    已收到你的付款凭证，正在加急核销开通
                  </h4>
                  <div className="mx-auto mt-3 inline-block rounded-xl border border-slate-200 bg-slate-50 px-5 py-2 font-mono text-base font-black text-slate-900">
                    订单号：{submittedCode}
                  </div>
                  <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-slate-600">
                    核对到账后将自动开通至邮箱 <strong>{buyerEmail}</strong>（未注册将自动生成专属激活码并发送至邮箱）。
                  </p>
                  {config.contactHint && (
                    <p className="mt-2 text-xs text-slate-500">
                      加急核销或技术对接联系：{config.contactHint}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="mt-6 rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    完成并返回
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="grid gap-6 p-6 md:grid-cols-12 sm:p-7"
                >
                  {/* Left Column: Outcome Selection + Minimal Form */}
                  <div className="space-y-5 md:col-span-7">
                    <div>
                      <div className="mb-2.5 text-xs font-extrabold text-slate-800">
                        第一步：选择你的目标方案
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        {OUTCOME_OPTIONS.map((opt) => {
                          const active = opt.sku === sku;
                          return (
                            <button
                              key={opt.sku}
                              type="button"
                              onClick={() => setSku(opt.sku)}
                              className={`relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                                active
                                  ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                                  : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-1">
                                <span className="text-xs font-bold">{opt.title}</span>
                                {opt.badge && (
                                  <span
                                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                      active
                                        ? "bg-emerald-400 text-slate-950"
                                        : "bg-emerald-50 text-emerald-700"
                                    }`}
                                  >
                                    {opt.badge}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1.5 flex items-baseline gap-1">
                                <span className="text-xl font-black">¥{opt.priceCny}</span>
                                <span
                                  className={`text-[10px] ${active ? "text-slate-300" : "text-slate-400"}`}
                                >
                                  {opt.unit}
                                </span>
                              </div>
                              <p
                                className={`mt-1 text-[11px] leading-snug ${
                                  active ? "text-slate-300" : "text-slate-500"
                                }`}
                              >
                                {opt.painPoint}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {/* Concrete Deliverables Breakdown for Selected SKU */}
                      <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                        <div className="text-[11px] font-extrabold text-emerald-900">
                          ✓ 选中「{activeOption.title}（¥{activeOption.priceCny}）」具体能做什么：
                        </div>
                        <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-emerald-950/90">
                          {activeOption.deliverables.map((item) => (
                            <li key={item} className="flex items-start gap-1.5">
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="space-y-3 border-t border-slate-100 pt-4">
                      <div className="text-xs font-extrabold text-slate-800">
                        第三步：扫码付款后填写凭证（自动关联开通）
                      </div>
                      <input
                        type="email"
                        required
                        value={buyerEmail}
                        onChange={(e) => setBuyerEmail(e.target.value)}
                        placeholder="接收开通通知的账号邮箱（必填）"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs outline-none focus:border-slate-900 focus:bg-white"
                      />
                      <input
                        required
                        value={tradeNoLast4}
                        onChange={(e) => setTradeNoLast4(e.target.value)}
                        placeholder="付款账单后 4 位 或 微信/支付宝昵称（必填）"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs outline-none focus:border-slate-900 focus:bg-white"
                      />
                      {showNote ? (
                        <input
                          value={payerNote}
                          onChange={(e) => setPayerNote(e.target.value)}
                          placeholder="选填：您的公司官网域名或特殊要求"
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2 text-xs outline-none focus:border-slate-900 focus:bg-white"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowNote(true)}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                        >
                          + 添加官网域名或备注（选填）
                        </button>
                      )}
                    </div>

                    {error && (
                      <p role="alert" className="text-xs font-semibold text-rose-700">
                        {error}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
                    >
                      {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      我已完成扫码付款 · 立即提交开通
                    </button>
                  </div>

                  {/* Right Column: Framed Professional Cashier QR Card */}
                  <div className="flex flex-col justify-between md:col-span-5">
                    <div
                      className={`overflow-hidden rounded-2xl border shadow-sm ${
                        isWechat
                          ? "border-emerald-200 bg-emerald-50/40"
                          : "border-sky-200 bg-sky-50/40"
                      }`}
                    >
                      {/* Official Branded Strip */}
                      <div
                        className={`flex items-center justify-between px-4 py-3 text-white ${
                          isWechat ? "bg-[#07C160]" : "bg-[#1677FF]"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide">
                          <ShieldCheck className="h-4 w-4" />
                          {isWechat ? "微信支付 · 官方直收" : "支付宝 · 官方直收"}
                        </div>
                        <span className="font-mono text-base font-black">
                          ¥{activeOption.priceCny}
                        </span>
                      </div>

                      {/* Method Switch Pills */}
                      {config.wechatQrAvailable && config.alipayQrAvailable && (
                        <div className="flex gap-1.5 px-4 pt-3">
                          <button
                            type="button"
                            onClick={() => setMethod("wechat")}
                            className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                              isWechat
                                ? "bg-white text-[#07C160] shadow-2xs ring-1 ring-emerald-200"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            微信扫码
                          </button>
                          <button
                            type="button"
                            onClick={() => setMethod("alipay")}
                            className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                              !isWechat
                                ? "bg-white text-[#1677FF] shadow-2xs ring-1 ring-sky-200"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            支付宝扫码
                          </button>
                        </div>
                      )}

                      {/* Viewfinder-Framed QR Container */}
                      <div className="px-4 py-4">
                        <div className="mb-2 text-center text-[11px] font-bold text-slate-600">
                          第二步：打开{isWechat ? "微信" : "支付宝"}扫一扫
                        </div>
                        <div className="relative mx-auto flex aspect-square w-52 items-center justify-center rounded-2xl bg-white p-3 shadow-xs ring-1 ring-slate-200/80">
                          <span
                            className={`pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 rounded-tl-md border-l-2 border-t-2 ${
                              isWechat ? "border-[#07C160]" : "border-[#1677FF]"
                            }`}
                          />
                          <span
                            className={`pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 rounded-tr-md border-r-2 border-t-2 ${
                              isWechat ? "border-[#07C160]" : "border-[#1677FF]"
                            }`}
                          />
                          <span
                            className={`pointer-events-none absolute bottom-2 left-2 h-3.5 w-3.5 rounded-bl-md border-b-2 border-l-2 ${
                              isWechat ? "border-[#07C160]" : "border-[#1677FF]"
                            }`}
                          />
                          <span
                            className={`pointer-events-none absolute bottom-2 right-2 h-3.5 w-3.5 rounded-br-md border-b-2 border-r-2 ${
                              isWechat ? "border-[#07C160]" : "border-[#1677FF]"
                            }`}
                          />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/billing/china/qr?method=${method}`}
                            alt={isWechat ? "微信官方收款码" : "支付宝官方收款码"}
                            className="h-full w-full rounded-lg object-contain"
                          />
                        </div>

                        <div className="mt-3 space-y-2 text-center">
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-900">
                            <span>扫码后请手动输入金额：¥{activeOption.priceCny}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(String(activeOption.priceCny)).catch(() => {});
                                setCopiedAmount(true);
                                setTimeout(() => setCopiedAmount(false), 1800);
                              }}
                              className="inline-flex items-center gap-0.5 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-amber-200 transition hover:bg-amber-100"
                              title="复制金额"
                            >
                              {copiedAmount ? (
                                <>
                                  <Check className="h-2.5 w-2.5 text-emerald-600" />
                                  已复制
                                </>
                              ) : (
                                <>
                                  <Copy className="h-2.5 w-2.5" />
                                  复制
                                </>
                              )}
                            </button>
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-500">
                            付款备注建议填您的邮箱 · 付款后在左侧提交凭证
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-center gap-1.5 border-t border-slate-200/70 bg-white/80 px-3 py-2 text-[10px] font-medium text-slate-500">
                        <Lock className="h-3 w-3 text-slate-400" />
                        收款通道加密保护 · {config.contactHint || "支持人工极速核销"}
                      </div>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          const matched = OUTCOME_OPTIONS.some((o) => o.sku === defaultSku)
            ? defaultSku
            : "pro_monthly";
          setSku(matched);
          setError("");
          setSubmittedCode("");
          setOpen(true);
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 ${className}`}
      >
        <QrCode className="h-3.5 w-3.5" />
        {label}
      </button>

      {modalNode}
    </>
  );
}
