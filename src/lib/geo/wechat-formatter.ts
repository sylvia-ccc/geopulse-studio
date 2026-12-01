import type { FAQItem } from "@/types/geo";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  // Inline code
  out = out.replace(
    /`([^`]+)`/g,
    '<code style="background:#f1f5f9;color:#4338ca;padding:2px 6px;border-radius:4px;font-size:13px;font-family:Menlo,Consolas,monospace;">$1</code>'
  );
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:#0f172a;font-weight:700;">$1</strong>');
  // Markdown links -> WeChat strips external links in body, so render clean readable label + URL note
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<span style="color:#4338ca;font-weight:600;">$1</span><span style="color:#64748b;font-size:12px;">（$2）</span>'
  );
  return out;
}

function renderMarkdownTable(lines: string[]): string {
  const rows = lines
    .map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim()))
    .filter((cells) => cells.length > 0 && !cells.every((c) => /^[-:\s]+$/.test(c)));
  if (rows.length === 0) return "";

  const [header, ...bodyRows] = rows;
  const thHtml = header
    .map(
      (c) =>
        `<th style="border:1px solid #cbd5e1;background:#eef2ff;color:#1e1b4b;padding:8px 10px;text-align:left;font-size:13px;font-weight:700;">${formatInlineMarkdown(c)}</th>`
    )
    .join("");
  const trHtml = bodyRows
    .map(
      (cells, rIdx) =>
        `<tr style="background:${rIdx % 2 === 0 ? "#ffffff" : "#f8fafc"};">${cells
          .map(
            (c) =>
              `<td style="border:1px solid #e2e8f0;padding:8px 10px;font-size:13px;color:#334155;line-height:1.55;">${formatInlineMarkdown(c)}</td>`
          )
          .join("")}</tr>`
    )
    .join("");

  return `<section style="margin:18px 0;overflow-x:auto;"><table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;"><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table></section>`;
}

/**
 * Renders a WorkAgent GEO article into clean, high-aesthetic WeChat Official Account
 * HTML using 100% inline CSS (WeChat strips <style> and external stylesheets).
 */
export function formatArticleForWechatHtml(params: {
  title: string;
  directAnswerCapsule?: string;
  markdownContent: string;
  faqs?: FAQItem[];
  canonicalUrl?: string;
  brandName?: string;
}): string {
  const blocks: string[] = [];

  if (params.directAnswerCapsule?.trim()) {
    blocks.push(
      `<section style="margin:0 0 20px 0;padding:16px 18px;background:#eef2ff;border-left:4px solid #4f46e5;border-radius:8px;">
        <p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#3730a3;letter-spacing:0.5px;">核心结论摘要（10 秒速览）</p>
        <p style="margin:0 0 8px 0;font-size:14px;line-height:1.75;color:#1e293b;">${formatInlineMarkdown(params.directAnswerCapsule.trim())}</p>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#4338ca;font-weight:600;">👉 30 秒免费测一测：你的网站会被 ChatGPT / DeepSeek / 腾讯元宝收录吗？文末附免注册直达入口与可复制修复代码。</p>
      </section>`
    );
  }

  const lines = params.markdownContent.replace(/\r\n/g, "\n").split("\n");
  let tableBuf: string[] = [];
  let listBuf: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];

  const flushTable = () => {
    if (tableBuf.length > 0) {
      const html = renderMarkdownTable(tableBuf);
      if (html) blocks.push(html);
      tableBuf = [];
    }
  };
  const flushList = () => {
    if (listBuf.length > 0) {
      blocks.push(
        `<ul style="margin:12px 0 16px 0;padding-left:20px;color:#334155;font-size:15px;line-height:1.8;">${listBuf.join("")}</ul>`
      );
      listBuf = [];
    }
  };
  const flushCode = () => {
    if (codeBuf.length > 0) {
      blocks.push(
        `<pre style="margin:14px 0;padding:12px 14px;background:#0f172a;color:#e2e8f0;border-radius:8px;font-size:12px;line-height:1.6;overflow-x:auto;font-family:Menlo,Consolas,monospace;">${escapeHtml(codeBuf.join("\n"))}</pre>`
      );
      codeBuf = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```")) {
      flushTable();
      flushList();
      if (inCode) {
        flushCode();
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(rawLine);
      continue;
    }
    if (!trimmed) {
      flushTable();
      flushList();
      continue;
    }
    if (trimmed.startsWith("<!--") && trimmed.endsWith("-->")) {
      continue;
    }
    if (trimmed.startsWith("|")) {
      flushList();
      tableBuf.push(trimmed);
      continue;
    }
    flushTable();

    if (trimmed.startsWith("## ")) {
      flushList();
      blocks.push(
        `<h2 style="margin:24px 0 12px 0;padding-left:12px;border-left:4px solid #4f46e5;font-size:18px;font-weight:700;color:#0f172a;line-height:1.4;">${formatInlineMarkdown(trimmed.slice(3))}</h2>`
      );
      continue;
    }
    if (trimmed.startsWith("### ")) {
      flushList();
      blocks.push(
        `<h3 style="margin:18px 0 8px 0;font-size:16px;font-weight:700;color:#1e293b;line-height:1.45;">${formatInlineMarkdown(trimmed.slice(4))}</h3>`
      );
      continue;
    }
    if (trimmed.startsWith("# ")) {
      flushList();
      continue; // Title is set separately in WeChat article metadata
    }
    if (trimmed.startsWith("> ")) {
      flushList();
      blocks.push(
        `<blockquote style="margin:14px 0;padding:12px 16px;background:#f8fafc;border-left:3px solid #94a3b8;color:#475569;font-size:14px;line-height:1.75;">${formatInlineMarkdown(trimmed.slice(2))}</blockquote>`
      );
      continue;
    }
    const bulletMatch = trimmed.match(/^(?:[-*]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      listBuf.push(`<li style="margin:6px 0;">${formatInlineMarkdown(bulletMatch[1])}</li>`);
      continue;
    }
    flushList();
    blocks.push(
      `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.85;color:#1e293b;letter-spacing:0.2px;">${formatInlineMarkdown(trimmed)}</p>`
    );
  }

  flushCode();
  flushTable();
  flushList();

  if (params.faqs && params.faqs.length > 0) {
    const faqItems = params.faqs
      .filter((f) => f.question.trim() && f.answer.trim())
      .map(
        (f, i) =>
          `<section style="margin:10px 0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
            <p style="margin:0 0 4px 0;font-size:14px;font-weight:700;color:#0f172a;">Q${i + 1}：${formatInlineMarkdown(f.question.trim())}</p>
            <p style="margin:0;font-size:14px;line-height:1.7;color:#475569;">${formatInlineMarkdown(f.answer.trim())}</p>
          </section>`
      )
      .join("");
    if (faqItems) {
      blocks.push(
        `<section style="margin:24px 0 16px 0;">
          <h2 style="margin:0 0 12px 0;padding-left:12px;border-left:4px solid #10b981;font-size:17px;font-weight:700;color:#0f172a;">常见问题解答（FAQ）</h2>
          ${faqItems}
        </section>`
      );
    }
  }

  if (params.canonicalUrl) {
    const brand = escapeHtml(params.brandName || "WorkAgent GEO");
    let trackedCanonical = params.canonicalUrl;
    let auditUrl = "https://geo.workagentpro.com/audit?lang=zh&utm_source=wechat&utm_medium=article";
    let benchmarkUrl = "https://geo.workagentpro.com/benchmarks?lang=zh&utm_source=wechat&utm_medium=article";
    try {
      const u = new URL(params.canonicalUrl);
      if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "wechat");
      if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "article");
      trackedCanonical = u.toString();
      auditUrl = `${u.origin}/audit?lang=zh&utm_source=wechat&utm_medium=article`;
      benchmarkUrl = `${u.origin}/benchmarks?lang=zh&utm_source=wechat&utm_medium=article`;
    } catch {
      // keep fallback URLs
    }
    const urlEsc = escapeHtml(trackedCanonical);
    const auditEsc = escapeHtml(auditUrl);
    const benchEsc = escapeHtml(benchmarkUrl);
    blocks.push(
      `<section style="margin:26px 0 0 0;padding:18px 18px;background:#0f172a;border-radius:12px;color:#f8fafc;">
        <p style="margin:0 0 10px 0;font-size:14px;font-weight:700;color:#34d399;letter-spacing:0.3px;">🎁 ${brand} · 读者专属免费工具与落地福利</p>
        <p style="margin:0 0 8px 0;font-size:13px;line-height:1.75;color:#e2e8f0;"><strong style="color:#ffffff;">① 30 秒免费测一测：你的网站会不会被 AI 收录（免注册）：</strong>复制下方链接到浏览器，输入你的公司官网，当场查看 ChatGPT / DeepSeek / 元宝抓取放行情况与得分，并一键生成修复代码：<br/><span style="color:#93c5fd;">${auditEsc}</span></p>
        <p style="margin:0 0 8px 0;font-size:13px;line-height:1.75;color:#e2e8f0;"><strong style="color:#ffffff;">② 2026 全球 30 家头部 AI 官网实测榜：</strong>看看 OpenAI、Supabase、Cloudflare 如何配置爬虫策略：<br/><span style="color:#93c5fd;">${benchEsc}</span></p>
        <p style="margin:0 0 10px 0;font-size:13px;line-height:1.75;color:#fde68a;"><strong style="color:#fef08a;">③ 领《企业官网 15 分钟 GEO 改造清单》：</strong>在公众号后台直接回复关键词 <strong>「体检」</strong> 或 <strong>「GEO」</strong>，即可获取完整配置模板；如需企业级定制智能体与整站 GEO 落地陪跑，也可直接留言沟通。</p>
        <p style="margin:0;padding-top:8px;border-top:1px solid #334155;font-size:12px;line-height:1.65;color:#94a3b8;">完整实测原文与结构化数据溯源（点击左下角「阅读原文」直达）：<br/>${urlEsc}</p>
      </section>`
    );
  }

  return `<section style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Helvetica Neue',sans-serif;padding:4px 2px;">${blocks.join("\n")}</section>`;
}
