import { pool } from "../../../config/database.js";
import { writeAudit } from "../../../utils/audit.js";
import {
  getPlatformFeatures,
  requireMigration,
} from "../shared/platform-features.service.js";
import {
  cleanSearch,
  createHttpError,
  isUuid,
  likePattern,
  parseOptionalDate,
  requiredText,
} from "../shared/platform-utils.js";

const ANNOUNCEMENT_PRIORITIES = ["low", "normal", "high", "urgent"];

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Platform announcements
// ---------------------------------------------------------------------------

function mapAnnouncement(row) {
  const targetChurches = Array.isArray(row.target_churches)
    ? row.target_churches
    : [];
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    priority: row.priority,
    target_type: row.target_type,
    targetType: row.target_type,
    starts_at: row.starts_at,
    startsAt: row.starts_at,
    ends_at: row.ends_at,
    endsAt: row.ends_at,
    status: row.status,
    archived_at: row.archived_at,
    archivedAt: row.archived_at,
    created_at: row.created_at,
    createdAt: row.created_at,
    updated_at: row.updated_at,
    target_churches: targetChurches,
    targetChurches,
    target_church_ids: targetChurches.map((church) => church.id),
    targetChurchIds: targetChurches.map((church) => church.id),
  };
}

const ANNOUNCEMENT_SELECT = `
  SELECT
    a.id, a.title, a.body, a.priority, a.target_type,
    a.starts_at, a.ends_at, a.status, a.archived_at,
    a.created_at, a.updated_at,
    COALESCE(
      (
        SELECT json_agg(
                 json_build_object(
                   'id', c.id,
                   'church_name', c.church_name,
                   'churchName', c.church_name,
                   'church_code', c.church_code,
                   'status', c.status
                 )
                 ORDER BY c.church_name
               )
        FROM platform_announcement_churches pac
        JOIN churches c ON c.id = pac.church_id
        WHERE pac.announcement_id = a.id
      ),
      '[]'::json
    ) AS target_churches
  FROM platform_announcements a
`;

export async function listAnnouncements({
  status,
  search,
  limit = 20,
  offset = 0,
} = {}) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const values = [];
  const conditions = [];
  if (status) {
    values.push(status);
    conditions.push(`a.status = $${values.length}`);
  }
  const term = cleanSearch(search);
  if (term) {
    values.push(likePattern(term));
    const p = values.length;
    conditions.push(
      `(a.title ILIKE $${p} ESCAPE '\\' OR a.body ILIKE $${p} ESCAPE '\\')`
    );
  }
  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total FROM platform_announcements a ${where}`,
    values
  );
  const result = await pool.query(
    `${ANNOUNCEMENT_SELECT} ${where}
     ORDER BY a.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  return {
    announcements: result.rows.map(mapAnnouncement),
    total: countResult.rows[0].total,
  };
}

export async function createAnnouncement(data, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const title = requiredText(data.title, "Title", 2, 200);
  const body = requiredText(data.body, "Body", 1, 5000);
  const priority = data.priority || "normal";
  if (!ANNOUNCEMENT_PRIORITIES.includes(priority)) {
    throw createHttpError("Invalid announcement priority.", 400);
  }
  const targetType = data.targetType || data.target_type || "all";
  if (!["all", "selected"].includes(targetType)) {
    throw createHttpError("Invalid announcement target type.", 400);
  }
  const startsAt = parseOptionalDate(data.startsAt ?? data.starts_at, "startsAt");
  const endsAt = parseOptionalDate(data.endsAt ?? data.ends_at, "endsAt");
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw createHttpError("endsAt must be after startsAt.", 400);
  }

  let churchIds = [];
  if (targetType === "selected") {
    const raw = data.churchIds ?? data.church_ids ?? data.targetChurchIds;
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) {
      throw createHttpError(
        "Select at least one church for a selected announcement.",
        400
      );
    }
    churchIds = [...new Set(raw)];
    if (!churchIds.every(isUuid)) {
      throw createHttpError("Invalid church ID in selection.", 400);
    }
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const warnings = [];
    if (targetType === "selected") {
      const churchesResult = await client.query(
        `SELECT id, church_name, status FROM churches WHERE id = ANY($1::uuid[])`,
        [churchIds]
      );
      if (churchesResult.rowCount !== churchIds.length) {
        throw createHttpError("One or more selected churches were not found.", 404);
      }
      const archived = churchesResult.rows.filter(
        (church) => church.status === "archived"
      );
      if (archived.length) {
        throw createHttpError(
          `Archived churches cannot receive announcements: ${archived
            .map((church) => church.church_name)
            .join(", ")}.`,
          409
        );
      }
      for (const church of churchesResult.rows) {
        if (church.status === "suspended") {
          warnings.push(
            `${church.church_name} is suspended; it will see this announcement only while active.`
          );
        }
      }
    }

    const inserted = await client.query(
      `INSERT INTO platform_announcements
         (title, body, priority, target_type, starts_at, ends_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [title, body, priority, targetType, startsAt, endsAt, actorId]
    );
    const announcementId = inserted.rows[0].id;

    for (const churchId of churchIds) {
      await client.query(
        `INSERT INTO platform_announcement_churches (announcement_id, church_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [announcementId, churchId]
      );
    }

    await writeAudit(client, {
      userId: actorId,
      action: "announcement.created",
      entityType: "platform_announcement",
      entityId: announcementId,
      details: {
        title,
        priority,
        targetType,
        targetChurchCount: churchIds.length,
      },
      ipAddress,
    });

    const result = await client.query(
      `${ANNOUNCEMENT_SELECT} WHERE a.id = $1`,
      [announcementId]
    );
    await client.query("COMMIT");
    return { announcement: mapAnnouncement(result.rows[0]), warnings };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function archiveAnnouncement(id, { actorId, ipAddress }) {
  const features = await getPlatformFeatures();
  requireMigration(features);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT id, title, status FROM platform_announcements
       WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const announcement = current.rows[0];
    if (!announcement) throw createHttpError("Announcement not found.", 404);
    if (announcement.status === "archived") {
      throw createHttpError("This announcement is already archived.", 409);
    }

    await client.query(
      `UPDATE platform_announcements
       SET status = 'archived',
           archived_at = CURRENT_TIMESTAMP,
           archived_by = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [actorId, id]
    );

    await writeAudit(client, {
      userId: actorId,
      action: "announcement.archived",
      entityType: "platform_announcement",
      entityId: id,
      details: { title: announcement.title, status: "archived" },
      ipAddress,
    });

    const result = await client.query(
      `${ANNOUNCEMENT_SELECT} WHERE a.id = $1`,
      [id]
    );
    await client.query("COMMIT");
    return mapAnnouncement(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Church-side read. Permission middleware already guarantees the church is
// active and the caller has church.dashboard.view. Pre-migration: [].
export async function listChurchPlatformAnnouncements(churchId) {
  const features = await getPlatformFeatures();
  if (!features.announcements) return [];

  const result = await pool.query(
    `SELECT a.id, a.title, a.body, a.priority,
            a.starts_at, a.ends_at, a.created_at
     FROM platform_announcements a
     WHERE a.status = 'active'
       AND (a.starts_at IS NULL OR a.starts_at <= CURRENT_TIMESTAMP)
       AND (a.ends_at IS NULL OR a.ends_at > CURRENT_TIMESTAMP)
       AND (
         a.target_type = 'all'
         OR EXISTS (
           SELECT 1 FROM platform_announcement_churches pac
           WHERE pac.announcement_id = a.id AND pac.church_id = $1
         )
       )
     ORDER BY
       CASE a.priority
         WHEN 'urgent' THEN 0
         WHEN 'high' THEN 1
         WHEN 'normal' THEN 2
         ELSE 3
       END,
       a.created_at DESC
     LIMIT 50`,
    [churchId]
  );

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    priority: row.priority,
    starts_at: row.starts_at,
    startsAt: row.starts_at,
    ends_at: row.ends_at,
    endsAt: row.ends_at,
    created_at: row.created_at,
    createdAt: row.created_at,
  }));
}

