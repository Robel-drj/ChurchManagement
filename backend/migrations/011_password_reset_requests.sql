-- Forgot password Stage 2: cannot-access-email requests.
-- Run in Supabase BEFORE deploying the Stage 2 backend.
-- Idempotent: safe to run again.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS password_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  church_id uuid NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  note text
);

-- One pending request per member per church (dedupe backstop).
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_requests_one_pending
  ON password_reset_requests (user_id, church_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS password_reset_requests_church_pending
  ON password_reset_requests (church_id, status, requested_at);
