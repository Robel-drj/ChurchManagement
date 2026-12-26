-- Additive migration for forgot-password Stage 1 (email self-reset).
-- Safe to run more than once. It does not change existing user data.
-- Run this in Supabase BEFORE deploying the backend that uses it.

CREATE TABLE IF NOT EXISTS password_reset_otps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL
    REFERENCES users(id) ON DELETE CASCADE,
  code_hash VARCHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
    CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5
    CHECK (max_attempts > 0),
  request_ip INET,
  used_at TIMESTAMPTZ,
  invalidated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_password_reset_otps_user
  ON password_reset_otps (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_password_reset_otps_active
  ON password_reset_otps (user_id, expires_at)
  WHERE used_at IS NULL AND invalidated_at IS NULL;
