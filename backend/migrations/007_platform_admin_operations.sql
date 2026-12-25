BEGIN;

-- Platform-admin operations: church archiving, platform announcements,
-- subscription plans / church subscriptions / manual invoices.
-- Additive and idempotent. No church-private data is touched.

-- ---------------------------------------------------------------------------
-- Auth session metadata (platform Security page: own sessions only)
-- Login/session code records the client IP and user agent on auth_sessions.
-- These columns were assumed to exist but were missing on the live database,
-- which broke login; add them idempotently.
-- ---------------------------------------------------------------------------
ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS ip_address inet,
  ADD COLUMN IF NOT EXISTS user_agent text;

-- ---------------------------------------------------------------------------
-- Church archiving
-- ---------------------------------------------------------------------------
ALTER TABLE churches
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archive_reason TEXT,
  ADD COLUMN IF NOT EXISTS previous_status TEXT;

-- Safely replace any existing status check constraint on churches so that
-- 'archived' is allowed alongside the existing lifecycle statuses.
-- (The base DDL is not in migrations, so the constraint name is unknown;
-- find every check constraint whose definition mentions the status column
-- and replace it with one canonical constraint.)
DO $$
DECLARE
  constraint_record RECORD;
BEGIN
  FOR constraint_record IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE rel.relname = 'churches'
      AND nsp.nspname = current_schema()
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%IN%'
      AND pg_get_constraintdef(con.oid) ILIKE '%pending%'
      AND pg_get_constraintdef(con.oid) ILIKE '%active%'
      AND pg_get_constraintdef(con.oid) ILIKE '%suspended%'
      AND pg_get_constraintdef(con.oid) NOT ILIKE '%previous_status%'
      AND con.conname <> 'churches_status_check'
  LOOP
    EXECUTE format(
      'ALTER TABLE churches DROP CONSTRAINT IF EXISTS %I',
      constraint_record.conname
    );
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE rel.relname = 'churches'
      AND nsp.nspname = current_schema()
      AND con.conname = 'churches_status_check'
  ) THEN
    ALTER TABLE churches
      ADD CONSTRAINT churches_status_check
      CHECK (status IN ('pending', 'active', 'suspended', 'archived'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE rel.relname = 'churches'
      AND nsp.nspname = current_schema()
      AND con.conname = 'churches_previous_status_check'
  ) THEN
    ALTER TABLE churches
      ADD CONSTRAINT churches_previous_status_check
      CHECK (
        previous_status IS NULL
        OR previous_status IN ('pending', 'active', 'suspended')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_churches_status_created
  ON churches(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_churches_archived_at
  ON churches(archived_at DESC)
  WHERE archived_at IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Platform announcements (separate from church membership notifications)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  target_type TEXT NOT NULL DEFAULT 'all'
    CHECK (target_type IN ('all', 'selected')),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  archived_at TIMESTAMPTZ,
  archived_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS platform_announcement_churches (
  announcement_id UUID NOT NULL
    REFERENCES platform_announcements(id) ON DELETE CASCADE,
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (announcement_id, church_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_announcements_status_window
  ON platform_announcements(status, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_platform_announcement_churches_church
  ON platform_announcement_churches(church_id);

-- ---------------------------------------------------------------------------
-- Subscription plans, church subscriptions, manual invoices
-- (Platform billing records only; never church finance/contribution data.)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  description TEXT,
  price NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB'
    CHECK (char_length(btrim(currency)) BETWEEN 3 AND 10),
  billing_period TEXT NOT NULL DEFAULT 'monthly'
    CHECK (billing_period IN ('monthly', 'quarterly', 'yearly')),
  trial_days INTEGER NOT NULL DEFAULT 0 CHECK (trial_days >= 0 AND trial_days <= 3650),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_plans_name_lower
  ON subscription_plans (LOWER(btrim(name)));

CREATE TABLE IF NOT EXISTS church_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial', 'active', 'past_due', 'cancelled', 'expired')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ends_at TIMESTAMPTZ,
  renewal_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CHECK (renewal_at IS NULL OR renewal_at >= starts_at),
  CHECK (trial_ends_at IS NULL OR trial_ends_at >= starts_at)
);

-- At most one current (non-cancelled, non-expired) subscription per church.
CREATE UNIQUE INDEX IF NOT EXISTS uq_church_subscriptions_one_current
  ON church_subscriptions(church_id)
  WHERE status NOT IN ('cancelled', 'expired');

CREATE INDEX IF NOT EXISTS idx_church_subscriptions_church
  ON church_subscriptions(church_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_church_subscriptions_status_dates
  ON church_subscriptions(status, ends_at, renewal_at);

CREATE TABLE IF NOT EXISTS subscription_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL
    REFERENCES church_subscriptions(id) ON DELETE CASCADE,
  church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL
    CHECK (char_length(btrim(invoice_number)) BETWEEN 1 AND 80),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB'
    CHECK (char_length(btrim(currency)) BETWEEN 3 AND 10),
  status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (status IN ('unpaid', 'paid', 'void')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_invoices_number
  ON subscription_invoices(invoice_number);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_church
  ON subscription_invoices(church_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_status_due
  ON subscription_invoices(status, due_at);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_subscription
  ON subscription_invoices(subscription_id, created_at DESC);

-- updated_at triggers (function set_updated_at() comes from migration 001;
-- recreate it here too so this migration is self-contained).
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_platform_announcements_updated_at
  ON platform_announcements;
CREATE TRIGGER trg_platform_announcements_updated_at
BEFORE UPDATE ON platform_announcements
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_subscription_plans_updated_at
  ON subscription_plans;
CREATE TRIGGER trg_subscription_plans_updated_at
BEFORE UPDATE ON subscription_plans
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_church_subscriptions_updated_at
  ON church_subscriptions;
CREATE TRIGGER trg_church_subscriptions_updated_at
BEFORE UPDATE ON church_subscriptions
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_subscription_invoices_updated_at
  ON subscription_invoices;
CREATE TRIGGER trg_subscription_invoices_updated_at
BEFORE UPDATE ON subscription_invoices
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
