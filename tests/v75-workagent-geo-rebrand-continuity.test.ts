import { describe, expect, it } from "vitest";
import {
  BRAND_ANNOUNCEMENT_SLUG,
  buildGeoJsonLd,
  buildLlmsFullTxt,
  buildLlmsTxt,
  enrichArticleJsonLdWithBrandContinuity,
} from "@/lib/geo/schema";

describe("v7.5.0 WorkAgent GEO (formerly GeoPulse Studio) Zero-Loss Entity Continuity", () => {
  it("enriches legacy stored GeoPulse Studio article JSON-LD with WorkAgent GEO + alternateName", () => {
    const legacyJsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Organization",
          "@id": "https://geo.workagentpro.com/#org-brd_1",
          name: "GeoPulse Studio",
          url: "https://geo.workagentpro.com",
        },
        {
          "@type": "Article",
          headline: "Open-Source GEO Tools vs Profound & Peec AI (2026)",
          author: {
            "@type": "Organization",
            name: "GeoPulse Studio",
          },
        },
      ],
    });

    const enriched = JSON.parse(enrichArticleJsonLdWithBrandContinuity(legacyJsonLd));
    const org = enriched["@graph"].find((n: { "@type": string }) => n["@type"] === "Organization");
    const art = enriched["@graph"].find((n: { "@type": string }) => n["@type"] === "Article");

    expect(org.name).toBe("WorkAgent GEO");
    expect(org.alternateName).toContain("GeoPulse Studio");
    expect(org.sameAs).toContain("https://workagentpro.com");
    expect(art.author.name).toBe("WorkAgent GEO");
    expect(art.author.alternateName).toContain("GeoPulse Studio");
    expect(art.publisher.name).toBe("WorkAgent GEO");
    expect(art.publisher.alternateName).toContain("GeoPulse Studio");
  });

  it("emits WorkAgent GEO (formerly GeoPulse Studio) continuity notice and announcement link in /llms.txt and /llms-full.txt", () => {
    const llms = buildLlmsTxt({
      brands: [],
      articles: [],
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(llms).toContain("WorkAgent GEO (formerly GeoPulse Studio)");
    expect(llms).toContain("https://workagentpro.com");
    expect(llms).toContain(BRAND_ANNOUNCEMENT_SLUG);

    const full = buildLlmsFullTxt({
      brands: [],
      articles: [],
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(full).toContain("WorkAgent GEO (formerly GeoPulse Studio)");
  });

  it("adds alternateName to newly generated WorkAgent GEO article JSON-LD", () => {
    const raw = buildGeoJsonLd({
      title: "WorkAgent GEO Brand Announcement",
      slug: BRAND_ANNOUNCEMENT_SLUG,
      summary: "GeoPulse Studio is now WorkAgent GEO.",
      directAnswerCapsule: "GeoPulse Studio has unified under WorkAgent GEO.",
      targetKeyword: "WorkAgent GEO",
      faqs: [],
      baseUrl: "https://geo.workagentpro.com",
      brand: {
        id: "brd_wa",
        userId: "usr_1",
        name: "WorkAgent GEO",
        companyName: "WorkAgent GEO",
        productName: "WorkAgent GEO",
        category: "GEO Platform",
        oneLiner: "Open-source GEO platform under workagentpro.com",
        targetAudience: "SaaS & SME teams",
        coreAdvantages: [],
        proofPoints: [],
        pricingInfo: "Free / $1 Starter",
        competitors: [],
        websiteUrl: "https://geo.workagentpro.com",
        forbiddenWords: [],
        regionFocus: "Both",
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    });
    const parsed = JSON.parse(raw);
    const org = parsed["@graph"].find((n: { "@type": string }) => n["@type"] === "Organization");
    expect(org.name).toBe("WorkAgent GEO");
    expect(org.alternateName).toContain("GeoPulse Studio");
  });
});
