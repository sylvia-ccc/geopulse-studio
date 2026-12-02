"use client";

import { useState } from "react";
import { Check, Copy, Download, Printer, Share2, X } from "lucide-react";
import { shareOrDownloadPoster } from "@/lib/geo/share-poster";

interface Props {
  open: boolean;
  locale: "zh" | "en";
  posterDataUrl: string;
  filename: string;
  shareTitle: string;
  shareText: string;
  onClose: () => void;
}

export function SharePosterModal({
  open,
  locale,
  posterDataUrl,
  filename,
  shareTitle,
  shareText,
  onClose,
}: Props) {
  const [statusMsg, setStatusMsg] = useState("");
  const [copiedText, setCopiedText] = useState(false);

  if (!open || !posterDataUrl) return null;
  const isEn = locale === "en";

  const handleSaveOrNativeShare = async () => {
    const result = await shareOrDownloadPoster({
      dataUrl: posterDataUrl,
      filename,
      title: shareTitle,
      text: shareText,
    });
    setStatusMsg(
      result === "shared"
        ? isEn
          ? "Opened system share sheet!"
          : "已调起系统分享，可直接发给微信好友或朋友圈！"
        : isEn
          ? "Saved PNG poster image!"
          : "图片已开始下载！如果在微信内打开，可直接长按上方图片保存或转发。"
    );
  };

  const handleCopyCaption = async () => {
    await navigator.clipboard.writeText(shareText);
    setCopiedText(true);
    setStatusMsg(
      isEn
        ? "Copied caption & link — ready to paste!"
        : "已复制朋友圈/微信分享文案与链接，去微信粘贴即可！"
    );
    setTimeout(() => setCopiedText(false), 2500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? "Save & Share Result Poster" : "保存与分享战报图片"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">
              {isEn ? "Save & Share Score Card (PNG)" : "生成战报图 · 发微信 / 朋友圈"}
            </h3>
            <p className="text-[11px] text-slate-500">
              {isEn
                ? "Tap Save/Share below, or long-press the image on mobile."
                : "📱 微信内直接长按下方图片 → 转发给好友或存相册发朋友圈"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close poster modal" : "关闭弹窗"}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* High-DPI Canvas Poster Preview (Native long-press save works inside WeChat browser!) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-inner">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={posterDataUrl}
            alt={shareTitle}
            className="block h-auto w-full select-all"
          />
        </div>

        {statusMsg && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
            ✓ {statusMsg}
          </div>
        )}

        <div className="mt-3.5 grid gap-2">
          <button
            type="button"
            onClick={() => void handleSaveOrNativeShare()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
          >
            <Download className="h-4 w-4" />
            {isEn ? "Save Image / Native Share (PNG)" : "保存高清战报图 / 调起微信分享"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              {copiedText ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedText
                ? isEn
                  ? "Copied!"
                  : "已复制文案"
                : isEn
                  ? "Copy Caption"
                  : "复制朋友圈文案"}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                setTimeout(() => window.print(), 150);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
            >
              <Printer className="h-3.5 w-3.5" />
              {isEn ? "Save as PDF" : "存为 PDF 报告"}
            </button>
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-center gap-1 text-[10px] text-slate-400">
          <Share2 className="h-3 w-3" />
          {isEn
            ? "100% client-side PNG — zero watermark bloat"
            : "支持微信长按直接转发好友、保存相册发朋友圈或浏览器导出 PDF"}
        </div>
      </div>
    </div>
  );
}
