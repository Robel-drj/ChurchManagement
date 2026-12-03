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
    notifyUrl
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