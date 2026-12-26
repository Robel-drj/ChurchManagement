import crypto from "node:crypto";
import { pool } from "../../../config/database.js";
import { writeAudit } from "../../../utils/audit.js";
import { getPlatformFeatures } from "../shared/platform-features.service.js";
import {
  ATTENTION_FILTERS,
  CHURCH_STATUSES,
  SUBSCRIPTION_EXPIRING_DAYS,
  cleanSearch,
  createHttpError,
  effectiveSubscriptionStatus,
  likePattern,
  migrationRequiredError,
  requiredText,
  restoreStatusFor,
} from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Churches (sanitized, enriched)
// ---------------------------------------------------------------------------

function subscriptionLateral(features) {
  if (!features.subscriptions) {
    return `LEFT JOIN LATERAL (SELECT NULL::uuid AS id) sub ON TRUE`;
  }
  return `
    LEFT JOIN LATERAL (
      SELECT
        cs.id, cs.plan_id, sp.name AS plan_name, cs.status,
        cs.starts_at, cs.ends_at, cs.renewal_at, cs.trial_ends_at,
        EXISTS (
          SELECT 1 FROM subscription_invoices si
          WHERE si.subscription_id = cs.id
            AND si.status = 'unpaid'
            AND si.due_at IS NOT NULL
            AND si.due_at < CURRENT_TIMESTAMP
        ) AS has_overdue_invoice
      FROM church_subscriptions cs
      JOIN subscription_plans sp ON sp.id = cs.plan_id
      WHERE cs.church_id = c.id
        AND cs.status NOT IN ('cancelled', 'expired')
      ORDER BY cs.created_at DESC
      LIMIT 1
    ) sub ON TRUE`;
}

function churchSelect(features) {
  const archiveColumns = features.churchArchive
    ? `c.archived_at, c.archive_reason, c.previous_status,`
    : `NULL::timestamptz AS archived_at,
       NULL::text AS archive_reason,
       NULL::text AS previous_status,`;
  const subscriptionColumns = features.subscriptions
    ? `sub.id AS subscription_id, sub.plan_id AS subscription_plan_id,
       sub.plan_name AS subscription_plan_name,
       sub.status AS subscription_status,
       sub.starts_at AS subscription_starts_at,
       sub.ends_at AS subscription_ends_at,
       sub.renewal_at AS subscription_renewal_at,
       sub.trial_ends_at AS subscription_trial_ends_at,
       COALESCE(sub.has_overdue_invoice, FALSE) AS subscription_has_overdue_invoice,`
    : `NULL::uuid AS subscription_id, NULL::uuid AS subscription_plan_id,
       NULL::text AS subscription_plan_name,
       NULL::text AS subscription_status,
       NULL::timestamptz AS subscription_starts_at,
       NULL::timestamptz AS subscription_ends_at,
       NULL::timestamptz AS subscription_renewal_at,
       NULL::timestamptz AS subscription_trial_ends_at,
       FALSE AS subscription_has_overdue_invoice,`;

  // Explicit column list: created_by / archived_by user ids never leave here.
  return `
    SELECT
      c.id,
      c.church_name,
      c.church_code,
      c.address,
      c.phone,
      c.email,
      c.logo_url,
      c.status,
      ${archiveColumns}
      c.created_at,
      c.updated_at,
      EXISTS (
        SELECT 1 FROM church_admin_invitations ai
        WHERE ai.church_id = c.id AND ai.status = 'accepted'
      ) AS has_accepted_admin,
      latest.status AS latest_invitation_status,
      latest.expires_at AS latest_invitation_expires_at,
      latest.created_at AS latest_invitation_created_at,
      ${subscriptionColumns}
      TRUE AS _enriched
    FROM churches c
    LEFT JOIN LATERAL (
      SELECT
        CASE
          WHEN i.status = 'pending'
           AND i.expires_at <= CURRENT_TIMESTAMP THEN 'expired'
          ELSE i.status
        END AS status,
        i.expires_at,
        i.created_at
      FROM church_admin_invitations i
      WHERE i.church_id = c.id
      ORDER BY i.created_at DESC
      LIMIT 1
    ) latest ON TRUE
    ${subscriptionLateral(features)}
  `;
}

export function mapChurchRow(row) {
  if (!row) return null;
  const subscription = row.subscription_id
    ? {
        id: row.subscription_id,
        planId: row.subscription_plan_id,
        planName: row.subscription_plan_name,
        status: row.subscription_status,
        effectiveStatus: effectiveSubscriptionStatus({
          status: row.subscription_status,
          ends_at: row.subscription_ends_at,
          renewal_at: row.subscription_renewal_at,
          trial_ends_at: row.subscription_trial_ends_at,
          has_overdue_invoice: row.subscription_has_overdue_invoice,
        }),
        startsAt: row.subscription_starts_at,
        endsAt: row.subscription_ends_at,
        renewalAt: row.subscription_renewal_at,
        trialEndsAt: row.subscription_trial_ends_at,
      }
    : null;

  return {
    id: row.id,
    church_name: row.church_name,
    churchName: row.church_name,
    church_code: row.church_code,
    churchCode: row.church_code,
    address: row.address,
    phone: row.phone,
    email: row.email,
    logo_url: row.logo_url,
    logoUrl: row.logo_url,
    status: row.status,
    archived_at: row.archived_at ?? null,
    archivedAt: row.archived_at ?? null,
    archive_reason: row.archive_reason ?? null,
    archiveReason: row.archive_reason ?? null,
    previous_status: row.previous_status ?? null,
    previousStatus: row.previous_status ?? null,
    created_at: row.created_at,
    createdAt: row.created_at,
    updated_at: row.updated_at,
    updatedAt: row.updated_at,
    has_accepted_admin: Boolean(row.has_accepted_admin),
    hasAcceptedAdmin: Boolean(row.has_accepted_admin),
    latest_invitation_status: row.latest_invitation_status ?? null,
    latestInvitationStatus: row.latest_invitation_status ?? null,
    latest_invitation_expires_at: row.latest_invitation_expires_at ?? null,
    latestInvitationExpiresAt: row.latest_invitation_expires_at ?? null,
    latest_invitation_created_at: row.latest_invitation_created_at ?? null,
    subscription,
    subscription_status: subscription?.status ?? null,
    subscription_effective_status: subscription?.effectiveStatus ?? null,
    subscription_plan_name: subscription?.planName ?? null,
    subscription_ends_at: subscription?.endsAt ?? null,
    subscription_renewal_at: subscription?.renewalAt ?? null,
  };
}

function attentionCondition(attention, features) {
  switch (attention) {
    case "pending":
      return "c.status = 'pending'";
    case "suspended":
      return "c.status = 'suspended'";
    case "archived":
      return features.churchArchive ? "c.status = 'archived'" : "FALSE";
    case "no-accepted-admin":
      return `c.status <> 'archived' AND NOT EXISTS (
        SELECT 1 FROM church_admin_invitations ai
        WHERE ai.church_id = c.id AND ai.status = 'accepted'
      )`;
    case "subscription-expiring":
      if (!features.subscriptions) return "FALSE";
      return `EXISTS (
        SELECT 1 FROM church_subscriptions cs
        WHERE cs.church_id = c.id
          AND cs.status IN ('trial', 'active')
          AND COALESCE(
                CASE WHEN cs.status = 'trial' THEN cs.trial_ends_at END,
                cs.ends_at, cs.renewal_at
              ) > CURRENT_TIMESTAMP
          AND COALESCE(
                CASE WHEN cs.status = 'trial' THEN cs.trial_ends_at END,
                cs.ends_at, cs.renewal_at
              ) <= CURRENT_TIMESTAMP + INTERVAL '${SUBSCRIPTION_EXPIRING_DAYS} days'
      )`;
    case "subscription-overdue":
      if (!features.subscriptions) return "FALSE";
      return `EXISTS (
        SELECT 1 FROM church_subscriptions cs
        WHERE cs.church_id = c.id
          AND (
            cs.status = 'past_due'
            OR (
              cs.status IN ('trial', 'active', 'past_due')
              AND COALESCE(cs.ends_at, cs.trial_ends_at) IS NOT NULL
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
          AND cs.status NOT IN ('cancelled', 'expired')
      )`;
    default:
      return null;
  }
}

export async function listPlatformChurches({
  status,
  search,
  attention,
  limit = 20,
  offset = 0,
} = {}) {
  if (status && !CHURCH_STATUSES.includes(status)) {
    throw createHttpError("Invalid church status filter.", 400);
  }
  if (attention && !ATTENTION_FILTERS.includes(attention)) {
    throw createHttpError("Invalid attention filter.", 400);
  }

  const features = await getPlatformFeatures();
  const values = [];
  const conditions = [];

  if (status) {
    if (status === "archived" && !features.churchArchive) {
      conditions.push("FALSE");
    } else {
      values.push(status);
      conditions.push(`c.status = $${values.length}`);
    }
  }
  const term = cleanSearch(search);
  if (term) {
    values.push(likePattern(term));
    const p = values.length;
    conditions.push(`(
      c.church_name ILIKE $${p} ESCAPE '\\'
      OR c.church_code ILIKE $${p} ESCAPE '\\'
      OR COALESCE(c.email, '') ILIKE $${p} ESCAPE '\\'
    )`);
  }
  if (attention) {
    conditions.push(attentionCondition(attention, features));
  }

  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM churches c ${where}`,
    values
  );

  const result = await pool.query(
    `${churchSelect(features)} ${where}
     ORDER BY c.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  return {
    churches: result.rows.map(mapChurchRow),
    total: countResult.rows[0].total,
    migrationRequired: features.migrationRequired,
  };
}

export async function getPlatformChurch(churchId, queryable = pool) {
  const features = await getPlatformFeatures(queryable);
  const result = await queryable.query(
    `${churchSelect(features)} WHERE c.id = $1`,
    [churchId]
  );
  return mapChurchRow(result.rows[0] || null);
}

export async function archiveChurch(churchId, { reason, actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  if (!features.churchArchive) throw migrationRequiredError();
  const archiveReason = requiredText(reason, "Archive reason", 3, 500);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT id, status FROM churches WHERE id = $1 FOR UPDATE`,
      [churchId]
    );
    const church = current.rows[0];
    if (!church) throw createHttpError("Church not found.", 404);
    if (church.status === "archived") {
      throw createHttpError("This church is already archived.", 409);
    }

    await client.query(
      `UPDATE churches
       SET previous_status = $1,
           status = 'archived',
           archived_at = CURRENT_TIMESTAMP,
           archived_by = $2,
           archive_reason = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [church.status, actorId, archiveReason, churchId]
    );

    // Pending invitations are kept, but accept/OTP/regenerate are blocked
    // while archived (see invitation.service.js).
    await writeAudit(client, {
      churchId,
      userId: actorId,
      action: "church.archived",
      entityType: "church",
      entityId: churchId,
      details: {
        status: "archived",
        previousStatus: church.status,
        reason: archiveReason,
      },
      ipAddress,
    });

    const updated = await getPlatformChurch(churchId, client);
    await client.query("COMMIT");
    return updated;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function restoreChurch(churchId, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  if (!features.churchArchive) throw migrationRequiredError();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT id, status, previous_status
       FROM churches WHERE id = $1 FOR UPDATE`,
      [churchId]
    );
    const church = current.rows[0];
    if (!church) throw createHttpError("Church not found.", 404);
    if (church.status !== "archived") {
      throw createHttpError("This church is not archived.", 409);
    }

    const restoredStatus = restoreStatusFor(church.previous_status);
    await client.query(
      `UPDATE churches
       SET status = $1,
           archived_at = NULL,
           archived_by = NULL,
           archive_reason = NULL,
           previous_status = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [restoredStatus, churchId]
    );

    await writeAudit(client, {
      churchId,
      userId: actorId,
      action: "church.restored",
      entityType: "church",
      entityId: churchId,
      details: { status: restoredStatus, previousStatus: "archived" },
      ipAddress,
    });

    const updated = await getPlatformChurch(churchId, client);
    await client.query("COMMIT");
    return updated;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


const DEFAULT_ROLES = [
  {
    name: "church_admin",
    description: "Manages the church and its authorized operations.",
  },
  {
    name: "money_collector",
    description: "Manages authorized church financial records and collections.",
  },
  {
    name: "secretary",
    description: "Manages church member registration and member information.",
  },
  {
    name: "content_creator",
    description: "Creates and manages church content, announcements, and events.",
  },
  {
    name: "member",
    description: "Views published church content and available payment methods.",
  },
];

const PERMISSIONS = [
  ["church.dashboard.view", "View the church dashboard."],
  ["church.profile.read", "View church information."],
  ["church.profile.update", "Update church information."],
["notifications.read", "Read church notifications."],
["notifications.manage", "Create and manage church notifications."],
  ["members.read", "View church members."],
  ["members.create", "Register church members."],
  ["members.update", "Update church member information."],

  ["finance.read", "View authorized financial records."],
  ["finance.transaction.create", "Create financial transactions."],
  ["finance.transaction.update", "Update authorized financial transactions."],
  ["finance.payment_methods.read", "View available payment methods."],
  ["finance.payment_methods.manage", "Manage church payment methods."],
["finance.contribution.create_self", "Start an online contribution."],
["finance.contribution.read_own", "View your own online contributions."],
  ["content.read_published", "View published church content."],
  ["content.create", "Create church content."],
  ["content.update", "Update church content."],
  ["content.publish", "Publish church content."],
  ["content.delete", "Delete church content."],
  ["media.upload", "Upload content media."],

  ["daily_verses.read_published", "View the daily verse."],
  ["daily_verses.create", "Create daily verses."],
  ["daily_verses.update", "Update daily verses."],
  ["daily_verses.delete", "Delete daily verses."],

  ["events.read_published", "View published church events."],
  ["events.create", "Create church events."],
  ["events.update", "Update church events."],
  ["events.publish", "Publish church events."],
  ["events.delete", "Delete church events."],

  ["roles.read", "View church roles."],
  ["roles.assign", "Assign roles to church memberships."],
  ["roles.manage", "Manage church roles and permissions."],
];

const ROLE_PERMISSIONS = {
  church_admin: PERMISSIONS.map(([name]) => name),

  money_collector: [
    "church.dashboard.view",
    "finance.read",
    "finance.transaction.create",
    "finance.transaction.update",
    "finance.payment_methods.read",
    "finance.contribution.create_self",
"finance.contribution.read_own",
    "daily_verses.read_published",
  ],

  secretary: [
    "church.dashboard.view",
    "members.read",
    "members.create",
    "members.update",
    "daily_verses.read_published",
  ],

  content_creator: [
    "church.dashboard.view",
    "content.read_published",
    "content.create",
    "content.update",
    "content.publish",
    "content.delete",
    "media.upload",
    "events.read_published",
    "events.create",
    "events.update",
    "events.publish",
    "events.delete",
    "daily_verses.read_published",
    "daily_verses.create",
    "daily_verses.update",
    "daily_verses.delete",
  ],

  member: [
    "notifications.read",
    "content.read_published",
    "events.read_published",
    "finance.payment_methods.read",
    "daily_verses.read_published",
  ],
};

function generateChurchCode(churchName) {
  const prefix = churchName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 8) || "CHURCH";

  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();

  return `${prefix}-${suffix}`;
}

export async function createChurch(
  data,
  createdBy,
  ipAddress = null
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const churchCode = generateChurchCode(data.churchName);

    const churchResult = await client.query(
      `INSERT INTO churches (
          church_name,
          church_code,
          address,
          phone,
          email,
          logo_url,
          status,
          created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
       RETURNING id, church_name, church_code, address, phone, email,
                 logo_url, status, created_at, updated_at`,
      [
        data.churchName,
        churchCode,
        data.address || null,
        data.phone || null,
        data.email || null,
        data.logoUrl || null,
        createdBy,
      ]
    );

    const church = churchResult.rows[0];

    await writeAudit(client, {
      churchId: church.id,
      userId: createdBy,
      action: "church.created",
      entityType: "church",
      entityId: church.id,
      details: {
        churchName: church.church_name,
        churchCode: church.church_code,
        initialStatus: church.status,
      },
      ipAddress,
    });
    // Create all default roles for this church.
    const roleIds = {};

    for (const role of DEFAULT_ROLES) {
      const result = await client.query(
        `INSERT INTO church_roles (
            church_id,
            role_name,
            description
         )
         VALUES ($1, $2, $3)
         RETURNING id`,
        [church.id, role.name, role.description]
      );

      roleIds[role.name] = result.rows[0].id;
    }

    // Create global permission definitions if they do not exist.
    const permissionIds = {};

    for (const [permissionName, description] of PERMISSIONS) {
      const result = await client.query(
        `INSERT INTO permissions (permission_name, description)
         VALUES ($1, $2)
         ON CONFLICT (permission_name)
         DO UPDATE SET description = EXCLUDED.description
         RETURNING id`,
        [permissionName, description]
      );

      permissionIds[permissionName] = result.rows[0].id;
    }

    // Assign the appropriate permissions to each church role.
    for (const [roleName, permissionNames] of Object.entries(ROLE_PERMISSIONS)) {
      for (const permissionName of permissionNames) {
        await client.query(
          `INSERT INTO role_permissions (
              role_id,
              church_id,
              permission_id
           )
           VALUES ($1, $2, $3)
           ON CONFLICT (role_id, permission_id) DO NOTHING`,
          [
            roleIds[roleName],
            church.id,
            permissionIds[permissionName],
          ]
        );
      }
    }

    const enrichedChurch = await getPlatformChurch(church.id, client);

    await client.query("COMMIT");

    return {
      church: enrichedChurch || church,
      rolesCreated: Object.keys(roleIds),
      permissionsCreated: PERMISSIONS.length,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function updateChurch(
  churchId,
  data,
  updatedBy,
  ipAddress = null
) {
  const allowedFields = {
    churchName: "church_name",
    address: "address",
    phone: "phone",
    email: "email",
    logoUrl: "logo_url",
  };

  const updates = [];
  const values = [];
  const changedFields = [];

  for (const [key, column] of Object.entries(allowedFields)) {
    if (data[key] !== undefined) {
      values.push(data[key]);
      updates.push(`${column} = $${values.length}`);
      changedFields.push(column);
    }
  }

  if (updates.length === 0) {
    return null;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const currentResult = await client.query(
      `SELECT id, status FROM churches WHERE id = $1 FOR UPDATE`,
      [churchId]
    );
    const current = currentResult.rows[0];
    if (!current) {
      await client.query("ROLLBACK");
      return null;
    }
    if (current.status === "archived") {
      throw createHttpError(
        "This church is archived. Restore it before editing.",
        409
      );
    }

    values.push(churchId);

    const result = await client.query(
      `UPDATE churches
       SET ${updates.join(", ")},
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $${values.length}
       RETURNING id, church_name, church_code, address, phone, email,
                 logo_url, status, created_at, updated_at`,
      values
    );

    const church = result.rows[0];

    if (!church) {
      await client.query("ROLLBACK");
      return null;
    }

    await writeAudit(client, {
      churchId,
      userId: updatedBy,
      action: "church.updated",
      entityType: "church",
      entityId: churchId,
      details: {
        changedFields,
      },
      ipAddress,
    });

    const enrichedChurch = await getPlatformChurch(churchId, client);

    await client.query("COMMIT");

    return enrichedChurch || church;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateChurchStatus(
  churchId,
  status,
  updatedBy,
  ipAddress = null
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const currentResult = await client.query(
      `SELECT id, status FROM churches WHERE id = $1 FOR UPDATE`,
      [churchId]
    );
    const current = currentResult.rows[0];
    if (!current) {
      await client.query("ROLLBACK");
      return null;
    }
    if (current.status === "archived") {
      throw createHttpError(
        "This church is archived. Restore it before activating or suspending.",
        409
      );
    }

    const result = await client.query(
      `UPDATE churches
       SET status = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, church_name, church_code, address, phone, email,
                 logo_url, status, created_at, updated_at`,
      [status, churchId]
    );

    const church = result.rows[0];

    if (!church) {
      await client.query("ROLLBACK");
      return null;
    }

    await writeAudit(client, {
      churchId,
      userId: updatedBy,
      action: status === "active" ? "church.activated" : "church.suspended",
      entityType: "church",
      entityId: churchId,
      details: { status },
      ipAddress,
    });

    const enrichedChurch = await getPlatformChurch(churchId, client);

    await client.query("COMMIT");

    return enrichedChurch || church;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listChurches({
  status,
  search,
  attention,
  limit = 20,
  offset = 0,
}) {
  // Sanitized + enriched (archive fields, latest invitation, subscription
  // summary, has-accepted-admin from invitation status only) with total.
  return listPlatformChurches({ status, search, attention, limit, offset });
}

export async function getChurchById(churchId) {
  return getPlatformChurch(churchId);
}

