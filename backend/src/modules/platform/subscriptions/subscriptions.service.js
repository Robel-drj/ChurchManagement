import crypto from "node:crypto";
import { pool } from "../../../config/database.js";
import { writeAudit } from "../../../utils/audit.js";
import {
  getPlatformFeatures,
  requireMigration,
} from "../shared/platform-features.service.js";
import {
  BILLING_PERIODS,
  INVOICE_STATUSES,
  SUBSCRIPTION_STATUSES,
  cleanSearch,
  createHttpError,
  effectiveSubscriptionStatus,
  isUuid,
  likePattern,
  optionalText,
  parseOptionalDate,
  requiredText,
  validateCurrency,
  validateMoney,
} from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Subscription plans / church subscriptions / invoices
// ---------------------------------------------------------------------------

function mapPlan(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: Number(row.price),
    currency: row.currency,
    billing_period: row.billing_period,
    billingPeriod: row.billing_period,
    trial_days: row.trial_days,
    trialDays: row.trial_days,
    is_active: row.is_active,
    isActive: row.is_active,
    created_at: row.created_at,
    createdAt: row.created_at,
    updated_at: row.updated_at,
    updatedAt: row.updated_at,
  };
}

export async function listSubscriptionPlans({ includeInactive = false } = {}) {
  const features = await getPlatformFeatures();
  requireMigration(features);
  const result = await pool.query(
    `SELECT * FROM subscription_plans
     ${includeInactive ? "" : "WHERE is_active = TRUE"}
     ORDER BY is_active DESC, price ASC, name ASC`
  );
  return result.rows.map(mapPlan);
}

function validatePlanInput(data, { partial = false } = {}) {
  const values = {};
  if (!partial || data.name !== undefined) {
    values.name = requiredText(data.name, "Plan name", 2, 120);
  }
  if (data.description !== undefined) {
    values.description = optionalText(data.description, 2000);
  } else if (!partial) {
    values.description = null;
  }
  if (!partial || data.price !== undefined) {
    values.price = validateMoney(data.price ?? 0, "price");
  }
  if (!partial || data.currency !== undefined) {
    values.currency = validateCurrency(data.currency);
  }
  const billingPeriod = data.billingPeriod ?? data.billing_period;
  if (!partial || billingPeriod !== undefined) {
    values.billing_period = billingPeriod || "monthly";
    if (!BILLING_PERIODS.includes(values.billing_period)) {
      throw createHttpError("Invalid billing period.", 400);
    }
  }
  const trialDays = data.trialDays ?? data.trial_days;
  if (!partial || trialDays !== undefined) {
    const parsed = Number(trialDays ?? 0);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 3650) {
      throw createHttpError("Invalid trial days.", 400);
    }
    values.trial_days = parsed;
  }
  const isActive = data.isActive ?? data.is_active;
  if (isActive !== undefined) {
    if (typeof isActive !== "boolean") {
      throw createHttpError("isActive must be true or false.", 400);
    }
    values.is_active = isActive;
  } else if (!partial) {
    values.is_active = true;
  }
  return values;
}

export async function createSubscriptionPlan(data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);
  const values = validatePlanInput(data);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO subscription_plans
         (name, description, price, currency, billing_period, trial_days, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        values.name,
        values.description,
        values.price,
        values.currency,
        values.billing_period,
        values.trial_days,
        values.is_active,
      ]
    );
    const plan = result.rows[0];
    await writeAudit(client, {
      userId: actorId,
      action: "subscription.plan_created",
      entityType: "subscription_plan",
      entityId: plan.id,
      details: {
        planName: plan.name,
        billingPeriod: plan.billing_period,
        amount: Number(plan.price),
        currency: plan.currency,
      },
      ipAddress,
    });
    await client.query("COMMIT");
    return mapPlan(plan);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw createHttpError("A subscription plan with this name already exists.", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function updateSubscriptionPlan(id, data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);
  const values = validatePlanInput(data, { partial: true });
  const entries = Object.entries(values);
  if (!entries.length) {
    throw createHttpError("Provide at least one plan field to update.", 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const assignments = entries.map(
      ([column], index) => `${column} = $${index + 1}`
    );
    const result = await client.query(
      `UPDATE subscription_plans
       SET ${assignments.join(", ")}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${entries.length + 1}
       RETURNING *`,
      [...entries.map(([, value]) => value), id]
    );
    const plan = result.rows[0];
    if (!plan) throw createHttpError("Subscription plan not found.", 404);

    await writeAudit(client, {
      userId: actorId,
      action: "subscription.plan_updated",
      entityType: "subscription_plan",
      entityId: plan.id,
      details: {
        planName: plan.name,
        changedFields: entries.map(([column]) => column),
      },
      ipAddress,
    });
    await client.query("COMMIT");
    return mapPlan(plan);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw createHttpError("A subscription plan with this name already exists.", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

const SUBSCRIPTION_SELECT = `
  SELECT
    cs.id, cs.church_id, c.church_name, c.church_code,
    c.status AS church_status,
    cs.plan_id, sp.name AS plan_name, sp.price AS plan_price,
    sp.currency AS plan_currency, sp.billing_period,
    cs.status, cs.starts_at, cs.ends_at, cs.renewal_at,
    cs.trial_ends_at, cs.notes, cs.created_at, cs.updated_at,
    EXISTS (
      SELECT 1 FROM subscription_invoices si
      WHERE si.subscription_id = cs.id
        AND si.status = 'unpaid'
        AND si.due_at IS NOT NULL
        AND si.due_at < CURRENT_TIMESTAMP
    ) AS has_overdue_invoice
  FROM church_subscriptions cs
  JOIN churches c ON c.id = cs.church_id
  JOIN subscription_plans sp ON sp.id = cs.plan_id
`;

function mapSubscription(row) {
  const effectiveStatus = effectiveSubscriptionStatus(row);
  return {
    id: row.id,
    church_id: row.church_id,
    churchId: row.church_id,
    church_name: row.church_name,
    churchName: row.church_name,
    church_code: row.church_code,
    churchCode: row.church_code,
    church_status: row.church_status,
    churchStatus: row.church_status,
    plan_id: row.plan_id,
    planId: row.plan_id,
    plan_name: row.plan_name,
    planName: row.plan_name,
    plan_price: row.plan_price === null ? null : Number(row.plan_price),
    plan_currency: row.plan_currency,
    billing_period: row.billing_period,
    billingPeriod: row.billing_period,
    status: row.status,
    effective_status: effectiveStatus,
    effectiveStatus,
    starts_at: row.starts_at,
    startsAt: row.starts_at,
    ends_at: row.ends_at,
    endsAt: row.ends_at,
    renewal_at: row.renewal_at,
    renewalAt: row.renewal_at,
    trial_ends_at: row.trial_ends_at,
    trialEndsAt: row.trial_ends_at,
    notes: row.notes,
    has_overdue_invoice: Boolean(row.has_overdue_invoice),
    hasOverdueInvoice: Boolean(row.has_overdue_invoice),
    created_at: row.created_at,
    createdAt: row.created_at,
    updated_at: row.updated_at,
    updatedAt: row.updated_at,
  };
}

function subscriptionStatusCondition(status) {
  // Match the derived effective status as closely as SQL allows.
  switch (status) {
    case "expired":
      return `(cs.status = 'expired'
        OR (cs.status IN ('trial', 'active', 'past_due')
            AND COALESCE(cs.ends_at, cs.trial_ends_at) IS NOT NULL
            AND COALESCE(cs.ends_at, cs.trial_ends_at) <= CURRENT_TIMESTAMP))`;
    case "past_due":
      return `(cs.status = 'past_due'
        OR (cs.status = 'active'
            AND (
              (cs.renewal_at IS NOT NULL AND cs.renewal_at <= CURRENT_TIMESTAMP)
              OR EXISTS (
                SELECT 1 FROM subscription_invoices si
                WHERE si.subscription_id = cs.id
                  AND si.status = 'unpaid'
                  AND si.due_at IS NOT NULL
                  AND si.due_at < CURRENT_TIMESTAMP
              )
            ))
        AND (cs.ends_at IS NULL OR cs.ends_at > CURRENT_TIMESTAMP))`;
    case "trial":
      return `(cs.status = 'trial'
        AND (
          COALESCE(cs.trial_ends_at, cs.ends_at) IS NULL
          OR COALESCE(cs.trial_ends_at, cs.ends_at) > CURRENT_TIMESTAMP
        ))`;
    case "active":
      return `(cs.status = 'active'
        AND (cs.ends_at IS NULL OR cs.ends_at > CURRENT_TIMESTAMP)
        AND (cs.renewal_at IS NULL OR cs.renewal_at > CURRENT_TIMESTAMP)
        AND NOT EXISTS (
          SELECT 1 FROM subscription_invoices si
          WHERE si.subscription_id = cs.id
            AND si.status = 'unpaid'
            AND si.due_at IS NOT NULL
            AND si.due_at < CURRENT_TIMESTAMP
        ))`;
    case "cancelled":
      return `cs.status = 'cancelled'`;
    default:
      return null;
  }
}

export async function listSubscriptions({
  status,
  search,
  churchId,
  limit = 20,
  offset = 0,
} = {}) {
  const features = await getPlatformFeatures();
  requireMigration(features);
  if (status && !SUBSCRIPTION_STATUSES.includes(status)) {
    throw createHttpError("Invalid subscription status filter.", 400);
  }

  const values = [];
  const conditions = [];
  if (status) conditions.push(subscriptionStatusCondition(status));
  if (churchId) {
    values.push(churchId);
    conditions.push(`cs.church_id = $${values.length}`);
  }
  const term = cleanSearch(search);
  if (term) {
    values.push(likePattern(term));
    const p = values.length;
    conditions.push(`(
      c.church_name ILIKE $${p} ESCAPE '\\'
      OR c.church_code ILIKE $${p} ESCAPE '\\'
      OR sp.name ILIKE $${p} ESCAPE '\\'
    )`);
  }
  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  const from = `
    FROM church_subscriptions cs
    JOIN churches c ON c.id = cs.church_id
    JOIN subscription_plans sp ON sp.id = cs.plan_id
  `;

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total ${from} ${where}`,
    values
  );
  const result = await pool.query(
    `${SUBSCRIPTION_SELECT} ${where}
     ORDER BY cs.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  return {
    subscriptions: result.rows.map(mapSubscription),
    total: countResult.rows[0].total,
  };
}

function addBillingPeriod(date, billingPeriod) {
  const next = new Date(date);
  if (billingPeriod === "quarterly") next.setMonth(next.getMonth() + 3);
  else if (billingPeriod === "yearly") next.setFullYear(next.getFullYear() + 1);
  else next.setMonth(next.getMonth() + 1);
  return next;
}

async function loadChurchAndPlan(client, churchId, planId) {
  const churchResult = await client.query(
    `SELECT id, church_name, status FROM churches WHERE id = $1 FOR UPDATE`,
    [churchId]
  );
  const church = churchResult.rows[0];
  if (!church) throw createHttpError("Church not found.", 404);
  if (church.status === "archived") {
    throw createHttpError(
      "Subscription changes are blocked for an archived church. Restore it first.",
      409
    );
  }
  const planResult = await client.query(
    `SELECT * FROM subscription_plans WHERE id = $1`,
    [planId]
  );
  const plan = planResult.rows[0];
  if (!plan) throw createHttpError("Subscription plan not found.", 404);
  return { church, plan };
}

function subscriptionDates(data, plan, status) {
  const startsAt =
    parseOptionalDate(data.startsAt ?? data.starts_at, "startsAt") || new Date();
  let endsAt = parseOptionalDate(data.endsAt ?? data.ends_at, "endsAt");
  let renewalAt = parseOptionalDate(data.renewalAt ?? data.renewal_at, "renewalAt");
  let trialEndsAt = parseOptionalDate(
    data.trialEndsAt ?? data.trial_ends_at,
    "trialEndsAt"
  );

  if (status === "trial" && !trialEndsAt) {
    trialEndsAt = new Date(
      startsAt.getTime() + Number(plan.trial_days || 0) * 24 * 60 * 60 * 1000
    );
    if (!endsAt) endsAt = trialEndsAt;
  }
  if ((status === "active" || status === "past_due") && !endsAt && !renewalAt) {
    renewalAt = addBillingPeriod(startsAt, plan.billing_period);
    endsAt = renewalAt;
  }
  for (const [label, value] of [
    ["endsAt", endsAt],
    ["renewalAt", renewalAt],
    ["trialEndsAt", trialEndsAt],
  ]) {
    if (value && value < startsAt) {
      throw createHttpError(`${label} must not be before startsAt.`, 400);
    }
  }
  return { startsAt, endsAt, renewalAt, trialEndsAt };
}

export async function assignSubscription(data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const churchId = data.churchId ?? data.church_id;
  const planId = data.planId ?? data.plan_id;
  if (!isUuid(churchId)) throw createHttpError("Invalid church ID.", 400);
  if (!isUuid(planId)) throw createHttpError("Invalid plan ID.", 400);
  const status = data.status || "trial";
  if (!SUBSCRIPTION_STATUSES.includes(status) || status === "cancelled" || status === "expired") {
    throw createHttpError(
      "Subscription status must be trial, active, or past_due when assigning.",
      400
    );
  }
  const notes = optionalText(data.notes, 2000);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { church, plan } = await loadChurchAndPlan(client, churchId, planId);
    if (!plan.is_active) {
      throw createHttpError("This subscription plan is inactive.", 409);
    }
    const dates = subscriptionDates(data, plan, status);

    const existingResult = await client.query(
      `SELECT id FROM church_subscriptions
       WHERE church_id = $1 AND status NOT IN ('cancelled', 'expired')
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [churchId]
    );
    const existing = existingResult.rows[0];

    let subscriptionId;
    let action;
    if (existing) {
      // Change the current subscription in place; history stays in audit.
      await client.query(
        `UPDATE church_subscriptions
         SET plan_id = $1, status = $2, starts_at = $3, ends_at = $4,
             renewal_at = $5, trial_ends_at = $6, notes = $7,
             updated_by = $8, updated_at = CURRENT_TIMESTAMP
         WHERE id = $9`,
        [
          planId,
          status,
          dates.startsAt,
          dates.endsAt,
          dates.renewalAt,
          dates.trialEndsAt,
          notes,
          actorId,
          existing.id,
        ]
      );
      subscriptionId = existing.id;
      action = "subscription.updated";
    } else {
      const inserted = await client.query(
        `INSERT INTO church_subscriptions
           (church_id, plan_id, status, starts_at, ends_at, renewal_at,
            trial_ends_at, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
         RETURNING id`,
        [
          churchId,
          planId,
          status,
          dates.startsAt,
          dates.endsAt,
          dates.renewalAt,
          dates.trialEndsAt,
          notes,
          actorId,
        ]
      );
      subscriptionId = inserted.rows[0].id;
      action = "subscription.created";
    }

    await writeAudit(client, {
      churchId,
      userId: actorId,
      action,
      entityType: "church_subscription",
      entityId: subscriptionId,
      details: {
        churchName: church.church_name,
        planName: plan.name,
        status,
      },
      ipAddress,
    });

    const result = await client.query(
      `${SUBSCRIPTION_SELECT} WHERE cs.id = $1`,
      [subscriptionId]
    );
    await client.query("COMMIT");
    return mapSubscription(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw createHttpError(
        "This church already has a current subscription.",
        409
      );
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function updateSubscription(id, data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const currentResult = await client.query(
      `SELECT cs.*, c.church_name, c.status AS church_status
       FROM church_subscriptions cs
       JOIN churches c ON c.id = cs.church_id
       WHERE cs.id = $1
       FOR UPDATE OF cs`,
      [id]
    );
    const current = currentResult.rows[0];
    if (!current) throw createHttpError("Subscription not found.", 404);
    if (current.church_status === "archived") {
      throw createHttpError(
        "Subscription changes are blocked for an archived church. Restore it first.",
        409
      );
    }

    const updates = {};
    if (data.status !== undefined) {
      if (!SUBSCRIPTION_STATUSES.includes(data.status)) {
        throw createHttpError("Invalid subscription status.", 400);
      }
      updates.status = data.status;
    }
    const planId = data.planId ?? data.plan_id;
    if (planId !== undefined) {
      if (!isUuid(planId)) throw createHttpError("Invalid plan ID.", 400);
      const planResult = await client.query(
        `SELECT * FROM subscription_plans WHERE id = $1`,
        [planId]
      );
      const plan = planResult.rows[0];
      if (!plan) throw createHttpError("Subscription plan not found.", 404);
      if (!plan.is_active && planId !== current.plan_id) {
        throw createHttpError("This subscription plan is inactive.", 409);
      }
      updates.plan_id = planId;
    }
    for (const [camel, column] of [
      ["startsAt", "starts_at"],
      ["endsAt", "ends_at"],
      ["renewalAt", "renewal_at"],
      ["trialEndsAt", "trial_ends_at"],
    ]) {
      const raw = data[camel] ?? data[column];
      if (raw !== undefined) {
        updates[column] = parseOptionalDate(raw, camel);
      }
    }
    if (data.notes !== undefined) {
      updates.notes = optionalText(data.notes, 2000);
    }
    if (!Object.keys(updates).length) {
      throw createHttpError("Provide at least one subscription field to update.", 400);
    }

    const entries = Object.entries(updates);
    const assignments = entries.map(
      ([column], index) => `${column} = $${index + 1}`
    );
    await client.query(
      `UPDATE church_subscriptions
       SET ${assignments.join(", ")},
           updated_by = $${entries.length + 1},
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $${entries.length + 2}`,
      [...entries.map(([, value]) => value), actorId, id]
    );

    await writeAudit(client, {
      churchId: current.church_id,
      userId: actorId,
      action: "subscription.updated",
      entityType: "church_subscription",
      entityId: id,
      details: {
        churchName: current.church_name,
        status: updates.status || current.status,
        changedFields: entries.map(([column]) => column),
      },
      ipAddress,
    });

    const result = await client.query(
      `${SUBSCRIPTION_SELECT} WHERE cs.id = $1`,
      [id]
    );
    await client.query("COMMIT");
    return mapSubscription(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw createHttpError(
        "This church already has another current subscription.",
        409
      );
    }
    if (error.code === "23514") {
      throw createHttpError("Invalid subscription dates.", 400);
    }
    throw error;
  } finally {
    client.release();
  }
}

const INVOICE_SELECT = `
  SELECT
    si.id, si.subscription_id, si.church_id,
    c.church_name, c.church_code, sp.name AS plan_name,
    si.invoice_number, si.amount, si.currency, si.status,
    si.issued_at, si.due_at, si.paid_at, si.notes,
    si.created_at, si.updated_at
  FROM subscription_invoices si
  JOIN churches c ON c.id = si.church_id
  JOIN church_subscriptions cs ON cs.id = si.subscription_id
  JOIN subscription_plans sp ON sp.id = cs.plan_id
`;

function mapInvoice(row) {
  return {
    id: row.id,
    subscription_id: row.subscription_id,
    subscriptionId: row.subscription_id,
    church_id: row.church_id,
    churchId: row.church_id,
    church_name: row.church_name,
    churchName: row.church_name,
    church_code: row.church_code,
    churchCode: row.church_code,
    plan_name: row.plan_name,
    planName: row.plan_name,
    invoice_number: row.invoice_number,
    invoiceNumber: row.invoice_number,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    issued_at: row.issued_at,
    issuedAt: row.issued_at,
    due_at: row.due_at,
    dueAt: row.due_at,
    paid_at: row.paid_at,
    paidAt: row.paid_at,
    notes: row.notes,
    created_at: row.created_at,
    createdAt: row.created_at,
    updated_at: row.updated_at,
    updatedAt: row.updated_at,
  };
}

export async function listInvoices({
  status,
  search,
  churchId,
  subscriptionId,
  limit = 20,
  offset = 0,
} = {}) {
  const features = await getPlatformFeatures();
  requireMigration(features);
  if (status && !INVOICE_STATUSES.includes(status)) {
    throw createHttpError("Invalid invoice status filter.", 400);
  }

  const values = [];
  const conditions = [];
  if (status) {
    values.push(status);
    conditions.push(`si.status = $${values.length}`);
  }
  if (churchId) {
    values.push(churchId);
    conditions.push(`si.church_id = $${values.length}`);
  }
  if (subscriptionId) {
    values.push(subscriptionId);
    conditions.push(`si.subscription_id = $${values.length}`);
  }
  const term = cleanSearch(search);
  if (term) {
    values.push(likePattern(term));
    const p = values.length;
    conditions.push(`(
      si.invoice_number ILIKE $${p} ESCAPE '\\'
      OR c.church_name ILIKE $${p} ESCAPE '\\'
      OR c.church_code ILIKE $${p} ESCAPE '\\'
    )`);
  }
  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  const from = `
    FROM subscription_invoices si
    JOIN churches c ON c.id = si.church_id
    JOIN church_subscriptions cs ON cs.id = si.subscription_id
    JOIN subscription_plans sp ON sp.id = cs.plan_id
  `;

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total ${from} ${where}`,
    values
  );
  const result = await pool.query(
    `${INVOICE_SELECT} ${where}
     ORDER BY si.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  return {
    invoices: result.rows.map(mapInvoice),
    total: countResult.rows[0].total,
  };
}

function generateInvoiceNumber() {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `INV-${stamp}-${suffix}`;
}

export async function createInvoice(data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const subscriptionId = data.subscriptionId ?? data.subscription_id;
  if (!isUuid(subscriptionId)) {
    throw createHttpError("Invalid subscription ID.", 400);
  }
  const status = data.status || "unpaid";
  if (!INVOICE_STATUSES.includes(status)) {
    throw createHttpError("Invalid invoice status.", 400);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const subscriptionResult = await client.query(
      `SELECT cs.id, cs.church_id, c.church_name, c.status AS church_status,
              sp.name AS plan_name, sp.price, sp.currency
       FROM church_subscriptions cs
       JOIN churches c ON c.id = cs.church_id
       JOIN subscription_plans sp ON sp.id = cs.plan_id
       WHERE cs.id = $1
       FOR UPDATE OF cs`,
      [subscriptionId]
    );
    const subscription = subscriptionResult.rows[0];
    if (!subscription) throw createHttpError("Subscription not found.", 404);
    if (subscription.church_status === "archived") {
      throw createHttpError(
        "Invoice changes are blocked for an archived church. Restore it first.",
        409
      );
    }

    const amount =
      data.amount === undefined
        ? Number(subscription.price)
        : validateMoney(data.amount, "amount");
    const currency = validateCurrency(data.currency || subscription.currency);
    const issuedAt =
      parseOptionalDate(data.issuedAt ?? data.issued_at, "issuedAt") || new Date();
    const dueAt =
      parseOptionalDate(data.dueAt ?? data.due_at, "dueAt") ||
      new Date(issuedAt.getTime() + 14 * 24 * 60 * 60 * 1000);
    const paidAt =
      status === "paid"
        ? parseOptionalDate(data.paidAt ?? data.paid_at, "paidAt") || new Date()
        : null;
    const invoiceNumber =
      optionalText(data.invoiceNumber ?? data.invoice_number, 80) ||
      generateInvoiceNumber();
    const notes = optionalText(data.notes, 2000);

    const inserted = await client.query(
      `INSERT INTO subscription_invoices
         (subscription_id, church_id, invoice_number, amount, currency,
          status, issued_at, due_at, paid_at, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        subscriptionId,
        subscription.church_id,
        invoiceNumber,
        amount,
        currency,
        status,
        issuedAt,
        dueAt,
        paidAt,
        notes,
        actorId,
      ]
    );
    const invoiceId = inserted.rows[0].id;

    await writeAudit(client, {
      churchId: subscription.church_id,
      userId: actorId,
      action: "subscription.invoice_created",
      entityType: "subscription_invoice",
      entityId: invoiceId,
      details: {
        churchName: subscription.church_name,
        planName: subscription.plan_name,
        invoiceNumber,
        amount,
        currency,
        status,
      },
      ipAddress,
    });

    const result = await client.query(
      `${INVOICE_SELECT} WHERE si.id = $1`,
      [invoiceId]
    );
    await client.query("COMMIT");
    return mapInvoice(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw createHttpError("An invoice with this number already exists.", 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function updateInvoice(id, data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const currentResult = await client.query(
      `SELECT si.*, c.church_name, c.status AS church_status
       FROM subscription_invoices si
       JOIN churches c ON c.id = si.church_id
       WHERE si.id = $1
       FOR UPDATE OF si`,
      [id]
    );
    const current = currentResult.rows[0];
    if (!current) throw createHttpError("Invoice not found.", 404);
    if (current.church_status === "archived") {
      throw createHttpError(
        "Invoice changes are blocked for an archived church. Restore it first.",
        409
      );
    }

    const updates = {};
    if (data.status !== undefined) {
      if (!INVOICE_STATUSES.includes(data.status)) {
        throw createHttpError("Invalid invoice status.", 400);
      }
      updates.status = data.status;
      updates.paid_at =
        data.status === "paid"
          ? parseOptionalDate(data.paidAt ?? data.paid_at, "paidAt") ||
            current.paid_at ||
            new Date()
          : null;
    } else if (data.paidAt !== undefined || data.paid_at !== undefined) {
      updates.paid_at = parseOptionalDate(
        data.paidAt ?? data.paid_at,
        "paidAt"
      );
    }
    if (data.amount !== undefined) {
      updates.amount = validateMoney(data.amount, "amount");
    }
    if (data.currency !== undefined) {
      updates.currency = validateCurrency(data.currency);
    }
    if (data.dueAt !== undefined || data.due_at !== undefined) {
      updates.due_at = parseOptionalDate(data.dueAt ?? data.due_at, "dueAt");
    }
    if (data.issuedAt !== undefined || data.issued_at !== undefined) {
      updates.issued_at =
        parseOptionalDate(data.issuedAt ?? data.issued_at, "issuedAt") ||
        current.issued_at;
    }
    if (data.notes !== undefined) {
      updates.notes = optionalText(data.notes, 2000);
    }
    if (!Object.keys(updates).length) {
      throw createHttpError("Provide at least one invoice field to update.", 400);
    }

    const entries = Object.entries(updates);
    const assignments = entries.map(
      ([column], index) => `${column} = $${index + 1}`
    );
    await client.query(
      `UPDATE subscription_invoices
       SET ${assignments.join(", ")}, updated_at = CURRENT_TIMESTAMP
       WHERE id = $${entries.length + 1}`,
      [...entries.map(([, value]) => value), id]
    );

    await writeAudit(client, {
      churchId: current.church_id,
      userId: actorId,
      action: "subscription.invoice_updated",
      entityType: "subscription_invoice",
      entityId: id,
      details: {
        churchName: current.church_name,
        invoiceNumber: current.invoice_number,
        status: updates.status || current.status,
        changedFields: entries.map(([column]) => column),
      },
      ipAddress,
    });

    const result = await client.query(
      `${INVOICE_SELECT} WHERE si.id = $1`,
      [id]
    );
    await client.query("COMMIT");
    return mapInvoice(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

