"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ImageIcon,
  KeyRound,
  Loader2,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import type { ChinaPayAdminConfig, ChinaPayMethod, ChinaPayOrderRecord } from "@/lib/china-pay";

interface Props {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onSaved?: () => Promise<void> | void;
}

export function ChinaPayAdminPanel({ onNotify, onSaved }: Props) {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<ChinaPayAdminConfig | null>(null);
  const [orders, setOrders] = useState<ChinaPayOrderRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<ChinaPayMethod | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [qrNonce, setQrNonce] = useState(Date.now());
  const [showApiVault, setShowApiVault] = useState(false);

  // Basic QR config state
  const [enabled, setEnabled] = useState(false);
  const [payeeDisplayName, setPayeeDisplayName] = useState("WorkAgent GEO 官方收款");
  const [instructions, setInstructions] = useState("");
  const [contactHint, setContactHint] = useState("");

  // Optional encrypted Enterprise Official API fields (write-only from browser)
  const [wechatMchId, setWechatMchId] = useState("");
  const [wechatAppId, setWechatAppId] = useState("");
  const [wechatSerialNo, setWechatSerialNo] = useState("");
  const [wechatApiV3Key, setWechatApiV3Key] = useState("");
  const [wechatPrivateKey, setWechatPrivateKey] = useState("");
  const [alipayAppId, setAlipayAppId] = useState("");
  const [alipayPrivateKey, setAlipayPrivateKey] = useState("");
  const [alipayPublicKey, setAlipayPublicKey] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, ordRes] = await Promise.all([
        fetch("/api/billing/china/config?scope=admin"),
        fetch("/api/billing/china/orders?scope=admin"),
      ]);
      if (cfgRes.ok) {
        const cJson = await cfgRes.json();
        const cfg: ChinaPayAdminConfig = cJson.config;
        setConfig(cfg);
        setEnabled(cfg.enabled);
        setPayeeDisplayName(cfg.payeeDisplayName);
        setInstructions(cfg.instructions);
        setContactHint(cfg.contactHint);
      }
      if (ordRes.ok) {
        const oJson = await ordRes.json();
        setOrders(oJson.orders || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/billing/china/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          payeeDisplayName,
          instructions,
          contactHint,
          ...(wechatMchId.trim() ? { wechatMchId } : {}),
          ...(wechatAppId.trim() ? { wechatAppId } : {}),
          ...(wechatSerialNo.trim() ? { wechatSerialNo } : {}),
          ...(wechatApiV3Key.trim() ? { wechatApiV3Key } : {}),
          ...(wechatPrivateKey.trim() ? { wechatPrivateKey } : {}),
          ...(alipayAppId.trim() ? { alipayAppId } : {}),
          ...(alipayPrivateKey.trim() ? { alipayPrivateKey } : {}),
          ...(alipayPublicKey.trim() ? { alipayPublicKey } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "保存失败");
      setConfig(data.config);
      setWechatMchId("");
      setWechatAppId("");
      setWechatSerialNo("");
      setWechatApiV3Key("");
      setWechatPrivateKey("");
      setAlipayAppId("");
      setAlipayPrivateKey("");
      setAlipayPublicKey("");
      onNotify("微信 / 支付宝收款配置已加密保存至服务器私有库（绝不进入 Git）");
      await onSaved?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadQr = async (method: ChinaPayMethod, file: File | null) => {
    if (!file) return;
    if (file.size > 1_500_000) {
      onNotify("收款码图片不能超过 1.5MB", "error");
      return;
    }
    setUploading(method);
    try {
      const form = new FormData();
      form.append("method", method);
      form.append("file", file);
      const res = await fetch("/api/billing/china/qr", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "上传失败");
      setQrNonce(Date.now());
      await loadAll();
      onNotify(`${method === "wechat" ? "微信" : "支付宝"}收款码已安全存入服务器私有目录`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "上传失败", "error");
    } finally {
      setUploading(null);
    }
  };

  const handleDeleteQr = async (method: ChinaPayMethod) => {
    setUploading(method);
    try {
      const res = await fetch(`/api/billing/china/qr?method=${method}`, { method: "DELETE" });
      if (!res.ok) throw new Error("删除失败");
      setQrNonce(Date.now());
      await loadAll();
      onNotify(`已移除${method === "wechat" ? "微信" : "支付宝"}收款码`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "删除失败", "error");
    } finally {
      setUploading(null);
    }
  };

  const handleReviewOrder = async (order: ChinaPayOrderRecord, action: "confirm" | "reject") => {
    let reason = "";
    if (action === "confirm") {
      const methodZh = order.method === "wechat" ? "微信支付" : "支付宝";
      const fulfillMode = order.buyerHasAccount
        ? "直接充入该用户账户 + 自动发送到账确认邮件"
        : "生成一次性专属激活码 + 自动邮件发给买家";
      const confirmed = window.confirm(
        [
          "⚠️ 放行前请务必先打开手机微信/支付宝收款账单核实实收！",
          "",
          `对账单号：${order.orderCode}`,
          `应收金额：¥${order.amountCny}（${order.skuLabel}）`,
          `付款渠道：${methodZh}`,
          `买家凭证：${order.tradeNoLast4 || "未填"}`,
          `买家邮箱：${order.buyerEmail}`,
          `确认后动作：${fulfillMode}`,
          "",
          "确认已在手机账单查到该笔实收款项，并立即放行充值吗？",
        ].join("\n")
      );
      if (!confirmed) return;
    } else {
      const input = window.prompt("请输入驳回原因（将邮件告知买家，点击取消则不操作）：", "未核对到对应金额收款记录");
      if (input === null) return;
      reason = input.trim() || "未核对到对应金额收款记录";
    }
    setReviewingId(order.id);
    try {
      const res = await fetch("/api/billing/china/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "操作失败");
      await loadAll();
      await onSaved?.();
      if (action === "confirm") {
        const extra = data.order?.generatedCode
          ? `用户未注册，已生成专属激活码：${data.order.generatedCode}`
          : `已直接充入账户（${data.order?.actionTaken || "已到账"}）`;
        const mailNote = data.buyerNotified
          ? " · 已自动邮件通知买家"
          : ` · ⚠️ 买家邮件通知失败${data.buyerNotifyError ? `（${data.buyerNotifyError}）` : ""}，请手动发给对方`;
        onNotify(`已核实收款并放行：${extra}${mailNote}`);
      } else {
        const mailNote = data.buyerNotified ? "，并已邮件提醒买家核对账单" : "";
        onNotify(`订单已驳回（未发放任何积分或激活码）${mailNote}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "操作失败", "error");
    } finally {
      setReviewingId(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500">
        正在加载微信 / 支付宝收款配置...
      </div>
    );
  }

  const pendingCount = orders.filter((o) => o.status === "pending").length;

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      {/* Header + Security Guarantee */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              国内微信支付 / 支付宝收款中心（收款码核销 + 官方 API 加密口）
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            上传收款码即可立刻接收国内扫码付款；同时预留企业微信支付 V3 / 支付宝官方 API 加密保险箱。
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          仅存服务器私有卷 `/app/data` · AES-256-GCM 加密 · 绝不推送 GitHub
        </span>
      </div>

      {/* Block 1 (Primary): Pending & Recent WeChat/Alipay Orders Review Queue */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">微信 / 支付宝扫码订单核销队列</h3>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                <AlertTriangle className="h-3 w-3" />
                {pendingCount} 笔待核实收款（未放行前绝不发放任何积分/激活码）
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => loadAll()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-3 w-3" /> 刷新订单
          </button>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-950">
          <strong>安全核销规则：</strong>
          买家点击「已完成付款」仅生成<strong>待核对记录（WAG-XXXXXX 对账单号不是激活码）</strong>并即时邮件通知管理员，系统<strong>绝不提前放行任何积分或卡密</strong>。请务必先打开手机微信/支付宝收款账单核实金额实收后，再点击「核实已收款 · 充值并发邮件」。
        </div>

        {orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            暂无微信 / 支付宝扫码订单。上传收款码并勾选下方启用开关后，用户即可在前台提交付款订单。
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">对账单号 / 时间</th>
                  <th className="px-3 py-2.5">买家邮箱 & 账户状态</th>
                  <th className="px-3 py-2.5">套餐 / 应付金额</th>
                  <th className="px-3 py-2.5">通道 & 付款凭证</th>
                  <th className="px-3 py-2.5">核销状态 / 邮件通知</th>
                  <th className="px-3 py-2.5 text-right">核实放行操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {orders.map((ord) => (
                  <tr key={ord.id} className={ord.status === "pending" ? "bg-amber-50/30" : ""}>
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-bold text-slate-900">{ord.orderCode}</div>
                      <div className="text-[10px] text-slate-400">{ord.createdAt.slice(0, 16).replace("T", " ")}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800">{ord.buyerEmail}</div>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          ord.buyerHasAccount
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {ord.buyerHasAccount ? "已注册 · 确认后直接充入账户" : "未注册 · 确认后发激活码邮件"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{ord.skuLabel}</div>
                      <div className="font-mono font-bold text-emerald-700">¥{ord.amountCny}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          ord.method === "wechat"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-sky-50 text-sky-700"
                        }`}
                      >
                        {ord.method === "wechat" ? "微信支付" : "支付宝"}
                      </span>
                      {ord.tradeNoLast4 && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-700">
                          单号后位：{ord.tradeNoLast4}
                        </div>
                      )}
                      {ord.hasProofImage && (
                        <a
                          href={`/api/billing/china/proof?orderId=${encodeURIComponent(ord.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                        >
                          <ImageIcon className="h-3 w-3" />
                          查看付款截图
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                      {ord.payerNote && (
                        <div className="mt-0.5 text-[11px] text-slate-500">备注：{ord.payerNote}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 space-y-1">
                      {ord.status === "pending" && (
                        <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          待管理员核实实收
                        </span>
                      )}
                      {ord.status === "confirmed" && (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> 已核实并放行
                          </span>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-600">
                            {ord.generatedCode ? `激活码: ${ord.generatedCode}` : ord.actionTaken}
                          </div>
                        </div>
                      )}
                      {ord.status === "rejected" && (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                            <XCircle className="h-3 w-3" /> 已驳回（0 发放）
                          </span>
                          {ord.rejectReason && (
                            <div className="mt-0.5 text-[10px] text-slate-500">{ord.rejectReason}</div>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {ord.adminNotifiedAt && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            <Mail className="h-2.5 w-2.5" /> 已邮件提醒管理员
                          </span>
                        )}
                        {ord.buyerNotifiedAt && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                            <Mail className="h-2.5 w-2.5" /> 已邮件通知买家
                          </span>
                        )}
                        {ord.buyerNotifyError && !ord.buyerNotifiedAt && (
                          <span
                            title={ord.buyerNotifyError}
                            className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-700"
                          >
                            邮件发送失败，请手动联系
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {ord.status === "pending" ? (
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={reviewingId === ord.id}
                            onClick={() => handleReviewOrder(ord, "confirm")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {reviewingId === ord.id ? "处理中..." : "✓ 核实已收款 · 充值并发邮件"}
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === ord.id}
                            onClick={() => handleReviewOrder(ord, "reject")}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                          >
                            ✕ 未收到款 · 驳回
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">已处理</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Block 2: QR Upload & Settings */}
      <div className="grid gap-4 border-t border-slate-100 pt-5 md:grid-cols-2">
        {(["wechat", "alipay"] as const).map((method) => {
          const isWechat = method === "wechat";
          const available = isWechat ? config?.wechatQrAvailable : config?.alipayQrAvailable;
          const updatedAt = isWechat ? config?.wechatQrUpdatedAt : config?.alipayQrUpdatedAt;
          return (
            <div
              key={method}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {isWechat ? "微信收款码（WeChat Pay）" : "支付宝收款码（Alipay）"}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {available
                      ? `已上传（仅存服务器 chmod 600 · ${(updatedAt || "").slice(0, 10)}）`
                      : "暂未上传（支持 PNG / JPG / WEBP，<= 1.5MB）"}
                  </div>
                </div>
                {available && (
                  <button
                    type="button"
                    disabled={uploading === method}
                    onClick={() => handleDeleteQr(method)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" /> 删除
                  </button>
                )}
              </div>

              <div className="my-3 flex min-h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-3">
                {available ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/billing/china/qr?method=${method}&preview=1&t=${qrNonce}`}
                    alt={isWechat ? "微信收款码预览" : "支付宝收款码预览"}
                    className="max-h-44 w-auto rounded-lg object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">尚未上传收款码图片</span>
                )}
              </div>

              <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800">
                {uploading === method ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {available
                  ? `更换${isWechat ? "微信" : "支付宝"}收款码`
                  : `上传${isWechat ? "微信" : "支付宝"}收款码`}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleUploadQr(method, e.target.files?.[0] || null)}
                />
              </label>
            </div>
          );
        })}
      </div>

      {/* Block 2: Display Settings + Encrypted Enterprise API Vault */}
      <form onSubmit={handleSaveConfig} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            启用前台「微信 / 支付宝扫码支付」入口（至少上传 1 张收款码后对访客可见）
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            保存收款配置
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">
            收款主体展示名
            <input
              value={payeeDisplayName}
              onChange={(e) => setPayeeDisplayName(e.target.value)}
              placeholder="例如：WorkAgent GEO 官方收款"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            售后/加急核销联系方式（选填，不填则不展示）
            <input
              value={contactHint}
              onChange={(e) => setContactHint(e.target.value)}
              placeholder="例如：付款后 5 分钟内核销，急单请联系客服邮箱"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </label>
        </div>

        <label className="block text-xs font-semibold text-slate-700">
          扫码付款引导文案
          <textarea
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs outline-none focus:border-indigo-500"
          />
        </label>

        {/* Collapsible Official Enterprise API Vault */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setShowApiVault((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <span className="inline-flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
              预留：企业微信支付 V3 / 支付宝官方 API 加密保险箱（AES-256-GCM，支持 .env 优先）
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                微信 API：{config?.officialApi.wechat.configured ? "已配置" : "未配置"} · 支付宝 API：
                {config?.officialApi.alipay.configured ? "已配置" : "未配置"}
              </span>
            </span>
            {showApiVault ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showApiVault && (
            <div className="space-y-4 border-t border-slate-100 p-4 text-xs">
              <p className="text-[11px] leading-relaxed text-slate-500">
                留空表示不修改现有密钥；所有填写项均通过 AES-256-GCM 加密后仅保存在服务器 SQLite（或通过服务器 `.env` 的 `WECHAT_PAY_*` / `ALIPAY_*` 注入），保存后页面只回显脱敏掩码，绝不暴露明文私钥。
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                  <div className="font-bold text-slate-900">
                    企业微信支付 V3（{config?.officialApi.wechat.envManaged ? "环境变量托管" : "加密库存储"}）
                  </div>
                  <input
                    value={wechatMchId}
                    onChange={(e) => setWechatMchId(e.target.value)}
                    placeholder={`商户号 MchId${config?.officialApi.wechat.mchIdMasked ? ` (当前: ${config.officialApi.wechat.mchIdMasked})` : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                  />
                  <input
                    value={wechatAppId}
                    onChange={(e) => setWechatAppId(e.target.value)}
                    placeholder={`应用 AppId${config?.officialApi.wechat.appIdMasked ? ` (当前: ${config.officialApi.wechat.appIdMasked})` : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                  />
                  <input
                    value={wechatSerialNo}
                    onChange={(e) => setWechatSerialNo(e.target.value)}
                    placeholder={`证书序列号 SerialNo${config?.officialApi.wechat.serialNoMasked ? ` (当前: ${config.officialApi.wechat.serialNoMasked})` : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                  />
                  <input
                    type="password"
                    value={wechatApiV3Key}
                    onChange={(e) => setWechatApiV3Key(e.target.value)}
                    placeholder={`APIv3 密钥${config?.officialApi.wechat.apiV3KeyConfigured ? " (已加密保存，留空不变)" : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                  />
                  <textarea
                    rows={2}
                    value={wechatPrivateKey}
                    onChange={(e) => setWechatPrivateKey(e.target.value)}
                    placeholder={`商户 API 私钥 PEM${config?.officialApi.wechat.privateKeyConfigured ? " (已加密保存，留空不变)" : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px]"
                  />
                </div>

                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                  <div className="font-bold text-slate-900">
                    支付宝开放平台当面付（{config?.officialApi.alipay.envManaged ? "环境变量托管" : "加密库存储"}）
                  </div>
                  <input
                    value={alipayAppId}
                    onChange={(e) => setAlipayAppId(e.target.value)}
                    placeholder={`应用 AppId${config?.officialApi.alipay.appIdMasked ? ` (当前: ${config.officialApi.alipay.appIdMasked})` : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[11px]"
                  />
                  <textarea
                    rows={3}
                    value={alipayPrivateKey}
                    onChange={(e) => setAlipayPrivateKey(e.target.value)}
                    placeholder={`应用 RSA2 私钥${config?.officialApi.alipay.privateKeyConfigured ? " (已加密保存，留空不变)" : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px]"
                  />
                  <textarea
                    rows={3}
                    value={alipayPublicKey}
                    onChange={(e) => setAlipayPublicKey(e.target.value)}
                    placeholder={`支付宝公钥${config?.officialApi.alipay.alipayPublicKeyConfigured ? " (已加密保存，留空不变)" : ""}`}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
