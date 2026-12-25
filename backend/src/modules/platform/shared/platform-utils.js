// Pure helpers for platform-admin operations.
// No database, environment-secret, or network access: safe to unit test.

export const CHURCH_STATUSES = ["pending", "active", "suspended", "archived"];
export const INVITATION_STATUSES = [
  "pending",
  "accepted",
  "expired",
  "revoked",
  "expiring-soon",
];
export const ATTENTION_FILTERS = [
  "pending",
  "no-accepted-admin",
  "suspended",
  "archived",
  "subscription-expiring",
  "subscription-overdue",
];
export const ANNOUNCEMENT_PRIORITIES = ["low", "normal", "high", "urgent"];
export const ANNOUNCEMENT_TARGET_TYPES = ["all", "selected"];
export const BILLING_PERIODS = ["monthly", "quarterly", "yearly"];
export const SUBSCRIPTION_STATUSES = [
  "trial",
  "active",
  "past_due",
  "cancelled",
  "expired",
];
export const INVOICE_STATUSES = ["unpaid", "paid", "void"];

export const EXPIRING_SOON_DAYS = 3;
export const SUBSCRIPTION_EXPIRING_DAYS = 14;
export const CSV_ROW_CAP = 10000;

export function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function migrationRequiredError() {
  return createHttpError(
    "Platform operations are not ready. Run migration 007_platform_admin_operations.sql, then try again.",
    503
  );
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export function parsePagination(query = {}, defaultLimit = 20, maxLimit = 100) {
  const rawLimit = Number.parseInt(query.limit, 10);
  const rawOffset = Number.parseInt(query.offset, 10);
  const rawPage = Number.parseInt(query.page, 10);

  const limit = Math.min(
    Math.max(Number.isFinite(rawLimit) ? rawLimit : defaultLimit, 1),
    maxLimit
  );

  let offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;
  if (!Number.isFinite(rawOffset) && Number.isFinite(rawPage) && rawPage > 1) {
    offset = (rawPage - 1) * limit;
  }

  return { limit, offset, page: Math.floor(offset / limit) + 1 };
}

export function paginationMeta({ limit, offset, total, returned }) {
  return {
    limit,
    offset,
    page: Math.floor(offset / limit) + 1,
    total,
    returned,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    hasMore: offset + returned < total,
  };
}

export function cleanSearch(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

// Escape LIKE/ILIKE wildcards so user search text is matched literally.
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function likePattern(value) {
  return `%${escapeLike(value)}%`;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

// Neutralise spreadsheet formula injection: a cell whose first non-space
// character is =, +, -, @, tab or carriage return is prefixed with a
// single quote so spreadsheet apps treat it as text, not a formula.
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let text;
  if (value instanceof Date) {
    text = value.toISOString();
  } else if (typeof value === "object") {
    text = JSON.stringify(value);
  } else {
    text = String(value);
  }
  if (/^[\s]*[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  // BOM so Excel reads UTF-8 (e.g. Amharic church names) correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------------------
// Dates / derived status
// ---------------------------------------------------------------------------

export function parseOptionalDate(value, fieldName) {
  if (value === undefined || value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(`Invalid ${fieldName}.`, 400);
  }
  return date;
}

export function isExpiringSoon(expiresAt, now = new Date(), days = EXPIRING_SOON_DAYS) {
  if (!expiresAt) return false;
  const expiry = new Date(expiresAt).getTime();
  const current = new Date(now).getTime();
  return expiry > current && expiry <= current + days * 24 * 60 * 60 * 1000;
}

// Derived subscription status. Stored status is never auto-changed and a
// church is never auto-suspended because of billing state.
export function effectiveSubscriptionStatus(subscription, now = new Date()) {
  if (!subscription) return null;
  const status = subscription.status;
  if (status === "cancelled" || status === "expired") return status;

  const current = new Date(now).getTime();
  const endsAt = subscription.ends_at ?? subscription.endsAt ?? null;
  const trialEndsAt =
    subscription.trial_ends_at ?? subscription.trialEndsAt ?? null;
  const renewalAt = subscription.renewal_at ?? subscription.renewalAt ?? null;
  const hasOverdueInvoice = Boolean(
    subscription.has_overdue_invoice ?? subscription.hasOverdueInvoice
  );

  if (status === "trial") {
    const trialEnd = trialEndsAt || endsAt;
    if (trialEnd && new Date(trialEnd).getTime() <= current) return "expired";
    return "trial";
  }

  if (status === "active" || status === "past_due") {
    if (endsAt && new Date(endsAt).getTime() <= current) return "expired";
    if (status === "past_due") return "past_due";
    if (hasOverdueInvoice) return "past_due";
    if (renewalAt && new Date(renewalAt).getTime() <= current) {
      return "past_due";
    }
    return "active";
  }

  return status;
}

export function subscriptionNeedsAttention(subscription, now = new Date()) {
  const effective = effectiveSubscriptionStatus(subscription, now);
  if (!effective || effective === "cancelled") {
    return { expiring: false, overdue: false, effectiveStatus: effective };
  }
  const current = new Date(now).getTime();
  const horizon =
    current + SUBSCRIPTION_EXPIRING_DAYS * 24 * 60 * 60 * 1000;
  const endsAt = subscription.ends_at ?? subscription.endsAt ?? null;
  const trialEndsAt =
    subscription.trial_ends_at ?? subscription.trialEndsAt ?? null;
  const renewalAt = subscription.renewal_at ?? subscription.renewalAt ?? null;

  const relevantEnd =
    effective === "trial" ? trialEndsAt || endsAt : endsAt || renewalAt;
  const expiring = Boolean(
    relevantEnd &&
      new Date(relevantEnd).getTime() > current &&
      new Date(relevantEnd).getTime() <= horizon &&
      (effective === "trial" || effective === "active")
  );
  const overdue =
    effective === "past_due" || effective === "expired";

  return { expiring, overdue, effectiveStatus: effective };
}

export function restoreStatusFor(previousStatus) {
  return ["pending", "active", "suspended"].includes(previousStatus)
    ? previousStatus
    : "pending";
}

export function sessionState(session, now = new Date()) {
  if (session.revoked_at ?? session.revokedAt) return "revoked";
  const expiresAt = session.expires_at ?? session.expiresAt;
  if (expiresAt && new Date(expiresAt).getTime() <= new Date(now).getTime()) {
    return "expired";
  }
  return "active";
}

// ---------------------------------------------------------------------------
// Audit privacy whitelist
// ---------------------------------------------------------------------------

// Only platform-level actions may ever be listed by platform audit APIs.
// Anything church-private (members, finance, content, ...) is excluded by
// construction, not by filtering after the fact.
export const PLATFORM_AUDIT_ACTIONS = [
  "church.created",
  "church.updated",
  "church.activated",
  "church.suspended",
  "church.archived",
  "church.restored",
];

export const PLATFORM_AUDIT_ACTION_PREFIXES = [
  "invitation.",
  "announcement.",
  "subscription.",
  "platform.",
  "auth.platform_",
];

export function isPlatformAuditAction(action) {
  if (typeof action !== "string") return false;
  if (PLATFORM_AUDIT_ACTIONS.includes(action)) return true;
  return PLATFORM_AUDIT_ACTION_PREFIXES.some((prefix) =>
    action.startsWith(prefix)
  );
}

// SQL fragment (no user input) restricting audit_logs alias `al` to the
// platform whitelist above.
export const PLATFORM_AUDIT_WHERE = `(
  al.action IN ('church.created','church.updated','church.activated',
                'church.suspended','church.archived','church.restored')
  OR al.action LIKE 'invitation.%'
  OR al.action LIKE 'announcement.%'
  OR al.action LIKE 'subscription.%'
  OR al.action LIKE 'platform.%'
  OR al.action LIKE 'auth.platform\\_%'
)`;

// Strip anything that could identify a church user or leak private detail
// from an audit row before it leaves a platform API.
const SAFE_DETAIL_KEYS = new Set([
  "churchName",
  "churchCode",
  "initialStatus",
  "status",
  "previousStatus",
  "changedFields",
  "role",
  "invitedByEmail",
  "invitedByPhone",
  "reason",
  "title",
  "priority",
  "targetType",
  "targetChurchCount",
  "planName",
  "billingPeriod",
  "amount",
  "currency",
  "invoiceNumber",
  "revokedCount",
  "outcome",
]);

export function sanitizeAuditDetails(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return null;
  }
  const safe = {};
  for (const [key, value] of Object.entries(details)) {
    if (!SAFE_DETAIL_KEYS.has(key)) continue;
    if (
      value === null ||
      ["string", "number", "boolean"].includes(typeof value) ||
      (Array.isArray(value) &&
        value.every((item) => typeof item === "string"))
    ) {
      safe[key] = value;
    }
  }
  return Object.keys(safe).length ? safe : null;
}

export function sanitizeAuditRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    churchId: row.church_id ?? row.churchId ?? null,
    churchName: row.church_name ?? row.churchName ?? null,
    // Never expose user_id / performed_by: the actor is described only by role.
    actorLabel: row.user_id || row.has_actor ? "Platform administrator" : "System",
    action: row.action,
    entityType: row.entity_type ?? row.entityType ?? null,
    entityId: row.entity_id ?? row.entityId ?? null,
    details: sanitizeAuditDetails(row.details),
    ipAddress: row.ip_address ?? row.ipAddress ?? null,
    createdAt: row.created_at ?? row.createdAt ?? null,
  };
}

// Remove platform-internal user identifiers from a church row.
export function sanitizeChurchRow(row) {
  if (!row) return null;
  const {
    created_by: _createdBy,
    archived_by: _archivedBy,
    createdBy: _createdByCamel,
    archivedBy: _archivedByCamel,
    ...rest
  } = row;
  return rest;
}

export function validateMoney(value, fieldName = "price") {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999) {
    throw createHttpError(`Invalid ${fieldName}.`, 400);
  }
  return Math.round(amount * 100) / 100;
}

export function validateCurrency(value) {
  const currency = String(value || "ETB").trim().toUpperCase();
  if (!/^[A-Z]{3,10}$/.test(currency)) {
    throw createHttpError("Invalid currency.", 400);
  }
  return currency;
}

export function requiredText(value, fieldName, min = 1, max = 5000) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < min || text.length > max) {
    throw createHttpError(
      `${fieldName} must contain between ${min} and ${max} characters.`,
      400
    );
  }
  return text;
}

export function optionalText(value, max = 5000) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (text.length > max) {
    throw createHttpError(`Text must not exceed ${max} characters.`, 400);
  }
  return text || null;
}
