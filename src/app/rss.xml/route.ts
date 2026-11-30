import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/api-auth";
import { listPublishedArticles } from "@/lib/db";
import { markdownToCleanHtml } from "@/lib/geo/generator";
import { recordTelemetryEvent } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeCdata(html: string): string {
  return html.replace(/]]>/g, "]]]]><![CDATA[>");
}

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const articles = listPublishedArticles().slice(0, 50);

  recordTelemetryEvent({
    eventType: "llms_fetch",
    path: "/rss.xml",
    headers: req.headers,
    userAgent: req.headers.get("user-agent") || "",
    referer: req.headers.get("referer") || "",
  });

  const lastBuildDate = articles[0]?.publishedAt
    ? new Date(articles[0].publishedAt).toUTCString()
    : new Date().toUTCString();

  const itemsXml = articles
    .map((art) => {
      const link = `${baseUrl}/p/${art.slug}`;
      const pubDate = new Date(art.publishedAt || art.updatedAt || art.createdAt).toUTCString();
      const description = (art.summary || art.directAnswerCapsule || art.title)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 320);
      const bodyHtml = `${
        art.directAnswerCapsule
          ? `<blockquote><strong>Key Takeaway:</strong> ${escapeXml(art.directAnswerCapsule)}</blockquote>`
          : ""
      }${markdownToCleanHtml(art.markdownContent)}<hr/><p>Canonical Source &amp; Free AI Crawler Audit: <a href="${escapeXml(link)}">${escapeXml(link)}</a></p>`;

      return `    <item>
      <title>${escapeXml(art.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(art.targetKeyword || "GEO")}</category>
      <description>${escapeXml(description)}</description>
      <content:encoded><![CDATA[${escapeCdata(bodyHtml)}]]></content:encoded>
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>GeoPulse Studio — Open-Source GEO &amp; AI Search Benchmarks</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Live AI crawler audits, /llms.txt benchmarks, and structured Generative Engine Optimization (GEO) research published by GeoPulse Studio.</description>
    <language>en-us</language>
    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>
    <atom:link href="${escapeXml(`${baseUrl}/rss.xml`)}" rel="self" type="application/rss+xml" />
    <item>
      <title>2026 30-Site AI Crawler &amp; /llms.txt Live Benchmark Leaderboard</title>
      <link>${escapeXml(`${baseUrl}/benchmarks`)}</link>
      <guid isPermaLink="true">${escapeXml(`${baseUrl}/benchmarks`)}</guid>
      <pubDate>${escapeXml(new Date("2026-11-30T05:00:00Z").toUTCString())}</pubDate>
      <category>GEO Benchmark</category>
      <description>Live HTTP audit results across 30 major AI SaaS and SEO agency websites measuring /llms.txt adoption (63%), JSON-LD coverage (63%), and per-bot robots.txt policies.</description>
    </item>
${itemsXml}
  </channel>
</rss>
`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
