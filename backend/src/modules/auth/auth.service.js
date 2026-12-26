
import bcrypt from "bcrypt";
import crypto from "crypto";
import net from "node:net";
import jwt from "jsonwebtoken";
import { pool } from "../../config/database.js";
import { writeAudit } from "../../utils/audit.js";

  import {
    getPhoneLookupKey,
    normalizeEthiopianPhone,
  } from "../../utils/phone.js";
import {
  getPermittedChurchMemberships,
} from "../../utils/platformAccess.js";


const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
console.log("JWT secret diagnostic:", {
  exists: Boolean(ACCESS_SECRET),
  length: ACCESS_SECRET?.length ?? 0,
});
const ACCESS_TTL = process.env.JWT_ACCESS_TTL || "15m";
const REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS || 30);
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);

if (!ACCESS_SECRET || ACCESS_SECRET.length < 32) {
  throw new Error("JWT_ACCESS_SECRET must be at least 32 characters.");
}

function createAccessToken(user) {
  return jwt.sign(
    { sub: user.id },
    ACCESS_SECRET,
    { expiresIn: ACCESS_TTL }
  );
}

function createRefreshToken() {
  return crypto.randomBytes(48).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function publicUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    phone: user.phone,
    email: user.email,
    accountStatus: user.account_status,
    mustChangePassword: user.must_change_password === true,
    createdAt: user.created_at,
  };
}

// Retrieves platform roles and active church memberships for a user.
async function getUserAccessContext(client, userId) {
  const [platformResult, membershipResult] = await Promise.all([
    client.query(
      `SELECT pr.role_name
       FROM user_platform_roles upr
       JOIN platform_roles pr ON pr.id = upr.role_id
       WHERE upr.user_id = $1
       ORDER BY pr.role_name`,
      [userId]
    ),

    client.query(
      `SELECT
         cm.id AS membership_id,
         cm.church_id,
         cm.member_number,
         cm.membership_status,
         mp.profile_image,
         c.church_name,
         c.church_code,
         c.logo_url,
         c.status AS church_status,
         cr.role_name
       FROM church_memberships cm
       JOIN churches c
         ON c.id = cm.church_id
         LEFT JOIN member_profiles mp ON mp.membership_id = cm.id
       LEFT JOIN membership_roles mr
         ON mr.membership_id = cm.id
        AND mr.church_id = cm.church_id
       LEFT JOIN church_roles cr
         ON cr.id = mr.role_id
        AND cr.church_id = cm.church_id
       WHERE cm.user_id = $1
         AND cm.membership_status = 'active'
         AND c.status = 'active'
       ORDER BY c.church_name, cr.role_name`,
      [userId]
    ),
  ]);

  const membershipsMap = new Map();

  for (const row of membershipResult.rows) {
    if (!membershipsMap.has(row.membership_id)) {
      membershipsMap.set(row.membership_id, {
        membershipId: row.membership_id,
        churchId: row.church_id,
        memberNumber: row.member_number,
        membershipStatus: row.membership_status,
        profileImage: row.profile_image,
        church: {
          id: row.church_id,
          name: row.church_name,
          code: row.church_code,
          logoUrl: row.logo_url,
          status: row.church_status,
        },
        roles: [],
      });
    }

    const membership = membershipsMap.get(row.membership_id);

    if (row.role_name && !membership.roles.includes(row.role_name)) {
      membership.roles.push(row.role_name);
    }
  }

  const platformRoles = platformResult.rows.map((row) => row.role_name);
  const memberships = Array.from(membershipsMap.values());

  return {
    platformRoles,
    memberships: getPermittedChurchMemberships(
      platformRoles,
      memberships
    ),
  };
}

// Session metadata: ip_address (INET) / user_agent columns already exist
// (migration 001) but were never populated.
function normalizeIpAddress(value) {
  if (typeof value !== "string") return null;
  let ip = value.trim();
  if (ip.startsWith("::ffff:")) ip = ip.slice("::ffff:".length);
  // Accept plain IPv4 / IPv6 forms only; anything else is stored as NULL
  // rather than failing login on an INET cast.
  return net.isIP(ip) ? ip : null;
}

function normalizeUserAgent(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 500);
  return trimmed || null;
}

function sessionContext(context = {}) {
  return {
    ipAddress: normalizeIpAddress(context.ipAddress),
    userAgent: normalizeUserAgent(context.userAgent),
  };
}

async function userIsPlatformAdmin(queryable, userId) {
  const result = await queryable.query(
    `SELECT 1
     FROM user_platform_roles upr
     JOIN platform_roles pr ON pr.id = upr.role_id
     WHERE upr.user_id = $1
       AND pr.role_name = 'super_admin'
     LIMIT 1`,
    [userId]
  );
  return result.rowCount > 0;
}

// Platform login audit: ONLY for accounts holding the super_admin platform
// role. Never records the password or the login identifier; unknown or
// church-only accounts are never recorded. Best-effort: an audit failure
// must not change the login outcome.
async function auditPlatformLogin(queryable, userId, action, context) {
  try {
    await writeAudit(queryable, {
      userId,
      action,
      entityType: "user",
      entityId: userId,
      details: {
        outcome: action.endsWith("_success") ? "success" : "failure",
      },
      ipAddress: sessionContext(context).ipAddress,
    });
  } catch {
    // Intentionally ignored.
  }
}

async function auditPlatformLoginFailure(userId, context) {
  try {
    if (await userIsPlatformAdmin(pool, userId)) {
      await auditPlatformLogin(
        pool,
        userId,
        "auth.platform_login_failed",
        context
      );
    }
  } catch {
    // Intentionally ignored: audit must not change the login outcome.
  }
}

async function createSession(client, userId, context = {}) {
  const refreshToken = createRefreshToken();
  const tokenHash = hashToken(refreshToken);
  const { ipAddress, userAgent } = sessionContext(context);

  const expiresAt = new Date(
    Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000
  );

  await client.query(
    `INSERT INTO auth_sessions
      (user_id, refresh_token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, expiresAt, ipAddress, userAgent]
  );

  return refreshToken;
}

export async function register(data, context = {}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const email = data.email?.trim() || null;
    const phoneLookupKey = getPhoneLookupKey(data.phone);
      const normalizedPhone = normalizeEthiopianPhone(data.phone);

      if (!normalizedPhone) {
        const error = new Error("Enter a valid Ethiopian phone number.");
        error.statusCode = 400;
        throw error;
      }
    const existingUserResult = await client.query(
      `SELECT id
       FROM users
       WHERE phone = $1
          OR ($2::text IS NOT NULL AND LOWER(email) = LOWER($2))
          OR (
            $3::text IS NOT NULL
            AND RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 9) = $3
          )
       LIMIT 1`,
      [normalizedPhone, email, phoneLookupKey],
    );

    if (existingUserResult.rowCount > 0) {
      throw new Error("That phone number or email is already registered.");
    }

    const passwordHash = await bcrypt.hash(
      data.password,
      BCRYPT_ROUNDS
    );

    const result = await client.query(
      `INSERT INTO users
        (full_name, phone, email, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, phone, email,
                 account_status, created_at`,
      [data.fullName, normalizedPhone, email, passwordHash],
    );

    const user = result.rows[0];

    if (user.account_status !== "active") {
      throw new Error("Your account is not active.");
    }

    const refreshToken = await createSession(client, user.id, context);
    const accessToken = createAccessToken(user);
    const accessContext = await getUserAccessContext(client, user.id);

    await client.query("COMMIT");

    return {
      user: {
        ...publicUser(user),
        ...accessContext,
      },
      accessToken,
      refreshToken,
    };
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      throw new Error("That phone number or email is already registered.");
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function login(identifier, password, context = {}) {
  const phoneLookupKey = identifier.includes("@")
    ? null
    : getPhoneLookupKey(identifier);
  const normalizedPhone = identifier.includes("@")
    ? null
    : normalizeEthiopianPhone(identifier);
  const result = await pool.query(
    `SELECT DISTINCT
            u.id, u.full_name, u.phone, u.email, u.password_hash,
            u.account_status, u.created_at, u.must_change_password
     FROM users u
     LEFT JOIN church_memberships cm
       ON cm.user_id = u.id
      AND cm.membership_status = 'active'
           WHERE ($3::text IS NOT NULL AND u.phone = $3)
           OR u.phone = $1
        OR LOWER(u.email) = LOWER($1)
        OR (
          $2::text IS NOT NULL
          AND RIGHT(REGEXP_REPLACE(u.phone, '[^0-9]', '', 'g'), 9) = $2
        )
        OR LOWER(cm.member_number) = LOWER($1)
     LIMIT 2`,
    [identifier, phoneLookupKey, normalizedPhone],
  );

  if (result.rowCount !== 1) {
    const error = new Error(
      "Invalid phone, email, member number, or password."
    );
    error.statusCode = 401;
    throw error;
  }

  const user = result.rows[0];

  const passwordMatches = await bcrypt.compare(
    password,
    user.password_hash
  );

  if (!passwordMatches) {
    await auditPlatformLoginFailure(user.id, context);
    const error = new Error(
      "Invalid phone, email, member number, or password."
    );
    error.statusCode = 401;
    throw error;
  }

  if (user.account_status !== "active") {
    await auditPlatformLoginFailure(user.id, context);
    const error = new Error("Your account is disabled.");
    error.statusCode = 403;
    throw error;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const refreshToken = await createSession(client, user.id, context);
    const accessToken = createAccessToken(user);
    const accessContext = await getUserAccessContext(client, user.id);

    const isPlatformAdmin =
      accessContext.platformRoles.includes("super_admin");

    await client.query("COMMIT");

    if (isPlatformAdmin) {
      await auditPlatformLogin(
        pool,
        user.id,
        "auth.platform_login_success",
        context
      );
    }

    return {
      user: {
        ...publicUser(user),
        ...accessContext,
      },
      accessToken,
      refreshToken,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function refresh(refreshToken, context = {}) {
  if (!refreshToken || typeof refreshToken !== "string") {
    throw new Error("Refresh token is required.");
  }

  const oldHash = hashToken(refreshToken);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT s.id AS session_id, s.user_id,
              s.ip_address::text AS session_ip_address,
              s.user_agent AS session_user_agent, u.id,
              u.full_name, u.phone, u.email,
              u.account_status, u.created_at, u.must_change_password
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.refresh_token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
       FOR UPDATE OF s`,
      [oldHash]
    );

    const user = result.rows[0];

    if (!user || user.account_status !== "active") {
      throw new Error("Invalid or expired refresh token.");
    }

    await client.query(
      `UPDATE auth_sessions
       SET revoked_at = NOW()
       WHERE id = $1`,
      [user.session_id]
    );

    const nextContext = {
      ipAddress:
        sessionContext(context).ipAddress || user.session_ip_address,
      userAgent:
        sessionContext(context).userAgent || user.session_user_agent,
    };
    const newRefreshToken = await createSession(
      client,
      user.user_id,
      nextContext
    );

    const accessToken = createAccessToken(user);
    const accessContext = await getUserAccessContext(
      client,
      user.user_id
    );

    await client.query("COMMIT");

    return {
      user: {
        ...publicUser(user),
        ...accessContext,
      },
      accessToken,
      refreshToken: newRefreshToken,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function logout(refreshToken) {
  if (!refreshToken || typeof refreshToken !== "string") {
    return { message: "Logged out successfully." };
  }

  const tokenHash = hashToken(refreshToken);

  await pool.query(
    `UPDATE auth_sessions
     SET revoked_at = NOW()
     WHERE refresh_token_hash = $1
       AND revoked_at IS NULL`,
    [tokenHash]
  );

  return { message: "Logged out successfully." };
}

export async function getCurrentUser(userId) {
  const result = await pool.query(
    `SELECT id, full_name, phone, email,
            account_status, created_at, must_change_password
     FROM users
     WHERE id = $1`,
    [userId]
  );

  const user = result.rows[0];

  if (!user || user.account_status !== "active") {
    throw new Error("User not found or account disabled.");
  }

  const accessContext = await getUserAccessContext(pool, userId);

  return {
    ...publicUser(user),
    ...accessContext,
  };
}
export async function changePassword(userId, currentPassword, newPassword) {
  const { rows: [user] } = await pool.query(
    `SELECT password_hash
     FROM users
     WHERE id = $1 AND account_status = 'active'`,
    [userId]
  );

  if (!user || !await bcrypt.compare(currentPassword, user.password_hash)) {
    const error = new Error("Current password is incorrect.");
    error.statusCode = 400;
    throw error;
  }

  if (await bcrypt.compare(newPassword, user.password_hash)) {
    const error = new Error("Choose a password different from your current password.");
    error.statusCode = 400;
    throw error;
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  const result = await pool.query(
    `UPDATE users
     SET password_hash = $1,
         must_change_password = false
     WHERE id = $2
       AND password_hash = $3
       AND account_status = 'active'`,
    [passwordHash, userId, user.password_hash]
  );

  if (result.rowCount === 0) {
    const error = new Error("Your account changed while saving. Sign in again and retry.");
    error.statusCode = 409;
    throw error;
  }
}