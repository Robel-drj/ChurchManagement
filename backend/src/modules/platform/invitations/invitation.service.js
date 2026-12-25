
import { randomBytes, createHash } from "node:crypto";
import { pool } from "../../../config/database.js";
import bcrypt from "bcrypt";
import { writeAudit } from "../../../utils/audit.js";
import {
  getPhoneLookupKey,
  phonesMatch,
} from "../../../utils/phone.js";
import {
  PLATFORM_ADMIN_ROLE,
  PLATFORM_ADMIN_ROLE_CONFLICT_MESSAGE,
  userHasPlatformAdminRole,
} from "../../../utils/platformAccess.js";
import {
  generateOtpCode,
  generateOtpVerificationToken,
  getEmailOtpConfig,
  getEmailOtpSettings,
  hashOtpCode,
  hashOtpDestination,
  hashOtpVerificationToken,
  isEmailOtpEnabled,
  isValidOtpCode,
  isValidOtpVerificationToken,
  maskEmail,
  normalizeOtpEmail,
  sendInvitationOtpEmail,
  timingSafeHexEqual,
} from "./invitation-otp.js";

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function throwIfOtpVerificationSchemaMissing(error) {
  if (error?.code === "42703" || error?.code === "42P01") {
    throw createHttpError(
      "Email verification is not ready. Run migration 006, then try again.",
      503
    );
  }
  throw error;
}

async function invalidateInvitationOtps(queryable, invitationId) {
  if (!isEmailOtpEnabled()) return;

  try {
    await queryable.query(
      `UPDATE church_admin_invitation_otps
       SET invalidated_at = COALESCE(invalidated_at, CURRENT_TIMESTAMP),
           verification_token_hash = NULL,
           verification_expires_at = NULL
       WHERE invitation_id = $1
         AND verification_consumed_at IS NULL
         AND (
           invalidated_at IS NULL
           OR verification_token_hash IS NOT NULL
         )`,
      [invitationId]
    );
  } catch (error) {
    throwIfOtpVerificationSchemaMissing(error);
  }
}

function assertEmailOtpConfigured() {
  const config = getEmailOtpConfig();
  if (!config.configured) {
    throw createHttpError(
      "Email verification is not configured. Contact the platform administrator.",
      503
    );
  }
  return config;
}

async function loadInvitationByToken(queryable, tokenHash, forUpdate = false) {
  const result = await queryable.query(
    `SELECT
       i.id,
       i.church_id,
       i.role_id,
       i.invited_email,
       i.invited_phone,
       i.status,
       i.expires_at,
       i.invited_by,
       c.church_name,
       c.status AS church_status,
       cr.role_name
     FROM church_admin_invitations i
     JOIN churches c ON c.id = i.church_id
     JOIN church_roles cr
       ON cr.id = i.role_id
      AND cr.church_id = i.church_id
     WHERE i.token_hash = $1
     LIMIT 1${forUpdate ? "\n     FOR UPDATE OF i" : ""}`,
    [tokenHash]
  );
  return result.rows[0] || null;
}

function assertInvitationBasics(invitation) {
  if (!invitation) {
    throw createHttpError("Invalid invitation token.", 404);
  }
  if (invitation.status !== "pending") {
    throw createHttpError(
      `This invitation is ${invitation.status}.`,
      409
    );
  }
  if (invitation.church_status === "archived") {
    throw createHttpError(
      "This church is archived. Invitations cannot be used until it is restored.",
      409
    );
  }
  if (invitation.church_status === "suspended") {
    throw createHttpError(
      "This church is currently suspended.",
      409
    );
  }
  if (invitation.role_name !== "church_admin") {
    throw createHttpError(
      "This invitation is not for a Church Admin role.",
      403
    );
  }
}

function invitationOtpGate(invitation, verificationExpired = false) {
  const settings = getEmailOtpSettings();
  return {
    otpRequired: true,
    otpVerified: false,
    otpChannel: "email",
    otpDestinationMasked: maskEmail(invitation.invited_email),
    otpExpiresInSeconds: settings.ttlMinutes * 60,
    otpResendAfterSeconds: settings.resendCooldownSeconds,
    ...(verificationExpired ? { otpVerificationExpired: true } : {}),
  };
}

async function findExistingUsers(queryable, invitation, forUpdate = false) {
  const invitedPhoneLookupKey = getPhoneLookupKey(
    invitation.invited_phone
  );
  const result = await queryable.query(
    `SELECT id, full_name, email, phone, password_hash, account_status
     FROM users
     WHERE (
       $1::varchar IS NOT NULL
       AND LOWER(email) = $1
     )
     OR (
       $2::varchar IS NOT NULL
       AND (
         phone = $2
         OR (
           $3::text IS NOT NULL
           AND RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 9) = $3
         )
       )
     )${forUpdate ? "\n     FOR UPDATE" : ""}`,
    [
      invitation.invited_email,
      invitation.invited_phone,
      invitedPhoneLookupKey,
    ]
  );
  return result.rows;
}

async function validateExistingUser(queryable, invitation, existingUser) {
  if (!existingUser) return;

  if (await userHasPlatformAdminRole(queryable, existingUser.id)) {
    throw createHttpError(
      PLATFORM_ADMIN_ROLE_CONFLICT_MESSAGE,
      409
    );
  }
  if (
    invitation.invited_email &&
    existingUser.email?.toLowerCase() !==
      invitation.invited_email.toLowerCase()
  ) {
    throw createHttpError(
      "The account email does not match the invitation.",
      409
    );
  }
  if (
    invitation.invited_phone &&
    !phonesMatch(existingUser.phone, invitation.invited_phone)
  ) {
    throw createHttpError(
      "The account phone does not match the invitation.",
      409
    );
  }
  if (existingUser.account_status !== "active") {
    throw createHttpError(
      "This account is disabled. Contact the platform administrator.",
      403
    );
  }
}

async function findValidOtpVerification(
  queryable,
  invitation,
  verificationToken,
  forUpdate = false
) {
  if (!isValidOtpVerificationToken(verificationToken)) return null;

  const config = assertEmailOtpConfigured();
  const invitedEmail = normalizeOtpEmail(invitation.invited_email);
  const verificationTokenHash = hashOtpVerificationToken(
    config.hashSecret,
    invitation.id,
    invitedEmail,
    verificationToken
  );

  let result;
  try {
    result = await queryable.query(
      `SELECT
         id,
         destination_hash,
         verification_token_hash,
         verification_expires_at
       FROM church_admin_invitation_otps
       WHERE invitation_id = $1
         AND channel = 'email'
         AND verified_at IS NOT NULL
         AND verification_token_hash = $2
         AND verification_expires_at > CURRENT_TIMESTAMP
         AND verification_consumed_at IS NULL
         AND invalidated_at IS NULL
       ORDER BY verified_at DESC
       LIMIT 1${forUpdate ? "\n       FOR UPDATE" : ""}`,
      [invitation.id, verificationTokenHash]
    );
  } catch (error) {
    throwIfOtpVerificationSchemaMissing(error);
  }

  const verification = result.rows[0];
  if (!verification) return null;

  const destinationMatches = timingSafeHexEqual(
    verification.destination_hash,
    hashOtpDestination(config.hashSecret, invitation.id, invitedEmail)
  );
  const tokenMatches = timingSafeHexEqual(
    verification.verification_token_hash,
    verificationTokenHash
  );
  return destinationMatches && tokenMatches ? verification : null;
}

async function requireValidOtpVerification(
  queryable,
  invitation,
  verificationToken
) {
  const verification = await findValidOtpVerification(
    queryable,
    invitation,
    verificationToken,
    true
  );
  if (!verification) {
    throw createHttpError(
      "Verify the invited email first, then complete the invitation form.",
      401
    );
  }
  return verification;
}

async function invitedContactBelongsToPlatformAdmin(
  queryable,
  email,
  phone
) {
  const phoneLookupKey = getPhoneLookupKey(phone);
  const result = await queryable.query(
    `SELECT 1
     FROM users u
     JOIN user_platform_roles upr ON upr.user_id = u.id
     JOIN platform_roles pr ON pr.id = upr.role_id
     WHERE pr.role_name = $4
       AND (
         ($1::text IS NOT NULL AND LOWER(u.email) = $1)
         OR (
           $2::text IS NOT NULL
           AND (
             u.phone = $2
             OR (
               $3::text IS NOT NULL
               AND RIGHT(
                 REGEXP_REPLACE(u.phone, '[^0-9]', '', 'g'),
                 9
               ) = $3
             )
           )
         )
       )
     LIMIT 1`,
    [email, phone, phoneLookupKey, PLATFORM_ADMIN_ROLE]
  );

  return result.rowCount > 0;
}

export async function createChurchAdminInvitation({
  churchId,
  invitedEmail,
  invitedPhone,
  invitedBy,
  ipAddress = null,
}) {
  const email = invitedEmail?.trim().toLowerCase() || null;
  const phone = invitedPhone?.trim() || null;

  if (!email && !phone) {
    throw createHttpError(
      "An email address or phone number is required."
    );
  }

  if (isEmailOtpEnabled() && !email) {
    throw createHttpError(
      "An invited email address is required while email OTP is enabled."
    );
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const churchResult = await client.query(
      `SELECT id, church_name, status
       FROM churches
       WHERE id = $1`,
      [churchId]
    );

    const church = churchResult.rows[0];

    if (!church) {
      throw createHttpError("Church not found.", 404);
    }

    if (church.status === "archived") {
      throw createHttpError(
        "You cannot invite a Church Admin for an archived church. Restore it first.",
        409
      );
    }

    if (church.status === "suspended") {
      throw createHttpError(
        "You cannot invite a Church Admin for a suspended church.",
        409
      );
    }

    if (
      await invitedContactBelongsToPlatformAdmin(
        client,
        email,
        phone
      )
    ) {
      throw createHttpError(
        PLATFORM_ADMIN_ROLE_CONFLICT_MESSAGE,
        409
      );
    }

    const roleResult = await client.query(
      `SELECT id
       FROM church_roles
       WHERE church_id = $1
         AND role_name = 'church_admin'
       LIMIT 1`,
      [churchId]
    );

    const churchAdminRole = roleResult.rows[0];

    if (!churchAdminRole) {
      throw createHttpError(
        "The church_admin role has not been configured for this church.",
        409
      );
    }

    await client.query(
      `UPDATE church_admin_invitations
       SET status = 'expired'
       WHERE church_id = $1
         AND status = 'pending'
         AND expires_at <= CURRENT_TIMESTAMP`,
      [churchId]
    );

    const duplicateResult = await client.query(
      `SELECT id
       FROM church_admin_invitations
       WHERE church_id = $1
         AND status = 'pending'
         AND expires_at > CURRENT_TIMESTAMP
         AND (
           ($2::varchar IS NOT NULL AND LOWER(invited_email) = $2)
           OR
           ($3::varchar IS NOT NULL AND invited_phone = $3)
         )
       LIMIT 1`,
      [churchId, email, phone]
    );

    if (duplicateResult.rowCount > 0) {
      throw createHttpError(
        "A pending invitation already exists for this email or phone number.",
        409
      );
    }

    // Generate a secure token. Only its hash is stored.
    const invitationToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(invitationToken);

    const invitationResult = await client.query(
      `INSERT INTO church_admin_invitations (
         church_id,
         role_id,
         invited_email,
         invited_phone,
         token_hash,
         invited_by,
         status,
         expires_at
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, 'pending',
         CURRENT_TIMESTAMP + INTERVAL '7 days'
       )
       RETURNING id, church_id, invited_email, invited_phone,
                 status, expires_at, created_at`,
      [
        churchId,
        churchAdminRole.id,
        email,
        phone,
        tokenHash,
        invitedBy,
      ]
    );

    const invitation = invitationResult.rows[0];

    await writeAudit(client, {
      churchId,
      userId: invitedBy,
      action: "invitation.created",
      entityType: "church_admin_invitation",
      entityId: invitation.id,
      details: {
        role: "church_admin",
        invitedByEmail: Boolean(email),
        invitedByPhone: Boolean(phone),
      },
      ipAddress,
    });

    await client.query("COMMIT");

    return {
      churchName: church.church_name,
      invitation,
      invitationToken,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getChurchAdminInvitationDetails(
  invitationToken,
  otpVerificationToken = ""
) {
  const tokenHash = hashToken(invitationToken);
  const invitation = await loadInvitationByToken(pool, tokenHash);

  if (!invitation) {
    throw createHttpError("Invalid invitation token.", 404);
  }

  if (invitation.status !== "pending") {
    throw createHttpError(
      `This invitation is ${invitation.status}.`,
      409
    );
  }

  if (new Date(invitation.expires_at) <= new Date()) {
    await pool.query(
      `UPDATE church_admin_invitations
       SET status = 'expired'
       WHERE id = $1
         AND status = 'pending'`,
      [invitation.id]
    );
    await invalidateInvitationOtps(pool, invitation.id);
    throw createHttpError("This invitation has expired.", 410);
  }

  assertInvitationBasics(invitation);

  if (isEmailOtpEnabled()) {
    const invitedEmail = normalizeOtpEmail(invitation.invited_email);
    if (!invitedEmail) {
      throw createHttpError(
        "This invitation has no invited email address. Ask the platform administrator to create a new invitation with an email address.",
        409
      );
    }

    const verification = await findValidOtpVerification(
      pool,
      invitation,
      otpVerificationToken
    );
    if (!verification) {
      return invitationOtpGate(
        invitation,
        Boolean(otpVerificationToken)
      );
    }

    const existingUsers = await findExistingUsers(pool, invitation);
    if (existingUsers.length > 1) {
      throw createHttpError(
        "The invited email and phone belong to different accounts. Contact the platform administrator.",
        409
      );
    }
    const existingUser = existingUsers[0] || null;
    await validateExistingUser(pool, invitation, existingUser);

    const verificationExpiresInSeconds = Math.max(
      0,
      Math.ceil(
        (new Date(verification.verification_expires_at).getTime() -
          Date.now()) /
          1000
      )
    );

    return {
      church: {
        id: invitation.church_id,
        name: invitation.church_name,
      },
      invitedEmail: invitation.invited_email,
      invitedPhone: invitation.invited_phone,
      expiresAt: invitation.expires_at,
      accountExists: Boolean(existingUser),
      otpRequired: true,
      otpVerified: true,
      otpChannel: "email",
      otpDestinationMasked: maskEmail(invitation.invited_email),
      otpExpiresInSeconds: null,
      otpResendAfterSeconds: null,
      otpVerificationExpiresInSeconds: verificationExpiresInSeconds,
    };
  }

  const existingUsers = await findExistingUsers(pool, invitation);
  if (existingUsers.length > 1) {
    throw createHttpError(
      "The invited email and phone belong to different accounts. Contact the platform administrator.",
      409
    );
  }
  const existingUser = existingUsers[0] || null;
  await validateExistingUser(pool, invitation, existingUser);

  return {
    church: {
      id: invitation.church_id,
      name: invitation.church_name,
    },
    invitedEmail: invitation.invited_email,
    invitedPhone: invitation.invited_phone,
    expiresAt: invitation.expires_at,
    accountExists: Boolean(existingUser),
    otpRequired: false,
    otpVerified: false,
    otpChannel: null,
    otpDestinationMasked: null,
    otpExpiresInSeconds: null,
    otpResendAfterSeconds: null,
  };
}

export async function sendChurchAdminInvitationEmailOtp(invitationToken) {
  if (!isEmailOtpEnabled()) {
    throw createHttpError("Email OTP is not enabled.", 404);
  }

  const config = assertEmailOtpConfigured();
  const settings = getEmailOtpSettings();
  const tokenHash = hashToken(invitationToken);
  const client = await pool.connect();
  let transactionFinished = false;
  let otpId = null;
  let invitedEmail = null;
  let churchName = null;
  let code = null;

  try {
    await client.query("BEGIN");

    const invitationResult = await client.query(
      `SELECT
         i.id,
         i.invited_email,
         i.invited_phone,
         i.status,
         i.expires_at,
         c.church_name,
         c.status AS church_status,
         cr.role_name
       FROM church_admin_invitations i
       JOIN churches c ON c.id = i.church_id
       JOIN church_roles cr
         ON cr.id = i.role_id
        AND cr.church_id = i.church_id
       WHERE i.token_hash = $1
       FOR UPDATE OF i`,
      [tokenHash]
    );

    const invitation = invitationResult.rows[0];
    if (!invitation) {
      throw createHttpError("Invalid invitation token.", 404);
    }
    if (invitation.status !== "pending") {
      throw createHttpError(
        `This invitation is ${invitation.status}.`,
        409
      );
    }
    if (new Date(invitation.expires_at) <= new Date()) {
      await client.query(
        `UPDATE church_admin_invitations
         SET status = 'expired'
         WHERE id = $1 AND status = 'pending'`,
        [invitation.id]
      );
      await invalidateInvitationOtps(client, invitation.id);
      await client.query("COMMIT");
      transactionFinished = true;
      throw createHttpError("This invitation has expired.", 410);
    }
    if (invitation.church_status === "archived") {
      throw createHttpError(
        "This church is archived. Invitations cannot be used until it is restored.",
        409
      );
    }
    if (invitation.church_status === "suspended") {
      throw createHttpError("This church is currently suspended.", 409);
    }
    if (invitation.role_name !== "church_admin") {
      throw createHttpError(
        "This invitation is not for a Church Admin role.",
        403
      );
    }

    invitedEmail = normalizeOtpEmail(invitation.invited_email);
    if (!invitedEmail) {
      throw createHttpError(
        "This invitation has no invited email address. Ask the platform administrator to create a new invitation with an email address.",
        409
      );
    }
    churchName = invitation.church_name;

    // OTP-first applies to both new and existing invited accounts.
    // Account existence and contact mismatch are checked only after
    // the invited email has been verified.

    const recentResult = await client.query(
      `SELECT
         COUNT(*) FILTER (
           WHERE sent_at > CURRENT_TIMESTAMP - INTERVAL '1 hour'
         )::integer AS sends_last_hour,
         MAX(resend_available_at) AS resend_available_at
       FROM church_admin_invitation_otps
       WHERE invitation_id = $1
         AND channel = 'email'`,
      [invitation.id]
    );
    const recent = recentResult.rows[0];
    if (Number(recent.sends_last_hour) >= settings.maxSendsPerHour) {
      throw createHttpError(
        "Too many verification codes requested. Please try again later.",
        429
      );
    }

    const resendAvailableAt = recent.resend_available_at
      ? new Date(recent.resend_available_at)
      : null;
    if (resendAvailableAt && resendAvailableAt > new Date()) {
      const waitSeconds = Math.max(
        1,
        Math.ceil((resendAvailableAt.getTime() - Date.now()) / 1000)
      );
      throw createHttpError(
        `Please wait ${waitSeconds} seconds before requesting another code.`,
        429
      );
    }

    await invalidateInvitationOtps(client, invitation.id);

    code = generateOtpCode();
    const otpResult = await client.query(
      `INSERT INTO church_admin_invitation_otps (
         invitation_id,
         channel,
         destination_hash,
         code_hash,
         expires_at,
         max_attempts,
         resend_available_at
       )
       VALUES (
         $1,
         'email',
         $2,
         $3,
         CURRENT_TIMESTAMP + ($4::integer * INTERVAL '1 minute'),
         $5,
         CURRENT_TIMESTAMP + ($6::integer * INTERVAL '1 second')
       )
       RETURNING id`,
      [
        invitation.id,
        hashOtpDestination(config.hashSecret, invitation.id, invitedEmail),
        hashOtpCode(
          config.hashSecret,
          invitation.id,
          invitedEmail,
          code
        ),
        settings.ttlMinutes,
        settings.maxAttempts,
        settings.resendCooldownSeconds,
      ]
    );
    otpId = otpResult.rows[0].id;

    await client.query("COMMIT");
    transactionFinished = true;
  } catch (error) {
    if (!transactionFinished) {
      await client.query("ROLLBACK");
    }
    throw error;
  } finally {
    client.release();
  }

  try {
    await sendInvitationOtpEmail({
      config,
      toEmail: invitedEmail,
      churchName,
      code,
      ttlMinutes: settings.ttlMinutes,
    });
  } catch {
    await pool.query(
      `UPDATE church_admin_invitation_otps
       SET invalidated_at = CURRENT_TIMESTAMP,
           resend_available_at = CURRENT_TIMESTAMP
       WHERE id = $1
         AND consumed_at IS NULL
         AND invalidated_at IS NULL`,
      [otpId]
    );
    throw createHttpError(
      "Unable to send the verification email. Please try again later.",
      502
    );
  }

  return {
    otpRequired: true,
    otpVerified: false,
    otpChannel: "email",
    otpDestinationMasked: maskEmail(invitedEmail),
    otpExpiresInSeconds: settings.ttlMinutes * 60,
    otpResendAfterSeconds: settings.resendCooldownSeconds,
  };
}

export async function verifyChurchAdminInvitationEmailOtp(
  invitationToken,
  otpCode
) {
  if (!isEmailOtpEnabled()) {
    throw createHttpError("Email OTP is not enabled.", 404);
  }
  if (!isValidOtpCode(otpCode)) {
    throw createHttpError(
      "Enter the 6-digit email verification code.",
      400
    );
  }

  const config = assertEmailOtpConfigured();
  const settings = getEmailOtpSettings();
  const tokenHash = hashToken(invitationToken);
  const client = await pool.connect();
  let transactionFinished = false;

  try {
    await client.query("BEGIN");

    const invitation = await loadInvitationByToken(
      client,
      tokenHash,
      true
    );
    if (!invitation) {
      throw createHttpError("Invalid invitation token.", 404);
    }
    if (invitation.status !== "pending") {
      throw createHttpError(
        `This invitation is ${invitation.status}.`,
        409
      );
    }
    if (new Date(invitation.expires_at) <= new Date()) {
      await client.query(
        `UPDATE church_admin_invitations
         SET status = 'expired'
         WHERE id = $1 AND status = 'pending'`,
        [invitation.id]
      );
      await invalidateInvitationOtps(client, invitation.id);
      await client.query("COMMIT");
      transactionFinished = true;
      throw createHttpError("This invitation has expired.", 410);
    }
    assertInvitationBasics(invitation);

    const invitedEmail = normalizeOtpEmail(invitation.invited_email);
    if (!invitedEmail) {
      throw createHttpError(
        "This invitation has no invited email address. Ask the platform administrator to create a new invitation with an email address.",
        409
      );
    }

    let otpResult;
    try {
      otpResult = await client.query(
        `SELECT
           id,
           destination_hash,
           code_hash,
           expires_at,
           attempts,
           max_attempts,
           consumed_at,
           invalidated_at
         FROM church_admin_invitation_otps
         WHERE invitation_id = $1
           AND channel = 'email'
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [invitation.id]
      );
    } catch (error) {
      throwIfOtpVerificationSchemaMissing(error);
    }
    const otp = otpResult.rows[0];

    if (!otp) {
      throw createHttpError(
        "Request a new email verification code.",
        400
      );
    }
    if (new Date(otp.expires_at) <= new Date()) {
      await client.query(
        `UPDATE church_admin_invitation_otps
         SET invalidated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [otp.id]
      );
      await client.query("COMMIT");
      transactionFinished = true;
      throw createHttpError(
        "The email verification code has expired. Request a new code.",
        410
      );
    }
    if (Number(otp.attempts) >= Number(otp.max_attempts)) {
      await client.query(
        `UPDATE church_admin_invitation_otps
         SET invalidated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [otp.id]
      );
      await client.query("COMMIT");
      transactionFinished = true;
      throw createHttpError(
        "Too many incorrect verification codes. Request a new code.",
        429
      );
    }

    const destinationMatches = timingSafeHexEqual(
      otp.destination_hash,
      hashOtpDestination(config.hashSecret, invitation.id, invitedEmail)
    );
    const codeMatches = timingSafeHexEqual(
      otp.code_hash,
      hashOtpCode(
        config.hashSecret,
        invitation.id,
        invitedEmail,
        otpCode
      )
    );

    if (!destinationMatches || !codeMatches) {
      const attemptResult = await client.query(
        `UPDATE church_admin_invitation_otps
         SET attempts = attempts + 1,
             invalidated_at = CASE
               WHEN attempts + 1 >= max_attempts
                 THEN CURRENT_TIMESTAMP
               ELSE invalidated_at
             END
         WHERE id = $1
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
         RETURNING attempts, max_attempts`,
        [otp.id]
      );
      const updatedOtp = attemptResult.rows[0];
      const attemptsRemaining = updatedOtp
        ? Math.max(
            0,
            Number(updatedOtp.max_attempts) -
              Number(updatedOtp.attempts)
          )
        : 0;

      // Commit the wrong attempt before returning the error.
      await client.query("COMMIT");
      transactionFinished = true;
      throw createHttpError(
        attemptsRemaining > 0
          ? `Incorrect email verification code. ${attemptsRemaining} attempt${attemptsRemaining === 1 ? "" : "s"} remaining.`
          : "Too many incorrect verification codes. Request a new code.",
        attemptsRemaining > 0 ? 401 : 429
      );
    }

    const verificationToken = generateOtpVerificationToken();
    try {
      await client.query(
        `UPDATE church_admin_invitation_otps
         SET consumed_at = CURRENT_TIMESTAMP,
             verified_at = CURRENT_TIMESTAMP,
             verification_token_hash = $2,
             verification_expires_at =
               CURRENT_TIMESTAMP + ($3::integer * INTERVAL '1 minute'),
             verification_consumed_at = NULL
         WHERE id = $1
           AND consumed_at IS NULL
           AND invalidated_at IS NULL`,
        [
          otp.id,
          hashOtpVerificationToken(
            config.hashSecret,
            invitation.id,
            invitedEmail,
            verificationToken
          ),
          settings.verificationTtlMinutes,
        ]
      );
    } catch (error) {
      throwIfOtpVerificationSchemaMissing(error);
    }

    await client.query("COMMIT");
    transactionFinished = true;

    return {
      otpRequired: true,
      otpVerified: true,
      otpChannel: "email",
      otpDestinationMasked: maskEmail(invitedEmail),
      otpVerificationToken: verificationToken,
      otpVerificationExpiresInSeconds:
        settings.verificationTtlMinutes * 60,
    };
  } catch (error) {
    if (!transactionFinished) {
      await client.query("ROLLBACK");
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listChurchAdminInvitations(churchId) {
  await pool.query(
    `UPDATE church_admin_invitations
     SET status = 'expired'
     WHERE church_id = $1
       AND status = 'pending'
       AND expires_at <= CURRENT_TIMESTAMP`,
    [churchId]
  );

  const result = await pool.query(
    `SELECT
       i.id,
       i.church_id,
       c.church_name,
       i.invited_email,
       i.invited_phone,
       i.status,
       i.expires_at,
       i.accepted_at,
       i.created_at,
       cr.role_name
     FROM church_admin_invitations i
     JOIN churches c ON c.id = i.church_id
     JOIN church_roles cr
       ON cr.id = i.role_id
      AND cr.church_id = i.church_id
     WHERE i.church_id = $1
     ORDER BY i.created_at DESC`,
    [churchId]
  );

  return result.rows;
}

export async function regenerateChurchAdminInvitation({
  churchId,
  invitationId,
  regeneratedBy = null,
  ipAddress = null,
}) {
  const client = await pool.connect();
  let transactionFinished = false;

  try {
    await client.query("BEGIN");

    const invitationResult = await client.query(
      `SELECT
         i.id,
         i.invited_email,
         i.status,
         i.expires_at,
         c.church_name,
         c.status AS church_status
       FROM church_admin_invitations i
       JOIN churches c ON c.id = i.church_id
       WHERE i.id = $1
         AND i.church_id = $2
       FOR UPDATE OF i`,
      [invitationId, churchId]
    );

    const invitation = invitationResult.rows[0];

    if (!invitation) {
      throw createHttpError("Invitation not found.", 404);
    }

    if (invitation.status !== "pending") {
      throw createHttpError(
        `This invitation is ${invitation.status} and cannot be regenerated.`,
        409
      );
    }

    if (new Date(invitation.expires_at) <= new Date()) {
      await client.query(
        `UPDATE church_admin_invitations
         SET status = 'expired'
         WHERE id = $1`,
        [invitation.id]
      );
      await invalidateInvitationOtps(client, invitation.id);

      await client.query("COMMIT");
      transactionFinished = true;

      throw createHttpError(
        "This invitation has expired. Create a new invitation instead.",
        410
      );
    }

    if (invitation.church_status === "archived") {
      throw createHttpError(
        "You cannot regenerate an invitation for an archived church. Restore it first.",
        409
      );
    }

    if (invitation.church_status === "suspended") {
      throw createHttpError(
        "You cannot regenerate an invitation for a suspended church.",
        409
      );
    }

    if (isEmailOtpEnabled() && !invitation.invited_email) {
      throw createHttpError(
        "This phone-only invitation cannot be regenerated while email OTP is enabled. Create a new invitation with an email address.",
        409
      );
    }

    const invitationToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(invitationToken);

    const updatedResult = await client.query(
      `UPDATE church_admin_invitations
       SET token_hash = $1,
           expires_at = CURRENT_TIMESTAMP + INTERVAL '7 days'
       WHERE id = $2
       RETURNING id, church_id, invited_email, invited_phone,
                 status, expires_at, created_at`,
      [tokenHash, invitation.id]
    );

    await invalidateInvitationOtps(client, invitation.id);

    await writeAudit(client, {
      churchId,
      userId: regeneratedBy,
      action: "invitation.regenerated",
      entityType: "church_admin_invitation",
      entityId: invitation.id,
      details: {
        role: "church_admin",
        status: "pending",
      },
      ipAddress,
    });

    await client.query("COMMIT");
    transactionFinished = true;

    return {
      churchName: invitation.church_name,
      invitation: updatedResult.rows[0],
      invitationToken,
    };
  } catch (error) {
    if (!transactionFinished) {
      await client.query("ROLLBACK");
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function revokeChurchAdminInvitation({
  churchId,
  invitationId,
  revokedBy,
  ipAddress = null,
}) {
  const client = await pool.connect();
  let transactionFinished = false;

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `UPDATE church_admin_invitations
       SET status = CASE
         WHEN expires_at <= CURRENT_TIMESTAMP THEN 'expired'
         ELSE 'revoked'
       END
       WHERE id = $1
         AND church_id = $2
         AND status = 'pending'
       RETURNING id, church_id, status`,
      [invitationId, churchId]
    );

    if (result.rowCount === 0) {
      throw createHttpError(
        "Pending invitation not found. It may already be accepted, expired, or revoked.",
        404
      );
    }

    const invitation = result.rows[0];

    await invalidateInvitationOtps(client, invitation.id);

    if (invitation.status === "expired") {
      await client.query("COMMIT");
      transactionFinished = true;

      throw createHttpError(
        "This invitation has already expired.",
        409
      );
    }

    await writeAudit(client, {
      churchId,
      userId: revokedBy,
      action: "invitation.revoked",
      entityType: "church_admin_invitation",
      entityId: invitation.id,
      details: {
        status: invitation.status,
      },
      ipAddress,
    });

    await client.query("COMMIT");
    transactionFinished = true;

    return invitation;
  } catch (error) {
    if (!transactionFinished) {
      await client.query("ROLLBACK");
    }

    throw error;
  } finally {
    client.release();
  }
}
export async function acceptChurchAdminInvitation({
  invitationToken,
  fullName,
  email,
  phone,
  password,
  otpVerificationToken,
}) {
  const tokenHash = hashToken(invitationToken);

  const normalizedEmail = email?.trim().toLowerCase() || null;
  const normalizedPhone = phone?.trim() || null;
  const normalizedName = fullName?.trim() || null;

  const client = await pool.connect();
  let transactionFinished = false;

  try {
    await client.query("BEGIN");

    // 1. Find and lock the invitation.
    const invitationResult = await client.query(
      `SELECT
         i.id,
         i.church_id,
         i.role_id,
         i.invited_email,
         i.invited_phone,
         i.status,
         i.expires_at,
         i.invited_by,
         c.church_name,
         c.status AS church_status,
         cr.role_name
       FROM church_admin_invitations i
       JOIN churches c ON c.id = i.church_id
       JOIN church_roles cr
         ON cr.id = i.role_id
        AND cr.church_id = i.church_id
       WHERE i.token_hash = $1
       FOR UPDATE OF i`,
      [tokenHash]
    );

    const invitation = invitationResult.rows[0];

    if (!invitation) {
      throw createHttpError("Invalid invitation token.", 404);
    }

    if (invitation.status !== "pending") {
      throw createHttpError(
        `This invitation is ${invitation.status}.`,
        409
      );
    }

    // 2. Expire an outdated invitation.
    if (new Date(invitation.expires_at) <= new Date()) {
      await client.query(
        `UPDATE church_admin_invitations
         SET status = 'expired'
         WHERE id = $1`,
        [invitation.id]
      );
      await invalidateInvitationOtps(client, invitation.id);

      await client.query("COMMIT");
      transactionFinished = true;

      throw createHttpError("This invitation has expired.", 410);
    }

    if (invitation.church_status === "archived") {
      throw createHttpError(
        "This church is archived. Invitations cannot be used until it is restored.",
        409
      );
    }

    if (invitation.church_status === "suspended") {
      throw createHttpError(
        "This church is currently suspended.",
        409
      );
    }

    if (invitation.role_name !== "church_admin") {
      throw createHttpError(
        "This invitation is not for a Church Admin role.",
        403
      );
    }

    let verifiedOtpId = null;
    if (isEmailOtpEnabled()) {
      const invitedEmail = normalizeOtpEmail(invitation.invited_email);
      if (!invitedEmail) {
        throw createHttpError(
          "This invitation has no invited email address. Ask the platform administrator to create a new invitation with an email address.",
          409
        );
      }
      const verification = await requireValidOtpVerification(
        client,
        invitation,
        otpVerificationToken
      );
      verifiedOtpId = verification.id;
    }

    // 3. Find an existing account using the invited contact details.
    const invitedPhoneLookupKey = getPhoneLookupKey(
      invitation.invited_phone
    );
    const existingUserResult = await client.query(
      `SELECT id, full_name, email, phone,
              password_hash, account_status
       FROM users
       WHERE (
         $1::varchar IS NOT NULL
         AND LOWER(email) = $1
       )
        OR (
          $2::varchar IS NOT NULL
          AND (
            phone = $2
            OR (
              $3::text IS NOT NULL
              AND RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 9) = $3
            )
          )
        )
       FOR UPDATE`,
      [
        invitation.invited_email,
        invitation.invited_phone,
        invitedPhoneLookupKey,
      ]
    );

    if (existingUserResult.rows.length > 1) {
      throw createHttpError(
        "The invited email and phone belong to different accounts. Contact the platform administrator.",
        409
      );
    }

    let user;

    if (existingUserResult.rows.length === 1) {
      // 4A. Existing account: verify its password.
      user = existingUserResult.rows[0];

      if (await userHasPlatformAdminRole(client, user.id)) {
        throw createHttpError(
          PLATFORM_ADMIN_ROLE_CONFLICT_MESSAGE,
          409
        );
      }

      if (user.account_status !== "active") {
        throw createHttpError(
          "This account is disabled. Contact the platform administrator.",
          403
        );
      }

      if (
        invitation.invited_email &&
        user.email?.toLowerCase() !== invitation.invited_email.toLowerCase()
      ) {
        throw createHttpError(
          "The account email does not match the invitation.",
          403
        );
      }

      if (
        invitation.invited_phone &&
        !phonesMatch(user.phone, invitation.invited_phone)
      ) {
        throw createHttpError(
          "The account phone does not match the invitation.",
          403
        );
      }

      if (!password) {
        throw createHttpError(
          "Your existing account password is required.",
          400
        );
      }

      const passwordMatches = await bcrypt.compare(
        password,
        user.password_hash
      );

      if (!passwordMatches) {
        throw createHttpError(
          "Incorrect account password.",
          401
        );
      }
    } else {
      // 4B. New account: require the invited contact details.
      if (!normalizedName || normalizedName.length < 2) {
        throw createHttpError(
          "Full name must contain at least 2 characters."
        );
      }

      if (!normalizedPhone) {
        throw createHttpError(
          "Phone number is required."
        );
      }

      if (invitation.invited_email) {
        if (
          normalizedEmail !== invitation.invited_email.toLowerCase()
        ) {
          throw createHttpError(
            "The email address must match the invitation.",
            403
          );
        }
      }

      if (invitation.invited_phone) {
        if (!phonesMatch(normalizedPhone, invitation.invited_phone)) {
          throw createHttpError(
            "The phone number must match the invitation.",
            403
          );
        }
      }

      if (!password || password.length < 8) {
        throw createHttpError(
          "Password must contain at least 8 characters."
        );
      }

      if (password.length > 72) {
        throw createHttpError(
          "Password must contain no more than 72 characters."
        );
      }

      const rounds = Number(process.env.BCRYPT_ROUNDS) || 12;
      const passwordHash = await bcrypt.hash(password, rounds);

      const newUserResult = await client.query(
        `INSERT INTO users (
           full_name,
           email,
           phone,
           password_hash,
           account_status
         )
         VALUES ($1, $2, $3, $4, 'active')
         RETURNING id, full_name, email, phone, account_status`,
        [
          normalizedName,
          normalizedEmail,
          normalizedPhone,
          passwordHash,
        ]
      );

      user = newUserResult.rows[0];
    }

    // 5. Create the church membership.
    const membershipResult = await client.query(
      `INSERT INTO church_memberships (
         user_id,
         church_id
       )
       VALUES ($1, $2)
       ON CONFLICT (user_id, church_id) DO NOTHING
       RETURNING id, membership_status`,
      [user.id, invitation.church_id]
    );

    let membership = membershipResult.rows[0];

    // If membership already exists, reuse it only if active.
    if (!membership) {
      const existingMembershipResult = await client.query(
        `SELECT id, membership_status
         FROM church_memberships
         WHERE user_id = $1
           AND church_id = $2
         FOR UPDATE`,
        [user.id, invitation.church_id]
      );

      membership = existingMembershipResult.rows[0];

      if (!membership) {
        throw createHttpError(
          "Could not create or retrieve church membership.",
          500
        );
      }

      if (membership.membership_status !== "active") {
        throw createHttpError(
          "Your existing church membership is not active. Contact the church administrator.",
          409
        );
      }
    }

    // 6. Assign church_admin to this membership only.
    await client.query(
      `INSERT INTO membership_roles (
         membership_id,
         church_id,
         role_id,
         assigned_by
       )
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (membership_id, role_id) DO NOTHING`,
      [
        membership.id,
        invitation.church_id,
        invitation.role_id,
        invitation.invited_by,
      ]
    );

    // 7. Accept the invitation.
    const acceptedResult = await client.query(
      `UPDATE church_admin_invitations
       SET status = 'accepted',
           accepted_at = CURRENT_TIMESTAMP
       WHERE id = $1
         AND status = 'pending'
       RETURNING id`,
      [invitation.id]
    );

    if (acceptedResult.rowCount !== 1) {
      throw createHttpError(
        "This invitation could not be accepted.",
        409
      );
    }

    if (verifiedOtpId) {
      try {
        await client.query(
          `UPDATE church_admin_invitation_otps
           SET verification_consumed_at = CURRENT_TIMESTAMP,
               verification_token_hash = NULL,
               verification_expires_at = NULL
           WHERE id = $1
             AND verification_consumed_at IS NULL`,
          [verifiedOtpId]
        );
      } catch (error) {
        throwIfOtpVerificationSchemaMissing(error);
      }
    }
    await invalidateInvitationOtps(client, invitation.id);

    await client.query("COMMIT");
    transactionFinished = true;

    return {
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        phone: user.phone,
      },
      church: {
        id: invitation.church_id,
        name: invitation.church_name,
      },
      membershipId: membership.id,
      role: "church_admin",
      loginIdentifier: user.email || user.phone,
    };
  } catch (error) {
    if (!transactionFinished) {
      await client.query("ROLLBACK");
    }

    // Convert database uniqueness errors into a useful response.
    if (error.code === "23505") {
      throw createHttpError(
        "This email or phone number is already registered.",
        409
      );
    }

    throw error;
  } finally {
    client.release();
  }
}

