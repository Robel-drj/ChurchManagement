import assert from "node:assert/strict";
import test from "node:test";

// The service imports the pg pool; placeholders let it load without
// contacting any database. Every test uses a fake db and a mocked
// Brevo sender, never the real pool or network.
process.env.DATABASE_URL ??=
  "postgresql://test:test@localhost:5432/test";
process.env.JWT_ACCESS_SECRET ??=
  "test-secret-that-is-at-least-32-characters";

const {
  GENERIC_FORGOT_MESSAGE,
  createPasswordResetService,
  describeBrevoRejection,
  hashPasswordResetCode,
  sendPasswordResetEmail,
} = await import(
  "../../src/modules/auth/password-reset/password-reset.service.js"
);
const { forgotPasswordSchema, resetPasswordSchema } = await import(
  "../../src/modules/auth/password-reset/password-reset.validation.js"
);

const ENV = {
  BREVO_API_KEY: "test-brevo-key",
  OTP_FROM_EMAIL: "sender@example.com",
  OTP_FROM_NAME: "Church Management",
  OTP_HASH_SECRET: "test-hash-secret-that-is-at-least-32-chars",
};

const START = new Date("2026-12-26T12:00:00Z");

// In-memory fake applying the same rules the SQL expresses.
function fakeDb(users) {
  const state = {
    users: users.map((user) => ({ ...user })),
    otps: [],
    sessions: users.flatMap((user) => [
      { user_id: user.id, revoked_at: null },
      { user_id: user.id, revoked_at: null },
    ]),
    nextId: 1,
  };

  async function query(sql, params = []) {
    const text = sql.replace(/\s+/g, " ");

    if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("FROM users") && text.includes("LOWER(email) = $1")) {
      const rows = state.users
        .filter(
          (user) =>
            user.email?.toLowerCase() === params[0] &&
            user.account_status === "active"
        )
        .map((user) => ({ id: user.id, email: user.email }));
      return { rows, rowCount: rows.length };
    }

    if (text.includes("COUNT(*)::int AS send_count")) {
      const rows = state.otps.filter(
        (otp) => otp.user_id === params[0] && otp.created_at > params[1]
      );
      const last = rows.reduce(
        (max, otp) => (otp.created_at > max ? otp.created_at : max),
        new Date(0)
      );
      return {
        rows: [
          {
            send_count: rows.length,
            last_sent_at: rows.length ? last : null,
          },
        ],
        rowCount: 1,
      };
    }

    if (
      text.includes("UPDATE password_reset_otps") &&
      text.includes("WHERE user_id = $1 AND used_at IS NULL")
    ) {
      let rowCount = 0;
      for (const otp of state.otps) {
        if (
          otp.user_id === params[0] &&
          !otp.used_at &&
          !otp.invalidated_at
        ) {
          otp.invalidated_at = params[1];
          rowCount++;
        }
      }
      return { rows: [], rowCount };
    }

    if (text.includes("INSERT INTO password_reset_otps")) {
      const otp = {
        id: `otp-${state.nextId++}`,
        user_id: params[0],
        code_hash: params[1],
        expires_at: params[2],
        max_attempts: params[3],
        request_ip: params[4],
        created_at: params[5],
        attempts: 0,
        used_at: null,
        invalidated_at: null,
      };
      state.otps.push(otp);
      return { rows: [{ id: otp.id }], rowCount: 1 };
    }

    if (text.includes("FROM password_reset_otps o")) {
      const candidates = state.otps
        .filter((otp) => !otp.used_at && !otp.invalidated_at)
        .map((otp) => ({
          otp,
          user: state.users.find((user) => user.id === otp.user_id),
        }))
        .filter(
          ({ user }) =>
            user &&
            user.email?.toLowerCase() === params[0] &&
            user.account_status === "active"
        )
        .sort((a, b) => b.otp.created_at - a.otp.created_at);
      if (!candidates.length) return { rows: [], rowCount: 0 };
      const { otp, user } = candidates[0];
      return {
        rows: [
          {
            otp_id: otp.id,
            code_hash: otp.code_hash,
            expires_at: otp.expires_at,
            attempts: otp.attempts,
            max_attempts: otp.max_attempts,
            user_id: user.id,
            email: user.email,
            password_hash: user.password_hash,
          },
        ],
        rowCount: 1,
      };
    }

    if (text.includes("SET attempts = attempts + 1")) {
      const otp = state.otps.find((row) => row.id === params[0]);
      if (otp) otp.attempts += 1;
      return { rows: [], rowCount: otp ? 1 : 0 };
    }

    if (text.includes("UPDATE users SET password_hash")) {
      const user = state.users.find((row) => row.id === params[1]);
      if (user && user.account_status === "active") {
        user.password_hash = params[0];
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("SET used_at = $2")) {
      const otp = state.otps.find((row) => row.id === params[0]);
      if (otp) otp.used_at = params[1];
      return { rows: [], rowCount: otp ? 1 : 0 };
    }

    if (
      text.includes("UPDATE password_reset_otps") &&
      text.includes("id <> $3")
    ) {
      let rowCount = 0;
      for (const otp of state.otps) {
        if (
          otp.user_id === params[0] &&
          otp.id !== params[2] &&
          !otp.used_at &&
          !otp.invalidated_at
        ) {
          otp.invalidated_at = params[1];
          rowCount++;
        }
      }
      return { rows: [], rowCount };
    }

    if (
      text.includes("UPDATE password_reset_otps") &&
      text.includes("WHERE id = $1")
    ) {
      const otp = state.otps.find((row) => row.id === params[0]);
      if (otp && !otp.used_at && !otp.invalidated_at) {
        otp.invalidated_at = params[1];
        return { rows: [], rowCount: 1 };
      }
      if (otp) {
        otp.invalidated_at = params[1];
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("UPDATE auth_sessions")) {
      let rowCount = 0;
      for (const session of state.sessions) {
        if (session.user_id === params[0] && !session.revoked_at) {
          session.revoked_at = params[1];
          rowCount++;
        }
      }
      return { rows: [], rowCount };
    }

    throw new Error(`Fake db does not know this SQL: ${text}`);
  }

  return {
    state,
    query,
    async connect() {
      return { query, release() {} };
    },
  };
}

function setup({ codes = ["483920"], env = ENV, sendEmail } = {}) {
  const db = fakeDb([
    {
      id: "user-1",
      email: "Abebe@Example.com",
      password_hash: "hash:old-password",
      account_status: "active",
    },
  ]);
  const sent = [];
  const logErrors = [];
  let clock = new Date(START);
  let codeIndex = 0;
  const service = createPasswordResetService({
    db,
    env,
    sendEmail:
      sendEmail ??
      (async (message) => {
        sent.push(message);
      }),
    generateCode: () => codes[Math.min(codeIndex++, codes.length - 1)],
    hashPassword: async (password) => `hash:${password}`,
    comparePassword: async (password, hash) => hash === `hash:${password}`,
    now: () => new Date(clock),
    logger: {
      error(...args) {
        logErrors.push(args);
      },
    },
  });
  return {
    db,
    sent,
    logErrors,
    service,
    advance(ms) {
      clock = new Date(clock.getTime() + ms);
    },
  };
}

test("validation trims/lowercases email and enforces code + password", () => {
  assert.equal(
    forgotPasswordSchema.parse({ email: "  Abebe@Example.COM " }).email,
    "abebe@example.com"
  );
  assert.equal(
    resetPasswordSchema.safeParse({
      email: "abebe@example.com",
      code: "12345",
      newPassword: "new-password",
    }).success,
    false
  );
  assert.equal(
    resetPasswordSchema.safeParse({
      email: "abebe@example.com",
      code: "123456",
      newPassword: "short",
    }).success,
    false
  );
});

test("registered email (any case) gets a code at the registered address", async () => {
  const { db, sent, service } = setup();

  const result = await service.requestPasswordReset({
    email: "  ABEBE@example.com ",
    ipAddress: "127.0.0.1",
  });

  assert.equal(result.message, GENERIC_FORGOT_MESSAGE);
  assert.equal(sent.length, 1);
  // Sent to the address saved at registration, exactly as stored.
  assert.equal(sent[0].toEmail, "Abebe@Example.com");
  assert.equal(sent[0].code, "483920");
  assert.equal(db.state.otps.length, 1);
  // Only the HMAC hash is stored, never the plain code.
  assert.notEqual(db.state.otps[0].code_hash, "483920");
  assert.equal(
    db.state.otps[0].code_hash,
    hashPasswordResetCode(
      ENV.OTP_HASH_SECRET,
      "user-1",
      "Abebe@Example.com",
      "483920"
    )
  );
});

test("different or unknown email gets generic response and NO code", async () => {
  const { db, sent, service } = setup();

  for (const email of ["attacker@example.com", "abebe@other.com"]) {
    const result = await service.requestPasswordReset({ email });
    assert.equal(result.message, GENERIC_FORGOT_MESSAGE);
  }

  assert.equal(sent.length, 0);
  assert.equal(db.state.otps.length, 0);
});

test("resend inside 60s cooldown sends nothing; after cooldown old code dies", async () => {
  const { sent, service, advance } = setup({
    codes: ["111111", "222222"],
  });

  await service.requestPasswordReset({ email: "abebe@example.com" });
  advance(30_000);
  await service.requestPasswordReset({ email: "abebe@example.com" });
  assert.equal(sent.length, 1);

  advance(31_000);
  await service.requestPasswordReset({ email: "abebe@example.com" });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].code, "222222");

  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      code: "111111",
      newPassword: "brand-new-password",
    }),
    /invalid or expired/
  );
});

test("correct code resets once, revokes sessions, cannot be reused", async () => {
  const { db, service } = setup();

  await service.requestPasswordReset({ email: "abebe@example.com" });
  const result = await service.resetPassword({
    email: "abebe@example.com",
    code: "483920",
    newPassword: "brand-new-password",
  });

  assert.match(result.message, /successful/);
  assert.equal(db.state.users[0].password_hash, "hash:brand-new-password");
  assert.ok(db.state.sessions.every((session) => session.revoked_at));
  assert.ok(db.state.otps[0].used_at);

  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      code: "483920",
      newPassword: "another-password",
    }),
    /invalid or expired/
  );
});

test("expired code (after 10 minutes) is rejected", async () => {
  const { service, advance } = setup();

  await service.requestPasswordReset({ email: "abebe@example.com" });
  advance(10 * 60 * 1000 + 1000);

  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      code: "483920",
      newPassword: "brand-new-password",
    }),
    /invalid or expired/
  );
});

test("five wrong tries lock the code even for the right code", async () => {
  const { db, service } = setup();

  await service.requestPasswordReset({ email: "abebe@example.com" });
  for (let attempt = 0; attempt < 5; attempt++) {
    await assert.rejects(
      service.resetPassword({
        email: "abebe@example.com",
        code: "000000",
        newPassword: "brand-new-password",
      }),
      /invalid or expired/
    );
  }
  assert.equal(db.state.otps[0].attempts, 5);

  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      code: "483920",
      newPassword: "brand-new-password",
    }),
    /Too many wrong tries/
  );
});

test("same-as-current password is rejected and code stays usable", async () => {
  const { service } = setup();

  await service.requestPasswordReset({ email: "abebe@example.com" });
  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      code: "483920",
      newPassword: "old-password",
    }),
    /different from your current/
  );

  const result = await service.resetPassword({
    email: "abebe@example.com",
    code: "483920",
    newPassword: "brand-new-password",
  });
  assert.match(result.message, /successful/);
});

test("PASSWORD_RESET_ENABLED=false sends nothing", async () => {
  const { sent, service } = setup({
    env: { ...ENV, PASSWORD_RESET_ENABLED: "false" },
  });

  const result = await service.requestPasswordReset({
    email: "abebe@example.com",
  });
  assert.equal(result.message, GENERIC_FORGOT_MESSAGE);
  assert.equal(sent.length, 0);
});

test("Brevo rejection log keeps status/code/message, strips secrets", async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 401,
    text: async () =>
      JSON.stringify({
        code: "unauthorized",
        message:
          "Key not found for abebe@example.com, code 483920, " +
          "key xkeysib-0123456789abcdef0123456789abcdef",
      }),
  });

  await assert.rejects(
    sendPasswordResetEmail({
      config: {
        brevoApiKey: "xkeysib-0123456789abcdef0123456789abcdef",
        fromEmail: "sender@example.com",
        fromName: "Church Management",
      },
      toEmail: "abebe@example.com",
      code: "483920",
      ttlMinutes: 10,
      fetchImpl,
    }),
    (error) => {
      assert.match(error.message, /status 401/);
      assert.match(error.message, /code unauthorized/);
      assert.match(error.message, /Key not found/);
      // Never the OTP, API key, or recipient email.
      assert.doesNotMatch(error.message, /483920/);
      assert.doesNotMatch(error.message, /xkeysib/);
      assert.doesNotMatch(error.message, /abebe@example\.com/);
      return true;
    }
  );
});

test("Brevo rejection with non-JSON or unreadable body logs status only", () => {
  assert.equal(
    describeBrevoRejection(400, "<html>abebe@example.com 483920</html>"),
    "Email provider rejected the reset email (status 400)."
  );
  assert.equal(
    describeBrevoRejection(500, ""),
    "Email provider rejected the reset email (status 500)."
  );
  // Long provider messages are truncated.
  const long = describeBrevoRejection(
    403,
    JSON.stringify({ code: "blocked", message: "x ".repeat(300) })
  );
  assert.ok(long.length < 280);
});

test("failed Brevo send stays generic to member, reason logged, code killed", async () => {
  const { db, logErrors, service } = setup({
    sendEmail: async () => {
      throw new Error(
        describeBrevoRejection(
          401,
          JSON.stringify({ code: "unauthorized", message: "Key not found" })
        )
      );
    },
  });

  const result = await service.requestPasswordReset({
    email: "abebe@example.com",
  });

  assert.equal(result.message, GENERIC_FORGOT_MESSAGE);
  assert.equal(logErrors.length, 1);
  assert.match(logErrors[0][1].reason, /status 401, code unauthorized/);
  assert.doesNotMatch(JSON.stringify(logErrors), /483920/);
  assert.ok(db.state.otps[0].invalidated_at);
});
