import assert from "node:assert/strict";
import test from "node:test";

import {
  csvCell,
  effectiveSubscriptionStatus,
  escapeLike,
  isExpiringSoon,
  isPlatformAuditAction,
  isUuid,
  paginationMeta,
  parsePagination,
  restoreStatusFor,
  sanitizeAuditDetails,
  sanitizeAuditRow,
  sanitizeChurchRow,
  sessionState,
  subscriptionNeedsAttention,
  toCsv,
  validateCurrency,
  validateMoney,
} from "../../src/modules/platform/shared/platform-utils.js";

test("csvCell neutralises formula injection", () => {
  assert.equal(csvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(csvCell("+123"), "'+123");
  assert.equal(csvCell("-123"), "'-123");
  assert.equal(csvCell("@evil"), "'@evil");
  assert.equal(csvCell("  =evil"), "'  =evil");
  assert.equal(csvCell("\t=evil"), "'\t=evil");
  assert.equal(csvCell("normal"), "normal");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(42), "42");
  assert.equal(csvCell(true), "true");
});

test("csvCell quotes commas, quotes and newlines", () => {
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
});

test("toCsv adds BOM and CRLF line endings", () => {
  const csv = toCsv(["name", "status"], [["=bad", "active"]]);
  assert.ok(csv.startsWith("\uFEFFname,status\r\n"));
  assert.ok(csv.includes("'=bad,active\r\n"));
});

test("escapeLike escapes wildcards", () => {
  assert.equal(escapeLike("100%_x\\y"), "100\\%\\_x\\\\y");
});

test("pagination parsing and meta", () => {
  assert.deepEqual(parsePagination({}), { limit: 20, offset: 0, page: 1 });
  assert.deepEqual(parsePagination({ limit: "500", offset: "40" }), {
    limit: 100,
    offset: 40,
    page: 1,
  });
  assert.deepEqual(parsePagination({ limit: "10", page: "3" }), {
    limit: 10,
    offset: 20,
    page: 3,
  });
  assert.deepEqual(parsePagination({ limit: "0", offset: "-5" }), {
    limit: 1,
    offset: 0,
    page: 1,
  });
  const meta = paginationMeta({ limit: 20, offset: 20, total: 55, returned: 20 });
  assert.equal(meta.totalPages, 3);
  assert.equal(meta.hasMore, true);
  assert.equal(meta.page, 2);
});

test("isUuid accepts only uuid shapes", () => {
  assert.equal(isUuid("123e4567-e89b-42d3-a456-426614174000"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid(null), false);
  assert.equal(isUuid(123), false);
});

test("isExpiringSoon uses the 3 day window", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  assert.equal(isExpiringSoon("2026-12-27T00:00:00Z", now), true);
  assert.equal(isExpiringSoon("2026-12-29T00:00:00Z", now), false);
  assert.equal(isExpiringSoon("2026-12-24T00:00:00Z", now), false);
  assert.equal(isExpiringSoon(null, now), false);
});

test("restoreStatusFor falls back to pending", () => {
  assert.equal(restoreStatusFor("active"), "active");
  assert.equal(restoreStatusFor("suspended"), "suspended");
  assert.equal(restoreStatusFor("pending"), "pending");
  assert.equal(restoreStatusFor("archived"), "pending");
  assert.equal(restoreStatusFor(null), "pending");
});

test("effectiveSubscriptionStatus derives expired and past_due", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  assert.equal(
    effectiveSubscriptionStatus(
      { status: "trial", trial_ends_at: "2026-12-20T00:00:00Z" },
      now
    ),
    "expired"
  );
  assert.equal(
    effectiveSubscriptionStatus(
      { status: "trial", trial_ends_at: "2027-01-01T00:00:00Z" },
      now
    ),
    "trial"
  );
  assert.equal(
    effectiveSubscriptionStatus(
      { status: "active", ends_at: "2026-12-01T00:00:00Z" },
      now
    ),
    "expired"
  );
  assert.equal(
    effectiveSubscriptionStatus(
      {
        status: "active",
        ends_at: "2027-02-01T00:00:00Z",
        renewal_at: "2026-12-20T00:00:00Z",
      },
      now
    ),
    "past_due"
  );
  assert.equal(
    effectiveSubscriptionStatus(
      { status: "active", ends_at: "2027-02-01T00:00:00Z", has_overdue_invoice: true },
      now
    ),
    "past_due"
  );
  assert.equal(
    effectiveSubscriptionStatus({ status: "cancelled" }, now),
    "cancelled"
  );
  assert.equal(
    effectiveSubscriptionStatus(
      { status: "active", ends_at: "2027-02-01T00:00:00Z" },
      now
    ),
    "active"
  );
});

test("subscriptionNeedsAttention flags expiring and overdue", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  const expiring = subscriptionNeedsAttention(
    { status: "active", ends_at: "2027-01-05T00:00:00Z" },
    now
  );
  assert.equal(expiring.expiring, true);
  assert.equal(expiring.overdue, false);

  const overdue = subscriptionNeedsAttention(
    { status: "past_due", ends_at: "2027-02-01T00:00:00Z" },
    now
  );
  assert.equal(overdue.overdue, true);

  const cancelled = subscriptionNeedsAttention(
    { status: "cancelled", ends_at: "2026-01-01T00:00:00Z" },
    now
  );
  assert.equal(cancelled.expiring, false);
  assert.equal(cancelled.overdue, false);
});

test("sessionState distinguishes active, expired, revoked", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  assert.equal(
    sessionState({ expires_at: "2027-01-01T00:00:00Z", revoked_at: null }, now),
    "active"
  );
  assert.equal(
    sessionState({ expires_at: "2026-12-01T00:00:00Z", revoked_at: null }, now),
    "expired"
  );
  assert.equal(
    sessionState(
      { expires_at: "2027-01-01T00:00:00Z", revoked_at: "2026-12-24T00:00:00Z" },
      now
    ),
    "revoked"
  );
});

test("audit action whitelist only allows platform actions", () => {
  for (const action of [
    "church.created",
    "church.updated",
    "church.activated",
    "church.suspended",
    "church.archived",
    "church.restored",
    "invitation.created",
    "invitation.regenerated",
    "announcement.created",
    "subscription.invoice_paid",
    "platform.something",
    "auth.platform_login_failed",
  ]) {
    assert.equal(isPlatformAuditAction(action), true, action);
  }
  for (const action of [
    "member.created",
    "finance.contribution_created",
    "content.published",
    "event.created",
    "church.deleted",
    "auth.login",
    "",
    null,
  ]) {
    assert.equal(isPlatformAuditAction(action), false, String(action));
  }
});

test("sanitizeAuditRow hides user id and performer name", () => {
  const row = sanitizeAuditRow({
    id: "a1",
    church_id: "c1",
    church_name: "Grace Church",
    user_id: "secret-user-id",
    performed_by: "Private Person",
    has_actor: true,
    action: "church.suspended",
    entity_type: "church",
    entity_id: "c1",
    details: { status: "suspended", memberName: "Private", phone: "09" },
    ip_address: "127.0.0.1",
    created_at: "2026-12-25T00:00:00Z",
  });
  assert.equal(row.actorLabel, "Platform administrator");
  assert.equal(row.churchName, "Grace Church");
  assert.deepEqual(row.details, { status: "suspended" });
  const serialized = JSON.stringify(row);
  assert.ok(!serialized.includes("secret-user-id"));
  assert.ok(!serialized.includes("Private Person"));
  assert.ok(!("user_id" in row));
  assert.ok(!("performed_by" in row));

  const systemRow = sanitizeAuditRow({
    id: "a2",
    action: "platform.job",
    user_id: null,
    has_actor: false,
    details: null,
  });
  assert.equal(systemRow.actorLabel, "System");
});

test("sanitizeAuditDetails keeps only safe keys", () => {
  assert.deepEqual(
    sanitizeAuditDetails({
      churchName: "Grace",
      changedFields: ["phone"],
      email: "private@example.com",
      nested: { secret: true },
      amount: 100,
    }),
    { churchName: "Grace", changedFields: ["phone"], amount: 100 }
  );
  assert.equal(sanitizeAuditDetails(null), null);
  assert.equal(sanitizeAuditDetails({ email: "x@y.z" }), null);
});

test("sanitizeChurchRow removes creator/archiver user ids", () => {
  const row = sanitizeChurchRow({
    id: "c1",
    church_name: "Grace",
    created_by: "u1",
    archived_by: "u2",
    status: "archived",
  });
  assert.deepEqual(row, { id: "c1", church_name: "Grace", status: "archived" });
});

test("money and currency validation", () => {
  assert.equal(validateMoney("12.345"), 12.35);
  assert.equal(validateMoney(0), 0);
  assert.throws(() => validateMoney(-1), /Invalid/);
  assert.throws(() => validateMoney("abc"), /Invalid/);
  assert.equal(validateCurrency("etb"), "ETB");
  assert.equal(validateCurrency(undefined), "ETB");
  assert.throws(() => validateCurrency("e"), /Invalid/);
  assert.throws(() => validateCurrency("ET B"), /Invalid/);
});
