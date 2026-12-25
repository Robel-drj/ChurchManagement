-- Additive migration for optional church-admin invitation email OTP.
-- Safe to run more than once. It does not change existing invitation data.
-- Run this before setting EMAIL_OTP_ENABLED=true.

CREATE TABLE IF NOT EXISTS church_admin_invitation_otps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id UUID NOT NULL
    REFERENCES church_admin_invitations(id) ON DELETE CASCADE,
  channel VARCHAR(20) NOT NULL DEFAULT 'email'
    CHECK (channel = 'email'),
  destination_hash VARCHAR(64) NOT NULL,
  code_hash VARCHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
    CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5
    CHECK (max_attempts > 0),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resend_available_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consumed_at TIMESTAMPTZ,
  invalidated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_church_admin_invitation_otps_invitation
  ON church_admin_invitation_otps (invitation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_church_admin_invitation_otps_active
  ON church_admin_invitation_otps (invitation_id, channel, expires_at)
  WHERE consumed_at IS NULL AND invalidated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_church_admin_invitation_otps_sent_at
  ON church_admin_invitation_otps (invitation_id, sent_at DESC);
