-- Additive migration for forgot-password auto-verify (OTP first,
-- like the invitation flow). Safe to run more than once. It does
-- not change existing user data.
-- Run this in Supabase BEFORE deploying the backend that uses it.
--
-- After the member enters the correct 6-digit code, the code is
-- consumed and a random short-lived verification proof is issued.
-- Only the HMAC hash of that proof is stored here, bound to the
-- user and registered email by the backend. The new-password form
-- opens only after verification, and resetting consumes the proof.

ALTER TABLE password_reset_otps
  ADD COLUMN IF NOT EXISTS verification_proof_hash VARCHAR(64),
  ADD COLUMN IF NOT EXISTS proof_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS proof_used_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_password_reset_otps_proof
  ON password_reset_otps (user_id, proof_expires_at)
  WHERE verification_proof_hash IS NOT NULL AND proof_used_at IS NULL;
