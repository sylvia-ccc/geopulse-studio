import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/api-auth";
import { listPublishedArticles } from "@/lib/db";
import { BENCHMARK_OBSERVATIONS } from "@/lib/geo/benchmarks-dataset";

export const dynamic = "force-dynamic";

function xmlEscape(url: string): string {
  return url
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET(req: NextRequest) {
  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const articles = listPublishedArticles();
  const nowIso = new Date().toISOString();

  const staticEntries: Array<{ loc: string; changefreq: string; priority: string }> = [
    { loc: `${baseUrl}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${baseUrl}/?lang=en`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/audit`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/audit?lang=en`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/rank`, changefreq: "daily", priority: "0.96" },
    { loc: `${baseUrl}/rank?lang=en`, changefreq: "daily", priority: "0.96" },
    { loc: `${baseUrl}/tools/llms-txt-checker`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/tools/ai-crawler-audit`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/tools/free-geo-writer`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/benchmarks`, changefreq: "daily", priority: "0.95" },
    { loc: `${baseUrl}/benchmarks?lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=data_ai_infra&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=data_ai_infra`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=cybersecurity_cloud&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=cybersecurity_cloud`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=wealth_fintech_b2b&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=wealth_fintech_b2b`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=medtech_health_b2b&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=medtech_health_b2b`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=crossborder_saas&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=crossborder_saas`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=consumer_food_beauty&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=consumer_food_beauty`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=enterprise_crm_erp&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=enterprise_crm_erp`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=geo_platforms&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=geo_platforms`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=china_outbound&lang=zh`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=china_outbound`, changefreq: "daily", priority: "0.92" },
    { loc: `${baseUrl}/benchmarks?report=global_internet&lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=global_internet`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=cn_ai&lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=cn_ai`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=ecommerce_growth`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=cloud_devtools`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=cultural_creative&lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=cultural_creative`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=consumer_dtc&lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=consumer_dtc`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=manufacturing_ev&lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=manufacturing_ev`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=edtech_services&lang=zh`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/benchmarks?report=edtech_services`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/proof`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/proof?lang=en`, changefreq: "daily", priority: "0.9" },
    { loc: `${baseUrl}/hub`, changefreq: "daily", priority: "0.9" },
  ];

  const urls = [
    ...staticEntries.map(
      (entry) => `  <url>
    <loc>${xmlEscape(entry.loc)}</loc>
    <lastmod>${nowIso}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    ),
    ...articles.map(
      (a) => `  <url>
    <loc>${xmlEscape(`${baseUrl}/p/${a.slug}`)}</loc>
    <lastmod>${a.updatedAt}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.85</priority>
  </url>`
    ),
    ...BENCHMARK_OBSERVATIONS.flatMap((item) => {
      const hasChineseFocus =
        /[\u4e00-\u9fff]/.test(item.name) ||
        ["china_outbound", "cn_ai", "cultural_creative", "crossborder_saas", "consumer_food_beauty"].includes(
          item.category
        );
      const entries = [
        `  <url>
    <loc>${xmlEscape(`${baseUrl}/check/${item.domain}`)}</loc>
    <lastmod>${item.auditedAt}T00:00:00.000Z</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`,
      ];
      if (hasChineseFocus) {
        entries.push(`  <url>
    <loc>${xmlEscape(`${baseUrl}/check/${item.domain}?lang=zh`)}</loc>
    <lastmod>${item.auditedAt}T00:00:00.000Z</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.78</priority>
  </url>`);
      }
      return entries;
    }),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
}
