import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// finance.service imports the pg pool; placeholders let it load
// without contacting any database. The sweep is tested with a
// fake db object, never the real pool.
process.env.DATABASE_URL ??=
  "postgresql://test:test@localhost:5432/test";
process.env.JWT_ACCESS_SECRET ??=
  "test-secret-that-is-at-least-32-characters";

const { expirePendingContributions, PENDING_EXPIRY_HOURS } =
  await import("../../src/modules/church/finance.service.js");
const { listContributionsQuerySchema } = await import(
  "../../src/modules/church/finance.validation.js"
);

// In-memory fake that applies the same rule the SQL expresses:
// pending + created_at <= now - N hours (N read from the SQL text,
// so a wrong interval in the query fails these tests).
function fakeDb(rows, now) {
  return {
    rows,
    async query(sql, params) {
      const match = sql.match(/INTERVAL '(\d+) hours'/);
      assert.ok(match, "sweep SQL must carry the hour interval");
      assert.match(sql, /payment_status = 'pending'/);
      assert.match(sql, /payment_status = 'expired'/);
      const cutoff = now - Number(match[1]) * 60 * 60 * 1000;
      const churchId = params[0];
      let rowCount = 0;
      for (const row of rows) {
        if (
          row.payment_status === "pending" &&
          row.created_at <= cutoff &&
          (churchId === null || row.church_id === churchId)
        ) {
          row.payment_status = "expired";
          row.expired_at = now;
          rowCount++;
        }
      }
      return { rowCount };
    },
  };
}

const NOW = Date.parse("2026-12-26T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const row = (status, ageMs, church = "church-1") => ({
  payment_status: status,
  created_at: NOW - ageMs,
  church_id: church,
  expired_at: null,
});

test("expiry window is 2 hours", () => {
  assert.equal(PENDING_EXPIRY_HOURS, 2);
});

test("pending at 1h59 stays, at 2h01 expires", async () => {
  const rows = [row("pending", 1 * HOUR + 59 * 60 * 1000), row("pending", 2 * HOUR + 60 * 1000)];
  const expired = await expirePendingContributions(fakeDb(rows, NOW));
  assert.equal(expired, 1);
  assert.equal(rows[0].payment_status, "pending");
  assert.equal(rows[1].payment_status, "expired");
  assert.equal(rows[1].expired_at, NOW);
});

test("confirmed/rejected/reversed are never expired", async () => {
  const rows = [
    row("confirmed", 72 * HOUR),
    row("rejected", 72 * HOUR),
    row("reversed", 72 * HOUR),
    row("expired", 72 * HOUR),
  ];
  const expired = await expirePendingContributions(fakeDb(rows, NOW));
  assert.equal(expired, 0);
  assert.deepEqual(
    rows.map((r) => r.payment_status),
    ["confirmed", "rejected", "reversed", "expired"]
  );
});

test("sweep is idempotent and church-scoped", async () => {
  const rows = [
    row("pending", 5 * HOUR, "church-1"),
    row("pending", 5 * HOUR, "church-2"),
  ];
  const db = fakeDb(rows, NOW);
  assert.equal(await expirePendingContributions(db, "church-1"), 1);
  assert.equal(rows[1].payment_status, "pending");
  assert.equal(await expirePendingContributions(db, "church-1"), 0);
  assert.equal(await expirePendingContributions(db), 1);
  assert.equal(await expirePendingContributions(db), 0);
});

test("list filter accepts expired status", () => {
  const result = listContributionsQuerySchema.safeParse({
    payment_status: "expired",
  });
  assert.equal(result.success, true);
});

test("late verified provider success confirms expired rows", async () => {
  const source = await readFile(
    new URL(
      "../../src/modules/payments/payment.service.js",
      import.meta.url
    ),
    "utf8"
  );
  const confirmations = source.match(
    /payment_status IN \('pending', 'expired'\)/g
  );
  // Chapa confirmAttempt + SantimPay confirmSantimPayAttempt.
  assert.equal(confirmations?.length, 2);
});
