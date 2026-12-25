import { pool } from "../../../config/database.js";
import { migrationRequiredError } from "./platform-utils.js";

// Platform-admin feature module.
// PRIVACY RULE: never read/return church members, staff, events, content,
// contributions, church finance, church users, or counts of those.

// ---------------------------------------------------------------------------
// Migration / feature detection (graceful pre-migration degradation)
// ---------------------------------------------------------------------------

export async function getPlatformFeatures(queryable = pool) {
  const result = await queryable.query(`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'churches'
          AND column_name = 'archived_at'
      ) AS church_archive,
      to_regclass('platform_announcements') IS NOT NULL AS announcements,
      to_regclass('subscription_plans') IS NOT NULL
        AND to_regclass('church_subscriptions') IS NOT NULL
        AND to_regclass('subscription_invoices') IS NOT NULL
        AS subscriptions
  `);
  const row = result.rows[0] || {};
  const features = {
    churchArchive: Boolean(row.church_archive),
    announcements: Boolean(row.announcements),
    subscriptions: Boolean(row.subscriptions),
  };
  return {
    ...features,
    migrationRequired: !(
      features.churchArchive &&
      features.announcements &&
      features.subscriptions
    ),
  };
}

export function requireMigration(features) {
  if (features.migrationRequired) throw migrationRequiredError();
}

export async function expirePendingInvitations(queryable = pool, churchId = null) {
  // Invitation expiry is lazy in this codebase; expire before counting/listing.
  if (churchId) {
    await queryable.query(
      `UPDATE church_admin_invitations
       SET status = 'expired'
       WHERE church_id = $1
         AND status = 'pending'
         AND expires_at <= CURRENT_TIMESTAMP`,
      [churchId]
    );
  } else {
    await queryable.query(
      `UPDATE church_admin_invitations
       SET status = 'expired'
       WHERE status = 'pending'
         AND expires_at <= CURRENT_TIMESTAMP`
    );
  }
}

