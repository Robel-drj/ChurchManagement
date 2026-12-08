import { createPrivateKey } from "node:crypto";
import { z } from "zod";
import { pool } from "../../config/database.js";
import { encryptPrivateKey } from "./santimpay-account.crypto.js";

const settingsSchema = z
  .object({
    merchantId: z.string().trim().min(1).max(255),
    privateKey: z.string().trim().min(1).max(4096),
  })
  .strict();

function getEnvironment() {
  const mode = process.env.SANTIMPAY_ENVIRONMENT?.trim();

  if (mode !== "sandbox" && mode !== "production") {
    const error = new Error("SantimPay environment is not configured.");
    error.statusCode = 503;
    throw error;
  }

  return mode;
}

export function requireSantimPayChurchAdmin(req, res, next) {
  if (!req.churchRoles?.includes("church_admin")) {
    return res.status(403).json({
      success: false,
      message: "Church admin access is required.",
    });
  }

  next();
}

export async function getSantimPayAccountSettings(req, res, next) {
  try {
    const environment = getEnvironment();
    const {
      rows: [account],
    } = await pool.query(
      `SELECT merchant_id
       FROM church_santimpay_accounts
       WHERE church_id = $1 AND environment = $2 AND is_active`,
      [req.church.id, environment],
    );

    return res.json({
      success: true,
      data: { merchantId: account?.merchant_id ?? null, environment },
    });
  } catch (error) {
    next(error);
  }
}

export async function saveSantimPayAccountSettings(req, res, next) {
  const input = settingsSchema.safeParse(req.body);

  if (!input.success) {
    return res.status(400).json({
      success: false,
      message: "Enter a merchant ID and a PEM private key.",
    });
  }

  let pem;

  try {
    const key = createPrivateKey(input.data.privateKey);
    if (
      key.asymmetricKeyType !== "ec" ||
      key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    ) {
      throw new Error("Invalid signing key type.");
    }
    pem = key.export({ type: "pkcs8", format: "pem" });
  } catch {
    return res.status(400).json({
      success: false,
      message: "Enter a valid unencrypted P-256 private key.",
    });
  }

  try {
    const churchId = req.church.id;
    const environment = getEnvironment();
    const { merchantId } = input.data;
    const encryptedKey = encryptPrivateKey(pem, {
      church_id: churchId,
      merchant_id: merchantId,
      environment,
    });

    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM churches WHERE id = $1 FOR UPDATE", [
        churchId,
      ]);

      await client.query(
        `UPDATE church_santimpay_accounts
         SET is_active = FALSE
         WHERE church_id = $1 AND environment = $2 AND is_active`,
        [churchId, environment],
      );

      await client.query(
        `INSERT INTO church_santimpay_accounts
           (church_id, environment, merchant_id, encrypted_private_key, is_active)
         VALUES ($1, $2, $3, $4, TRUE)`,
        [churchId, environment, merchantId, encryptedKey],
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    return res.json({
      success: true,
      data: { merchantId, environment },
    });
  } catch (error) {
    next(error);
  }
}
