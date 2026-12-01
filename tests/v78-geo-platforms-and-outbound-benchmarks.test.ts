import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  BENCHMARK_OBSERVATIONS,
  BENCHMARK_REPORTS,
  findBenchmarkByDomain,
} from "@/lib/geo/benchmarks-dataset";
import { GET as getBadge } from "@/app/api/badge/route";
import { generateMetadata as generateCheckMetadata } from "@/app/check/[domain]/page";

describe("v7.8.0 GEO Platforms, China Outbound Brands & Brand-Owner Conversion Hooks", () => {
  it("expands verified benchmark dataset to 122 unique flagship websites across 13 industries", () => {
    expect(BENCHMARK_OBSERVATIONS).toHaveLength(122);
    const domains = new Set(BENCHMARK_OBSERVATIONS.map((x) => x.domain));
    expect(domains.size).toBe(122);

    const geoPlatforms = BENCHMARK_OBSERVATIONS.filter((x) => x.category === "geo_platforms");
    const chinaOutbound = BENCHMARK_OBSERVATIONS.filter((x) => x.category === "china_outbound");
    const globalInternet = BENCHMARK_OBSERVATIONS.filter((x) => x.category === "global_internet");

    expect(geoPlatforms).toHaveLength(13);
    expect(chinaOutbound).toHaveLength(20);
    expect(globalInternet).toHaveLength(9);
    expect(BENCHMARK_REPORTS.length).toBe(14); // 1 master + 13 vertical reports
  });

  it("includes headline verified GEO platforms and China outbound brands", () => {
    expect(findBenchmarkByDomain("otterly.ai")?.score).toBe(100);
    expect(findBenchmarkByDomain("tryprofound.com")?.hasLlmsTxt).toBe(false);
    expect(findBenchmarkByDomain("ecoflow.com")?.score).toBe(100);
    expect(findBenchmarkByDomain("roborock.com")?.score).toBe(97);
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
