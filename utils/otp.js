const crypto = require("crypto");

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds between resends
const MAX_ATTEMPTS = 5;
const MAX_RESENDS_PER_HOUR = 5;

function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

// Store only a salted hash, never the plain code.
function hashOtp(code, email) {
  const pepper = process.env.SECRET || "cozio-otp";
  return crypto
    .createHash("sha256")
    .update(`${pepper}:${String(email || "").toLowerCase()}:${code}`)
    .digest("hex");
}

function verifyOtpHash(code, email, storedHash) {
  if (!code || !storedHash) return false;
  const a = Buffer.from(hashOtp(String(code).trim(), email));
  const b = Buffer.from(String(storedHash));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isExpired(expiresAt, now = Date.now()) {
  return !expiresAt || new Date(expiresAt).getTime() <= now;
}

function cooldownLeftMs(lastSentAt, now = Date.now()) {
  if (!lastSentAt) return 0;
  return Math.max(0, RESEND_COOLDOWN_MS - (now - new Date(lastSentAt).getTime()));
}

module.exports = {
  OTP_TTL_MS,
  RESEND_COOLDOWN_MS,
  MAX_ATTEMPTS,
  MAX_RESENDS_PER_HOUR,
  generateOtp,
  hashOtp,
  verifyOtpHash,
  isExpired,
  cooldownLeftMs,
};
