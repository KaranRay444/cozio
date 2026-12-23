// Email sending with free-tier friendly providers.
// Priority: Resend (RESEND_API_KEY) -> SMTP (SMTP_HOST/SMTP_USER/SMTP_PASS,
// works with Brevo free SMTP, Gmail app password, etc.) -> not configured.
// Never throws; returns { delivered, provider?, reason? }.
function mailConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY ||
      (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  );
}

async function sendMail({ to, subject, text, html }) {
  const from = process.env.MAIL_FROM || "Cozio <onboarding@resend.dev>";
  try {
    if (process.env.RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
      });
      if (!r.ok) {
        console.error("Resend mail failed:", r.status);
        return { delivered: false, provider: "resend", reason: `http_${r.status}` };
      }
      return { delivered: true, provider: "resend" };
    }
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      const nodemailer = require("nodemailer");
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true" || Number(process.env.SMTP_PORT) === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transporter.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to,
        subject,
        text,
        html,
      });
      return { delivered: true, provider: "smtp" };
    }
  } catch (e) {
    console.error("mail send error:", e.message);
    return { delivered: false, reason: "send_error" };
  }
  console.warn("Mail not configured: set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS");
  return { delivered: false, reason: "not_configured" };
}

module.exports = { sendMail, mailConfigured };
