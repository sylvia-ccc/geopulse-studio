function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function scoreToGrade(score: number): "S" | "A" | "B" | "C" | "D" {
  if (score >= 90) return "S";
  if (score >= 75) return "A";
  if (score >= 60) return "B";
  if (score >= 45) return "C";
  return "D";
}

function scoreToColor(score: number): string {
  if (score >= 90) return "#059669";
  if (score >= 75) return "#4f46e5";
  if (score >= 60) return "#0284c7";
  if (score >= 45) return "#d97706";
  return "#e11d48";
}

function estimateTextWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += /[\u4e00-\u9fff]/.test(ch) ? 11.5 : 6.6;
  }
  return Math.ceil(w);
}

export function renderGeoBadgeSvg(params: {
  score: number;
  grade?: string;
  label?: string;
}): string {
  const safeScore = Math.max(0, Math.min(100, Math.round(Number.isFinite(params.score) ? params.score : 0)));
  const rawGrade = (params.grade || "").trim().toUpperCase();
  const safeGrade = ["S", "A", "B", "C", "D"].includes(rawGrade) ? rawGrade : scoreToGrade(safeScore);
  const rawLabel = (params.label || "GEO Readiness").replace(/[\r\n\t]+/g, " ").trim().slice(0, 32);
  const safeLabel = rawLabel || "GEO Readiness";
  const rightText = `${safeScore}/100 · ${safeGrade}`;

  const leftWidth = Math.max(82, estimateTextWidth(safeLabel) + 18);
  const rightWidth = Math.max(76, estimateTextWidth(rightText) + 18);
  const totalWidth = leftWidth + rightWidth;
  const color = scoreToColor(safeScore);
  const leftCenter = Math.round(leftWidth / 2);
  const rightCenter = Math.round(leftWidth + rightWidth / 2);

  const labelEsc = escapeXml(safeLabel);
  const rightEsc = escapeXml(rightText);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="22" role="img" aria-label="${labelEsc}: ${rightEsc}">
  <title>${labelEsc}: ${rightEsc}</title>
  <clipPath id="r"><rect width="${totalWidth}" height="22" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="22" fill="#0f172a"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="22" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif" font-size="11" font-weight="700">
    <text x="${leftCenter}" y="15">${labelEsc}</text>
    <text x="${rightCenter}" y="15">${rightEsc}</text>
  </g>
</svg>`;
}

export function buildBadgeEmbedSnippets(params: {
  origin: string;
  score: number;
  grade: string;
  baseUrl?: string;
}): {
  badgeUrl: string;
  auditLink: string;
  markdown: string;
  html: string;
} {
  const base = (params.baseUrl || "https://geo.workagentpro.com").replace(/\/$/, "");
  const safeScore = Math.max(0, Math.min(100, Math.round(params.score)));
  const safeGrade = ["S", "A", "B", "C", "D"].includes(params.grade.toUpperCase())
    ? params.grade.toUpperCase()
    : scoreToGrade(safeScore);
  const badgeUrl = `${base}/api/badge?score=${safeScore}&grade=${encodeURIComponent(safeGrade)}&label=GEO+Readiness`;
  const auditLink = `${base}/audit?url=${encodeURIComponent(params.origin)}&auto=1&lang=en&utm_source=badge&utm_medium=embed`;
  const alt = `GEO Readiness ${safeScore}/100 (${safeGrade})`;
  return {
    badgeUrl,
    auditLink,
    markdown: `[![${alt}](${badgeUrl})](${auditLink})`,
    html: `<a href="${auditLink}" target="_blank" rel="noopener"><img src="${badgeUrl}" alt="${alt}" /></a>`,
  };
}
