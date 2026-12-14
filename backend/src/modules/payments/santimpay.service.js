import { readFile } from "node:fs/promises";
import SantimpaySdk from "santimpay-wallet-sdk";
import { decryptPrivateKey } from "./santimpay-account.crypto.js";
const gatewayUrls = {
  sandbox: "https://testnet.santimpay.com/api/v1/gateway",
  production: "https://services.santimpay.com/api/v1/gateway",
};

async function createSantimPayClient(account) {
  const merchantId = account
    ? account.merchant_id
    : process.env.SANTIMPAY_MERCHANT_ID?.trim();

  const baseUrl = account
    ? gatewayUrls[account.environment]
    : process.env.SANTIMPAY_BASE_URL?.trim();

  const keyDirectory =
    process.env.SANTIMPAY_KEY_DIRECTORY?.trim() || "/etc/secrets";

  const keyPath = account
    ? account.private_key_ref && `${keyDirectory}/${account.private_key_ref}`
    : process.env.SANTIMPAY_PRIVATE_KEY_PATH?.trim();

  if (
    !merchantId ||
    !baseUrl ||
    (!account?.encrypted_private_key && !keyPath)
  ) {
    throw new Error("SantimPay merchant settings are missing.");
  }

  const privateKey = account?.encrypted_private_key
    ? decryptPrivateKey(account)
    : await readFile(keyPath, "utf8");

  const client = new SantimpaySdk(merchantId, privateKey);
  client.baseUrl = baseUrl.replace(/\/+$/, "");
  return client;
}
export async function initializeSantimPayCheckout({
  account,
  merchantReference,
  amountMinor,
  successRedirectUrl,
  failureRedirectUrl,
  notifyUrl,
  cancelRedirectUrl,
}) {
  if (!account) {
    throw new Error("SantimPay merchant account is required for checkout.");
  }

  const client = await createSantimPayClient(account);

  const url = await client.generatePaymentUrl(
    merchantReference,
    amountMinor / 100,
    "Church contribution",
    successRedirectUrl,
    failureRedirectUrl,
    notifyUrl,
    "",
    cancelRedirectUrl,
  );

  const checkoutUrl = new URL(url);
  if (checkoutUrl.protocol !== "https:") {
    throw new Error("SantimPay returned an invalid checkout URL.");
  }

  return {
    checkoutUrl: checkoutUrl.href,
    providerReference: null,
    expiresAt: null,
    providerResponse: { url: checkoutUrl.href },
  };
}
export async function checkSantimPayTransaction(merchantReference, account) {
  const client = await createSantimPayClient(account);
  const signedToken =
    client.generateSignedTokenForGetTransaction(merchantReference);

  const response = await fetch(`${client.baseUrl}/fetch-transaction-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: merchantReference,
      merchantId: client.merchantId,
      signedToken,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const error = new Error("SantimPay could not check this transaction.");
    error.statusCode = 502;
    throw error;
  }

  return response.json();
}