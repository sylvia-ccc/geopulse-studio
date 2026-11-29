import { getDb, newId } from "./db";
import type { SiteGeoAuditResult } from "./geo/site-auditor";
import type { SiteAuditComparison } from "./geo/remediation-kit";

export interface SiteAuditSnapshot {
  id: string;
  userId: string;
  origin: string;
  targetUrl: string;
  overallScore: number;
  grade: string;
  httpStatus: number;
  ttfbMs: number;
  checks: SiteGeoAuditResult["checks"];
  botPermissions: SiteGeoAuditResult["botPermissions"];
  createdAt: string;
}

const TRACKED_CHECKS: Array<{ key: keyof SiteGeoAuditResult["checks"]; label: string }> = [
  { key: "hasRobotsTxt", label: "/robots.txt" },
  { key: "hasLlmsTxt", label: "/llms.txt" },
  { key: "hasLlmsFullTxt", label: "/llms-full.txt" },
  { key: "hasSitemapXml", label: "/sitemap.xml" },
  { key: "hasJsonLd", label: "JSON-LD Schema" },
  { key: "isSsrRich", label: "SSR HTML body" },
  { key: "hasMetaDescription", label: "Meta Description" },
  { key: "hasCanonical", label: "Canonical Link" },
];

function mapSnapshot(row: Record<string, unknown>): SiteAuditSnapshot {
  let checks = {} as SiteGeoAuditResult["checks"];
  let botPermissions: SiteGeoAuditResult["botPermissions"] = [];
  try {
    checks = JSON.parse(String(row.checks_json || "{}")) as SiteGeoAuditResult["checks"];
  } catch {
    checks = {} as SiteGeoAuditResult["checks"];
  }
  try {
    botPermissions = JSON.parse(
      String(row.bot_permissions_json || "[]")
    ) as SiteGeoAuditResult["botPermissions"];
  } catch {
    botPermissions = [];
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    origin: String(row.origin),
    targetUrl: String(row.target_url),
    overallScore: Number(row.overall_score || 0),
    grade: String(row.grade || "D"),
    httpStatus: Number(row.http_status || 0),
    ttfbMs: Number(row.ttfb_ms || 0),
    checks,
    botPermissions,
    createdAt: String(row.created_at),
  };
}

export function computeSiteAuditComparison(
  previous: SiteAuditSnapshot,
  current: SiteGeoAuditResult
): SiteAuditComparison {
  const newlyFixed: string[] = [];
  const regressed: string[] = [];

  for (const item of TRACKED_CHECKS) {
    const prevVal = Boolean(previous.checks?.[item.key]);
    const currVal = Boolean(current.checks?.[item.key]);
    if (!prevVal && currVal) newlyFixed.push(item.label);
    if (prevVal && !currVal) regressed.push(item.label);
  }

  const prevBlocked = new Set(
    (previous.botPermissions || []).filter((b) => !b.allowed).map((b) => b.bot)
  );
  const currBlocked = new Set(
    (current.botPermissions || []).filter((b) => !b.allowed).map((b) => b.bot)
  );
  for (const bot of prevBlocked) {
    if (!currBlocked.has(bot)) newlyFixed.push(`Unblocked ${bot}`);
  }
  for (const bot of currBlocked) {
    if (!prevBlocked.has(bot)) regressed.push(`Blocked ${bot}`);
  }

  return {
    previousSnapshotId: previous.id,
    previousAuditedAt: previous.createdAt,
    previousScore: previous.overallScore,
    scoreDelta: current.overallScore - previous.overallScore,
    newlyFixed,
    regressed,
  };
}

export function saveSiteAuditSnapshot(
  userId: string,
  report: SiteGeoAuditResult
): { snapshot: SiteAuditSnapshot; comparison: SiteAuditComparison | null } {
  const db = getDb();
  const prevRow = db
    .prepare(
      `SELECT * FROM site_audit_snapshots
       WHERE user_id = ? AND origin = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT 1`
    )
    .get(userId, report.origin);
  const previous = prevRow ? mapSnapshot(prevRow as Record<string, unknown>) : null;
  const comparison = previous ? computeSiteAuditComparison(previous, report) : null;

  const id = newId("aud");
  const createdAt = report.auditedAt || new Date().toISOString();
  db.prepare(
    `INSERT INTO site_audit_snapshots (
      id, user_id, origin, target_url, overall_score, grade,
      http_status, ttfb_ms, checks_json, bot_permissions_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    report.origin,
    report.targetUrl,
    report.overallScore,
    report.grade,
    report.httpStatus,
    report.ttfbMs,
    JSON.stringify(report.checks),
    JSON.stringify(report.botPermissions),
    createdAt
  );

  // Keep the latest 100 snapshots per user to bound SQLite growth
  db.prepare(
    `DELETE FROM site_audit_snapshots
     WHERE user_id = ? AND id NOT IN (
       SELECT id FROM site_audit_snapshots
       WHERE user_id = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT 100
     )`
  ).run(userId, userId);

  const saved = db.prepare("SELECT * FROM site_audit_snapshots WHERE id = ?").get(id);
  return {
    snapshot: mapSnapshot(saved as Record<string, unknown>),
    comparison,
  };
}

export function listSiteAuditSnapshots(userId: string, limit = 20): SiteAuditSnapshot[] {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit) || 20));
  const rows = getDb()
    .prepare(
      `SELECT * FROM site_audit_snapshots
       WHERE user_id = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT ?`
    )
    .all(userId, safeLimit);
  return rows.map((r) => mapSnapshot(r as Record<string, unknown>));
}
