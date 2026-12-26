import { randomInt } from "node:crypto";

import bcrypt from "bcrypt";

import { pool } from "../../../config/database.js";
import {
  getPhoneLookupKey,
  normalizeEthiopianPhone,
} from "../../../utils/phone.js";

// Forgot-password Stage 2: cannot-access-email request.
//
// The member enters phone/member number and chooses their church
// (from the public active-church list). The answer is always generic,
// so nobody can test which phone numbers belong to a church. A real
// matching active member gets ONE pending request (7-day expiry) in
// that church's list. Only that church's church_admin can see it
// (requireChurchPermission + requireChurchAdmin in the routes);
// secretary and the platform super_admin are denied and never see
// requests or members.
//
// Approve: a readable temporary password is generated, bcrypt-hashed,
// must_change_password is set, every session is revoked, and the plain
// temporary password is returned ONCE to the church admin to give
// the member in person. It is never stored in plain text or logged.

export const GENERIC_REQUEST_MESSAGE =
  "If your details match a member of that church, your request was sent to the church office.";

const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);
const REQUEST_TTL_DAYS = 7;

// Readable temporary password, e.g. "Church-4839": easy to read aloud
// and type once, then the member must choose their own password.
export function generateTemporaryPassword(random = randomInt) {
  return `Church-${1000 + random(9000)}`;
}

function requestError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function createPasswordResetRequestsService({
  db = pool,
  hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS),
  generateTemp = generateTemporaryPassword,
  now = () => new Date(),
} = {}) {
  async function expireOldRequests(client, churchId = null) {
    await client.query(
      `UPDATE password_reset_requests
          SET status = 'expired', resolved_at = $1
        WHERE status = 'pending'
          AND expires_at <= $1
          AND ($2::uuid IS NULL OR church_id = $2)`,
      [now(), churchId]
    );
  }

  async function createRequest({ identifier, churchId }) {
    const generic = { message: GENERIC_REQUEST_MESSAGE };
    const phoneKey = getPhoneLookupKey(identifier);
    const normalizedPhone = normalizeEthiopianPhone(identifier);

    const { rows } = await db.query(
      `SELECT u.id AS user_id
         FROM users u
         JOIN church_memberships cm
           ON cm.user_id = u.id
          AND cm.church_id = $2
          AND cm.membership_status = 'active'
         JOIN churches c
           ON c.id = cm.church_id
          AND c.status = 'active'
        WHERE u.account_status = 'active'
          AND (
            LOWER(cm.member_number) = LOWER($1)
            OR ($3::text IS NOT NULL AND u.phone = $3)
            OR u.phone = $1
            OR (
              $4::text IS NOT NULL
              AND RIGHT(REGEXP_REPLACE(u.phone, '[^0-9]', '', 'g'), 9) = $4
            )
          )
        LIMIT 2`,
      [identifier, churchId, normalizedPhone, phoneKey]
    );

    // No match, or ambiguous match: same generic answer, no request.
    if (rows.length !== 1) return generic;

    const userId = rows[0].user_id;
    const currentTime = now();
    const expiresAt = new Date(
      currentTime.getTime() + REQUEST_TTL_DAYS * 24 * 60 * 60 * 1000
    );

    await expireOldRequests(db, churchId);

    // Dedupe: one pending request per member per church. The partial
    // unique index in migration 011 is the race-safe backstop.
    await db.query(
      `INSERT INTO password_reset_requests
         (user_id, church_id, status, requested_at, expires_at)
       VALUES ($1, $2, 'pending', $3, $4)
       ON CONFLICT (user_id, church_id) WHERE status = 'pending'
       DO NOTHING`,
      [userId, churchId, currentTime, expiresAt]
    );

    return generic;
  }

  async function listRequests(churchId) {
    await expireOldRequests(db, churchId);

    const { rows } = await db.query(
      `SELECT r.id,
              r.status,
              r.requested_at,
              r.expires_at,
              u.full_name,
              u.phone,
              cm.member_number
         FROM password_reset_requests r
         JOIN users u ON u.id = r.user_id
         JOIN church_memberships cm
           ON cm.user_id = r.user_id
          AND cm.church_id = r.church_id
        WHERE r.church_id = $1
          AND r.status = 'pending'
        ORDER BY r.requested_at ASC`,
      [churchId]
    );

    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      requestedAt: row.requested_at,
      expiresAt: row.expires_at,
      memberName: row.full_name,
      phone: row.phone,
      memberNumber: row.member_number,
    }));
  }

  async function resolveRequest({ churchId, requestId, resolvedBy, approve }) {
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await expireOldRequests(client, churchId);

      const { rows } = await client.query(
        `SELECT id, user_id, status
           FROM password_reset_requests
          WHERE id = $1 AND church_id = $2
          FOR UPDATE`,
        [requestId, churchId]
      );
      const request = rows[0];

      // Cross-church ids look exactly like unknown ids.
      if (!request) {
        throw requestError("Password reset request not found.", 404);
      }
      if (request.status !== "pending") {
        throw requestError(
          "This request was already handled or has expired.",
          409
        );
      }

      const currentTime = now();
      let temporaryPassword = null;

      if (approve) {
        temporaryPassword = generateTemp();
        const passwordHash = await hashPassword(temporaryPassword);

        const updated = await client.query(
          `UPDATE users
              SET password_hash = $1,
                  must_change_password = true
            WHERE id = $2 AND account_status = 'active'`,
          [passwordHash, request.user_id]
        );
        if (updated.rowCount === 0) {
          throw requestError("This member account is not active.", 409);
        }

        // Every old session dies with the old password.
        await client.query(
          `UPDATE auth_sessions
              SET revoked_at = $2
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [request.user_id, currentTime]
        );
      }

      await client.query(
        `UPDATE password_reset_requests
            SET status = $3, resolved_by = $4, resolved_at = $5
          WHERE id = $1 AND church_id = $2`,
        [
          requestId,
          churchId,
          approve ? "approved" : "rejected",
          resolvedBy,
          currentTime,
        ]
      );

      await client.query("COMMIT");

      return approve
        ? {
            message:
              "Temporary password created. Give it to the member in person; they must change it after signing in.",
            temporaryPassword,
          }
        : { message: "Password reset request rejected." };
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

  return {
    createRequest,
    listRequests,
    approveRequest: (args) => resolveRequest({ ...args, approve: true }),
    rejectRequest: (args) => resolveRequest({ ...args, approve: false }),
  };
}

const defaultService = createPasswordResetRequestsService();

export const createPasswordResetRequest = defaultService.createRequest;
export const listPasswordResetRequests = defaultService.listRequests;
export const approvePasswordResetRequest = defaultService.approveRequest;
export const rejectPasswordResetRequest = defaultService.rejectRequest;
