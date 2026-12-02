/**
 * Deterministic B2B outreach email role & spam-risk classifier.
 * Blocks data-compliance, privacy, legal, security, customer-support, billing, HR,
 * and system mailboxes that trigger spam complaints or legal traps.
 */

export type OutreachEmailTier = "high_intent" | "general" | "blocked";

export interface OutreachEmailClassification {
  email: string;
  sendable: boolean;
  tier: OutreachEmailTier;
  roleLabel: string;
  blockReason: string;
  weight: number;
}

const COMPLIANCE_PRIVACY_LEGAL_RE =
  /^(privacy|dpo|gdpr|ccpa|compliance|legal|law|counsel|attorney|security|infosec|appsec|sec|soc|cert|csirt|abuse|dmca|copyright|trademark|ip|trust|trustandsafety|safety|dataprotection|data-protection|data\.protection|regulatory|audit|ethics|whistleblower|phishing|fraud|fawu|hegui|anquan|yinsi|jubao|tousu)(?:[._+-]|$)/i;

const SUPPORT_HELPDESK_TICKET_RE =
  /^(support|help|helpdesk|help-desk|service|services|customerservice|customer-service|customer\.service|customercare|customer-care|customersupport|customer-support|care|cs|cx|ticket|tickets|desk|trouble|repair|warranty|returns|return|refund|refunds|rma|orders|order|shipping|delivery|logistics|fulfillment|feedback|bugs|bug|issues|issue|accessibility|a11y|kefu|shouhou|fuwu|techsupport|tech-support|itsupport|it-support|clientcare|client-support)(?:[._+-]|$)/i;

const BILLING_HR_SYSTEM_RE =
  /^(billing|invoice|invoices|ap|ar|accounts|accounting|accounts-payable|accounts-receivable|finance|payroll|tax|treasury|payments|payment|collections|hr|humanresources|human-resources|jobs|job|careers|career|recruiting|recruitment|talent|hiring|intern|interns|internship|apply|applications|resume|cv|postmaster|webmaster|hostmaster|admin|administrator|sysadmin|root|ops|devops|noc|it|mailer-daemon|noreply|no-reply|donotreply|do-not-reply|bounce|bounces|unsubscribe|notifications|notification|alerts|alert|status|newsletter|digest|updates|monitoring|cron|bot|daemon|auto|caiwu|zhaopin|renshi)(?:[._+-]|$)/i;

const HIGH_INTENT_GROWTH_BD_RE =
  /^(bd|bizdev|biz-dev|business|partners|partner|partnerships|partnership|cooperation|hezuo|shangwu|alliance|alliances|marketing|market|shichang|growth|seo|geo|demand|acquisition|sales|enterprise|commercial|revenue|press|pr|media|brand|comms|communications|founders|founder|ceo|cmo|coo|cto|cro|vp|director|exec|executive|yunying)(?:[._+-]|$)/i;

const GENERAL_BUSINESS_RE =
  /^(hello|hi|hey|contact|info|inquiry|inquiries|enquiry|enquiries|team|office|connect|talk|hello-world|general|mail|email|us|global|china|intl)(?:[._+-]|$)/i;

export function classifyOutreachEmail(rawEmail: string): OutreachEmailClassification {
  const email = (rawEmail || "").trim().toLowerCase();
  const atIdx = email.indexOf("@");
  if (atIdx <= 0) {
    return {
      email,
      sendable: false,
      tier: "blocked",
      roleLabel: "无效邮箱",
      blockReason: "邮箱格式无效",
      weight: -200,
    };
  }

  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);

  if (
    /(zendesk\.com|freshdesk\.com|intercom-mail\.com|helpscout\.net|frontapp\.com|kayako\.com|ladesk\.com)$/i.test(
      domain
    )
  ) {
    return {
      email,
      sendable: false,
      tier: "blocked",
      roleLabel: "🚫 客服工单系统 (禁发)",
      blockReason: "第三方客服/工单系统邮箱（自动建工单且极易标记垃圾邮件）",
      weight: -150,
    };
  }

  if (COMPLIANCE_PRIVACY_LEGAL_RE.test(local)) {
    return {
      email,
      sendable: false,
      tier: "blocked",
      roleLabel: "🚫 合规/法务/安全 (禁发)",
      blockReason: "数据合规/隐私/法务/安全邮箱（高垃圾邮件投诉与合规风险，自动过滤）",
      weight: -120,
    };
  }

  if (SUPPORT_HELPDESK_TICKET_RE.test(local)) {
    return {
      email,
      sendable: false,
      tier: "blocked",
      roleLabel: "🚫 客户支持/售后 (禁发)",
      blockReason: "客户服务/工单/售后邮箱（高垃圾邮件标记风险，自动过滤）",
      weight: -110,
    };
  }

  if (BILLING_HR_SYSTEM_RE.test(local)) {
    return {
      email,
      sendable: false,
      tier: "blocked",
      roleLabel: "🚫 财务/招聘/系统 (禁发)",
      blockReason: "财务/招聘/系统运维邮箱（非业务决策入口，自动过滤）",
      weight: -100,
    };
  }

  if (HIGH_INTENT_GROWTH_BD_RE.test(local)) {
    let roleLabel = "市场/增长/商务";
    if (/^(bd|bizdev|biz-dev|business|partners|partner|partnerships|partnership|cooperation|hezuo|shangwu|alliance)/.test(local)) {
      roleLabel = "商务合作";
    } else if (/^(sales|enterprise|commercial|revenue)/.test(local)) {
      roleLabel = "销售/大客户";
    } else if (/^(marketing|market|shichang|growth|seo|geo|demand|acquisition|yunying)/.test(local)) {
      roleLabel = "市场/增长/SEO";
    } else if (/^(press|pr|media|brand|comms)/.test(local)) {
      roleLabel = "品牌/公关";
    } else if (/^(founders|founder|ceo|cmo|coo|cto|cro|vp|director|exec)/.test(local)) {
      roleLabel = "高管/创始人";
    }
    return {
      email,
      sendable: true,
      tier: "high_intent",
      roleLabel,
      blockReason: "",
      weight: 60,
    };
  }

  if (GENERAL_BUSINESS_RE.test(local)) {
    return {
      email,
      sendable: true,
      tier: "general",
      roleLabel: "官方综合联系",
      blockReason: "",
      weight: 38,
    };
  }

  // Personal corporate inbox (e.g., alice@company.com, john.smith@company.com)
  if (/^[a-z]{2,18}(?:[._-][a-z]{1,18})?$/i.test(local) && local.length >= 3) {
    return {
      email,
      sendable: true,
      tier: "high_intent",
      roleLabel: "企业联系人邮箱",
      blockReason: "",
      weight: 50,
    };
  }

  return {
    email,
    sendable: true,
    tier: "general",
    roleLabel: "公开业务邮箱",
    blockReason: "",
    weight: 28,
  };
}

export function isBlockedOutreachEmail(email: string): boolean {
  return !classifyOutreachEmail(email).sendable;
}

export function partitionOutreachEmails(emails: string[]): {
  sendable: OutreachEmailClassification[];
  blocked: OutreachEmailClassification[];
} {
  const seen = new Set<string>();
  const sendable: OutreachEmailClassification[] = [];
  const blocked: OutreachEmailClassification[] = [];
  for (const raw of emails) {
    const clean = (raw || "").trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    const info = classifyOutreachEmail(clean);
    if (info.sendable) sendable.push(info);
    else blocked.push(info);
  }
  sendable.sort((a, b) => b.weight - a.weight || a.email.localeCompare(b.email));
  return { sendable, blocked };
}
