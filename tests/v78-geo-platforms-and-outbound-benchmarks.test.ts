import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  BENCHMARK_OBSERVATIONS,
  BENCHMARK_REPORTS,
  findBenchmarkByDomain,
} from "@/lib/geo/benchmarks-dataset";
import { GET as getBadge } from "@/app/api/badge/route";
import { generateMetadata as generateCheckMetadata } from "@/app/check/[domain]/page";

describe("v7.8-v8.0 200-Site 20-Industry GEO Readiness Index & Conversion Hooks", () => {
  it("expands verified benchmark dataset to 200 unique flagship websites across 20 industries", () => {
    expect(BENCHMARK_OBSERVATIONS).toHaveLength(200);
    const domains = new Set(BENCHMARK_OBSERVATIONS.map((x) => x.domain));
    expect(domains.size).toBe(200);

    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "geo_platforms")).toHaveLength(13);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "china_outbound")).toHaveLength(20);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "global_internet")).toHaveLength(9);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "crossborder_saas")).toHaveLength(13);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "consumer_food_beauty")).toHaveLength(9);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "enterprise_crm_erp")).toHaveLength(12);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "cybersecurity_cloud")).toHaveLength(10);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "data_ai_infra")).toHaveLength(14);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "wealth_fintech_b2b")).toHaveLength(10);
    expect(BENCHMARK_OBSERVATIONS.filter((x) => x.category === "medtech_health_b2b")).toHaveLength(10);
    expect(BENCHMARK_REPORTS.length).toBe(21); // 1 master + 20 vertical reports
  });

  it("includes headline verified leaders across all high-complexity B2B & outbound sectors", () => {
    expect(findBenchmarkByDomain("otterly.ai")?.score).toBe(100);
    expect(findBenchmarkByDomain("tryprofound.com")?.hasLlmsTxt).toBe(false);
    expect(findBenchmarkByDomain("ecoflow.com")?.score).toBe(100);
    expect(findBenchmarkByDomain("roborock.com")?.score).toBe(97);
    expect(findBenchmarkByDomain("airwallex.com")?.score).toBe(91);
    expect(findBenchmarkByDomain("florasis.com")?.score).toBe(97);
    expect(findBenchmarkByDomain("kingdee.com")?.score).toBe(94);
    expect(findBenchmarkByDomain("pingcap.com")?.score).toBe(100);
    expect(findBenchmarkByDomain("grafana.com")?.score).toBe(100);
    expect(findBenchmarkByDomain("brex.com")?.score).toBe(95);
    expect(findBenchmarkByDomain("snyk.io")?.score).toBe(86);
    expect(findBenchmarkByDomain("veeva.com")?.score).toBe(91);
    expect(findBenchmarkByDomain("mindray.com")?.score).toBe(76);
    expect(findBenchmarkByDomain("temu.com")?.score).toBe(17);
    expect(findBenchmarkByDomain("reddit.com")?.gptBotAllowed).toBe(false);
  });

  it("auto-resolves evergreen live badge score by domain query param", async () => {
    const req = new NextRequest("https://geo.workagentpro.com/api/badge?domain=ecoflow.com");
    const res = await getBadge(req);
    expect(res.status).toBe(200);
    const svg = await res.text();
    expect(svg).toContain("100/100");
    expect(svg).toContain("WorkAgent GEO");
  });

  it("generates bilingual CN + EN search metadata for Chinese outbound brands on /check/[domain]", async () => {
    const meta = await generateCheckMetadata({
      params: Promise.resolve({ domain: "roborock.com" }),
    });
    expect(String(meta.title)).toContain("石头科技");
    expect(String(meta.title)).toContain("97/100");
    expect(Array.isArray(meta.keywords) ? meta.keywords : []).toContain("石头科技 GEO");
  });
});
