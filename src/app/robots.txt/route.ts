import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const rules = `Allow: /
Allow: /audit
Allow: /benchmarks
Allow: /check/
Allow: /tools/
Allow: /proof
Allow: /hub
Allow: /p/
Allow: /llms.txt
Allow: /llms-full.txt
Allow: /sitemap.xml
Allow: /rss.xml
Allow: /api/og
Allow: /api/badge
Disallow: /api/
Disallow: /app
Disallow: /r/`;

  const botBlock = (agent: string) => `User-agent: ${agent}\n${rules}`;

  const txt = `# WorkAgent GEO (formerly GeoPulse Studio) — Public Technical & Editorial Crawler Policy
User-agent: *
${rules}

# Documented AI & Search Crawlers (declared access policy only; does not prove crawling or citations)
${[
  "Googlebot",
  "bingbot",
  "Baiduspider",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "ClaudeBot",
  "Google-Extended",
  "Bytespider",
  "DeepSeekBot",
]
  .map(botBlock)
  .join("\n\n")}

Sitemap: ${baseUrl}/sitemap.xml
# RSS 2.0 Feed: ${baseUrl}/rss.xml
# LLM Knowledge Index: ${baseUrl}/llms.txt
`;

  return new NextResponse(txt, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
