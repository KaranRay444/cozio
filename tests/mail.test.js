const test = require("node:test");
const assert = require("node:assert");

// Env must be set before requiring mail.js only for send-time reads; the
// module reads process.env on every call, so tests can flip it per case.
const { sendMail, mailConfigured, resendReason, isDefaultResendSender } =
  require("../utils/mail");
const { otpEmail } = require("../utils/mailTemplates");

const ENV_KEYS = [
  "RESEND_API_KEY",
  "MAIL_FROM",
  "SMTP_HOST",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_PORT",
  "SMTP_SECURE",
];
function withEnv(env, fn) {
  const saved = {};
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  Object.assign(process.env, env);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const k of ENV_KEYS) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    });
}

function mockFetch(handler) {
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return handler(url, opts);
  };
  return { calls, restore: () => { global.fetch = original; } };
}

test("otpEmail verify template contains code, expiry and ignore note", () => {
  const mail = otpEmail({ code: "482913", purpose: "verify", expiryMinutes: 10 });
  assert.match(mail.subject, /verification code/i);
  assert.ok(mail.text.includes("482913"));
  assert.ok(mail.html.includes("482913"));
  assert.match(mail.text, /expires in 10 minutes/i);
  assert.match(mail.html, /expires in/i);
  assert.match(mail.text, /ignore this email/i);
  assert.match(mail.html, /Cozio/);
  // No external images (renders identically, no remote-image prompt).
  assert.ok(!/<img/i.test(mail.html));
  assert.ok(!/https?:\/\//i.test(mail.html));
});

test("otpEmail reset template differs and escapes the code", () => {
  const mail = otpEmail({ code: "001122", purpose: "reset", expiryMinutes: 10 });
  assert.match(mail.subject, /reset/i);
  assert.ok(mail.text.includes("001122"));
  assert.match(mail.text, /did not request/i);
  const evil = otpEmail({ code: "<script>", purpose: "verify" });
  assert.ok(!evil.html.includes("<script>"));
});

test("sendMail Resend 403 domain error -> delivered:false, domain_not_verified", async () => {
  const { calls, restore } = mockFetch(async () => ({
    ok: false,
    status: 403,
    json: async () => ({
      statusCode: 403,
      name: "validation_error",
      message:
        "You can only send testing emails to your own email address. " +
        "To send emails to other recipients, please verify a domain at resend.com/domains",
    }),
  }));
  try {
    await withEnv({ RESEND_API_KEY: "test-key" }, async () => {
      const result = await sendMail({
        to: "someone@example.com",
        subject: "code",
        text: "123456",
        html: "<p>123456</p>",
      });
      assert.equal(result.delivered, false);
      assert.equal(result.provider, "resend");
      assert.equal(result.reason, "domain_not_verified");
      assert.equal(result.status, 403);
      // Default sender used when MAIL_FROM unset.
      assert.match(calls[0].body.from, /onboarding@resend\.dev/);
    });
  } finally {
    restore();
  }
});

test("sendMail Resend success respects MAIL_FROM", async () => {
  const { calls, restore } = mockFetch(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ id: "email_123" }),
  }));
  try {
    await withEnv(
      { RESEND_API_KEY: "test-key", MAIL_FROM: "Cozio <noreply@karanrajbhar.in>" },
      async () => {
        const result = await sendMail({
          to: "user@example.com",
          subject: "code",
          text: "123456",
          html: "<p>123456</p>",
        });
        assert.deepEqual(result, { delivered: true, provider: "resend" });
        assert.equal(calls[0].body.from, "Cozio <noreply@karanrajbhar.in>");
        assert.deepEqual(calls[0].body.to, ["user@example.com"]);
      }
    );
  } finally {
    restore();
  }
});

test("sendMail not configured -> delivered:false, not_configured, never throws", async () => {
  await withEnv({}, async () => {
    assert.equal(mailConfigured(), false);
    const result = await sendMail({ to: "a@b.com", subject: "x", text: "y" });
    assert.equal(result.delivered, false);
    assert.equal(result.reason, "not_configured");
  });
});

test("resendReason maps status/body to stable codes", () => {
  assert.equal(
    resendReason(422, { name: "validation_error", message: "Invalid `from` field" }),
    "domain_not_verified"
  );
  assert.equal(resendReason(401, { name: "missing_api_key", message: "bad key" }), "invalid_api_key");
  assert.equal(resendReason(429, { message: "rate limit exceeded" }), "rate_limited");
  assert.equal(resendReason(422, { name: "validation_error", message: "bad to" }), "validation_error");
  assert.equal(resendReason(500, null), "http_500");
  assert.equal(isDefaultResendSender("Cozio <onboarding@resend.dev>"), true);
  assert.equal(isDefaultResendSender("Cozio <noreply@karanrajbhar.in>"), false);
});
