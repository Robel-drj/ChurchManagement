BEGIN;

-- Daily verses: one verse per church per calendar date (Africa/Addis_Ababa
-- "today" is computed by the backend). Additive and idempotent, following
-- migration 007 conventions.

CREATE TABLE IF NOT EXISTS daily_verses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  verse_date DATE NOT NULL,
  amharic_text TEXT
    CHECK (amharic_text IS NULL
           OR char_length(btrim(amharic_text)) BETWEEN 1 AND 1000),
  english_text TEXT
    CHECK (english_text IS NULL
           OR char_length(btrim(english_text)) BETWEEN 1 AND 1000),
  reference_amharic TEXT
    CHECK (reference_amharic IS NULL
           OR char_length(btrim(reference_amharic)) BETWEEN 1 AND 200),
  reference_english TEXT
    CHECK (reference_english IS NULL
           OR char_length(btrim(reference_english)) BETWEEN 1 AND 200),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT daily_verses_church_date_unique
    UNIQUE (church_id, verse_date),

  -- At least one language text, and a reference is required with (and
  -- only with) its language text. Mirrors daily-verses.validation.js.
  CONSTRAINT daily_verses_language_check CHECK (
    (amharic_text IS NOT NULL OR english_text IS NOT NULL)
    AND (amharic_text IS NULL) = (reference_amharic IS NULL)
    AND (english_text IS NULL) = (reference_english IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_daily_verses_church_verse_date
  ON daily_verses (church_id, verse_date DESC);

-- updated_at trigger (function set_updated_at() comes from migration 001;
-- recreate it here too so this migration is self-contained, as in 007).
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_daily_verses_updated_at
  ON daily_verses;
CREATE TRIGGER trg_daily_verses_updated_at
BEFORE UPDATE ON daily_verses
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Permissions (existing dot-style naming, like content.*).
-- New churches get these from PERMISSIONS / ROLE_PERMISSIONS in
-- src/modules/platform/churches/churches.service.js; the inserts below
-- backfill existing churches. Platform administrators receive nothing:
-- they hold no church role and requireChurchPermission rejects them.
-- ---------------------------------------------------------------------------
INSERT INTO permissions (permission_name, description)
VALUES
  ('daily_verses.read_published', 'View the daily verse.'),
  ('daily_verses.create', 'Create daily verses.'),
  ('daily_verses.update', 'Update daily verses.'),
  ('daily_verses.delete', 'Delete daily verses.')
ON CONFLICT (permission_name)
DO UPDATE SET description = EXCLUDED.description;

-- Today's verse: every church role (any active church member).
INSERT INTO role_permissions (role_id, church_id, permission_id)
SELECT cr.id, cr.church_id, p.id
FROM church_roles cr
JOIN permissions p
  ON p.permission_name = 'daily_verses.read_published'
WHERE cr.role_name IN (
  'church_admin',
  'secretary',
  'money_collector',
  'content_creator',
  'member'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- List / create / edit / delete: church_admin and content_creator only.
INSERT INTO role_permissions (role_id, church_id, permission_id)
SELECT cr.id, cr.church_id, p.id
FROM church_roles cr
JOIN permissions p
  ON p.permission_name IN (
    'daily_verses.create',
    'daily_verses.update',
    'daily_verses.delete'
  )
WHERE cr.role_name IN ('church_admin', 'content_creator')
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
