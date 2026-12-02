/**
 * Automatic website homepage language detection & native multi-language
 * outreach email + LinkedIn decision-maker outreach generator.
 */

export type SiteLanguageCode = "zh" | "en" | "ja" | "ko" | "de" | "fr" | "es";

export const SUPPORTED_SITE_LANGUAGES: Array<{
  code: SiteLanguageCode;
  flag: string;
  label: string;
  nativeName: string;
}> = [
  { code: "en", flag: "🇺🇸", label: "English", nativeName: "English" },
  { code: "zh", flag: "🇨🇳", label: "中文", nativeName: "简体中文" },
  { code: "ja", flag: "🇯🇵", label: "日本語", nativeName: "日本語" },
  { code: "ko", flag: "🇰🇷", label: "한국어", nativeName: "한국어" },
  { code: "de", flag: "🇩🇪", label: "Deutsch", nativeName: "Deutsch" },
  { code: "fr", flag: "🇫🇷", label: "Français", nativeName: "Français" },
  { code: "es", flag: "🇪🇸", label: "Español", nativeName: "Español" },
];

export function normalizeSiteLanguageCode(raw?: string | null): SiteLanguageCode {
  const s = (raw || "").trim().toLowerCase();
  if (s.startsWith("zh")) return "zh";
  if (s.startsWith("ja") || s === "jp") return "ja";
  if (s.startsWith("ko") || s === "kr") return "ko";
  if (s.startsWith("de")) return "de";
  if (s.startsWith("fr")) return "fr";
  if (s.startsWith("es")) return "es";
  return "en";
}

export function getSiteLanguageMeta(code?: string | null) {
  const norm = normalizeSiteLanguageCode(code);
  return (
    SUPPORTED_SITE_LANGUAGES.find((l) => l.code === norm) || SUPPORTED_SITE_LANGUAGES[0]
  );
}

/**
 * Detects the primary language of a target website from its HTML lang attribute,
 * og:locale metadata, visible script/character distribution, and TLD fallback.
 */
export function detectWebsiteLanguage(params: {
  html?: string;
  title?: string;
  description?: string;
  domain?: string;
}): SiteLanguageCode {
  const html = params.html || "";
  const sampleText = [params.title || "", params.description || "", html.slice(0, 12000)]
    .join(" ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  // 1. Check character scripts directly (very reliable for CJK)
  const kanaCount = (sampleText.match(/[\u3040-\u30ff]/g) || []).length;
  const hangulCount = (sampleText.match(/[\uac00-\ud7af]/g) || []).length;
  const hanCount = (sampleText.match(/[\u4e00-\u9fff]/g) || []).length;

  if (kanaCount >= 8) return "ja";
  if (hangulCount >= 8) return "ko";

  // 2. Inspect <html lang="..."> and og:locale
  const htmlLangMatch = html.match(/<html[^>]*\blang=["']([a-zA-Z_-]{2,12})["']/i);
  const ogLocaleMatch = html.match(
    /<meta[^>]+property=["']og:locale["'][^>]+content=["']([a-zA-Z_-]{2,12})["']/i
  );
  const declared = (htmlLangMatch?.[1] || ogLocaleMatch?.[1] || "").toLowerCase();

  if (declared.startsWith("ja")) return "ja";
  if (declared.startsWith("ko")) return "ko";
  if (declared.startsWith("de")) return "de";
  if (declared.startsWith("fr")) return "fr";
  if (declared.startsWith("es")) return "es";
  if (declared.startsWith("zh")) {
    // Only trust zh if the page actually has some Chinese characters or Chinese TLD
    if (hanCount >= 4) return "zh";
  }

  // 3. Strong Chinese text signal even without lang="zh"
  if (hanCount >= 18) return "zh";

  if (declared.startsWith("en")) return "en";

  // 4. European language heuristics on visible text (title + description + body)
  const lowerVisible = `${params.title || ""} ${params.description || ""} ${sampleText.slice(0, 4000)}`.toLowerCase();
  const deHits = (lowerVisible.match(/\b(und|für|mit|über|unternehmen|lösungen|kontakt|datenschutz|impressum|startseite)\b/g) || []).length;
  const frHits = (lowerVisible.match(/\b(pour|avec|notre|votre|entreprise|solutions|accueil|politique|mentions|légales)\b/g) || []).length;
  const esHits = (lowerVisible.match(/\b(para|con|nuestra|empresa|soluciones|inicio|contacto|política|privacidad|nosotros)\b/g) || []).length;

  if (deHits >= 3 && deHits >= frHits && deHits >= esHits) return "de";
  if (frHits >= 3 && frHits >= deHits && frHits >= esHits) return "fr";
  if (esHits >= 3 && esHits >= deHits && esHits >= frHits) return "es";

  // 5. ccTLD fallback
  const dom = (params.domain || "").toLowerCase();
  if (dom.endsWith(".cn")) return hanCount >= 3 ? "zh" : "en";
  if (dom.endsWith(".jp")) return "ja";
  if (dom.endsWith(".kr")) return "ko";
  if (dom.endsWith(".de") || dom.endsWith(".at")) return "de";
  if (dom.endsWith(".fr")) return "fr";
  if (dom.endsWith(".es")) return "es";

  return "en";
}

/**
 * Generates native-language B2B outreach email for ja/ko/de/fr/es.
 * (zh & en continue to use buildPersonalizedAuditEmail for full parity.)
 */
export function buildNonZhEnOutreachEmail(params: {
  lang: Exclude<SiteLanguageCode, "zh" | "en">;
  companyName: string;
  domain: string;
  auditScore: number;
  auditGrade: string;
  auditMissing: string[];
  reportUrl: string;
  liveAuditLink: string;
  pricingUrl: string;
  senderBrand: string;
}): { subject: string; body: string } {
  const {
    lang,
    companyName,
    domain,
    auditScore,
    auditGrade,
    auditMissing,
    reportUrl,
    liveAuditLink,
    pricingUrl,
    senderBrand,
  } = params;
  const gaps =
    auditMissing.length > 0
      ? auditMissing.map((m) => `- ${m}`).join("\n")
      : "- Missing /llms.txt or Schema.org JSON-LD";
  const pdfSection = reportUrl ? `\n${reportUrl}\n` : "";

  switch (lang) {
    case "ja":
      return {
        subject: `【無料診断レポート】${domain} の AI検索（ChatGPT / Claude / Perplexity）対応スコア：${auditScore}/100`,
        body: `${companyName} ご担当者様

突然のご連絡失礼いたします。${senderBrand} チームです。
貴社サイト（${domain}）の 2026年主要AI検索エンジン（ChatGPT Search / Claude / Perplexity / Google AI Overviews）向け技術対応度を確認したところ、現在のスコアは ${auditScore}/100（ランク ${auditGrade}）でした。
（※公開ページの技術的クロール可読性チェックであり、検索順位や引用を保証するものではありません）

▼ 主な改善ポイント
${gaps}

▼ 詳細PDF診断レポート＆コピペ用修正コード（無料・ログイン不要）${pdfSection || `\n${liveAuditLink}\n`}
▼ 修正後のリアルタイム再チェック（無料）
${liveAuditLink}

すぐに自社で試せる1回限りのスターターパック（$1、自動更新なし）や無料ワークスペースもご用意しております：
${pricingUrl}

よろしくお願いいたします。
${senderBrand} チーム`,
      };

    case "ko":
      return {
        subject: `[무료 AI 검색 진단] ${domain} AI 크롤러 대응 점수: ${auditScore}/100`,
        body: `안녕하세요, ${companyName} 팀 담당자님.

${senderBrand} 팀입니다.
귀사 웹사이트(${domain})를 대상으로 ChatGPT Search, Claude, Perplexity, Google AI Overviews 등 주요 AI 검색 엔진의 기술적 크롤링 준비도를 점검한 결과, 현재 점수는 ${auditScore}/100 (${auditGrade} 등급)으로 확인되었습니다.
(※ 공개 페이지의 기술적 가독성 점검 결과이며 순위나 인용을 보장하지 않습니다.)

[우선 개선 권장 항목]
${gaps}

[팀 공유용 PDF 진단 리포트 및 바로 붙여넣는 수정 코드]${pdfSection || `\n${liveAuditLink}\n`}
[수정 후 무료 실시간 재측정]
${liveAuditLink}

정기 결제 없이 1회 $1 스타터 팩 또는 무료 계정으로 전체 GEO 워크플로우를 체험해 보실 수 있습니다:
${pricingUrl}

감사합니다.
${senderBrand} 팀 드림`,
      };

    case "de":
      return {
        subject: `[Kostenloser KI-Check] ${domain} erreicht ${auditScore}/100 für ChatGPT, Claude & Perplexity`,
        body: `Hallo ${companyName}-Team,

wir haben die technische Lesbarkeit von ${domain} für KI-Suchmaschinen (ChatGPT Search, Claude, Perplexity und Google AI Overviews) über ${senderBrand} geprüft. Aktueller Stand: ${auditScore}/100 (Note ${auditGrade} – rein technische Prüfung, keine Ranking-Garantie).

Erkannte Optimierungspunkte:
${gaps}

Vollständiger PDF-Diagnosebericht inkl. Copy-Paste-Vorlagen (/llms.txt, robots.txt, JSON-LD):${pdfSection || `\n${liveAuditLink}\n`}
Kostenloser Live-Recheck (ohne Anmeldung):
${liveAuditLink}

Für einen unverbindlichen Test ohne Abo bieten wir ein einmaliges $1-Starterpaket oder ein kostenloses Konto an:
${pricingUrl}

Viele Grüße,
${senderBrand} Team`,
      };

    case "fr":
      return {
        subject: `[Audit IA gratuit] ${domain} obtient ${auditScore}/100 sur ChatGPT, Claude & Perplexity`,
        body: `Bonjour l'équipe ${companyName},

Nous avons effectué un audit technique de lisibilité IA sur ${domain} via ${senderBrand} (ChatGPT Search, Claude, Perplexity et Google AI Overviews). Score actuel : ${auditScore}/100 (Note ${auditGrade} — indicateur technique uniquement, sans garantie de classement).

Points techniques à corriger en priorité :
${gaps}

Rapport PDF complet et fichiers prêts à copier-coller (/llms.txt, robots.txt, JSON-LD) :${pdfSection || `\n${liveAuditLink}\n`}
Revérifier gratuitement en direct (sans inscription) :
${liveAuditLink}

Vous pouvez tester gratuitement ou essayer le pack découverte unique à $1 (sans abonnement) :
${pricingUrl}

Cordialement,
L'équipe ${senderBrand}`,
      };

    case "es":
      return {
        subject: `[Auditoría IA gratuita] ${domain} obtuvo ${auditScore}/100 en ChatGPT, Claude y Perplexity`,
        body: `Hola equipo de ${companyName},

Acabamos de realizar una auditoría técnica de visibilidad en buscadores de IA sobre ${domain} con ${senderBrand} (ChatGPT Search, Claude, Perplexity y Google AI Overviews). Puntuación actual: ${auditScore}/100 (Grado ${auditGrade}; medición técnica, no garantiza posicionamiento).

Principales puntos técnicos detectados:
${gaps}

Informe PDF completo y código listo para copiar y pegar (/llms.txt, robots.txt, JSON-LD):${pdfSection || `\n${liveAuditLink}\n`}
Volver a comprobar gratis en vivo (sin registro):
${liveAuditLink}

También puedes probar la plataforma gratis o con nuestro pack único de $1 (sin suscripción):
${pricingUrl}

Un saludo,
Equipo de ${senderBrand}`,
      };
  }
}

export interface LinkedInOutreachKit {
  peopleSearchUrl: string;
  companySearchUrl: string;
  connectionNote: string;
  fullDmPitch: string;
}

export function buildLinkedInOutreachKit(params: {
  companyName: string;
  domain: string;
  auditScore: number | null;
  auditGrade?: string;
  reportUrl?: string;
  liveAuditUrl: string;
  siteLanguage: SiteLanguageCode;
  linkedinCompanyUrl?: string;
  visitorGeoLabel?: string;
}): LinkedInOutreachKit {
  const cleanCompany = (params.companyName || params.domain).replace(/\.(com|io|ai|co|net|org|cn)$/i, "").trim();
  const peopleQuery = `${cleanCompany} (CMO OR "VP Marketing" OR "Head of Growth" OR "Head of SEO" OR Founder)`;
  const peopleSearchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(peopleQuery)}`;
  const companySearchUrl =
    params.linkedinCompanyUrl && params.linkedinCompanyUrl.includes("linkedin.com")
      ? params.linkedinCompanyUrl
      : `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(cleanCompany)}`;

  const scoreStr = params.auditScore !== null ? `${params.auditScore}/100` : "low";
  const link = params.reportUrl || params.liveAuditUrl;

  if (params.siteLanguage === "zh") {
    const connectionNote = `您好！刚看到贵司官网 ${params.domain} 的 AI 搜索收录诊断结果（${scoreStr}），整理了一份含 /llms.txt 与 JSON-LD 的免费修复 PDF 报告，方便发您参考吗？`;
    const fullDmPitch = `您好！我们刚通过 WorkAgent GEO 实测了贵司官网 ${params.domain} 在豆包、DeepSeek、ChatGPT 与 Perplexity 的 AI 收录就绪度，当前得分 ${scoreStr}，主要缺少 /llms.txt 或结构化实体标记。\n\n我们把完整诊断与可直接复制上线的修复代码整理好了（可一键存 PDF 转研发）：\n${link}\n\n完全免费查看，如有需要也支持 48 小时协助改到 95+ 分。祝生意兴隆！`;
    return { peopleSearchUrl, companySearchUrl, connectionNote, fullDmPitch };
  }

  const connectionNote = `Hi! Saw ${params.domain} tested for AI Search readiness (${scoreStr}) on WorkAgent GEO — happy to share the free PDF diagnostic + copy-paste /llms.txt fix kit for your team.`;
  const fullDmPitch = `Hi there,\n\nWe noticed an AI Search crawlability audit for ${params.domain} (${scoreStr}) showing a few quick technical wins (like /llms.txt & Schema JSON-LD) that help ChatGPT Search, Claude, and Perplexity read your product cleanly.\n\nHere's the shareable diagnostic + copy-paste fix report (free, no login needed):\n${link}\n\nHappy to answer any technical questions if your growth/SEO team is working on AI search visibility this quarter!`;
  return { peopleSearchUrl, companySearchUrl, connectionNote, fullDmPitch };
}
