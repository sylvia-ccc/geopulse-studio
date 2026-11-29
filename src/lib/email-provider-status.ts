import { getDb } from "./db";
import { getOutreachEmailConfig } from "./outreach";

export interface ProviderDomainRecord {
  record: string;
  name: string;
  type: string;
  status: string;
  priority?: number;
}

export interface EmailProviderStatusResult {
  provider: string;
  configured: boolean;
  fromEmail: string;
  domainName: string;
  domainId?: string;
  domainStatus: string;
  region?: string;
  records: ProviderDomainRecord[];
  scopeLimited?: boolean;
  note: string;
}

function extractDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(at + 1).trim().toLowerCase() : "";
}

export async function getEmailProviderStatus(): Promise<EmailProviderStatusResult> {
  const cfg = getOutreachEmailConfig();
  const domainName = extractDomain(cfg.fromEmail);
  if (cfg.provider !== "resend") {
    return {
      provider: cfg.provider,
      configured: cfg.provider !== "none" && Boolean(cfg.apiKeySecret || cfg.webhookUrl),
      fromEmail: cfg.fromEmail,
      domainName,
      domainStatus: cfg.provider === "none" ? "unconfigured" : "manual_check",
      records: [],
      note:
        cfg.provider === "none"
          ? "尚未配置邮件发送服务。"
          : `当前发信服务为 ${cfg.provider}；域名自动状态查询仅支持 Resend 官方 REST API。`,
    };
  }
  if (!cfg.apiKeySecret) {
    return {
      provider: "resend",
      configured: false,
      fromEmail: cfg.fromEmail,
      domainName,
      domainStatus: "missing_key",
      records: [],
      note: "请先绑定 Resend API Key。",
    };
  }

  const configuredDomainId = process.env.RESEND_DOMAIN_ID?.trim() || "";
  try {
    let targetDomainId = configuredDomainId;
    if (!targetDomainId) {
      const listRes = await fetch("https://api.resend.com/domains", {
        method: "GET",
        headers: { Authorization: `Bearer ${cfg.apiKeySecret}` },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (listRes.status === 401 || listRes.status === 403) {
        return {
          provider: "resend",
          configured: true,
          fromEmail: cfg.fromEmail,
          domainName,
          domainStatus: "scope_restricted",
          records: [],
          scopeLimited: true,
          note: `Resend API Key 缺少域名读取权限（HTTP ${listRes.status}，可能为 Sending-only Key），请在 Resend 后台查看域名验证状态或改用 Full-access Key。`,
        };
      }
      const listJson = (await listRes.json().catch(() => ({}))) as {
        data?: Array<{ id?: string; name?: string; status?: string; region?: string }>;
        message?: string;
      };
      if (!listRes.ok) {
        return {
          provider: "resend",
          configured: true,
          fromEmail: cfg.fromEmail,
          domainName,
          domainStatus: "error",
          records: [],
          note: `Resend 域名查询失败（HTTP ${listRes.status}）：${listJson.message || "请稍后重试"}`,
        };
      }
      const matched = (listJson.data || []).find(
        (d) => d.name?.toLowerCase() === domainName
      );
      if (!matched?.id) {
        return {
          provider: "resend",
          configured: true,
          fromEmail: cfg.fromEmail,
          domainName,
          domainStatus: "not_found",
          records: [],
          note: domainName
            ? `Resend 账号下未找到发信域名 ${domainName}。`
            : "尚未填写发件人邮箱（From Email）。",
        };
      }
      targetDomainId = matched.id;
    }

    const detailRes = await fetch(
      `https://api.resend.com/domains/${encodeURIComponent(targetDomainId)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${cfg.apiKeySecret}` },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      }
    );
    if (detailRes.status === 401 || detailRes.status === 403) {
      return {
        provider: "resend",
        configured: true,
        fromEmail: cfg.fromEmail,
        domainName,
        domainId: targetDomainId,
        domainStatus: "scope_restricted",
        records: [],
        scopeLimited: true,
        note: `Resend API Key 缺少读取域名详情权限（HTTP ${detailRes.status}）。`,
      };
    }
    const detail = (await detailRes.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      status?: string;
      region?: string;
      records?: Array<{
        record?: string;
        name?: string;
        type?: string;
        status?: string;
        priority?: number;
      }>;
      message?: string;
    };
    if (!detailRes.ok) {
      return {
        provider: "resend",
        configured: true,
        fromEmail: cfg.fromEmail,
        domainName,
        domainId: targetDomainId,
        domainStatus: "error",
        records: [],
        note: `Resend 域名详情查询失败（HTTP ${detailRes.status}）：${detail.message || "未知错误"}`,
      };
    }

    const records: ProviderDomainRecord[] = (detail.records || []).map((r) => ({
      record: String(r.record || ""),
      name: String(r.name || ""),
      type: String(r.type || ""),
      status: String(r.status || "unknown"),
      priority: typeof r.priority === "number" ? r.priority : undefined,
    }));

    return {
      provider: "resend",
      configured: true,
      fromEmail: cfg.fromEmail,
      domainName: detail.name || domainName,
      domainId: detail.id || targetDomainId,
      domainStatus: detail.status || "unknown",
      region: detail.region,
      records,
      note:
        detail.status === "verified"
          ? "发信域名已通过 Resend DNS 验证；送达率仍取决于内容合规与收件许可。"
          : `发信域名当前状态为 ${detail.status || "unknown"}，请确认 DKIM/SPF DNS 记录并触发核验。`,
    };
  } catch (err) {
    return {
      provider: "resend",
      configured: true,
      fromEmail: cfg.fromEmail,
      domainName,
      domainStatus: "network_error",
      records: [],
      note: err instanceof Error ? err.message : "查询 Resend 域名状态时网络异常",
    };
  }
}

export async function triggerResendDomainVerification(): Promise<
  { ok: true; status: EmailProviderStatusResult } | { ok: false; error: string }
> {
  const current = await getEmailProviderStatus();
  if (current.provider !== "resend" || !current.domainId) {
    return { ok: false, error: current.note || "未找到可触发验证的 Resend 域名 ID" };
  }
  const cfg = getOutreachEmailConfig();
  try {
    const res = await fetch(
      `https://api.resend.com/domains/${encodeURIComponent(current.domainId)}/verify`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.apiKeySecret}` },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      return {
        ok: false,
        error: `触发 Resend 域名校验失败（HTTP ${res.status}）：${errJson.message || "权限不足或请稍后重试"}`,
      };
    }
    const refreshed = await getEmailProviderStatus();
    return { ok: true, status: refreshed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "触发域名校验网络异常",
    };
  }
}

const ALLOWED_DELIVERY_EVENTS = new Set([
  "delivered",
  "bounced",
  "complained",
  "delayed",
  "sent",
  "opened",
  "clicked",
  "canceled",
  "failed",
]);

export async function refreshResendDeliveryStatuses(userId: string): Promise<{
  ok: true;
  checkedCount: number;
  updatedCount: number;
  suppressedCount: number;
  scopeLimited?: boolean;
  note: string;
} | { ok: false; error: string }> {
  const cfg = getOutreachEmailConfig();
  if (cfg.provider !== "resend" || !cfg.apiKeySecret) {
    return { ok: false, error: "仅支持在绑定 Resend API Key 后刷新实际投递状态" };
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, recipient, message_id
       FROM email_send_attempts
       WHERE user_id = ? AND provider = 'resend' AND status = 'accepted' AND message_id != ''
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all(userId);

  let checkedCount = 0;
  let updatedCount = 0;
  let suppressedCount = 0;

  for (const row of rows) {
    const attemptId = String(row.id);
    const recipient = String(row.recipient || "").toLowerCase().trim();
    const messageId = String(row.message_id || "").trim();
    if (!messageId || messageId === "resend_ok") continue;

    checkedCount += 1;
    try {
      const res = await fetch(
        `https://api.resend.com/emails/${encodeURIComponent(messageId)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${cfg.apiKeySecret}` },
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        }
      );
      if (res.status === 401 || res.status === 403) {
        return {
          ok: true,
          checkedCount,
          updatedCount,
          suppressedCount,
          scopeLimited: true,
          note: `Resend API Key 缺少邮件投递详情读取权限（HTTP ${res.status}），无法自动拉取 last_event。`,
        };
      }
      if (!res.ok) continue;
      const detail = (await res.json().catch(() => ({}))) as { last_event?: string };
      const rawEvent = String(detail.last_event || "").toLowerCase().trim();
      const deliveryStatus = ALLOWED_DELIVERY_EVENTS.has(rawEvent) ? rawEvent : "unknown";
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE email_send_attempts
         SET delivery_status = ?, provider_checked_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(deliveryStatus, now, now, attemptId);
      updatedCount += 1;

      if ((deliveryStatus === "bounced" || deliveryStatus === "complained") && recipient) {
        db.prepare(
          `INSERT INTO email_suppressions (email, reason, created_at)
           VALUES (?, ?, ?)
           ON CONFLICT(email) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at`
        ).run(recipient, deliveryStatus, now);
        db.prepare(
          `UPDATE outreach_leads SET unsubscribed = 1, status = 'unsubscribed', updated_at = ?
           WHERE LOWER(email) = ?`
        ).run(now, recipient);
        suppressedCount += 1;
      }
    } catch {
      // Ignore single transient timeout; preserve previous delivery_status
    }
  }

  return {
    ok: true,
    checkedCount,
    updatedCount,
    suppressedCount,
    note:
      checkedCount === 0
        ? "暂无需要查询的 Resend 已接受发送记录。"
        : `已向 Resend 核查 ${checkedCount} 条记录，更新 ${updatedCount} 条投递状态，新增退信/投诉自动拦截 ${suppressedCount} 条。`,
  };
}
