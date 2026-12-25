import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";

function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

export function isEmailOtpEnabled(env = process.env) {
  return env.EMAIL_OTP_ENABLED === "true";
}

export function getEmailOtpSettings(env = process.env) {
  return {
    ttlMinutes: boundedInteger(env.OTP_TTL_MINUTES, 10, 1, 60),
    maxAttempts: boundedInteger(env.OTP_MAX_ATTEMPTS, 5, 1, 10),
    resendCooldownSeconds: boundedInteger(
      env.OTP_RESEND_COOLDOWN_SECONDS,
      60,
      0,
      3600
    ),
    maxSendsPerHour: boundedInteger(
      env.OTP_MAX_SENDS_PER_HOUR,
      5,
      1,
      20
    ),
    verificationTtlMinutes: boundedInteger(
      env.OTP_VERIFICATION_TTL_MINUTES,
      15,
      5,
      30
    ),
  };
}

export function getEmailOtpConfig(env = process.env) {
  const brevoApiKey = env.BREVO_API_KEY?.trim() || "";
  const fromEmail = env.OTP_FROM_EMAIL?.trim().toLowerCase() || "";
  const fromName =
    env.OTP_FROM_NAME?.trim().slice(0, 100) || "Church Management";
  const hashSecret = env.OTP_HASH_SECRET?.trim() || "";
  const validFromEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(
    fromEmail
  );

  return {
    brevoApiKey,
    fromEmail,
    fromName,
    hashSecret,
    configured:
      Boolean(brevoApiKey) && validFromEmail && hashSecret.length >= 32,
  };
}

export function normalizeOtpEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function maskEmail(email) {
  const normalized = normalizeOtpEmail(email);
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === normalized.length - 1) return null;

  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

export function generateOtpCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function isValidOtpCode(code) {
  return typeof code === "string" && /^[0-9]{6}$/.test(code);
}

export function generateOtpVerificationToken() {
  return randomBytes(32).toString("hex");
}

export function isValidOtpVerificationToken(token) {
  return typeof token === "string" && /^[0-9a-f]{64}$/i.test(token);
}

export function hashOtpVerificationToken(
  hashSecret,
  invitationId,
  email,
  token
) {
  return createHmac("sha256", hashSecret)
    .update(
      `invitation-email-otp-verification:${invitationId}:${normalizeOtpEmail(email)}:${token.toLowerCase()}`
    )
    .digest("hex");
}

export function hashOtpDestination(hashSecret, invitationId, email) {
  return createHmac("sha256", hashSecret)
    .update(
      `invitation-email-otp-destination:${invitationId}:${normalizeOtpEmail(email)}`
    )
    .digest("hex");
}

export function hashOtpCode(hashSecret, invitationId, email, code) {
  return createHmac("sha256", hashSecret)
    .update(
      `invitation-email-otp-code:${invitationId}:${normalizeOtpEmail(email)}:${code}`
    )
    .digest("hex");
}

export function timingSafeHexEqual(left, right) {
  if (
    typeof left !== "string" ||
    typeof right !== "string" ||
    left.length !== right.length ||
    !/^[0-9a-f]+$/i.test(left) ||
    !/^[0-9a-f]+$/i.test(right)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(left, "hex"),
    Buffer.from(right, "hex")
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendInvitationOtpEmail({
  config,
  toEmail,
  churchName,
  code,
  ttlMinutes,
  fetchImpl = fetch,
  timeoutMs = 10_000,
}) {
  const safeChurchName = escapeHtml(churchName || "your church");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": config.brevoApiKey,
        "content-type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        sender: {
          name: config.fromName || "Church Management",
          email: config.fromEmail,
        },
        to: [{ email: toEmail }],
        subject: "Your Church Administrator invitation code",
        textContent:
          `Your verification code for ${churchName || "your church"} is ${code}. ` +
          `It expires in ${ttlMinutes} minutes. ` +
          "If you did not request this code, ignore this email.",
        htmlContent:
          `<p>Your verification code for <strong>${safeChurchName}</strong> is:</p>` +
          `<p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>` +
          `<p>It expires in ${ttlMinutes} minutes.</p>` +
          "<p>If you did not request this code, ignore this email.</p>",
      }),
    });

    if (!response.ok) {
      throw new Error("Email provider rejected the OTP email.");
    }
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Email provider timed out sending the OTP email.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
