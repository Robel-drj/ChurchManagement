-- Additive migration for OTP-first church-admin invitation verification.
-- Run after migration 005 and before setting EMAIL_OTP_ENABLED=true
-- for the OTP-first code. Safe to run more than once.
-- It does not delete or change existing users, churches, or invitations.

ALTER TABLE church_admin_invitation_otps
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_token_hash VARCHAR(64),
  ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_consumed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_church_admin_invitation_otps_verification
  ON church_admin_invitation_otps (
    invitation_id,
    verification_token_hash,
    verification_expires_at
  )
  WHERE verification_token_hash IS NOT NULL
    AND verification_consumed_at IS NULL
    AND invalidated_at IS NULL;
