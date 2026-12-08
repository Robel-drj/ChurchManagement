import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function encryptionKey() {
  const value = process.env.SANTIMPAY_CREDENTIAL_ENCRYPTION_KEY?.trim() || "";

  if (!/^[a-f0-9]{64}$/i.test(value)) {
    const error = new Error("SantimPay credential storage is unavailable.");
    error.statusCode = 503;
    throw error;
  }

  return Buffer.from(value, "hex");
}

function accountContext(account) {
  return Buffer.from(
    JSON.stringify([
      account.church_id,
      account.merchant_id,
      account.environment,
    ]),
  );
}

export function encryptPrivateKey(pem, account) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(accountContext(account));

  const ciphertext = Buffer.concat([
    cipher.update(pem, "utf8"),
    cipher.final(),
  ]);

  return [iv, cipher.getAuthTag(), ciphertext]
    .map((value) => value.toString("base64url"))
    .join(".");
}

export function decryptPrivateKey(account) {
  const [iv, tag, ciphertext] = account.encrypted_private_key
    .split(".")
    .map((value) => Buffer.from(value, "base64url"));

  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(accountContext(account));
  decipher.setAuthTag(tag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
