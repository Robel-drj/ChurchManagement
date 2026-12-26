BEGIN;

-- Pending contributions expire after 2 hours (ALL pending: manual
-- and online). New payment_status value 'expired' plus expired_at.
-- Additive and idempotent, following migration 007/008 conventions.
-- Run this in Supabase BEFORE deploying the backend that sweeps.

ALTER TABLE contributions
  ADD COLUMN IF NOT EXISTS expired_at TIMESTAMPTZ;

-- Replace whatever check constraint currently limits payment_status
-- (its name is not in the repo migrations) with one that also allows
-- 'expired'. Safe to run more than once.
DO $$
DECLARE
  constraint_record RECORD;
BEGIN
  FOR constraint_record IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE rel.relname = 'contributions'
      AND nsp.nspname = 'public'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%payment_status%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.contributions DROP CONSTRAINT %I',
      constraint_record.conname
    );
  END LOOP;
END $$;

ALTER TABLE contributions
  DROP CONSTRAINT IF EXISTS contributions_payment_status_check;

ALTER TABLE contributions
  ADD CONSTRAINT contributions_payment_status_check
  CHECK (payment_status IN (
    'pending',
    'confirmed',
    'rejected',
    'reversed',
    'expired'
  ));

-- Sweep index: find old pending rows fast.
CREATE INDEX IF NOT EXISTS idx_contributions_pending_created_at
  ON contributions (created_at)
  WHERE payment_status = 'pending';

COMMIT;
