import { pool } from "../../../config/database.js";
import {
  PLATFORM_AUDIT_WHERE,
  cleanSearch,
  isPlatformAuditAction,
  likePattern,
  sanitizeAuditRow,
} from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Sanitized platform audit logs
// ---------------------------------------------------------------------------

function buildAuditWhere({ action, search, churchId, dateFrom, dateTo }) {
  const values = [];
  const conditions = [PLATFORM_AUDIT_WHERE];

  if (action) {
    if (!isPlatformAuditAction(action)) {
      // Non-platform actions are never listed, even when asked for directly.
      conditions.push("FALSE");
    } else {
      values.push(action);
      conditions.push(`al.action = $${values.length}`);
    }
  }
  if (churchId) {
    values.push(churchId);
    conditions.push(`al.church_id = $${values.length}`);
  }
  if (dateFrom) {
    values.push(dateFrom);
    conditions.push(`al.created_at >= $${values.length}`);
  }
  if (dateTo) {
    values.push(dateTo);
    conditions.push(`al.created_at <= $${values.length}`);
  }
  const term = cleanSearch(search);
  if (term) {
    values.push(likePattern(term));
    const p = values.length;
    // Safe fields only: never user name, never raw details.
    conditions.push(`(
      al.action ILIKE $${p} ESCAPE '\\'
      OR COALESCE(al.entity_type, '') ILIKE $${p} ESCAPE '\\'
      OR COALESCE(c.church_name, '') ILIKE $${p} ESCAPE '\\'
      OR COALESCE(c.church_code, '') ILIKE $${p} ESCAPE '\\'
    )`);
  }
  return { values, where: `WHERE ${conditions.join(" AND ")}` };
}

export const AUDIT_SELECT = `
  SELECT
    al.id,
    al.church_id,
    c.church_name,
    (al.user_id IS NOT NULL) AS has_actor,
    al.action,
    al.entity_type,
    CASE WHEN al.entity_type = 'user' THEN NULL ELSE al.entity_id END
      AS entity_id,
    al.details,
    al.ip_address::text AS ip_address,
    al.created_at
  FROM audit_logs al
  LEFT JOIN churches c ON c.id = al.church_id
`;

export async function listPlatformAuditLogs({
  action,
  search,
  churchId,
  dateFrom,
  dateTo,
  limit = 20,
  offset = 0,
} = {}) {
  const { values, where } = buildAuditWhere({
    action,
    search,
    churchId,
    dateFrom,
    dateTo,
  });

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM audit_logs al
     LEFT JOIN churches c ON c.id = al.church_id
     ${where}`,
    values
  );

  const result = await pool.query(
    `${AUDIT_SELECT} ${where}
     ORDER BY al.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  return {
    logs: result.rows.map(sanitizeAuditRow),
    total: countResult.rows[0].total,
  };
}

export async function recentPlatformActivity(limit = 10) {
  const result = await pool.query(
    `${AUDIT_SELECT}
     WHERE ${PLATFORM_AUDIT_WHERE}
     ORDER BY al.created_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows.map(sanitizeAuditRow);
}

