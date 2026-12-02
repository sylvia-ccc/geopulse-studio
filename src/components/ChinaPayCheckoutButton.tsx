"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, Clock, Copy, Download, Loader2, Lock, QrCode, ShieldCheck, Smartphone, Upload, X } from "lucide-react";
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
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedCode, setSubmittedCode] = useState("");
  const [adminNotified, setAdminNotified] = useState<boolean | null>(null);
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
    const trimmedProof = tradeNoLast4.trim();
    if (trimmedProof.length < 2) {
      setError("请至少填写 2 位付款账单单号后位或微信/支付宝付款昵称，以便管理员核对实收。");
      return;
    }
    if (proofFile && proofFile.size > 3_000_000) {
      setError("付款截图大小不能超过 3MB");
      return;
    }
    setSubmitting(true);
    try {
      let res: Response;
      if (proofFile) {
        const form = new FormData();
        form.append("sku", sku);
        form.append("method", method);
        form.append("buyerEmail", buyerEmail.trim());
        form.append("tradeNoLast4", trimmedProof);
        form.append("payerNote", payerNote.trim());
        form.append("proof", proofFile);
        res = await fetch("/api/billing/china/orders", {
          method: "POST",
          body: form,
        });
      } else {
        res = await fetch("/api/billing/china/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sku,
            method,
            buyerEmail: buyerEmail.trim(),
            tradeNoLast4: trimmedProof,
            payerNote: payerNote.trim(),
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "提交失败，请重试");
      const code = data.order?.orderCode || "";
      setSubmittedCode(code);
      setAdminNotified(typeof data.adminNotified === "boolean" ? data.adminNotified : null);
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
                    {config.payeeDisplayName} · 扫码提交凭证，管理员核实实收后发放并邮件通知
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
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-[10px] text-white">
                      3
                    </span>
                    <span className="truncate">提交凭证待核对</span>
                  </div>
                </div>
              )}

              {submittedCode ? (
                <div className="p-8 text-center sm:p-10">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <Clock className="h-7 w-7" />
                  </div>
                  <h4 className="mt-4 text-lg font-extrabold text-slate-900">
                    付款凭证已提交 · 等待管理员核对实收
                  </h4>
                  <div className="mx-auto mt-3 inline-block rounded-xl border border-amber-200 bg-amber-50 px-5 py-2 font-mono text-sm font-black text-amber-950">
                    对账查询号（非激活码）：{submittedCode}
                  </div>
                  <div className="mx-auto mt-4 max-w-lg rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-left text-xs leading-relaxed text-amber-950">
                    <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      安全说明：当前尚未发放任何积分或激活码
                    </div>
                    <p className="mt-1.5 text-[11px] text-amber-900/90">
                      上方编号仅用于管理员核对微信/支付宝账单，并非可用激活码。
                      {adminNotified === false
                        ? "您的申报已进入后台待核销队列。"
                        : "系统已实时向管理员邮箱发送核对提醒。"}
                      管理员在手机账单核实收到 <strong>¥{activeOption.priceCny}</strong> 后，将直接为账户{" "}
                      <strong>{buyerEmail}</strong> 充值并发送确认邮件（若该邮箱尚未注册，将邮件发送一次性专属激活码）。
                    </p>
                  </div>
                  {config.contactHint && (
                    <p className="mt-3 text-xs text-slate-500">
                      核对咨询或补充截图请邮件联系：{config.contactHint}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="mt-6 rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    我知道了，等待邮件通知
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="grid gap-6 p-5 md:grid-cols-12 md:items-start sm:p-7"
                >
                  {/* Step 1: Outcome Selection (Mobile: 1st, Desktop: Top-Left 7 cols) */}
                  <div className="md:col-span-7">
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
                  </div>

                  {/* Step 2: Framed Professional Cashier QR Card (Mobile: 2nd right after Step 1! Desktop: Right 5 cols spanning 2 rows) */}
                  <div className="flex flex-col justify-between md:col-span-5 md:row-span-2">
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
                          第二步：打开{isWechat ? "微信" : "支付宝"}扫一扫（或保存图片相册识别）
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

                          {/* 1-Click QR Download + Mobile Album Scan Guide */}
                          <div className="pt-0.5">
                            <a
                              href={`/api/billing/china/qr?method=${method}&download=1`}
                              download={`workagent-geo-${method}-pay.png`}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 shadow-2xs transition hover:bg-slate-50"
                            >
                              <Download className="h-3.5 w-3.5 text-emerald-600" />
                              保存收款码图片（手机相册扫码）
                            </a>
                          </div>

                          <div className="rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-left text-[11px] leading-relaxed text-slate-600">
                            <div className="flex items-center gap-1 font-bold text-slate-800">
                              <Smartphone className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              手机浏览怎么付款？
                            </div>
                            <p className="mt-0.5 text-[10.5px] text-slate-500">
                              点上方「保存收款码」或长按二维码保存到相册 → 打开{isWechat ? "微信" : "支付宝"}「扫一扫」→ 右下角点「相册」选图付款 → 切回本页填写第三步凭证即可。
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-center gap-1.5 border-t border-slate-200/70 bg-white/80 px-3 py-2 text-[10px] font-medium text-slate-500">
                        <Lock className="h-3 w-3 text-slate-400" />
                        收款通道加密保护 · {config.contactHint || "支持人工极速核销"}
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Proof Form & Submit (Mobile: 3rd right after QR! Desktop: Bottom-Left 7 cols) */}
                  <div className="space-y-4 md:col-span-7">
                    <div className="space-y-3 border-t border-slate-100 pt-4">
                      <div className="text-xs font-extrabold text-slate-800">
                        第三步：扫码付款后提交对账凭证（管理员核实实收后发放并邮件通知）
                      </div>
                      <input
                        type="email"
                        required
                        value={buyerEmail}
                        onChange={(e) => setBuyerEmail(e.target.value)}
                        placeholder="接收开通通知/激活码的账号邮箱（必填）"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs outline-none focus:border-slate-900 focus:bg-white"
                      />
                      <input
                        required
                        minLength={2}
                        maxLength={24}
                        value={tradeNoLast4}
                        onChange={(e) => setTradeNoLast4(e.target.value)}
                        placeholder="付款账单后 4 位 或 微信/支付宝付款昵称（必填，至少 2 位）"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-xs outline-none focus:border-slate-900 focus:bg-white"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3 py-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700 hover:text-slate-950">
                          <Upload className="h-3.5 w-3.5 text-indigo-600" />
                          <span>
                            {proofFile ? `已附截图：${proofFile.name}` : "上传付款成功截图（选填，可加速管理员核对，<=3MB）"}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0] || null;
                              if (f && f.size > 3_000_000) {
                                setError("付款截图大小不能超过 3MB");
                                return;
                              }
                              setError("");
                              setProofFile(f);
                            }}
                          />
                        </label>
                        {proofFile && (
                          <button
                            type="button"
                            onClick={() => setProofFile(null)}
                            className="text-[11px] font-semibold text-rose-600 hover:underline"
                          >
                            移除
                          </button>
                        )}
                      </div>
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
                      我已完成扫码付款 · 提交等待管理员核对
                    </button>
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
          setAdminNotified(null);
          setProofFile(null);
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
