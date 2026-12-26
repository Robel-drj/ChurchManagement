import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Route/service modules validate their configuration when imported. These
// placeholders let this unit test run without contacting any service.
process.env.DATABASE_URL ??= "postgresql://test:test@localhost/test";
process.env.JWT_ACCESS_SECRET ??= "test-secret-that-is-at-least-32-characters";

const {
  dailyVerseSchema,
  listDailyVersesQuerySchema,
  isValidVerseDate,
} = await import(
  "../../src/modules/daily-verses/daily-verses.validation.js"
);
const {
  DAILY_VERSE_PERMISSIONS,
  addisAbabaDateString,
  mapDailyVerse,
} = await import("../../src/modules/daily-verses/daily-verses.service.js");
const { default: dailyVersesRoutes } = await import(
  "../../src/modules/daily-verses/daily-verses.routes.js"
);

const validVerse = {
  verseDate: "2026-12-27",
  amharicText: "  የዕለቱ ቃል  ",
  englishText: "The word of the day",
  referenceAmharic: "መዝሙረ ዳዊት 1:1",
  referenceEnglish: "Psalm 1:1",
};

test("daily verse validation trims text and keeps both languages", () => {
  const result = dailyVerseSchema.safeParse(validVerse);

  assert.equal(result.success, true);
  assert.equal(result.data.amharicText, "የዕለቱ ቃል");
  assert.equal(result.data.englishText, "The word of the day");
});

test("daily verse validation allows one language and nulls the other", () => {
  const result = dailyVerseSchema.safeParse({
    verseDate: "2026-12-27",
    englishText: "The word of the day",
    referenceEnglish: "Psalm 1:1",
    amharicText: "   ",
    referenceAmharic: null,
  });

  assert.equal(result.success, true);
  assert.equal(result.data.amharicText, null);
  assert.equal(result.data.referenceAmharic, null);
});

test("daily verse validation requires at least one language text", () => {
  const result = dailyVerseSchema.safeParse({
    verseDate: "2026-12-27",
  });

  assert.equal(result.success, false);
});

test("daily verse validation requires the reference for a language text", () => {
  const result = dailyVerseSchema.safeParse({
    verseDate: "2026-12-27",
    amharicText: "የዕለቱ ቃል",
  });

  assert.equal(result.success, false);
  assert.ok(
    result.error.issues.some(
      (issue) => issue.path[0] === "referenceAmharic"
    )
  );
});

test("daily verse validation rejects a reference without its text", () => {
  const result = dailyVerseSchema.safeParse({
    verseDate: "2026-12-27",
    englishText: "The word of the day",
    referenceEnglish: "Psalm 1:1",
    referenceAmharic: "መዝሙረ ዳዊት 1:1",
  });

  assert.equal(result.success, false);
});

test("daily verse validation enforces text and reference length limits", () => {
  const longText = dailyVerseSchema.safeParse({
    ...validVerse,
    englishText: "a".repeat(1001),
  });
  const longReference = dailyVerseSchema.safeParse({
    ...validVerse,
    referenceEnglish: "a".repeat(201),
  });

  assert.equal(longText.success, false);
  assert.equal(longReference.success, false);
});

test("verse dates must be real YYYY-MM-DD calendar dates", () => {
  assert.equal(isValidVerseDate("2026-12-27"), true);
  assert.equal(isValidVerseDate("2028-02-29"), true);
  assert.equal(isValidVerseDate("2026-02-29"), false);
  assert.equal(isValidVerseDate("2026-02-30"), false);
  assert.equal(isValidVerseDate("27-12-2026"), false);
  assert.equal(isValidVerseDate("2026-12-27T00:00:00Z"), false);

  const result = dailyVerseSchema.safeParse({
    ...validVerse,
    verseDate: "2026-02-30",
  });
  assert.equal(result.success, false);
});

test("list query accepts an inclusive range and rejects bad ranges", () => {
  assert.equal(
    listDailyVersesQuerySchema.safeParse({
      from: "2026-12-01",
      to: "2026-12-31",
    }).success,
    true
  );
  assert.equal(listDailyVersesQuerySchema.safeParse({}).success, true);
  assert.equal(
    listDailyVersesQuerySchema.safeParse({
      from: "2026-12-31",
      to: "2026-12-01",
    }).success,
    false
  );
  assert.equal(
    listDailyVersesQuerySchema.safeParse({ from: "2026-13-01" }).success,
    false
  );
});

test("today is the Africa/Addis_Ababa calendar date", () => {
  // Addis Ababa is UTC+3, so the date rolls over at 21:00 UTC.
  assert.equal(
    addisAbabaDateString(new Date("2026-12-26T20:59:59Z")),
    "2026-12-26"
  );
  assert.equal(
    addisAbabaDateString(new Date("2026-12-26T21:00:00Z")),
    "2026-12-27"
  );
  assert.equal(
    addisAbabaDateString(new Date("2026-12-26T00:00:00Z")),
    "2026-12-26"
  );
});

test("daily verse rows map to the camelCase API shape", () => {
  const verse = mapDailyVerse({
    id: "verse-id",
    church_id: "church-id",
    verse_date: "2026-12-27",
    amharic_text: null,
    english_text: "The word of the day",
    reference_amharic: null,
    reference_english: "Psalm 1:1",
    created_by: "user-id",
    created_at: new Date("2026-12-26T10:00:00Z"),
    updated_at: new Date("2026-12-26T11:00:00Z"),
  });

  assert.deepEqual(verse, {
    id: "verse-id",
    churchId: "church-id",
    verseDate: "2026-12-27",
    amharicText: null,
    englishText: "The word of the day",
    referenceAmharic: null,
    referenceEnglish: "Psalm 1:1",
    createdBy: "user-id",
    createdAt: "2026-12-26T10:00:00.000Z",
    updatedAt: "2026-12-26T11:00:00.000Z",
  });
  assert.equal(mapDailyVerse(null), null);
});

test("daily verse routes are registered under the church path", () => {
  const routes = dailyVersesRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }));

  assert.deepEqual(routes, [
    { path: "/:churchId/daily-verses/today", methods: ["get"] },
    { path: "/:churchId/daily-verses", methods: ["get"] },
    { path: "/:churchId/daily-verses", methods: ["post"] },
    { path: "/:churchId/daily-verses/:id", methods: ["put"] },
    { path: "/:churchId/daily-verses/:id", methods: ["delete"] },
  ]);
});

test("daily verse permission names follow the existing naming", () => {
  assert.deepEqual(DAILY_VERSE_PERMISSIONS, {
    readPublished: "daily_verses.read_published",
    create: "daily_verses.create",
    update: "daily_verses.update",
    delete: "daily_verses.delete",
  });
});

test("migration 008 seeds permissions for the correct roles only", async () => {
  const migration = await readFile(
    new URL("../../migrations/008_daily_verses.sql", import.meta.url),
    "utf8"
  );

  // Today's verse is readable by every church role.
  assert.match(
    migration,
    /'daily_verses\.read_published'[\s\S]*?'church_admin',\s*'secretary',\s*'money_collector',\s*'content_creator',\s*'member'/
  );
  // Write permissions go to church_admin and content_creator only.
  assert.match(
    migration,
    /'daily_verses\.create',\s*'daily_verses\.update',\s*'daily_verses\.delete'[\s\S]*?role_name IN \('church_admin', 'content_creator'\)/
  );
  assert.match(migration, /UNIQUE \(church_id, verse_date\)/);
});

test("new churches seed daily verse permissions in churches.service", async () => {
  const source = await readFile(
    new URL(
      "../../src/modules/platform/churches/churches.service.js",
      import.meta.url
    ),
    "utf8"
  );

  for (const permission of Object.values(DAILY_VERSE_PERMISSIONS)) {
    assert.ok(
      source.includes(`"${permission}"`),
      `${permission} is seeded for new churches`
    );
  }
});
