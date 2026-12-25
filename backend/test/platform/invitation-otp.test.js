import assert from "node:assert/strict";
import test from "node:test";

import {
  generateOtpCode,
  generateOtpVerificationToken,
  getEmailOtpConfig,
  getEmailOtpSettings,
  hashOtpCode,
  hashOtpDestination,
  hashOtpVerificationToken,
  isEmailOtpEnabled,
  isValidOtpVerificationToken,
  isValidOtpCode,
  maskEmail,
  sendInvitationOtpEmail,
  timingSafeHexEqual,
} from "../../src/modules/platform/invitations/invitation-otp.js";

const secret = "s".repeat(32);
const invitationId = "123e4567-e89b-12d3-a456-426614174000";

test("email OTP is disabled unless the flag is exactly true", () => {
  assert.equal(isEmailOtpEnabled({}), false);
  assert.equal(isEmailOtpEnabled({ EMAIL_OTP_ENABLED: "false" }), false);
  assert.equal(isEmailOtpEnabled({ EMAIL_OTP_ENABLED: "TRUE" }), false);
  assert.equal(isEmailOtpEnabled({ EMAIL_OTP_ENABLED: "true" }), true);
});

test("OTP settings use safe defaults and bounds", () => {
  assert.deepEqual(getEmailOtpSettings({}), {
    ttlMinutes: 10,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
    maxSendsPerHour: 5,
    verificationTtlMinutes: 15,
  });
  assert.deepEqual(
    getEmailOtpSettings({
      OTP_TTL_MINUTES: "999",
      OTP_MAX_ATTEMPTS: "0",
      OTP_RESEND_COOLDOWN_SECONDS: "-5",
      OTP_MAX_SENDS_PER_HOUR: "abc",
      OTP_VERIFICATION_TTL_MINUTES: "999",
    }),
    {
      ttlMinutes: 60,
      maxAttempts: 1,
      resendCooldownSeconds: 0,
      maxSendsPerHour: 5,
      verificationTtlMinutes: 30,
    }
  );
});

test("OTP config requires provider, sender, and a long hash secret", () => {
  assert.equal(getEmailOtpConfig({}).configured, false);
  const config = getEmailOtpConfig({
    BREVO_API_KEY: "test-key",
    OTP_FROM_EMAIL: "Robel.Example@Gmail.com",
    OTP_HASH_SECRET: secret,
  });
  assert.equal(config.configured, true);
  assert.equal(config.fromEmail, "robel.example@gmail.com");
  assert.equal(config.fromName, "Church Management");
  assert.equal(
    getEmailOtpConfig({
      BREVO_API_KEY: "test-key",
      OTP_FROM_EMAIL: "Church <sender@gmail.com>",
      OTP_FROM_NAME: "Example Church",
      OTP_HASH_SECRET: secret,
    }).configured,
    false
  );
});

test("OTP codes are six digits and email masking hides the local part", () => {
  assert.match(generateOtpCode(), /^[0-9]{6}$/);
  assert.equal(isValidOtpCode("012345"), true);
  assert.equal(isValidOtpCode("12345"), false);
  assert.equal(isValidOtpCode("12345a"), false);
  assert.equal(maskEmail("Sara.Admin@Example.com"), "s***@example.com");
  assert.equal(maskEmail("not-an-email"), null);
});

test("OTP hashes are bound to invitation, email, and code", () => {
  const codeHash = hashOtpCode(
    secret,
    invitationId,
    "Sara@Example.com",
    "123456"
  );

  assert.equal(
    timingSafeHexEqual(
      codeHash,
      hashOtpCode(secret, invitationId, "sara@example.com", "123456")
    ),
    true
  );
  assert.equal(
    timingSafeHexEqual(
      codeHash,
      hashOtpCode(secret, invitationId, "sara@example.com", "654321")
    ),
    false
  );
  assert.notEqual(
    hashOtpDestination(secret, invitationId, "sara@example.com"),
    hashOtpDestination(secret, invitationId, "other@example.com")
  );
  assert.equal(timingSafeHexEqual("not-hex", codeHash), false);
});

test("Brevo sender posts only to the supplied invited email", async () => {
  let request;
  await sendInvitationOtpEmail({
    config: {
      brevoApiKey: "test-key",
      fromEmail: "sender@gmail.com",
      fromName: "Church Management",
      hashSecret: secret,
    },
    toEmail: "sara@example.com",
    churchName: "Example <Church>",
    code: "123456",
    ttlMinutes: 10,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true };
    },
  });

  assert.equal(request.url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(request.options.headers["api-key"], "test-key");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.sender, {
    name: "Church Management",
    email: "sender@gmail.com",
  });
  assert.deepEqual(body.to, [{ email: "sara@example.com" }]);
  assert.match(body.textContent, /123456/);
  assert.doesNotMatch(body.htmlContent, /Example <Church>/);
});

test("Brevo sender rejects a provider failure", async () => {
  await assert.rejects(
    sendInvitationOtpEmail({
      config: {
        brevoApiKey: "test-key",
        fromEmail: "sender@gmail.com",
        fromName: "Church Management",
        hashSecret: secret,
      },
      toEmail: "sara@example.com",
      churchName: "Example Church",
      code: "123456",
      ttlMinutes: 10,
      fetchImpl: async () => ({ ok: false }),
    }),
    /Email provider rejected/
  );
});

test("Brevo sender rejects a provider timeout", async () => {
  await assert.rejects(
    sendInvitationOtpEmail({
      config: {
        brevoApiKey: "test-key",
        fromEmail: "sender@gmail.com",
        fromName: "Church Management",
        hashSecret: secret,
      },
      toEmail: "sara@example.com",
      churchName: "Example Church",
      code: "123456",
      ttlMinutes: 10,
      timeoutMs: 1,
      fetchImpl: async (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    }),
    /Email provider timed out/
  );
});


test("OTP verification proof is random and bound to invitation and email", () => {
  const proof = generateOtpVerificationToken();
  assert.match(proof, /^[0-9a-f]{64}$/);
  assert.equal(isValidOtpVerificationToken(proof), true);
  assert.equal(isValidOtpVerificationToken("not-a-proof"), false);

  const proofHash = hashOtpVerificationToken(
    secret,
    invitationId,
    "Sara@Example.com",
    proof
  );
  assert.equal(
    timingSafeHexEqual(
      proofHash,
      hashOtpVerificationToken(
        secret,
        invitationId,
        "sara@example.com",
        proof
      )
    ),
    true
  );
  assert.notEqual(
    proofHash,
    hashOtpVerificationToken(
      secret,
      "223e4567-e89b-12d3-a456-426614174000",
      "sara@example.com",
      proof
    )
  );
  assert.notEqual(
    proofHash,
    hashOtpVerificationToken(
      secret,
      invitationId,
      "other@example.com",
      proof
    )
  );
});
