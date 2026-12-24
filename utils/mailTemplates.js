// Professional transactional email templates for Cozio.
// Inline styles only, no external images/fonts, so the mail renders the same
// in every client and never triggers "load remote images" prompts.

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const COPY = {
  verify: {
    subject: "Your Cozio verification code",
    heading: "Verify your email",
    intro:
      "Welcome to Cozio! Use the code below to verify your email address and finish creating your account.",
    ignore:
      "If you did not sign up for Cozio, you can safely ignore this email — no account will be activated without this code.",
  },
  reset: {
    subject: "Reset your Cozio password",
    heading: "Reset your password",
    intro:
      "We received a request to reset your Cozio password. Use the code below to choose a new one.",
    ignore:
      "If you did not request a password reset, you can safely ignore this email — your password will not change.",
  },
};

/**
 * Build an OTP email.
 * @param {{code: string, purpose?: "verify"|"reset", expiryMinutes?: number}} opts
 * @returns {{subject: string, text: string, html: string}}
 */
function otpEmail({ code, purpose = "verify", expiryMinutes = 10 } = {}) {
  const copy = COPY[purpose] || COPY.verify;
  const safeCode = escapeHtml(code);
  const expiry = Number(expiryMinutes) > 0 ? Number(expiryMinutes) : 10;

  const text = [
    copy.heading,
    "",
    copy.intro,
    "",
    `Your code: ${code}`,
    "",
    `This code expires in ${expiry} minutes. Do not share it with anyone — Cozio will never ask you for it.`,
    "",
    copy.ignore,
    "",
    "— Team Cozio",
    "Vacation rentals, homes and stays",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f7f7f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f7f7;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#ffffff;border:1px solid #ebebeb;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 36px 0 36px;">
              <span style="font-size:26px;font-weight:800;letter-spacing:-0.5px;color:#e61e4d;">Cozio</span>
              <span style="display:block;margin-top:2px;font-size:12px;color:#717171;">Vacation rentals, homes and stays</span>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 36px 0 36px;">
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#222222;">${copy.heading}</h1>
              <p style="margin:12px 0 0 0;font-size:15px;line-height:1.6;color:#484848;">${copy.intro}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 36px 0 36px;" align="center">
              <div style="display:inline-block;background-color:#fff5f7;border:1px solid #ffd6de;border-radius:12px;padding:16px 32px;">
                <span style="font-size:34px;font-weight:800;letter-spacing:8px;color:#222222;">${safeCode}</span>
              </div>
              <p style="margin:14px 0 0 0;font-size:13px;color:#717171;">This code expires in <strong style="color:#484848;">${expiry} minutes</strong>.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 36px 0 36px;">
              <p style="margin:0;font-size:13px;line-height:1.6;color:#717171;">Do not share this code with anyone. Cozio will never ask you for it by phone, chat or email.</p>
              <p style="margin:10px 0 0 0;font-size:13px;line-height:1.6;color:#717171;">${copy.ignore}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px 32px 36px;">
              <hr style="border:none;border-top:1px solid #ebebeb;margin:0 0 16px 0;">
              <p style="margin:0;font-size:12px;line-height:1.6;color:#9a9a9a;">— Team Cozio<br>This is an automated email, please do not reply.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: copy.subject, text, html };
}

module.exports = { otpEmail, escapeHtml };
