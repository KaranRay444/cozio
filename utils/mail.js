// Email sending with free-tier friendly providers.
// Priority: Resend (RESEND_API_KEY) -> SMTP (SMTP_HOST/SMTP_USER/SMTP_PASS,
// works with Brevo free SMTP, Gmail app password, etc.) -> not configured.
// Never throws; returns { delivered, provider?, reason?, status? }.
//
// IMPORTANT (Resend): until a sending domain is verified in Resend, mail can
// only be sent from onboarding@resend.dev and ONLY delivered to the Resend
// account owner's own email address. Every other recipient is rejected by
// Resend (403 validation_error), which we surface as reason
// "domain_not_verified". Fix: verify karanrajbhar.in in Resend (DKIM/SPF DNS
// records at GoDaddy), then set MAIL_FROM="Cozio <noreply@karanrajbhar.in>".
// Full steps are in README.md ("Email OTP / Resend setup").

const DEFAULT_RESEND_FROM = "Cozio <onboarding@resend.dev>";

function mailConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY ||
      (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  );
}

function resolveFrom() {
  return (process.env.MAIL_FROM || "").trim() || DEFAULT_RESEND_FROM;
}

function isDefaultResendSender(from) {
  return /onboarding@resend\.dev/i.test(String(from || ""));
}

let warnedDefaultSender = false;
function warnIfDefaultResendSender(from) {
  if (warnedDefaultSender || !isDefaultResendSender(from)) return;
  warnedDefaultSender = true;
  console.warn(
    [
      "==============================================================",
      "WARNING: Resend is using the default sender onboarding@resend.dev",
      "(MAIL_FROM is unset or still the Resend test sender).",
      "Resend will ONLY deliver to the Resend account owner's email;",
      "OTP codes to every other user will FAIL (domain_not_verified).",
      "Verify karanrajbhar.in in Resend and set",
      'MAIL_FROM="Cozio <noreply@karanrajbhar.in>" to fix delivery.',
      "See README.md: Email OTP / Resend setup.",
      "==============================================================",
    ].join("\n")
  );
}

// Map a Resend API error (HTTP status + parsed JSON body) to a stable reason
// code callers/tests can rely on. Resend error bodies look like:
//   { "statusCode": 403, "name": "validation_error", "message": "..." }
function resendReason(status, body) {
  const name = String((body && body.name) || "");
  const message = String((body && body.message) || "");
  const haystack = `${name} ${message}`.toLowerCase();
  if (
    (status === 403 || status === 422) &&
    /domain|from|verif|testing emails|own email|resend\.com\/domains/.test(haystack)
  ) {
    return "domain_not_verified";
  }
  if (status === 401 || /api key|unauthorized|invalid.*key/.test(haystack)) {
    return "invalid_api_key";
  }
  if (status === 429 || /rate limit|too many/.test(haystack)) return "rate_limited";
  if (status === 422 || name === "validation_error") return "validation_error";
  return `http_${status}`;
}

async function sendViaResend({ to, subject, text, html }) {
  const from = resolveFrom();
  warnIfDefaultResendSender(from);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });
  if (!r.ok) {
    let body = null;
    try {
      body = await r.json();
    } catch (e) {
      try {
        body = { message: await r.text() };
      } catch (e2) {
        body = null;
      }
    }
    const reason = resendReason(r.status, body);
    // Server-side log only: Resend's message can contain the account owner's
    // email, so it is never returned to callers or shown to users.
    console.error(
      `Resend mail failed: status=${r.status} reason=${reason}` +
        (body && body.message ? ` message=${body.message}` : "")
    );
    return { delivered: false, provider: "resend", reason, status: r.status };
  }
  return { delivered: true, provider: "resend" };
}

async function sendViaSmtp({ to, subject, text, html }) {
  const nodemailer = require("nodemailer");
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true" || Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transporter.sendMail({
    from: (process.env.MAIL_FROM || "").trim() || process.env.SMTP_USER,
    to,
    subject,
    text,
    html,
  });
  return { delivered: true, provider: "smtp" };
}

async function sendMail({ to, subject, text, html }) {
  try {
    if (process.env.RESEND_API_KEY) {
      return await sendViaResend({ to, subject, text, html });
    }
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      return await sendViaSmtp({ to, subject, text, html });
    }
  } catch (e) {
    const reason =
      e && (e.code === "EAUTH" || /auth/i.test(String(e.message || "")))
        ? "smtp_auth_failed"
        : "send_error";
    console.error("mail send error:", e.message);
    return { delivered: false, reason };
  }
  console.warn("Mail not configured: set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS");
  return { delivered: false, reason: "not_configured" };
}

module.exports = {
  sendMail,
  mailConfigured,
  resolveFrom,
  isDefaultResendSender,
  resendReason,
  DEFAULT_RESEND_FROM,
};
