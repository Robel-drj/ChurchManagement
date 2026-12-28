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
const { forgotPasswordSchema, verifyPasswordResetCodeSchema, resetPasswordSchema } = await import(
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
        verification_proof_hash: null,
        proof_expires_at: null,
        proof_used_at: null,
      };
      state.otps.push(otp);
      return { rows: [{ id: otp.id }], rowCount: 1 };
    }

    if (
      text.includes("SET proof_used_at = $2") &&
      text.includes("verification_proof_hash IS NOT NULL") &&
      text.includes("WHERE user_id = $1")
    ) {
      let rowCount = 0;
      for (const otp of state.otps) {
        if (otp.user_id === params[0] && otp.verification_proof_hash && !otp.proof_used_at) {
          otp.proof_used_at = params[1];
          rowCount++;
        }
      }
      return { rows: [], rowCount };
    }

    if (
      text.includes("FROM password_reset_otps o") &&
      text.includes("verification_proof_hash IS NOT NULL")
    ) {
      const candidates = state.otps
        .filter((otp) => otp.verification_proof_hash && !otp.proof_used_at && !otp.invalidated_at)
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
            verification_proof_hash: otp.verification_proof_hash,
            proof_expires_at: otp.proof_expires_at,
            user_id: user.id,
            email: user.email,
            password_hash: user.password_hash,
          },
        ],
        rowCount: 1,
      };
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

    if (text.includes("verification_proof_hash = $3")) {
      const otp = state.otps.find((row) => row.id === params[0]);
      if (otp) {
        otp.used_at = params[1];
        otp.verification_proof_hash = params[2];
        otp.proof_expires_at = params[3];
        otp.proof_used_at = null;
      }
      return { rows: [], rowCount: otp ? 1 : 0 };
    }

    if (
      text.includes("proof_used_at = COALESCE") &&
      text.includes("id <> $3")
    ) {
      let rowCount = 0;
      for (const otp of state.otps) {
        if (
          otp.user_id === params[0] &&
          otp.id !== params[2] &&
          !otp.invalidated_at &&
          (!otp.used_at || otp.verification_proof_hash)
        ) {
          otp.invalidated_at = params[1];
          otp.proof_used_at = otp.proof_used_at || params[1];
          rowCount++;
        }
      }
      return { rows: [], rowCount };
    }

    if (
      text.includes("SET proof_used_at = $2") &&
      text.includes("WHERE id = $1")
    ) {
      const otp = state.otps.find((row) => row.id === params[0]);
      if (otp) otp.proof_used_at = params[1];
      return { rows: [], rowCount: otp ? 1 : 0 };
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
  let proofIndex = 0;
  const service = createPasswordResetService({
    db,
    env,
    sendEmail:
      sendEmail ??
      (async (message) => {
        sent.push(message);
      }),
    generateCode: () => codes[Math.min(codeIndex++, codes.length - 1)],
    generateProof: () => `proof-${++proofIndex}-secret-value`,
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

// ---- Stage 2: cannot-access-email requests ----

const {
  GENERIC_REQUEST_MESSAGE,
  createPasswordResetRequestsService,
  generateTemporaryPassword,
} = await import(
  "../../src/modules/auth/password-reset/password-reset-requests.service.js"
);
const { passwordResetRequestSchema } = await import(
  "../../src/modules/auth/password-reset/password-reset.validation.js"
);

const CHURCH_A = "11111111-1111-4111-8111-111111111111";
const CHURCH_B = "22222222-2222-4222-8222-222222222222";

function fakeRequestDb() {
  const state = {
    users: [
      { id: "user-1", full_name: "Abebe", phone: "+251911234567", account_status: "active", password_hash: "old", must_change_password: false },
    ],
    memberships: [
      { user_id: "user-1", church_id: CHURCH_A, member_number: "M-001", membership_status: "active" },
    ],
    requests: [],
    sessions: [{ user_id: "user-1", revoked_at: null }],
    nextId: 1,
  };

  async function query(sql, params = []) {
    const text = sql.replace(/\s+/g, " ");
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(text)) return { rows: [], rowCount: 0 };

    if (text.includes("UPDATE password_reset_requests SET status = 'expired'")) {
      let rowCount = 0;
      for (const r of state.requests) {
        if (r.status === "pending" && r.expires_at <= params[0] && (!params[1] || r.church_id === params[1])) {
          r.status = "expired"; r.resolved_at = params[0]; rowCount++;
        }
      }
      return { rows: [], rowCount };
    }
    if (text.includes("FROM users u JOIN church_memberships")) {
      const [identifier, churchId, normalized, key] = params;
      const rows = state.memberships
        .filter((m) => m.church_id === churchId && m.membership_status === "active")
        .map((m) => ({ m, u: state.users.find((u) => u.id === m.user_id) }))
        .filter(({ m, u }) => u.account_status === "active" && (
          m.member_number.toLowerCase() === identifier.toLowerCase() ||
          (normalized && u.phone === normalized) ||
          u.phone === identifier ||
          (key && u.phone.replace(/[^0-9]/g, "").slice(-9) === key)
        ))
        .map(({ u }) => ({ user_id: u.id }));
      return { rows, rowCount: rows.length };
    }
    if (text.includes("INSERT INTO password_reset_requests")) {
      const exists = state.requests.some((r) => r.user_id === params[0] && r.church_id === params[1] && r.status === "pending");
      if (!exists) {
        state.requests.push({ id: `req-${state.nextId++}`, user_id: params[0], church_id: params[1], status: "pending", requested_at: params[2], expires_at: params[3] });
      }
      return { rows: [], rowCount: exists ? 0 : 1 };
    }
    if (text.includes("FROM password_reset_requests r")) {
      const rows = state.requests
        .filter((r) => r.church_id === params[0] && r.status === "pending")
        .map((r) => {
          const u = state.users.find((x) => x.id === r.user_id);
          const m = state.memberships.find((x) => x.user_id === r.user_id && x.church_id === r.church_id);
          return { id: r.id, status: r.status, requested_at: r.requested_at, expires_at: r.expires_at, full_name: u.full_name, phone: u.phone, member_number: m.member_number };
        });
      return { rows, rowCount: rows.length };
    }
    if (text.includes("FROM password_reset_requests WHERE id = $1")) {
      const rows = state.requests.filter((r) => r.id === params[0] && r.church_id === params[1])
        .map((r) => ({ id: r.id, user_id: r.user_id, status: r.status }));
      return { rows, rowCount: rows.length };
    }
    if (text.includes("UPDATE users SET password_hash")) {
      const u = state.users.find((x) => x.id === params[1] && x.account_status === "active");
      if (!u) return { rows: [], rowCount: 0 };
      u.password_hash = params[0]; u.must_change_password = true;
      return { rows: [], rowCount: 1 };
    }
    if (text.includes("UPDATE auth_sessions")) {
      let rowCount = 0;
      for (const s of state.sessions) if (s.user_id === params[0] && !s.revoked_at) { s.revoked_at = params[1]; rowCount++; }
      return { rows: [], rowCount };
    }
    if (text.includes("UPDATE password_reset_requests SET status = $3")) {
      const r = state.requests.find((x) => x.id === params[0] && x.church_id === params[1]);
      if (!r) return { rows: [], rowCount: 0 };
      r.status = params[2]; r.resolved_by = params[3]; r.resolved_at = params[4];
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in fake: ${text}`);
  }

  return { state, query, connect: async () => ({ query, release() {} }) };
}

function requestService(db, nowValue = START) {
  return createPasswordResetRequestsService({
    db,
    hashPassword: async (pw) => `hashed:${pw}`,
    generateTemp: () => "Church-4839",
    now: () => nowValue,
  });
}

test("stage2 validation requires identifier and church uuid", () => {
  assert.equal(passwordResetRequestSchema.safeParse({ identifier: "0911234567", churchId: CHURCH_A }).success, true);
  assert.equal(passwordResetRequestSchema.safeParse({ identifier: "0911234567", churchId: "x" }).success, false);
});

test("stage2 unknown or wrong-church details get generic answer, no request", async () => {
  const db = fakeRequestDb();
  const svc = requestService(db);
  const a = await svc.createRequest({ identifier: "0999999999", churchId: CHURCH_A });
  const b = await svc.createRequest({ identifier: "0911234567", churchId: CHURCH_B });
  assert.equal(a.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(b.message, GENERIC_REQUEST_MESSAGE);
  assert.equal(db.state.requests.length, 0);
});

test("stage2 matching phone/member number creates one deduped pending request", async () => {
  const db = fakeRequestDb();
  const svc = requestService(db);
  await svc.createRequest({ identifier: "0911234567", churchId: CHURCH_A });
  await svc.createRequest({ identifier: "M-001", churchId: CHURCH_A });
  assert.equal(db.state.requests.length, 1);
  const list = await svc.listRequests(CHURCH_A);
  assert.equal(list.length, 1);
  assert.equal(list[0].memberName, "Abebe");
  assert.equal((await svc.listRequests(CHURCH_B)).length, 0);
});

test("stage2 approve sets temp hash, must-change, revokes sessions, returns temp once", async () => {
  const db = fakeRequestDb();
  const svc = requestService(db);
  await svc.createRequest({ identifier: "0911234567", churchId: CHURCH_A });
  const id = db.state.requests[0].id;
  // Cross-church approve looks like not found.
  await assert.rejects(() => svc.approveRequest({ churchId: CHURCH_B, requestId: id, resolvedBy: "sec-1" }), /not found/);
  const result = await svc.approveRequest({ churchId: CHURCH_A, requestId: id, resolvedBy: "sec-1" });
  assert.equal(result.temporaryPassword, "Church-4839");
  assert.equal(db.state.users[0].password_hash, "hashed:Church-4839");
  assert.equal(db.state.users[0].must_change_password, true);
  assert.ok(db.state.sessions[0].revoked_at);
  assert.equal(db.state.requests[0].status, "approved");
  await assert.rejects(() => svc.approveRequest({ churchId: CHURCH_A, requestId: id, resolvedBy: "sec-1" }), /already handled/);
});

test("stage2 reject closes request without touching password", async () => {
  const db = fakeRequestDb();
  const svc = requestService(db);
  await svc.createRequest({ identifier: "0911234567", churchId: CHURCH_A });
  const id = db.state.requests[0].id;
  await svc.rejectRequest({ churchId: CHURCH_A, requestId: id, resolvedBy: "admin-1" });
  assert.equal(db.state.requests[0].status, "rejected");
  assert.equal(db.state.users[0].password_hash, "old");
});

test("stage2 pending request expires after 7 days", async () => {
  const db = fakeRequestDb();
  await requestService(db).createRequest({ identifier: "0911234567", churchId: CHURCH_A });
  const later = new Date(START.getTime() + 8 * 24 * 60 * 60 * 1000);
  const list = await requestService(db, later).listRequests(CHURCH_A);
  assert.equal(list.length, 0);
  assert.equal(db.state.requests[0].status, "expired");
});

test("stage2 temporary password is readable Church-NNNN", () => {
  assert.match(generateTemporaryPassword(() => 3839), /^Church-4839$/);
});

test("only church_admin passes requireChurchAdmin; secretary denied", async () => {
  const { requireChurchAdmin } = await import(
    "../../src/middleware/requireChurchAdmin.js"
  );
  const run = (churchRoles) => {
    let status = null;
    let nextCalled = false;
    requireChurchAdmin(
      { churchRoles },
      { status(code) { status = code; return { json() {} }; } },
      () => { nextCalled = true; }
    );
    return { status, nextCalled };
  };
  assert.deepEqual(run(["church_admin"]), { status: null, nextCalled: true });
  for (const roles of [["secretary"], ["money_collector"], ["content_creator"], ["member"], [], undefined]) {
    assert.deepEqual(run(roles), { status: 403, nextCalled: false });
  }
});

test("auto-verify: correct code consumed, proof resets once, sessions revoked", async () => {
  const { db, service } = setup();
  await service.requestPasswordReset({ email: "abebe@example.com" });

  const verified = await service.verifyPasswordResetCode({
    email: "abebe@example.com",
    code: "483920",
  });
  assert.ok(verified.verificationProof);
  assert.equal(verified.expiresInMinutes, 15);
  assert.ok(db.state.otps[0].used_at);
  // Only the proof hash is stored, never the plain proof.
  assert.notEqual(
    db.state.otps[0].verification_proof_hash,
    verified.verificationProof
  );

  // The consumed code cannot verify again.
  await assert.rejects(
    service.verifyPasswordResetCode({
      email: "abebe@example.com",
      code: "483920",
    }),
    /invalid or expired/
  );

  await service.resetPassword({
    email: "abebe@example.com",
    verificationProof: verified.verificationProof,
    newPassword: "brand-new-password",
  });
  assert.equal(db.state.users[0].password_hash, "hash:brand-new-password");
  assert.ok(db.state.sessions.every((session) => session.revoked_at));

  // Proof is one-time.
  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      verificationProof: verified.verificationProof,
      newPassword: "another-password",
    }),
    /Verification expired/
  );
});

test("auto-verify: wrong code counts attempt, unknown email same answer", async () => {
  const { db, service } = setup();
  await service.requestPasswordReset({ email: "abebe@example.com" });

  await assert.rejects(
    service.verifyPasswordResetCode({
      email: "abebe@example.com",
      code: "000000",
    }),
    /invalid or expired/
  );
  assert.equal(db.state.otps[0].attempts, 1);
  assert.equal(db.state.otps[0].verification_proof_hash, null);

  await assert.rejects(
    service.verifyPasswordResetCode({
      email: "nobody@example.com",
      code: "483920",
    }),
    /invalid or expired/
  );
});

test("auto-verify: expired code and expired proof are rejected", async () => {
  const { service, advance } = setup();
  await service.requestPasswordReset({ email: "abebe@example.com" });
  advance(11 * 60 * 1000);
  await assert.rejects(
    service.verifyPasswordResetCode({
      email: "abebe@example.com",
      code: "483920",
    }),
    /invalid or expired/
  );

  const second = setup();
  await second.service.requestPasswordReset({ email: "abebe@example.com" });
  const verified = await second.service.verifyPasswordResetCode({
    email: "abebe@example.com",
    code: "483920",
  });
  second.advance(16 * 60 * 1000);
  await assert.rejects(
    second.service.resetPassword({
      email: "abebe@example.com",
      verificationProof: verified.verificationProof,
      newPassword: "brand-new-password",
    }),
    /Verification expired/
  );
});

test("auto-verify: resend invalidates old proof; same password keeps proof", async () => {
  const { service, advance } = setup({ codes: ["111111", "222222"] });
  await service.requestPasswordReset({ email: "abebe@example.com" });
  const verified = await service.verifyPasswordResetCode({
    email: "abebe@example.com",
    code: "111111",
  });

  // Same-as-current is rejected but the proof stays usable.
  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      verificationProof: verified.verificationProof,
      newPassword: "old-password",
    }),
    /different from your current/
  );

  advance(61 * 1000);
  await service.requestPasswordReset({ email: "abebe@example.com" });
  await assert.rejects(
    service.resetPassword({
      email: "abebe@example.com",
      verificationProof: verified.verificationProof,
      newPassword: "brand-new-password",
    }),
    /Verification expired/
  );

  // The new code verifies and resets normally.
  const reverified = await service.verifyPasswordResetCode({
    email: "abebe@example.com",
    code: "222222",
  });
  await service.resetPassword({
    email: "abebe@example.com",
    verificationProof: reverified.verificationProof,
    newPassword: "brand-new-password",
  });
});

test("auto-verify validation: verify schema and exactly one reset proof/code", () => {
  assert.equal(
    verifyPasswordResetCodeSchema.safeParse({
      email: "abebe@example.com",
      code: "123456",
    }).success,
    true
  );
  assert.equal(
    resetPasswordSchema.safeParse({
      email: "abebe@example.com",
      verificationProof: "proof-value-long-enough",
      newPassword: "new-password",
    }).success,
    true
  );
  assert.equal(
    resetPasswordSchema.safeParse({
      email: "abebe@example.com",
      code: "123456",
      verificationProof: "proof-value-long-enough",
      newPassword: "new-password",
    }).success,
    false
  );
  assert.equal(
    resetPasswordSchema.safeParse({
      email: "abebe@example.com",
      newPassword: "new-password",
    }).success,
    false
  );
});
