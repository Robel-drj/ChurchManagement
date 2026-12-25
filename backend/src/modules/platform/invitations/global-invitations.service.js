import { pool } from "../../../config/database.js";
import { expirePendingInvitations } from "../shared/platform-features.service.js";
import {
  EXPIRING_SOON_DAYS,
  cleanSearch,
  likePattern,
} from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Global invitations (sanitized; invited email is allowed, nothing else
// about the invited person is exposed)
// ---------------------------------------------------------------------------

export async function listGlobalInvitations({
  status,
  search,
  churchId,
  limit = 20,
  offset = 0,
} = {}) {
  await expirePendingInvitations();

  const values = [];
  const conditions = [];

  if (status === "expiring-soon") {
    conditions.push(
      `i.status = 'pending'
       AND i.expires_at > CURRENT_TIMESTAMP
       AND i.expires_at <= CURRENT_TIMESTAMP + INTERVAL '${EXPIRING_SOON_DAYS} days'`
    );
  } else if (status) {
    values.push(status);
    conditions.push(`i.status = $${values.length}`);
  }
  if (churchId) {
    values.push(churchId);
    conditions.push(`i.church_id = $${values.length}`);
  }
  const term = cleanSearch(search);
  if (term) {
    values.push(likePattern(term));
    const p = values.length;
    conditions.push(`(
      c.church_name ILIKE $${p} ESCAPE '\\'
      OR c.church_code ILIKE $${p} ESCAPE '\\'
      OR COALESCE(i.invited_email, '') ILIKE $${p} ESCAPE '\\'
    )`);
  }

  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  const from = `
    FROM church_admin_invitations i
    JOIN churches c ON c.id = i.church_id
    LEFT JOIN church_roles cr
      ON cr.id = i.role_id AND cr.church_id = i.church_id
  `;

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total ${from} ${where}`,
    values
  );
  const result = await pool.query(
    `SELECT
       i.id, i.church_id, c.church_name, c.church_code,
       c.status AS church_status,
       i.invited_email, i.status, i.expires_at, i.accepted_at,
       i.created_at, cr.role_name
     ${from} ${where}
     ORDER BY i.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  return {
    invitations: result.rows.map((row) => ({
      id: row.id,
      church_id: row.church_id,
      churchId: row.church_id,
      church_name: row.church_name,
      churchName: row.church_name,
      church_code: row.church_code,
      churchCode: row.church_code,
      church_status: row.church_status,
      churchStatus: row.church_status,
      invited_email: row.invited_email,
      invitedEmail: row.invited_email,
      status: row.status,
      expires_at: row.expires_at,
      expiresAt: row.expires_at,
      accepted_at: row.accepted_at,
      acceptedAt: row.accepted_at,
      created_at: row.created_at,
      createdAt: row.created_at,
      role_name: row.role_name,
    })),
    total: countResult.rows[0].total,
  };
}

