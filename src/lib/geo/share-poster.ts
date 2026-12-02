"use client";

export interface SiteAuditPosterInput {
  locale: "zh" | "en";
  domain: string;
  score: number;
  grade: string;
  checks: {
    hasLlmsTxt: boolean;
    hasJsonLd: boolean;
    isSsrRich: boolean;
    hasSitemapXml: boolean;
    hasRobotsTxt: boolean;
  };
  blockedBotsCount: number;
  leaderName?: string;
  leaderScore?: number;
  sectorName?: string;
}

export interface PeerRankPosterInput {
  locale: "zh" | "en";
  companyName: string;
  domain: string;
  industryLabel: string;
  rank: number;
  totalPeers: number;
  percentile: number;
  score: number;
  grade: string;
  sectorAvgScore: number;
  peerAboveName?: string;
  peerAboveScore?: number;
  projectedRank: number;
  projectedScore: number;
  topGaps: Array<{ title: string; pointsGain: number }>;
}

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", sans-serif';

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 2 && ctx.measureText(cut + "…").width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return cut + "…";
}

function scoreColor(score: number): string {
  if (score >= 85) return "#34d399";
  if (score >= 65) return "#fbbf24";
  return "#fb7185";
}

export function buildSiteAuditPosterDataUrl(input: SiteAuditPosterInput): string {
  const W = 900;
  const H = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const isEn = input.locale === "en";
  const cleanDomain = input.domain.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  const accent = scoreColor(input.score);

  // Dark gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(0.5, "#1e1b4b");
  bg.addColorStop(1, "#0f172a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(W * 0.8, 180, 20, W * 0.8, 180, 360);
  glow.addColorStop(0, "rgba(16, 185, 129, 0.22)");
  glow.addColorStop(1, "rgba(16, 185, 129, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 600);

  // Header badge
  drawRoundRect(ctx, 56, 54, isEn ? 390 : 370, 44, 22);
  ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#6ee7b7";
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.fillText(
    isEn ? "WorkAgent GEO · AI Search Readiness" : "WorkAgent GEO · 官网 AI 搜索体检战报",
    78,
    83
  );

  // Date
  ctx.fillStyle = "#94a3b8";
  ctx.font = `600 18px ${FONT_STACK}`;
  const today = new Date().toISOString().slice(0, 10);
  ctx.fillText(today, W - 56 - ctx.measureText(today).width, 82);

  // Domain headline
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 44px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, cleanDomain, W - 112), 56, 168);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `500 22px ${FONT_STACK}`;
  ctx.fillText(
    isEn
      ? "Live AI Crawler & Machine-Readability Score (ChatGPT / Claude / Perplexity)"
      : "2026 主流 AI 搜索引擎（豆包 / DeepSeek / ChatGPT）收录就绪度实测",
    56,
    210
  );

  // Hero Score Card
  drawRoundRect(ctx, 56, 250, W - 112, 240, 28);
  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `900 128px ${FONT_STACK}`;
  ctx.fillText(String(input.score), 92, 412);

  const scoreWidth = ctx.measureText(String(input.score)).width;
  ctx.fillStyle = "#94a3b8";
  ctx.font = `700 34px ${FONT_STACK}`;
  ctx.fillText("/ 100", 104 + scoreWidth, 408);

  // Grade pill
  drawRoundRect(ctx, W - 245, 296, 150, 146, 24);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 22px ${FONT_STACK}`;
  const gradeTitle = isEn ? "GRADE" : "综合评级";
  ctx.fillText(gradeTitle, W - 170 - ctx.measureText(gradeTitle).width / 2, 338);
  ctx.font = `900 72px ${FONT_STACK}`;
  ctx.fillText(input.grade, W - 170 - ctx.measureText(input.grade).width / 2, 418);

  // Technical Signals Checklist
  ctx.fillStyle = "#e2e8f0";
  ctx.font = `700 24px ${FONT_STACK}`;
  ctx.fillText(isEn ? "Core Technical AI Signals" : "5 项核心 AI 可读性核验明细", 56, 550);

  const rows: Array<{ label: string; ok: boolean }> = [
    {
      label: isEn ? "/llms.txt AI Index Guide" : "/llms.txt 官网 AI 说明书（权重最高）",
      ok: input.checks.hasLlmsTxt,
    },
    {
      label: isEn ? "Schema.org JSON-LD Entities" : "Schema.org JSON-LD 结构化实体标记",
      ok: input.checks.hasJsonLd,
    },
    {
      label: isEn ? "Server-Rendered Readable HTML" : "首屏 HTML 直出正文（防纯 JS 空白）",
      ok: input.checks.isSsrRich,
    },
    {
      label: isEn ? "/sitemap.xml Discovery Map" : "/sitemap.xml 站点地图索引",
      ok: input.checks.hasSitemapXml,
    },
    {
      label: isEn
        ? `AI Crawler Access (${input.blockedBotsCount === 0 ? "All Open" : `${input.blockedBotsCount} Blocked`})`
        : `robots.txt AI 爬虫放行（${input.blockedBotsCount === 0 ? "全部放行" : `拦截 ${input.blockedBotsCount} 个`}）`,
      ok: input.checks.hasRobotsTxt && input.blockedBotsCount === 0,
    },
  ];

  rows.forEach((row, idx) => {
    const y = 576 + idx * 72;
    drawRoundRect(ctx, 56, y, W - 112, 58, 16);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fill();

    ctx.fillStyle = row.ok ? "#34d399" : "#fb7185";
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(row.ok ? "✓" : "✗", 82, y + 38);

    ctx.fillStyle = "#f8fafc";
    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, row.label, W - 300), 120, y + 37);

    const statusLabel = row.ok ? (isEn ? "PASS" : "已达标") : isEn ? "MISSING" : "待补齐";
    ctx.fillStyle = row.ok ? "#6ee7b7" : "#fda4af";
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillText(statusLabel, W - 82 - ctx.measureText(statusLabel).width, y + 37);
  });

  // Industry Gap Strip
  if (input.leaderName && typeof input.leaderScore === "number") {
    const gap = Math.max(0, input.leaderScore - input.score);
    drawRoundRect(ctx, 56, 956, W - 112, 92, 20);
    ctx.fillStyle = "rgba(99, 102, 241, 0.18)";
    ctx.fill();
    ctx.strokeStyle = "rgba(129, 140, 248, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#c7d2fe";
    ctx.font = `700 20px ${FONT_STACK}`;
    const line1 = isEn
      ? `${input.sectorName || "Sector"} Leader: ${input.leaderName} (${input.leaderScore}/100)`
      : `同行业标杆（${input.sectorName || "实测榜"}）：${input.leaderName}（${input.leaderScore} 分）`;
    ctx.fillText(truncateText(ctx, line1, W - 160), 82, 995);

    ctx.fillStyle = "#ffffff";
    ctx.font = `600 20px ${FONT_STACK}`;
    const line2 =
      gap > 0
        ? isEn
          ? `Gap to leader: -${gap} pts · Copy-paste fixes can lift score to 95+`
          : `当前落后标杆 ${gap} 分 · 补齐 /llms.txt 与 JSON-LD 预计可冲至 95+ 分`
        : isEn
          ? "Matching or leading sector benchmark!"
          : "已达到本行业领先水平！";
    ctx.fillText(truncateText(ctx, line2, W - 160), 82, 1030);
  }

  // Bottom Footer CTA
  drawRoundRect(ctx, 56, 1076, W - 112, 82, 20);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 22px ${FONT_STACK}`;
  ctx.fillText(
    isEn ? "Test your website free in 30 seconds →" : "30 秒免费测测你们公司官网 AI 收录分 →",
    84,
    1113
  );
  ctx.fillStyle = "#4f46e5";
  ctx.font = `700 21px ${FONT_STACK}`;
  ctx.fillText("https://geo.workagentpro.com/audit", 84, 1143);

  return canvas.toDataURL("image/png");
}

export function buildPeerRankPosterDataUrl(input: PeerRankPosterInput): string {
  const W = 900;
  const H = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const isEn = input.locale === "en";
  const accent = scoreColor(input.score);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(0.45, "#1e1b4b");
  bg.addColorStop(1, "#064e3b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Header Pill
  drawRoundRect(ctx, 56, 52, W - 112, 48, 24);
  ctx.fillStyle = "rgba(245, 158, 11, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#fcd34d";
  ctx.font = `800 21px ${FONT_STACK}`;
  const headerText = isEn
    ? `🏆 2026 AI Search Peer Rank · ${input.industryLabel}`
    : `🏆 2026 行业 AI 搜索收录排名实测 · ${input.industryLabel}`;
  ctx.fillText(truncateText(ctx, headerText, W - 160), 80, 83);

  // Company Title
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 44px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, input.companyName || input.domain, W - 112), 56, 166);

  ctx.fillStyle = "#94a3b8";
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, input.domain, W - 112), 56, 204);

  // Big Rank + Score Panel
  drawRoundRect(ctx, 56, 240, W - 112, 260, 28);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left: Rank
  ctx.fillStyle = "#fcd34d";
  ctx.font = `800 22px ${FONT_STACK}`;
  ctx.fillText(isEn ? "INDUSTRY PEER RANK" : "同行业实测排名", 92, 294);
  ctx.font = `900 110px ${FONT_STACK}`;
  ctx.fillText(`#${input.rank}`, 88, 414);
  const rankW = ctx.measureText(`#${input.rank}`).width;
  ctx.fillStyle = "#cbd5e1";
  ctx.font = `700 34px ${FONT_STACK}`;
  ctx.fillText(`/ ${input.totalPeers}`, 102 + rankW, 410);

  ctx.fillStyle = "#a7f3d0";
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText(
    isEn
      ? `Beats ${input.percentile}% of peers · Sector avg ${input.sectorAvgScore}`
      : `超过 ${input.percentile}% 同行 · 本行业均分 ${input.sectorAvgScore} 分`,
    92,
    466
  );

  // Right: Score box
  drawRoundRect(ctx, W - 270, 276, 180, 188, 22);
  ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `700 20px ${FONT_STACK}`;
  const sLabel = isEn ? "AI SCORE" : "实测得分";
  ctx.fillText(sLabel, W - 180 - ctx.measureText(sLabel).width / 2, 316);
  ctx.fillStyle = accent;
  ctx.font = `900 76px ${FONT_STACK}`;
  ctx.fillText(String(input.score), W - 180 - ctx.measureText(String(input.score)).width / 2, 404);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 20px ${FONT_STACK}`;
  const gText = isEn ? `Grade ${input.grade}` : `${input.grade} 级`;
  ctx.fillText(gText, W - 180 - ctx.measureText(gText).width / 2, 444);

  // Rival Above + Overtake Projection cards
  const halfW = (W - 112 - 20) / 2;

  drawRoundRect(ctx, 56, 530, halfW, 148, 20);
  ctx.fillStyle = "rgba(244, 63, 94, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(251, 113, 133, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#fda4af";
  ctx.font = `800 19px ${FONT_STACK}`;
  ctx.fillText(isEn ? "DIRECT RIVAL ABOVE YOU" : "排在你正前方的竞争对手", 80, 570);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 28px ${FONT_STACK}`;
  ctx.fillText(
    truncateText(
      ctx,
      input.peerAboveName || (isEn ? "You are #1!" : "你已是第 1 名！"),
      halfW - 48
    ),
    80,
    618
  );
  ctx.fillStyle = "#fecdd3";
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.fillText(
    input.peerAboveScore != null
      ? isEn
        ? `Score ${input.peerAboveScore}/100 (+${Math.max(0, input.peerAboveScore - input.score)} pts)`
        : `实测 ${input.peerAboveScore} 分（领先 ${Math.max(0, input.peerAboveScore - input.score)} 分）`
      : isEn
        ? "Top of benchmark"
        : "领跑全行业",
    80,
    654
  );

  drawRoundRect(ctx, 56 + halfW + 20, 530, halfW, 148, 20);
  ctx.fillStyle = "rgba(16, 185, 129, 0.18)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.5)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#6ee7b7";
  ctx.font = `800 19px ${FONT_STACK}`;
  ctx.fillText(isEn ? "PROJECTED JUMP AFTER FIXES" : "补齐缺失项后预计冲刺", 80 + halfW + 20, 570);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 32px ${FONT_STACK}`;
  ctx.fillText(
    isEn ? `#${input.rank} → #${input.projectedRank}` : `第 ${input.rank} → 第 ${input.projectedRank} 名`,
    80 + halfW + 20,
    618
  );
  ctx.fillStyle = "#a7f3d0";
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.fillText(
    isEn ? `Target score: ${input.projectedScore}/100` : `预计提分至 ${input.projectedScore}/100 分`,
    80 + halfW + 20,
    654
  );

  // Top Overtake Steps
  ctx.fillStyle = "#f1f5f9";
  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillText(
    isEn ? "Fastest Fixes to Overtake Peers" : "反超上一名最快只需补齐这几项",
    56,
    736
  );

  const steps = input.topGaps.slice(0, 3);
  if (steps.length === 0) {
    drawRoundRect(ctx, 56, 762, W - 112, 74, 16);
    ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
    ctx.fill();
    ctx.fillStyle = "#6ee7b7";
    ctx.font = `700 22px ${FONT_STACK}`;
    ctx.fillText(
      isEn
        ? "✓ Technical AI foundations complete — keep syndicating structured guides!"
        : "✓ 基础技术项已全绿，建议持续发布行业对比专栏巩固第 1 名！",
      82,
      808
    );
  } else {
    steps.forEach((step, idx) => {
      const y = 762 + idx * 86;
      drawRoundRect(ctx, 56, y, W - 112, 70, 16);
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.font = `700 21px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, `${idx + 1}. ${step.title}`, W - 260), 82, y + 43);

      const gainLabel = `+${step.pointsGain}`;
      drawRoundRect(ctx, W - 166, y + 16, 86, 38, 10);
      ctx.fillStyle = "#10b981";
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = `900 21px ${FONT_STACK}`;
      ctx.fillText(gainLabel, W - 123 - ctx.measureText(gainLabel).width / 2, y + 42);
    });
  }

  // Bottom Share Footer
  drawRoundRect(ctx, 56, 1052, W - 112, 98, 22);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillText(
    isEn
      ? "Check where your company ranks free (30s) →"
      : "测一测：你们公司在同行业 AI 搜索榜排第几？",
    84,
    1095
  );
  ctx.fillStyle = "#4f46e5";
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText("https://geo.workagentpro.com/rank", 84, 1130);

  return canvas.toDataURL("image/png");
}

export async function shareOrDownloadPoster(params: {
  dataUrl: string;
  filename: string;
  title: string;
  text: string;
}): Promise<"shared" | "downloaded"> {
  try {
    const res = await fetch(params.dataUrl);
    const blob = await res.blob();
    const file = new File([blob], params.filename, { type: "image/png" });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: params.title,
        text: params.text,
        files: [file],
      });
      return "shared";
    }
  } catch {
    // Fallback to direct download below
  }

  const link = document.createElement("a");
  link.href = params.dataUrl;
  link.download = params.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return "downloaded";
}
