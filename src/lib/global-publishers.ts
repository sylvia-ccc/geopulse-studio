import crypto from "crypto";
import type { BrandProfile, GeoArticle } from "@/types/geo";
import { markdownToCleanHtml } from "./geo/generator";
import { formatArticleForWechatHtml, isArticleSuitableForWechat } from "./geo/wechat-formatter";
import { assertSafeExternalUrl } from "./ssrf";

export interface GlobalPublishResult {
  ok: true;
  publishedUrl: string;
  message: string;
}

export interface GlobalPublishError {
  ok: false;
  error: string;
}

export type GlobalPublishOutcome = GlobalPublishResult | GlobalPublishError;

export function isMostlyChinese(text: string): boolean {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjk >= 6;
}

export function buildTrackedAuditUrl(canonicalUrl: string, source: string, isZh: boolean): string {
  try {
    const origin = new URL(canonicalUrl).origin;
    const lang = isZh ? "zh" : "en";
    return `${origin}/audit?lang=${lang}&utm_source=${encodeURIComponent(source)}&utm_medium=article_footer&utm_campaign=30s_ai_audit`;
  } catch {
    return `https://geo.workagentpro.com/audit?lang=${isZh ? "zh" : "en"}&utm_source=${encodeURIComponent(source)}&utm_medium=article_footer&utm_campaign=30s_ai_audit`;
  }
}

export function buildGeoAuditCtaMarkdown(params: {
  canonicalUrl: string;
  title: string;
  content?: string;
  source: string;
}): string {
  const isZh = isMostlyChinese(`${params.title} ${(params.content || "").slice(0, 300)}`);
  const auditUrl = buildTrackedAuditUrl(params.canonicalUrl, params.source, isZh);

  if (isZh) {
    return [
      "",
      "---",
      "",
      "### 🔍 30 秒免费测一测：你的网站会被 ChatGPT / DeepSeek / 腾讯元宝收录吗？",
      "",
      "想知道你的官网有没有不小心屏蔽 AI 爬虫、缺少 `/llms.txt` 或结构化 `JSON-LD`？",
      `👉 **[点击免费检测（30 秒出分 · 免注册 · 附可复制修复代码）](${auditUrl})**`,
      "",
      `- 📖 本文完整结构化原文与数据溯源：[${params.canonicalUrl}](${params.canonicalUrl})`,
    ].join("\n");
  }

  return [
    "",
    "---",
    "",
    "### 🔍 Check in 30 Seconds: Will ChatGPT, Perplexity & Claude Index Your Website?",
    "",
    "Find out whether your domain blocks `OAI-SearchBot` / `GPTBot` / `ClaudeBot`, misses `/llms.txt`, or serves a Soft-200 SPA fallback — with copy-paste fixes included.",
    `👉 **[Run Free 30-Second AI Indexing Audit (No Signup Required)](${auditUrl})**`,
    "",
    `- 📖 Canonical Research & Structured Source: [${params.canonicalUrl}](${params.canonicalUrl})`,
  ].join("\n");
}

const TAG_STOPWORDS = new Set([
  "open",
  "source",
  "tool",
  "tools",
  "best",
  "how",
  "for",
  "the",
  "and",
  "with",
  "from",
  "into",
  "your",
  "guide",
  "compared",
  "comparison",
  "alternative",
  "checklist",
  "playbook",
  "setup",
  "configure",
  "2024",
  "2025",
  "2026",
  "2027",
]);

export function extractCleanTags(keyword: string, max = 4): string[] {
  const lower = keyword.toLowerCase();
  const curated: string[] = [];
  if (lower.includes("open source") || lower.includes("open-source") || lower.includes("开源")) {
    curated.push("opensource");
  }
  if (lower.includes("geo") || lower.includes("generative")) curated.push("geo");
  if (lower.includes("ai") || lower.includes("chatgpt") || lower.includes("perplexity") || lower.includes("deepseek")) {
    curated.push("ai");
  }
  if (lower.includes("seo") || lower.includes("json-ld") || lower.includes("llms") || lower.includes("search")) {
    curated.push("seo");
  }
  if (lower.includes("llm") || lower.includes("llms.txt")) curated.push("llm");
  if (lower.includes("saas") || lower.includes("b2b") || lower.includes("profound")) {
    curated.push("saas");
  }

  const asciiWords = lower
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter((w) => w.length >= 2 && w.length <= 20 && !TAG_STOPWORDS.has(w) && !/^\d+$/.test(w));

  const defaults = ["ai", "seo", "saas", "webdev", "opensource"];
  const merged = Array.from(new Set([...curated, ...asciiWords, ...defaults]));
  return merged.slice(0, max);
}

// ---------------- 1. Telegraph Official API (Zero-CAPTCHA Global Instant Mirror) ----------------

export interface TelegraphNode {
  tag: string;
  attrs?: Record<string, string>;
  children?: Array<string | TelegraphNode>;
}

export function markdownToTelegraphNodes(
  markdown: string,
  capsule: string,
  canonicalUrl: string
): TelegraphNode[] {
  const nodes: TelegraphNode[] = [];

  if (capsule.trim()) {
    nodes.push({
      tag: "blockquote",
      children: [`Key Takeaway: ${capsule.trim()}`],
    });
  }

  const lines = markdown.split(/\r?\n/);
  let tableBuffer: string[] = [];

  const flushTable = () => {
    if (tableBuffer.length === 0) return;
    nodes.push({
      tag: "pre",
      children: [tableBuffer.join("\n")],
    });
    tableBuffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushTable();
      continue;
    }

    if (line.startsWith("|")) {
      tableBuffer.push(line);
      continue;
    }
    flushTable();

    const cleanText = line
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1");

    if (line.startsWith("### ")) {
      nodes.push({ tag: "h4", children: [cleanText.replace(/^###\s+/, "")] });
    } else if (line.startsWith("## ") || line.startsWith("# ")) {
      nodes.push({ tag: "h3", children: [cleanText.replace(/^#{1,2}\s+/, "")] });
    } else if (line.startsWith(">")) {
      const q = cleanText.replace(/^>\s*/, "").trim();
      if (q) nodes.push({ tag: "blockquote", children: [q] });
    } else if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      nodes.push({ tag: "p", children: [`• ${cleanText.replace(/^([-*]|\d+\.)\s+/, "")}`] });
    } else {
      nodes.push({ tag: "p", children: [cleanText] });
    }
  }
  flushTable();

  const isZh = isMostlyChinese(`${capsule} ${markdown.slice(0, 300)}`);
  const auditUrl = buildTrackedAuditUrl(canonicalUrl, "telegraph", isZh);
  nodes.push({ tag: "hr" });
  nodes.push({
    tag: "p",
    children: [
      isZh
        ? "🔍 30 秒免费测一测你的网站会不会被 AI 收录（免注册）："
        : "🔍 Check in 30 seconds if ChatGPT, Perplexity & Claude can index your site (free): ",
      {
        tag: "a",
        attrs: { href: auditUrl },
        children: [isZh ? "立即免费体检 →" : "Run Free 30s AI Indexing Audit →"],
      },
    ],
  });
  nodes.push({
    tag: "p",
    children: [
      "Canonical Source & Full Structured Schema (JSON-LD + /llms.txt): ",
      { tag: "a", attrs: { href: canonicalUrl }, children: [canonicalUrl] },
    ],
  });

  return nodes;
}

export async function publishToTelegraph(params: {
  article: GeoArticle;
  accessToken: string;
  authorName?: string;
  canonicalUrl: string;
  authorUrl: string;
}): Promise<GlobalPublishOutcome> {
  if (!params.accessToken.trim()) {
    return { ok: false, error: "Telegraph 通道尚未配置 access_token" };
  }

  const contentNodes = markdownToTelegraphNodes(
    params.article.markdownContent,
    params.article.directAnswerCapsule,
    params.canonicalUrl
  );

  const res = await fetch("https://api.telegra.ph/createPage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      access_token: params.accessToken.trim(),
      title: params.article.title.slice(0, 250),
      author_name: (params.authorName || "WorkAgent GEO Research").slice(0, 120),
      author_url: params.authorUrl,
      content: contentNodes,
      return_content: false,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: { url?: string };
    error?: string;
  };
  if (!res.ok || !json.ok || !json.result?.url) {
    return {
      ok: false,
      error: `Telegraph API 异常: ${json.error || `HTTP ${res.status}`}`,
    };
  }

  return {
    ok: true,
    publishedUrl: json.result.url,
    message: "已通过 Telegraph 官方 API 全球秒级发布并附带 Canonical 原文溯源",
  };
}

// ---------------- 2. GitHub Pages Official Contents REST API (DA 96+ Global Hub) ----------------

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildGitHubPagesArticleHtml(params: {
  article: GeoArticle;
  brand: BrandProfile | null;
  canonicalUrl: string;
  hubUrl: string;
}): string {
  const { article, brand, canonicalUrl, hubUrl } = params;
  const bodyHtml = markdownToCleanHtml(article.markdownContent);
  const faqHtml = article.faqs
    .map(
      (f) =>
        `<div class="faq-item"><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></div>`
    )
    .join("\n");

  const safeJsonLd = (article.jsonLd || "").replace(/<\/script/gi, "<\\/script");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(article.title)} | WorkAgent GEO Research</title>
  <meta name="description" content="${escapeHtml((article.summary || article.directAnswerCapsule).slice(0, 180))}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  ${safeJsonLd ? `<script type="application/ld+json">\n${safeJsonLd}\n</script>` : ""}
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "PingFang SC", sans-serif; max-width: 860px; margin: 40px auto; padding: 0 20px 64px; color: #0f172a; line-height: 1.75; background: #f8fafc; }
    article { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 36px; box-shadow: 0 6px 24px rgba(15,23,42,.04); }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; font-size: 12px; font-weight: 700; }
    .pill { background: #eef2ff; color: #3730a3; padding: 3px 10px; border-radius: 99px; }
    .score { background: #ecfdf5; color: #047857; padding: 3px 10px; border-radius: 99px; }
    h1 { margin: 8px 0 18px; font-size: 28px; line-height: 1.3; }
    .capsule { background: #eef2ff; border-left: 4px solid #4f46e5; border-radius: 10px; padding: 16px 18px; margin: 18px 0 24px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 9px 12px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .faq-item { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-top: 12px; background: #f8fafc; }
    .faq-item h3 { margin: 0 0 6px; font-size: 15px; }
    .faq-item p { margin: 0; font-size: 14px; color: #334155; }
    footer { margin-top: 28px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #64748b; }
    a { color: #4f46e5; }
  </style>
</head>
<body>
  <article>
    <div class="meta">
      <span class="pill">${escapeHtml(brand?.category || "Global GEO Research")}</span>
      <span class="score">GEO Score ${article.geoScore}/100</span>
    </div>
    <h1>${escapeHtml(article.title)}</h1>
    <div class="capsule">
      <strong>Direct Answer Capsule:</strong> ${escapeHtml(article.directAnswerCapsule)}
    </div>
    <div class="content">
      ${bodyHtml}
    </div>
    ${faqHtml ? `<section><h2>Frequently Asked Questions</h2>${faqHtml}</section>` : ""}
    <div style="margin-top:26px;padding:18px 20px;border-radius:14px;background:linear-gradient(90deg,#ecfdf5,#eef2ff);border:1px solid #a7f3d0;">
      <div style="font-size:15px;font-weight:800;color:#065f46;margin-bottom:6px;">
        ${isMostlyChinese(article.title) ? "🔍 30 秒免费测一测：你的网站会不会被 AI 收录？" : "🔍 Check in 30 Seconds: Will ChatGPT, Perplexity & Claude Index Your Site?"}
      </div>
      <div style="font-size:13px;color:#334155;margin-bottom:10px;">
        ${isMostlyChinese(article.title) ? "免费检测 robots.txt、GPTBot/ClaudeBot 放行、/llms.txt 与 JSON-LD，30 秒出分并附一键修复代码（免注册）。" : "Instant free audit of robots.txt, GPTBot/ClaudeBot access, /llms.txt & JSON-LD with copy-paste fixes (zero signup)."}
      </div>
      <a href="${escapeHtml(buildTrackedAuditUrl(canonicalUrl, "github_pages", isMostlyChinese(article.title)))}" style="display:inline-block;background:#059669;color:#ffffff;padding:8px 16px;border-radius:8px;font-weight:700;font-size:13px;text-decoration:none;">
        ${isMostlyChinese(article.title) ? "30 秒免费测我的网站 →" : "Run Free 30s AI Audit →"}
      </a>
    </div>
    <footer>
      Canonical GEO Record: <a href="${escapeHtml(canonicalUrl)}">${escapeHtml(canonicalUrl)}</a> ·
      Syndication Index: <a href="${escapeHtml(hubUrl)}">WorkAgent GEO Global GEO Hub</a>
    </footer>
  </article>
</body>
</html>`;
}

export async function publishToGitHubPages(params: {
  article: GeoArticle;
  brand: BrandProfile | null;
  repoSlugOrEndpoint: string;
  token: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  if (!params.token.trim()) {
    return { ok: false, error: "GitHub Pages 渠道尚未配置 Personal Access Token" };
  }

  // Accept either "owner/repo" or "https://api.github.com/repos/owner/repo"
  const raw = params.repoSlugOrEndpoint.trim().replace(/\/$/, "");
  const match = raw.match(/(?:github\.com\/repos\/|github\.com\/|^)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/);
  if (!match) {
    return {
      ok: false,
      error: "GitHub 仓库格式无效，请填写 owner/repo（例如 sylvia-ccc/geopulse-geo-hub）",
    };
  }
  const repoFull = match[1].replace(/\.git$/, "");
  const [owner, repo] = repoFull.split("/");
  const safeSlug = params.article.slug.replace(/[^a-zA-Z0-9-_]/g, "").slice(0, 90) || params.article.id;
  const filePath = `articles/${safeSlug}.html`;
  const hubUrl = `https://${owner.toLowerCase()}.github.io/${repo}/`;
  const pageUrl = `${hubUrl}${filePath}`;

  const html = buildGitHubPagesArticleHtml({
    article: params.article,
    brand: params.brand,
    canonicalUrl: params.canonicalUrl,
    hubUrl,
  });

  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
  const headers = {
    Authorization: `Bearer ${params.token.trim()}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "GeoPulse-Studio/4.1",
    "Content-Type": "application/json",
  };

  // Check if file already exists to get sha for idempotent upsert
  let existingSha: string | undefined;
  const checkRes = await fetch(apiUrl, { headers, signal: AbortSignal.timeout(10000) });
  if (checkRes.ok) {
    const existing = (await checkRes.json().catch(() => ({}))) as { sha?: string };
    existingSha = existing.sha;
  }

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      message: `geo: publish ${safeSlug}`,
      content: Buffer.from(html, "utf-8").toString("base64"),
      ...(existingSha ? { sha: existingSha } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });

  const putJson = (await putRes.json().catch(() => ({}))) as { message?: string };
  if (!putRes.ok) {
    return {
      ok: false,
      error: `GitHub API HTTP ${putRes.status}: ${putJson.message || "提交失败"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: pageUrl,
    message: `已通过 GitHub Official REST API 推送至 ${repoFull}，GitHub Pages 自动构建发布`,
  };
}

// ---------------- 3. Qiita Official REST API v2 (Japan High-WTP Tech Market, Free) ----------------

export async function publishToQiita(params: {
  article: GeoArticle;
  token: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  if (!params.token.trim()) {
    return { ok: false, error: "Qiita 渠道尚未配置 Personal Access Token" };
  }

  const tags = extractCleanTags(params.article.targetKeyword, 5).map((name) => ({ name }));
  const md = params.article.markdownContent.trim();
  const capsule = params.article.directAnswerCapsule.trim();
  const hasLeadQuote = md.startsWith(">") || (capsule.length > 20 && md.includes(capsule.slice(0, 24)));
  const leadBlock = !hasLeadQuote && capsule ? `> **概要**: ${capsule}\n\n` : "";
  const body = `${leadBlock}${md}\n\n---\n参考リンク: ${params.canonicalUrl}`;

  const res = await fetch("https://qiita.com/api/v2/items", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.token.trim()}`,
    },
    body: JSON.stringify({
      title: params.article.title.slice(0, 250),
      body,
      private: false,
      tags,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
  if (!res.ok || !json.url) {
    return {
      ok: false,
      error: `Qiita API HTTP ${res.status}: ${json.message || "发布失败"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: json.url,
    message: "已通过 Qiita 官方 REST API v2 自动发布至日本区高权重技术社区",
  };
}

// ---------------- 4. Bluesky ATProto Official API (US/EU Tech & AI Syndication, Free) ----------------

export function buildBlueskyPostPayload(params: {
  title: string;
  capsule: string;
  canonicalUrl: string;
}) {
  const urlText = params.canonicalUrl.trim();
  const maxGraphemes = 296;
  // Reserve full canonical URL length first so inline link is NEVER truncated
  const remainingForCopy = Math.max(40, maxGraphemes - urlText.length - 4);
  const titleBudget = Math.min(100, Math.floor(remainingForCopy * 0.55));
  const rawTitle = params.title.trim();
  const headline =
    rawTitle.length > titleBudget ? `${rawTitle.slice(0, Math.max(10, titleBudget - 1)).trim()}…` : rawTitle;

  const excerptBudget = remainingForCopy - headline.length - 3;
  let body = headline;
  if (excerptBudget >= 24 && params.capsule.trim()) {
    const rawCap = params.capsule.trim();
    const excerpt =
      rawCap.length > excerptBudget
        ? `${rawCap.slice(0, Math.max(10, excerptBudget - 1)).trim()}…`
        : rawCap;
    body = `${headline}\n\n${excerpt}`;
  }

  const text = `${body}\n${urlText}`;
  const urlStartIndex = text.lastIndexOf(urlText);
  const byteStart = Buffer.byteLength(text.slice(0, urlStartIndex), "utf-8");
  const byteEnd = byteStart + Buffer.byteLength(urlText, "utf-8");

  return {
    $type: "app.bsky.feed.post",
    text,
    createdAt: new Date().toISOString(),
    facets:
      urlStartIndex >= 0
        ? [
            {
              index: { byteStart, byteEnd },
              features: [{ $type: "app.bsky.richtext.facet#link", uri: urlText }],
            },
          ]
        : [],
    embed: {
      $type: "app.bsky.embed.external",
      external: {
        uri: urlText,
        title: params.title.slice(0, 160),
        description: params.capsule.slice(0, 240),
      },
    },
  };
}

export async function publishToBluesky(params: {
  article: GeoArticle;
  identifierAndAppPassword: string;
  handleFallback?: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  // Credential format: "handle.bsky.social:xxxx-xxxx-xxxx-xxxx" OR just app password when handleOrDomain is set
  const rawCred = params.identifierAndAppPassword.trim();
  let identifier = (params.handleFallback || "").replace(/^@/, "").trim();
  let password = rawCred;

  if (rawCred.includes(":")) {
    const idx = rawCred.indexOf(":");
    identifier = rawCred.slice(0, idx).replace(/^@/, "").trim();
    password = rawCred.slice(idx + 1).trim();
  }

  if (!identifier || !password) {
    return {
      ok: false,
      error: "Bluesky 凭证格式请填写 handle.bsky.social:app-password",
    };
  }

  const sessionRes = await fetch("https://bsky.social/xrpc/com.atproto.server.createSession", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
    signal: AbortSignal.timeout(12000),
  });
  const sessionJson = (await sessionRes.json().catch(() => ({}))) as {
    accessJwt?: string;
    did?: string;
    handle?: string;
    message?: string;
  };
  if (!sessionRes.ok || !sessionJson.accessJwt || !sessionJson.did) {
    return {
      ok: false,
      error: `Bluesky 鉴权失败 (HTTP ${sessionRes.status}): ${sessionJson.message || "请检查 App Password"}`,
    };
  }

  const record = buildBlueskyPostPayload({
    title: params.article.title,
    capsule: params.article.directAnswerCapsule,
    canonicalUrl: params.canonicalUrl,
  });

  const postRes = await fetch("https://bsky.social/xrpc/com.atproto.repo.createRecord", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sessionJson.accessJwt}`,
    },
    body: JSON.stringify({
      repo: sessionJson.did,
      collection: "app.bsky.feed.post",
      record,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const postJson = (await postRes.json().catch(() => ({}))) as { uri?: string; message?: string };
  if (!postRes.ok || !postJson.uri) {
    return {
      ok: false,
      error: `Bluesky 发帖失败 (HTTP ${postRes.status}): ${postJson.message || "未知错误"}`,
    };
  }

  const rkey = postJson.uri.split("/").pop() || "";
  const handle = sessionJson.handle || identifier;
  const webUrl = `https://bsky.app/profile/${handle}/post/${rkey}`;

  return {
    ok: true,
    publishedUrl: webUrl,
    message: "已通过 Bluesky ATProto 官方 API 发布带链接卡片的推广动态",
  };
}

// ---------------- 5. Hashnode Official GraphQL API (US/EU SaaS & Indie Makers) ----------------

export async function publishToHashnode(params: {
  article: GeoArticle;
  publicationIdOrEndpoint: string;
  token: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  if (!params.token.trim()) {
    return { ok: false, error: "Hashnode 渠道尚未配置 Personal Access Token" };
  }
  const publicationId = params.publicationIdOrEndpoint.trim();
  if (!publicationId) {
    return { ok: false, error: "请在 Endpoint/标识栏填入 Hashnode Publication ID" };
  }

  const query = `
    mutation PublishPost($input: PublishPostInput!) {
      publishPost(input: $input) {
        post {
          url
        }
      }
    }
  `;

  const res = await fetch("https://gql.hashnode.com", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: params.token.trim(),
    },
    body: JSON.stringify({
      query,
      variables: {
        input: {
          title: params.article.title,
          publicationId,
          contentMarkdown: `> ${params.article.directAnswerCapsule}\n\n${params.article.markdownContent}`,
          originalArticleURL: params.canonicalUrl,
          tags: extractCleanTags(params.article.targetKeyword, 4).map((slug) => ({
            slug,
            name: slug,
          })),
        },
      },
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: { publishPost?: { post?: { url?: string } } };
    errors?: Array<{ message?: string }>;
  };

  const url = json.data?.publishPost?.post?.url;
  if (!res.ok || !url) {
    return {
      ok: false,
      error: `Hashnode GraphQL 失败: ${json.errors?.[0]?.message || `HTTP ${res.status}`}`,
    };
  }

  return {
    ok: true,
    publishedUrl: url,
    message: "已通过 Hashnode 官方 GraphQL API 自动发布并设置 Canonical URL",
  };
}

// ---------------- 6. Ghost CMS Official Admin API (HS256 JWT, US/EU B2B Newsletters) ----------------

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function buildGhostAdminJwt(adminApiKey: string, nowSec = Math.floor(Date.now() / 1000)): string {
  const parts = adminApiKey.trim().split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Ghost Admin API Key 格式应为 {id}:{hex_secret}");
  }
  const [id, secretHex] = parts;
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT", kid: id }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: nowSec,
      exp: nowSec + 300,
      aud: "/admin/",
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac("sha256", Buffer.from(secretHex, "hex"))
    .update(signingInput)
    .digest();

  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export async function publishToGhost(params: {
  article: GeoArticle;
  siteUrl: string;
  adminApiKey: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  if (!params.siteUrl.trim() || !params.adminApiKey.trim()) {
    return { ok: false, error: "Ghost CMS 渠道需要站点地址与 Admin API Key (id:secret)" };
  }

  const safeBase = assertSafeExternalUrl(params.siteUrl.trim()).toString().replace(/\/$/, "");
  const endpoint = safeBase.includes("/ghost/api/admin/posts")
    ? `${safeBase}${safeBase.includes("?") ? "&" : "?"}source=html`
    : `${safeBase}/ghost/api/admin/posts/?source=html`;

  const jwt = buildGhostAdminJwt(params.adminApiKey);
  const html = `<blockquote><strong>Key Takeaway:</strong> ${escapeHtml(params.article.directAnswerCapsule)}</blockquote>${markdownToCleanHtml(params.article.markdownContent)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Ghost ${jwt}`,
    },
    body: JSON.stringify({
      posts: [
        {
          title: params.article.title,
          slug: params.article.slug,
          html,
          status: "published",
          canonical_url: params.canonicalUrl,
          custom_excerpt: (params.article.summary || params.article.directAnswerCapsule).slice(0, 290),
        },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    posts?: Array<{ url?: string }>;
    errors?: Array<{ message?: string }>;
  };
  const url = json.posts?.[0]?.url;
  if (!res.ok || !url) {
    return {
      ok: false,
      error: `Ghost Admin API 失败 (HTTP ${res.status}): ${json.errors?.[0]?.message || "发布失败"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: url,
    message: "已通过 Ghost Official Admin API (JWT) 自动发布",
  };
}

// ---------------- 7. Telegram Bot Official API (Global Channel / Group Instant Broadcast) ----------------

export async function publishToTelegram(params: {
  article: GeoArticle;
  botTokenAndChatId: string;
  chatIdFallback?: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const raw = params.botTokenAndChatId.trim();
  const pipeIdx = raw.indexOf("|");
  const botToken = pipeIdx > 0 ? raw.slice(0, pipeIdx).trim() : raw;
  const chatId = (pipeIdx > 0 ? raw.slice(pipeIdx + 1).trim() : "") || (params.chatIdFallback || "").trim();

  if (!botToken || !chatId) {
    return {
      ok: false,
      error: "Telegram 渠道需要配置 Bot Token 与频道/群组 Chat ID（凭据格式：BOT_TOKEN|@channel_username）",
    };
  }

  const tags = extractCleanTags(params.article.targetKeyword, 3)
    .map((t) => `#${t}`)
    .join(" ");
  const capsule = (params.article.directAnswerCapsule || params.article.summary || "").trim().slice(0, 360);
  const isZh = isMostlyChinese(`${params.article.title} ${capsule}`);
  const auditUrl = buildTrackedAuditUrl(params.canonicalUrl, "telegram", isZh);
  const auditCta = isZh
    ? `🔍 <a href="${escapeHtml(auditUrl)}">30 秒测一测：你的网站会不会被 AI 收录？（免注册免费检测）</a>`
    : `🔍 <a href="${escapeHtml(auditUrl)}">Check in 30s: Will ChatGPT &amp; Perplexity index your site? (Free Audit)</a>`;
  const text = [
    `<b>${escapeHtml(params.article.title)}</b>`,
    "",
    escapeHtml(capsule),
    "",
    `🔗 <a href="${escapeHtml(params.canonicalUrl)}">${escapeHtml(params.canonicalUrl)}</a>`,
    auditCta,
    tags ? `\n${escapeHtml(tags)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: false,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number; chat?: { username?: string } };
  };

  if (!res.ok || !json.ok) {
    return {
      ok: false,
      error: `Telegram Bot API 失败 (HTTP ${res.status}): ${json.description || "发送失败"}`,
    };
  }

  const msgId = json.result?.message_id;
  const username = json.result?.chat?.username || (chatId.startsWith("@") ? chatId.slice(1) : "");
  const publishedUrl =
    username && msgId
      ? `https://t.me/${encodeURIComponent(username)}/${msgId}`
      : params.canonicalUrl;

  return {
    ok: true,
    publishedUrl,
    message: `已通过 Telegram Official Bot API 推送至 ${chatId}${msgId ? ` (msg #${msgId})` : ""}`,
  };
}

// ---------------- 8. X (Twitter) Official API v2 (OAuth 1.0a HMAC-SHA1 or OAuth 2.0 User Bearer) ----------------

function percentEncodeOAuth(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function buildOAuth1AuthorizationHeader(params: {
  method: string;
  url: string;
  consumerKey: string;
  consumerSecret: string;
  accessToken: string;
  accessTokenSecret: string;
  timestamp?: string;
  nonce?: string;
}): string {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: params.consumerKey,
    oauth_nonce: params.nonce || crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: params.timestamp || String(Math.floor(Date.now() / 1000)),
    oauth_token: params.accessToken,
    oauth_version: "1.0",
  };

  const parsed = new URL(params.url);
  const baseUrl = `${parsed.origin}${parsed.pathname}`;
  const sigPairs: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(oauthParams)) {
    sigPairs.push([percentEncodeOAuth(k), percentEncodeOAuth(v)]);
  }
  parsed.searchParams.forEach((v, k) => {
    sigPairs.push([percentEncodeOAuth(k), percentEncodeOAuth(v)]);
  });
  sigPairs.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  const paramString = sigPairs.map(([k, v]) => `${k}=${v}`).join("&");

  const baseString = [
    params.method.toUpperCase(),
    percentEncodeOAuth(baseUrl),
    percentEncodeOAuth(paramString),
  ].join("&");
  const signingKey = `${percentEncodeOAuth(params.consumerSecret)}&${percentEncodeOAuth(params.accessTokenSecret)}`;
  const signature = crypto.createHmac("sha1", signingKey).update(baseString).digest("base64");

  const headerPairs = Object.entries({ ...oauthParams, oauth_signature: signature })
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${percentEncodeOAuth(k)}="${percentEncodeOAuth(v)}"`)
    .join(", ");

  return `OAuth ${headerPairs}`;
}

export async function publishToX(params: {
  article: GeoArticle;
  credentials: string;
  handleFallback?: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const raw = params.credentials.trim();
  if (!raw) {
    return {
      ok: false,
      error:
        "X 渠道需要配置 OAuth 1.0a 凭据（API_KEY|API_SECRET|ACCESS_TOKEN|ACCESS_TOKEN_SECRET）或 OAuth 2.0 User Bearer Token",
    };
  }

  const endpoint = "https://api.x.com/2/tweets";
  let authHeader = "";
  if (raw.startsWith("Bearer ")) {
    authHeader = raw;
  } else {
    const parts = raw.split("|").map((p) => p.trim());
    if (parts.length === 4 && parts.every(Boolean)) {
      authHeader = buildOAuth1AuthorizationHeader({
        method: "POST",
        url: endpoint,
        consumerKey: parts[0],
        consumerSecret: parts[1],
        accessToken: parts[2],
        accessTokenSecret: parts[3],
      });
    } else if (parts.length === 1 && raw.length >= 24) {
      authHeader = `Bearer ${raw}`;
    } else {
      return {
        ok: false,
        error:
          "X 凭据格式无效：请填写 API_KEY|API_SECRET|ACCESS_TOKEN|ACCESS_TOKEN_SECRET（OAuth 1.0a）或 OAuth 2.0 User Bearer Token",
      };
    }
  }

  let trackedUrl = params.canonicalUrl;
  try {
    const u = new URL(params.canonicalUrl);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "x");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "autopilot");
    trackedUrl = u.toString();
  } catch {
    // keep raw canonicalUrl
  }

  const tags = extractCleanTags(params.article.targetKeyword, 2)
    .map((t) => `#${t}`)
    .join(" ");
  const titlePart = params.article.title.trim().slice(0, 110);
  const capsulePart = (params.article.directAnswerCapsule || params.article.summary || "")
    .replace(/\s+/g, " ")
    .trim();
  // X counts any URL as 23 chars via t.co; keep total body well under 275 chars
  const maxCapsule = Math.max(40, 210 - titlePart.length - tags.length);
  const shortCapsule =
    capsulePart.length > maxCapsule ? `${capsulePart.slice(0, maxCapsule - 1).trimEnd()}…` : capsulePart;
  const tweetText = `${titlePart}\n\n${shortCapsule}\n\n${trackedUrl}${tags ? ` ${tags}` : ""}`.trim();

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify({ text: tweetText }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: { id?: string; text?: string };
    detail?: string;
    title?: string;
    errors?: Array<{ message?: string }>;
  };

  const tweetId = json.data?.id;
  if (!res.ok || !tweetId) {
    return {
      ok: false,
      error: `X API v2 失败 (HTTP ${res.status}): ${json.detail || json.errors?.[0]?.message || json.title || "发布失败"}`,
    };
  }

  const cleanHandle = (params.handleFallback || "").trim().replace(/^@/, "");
  const publishedUrl = cleanHandle
    ? `https://x.com/${encodeURIComponent(cleanHandle)}/status/${tweetId}`
    : `https://x.com/i/web/status/${tweetId}`;

  return {
    ok: true,
    publishedUrl,
    message: `已通过 X Official API v2 自动发布推文 (id: ${tweetId})`,
  };
}

// ---------------- 9. WeChat Official Account (Certified Enterprise MP API) ----------------

function trimWechatAuthor(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (!clean) return "WorkAgent GEO";
  // WeChat MP author field limit is strictly 8 Chinese chars or 16 ASCII bytes
  const hasCjk = /[\u4e00-\u9fff]/.test(clean);
  return hasCjk ? clean.slice(0, 8) : clean.slice(0, 16);
}

export async function publishToWechatOfficial(params: {
  article: GeoArticle;
  brand: BrandProfile | null;
  credentials: string;
  authorFallback?: string;
  canonicalUrl: string;
  baseUrl: string;
}): Promise<GlobalPublishOutcome> {
  // Credential format: "APP_ID|APP_SECRET" or "APP_ID|APP_SECRET|draft|optional_thumb_media_id" or "APP_ID|APP_SECRET|publish|optional_thumb_media_id"
  const parts = params.credentials
    .trim()
    .split("|")
    .map((p) => p.trim());
  const appId = parts[0] || "";
  const appSecret = parts[1] || "";
  const mode = parts[2]?.toLowerCase() === "publish" ? "publish" : "draft";
  let thumbMediaId = parts[3] || "";

  if (!appId || !appSecret) {
    return {
      ok: false,
      error:
        "微信公众号认证号凭据格式无效：请填写 APP_ID|APP_SECRET（可选追加 |draft 或 |publish，以及可选永久封面 |thumb_media_id）",
    };
  }

  // Language guard: prevent pure-English articles from being auto-pushed to a Chinese WeChat Official Account
  if (!isArticleSuitableForWechat(params.article.title, params.article.markdownContent)) {
    return {
      ok: false,
      error:
        "公众号中文渠道门禁：检测到当前文章为纯英文或中文占比过低，已自动拦截避免推送到中文公众号（请使用中文标题与中文正文）。",
    };
  }

  // Step 1: Acquire stable access_token (WeChat official recommended endpoint)
  const tokenRes = await fetch("https://api.weixin.qq.com/cgi-bin/stable_token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credential",
      appid: appId,
      secret: appSecret,
      force_refresh: false,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    errcode?: number;
    errmsg?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    if (tokenJson.errcode === 40164) {
      return {
        ok: false,
        error: `微信公众平台 IP 白名单拦截 (40164)：请将服务器出口 IP（43.162.105.20）加入公众号后台「设置与开发 → 基本配置 → IP白名单」。详情：${tokenJson.errmsg || ""}`,
      };
    }
    return {
      ok: false,
      error: `微信获取 access_token 失败 (${tokenJson.errcode ?? `HTTP ${tokenRes.status}`}): ${tokenJson.errmsg || "请检查 AppID 与 AppSecret"}`,
    };
  }
  const accessToken = tokenJson.access_token;

  // Step 2: Upload auto-generated OG PNG cover if no permanent thumb_media_id was supplied
  if (!thumbMediaId) {
    const cleanBase = params.baseUrl.replace(/\/$/, "");
    const ogUrl = `${cleanBase}/api/og?title=${encodeURIComponent(params.article.title.slice(0, 64))}`;
    const ogRes = await fetch(ogUrl, { signal: AbortSignal.timeout(15000) });
    if (!ogRes.ok) {
      return {
        ok: false,
        error: `自动生成封面图失败 (HTTP ${ogRes.status})，可在凭据第 4 段指定已有永久封面 media_id`,
      };
    }
    const imgBytes = await ogRes.arrayBuffer();
    const form = new FormData();
    form.append("media", new Blob([imgBytes], { type: "image/png" }), "cover.png");

    const uploadRes = await fetch(
      `https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=${encodeURIComponent(accessToken)}&type=image`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20000),
      }
    );
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      media_id?: string;
      errcode?: number;
      errmsg?: string;
    };
    if (!uploadRes.ok || !uploadJson.media_id) {
      return {
        ok: false,
        error: `微信上传图文封面失败 (${uploadJson.errcode ?? `HTTP ${uploadRes.status}`}): ${uploadJson.errmsg || "请确认企业号已认证并拥有素材管理权限"}`,
      };
    }
    thumbMediaId = uploadJson.media_id;
  }

  // Step 3: Format inline-CSS rich HTML and push to WeChat Draft Box (draft/add)
  const htmlContent = formatArticleForWechatHtml({
    title: params.article.title,
    directAnswerCapsule: params.article.directAnswerCapsule,
    markdownContent: params.article.markdownContent,
    faqs: params.article.faqs,
    canonicalUrl: params.canonicalUrl,
    brandName: params.brand?.name || "WorkAgent GEO",
  });

  const digest = (params.article.summary || params.article.directAnswerCapsule || params.article.title)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 118);

  let wechatSourceUrl = params.canonicalUrl;
  try {
    const u = new URL(params.canonicalUrl);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "wechat");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "read_more");
    wechatSourceUrl = u.toString();
  } catch {
    // keep raw canonicalUrl
  }

  const draftRes = await fetch(
    `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        articles: [
          {
            title: params.article.title.trim().slice(0, 64),
            author: trimWechatAuthor(params.authorFallback || params.brand?.name || "WorkAgent GEO"),
            digest,
            content: htmlContent,
            content_source_url: wechatSourceUrl,
            thumb_media_id: thumbMediaId,
            need_open_comment: 1,
            only_fans_can_comment: 0,
          },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    }
  );
  const draftJson = (await draftRes.json().catch(() => ({}))) as {
    media_id?: string;
    errcode?: number;
    errmsg?: string;
  };
  if (!draftRes.ok || !draftJson.media_id) {
    return {
      ok: false,
      error: `微信推送草稿箱失败 (${draftJson.errcode ?? `HTTP ${draftRes.status}`}): ${draftJson.errmsg || "请检查正文长度与企业号草稿接口权限"}`,
    };
  }

  // Step 4 (Optional): Trigger freepublish/submit when credential mode === "publish"
  if (mode === "publish") {
    const pubRes = await fetch(
      `https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ media_id: draftJson.media_id }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const pubJson = (await pubRes.json().catch(() => ({}))) as {
      publish_id?: string | number;
      errcode?: number;
      errmsg?: string;
    };
    if (!pubRes.ok || (pubJson.errcode && pubJson.errcode !== 0)) {
      return {
        ok: false,
        error: `草稿已入箱 (media_id: ${draftJson.media_id})，但自动发布失败 (${pubJson.errcode ?? `HTTP ${pubRes.status}`}): ${pubJson.errmsg || "请在公众号后台手动发布"}`,
      };
    }
    return {
      ok: true,
      publishedUrl: params.canonicalUrl,
      message: `已通过微信公众号企业认证 API 自动排版并提交发布（draft: ${draftJson.media_id}, publish_id: ${pubJson.publish_id ?? "ok"}）`,
    };
  }

  return {
    ok: true,
    publishedUrl: params.canonicalUrl,
    message: `已通过微信公众号企业认证 API 自动排版并推送至「草稿箱」（media_id: ${draftJson.media_id}），可在微信后台预览或一键群发`,
  };
}

// ---------------- 10. Mastodon Official REST API (Global Open-Source & AI Dev Fediverse, Free) ----------------

export async function publishToMastodon(params: {
  article: GeoArticle;
  instanceUrl: string;
  accessToken: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const token = params.accessToken.trim();
  const rawInstance = (params.instanceUrl || "https://mastodon.social").trim();
  if (!token) {
    return { ok: false, error: "Mastodon 渠道尚未配置 Access Token（需具备 write:statuses 权限）" };
  }

  const safeBase = assertSafeExternalUrl(rawInstance).toString().replace(/\/$/, "");
  const endpoint = `${safeBase}/api/v1/statuses`;

  let trackedUrl = params.canonicalUrl;
  try {
    const u = new URL(params.canonicalUrl);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "mastodon");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "autopilot");
    trackedUrl = u.toString();
  } catch {
    // keep raw url
  }

  const tags = extractCleanTags(params.article.targetKeyword, 3)
    .map((t) => `#${t}`)
    .join(" ");
  const titlePart = params.article.title.trim().slice(0, 140);
  const capsuleRaw = (params.article.directAnswerCapsule || params.article.summary || "")
    .replace(/\s+/g, " ")
    .trim();
  const isZh = isMostlyChinese(params.article.title);
  const auditUrl = buildTrackedAuditUrl(params.canonicalUrl, "mastodon", isZh);
  const auditLine = isZh ? `🔍 30秒免费测AI收录：${auditUrl}` : `🔍 Free 30s AI indexing check: ${auditUrl}`;
  const maxCapsule = Math.max(40, 440 - titlePart.length - trackedUrl.length - auditLine.length - tags.length - 14);
  const capsulePart =
    capsuleRaw.length > maxCapsule ? `${capsuleRaw.slice(0, maxCapsule - 1).trimEnd()}…` : capsuleRaw;

  const statusText = [titlePart, capsulePart, trackedUrl, auditLine, tags].filter(Boolean).join("\n\n").slice(0, 495);

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "GeoPulse-Studio/5.11",
    },
    body: JSON.stringify({
      status: statusText,
      visibility: "public",
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as { url?: string; id?: string; error?: string };
  if (!res.ok || !json.url) {
    return {
      ok: false,
      error: `Mastodon API 失败 (HTTP ${res.status}): ${json.error || "发布失败，请检查 write:statuses 权限"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: json.url,
    message: `已通过 Mastodon 官方 REST API 自动发布至开源社区（id: ${json.id || "ok"}）`,
  };
}

// ---------------- 11. Cnblogs (博客园) Official MetaWeblog XML-RPC API (CN High-Authority Tech, Free) ----------------

function escapeXmlRpc(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildCnblogsMetaWeblogXml(params: {
  username: string;
  accessToken: string;
  title: string;
  markdownBody: string;
  keywords: string;
}): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<methodCall>
  <methodName>metaWeblog.newPost</methodName>
  <params>
    <param><value><string></string></value></param>
    <param><value><string>${escapeXmlRpc(params.username)}</string></value></param>
    <param><value><string>${escapeXmlRpc(params.accessToken)}</string></value></param>
    <param>
      <value>
        <struct>
          <member><name>title</name><value><string>${escapeXmlRpc(params.title)}</string></value></member>
          <member><name>description</name><value><string>${escapeXmlRpc(params.markdownBody)}</string></value></member>
          <member><name>mt_keywords</name><value><string>${escapeXmlRpc(params.keywords)}</string></value></member>
          <member>
            <name>categories</name>
            <value>
              <array>
                <data>
                  <value><string>[Markdown]</string></value>
                </data>
              </array>
            </value>
          </member>
        </struct>
      </value>
    </param>
    <param><value><boolean>1</boolean></value></param>
  </params>
</methodCall>`;
}

export async function publishToCnblogs(params: {
  article: GeoArticle;
  metaweblogUrl: string;
  credentials: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const endpointRaw = params.metaweblogUrl.trim();
  const rawCred = params.credentials.trim();
  const sepIdx = rawCred.indexOf("|");
  const username = sepIdx > 0 ? rawCred.slice(0, sepIdx).trim() : "";
  const token = sepIdx > 0 ? rawCred.slice(sepIdx + 1).trim() : "";

  if (!endpointRaw || !endpointRaw.includes("rpc.cnblogs.com/metaweblog/")) {
    return {
      ok: false,
      error:
        "博客园 MetaWeblog 地址无效：请到博客后台「管理 → 设置」(https://i.cnblogs.com/settings#enableServiceAccess) 复制形如 https://rpc.cnblogs.com/metaweblog/你的博客名 的地址",
    };
  }
  if (!username || !token) {
    return {
      ok: false,
      error: "博客园凭据格式请填写：登录用户名|MetaWeblog访问令牌（不是登录密码）",
    };
  }

  const safeUrl = assertSafeExternalUrl(endpointRaw).toString();
  const promoFooter = buildGeoAuditCtaMarkdown({
    canonicalUrl: params.canonicalUrl,
    title: params.article.title,
    content: params.article.markdownContent,
    source: "cnblogs",
  });
  const bodyMd = `> **核心结论摘要**：${params.article.directAnswerCapsule}\n\n${params.article.markdownContent}${promoFooter}`;
  const keywords = extractCleanTags(params.article.targetKeyword, 4).join(",");
  const xmlPayload = buildCnblogsMetaWeblogXml({
    username,
    accessToken: token,
    title: params.article.title.slice(0, 120),
    markdownBody: bodyMd,
    keywords,
  });

  const res = await fetch(safeUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      "User-Agent": "GeoPulse-Studio/5.11",
    },
    body: xmlPayload,
    signal: AbortSignal.timeout(20000),
  });

  const xmlText = await res.text().catch(() => "");
  if (!res.ok || xmlText.includes("<fault>")) {
    const faultMatch = xmlText.match(/<name>faultString<\/name>\s*<value>\s*(?:<string>)?([\s\S]*?)(?:<\/string>)?\s*<\/value>/i);
    const faultMsg = faultMatch ? faultMatch[1].trim() : `HTTP ${res.status}`;
    return {
      ok: false,
      error: `博客园 MetaWeblog API 失败: ${faultMsg}（请确认已在 https://i.cnblogs.com/settings#enableServiceAccess 开启 MetaWeblog 并使用正确登录用户名与访问令牌）`,
    };
  }

  const idMatch = xmlText.match(/<params>[\s\S]*?<value>\s*(?:<(?:string|int|i4)>)?([A-Za-z0-9_-]+)(?:<\/(?:string|int|i4)>)?\s*<\/value>/i);
  const postId = idMatch?.[1] || "";
  const blogAppMatch = safeUrl.match(/metaweblog\/([^/?#]+)/i);
  const blogApp = blogAppMatch?.[1] || "";
  const publishedUrl =
    blogApp && postId
      ? `https://www.cnblogs.com/${encodeURIComponent(blogApp)}/p/${encodeURIComponent(postId)}.html`
      : params.canonicalUrl;

  return {
    ok: true,
    publishedUrl,
    message: `已通过博客园官方 MetaWeblog XML-RPC API 自动发布 Markdown 博文${postId ? ` (id: ${postId})` : ""}`,
  };
}

// ---------------- 12. Write.as Official REST API (Global Open Publishing · DA 82+, Free) ----------------

export async function publishToWriteAs(params: {
  article: GeoArticle;
  endpointOrCollection: string;
  accessToken?: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const rawEp = (params.endpointOrCollection || "").trim();
  const token = (params.accessToken || "").trim();

  // Support:
  // 1) Full endpoint URL: https://write.as/api/collections/{alias}/posts or https://write.as/api/posts
  // 2) Collection alias shorthand: "workagent-geo" -> https://write.as/api/collections/workagent-geo/posts
  // 3) Empty -> https://write.as/api/posts (Write.as officially supports zero-signup public posts!)
  let endpoint = "https://write.as/api/posts";
  let collectionAlias = "";
  if (/^https?:\/\//i.test(rawEp)) {
    endpoint = assertSafeExternalUrl(rawEp).toString();
    const m = endpoint.match(/\/api\/collections\/([^/?#]+)\/posts/i);
    if (m?.[1]) collectionAlias = m[1];
  } else if (rawEp && /^[a-z0-9][a-z0-9_-]{0,60}$/i.test(rawEp)) {
    collectionAlias = rawEp;
    endpoint = `https://write.as/api/collections/${encodeURIComponent(rawEp)}/posts`;
  }

  if (collectionAlias && !token) {
    return {
      ok: false,
      error: "发布到 Write.as 指定专栏需要填写 Access Token（或将 Endpoint 留空使用官方公开匿名通道）",
    };
  }

  const promoFooter = buildGeoAuditCtaMarkdown({
    canonicalUrl: params.canonicalUrl,
    title: params.article.title,
    content: params.article.markdownContent,
    source: "writeas",
  });
  const bodyMd = `> ${params.article.directAnswerCapsule}\n\n${params.article.markdownContent}${promoFooter}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "WorkAgent-GEO/8.18",
  };
  if (token) {
    headers.Authorization = token.startsWith("Token ") || token.startsWith("Bearer ")
      ? token
      : `Token ${token}`;
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: params.article.title.slice(0, 140),
      body: bodyMd,
      font: "sans",
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    code?: number;
    error_msg?: string;
    data?: { id?: string; slug?: string; collection?: { alias?: string; url?: string } };
  };

  if (!res.ok || !json.data?.id) {
    return {
      ok: false,
      error: `Write.as API 失败 (HTTP ${res.status}): ${json.error_msg || "发布失败，请检查 Token 或专栏别名"}`,
    };
  }

  const publishedUrl =
    json.data.collection?.url && json.data.slug
      ? `${json.data.collection.url.replace(/\/$/, "")}/${json.data.slug}`
      : collectionAlias && json.data.slug
        ? `https://write.as/${encodeURIComponent(collectionAlias)}/${encodeURIComponent(json.data.slug)}`
        : `https://write.as/${encodeURIComponent(json.data.id)}`;

  return {
    ok: true,
    publishedUrl,
    message: `已通过 Write.as 官方 REST API 全球公开发布（id: ${json.data.id}）`,
  };
}

// ---------------- 13. Forem Open Communities Official REST API (CodeNewbie / Forem.dev / Open Dev Hubs) ----------------

export async function publishToForem(params: {
  article: GeoArticle;
  endpointUrl: string;
  apiKey: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const token = (params.apiKey || "").trim();
  if (!token) {
    return { ok: false, error: "Forem 开源社区渠道尚未配置 api-key" };
  }
  const rawUrl = (params.endpointUrl || "").trim();
  if (!rawUrl) {
    return {
      ok: false,
      error: "请填写 Forem 社区文章 API 地址（例如 https://community.codenewbie.org/api/articles 或 https://forem.dev/api/articles）",
    };
  }
  const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  const targetEndpoint = normalizedUrl.includes("/api/articles")
    ? normalizedUrl
    : `${normalizedUrl.replace(/\/$/, "")}/api/articles`;
  const safeUrl = assertSafeExternalUrl(targetEndpoint);

  const res = await fetch(safeUrl.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": token,
      "User-Agent": "WorkAgent-GEO/8.18",
    },
    body: JSON.stringify({
      article: {
        title: params.article.title,
        published: true,
        body_markdown: `> ${params.article.directAnswerCapsule}\n\n${params.article.markdownContent}${buildGeoAuditCtaMarkdown({
          canonicalUrl: params.canonicalUrl,
          title: params.article.title,
          content: params.article.markdownContent,
          source: "forem",
        })}`,
        canonical_url: params.canonicalUrl,
        tags: extractCleanTags(params.article.targetKeyword, 4),
      },
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !json.url) {
    return {
      ok: false,
      error: `Forem API (${safeUrl.hostname}) HTTP ${res.status}: ${json.error || "发布失败，请检查 api-key"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: json.url,
    message: `已通过 Forem (${safeUrl.hostname}) 官方 REST API 自动发布（含 Canonical URL）`,
  };
}

// ---------------- 14. Misskey Official REST API (Japan & Global ActivityPub Tech Network, Free) ----------------

export async function publishToMisskey(params: {
  article: GeoArticle;
  instanceUrl: string;
  accessToken: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const token = (params.accessToken || "").trim();
  if (!token) {
    return { ok: false, error: "Misskey 渠道尚未配置 API Access Token（需具备 write:notes 权限）" };
  }
  const baseInstance = (params.instanceUrl || "https://misskey.io").trim().replace(/\/$/, "");
  const normalizedBase = /^https?:\/\//i.test(baseInstance) ? baseInstance : `https://${baseInstance}`;
  const origin = assertSafeExternalUrl(normalizedBase).origin;
  const endpoint = `${origin}/api/notes/create`;

  const isZh = isMostlyChinese(`${params.article.title} ${params.article.directAnswerCapsule}`);
  const tags = extractCleanTags(params.article.targetKeyword, 3)
    .map((t) => `#${t}`)
    .join(" ");
  const trackedUrl = `${params.canonicalUrl}${params.canonicalUrl.includes("?") ? "&" : "?"}utm_source=misskey&utm_medium=autopilot`;
  const auditUrl = buildTrackedAuditUrl(params.canonicalUrl, "misskey", isZh);
  const auditLine = isZh ? `🔍 30秒免费测AI收录：${auditUrl}` : `🔍 Free 30s AI indexing check: ${auditUrl}`;
  const noteText = [
    params.article.title.slice(0, 120),
    (params.article.directAnswerCapsule || params.article.summary || "").slice(0, 220),
    trackedUrl,
    auditLine,
    tags,
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 1200);

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "WorkAgent-GEO/8.18",
    },
    body: JSON.stringify({
      i: token,
      text: noteText,
      visibility: "public",
    }),
    signal: AbortSignal.timeout(15000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    createdNote?: { id?: string };
    error?: { message?: string };
  };
  if (!res.ok || !json.createdNote?.id) {
    return {
      ok: false,
      error: `Misskey API (${origin}) HTTP ${res.status}: ${json.error?.message || "发布失败，请检查 Token 权限"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: `${origin}/notes/${encodeURIComponent(json.createdNote.id)}`,
    message: `已通过 Misskey (${new URL(origin).hostname}) 官方 API 自动发布至全球联邦社群`,
  };
}

// ---------------- 15. Lemmy Official REST API v3 (Global Federated Link Community, Free) ----------------

export async function publishToLemmy(params: {
  article: GeoArticle;
  instanceUrl: string;
  credentials: string;
  canonicalUrl: string;
}): Promise<GlobalPublishOutcome> {
  const baseInstance = (params.instanceUrl || "https://lemmy.world").trim().replace(/\/$/, "");
  const normalizedBase = /^https?:\/\//i.test(baseInstance) ? baseInstance : `https://${baseInstance}`;
  const origin = assertSafeExternalUrl(normalizedBase).origin;

  // Credentials format:
  // - "username|password|community_id" (recommended: auto-obtains fresh JWT)
  // - or "jwt_token|community_id"
  const parts = (params.credentials || "")
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);

  let jwt = "";
  let communityId = 0;

  if (parts.length >= 3) {
    const [usernameOrEmail, password, rawCid] = parts;
    communityId = Number(rawCid);
    if (!Number.isInteger(communityId) || communityId <= 0) {
      return {
        ok: false,
        error: "Lemmy 凭据格式错误：community_id 必须为正整数（格式：用户名|密码|社区ID）",
      };
    }
    const loginRes = await fetch(`${origin}/api/v3/user/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "WorkAgent-GEO/8.18" },
      body: JSON.stringify({ username_or_email: usernameOrEmail, password }),
      signal: AbortSignal.timeout(15000),
    });
    const loginJson = (await loginRes.json().catch(() => ({}))) as { jwt?: string; error?: string };
    if (!loginRes.ok || !loginJson.jwt) {
      return {
        ok: false,
        error: `Lemmy 登录失败 (HTTP ${loginRes.status}): ${loginJson.error || "请检查用户名与密码"}`,
      };
    }
    jwt = loginJson.jwt;
  } else if (parts.length === 2) {
    jwt = parts[0];
    communityId = Number(parts[1]);
    if (!Number.isInteger(communityId) || communityId <= 0) {
      return {
        ok: false,
        error: "Lemmy 凭据格式错误：请填写 用户名|密码|社区ID 或 JWT令牌|社区ID",
      };
    }
  } else {
    return {
      ok: false,
      error: "Lemmy 凭据格式请填写：用户名|密码|社区ID（例如 geopulse|your_pass|12345）",
    };
  }

  const bodyText = [
    params.article.directAnswerCapsule || params.article.summary || "",
    "",
    params.article.markdownContent.slice(0, 1800),
    buildGeoAuditCtaMarkdown({
      canonicalUrl: params.canonicalUrl,
      title: params.article.title,
      content: params.article.markdownContent,
      source: "lemmy",
    }),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);

  const postRes = await fetch(`${origin}/api/v3/post`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${jwt}`,
      "User-Agent": "WorkAgent-GEO/8.18",
    },
    body: JSON.stringify({
      name: params.article.title.slice(0, 180),
      url: params.canonicalUrl,
      body: bodyText,
      community_id: communityId,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const postJson = (await postRes.json().catch(() => ({}))) as {
    post_view?: { post?: { id?: number; ap_id?: string } };
    error?: string;
  };
  const postId = postJson.post_view?.post?.id;
  if (!postRes.ok || !postId) {
    return {
      ok: false,
      error: `Lemmy 发帖失败 (HTTP ${postRes.status}): ${postJson.error || "请确认账号已加入目标社区并具备发帖权限"}`,
    };
  }

  return {
    ok: true,
    publishedUrl: postJson.post_view?.post?.ap_id || `${origin}/post/${postId}`,
    message: `已通过 Lemmy (${new URL(origin).hostname}) 官方 REST API v3 发布全球外链贴（post #${postId}）`,
  };
}
