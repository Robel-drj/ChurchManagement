import { pool } from "../../config/database.js";

// Permission names follow the existing dot-style naming used by content
// (content.read_published / content.create / content.update /
// content.delete). They are seeded for new churches in
// platform/churches/churches.service.js and backfilled for existing
// churches by migration 008_daily_verses.sql.
export const DAILY_VERSE_PERMISSIONS = {
  readPublished: "daily_verses.read_published",
  create: "daily_verses.create",
  update: "daily_verses.update",
  delete: "daily_verses.delete",
};

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// "Today" for a daily verse is the calendar date in Ethiopia, computed
// explicitly with Intl in the Africa/Addis_Ababa time zone (UTC+3), not
// the server or database session time zone. Returns YYYY-MM-DD.
export function addisAbabaDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

const DAILY_VERSE_COLUMNS = `
  id,
  church_id,
  TO_CHAR(verse_date, 'YYYY-MM-DD') AS verse_date,
  amharic_text,
  english_text,
  reference_amharic,
  reference_english,
  created_by,
  created_at,
  updated_at
`;

export function mapDailyVerse(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    churchId: row.church_id,
    verseDate:
      row.verse_date instanceof Date
        ? row.verse_date.toISOString().slice(0, 10)
        : row.verse_date,
    amharicText: row.amharic_text ?? null,
    englishText: row.english_text ?? null,
    referenceAmharic: row.reference_amharic ?? null,
    referenceEnglish: row.reference_english ?? null,
    createdBy: row.created_by ?? null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : row.created_at,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : row.updated_at,
  };
}

function duplicateVerseError() {
  return createHttpError(
    "A daily verse already exists for this date in this church.",
    409
  );
}

export async function getTodayDailyVerse(churchId, now = new Date()) {
  const result = await pool.query(
    `SELECT ${DAILY_VERSE_COLUMNS}
     FROM daily_verses
     WHERE church_id = $1
       AND verse_date = $2::date`,
    [churchId, addisAbabaDateString(now)]
  );

  return mapDailyVerse(result.rows[0] ?? null);
}

// Management list for church_admin / content_creator. Optional inclusive
// from/to date range. Ordered by verse_date DESC, so upcoming and most
// recent verses come first.
export async function listDailyVerses(churchId, filters = {}) {
  const conditions = ["church_id = $1"];
  const values = [churchId];

  if (filters.from) {
    values.push(filters.from);
    conditions.push(`verse_date >= $${values.length}::date`);
  }

  if (filters.to) {
    values.push(filters.to);
    conditions.push(`verse_date <= $${values.length}::date`);
  }

  const result = await pool.query(
    `SELECT ${DAILY_VERSE_COLUMNS}
     FROM daily_verses
     WHERE ${conditions.join(" AND ")}
     ORDER BY verse_date DESC`,
    values
  );

  return result.rows.map(mapDailyVerse);
}

export async function createDailyVerse(churchId, createdBy, input) {
  try {
    const result = await pool.query(
      `INSERT INTO daily_verses (
         church_id,
         verse_date,
         amharic_text,
         english_text,
         reference_amharic,
         reference_english,
         created_by
       )
       VALUES ($1, $2::date, $3, $4, $5, $6, $7)
       RETURNING ${DAILY_VERSE_COLUMNS}`,
      [
        churchId,
        input.verseDate,
        input.amharicText,
        input.englishText,
        input.referenceAmharic,
        input.referenceEnglish,
        createdBy,
      ]
    );

    return mapDailyVerse(result.rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      throw duplicateVerseError();
    }
    throw error;
  }
}

export async function updateDailyVerse(churchId, verseId, input) {
  try {
    const result = await pool.query(
      `UPDATE daily_verses
       SET verse_date = $3::date,
           amharic_text = $4,
           english_text = $5,
           reference_amharic = $6,
           reference_english = $7
       WHERE id = $1
         AND church_id = $2
       RETURNING ${DAILY_VERSE_COLUMNS}`,
      [
        verseId,
        churchId,
        input.verseDate,
        input.amharicText,
        input.englishText,
        input.referenceAmharic,
        input.referenceEnglish,
      ]
    );

    if (result.rowCount === 0) {
      throw createHttpError("Daily verse not found.", 404);
    }

    return mapDailyVerse(result.rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      throw duplicateVerseError();
    }
    throw error;
  }
}

export async function deleteDailyVerse(churchId, verseId) {
  const result = await pool.query(
    `DELETE FROM daily_verses
     WHERE id = $1
       AND church_id = $2
     RETURNING id`,
    [verseId, churchId]
  );

  if (result.rowCount === 0) {
    throw createHttpError("Daily verse not found.", 404);
  }

  return { id: result.rows[0].id };
}
