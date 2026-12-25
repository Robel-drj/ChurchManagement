import { pool } from "../../../config/database.js";
import {
  expirePendingInvitations,
  getPlatformFeatures,
} from "../shared/platform-features.service.js";
import { recentPlatformActivity } from "../audit-logs/audit-logs.service.js";
import {
  EXPIRING_SOON_DAYS,
  SUBSCRIPTION_EXPIRING_DAYS,
  effectiveSubscriptionStatus,
} from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Overview / needs attention
// ---------------------------------------------------------------------------

async function subscriptionAttentionCounts(features) {
  if (!features.subscriptions) {
    return { subscriptionExpiring: 0, subscriptionOverdue: 0 };
  }
  const result = await pool.query(`
    SELECT
      COUNT(*) FILTER (
        WHERE cs.status IN ('trial', 'active')
          AND COALESCE(
                CASE WHEN cs.status = 'trial' THEN cs.trial_ends_at END,
                cs.ends_at, cs.renewal_at
              ) > CURRENT_TIMESTAMP
          AND COALESCE(
                CASE WHEN cs.status = 'trial' THEN cs.trial_ends_at END,
                cs.ends_at, cs.renewal_at
              ) <= CURRENT_TIMESTAMP + INTERVAL '${SUBSCRIPTION_EXPIRING_DAYS} days'
      )::int AS expiring,
      COUNT(*) FILTER (
        WHERE cs.status NOT IN ('cancelled', 'expired')
          AND (
            cs.status = 'past_due'
            OR (
              COALESCE(cs.ends_at, cs.trial_ends_at) IS NOT NULL
              AND COALESCE(cs.ends_at, cs.trial_ends_at) <= CURRENT_TIMESTAMP
            )
            OR EXISTS (
              SELECT 1 FROM subscription_invoices si
              WHERE si.subscription_id = cs.id
                AND si.status = 'unpaid'
                AND si.due_at IS NOT NULL
                AND si.due_at < CURRENT_TIMESTAMP
            )
          )
      )::int AS overdue
    FROM church_subscriptions cs
  `);
  return {
    subscriptionExpiring: result.rows[0].expiring,
    subscriptionOverdue: result.rows[0].overdue,
  };
}

async function needsAttentionCounts(features) {
  const result = await pool.query(
    `
    SELECT
      COUNT(*) FILTER (WHERE c.status = 'pending')::int AS pending_churches,
      COUNT(*) FILTER (WHERE c.status = 'suspended')::int AS suspended_churches,
      COUNT(*) FILTER (WHERE c.status = 'archived')::int AS archived_churches,
      COUNT(*) FILTER (
        WHERE c.status <> 'archived'
          AND NOT EXISTS (
            SELECT 1 FROM church_admin_invitations ai
            WHERE ai.church_id = c.id AND ai.status = 'accepted'
          )
      )::int AS no_accepted_admin
    FROM churches c
    `
  );
  const invitationResult = await pool.query(
    `
    SELECT
      COUNT(*) FILTER (
        WHERE status = 'pending'
          AND expires_at > CURRENT_TIMESTAMP
          AND expires_at <= CURRENT_TIMESTAMP + ($1::int * INTERVAL '1 day')
      )::int AS expiring,
      COUNT(*) FILTER (WHERE status = 'expired')::int AS expired
    FROM church_admin_invitations
    `,
    [EXPIRING_SOON_DAYS]
  );
  const subscription = await subscriptionAttentionCounts(features);

  return {
    pendingChurches: result.rows[0].pending_churches,
    noAcceptedAdmin: result.rows[0].no_accepted_admin,
    expiringInvitations: invitationResult.rows[0].expiring,
    expiredInvitations: invitationResult.rows[0].expired,
    suspendedChurches: result.rows[0].suspended_churches,
    archivedChurches: features.churchArchive
      ? result.rows[0].archived_churches
      : 0,
    subscriptionExpiring: subscription.subscriptionExpiring,
    subscriptionOverdue: subscription.subscriptionOverdue,
  };
}

export async function getPlatformOverview() {
  await expirePendingInvitations();
  const features = await getPlatformFeatures();

  const churchResult = await pool.query(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'active')::int AS active,
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended,
      COUNT(*) FILTER (WHERE status = 'archived')::int AS archived,
      COUNT(*) FILTER (
        WHERE created_at >= date_trunc('month', CURRENT_TIMESTAMP)
      )::int AS new_this_month,
      COUNT(*) FILTER (
        WHERE status <> 'archived'
          AND NOT EXISTS (
            SELECT 1 FROM church_admin_invitations ai
            WHERE ai.church_id = churches.id AND ai.status = 'accepted'
          )
      )::int AS without_accepted_admin
    FROM churches
  `);
  const churches = churchResult.rows[0];

  const invitationResult = await pool.query(
    `
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
      COUNT(*) FILTER (
        WHERE status = 'pending'
          AND expires_at > CURRENT_TIMESTAMP
          AND expires_at <= CURRENT_TIMESTAMP + ($1::int * INTERVAL '1 day')
      )::int AS expiring_soon,
      COUNT(*) FILTER (WHERE status = 'expired')::int AS expired
    FROM church_admin_invitations
    `,
    [EXPIRING_SOON_DAYS]
  );
  const invitations = invitationResult.rows[0];

  const seriesResult = await pool.query(`
    SELECT
      to_char(month_start, 'YYYY-MM') AS month,
      COUNT(c.id)::int AS count
    FROM generate_series(
      date_trunc('month', CURRENT_TIMESTAMP) - INTERVAL '11 months',
      date_trunc('month', CURRENT_TIMESTAMP),
      INTERVAL '1 month'
    ) AS month_start
    LEFT JOIN churches c
      ON c.created_at >= month_start
     AND c.created_at < month_start + INTERVAL '1 month'
    GROUP BY month_start
    ORDER BY month_start
  `);

  const [needsAttention, recent] = await Promise.all([
    needsAttentionCounts(features),
    recentPlatformActivity(10),
  ]);

  return {
    // Legacy dashboard-summary keys (kept for existing clients).
    totalChurches: churches.total,
    activeChurches: churches.active,
    pendingChurches: churches.pending,
    suspendedChurches: churches.suspended,
    // All-10 overview keys.
    archivedChurches: features.churchArchive ? churches.archived : 0,
    pendingInvitations: invitations.pending,
    expiringSoonInvitations: invitations.expiring_soon,
    expiredInvitations: invitations.expired,
    churchesWithoutAcceptedAdmin: churches.without_accepted_admin,
    newChurchesThisMonth: churches.new_this_month,
    registrationSeries: seriesResult.rows.map((row) => ({
      month: row.month,
      count: row.count,
    })),
    recentPlatformActivity: recent,
    needsAttention,
    migrationRequired: features.migrationRequired,
    features: {
      churchArchive: features.churchArchive,
      announcements: features.announcements,
      subscriptions: features.subscriptions,
    },
  };
}

function mapAttentionChurch(row) {
  return {
    id: row.id,
    church_name: row.church_name,
    churchName: row.church_name,
    church_code: row.church_code,
    churchCode: row.church_code,
    status: row.status,
    created_at: row.created_at,
    createdAt: row.created_at,
  };
}

function mapAttentionInvitation(row) {
  return {
    id: row.id,
    church_id: row.church_id,
    churchId: row.church_id,
    church_name: row.church_name,
    churchName: row.church_name,
    church_code: row.church_code,
    invited_email: row.invited_email,
    invitedEmail: row.invited_email,
    status: row.status,
    expires_at: row.expires_at,
    expiresAt: row.expires_at,
    created_at: row.created_at,
  };
}

export async function getNeedsAttention({ limit = 10 } = {}) {
  await expirePendingInvitations();
  const features = await getPlatformFeatures();
  const counts = await needsAttentionCounts(features);
  const itemLimit = Math.min(Math.max(limit, 1), 50);

  const churchList = async (condition, order = "c.created_at DESC") => {
    const result = await pool.query(
      `SELECT c.id, c.church_name, c.church_code, c.status, c.created_at
       FROM churches c
       WHERE ${condition}
       ORDER BY ${order}
       LIMIT $1`,
      [itemLimit]
    );
    return result.rows.map(mapAttentionChurch);
  };

  const invitationList = async (condition, order) => {
    const result = await pool.query(
      `SELECT i.id, i.church_id, c.church_name, c.church_code,
              i.invited_email, i.status, i.expires_at, i.created_at
       FROM church_admin_invitations i
       JOIN churches c ON c.id = i.church_id
       WHERE ${condition}
       ORDER BY ${order}
       LIMIT $1`,
      [itemLimit]
    );
    return result.rows.map(mapAttentionInvitation);
  };

  const subscriptionList = async (kind) => {
    if (!features.subscriptions) return [];
    const condition =
      kind === "expiring"
        ? `cs.status IN ('trial', 'active')
           AND COALESCE(
                 CASE WHEN cs.status = 'trial' THEN cs.trial_ends_at END,
                 cs.ends_at, cs.renewal_at
               ) > CURRENT_TIMESTAMP
           AND COALESCE(
                 CASE WHEN cs.status = 'trial' THEN cs.trial_ends_at END,
                 cs.ends_at, cs.renewal_at
               ) <= CURRENT_TIMESTAMP + INTERVAL '${SUBSCRIPTION_EXPIRING_DAYS} days'`
        : `cs.status NOT IN ('cancelled', 'expired')
           AND (
             cs.status = 'past_due'
             OR (
               COALESCE(cs.ends_at, cs.trial_ends_at) IS NOT NULL
               AND COALESCE(cs.ends_at, cs.trial_ends_at) <= CURRENT_TIMESTAMP
             )
             OR EXISTS (
               SELECT 1 FROM subscription_invoices si
               WHERE si.subscription_id = cs.id
                 AND si.status = 'unpaid'
                 AND si.due_at IS NOT NULL
                 AND si.due_at < CURRENT_TIMESTAMP
             )
           )`;
    const result = await pool.query(
      `SELECT cs.id, cs.church_id, c.church_name, c.church_code,
              sp.name AS plan_name, cs.status, cs.ends_at, cs.renewal_at,
              cs.trial_ends_at
       FROM church_subscriptions cs
       JOIN churches c ON c.id = cs.church_id
       JOIN subscription_plans sp ON sp.id = cs.plan_id
       WHERE ${condition}
       ORDER BY COALESCE(cs.ends_at, cs.renewal_at, cs.trial_ends_at) ASC NULLS LAST
       LIMIT $1`,
      [itemLimit]
    );
    return result.rows.map((row) => ({
      id: row.id,
      church_id: row.church_id,
      churchId: row.church_id,
      church_name: row.church_name,
      churchName: row.church_name,
      church_code: row.church_code,
      plan_name: row.plan_name,
      planName: row.plan_name,
      status: row.status,
      effectiveStatus: effectiveSubscriptionStatus(row),
      ends_at: row.ends_at,
      endsAt: row.ends_at,
      renewal_at: row.renewal_at,
      renewalAt: row.renewal_at,
      trial_ends_at: row.trial_ends_at,
    }));
  };

  const [
    pendingChurches,
    noAcceptedAdmin,
    expiringInvitations,
    expiredInvitations,
    suspendedChurches,
    archivedChurches,
    subscriptionExpiring,
    subscriptionOverdue,
  ] = await Promise.all([
    churchList("c.status = 'pending'"),
    churchList(`c.status <> 'archived' AND NOT EXISTS (
      SELECT 1 FROM church_admin_invitations ai
      WHERE ai.church_id = c.id AND ai.status = 'accepted'
    )`),
    invitationList(
      `i.status = 'pending'
       AND i.expires_at > CURRENT_TIMESTAMP
       AND i.expires_at <= CURRENT_TIMESTAMP + INTERVAL '${EXPIRING_SOON_DAYS} days'`,
      "i.expires_at ASC"
    ),
    invitationList("i.status = 'expired'", "i.expires_at DESC"),
    churchList("c.status = 'suspended'"),
    features.churchArchive
      ? churchList("c.status = 'archived'")
      : Promise.resolve([]),
    subscriptionList("expiring"),
    subscriptionList("overdue"),
  ]);

  return {
    counts,
    migrationRequired: features.migrationRequired,
    categories: {
      pendingChurches: { count: counts.pendingChurches, items: pendingChurches },
      noAcceptedAdmin: { count: counts.noAcceptedAdmin, items: noAcceptedAdmin },
      expiringInvitations: {
        count: counts.expiringInvitations,
        items: expiringInvitations,
      },
      expiredInvitations: {
        count: counts.expiredInvitations,
        items: expiredInvitations,
      },
      suspendedChurches: {
        count: counts.suspendedChurches,
        items: suspendedChurches,
      },
      archivedChurches: {
        count: counts.archivedChurches,
        items: archivedChurches,
      },
      subscriptionExpiring: {
        count: counts.subscriptionExpiring,
        items: subscriptionExpiring,
      },
      subscriptionOverdue: {
        count: counts.subscriptionOverdue,
        items: subscriptionOverdue,
      },
    },
  };
}


export async function getPlatformDashboardSummary() {
  // Enhanced overview; keeps the legacy total/active/pending/suspended keys.
  return getPlatformOverview();
}
