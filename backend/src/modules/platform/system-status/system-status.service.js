import { pool } from "../../../config/database.js";
import { getPlatformFeatures } from "../shared/platform-features.service.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// System status (booleans only; never secret values)
// ---------------------------------------------------------------------------

export async function getSystemStatus() {
  let database = "ok";
  let features = {
    churchArchive: false,
    announcements: false,
    subscriptions: false,
    migrationRequired: true,
  };
  try {
    await pool.query("SELECT 1");
    features = await getPlatformFeatures();
  } catch {
    database = "error";
  }

  return {
    api: "ok",
    database,
    otpEnabled: process.env.EMAIL_OTP_ENABLED === "true",
    brevoConfigured: Boolean(
      process.env.BREVO_API_KEY?.trim() && process.env.OTP_FROM_EMAIL?.trim()
    ),
    version:
      process.env.APP_VERSION ||
      process.env.npm_package_version ||
      "1.0.0",
    environment: process.env.NODE_ENV || "development",
    serverTime: new Date().toISOString(),
    migrationRequired: features.migrationRequired,
    features: {
      churchArchive: features.churchArchive,
      announcements: features.announcements,
      subscriptions: features.subscriptions,
      invitations: true,
      auditLogs: true,
      reports: true,
      security: true,
    },
  };
}

