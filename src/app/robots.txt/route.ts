import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const botBlock = (agent: string) =>
    `User-agent: ${agent}
Allow: /
Allow: /audit
Allow: /hub
Allow: /p/
Allow: /llms.txt
Allow: /llms-full.txt
Disallow: /api/
Disallow: /app
Disallow: /r/`;

  const txt = `# GeoPulse Studio — Public Technical & Editorial Crawler Policy
User-agent: *
Allow: /
Allow: /audit
Allow: /hub
Allow: /p/
Allow: /llms.txt
Allow: /llms-full.txt
Disallow: /api/
Disallow: /app
Disallow: /r/

# Documented AI & Search Crawlers (declared access policy only; does not prove crawling or citations)
${["GPTBot", "OAI-SearchBot", "PerplexityBot", "ClaudeBot", "Google-Extended", "Bytespider"]
  .map(botBlock)
  .join("\n\n")}

Sitemap: ${baseUrl}/sitemap.xml
# LLM Knowledge Index: ${baseUrl}/llms.txt
`;

  return new NextResponse(txt, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
