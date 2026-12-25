import crypto from "node:crypto";
import { pool } from "../../../config/database.js";
import { writeAudit } from "../../../utils/audit.js";
import { AUDIT_SELECT } from "../audit-logs/audit-logs.service.js";
import {
  createHttpError,
  isUuid,
  sanitizeAuditRow,
  sessionState,
} from "../shared/platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Platform-admin security: own sessions + own platform login events only
// ---------------------------------------------------------------------------

function hashRefreshToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function getSecurityOverview(userId) {
  const sessionsResult = await pool.query(
    `SELECT id, created_at, expires_at, revoked_at,
            ip_address::text AS ip_address, user_agent
     FROM auth_sessions
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [userId]
  );
  const now = new Date();
  const sessions = sessionsResult.rows.map((row) => ({
    id: row.id,
    created_at: row.created_at,
    createdAt: row.created_at,
    expires_at: row.expires_at,
    expiresAt: row.expires_at,
    revoked_at: row.revoked_at,
    revokedAt: row.revoked_at,
    ip_address: row.ip_address,
    ipAddress: row.ip_address,
    user_agent: row.user_agent,
    userAgent: row.user_agent,
    state: sessionState(row, now),
    // The current session is identified by the client presenting its
    // refresh token on revoke calls; it is never guessed here.
    isCurrent: false,
  }));

  const eventsResult = await pool.query(
    `${AUDIT_SELECT}
     WHERE al.user_id = $1
       AND al.action LIKE 'auth.platform\\_%'
     ORDER BY al.created_at DESC
     LIMIT 50`,
    [userId]
  );
  const events = eventsResult.rows.map(sanitizeAuditRow);

  const statsResult = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM audit_logs
        WHERE user_id = $1
          AND action = 'auth.platform_login_failed'
          AND created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
       ) AS failed_logins_7d,
       (SELECT COUNT(*)::int FROM auth_sessions
        WHERE user_id = $1
          AND revoked_at IS NULL
          AND expires_at > CURRENT_TIMESTAMP
       ) AS active_sessions,
       (SELECT COUNT(DISTINCT ip_address)::int FROM auth_sessions
        WHERE user_id = $1
          AND ip_address IS NOT NULL
          AND created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
       ) AS distinct_ips_30d`,
    [userId]
  );
  const stats = statsResult.rows[0];

  const alerts = [];
  if (stats.failed_logins_7d > 0) {
    alerts.push({
      type: "failed_logins",
      severity: stats.failed_logins_7d >= 5 ? "high" : "normal",
      message: `${stats.failed_logins_7d} failed platform login attempt(s) in the last 7 days.`,
      count: stats.failed_logins_7d,
    });
  }
  if (stats.active_sessions > 1) {
    alerts.push({
      type: "multiple_active_sessions",
      severity: "normal",
      message: `${stats.active_sessions} active sessions. Revoke sessions you do not recognize.`,
      count: stats.active_sessions,
    });
  }
  if (stats.distinct_ips_30d > 1) {
    alerts.push({
      type: "multiple_ips",
      severity: "normal",
      message: `Sessions from ${stats.distinct_ips_30d} different IP addresses in the last 30 days.`,
      count: stats.distinct_ips_30d,
    });
  }

  return {
    sessions,
    events,
    alerts,
    summary: {
      failedLoginsLast7Days: stats.failed_logins_7d,
      activeSessionCount: stats.active_sessions,
      distinctIpsLast30Days: stats.distinct_ips_30d,
    },
  };
}

async function loadCurrentSession(client, userId, currentRefreshToken) {
  if (
    typeof currentRefreshToken !== "string" ||
    currentRefreshToken.trim().length < 20
  ) {
    throw createHttpError("Your current refresh token is required.", 400);
  }
  const result = await client.query(
    `SELECT id FROM auth_sessions
     WHERE user_id = $1
       AND refresh_token_hash = $2
       AND revoked_at IS NULL
       AND expires_at > CURRENT_TIMESTAMP
     FOR UPDATE`,
    [userId, hashRefreshToken(currentRefreshToken.trim())]
  );
  const session = result.rows[0];
  if (!session) {
    throw createHttpError("Current session not found or expired.", 401);
  }
  return session;
}

export async function revokeOtherSessions(
  userId,
  { currentRefreshToken, ipAddress }
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await loadCurrentSession(client, userId, currentRefreshToken);

    const result = await client.query(
      `UPDATE auth_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = $1
         AND id <> $2
         AND revoked_at IS NULL`,
      [userId, current.id]
    );

    await writeAudit(client, {
      userId,
      action: "auth.platform_sessions_revoked",
      entityType: "user",
      entityId: userId,
      details: { outcome: "revoked_others", revokedCount: result.rowCount },
      ipAddress,
    });

    await client.query("COMMIT");
    return { revokedCount: result.rowCount };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function revokeSession(
  userId,
  sessionId,
  { currentRefreshToken, ipAddress }
) {
  if (!isUuid(sessionId)) throw createHttpError("Invalid session ID.", 400);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await loadCurrentSession(client, userId, currentRefreshToken);
    if (current.id === sessionId) {
      throw createHttpError(
        "You cannot revoke your current session here. Use logout instead.",
        409
      );
    }

    const result = await client.query(
      `UPDATE auth_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE id = $1
         AND user_id = $2
         AND revoked_at IS NULL
       RETURNING id`,
      [sessionId, userId]
    );
    if (!result.rows[0]) {
      throw createHttpError("Active session not found.", 404);
    }

    await writeAudit(client, {
      userId,
      action: "auth.platform_session_revoked",
      entityType: "user",
      entityId: userId,
      details: { outcome: "revoked_one", revokedCount: 1 },
      ipAddress,
    });

    await client.query("COMMIT");
    return { revokedCount: 1, sessionId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

