import { readFile } from "node:fs/promises";
import SantimpaySdk from "santimpay-wallet-sdk";

export async function initializeSantimPayCheckout({
  merchantReference,
  amountMinor,
  successRedirectUrl,
  failureRedirectUrl,
  notifyUrl,
}) {
  const merchantId = process.env.SANTIMPAY_MERCHANT_ID;
  const keyPath = process.env.SANTIMPAY_PRIVATE_KEY_PATH;
  const baseUrl = process.env.SANTIMPAY_BASE_URL;

  if (!merchantId || !keyPath || !baseUrl) {
    throw new Error("SantimPay sandbox settings are missing.");
  }

  if (!Number.isSafeInteger(amountMinor) || amountMinor < 100) {
    throw new Error("Enter a contribution of at least 1 ETB.");
  }

  const privateKey = await readFile(keyPath, "utf8");
  const client = new SantimpaySdk(merchantId, privateKey);
  client.baseUrl = baseUrl.replace(/\/+$/, "");

 const url = await client.generatePaymentUrl(
   merchantReference,
   amountMinor / 100,
   "Church contribution",
   successRedirectUrl,
   failureRedirectUrl,
   notifyUrl,
   "",
   process.env.SANTIMPAY_CANCEL_URL,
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
export async function checkSantimPayTransaction(merchantReference) {
  const merchantId = process.env.SANTIMPAY_MERCHANT_ID?.trim();
  const keyPath = process.env.SANTIMPAY_PRIVATE_KEY_PATH?.trim();
  const baseUrl = process.env.SANTIMPAY_BASE_URL?.trim();

  if (!merchantId || !keyPath || !baseUrl) {
    throw new Error("SantimPay settings are missing.");
  }

  const privateKey = await readFile(keyPath, "utf8");
  const client = new SantimpaySdk(merchantId, privateKey);
  const signedToken = client.generateSignedTokenForGetTransaction(
    merchantReference
  );

  const response = await fetch(
    `${baseUrl.replace(/\/+$/, "")}/fetch-transaction-status`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: merchantReference,
        merchantId,
        signedToken,
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!response.ok) {
    const error = new Error("SantimPay could not check this transaction.");
    error.statusCode = 502;
    throw error;
  }

  return response.json();
}