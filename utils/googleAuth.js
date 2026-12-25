"use strict";
/**
 * "Continue with Google" — OAuth 2.0 authorization-code flow, server-side.
 *
 * Security properties:
 *  - `state` CSRF token + `nonce`, both random, stored in the session,
 *    single-use, 10-minute expiry.
 *  - PKCE (S256) code challenge/verifier.
 *  - The returned `id_token` is verified locally: RS256 signature against
 *    Google's published JWKS (https://www.googleapis.com/oauth2/v3/certs),
 *    plus `iss`, `aud`, `exp` and `nonce` claim checks. We never trust an
 *    unverified token or a plain userinfo response on its own.
 *  - Only Google accounts with a verified email may sign in. An unverified
 *    Google email is rejected (the user can still use email + password /
 *    OTP signup), because account linking is keyed on the email address and
 *    linking to an unverified address would allow account takeover.
 *
 * Account linking (see findOrCreateGoogleUser):
 *  - Same Google `sub` already linked  -> that account.
 *  - Same email already registered     -> link Google to that account,
 *    mark the email verified, keep its role/password untouched.
 *  - New email                         -> create a guest account with the
 *    Google name/avatar and a generated unique username. No password is
 *    set; the user can set one later via the email-OTP password reset.
 *
 * Configuration (all optional — without them the Google button is hidden
 * and email OTP auth works exactly as before):
 *  - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *  - GOOGLE_REDIRECT_URI (optional; defaults to
 *    <APP_BASE_URL|BASE_URL|request origin>/auth/google/callback)
 */
const crypto = require("crypto");

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const VALID_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const OAUTH_TTL_MS = 10 * 60 * 1000;

function googleConfig(env = process.env) {
  const clientId = String(env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(env.GOOGLE_CLIENT_SECRET || "").trim();
  return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) };
}

function googleConfigured(env = process.env) {
  return googleConfig(env).configured;
}

/** Redirect URI: explicit env wins, then base-url env, then request origin. */
function redirectUriFor(req, env = process.env) {
  const explicit = String(env.GOOGLE_REDIRECT_URI || "").trim();
  if (explicit) return explicit;
  const base = String(env.APP_BASE_URL || env.BASE_URL || "").trim().replace(/\/+$/, "");
  if (base) return `${base}/auth/google/callback`;
  const proto = (req && (req.protocol || (req.headers && req.headers["x-forwarded-proto"]))) || "https";
  const host = req && typeof req.get === "function" ? req.get("host") : req && req.headers && req.headers.host;
  return `${String(proto).split(",")[0].trim()}://${host}/auth/google/callback`;
}

const base64url = (buf) => Buffer.from(buf).toString("base64url");
const randomToken = (bytes = 32) => base64url(crypto.randomBytes(bytes));

function createPkcePair() {
  const codeVerifier = randomToken(48); // 64 chars, within the 43-128 range
  const codeChallenge = base64url(crypto.createHash("sha256").update(codeVerifier).digest());
  return { codeVerifier, codeChallenge };
}

function buildAuthUrl({ clientId, redirectUri, state, nonce, codeChallenge }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    access_type: "online",
    prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

async function exchangeCode({ code, codeVerifier, redirectUri, clientId, clientSecret, fetchImpl = fetch }) {
  const res = await fetchImpl(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: codeVerifier,
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id_token) {
    throw new Error(`Google token exchange failed (${res.status})`);
  }
  return data;
}

// JWKS cache (Google rotates keys; honour Cache-Control max-age, cap 6h).
let jwksCache = { keys: null, expiresAt: 0 };
async function fetchJwks(fetchImpl = fetch) {
  if (jwksCache.keys && Date.now() < jwksCache.expiresAt) return jwksCache.keys;
  const res = await fetchImpl(JWKS_URL);
  if (!res.ok) throw new Error(`Google JWKS fetch failed (${res.status})`);
  const data = await res.json();
  const maxAge = /max-age=(\d+)/.exec((res.headers && res.headers.get && res.headers.get("cache-control")) || "");
  const ttlMs = Math.min(maxAge ? Number(maxAge[1]) * 1000 : 3600 * 1000, 6 * 3600 * 1000);
  jwksCache = { keys: data.keys || [], expiresAt: Date.now() + ttlMs };
  return jwksCache.keys;
}

/**
 * Verify a Google id_token: RS256 signature via JWKS + iss/aud/exp/nonce.
 * `jwks` may be injected in tests; otherwise fetched (and cached).
 * Returns the claims object; throws on any failure.
 */
async function verifyIdToken(idToken, { clientId, nonce, fetchImpl = fetch, jwks } = {}) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) throw new Error("Malformed id_token");
  const [headerB64, payloadB64, signatureB64] = parts;
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    throw new Error("Malformed id_token");
  }
  if (header.alg !== "RS256") throw new Error(`Unexpected id_token alg: ${header.alg}`);

  let keys = jwks || (await fetchJwks(fetchImpl));
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk && !jwks) {
    // Key rotation: force one JWKS refresh and retry the lookup.
    jwksCache = { keys: null, expiresAt: 0 };
    keys = await fetchJwks(fetchImpl);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error("Unknown id_token signing key");

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const valid = crypto.verify(
    "sha256",
    Buffer.from(`${headerB64}.${payloadB64}`),
    { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(signatureB64, "base64url")
  );
  if (!valid) throw new Error("id_token signature verification failed");

  if (!VALID_ISSUERS.has(claims.iss)) throw new Error("Unexpected id_token issuer");
  if (claims.aud !== clientId) throw new Error("id_token audience mismatch");
  if (!claims.exp || claims.exp * 1000 <= Date.now()) throw new Error("id_token expired");
  if (nonce !== undefined && claims.nonce !== nonce) throw new Error("id_token nonce mismatch");
  if (!claims.sub) throw new Error("id_token missing subject");
  return claims;
}

/** Generate a unique username from the email local part (a, a1, a2, ...). */
async function generateUsername(User, email) {
  let base = String(email || "").split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "");
  if (!base) base = "cozio_user";
  if (/^\d/.test(base)) base = `u_${base}`;
  base = base.slice(0, 24);
  let candidate = base;
  for (let i = 1; await User.findOne({ username: candidate }); i += 1) {
    candidate = `${base}${i}`;
    if (i > 1000) candidate = `${base}_${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  }
  return candidate;
}

/**
 * Resolve a verified Google profile to a Cozio account.
 * Returns { user, created, linked } or throws with err.code set for
 * user-facing rejection reasons ("unverified_email", "google_id_conflict",
 * "suspended").
 */
async function findOrCreateGoogleUser(User, profile) {
  const googleId = String(profile.sub || "");
  const email = String(profile.email || "").trim().toLowerCase();
  if (!googleId || !email) {
    const err = new Error("Google did not return an email address for this account.");
    err.code = "missing_email";
    throw err;
  }
  if (profile.email_verified !== true) {
    const err = new Error(
      "Your Google account email is not verified, so we cannot sign you in with Google. " +
      "Please verify it with Google, or sign up with email and password instead."
    );
    err.code = "unverified_email";
    throw err;
  }

  let user = await User.findOne({ googleId });
  let created = false;
  let linked = false;

  if (!user) {
    user = await User.findOne({ email });
    if (user) {
      if (user.googleId && user.googleId !== googleId) {
        const err = new Error("This email is already linked to a different Google account. Please log in with your password.");
        err.code = "google_id_conflict";
        throw err;
      }
      user.googleId = googleId;
      linked = true;
    }
  }

  if (!user) {
    user = new User({
      username: await generateUsername(User, email),
      email,
      name: profile.name || undefined,
      avatarUrl: profile.picture || undefined,
      googleId,
      role: "guest",
      emailVerified: true,
    });
    created = true;
  } else {
    // Existing account: preserve role/status/password. Google has proven
    // ownership of the email, so mark it verified and clear pending OTPs.
    if (!user.name && profile.name) user.name = profile.name;
    if (!user.avatarUrl && profile.picture) user.avatarUrl = profile.picture;
    user.emailVerified = true;
    user.emailOtpHash = undefined;
    user.emailOtpExpires = undefined;
    user.emailOtpAttempts = 0;
  }

  if (user.status === "suspended") {
    const err = new Error("Your account is suspended. Contact support.");
    err.code = "suspended";
    throw err;
  }

  await user.save();
  return { user, created, linked };
}

function safeRedirectPath(value) {
  const v = String(value || "");
  return v.startsWith("/") && !v.startsWith("//") ? v : null;
}

/**
 * Express handlers for GET /auth/google and GET /auth/google/callback.
 * Dependencies are injected so tests can mock Google + the User model.
 */
function createGoogleHandlers({ User, env = process.env, fetchImpl = fetch } = {}) {
  function start(req, res) {
    const { clientId, configured } = googleConfig(env);
    if (!configured) {
      req.flash("error", "Google sign-in is not available yet. Please log in with your email and password.");
      return res.redirect("/login");
    }
    const next = safeRedirectPath(req.query && req.query.next);
    if (next) req.session.redirectUrl = next;
    const state = randomToken();
    const nonce = randomToken();
    const { codeVerifier, codeChallenge } = createPkcePair();
    req.session.googleOAuth = { state, nonce, codeVerifier, expiresAt: Date.now() + OAUTH_TTL_MS };
    const url = buildAuthUrl({
      clientId,
      redirectUri: redirectUriFor(req, env),
      state,
      nonce,
      codeChallenge,
    });
    return res.redirect(url);
  }

  async function callback(req, res, next) {
    const fail = (message) => {
      req.flash("error", message);
      return res.redirect("/login");
    };
    try {
      const { clientId, clientSecret, configured } = googleConfig(env);
      if (!configured) return fail("Google sign-in is not available yet. Please log in with your email and password.");
      if (req.query && req.query.error) return fail("Google sign-in was cancelled. Please try again or log in with your email.");

      const pending = req.session.googleOAuth;
      delete req.session.googleOAuth; // single-use, whatever happens next
      if (!pending || pending.expiresAt < Date.now()) {
        return fail("Your Google sign-in session expired. Please try again.");
      }
      if (!timingSafeEqualStr(req.query && req.query.state, pending.state)) {
        return fail("Google sign-in could not be verified. Please try again.");
      }
      const code = req.query && req.query.code;
      if (!code) return fail("Google sign-in did not complete. Please try again.");

      const tokens = await exchangeCode({
        code,
        codeVerifier: pending.codeVerifier,
        redirectUri: redirectUriFor(req, env),
        clientId,
        clientSecret,
        fetchImpl,
      });
      const claims = await verifyIdToken(tokens.id_token, { clientId, nonce: pending.nonce, fetchImpl });

      const { user, created } = await findOrCreateGoogleUser(User, claims);

      const redirectUrl = safeRedirectPath(req.session.redirectUrl) || "/listings";
      delete req.session.redirectUrl;
      // Same session issuance as the email-OTP / password login (passport).
      return req.login(user, (err) => {
        if (err) return next(err);
        req.flash("success", created ? "Welcome to Cozio!" : "Welcome back to Cozio!");
        return res.redirect(redirectUrl);
      });
    } catch (err) {
      if (err && err.code) return fail(err.message); // known, user-facing
      console.error("Google sign-in failed:", err && err.message);
      return fail("Google sign-in failed. Please try again or log in with your email.");
    }
  }

  return { start, callback };
}

module.exports = {
  googleConfig,
  googleConfigured,
  redirectUriFor,
  createPkcePair,
  buildAuthUrl,
  exchangeCode,
  verifyIdToken,
  generateUsername,
  findOrCreateGoogleUser,
  createGoogleHandlers,
  safeRedirectPath,
};
