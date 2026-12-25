import { listPlatformAuditLogs } from "../audit-logs/audit-logs.service.js";
import { listPlatformChurches } from "../churches/churches.service.js";
import { listGlobalInvitations } from "../invitations/global-invitations.service.js";
import {
  listInvoices,
  listSubscriptions,
} from "../subscriptions/subscriptions.service.js";
import { CSV_ROW_CAP } from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// CSV reports (complete filtered data, capped; same privacy rules)
// ---------------------------------------------------------------------------

export async function getChurchReport({ status, search, attention } = {}) {
  const { churches } = await listPlatformChurches({
    status,
    search,
    attention,
    limit: CSV_ROW_CAP,
    offset: 0,
  });
  return {
    filename: "churches.csv",
    headers: [
      "id", "church_name", "church_code", "email", "phone", "address",
      "status", "created_at", "archived_at", "archive_reason",
      "has_accepted_admin", "latest_invitation_status",
      "latest_invitation_expires_at", "subscription_plan",
      "subscription_status", "subscription_effective_status",
      "subscription_ends_at", "subscription_renewal_at",
    ],
    rows: churches.map((church) => [
      church.id,
      church.church_name,
      church.church_code,
      church.email,
      church.phone,
      church.address,
      church.status,
      church.created_at,
      church.archived_at,
      church.archive_reason,
      church.has_accepted_admin,
      church.latest_invitation_status,
      church.latest_invitation_expires_at,
      church.subscription_plan_name,
      church.subscription_status,
      church.subscription_effective_status,
      church.subscription_ends_at,
      church.subscription_renewal_at,
    ]),
  };
}

export async function getInvitationReport({ status, search, churchId } = {}) {
  const { invitations } = await listGlobalInvitations({
    status,
    search,
    churchId,
    limit: CSV_ROW_CAP,
    offset: 0,
  });
  return {
    filename: "invitations.csv",
    headers: [
      "id", "church_name", "church_code", "church_status",
      "invited_email", "status", "expires_at", "accepted_at", "created_at",
    ],
    rows: invitations.map((invitation) => [
      invitation.id,
      invitation.church_name,
      invitation.church_code,
      invitation.church_status,
      invitation.invited_email,
      invitation.status,
      invitation.expires_at,
      invitation.accepted_at,
      invitation.created_at,
    ]),
  };
}

export async function getAuditReport({
  action,
  search,
  churchId,
  dateFrom,
  dateTo,
} = {}) {
  const { logs } = await listPlatformAuditLogs({
    action,
    search,
    churchId,
    dateFrom,
    dateTo,
    limit: CSV_ROW_CAP,
    offset: 0,
  });
  return {
    filename: "audit-logs.csv",
    headers: [
      "id", "created_at", "action", "actor", "church_name",
      "entity_type", "entity_id", "details", "ip_address",
    ],
    rows: logs.map((log) => [
      log.id,
      log.createdAt,
      log.action,
      log.actorLabel,
      log.churchName,
      log.entityType,
      log.entityId,
      log.details ? JSON.stringify(log.details) : "",
      log.ipAddress,
    ]),
  };
}

export async function getSubscriptionReport({ status, search, churchId } = {}) {
  const { subscriptions } = await listSubscriptions({
    status,
    search,
    churchId,
    limit: CSV_ROW_CAP,
    offset: 0,
  });
  return {
    filename: "subscriptions.csv",
    headers: [
      "id", "church_name", "church_code", "church_status", "plan_name",
      "status", "effective_status", "starts_at", "ends_at", "renewal_at",
      "trial_ends_at", "has_overdue_invoice",
    ],
    rows: subscriptions.map((subscription) => [
      subscription.id,
      subscription.church_name,
      subscription.church_code,
      subscription.church_status,
      subscription.plan_name,
      subscription.status,
      subscription.effective_status,
      subscription.starts_at,
      subscription.ends_at,
      subscription.renewal_at,
      subscription.trial_ends_at,
      subscription.has_overdue_invoice,
    ]),
  };
}

export async function getInvoiceReport({
  status,
  search,
  churchId,
  subscriptionId,
} = {}) {
  const { invoices } = await listInvoices({
    status,
    search,
    churchId,
    subscriptionId,
    limit: CSV_ROW_CAP,
    offset: 0,
  });
  return {
    filename: "invoices.csv",
    headers: [
      "id", "invoice_number", "church_name", "church_code", "plan_name",
      "amount", "currency", "status", "issued_at", "due_at", "paid_at",
    ],
    rows: invoices.map((invoice) => [
      invoice.id,
      invoice.invoice_number,
      invoice.church_name,
      invoice.church_code,
      invoice.plan_name,
      invoice.amount,
      invoice.currency,
      invoice.status,
      invoice.issued_at,
      invoice.due_at,
      invoice.paid_at,
    ]),
  };
}
