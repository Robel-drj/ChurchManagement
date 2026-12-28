import { createHmac, randomBytes } from "node:crypto";

import bcrypt from "bcrypt";

import { pool } from "../../../config/database.js";
import {
  generateOtpCode,
  getEmailOtpConfig,
  getEmailOtpSettings,
  normalizeOtpEmail,
  timingSafeHexEqual,
} from "../../platform/invitations/invitation-otp.js";

// Forgot-password Stage 1: email self-reset.
//
// The code is sent ONLY to the email saved on the account at
// registration. The address the user types must match that registered
// email (trimmed, case-insensitive); a different or unknown address
// gets the same generic response and no email is sent anywhere, so
// nobody can redirect a reset code to an address they control.

export const GENERIC_FORGOT_MESSAGE =
  "If an account exists with that registered email, a code was sent.";

const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);

export function isPasswordResetEnabled(env = process.env) {
  // Rollback switch: PASSWORD_RESET_ENABLED=false on Render turns the
  // whole feature off. Otherwise it is on when the existing Brevo
  // sender is configured (same env as invitation OTP).
  if (env.PASSWORD_RESET_ENABLED === "false") return false;
  return getEmailOtpConfig(env).configured;
}

export function hashPasswordResetCode(hashSecret, userId, email, code) {
  return createHmac("sha256", hashSecret)
    .update(
      `password-reset-otp:${userId}:${normalizeOtpEmail(email)}:${code}`
    )
    .digest("hex");
}

export const VERIFICATION_PROOF_TTL_MINUTES = 15;

export function hashPasswordResetProof(hashSecret, userId, email, proof) {
  return createHmac("sha256", hashSecret)
    .update(
      `password-reset-proof:${userId}:${normalizeOtpEmail(email)}:${proof}`
    )
    .digest("hex");
}

// Brevo error bodies look like { code: "unauthorized", message: "..." }.
// Only the HTTP status plus that code/message are safe to log, and only
// after stripping anything that could be an email address, a one-time
// code, or an API key/token. The OTP, the API key, the recipient's
// full email, and the email body must never reach the logs.
export function sanitizeProviderErrorText(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/xkeysib-[A-Za-z0-9_-]+/g, "[key]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[token]")
    .replace(/\b\d{6}\b/g, "[code]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function describeBrevoRejection(status, bodyText) {
  let providerCode = "";
  let providerMessage = "";

  try {
    const parsed = JSON.parse(bodyText);
    providerCode = sanitizeProviderErrorText(parsed?.code, 64);
    providerMessage = sanitizeProviderErrorText(parsed?.message, 200);
  } catch {
    // Non-JSON body: do not log it raw, it could contain anything.
    providerMessage = "";
  }

  const details = [
    `status ${status}`,
    providerCode ? `code ${providerCode}` : null,
    providerMessage || null,
  ]
    .filter(Boolean)
    .join(", ");

  return `Email provider rejected the reset email (${details}).`;
}

export async function sendPasswordResetEmail({
  config,
  toEmail,
  code,
  ttlMinutes,
  fetchImpl = fetch,
  timeoutMs = 10_000,
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": config.brevoApiKey,
        "content-type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        sender: {
          name: config.fromName || "Church Management",
          email: config.fromEmail,
        },
        to: [{ email: toEmail }],
        subject: "Your password reset code",
        textContent:
          `Your password reset code is ${code}. ` +
          `It expires in ${ttlMinutes} minutes. ` +
          "If you did not request this code, ignore this email and " +
          "your password stays the same.",
        htmlContent:
          "<p>Your password reset code is:</p>" +
          `<p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>` +
          `<p>It expires in ${ttlMinutes} minutes.</p>` +
          "<p>If you did not request this code, ignore this email and " +
          "your password stays the same.</p>",
      }),
    });

    if (!response.ok) {
      // Read the provider's reason so the log shows WHY Brevo refused
      // (bad key, unverified sender, blocked account, ...). Only the
      // sanitized status/code/message is kept; see
      // describeBrevoRejection. The member still sees the generic
      // response, never this detail.
      let bodyText = "";
      try {
        bodyText = await response.text();
      } catch {
        bodyText = "";
      }
      throw new Error(describeBrevoRejection(response.status, bodyText));
    }
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Email provider timed out sending the reset email.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function resetError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function createPasswordResetService({
  db = pool,
  env = process.env,
  sendEmail = sendPasswordResetEmail,
  generateCode = generateOtpCode,
  generateProof = () => randomBytes(32).toString("base64url"),
  hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS),
  comparePassword = (password, hash) => bcrypt.compare(password, hash),
  now = () => new Date(),
  logger = console,
} = {}) {
  const config = getEmailOtpConfig(env);
  const settings = getEmailOtpSettings(env);
  const ttlMinutes = Math.min(settings.ttlMinutes, 10) || 10;

  async function requestPasswordReset({ email, ipAddress = null }) {
    const generic = { message: GENERIC_FORGOT_MESSAGE };

    if (!isPasswordResetEnabled(env)) return generic;

    const normalizedEmail = normalizeOtpEmail(email);
    if (!normalizedEmail) return generic;

    // The typed email must match the email saved at registration.
    // We look the account up by that exact registered email and later
    // send only to the stored address, never to a typed different one.
    const { rows } = await db.query(
      `SELECT id, email
         FROM users
        WHERE LOWER(email) = $1
          AND account_status = 'active'
        LIMIT 1`,
      [normalizedEmail]
    );
    const user = rows[0];
    if (!user || normalizeOtpEmail(user.email) !== normalizedEmail) {
      return generic;
    }

    const currentTime = now();
    const hourAgo = new Date(currentTime.getTime() - 60 * 60 * 1000);

    const { rows: recentRows } = await db.query(
      `SELECT COUNT(*)::int AS send_count,
              MAX(created_at) AS last_sent_at
         FROM password_reset_otps
        WHERE user_id = $1
          AND created_at > $2`,
      [user.id, hourAgo]
    );
    const recent = recentRows[0] || { send_count: 0, last_sent_at: null };

    if (recent.send_count >= settings.maxSendsPerHour) return generic;

    if (recent.last_sent_at) {
      const cooldownMs = settings.resendCooldownSeconds * 1000;
      if (currentTime.getTime() - new Date(recent.last_sent_at).getTime() < cooldownMs) {
        return generic;
      }
    }

    const code = generateCode();
    const codeHash = hashPasswordResetCode(
      config.hashSecret,
      user.id,
      user.email,
      code
    );
    const expiresAt = new Date(
      currentTime.getTime() + ttlMinutes * 60 * 1000
    );

    // A new code invalidates every earlier unused code and any
    // verification proof issued from an earlier code.
    await db.query(
      `UPDATE password_reset_otps
          SET proof_used_at = $2
        WHERE user_id = $1
          AND verification_proof_hash IS NOT NULL
          AND proof_used_at IS NULL`,
      [user.id, currentTime]
    );
    await db.query(
      `UPDATE password_reset_otps
          SET invalidated_at = $2
        WHERE user_id = $1
          AND used_at IS NULL
          AND invalidated_at IS NULL`,
      [user.id, currentTime]
    );

    const { rows: insertedRows } = await db.query(
      `INSERT INTO password_reset_otps
         (user_id, code_hash, expires_at, max_attempts, request_ip,
          created_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        user.id,
        codeHash,
        expiresAt,
        settings.maxAttempts,
        ipAddress,
        currentTime,
      ]
    );

    try {
      await sendEmail({
        config,
        toEmail: user.email,
        code,
        ttlMinutes,
      });
    } catch (error) {
      // Never log the code or the email body. Kill the code we could
      // not deliver and keep the response generic.
      logger.error("Password reset email could not be sent.", {
        reason: error?.message || "unknown",
      });
      await db.query(
        `UPDATE password_reset_otps
            SET invalidated_at = $2
          WHERE id = $1
            AND used_at IS NULL
            AND invalidated_at IS NULL`,
        [insertedRows[0].id, now()]
      );
    }

    return generic;
  }

  async function verifyPasswordResetCode({ email, code }) {
    if (!isPasswordResetEnabled(env)) {
      throw resetError(
        "Password reset is not available right now. Ask your church administrator.",
        503
      );
    }

    const normalizedEmail = normalizeOtpEmail(email);
    const client = await db.connect();

    try {
      await client.query("BEGIN");

      const { rows } = await client.query(
        `SELECT o.id AS otp_id,
                o.code_hash,
                o.expires_at,
                o.attempts,
                o.max_attempts,
                u.id AS user_id,
                u.email
           FROM password_reset_otps o
           JOIN users u ON u.id = o.user_id
          WHERE LOWER(u.email) = $1
            AND u.account_status = 'active'
            AND o.used_at IS NULL
            AND o.invalidated_at IS NULL
          ORDER BY o.created_at DESC
          LIMIT 1
          FOR UPDATE OF o`,
        [normalizedEmail]
      );
      const row = rows[0];
      const currentTime = now();

      // Same answer for unknown email, no live code, and wrong code:
      // the verify step must not reveal whether an account exists.
      if (!row) {
        throw resetError(
          "That code is invalid or expired. Request a new code."
        );
      }

      if (new Date(row.expires_at).getTime() <= currentTime.getTime()) {
        await client.query(
          `UPDATE password_reset_otps
              SET invalidated_at = $2
            WHERE id = $1`,
          [row.otp_id, currentTime]
        );
        await client.query("COMMIT");
        throw resetError(
          "That code is invalid or expired. Request a new code."
        );
      }

      if (row.attempts >= row.max_attempts) {
        throw resetError("Too many wrong tries. Request a new code.");
      }

      const expectedHash = hashPasswordResetCode(
        config.hashSecret,
        row.user_id,
        row.email,
        code
      );

      if (!timingSafeHexEqual(expectedHash, row.code_hash)) {
        await client.query(
          `UPDATE password_reset_otps
              SET attempts = attempts + 1
            WHERE id = $1`,
          [row.otp_id]
        );
        await client.query("COMMIT");
        throw resetError(
          "That code is invalid or expired. Request a new code."
        );
      }

      // Correct code: consume it and issue a short-lived proof.
      // Only the proof HMAC hash is stored, bound to this user and
      // registered email. The app shows the new-password form only
      // after this step succeeds, like the invitation OTP flow.
      const verificationProof = generateProof();
      const proofHash = hashPasswordResetProof(
        config.hashSecret,
        row.user_id,
        row.email,
        verificationProof
      );
      const proofExpiresAt = new Date(
        currentTime.getTime() + VERIFICATION_PROOF_TTL_MINUTES * 60 * 1000
      );

      await client.query(
        `UPDATE password_reset_otps
            SET used_at = $2,
                verification_proof_hash = $3,
                proof_expires_at = $4,
                proof_used_at = NULL
          WHERE id = $1`,
        [row.otp_id, currentTime, proofHash, proofExpiresAt]
      );

      await client.query(
        `UPDATE password_reset_otps
            SET invalidated_at = $2,
                proof_used_at = COALESCE(proof_used_at, $2)
          WHERE user_id = $1
            AND id <> $3
            AND invalidated_at IS NULL
            AND (used_at IS NULL OR verification_proof_hash IS NOT NULL)`,
        [row.user_id, currentTime, row.otp_id]
      );

      await client.query("COMMIT");
      return {
        message: "Code verified. Choose your new password.",
        verificationProof,
        expiresInMinutes: VERIFICATION_PROOF_TTL_MINUTES,
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction already finished.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async function resetPassword({ email, code, verificationProof, newPassword }) {
    if (verificationProof) {
      return resetPasswordWithProof({ email, verificationProof, newPassword });
    }
    if (!isPasswordResetEnabled(env)) {
      throw resetError(
        "Password reset is not available right now. Ask your church administrator.",
        503
      );
    }

    const normalizedEmail = normalizeOtpEmail(email);
    const client = await db.connect();

    try {
      await client.query("BEGIN");

      const { rows } = await client.query(
        `SELECT o.id AS otp_id,
                o.code_hash,
                o.expires_at,
                o.attempts,
                o.max_attempts,
                u.id AS user_id,
                u.email,
                u.password_hash
           FROM password_reset_otps o
           JOIN users u ON u.id = o.user_id
          WHERE LOWER(u.email) = $1
            AND u.account_status = 'active'
            AND o.used_at IS NULL
            AND o.invalidated_at IS NULL
          ORDER BY o.created_at DESC
          LIMIT 1
          FOR UPDATE OF o`,
        [normalizedEmail]
      );
      const row = rows[0];
      const currentTime = now();

      if (!row) {
        throw resetError(
          "That code is invalid or expired. Request a new code."
        );
      }

      if (new Date(row.expires_at).getTime() <= currentTime.getTime()) {
        await client.query(
          `UPDATE password_reset_otps
              SET invalidated_at = $2
            WHERE id = $1`,
          [row.otp_id, currentTime]
        );
        await client.query("COMMIT");
        throw resetError(
          "That code is invalid or expired. Request a new code."
        );
      }

      if (row.attempts >= row.max_attempts) {
        throw resetError(
          "Too many wrong tries. Request a new code."
        );
      }

      const expectedHash = hashPasswordResetCode(
        config.hashSecret,
        row.user_id,
        row.email,
        code
      );

      if (!timingSafeHexEqual(expectedHash, row.code_hash)) {
        await client.query(
          `UPDATE password_reset_otps
              SET attempts = attempts + 1
            WHERE id = $1`,
          [row.otp_id]
        );
        await client.query("COMMIT");
        throw resetError(
          "That code is invalid or expired. Request a new code."
        );
      }

      if (await comparePassword(newPassword, row.password_hash)) {
        throw resetError(
          "Choose a password different from your current password."
        );
      }

      const passwordHash = await hashPassword(newPassword);

      await client.query(
        `UPDATE users
            SET password_hash = $1
          WHERE id = $2
            AND account_status = 'active'`,
        [passwordHash, row.user_id]
      );

      await client.query(
        `UPDATE password_reset_otps
            SET used_at = $2
          WHERE id = $1`,
        [row.otp_id, currentTime]
      );

      await client.query(
        `UPDATE password_reset_otps
            SET invalidated_at = $2
          WHERE user_id = $1
            AND id <> $3
            AND used_at IS NULL
            AND invalidated_at IS NULL`,
        [row.user_id, currentTime, row.otp_id]
      );

      // Every old session dies with the old password.
      await client.query(
        `UPDATE auth_sessions
            SET revoked_at = $2
          WHERE user_id = $1
            AND revoked_at IS NULL`,
        [row.user_id, currentTime]
      );

      await client.query("COMMIT");
      return { message: "Password reset successful. Sign in with your new password." };
    } catch (error) {
      // Wrong-code and expired paths already committed their attempt /
      // invalidation above; a rollback after commit is a no-op error
      // in pg, so only roll back when the transaction is still open.
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction already finished.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async function resetPasswordWithProof({ email, verificationProof, newPassword }) {
    if (!isPasswordResetEnabled(env)) {
      throw resetError(
        "Password reset is not available right now. Ask your church administrator.",
        503
      );
    }

    const normalizedEmail = normalizeOtpEmail(email);
    const client = await db.connect();

    try {
      await client.query("BEGIN");

      const { rows } = await client.query(
        `SELECT o.id AS otp_id,
                o.verification_proof_hash,
                o.proof_expires_at,
                u.id AS user_id,
                u.email,
                u.password_hash
           FROM password_reset_otps o
           JOIN users u ON u.id = o.user_id
          WHERE LOWER(u.email) = $1
            AND u.account_status = 'active'
            AND o.verification_proof_hash IS NOT NULL
            AND o.proof_used_at IS NULL
            AND o.invalidated_at IS NULL
          ORDER BY o.created_at DESC
          LIMIT 1
          FOR UPDATE OF o`,
        [normalizedEmail]
      );
      const row = rows[0];
      const currentTime = now();

      if (!row) {
        throw resetError(
          "Verification expired. Request a new code."
        );
      }

      if (new Date(row.proof_expires_at).getTime() <= currentTime.getTime()) {
        await client.query(
          `UPDATE password_reset_otps
              SET proof_used_at = $2
            WHERE id = $1`,
          [row.otp_id, currentTime]
        );
        await client.query("COMMIT");
        throw resetError(
          "Verification expired. Request a new code."
        );
      }

      const expectedHash = hashPasswordResetProof(
        config.hashSecret,
        row.user_id,
        row.email,
        verificationProof
      );

      if (!timingSafeHexEqual(expectedHash, row.verification_proof_hash)) {
        throw resetError(
          "Verification expired. Request a new code."
        );
      }

      // Same-as-current keeps the proof usable so the member can
      // simply choose a different password.
      if (await comparePassword(newPassword, row.password_hash)) {
        throw resetError(
          "Choose a password different from your current password."
        );
      }

      const passwordHash = await hashPassword(newPassword);

      await client.query(
        `UPDATE users
            SET password_hash = $1
          WHERE id = $2
            AND account_status = 'active'`,
        [passwordHash, row.user_id]
      );

      await client.query(
        `UPDATE password_reset_otps
            SET proof_used_at = $2
          WHERE id = $1`,
        [row.otp_id, currentTime]
      );

      await client.query(
        `UPDATE password_reset_otps
            SET invalidated_at = $2,
                proof_used_at = COALESCE(proof_used_at, $2)
          WHERE user_id = $1
            AND id <> $3
            AND invalidated_at IS NULL
            AND (used_at IS NULL OR verification_proof_hash IS NOT NULL)`,
        [row.user_id, currentTime, row.otp_id]
      );

      await client.query(
        `UPDATE auth_sessions
            SET revoked_at = $2
          WHERE user_id = $1
            AND revoked_at IS NULL`,
        [row.user_id, currentTime]
      );

      await client.query("COMMIT");
      return { message: "Password reset successful. Sign in with your new password." };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Transaction already finished.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  return { requestPasswordReset, verifyPasswordResetCode, resetPassword };
}

const defaultService = createPasswordResetService();

export const requestPasswordReset = defaultService.requestPasswordReset;
export const verifyPasswordResetCode = defaultService.verifyPasswordResetCode;
export const resetPassword = defaultService.resetPassword;
