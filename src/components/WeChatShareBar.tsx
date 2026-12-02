"use client";

import { useState } from "react";
import { Check, Copy, Printer, Send, Share2 } from "lucide-react";

interface Props {
  locale: "zh" | "en";
  shareTitle: string;
  shareText: string;
  shareUrl: string;
  xIntentUrl?: string;
  telegramShareUrl?: string;
  variant?: "light" | "dark";
}

export function WeChatShareBar({
  locale,
  shareTitle,
  shareText,
  shareUrl,
  xIntentUrl,
  telegramShareUrl,
  variant = "light",
}: Props) {
  const [copied, setCopied] = useState(false);
  const [sharedNotice, setSharedNotice] = useState("");
  const isEn = locale === "en";
  const isDark = variant === "dark";

  const handleNativeWeChatShare = async () => {
    const fullText = `${shareText}\n${shareUrl}`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        setSharedNotice("已调起系统分享！");
        return;
      } catch {
        // User cancelled or unsupported — fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setSharedNotice("已复制微信/朋友圈分享文案与链接，直接粘贴转发即可！");
      setTimeout(() => {
        setCopied(false);
        setSharedNotice("");
      }, 3000);
    } catch {
      setSharedNotice("请点击微信右上角「…」直接转发给好友或分享到朋友圈。");
    }
  };

  if (isEn) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {xIntentUrl && (
          <a
            href={xIntentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={
              isDark
                ? "inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 font-bold text-slate-900 hover:bg-slate-100"
                : "inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
            }
          >
            <Share2 className="h-3.5 w-3.5" />
            Share on X
          </a>
        )}
        {telegramShareUrl && (
          <a
            href={telegramShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={
              isDark
                ? "inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-bold text-white hover:bg-sky-400"
                : "inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white hover:bg-sky-500"
            }
          >
            <Send className="h-3.5 w-3.5" />
            Share on Telegram
          </a>
        )}
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className={
            isDark
              ? "inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 font-bold text-white hover:bg-white/20"
              : "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
          }
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied Link!" : "Copy Share Link"}
        </button>
      </div>
    );
  }

  // Chinese mode: NO X, NO Telegram — WeChat / Moments native share + copy + save PDF!
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button
        type="button"
        onClick={() => void handleNativeWeChatShare()}
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-extrabold text-white shadow-xs transition hover:bg-emerald-500"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
        {copied ? "已复制！去微信粘贴" : "分享到微信 / 朋友圈"}
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className={
          isDark
            ? "inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 font-bold text-white hover:bg-white/20"
            : "inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-bold text-slate-700 hover:bg-slate-50"
        }
      >
        <Printer className="h-3.5 w-3.5" />
        保存 PDF
      </button>
      {sharedNotice && (
        <span
          className={`text-[11px] font-bold ${isDark ? "text-emerald-300" : "text-emerald-700"}`}
        >
          {sharedNotice}
        </span>
      )}
    </div>
  );
}
