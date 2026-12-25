"use strict";
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const {
  googleConfigured, redirectUriFor, createPkcePair, buildAuthUrl,
  verifyIdToken, findOrCreateGoogleUser, createGoogleHandlers,
} = require("../utils/googleAuth");

// --- Fake User model (in-memory stand-in for the Mongoose model) ---
function makeFakeUser(seed = []) {
  const store = seed.map((u) => Object.assign(new FakeUser(u), u));
  function FakeUser(fields = {}) { Object.assign(this, fields); }
  FakeUser.store = store;
  FakeUser.findOne = async (query) => {
    const [key, value] = Object.entries(query)[0];
    return store.find((u) => u[key] === value) || null;
  };
  FakeUser.prototype.save = async function () {
    if (!store.includes(this)) store.push(this);
    return this;
  };
  return FakeUser;
}

// --- Fake Google: real RSA keypair, JWKS + signed id_tokens, mocked fetch ---
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key-1", alg: "RS256", use: "sig" };
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");

function signIdToken(claims, { kid = "test-key-1", key = privateKey } = {}) {
  const header = b64({ alg: "RS256", typ: "JWT", kid });
  const payload = b64(claims);
  const signature = crypto.sign("sha256", Buffer.from(`${header}.${payload}`), {
    key, padding: crypto.constants.RSA_PKCS1_PADDING,
  }).toString("base64url");
  return `${header}.${payload}.${signature}`;
}

const CLIENT_ID = "test-client-id.apps.googleusercontent.com";
function validClaims(overrides = {}) {
  return {
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "google-sub-123",
    email: "new.user@example.com",
    email_verified: true,
    name: "New User",
    picture: "https://example.com/avatar.png",
    nonce: "the-nonce",
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides,
  };
}

// Mocked Google endpoints: token exchange returns a signed id_token whose
// claims the test controls via `claimsRef.current`; JWKS returns our key.
function mockGoogleFetch(claimsRef) {
  return async (url, options = {}) => {
    if (String(url).includes("oauth2.googleapis.com/token")) {
      const body = new URLSearchParams(options.body);
      assert.equal(body.get("grant_type"), "authorization_code");
      assert.ok(body.get("code_verifier"), "PKCE verifier sent to token endpoint");
      return {
        ok: true, status: 200,
        json: async () => ({ id_token: signIdToken(claimsRef.current), access_token: "x" }),
        headers: { get: () => null },
      };
    }
    if (String(url).includes("oauth2/v3/certs")) {
      return {
        ok: true, status: 200,
        json: async () => ({ keys: [jwk] }),
        headers: { get: () => "max-age=3600" },
      };
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  };
}

const CONFIGURED_ENV = { GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "test-secret" };

function mockReqRes({ session = {}, query = {} } = {}) {
  const req = {
    session, query, protocol: "https", headers: { host: "cozio.example" },
    get: (h) => (h === "host" ? "cozio.example" : undefined),
    flashes: [],
    flash(type, msg) { this.flashes.push({ type, msg }); },
    login(user, cb) { this.loggedInUser = user; cb(null); },
  };
  const res = {
    redirectedTo: null,
    redirect(url) { this.redirectedTo = url; return this; },
  };
  return { req, res };
}

test("unconfigured: googleConfigured false, start redirects to /login with explanation", async () => {
  assert.equal(googleConfigured({}), false);
  assert.equal(googleConfigured({ GOOGLE_CLIENT_ID: "x" }), false);
  assert.equal(googleConfigured(CONFIGURED_ENV), true);
  const handlers = createGoogleHandlers({ User: makeFakeUser(), env: {} });
  const { req, res } = mockReqRes();
  handlers.start(req, res);
  assert.equal(res.redirectedTo, "/login");
  assert.match(req.flashes[0].msg, /not available yet/);
  const cb = mockReqRes();
  await handlers.callback(cb.req, cb.res, () => {});
  assert.equal(cb.res.redirectedTo, "/login");
});

test("configured: start redirects to Google with state, nonce and PKCE S256", () => {
  const handlers = createGoogleHandlers({ User: makeFakeUser(), env: CONFIGURED_ENV });
  const { req, res } = mockReqRes();
  handlers.start(req, res);
  const url = new URL(res.redirectedTo);
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), CLIENT_ID);
  assert.equal(url.searchParams.get("redirect_uri"), "https://cozio.example/auth/google/callback");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.ok(url.searchParams.get("state").length >= 32);
  assert.ok(url.searchParams.get("nonce").length >= 32);
  assert.equal(req.session.googleOAuth.state, url.searchParams.get("state"));
  // PKCE challenge is the SHA-256 of the stored verifier
  const expected = crypto.createHash("sha256").update(req.session.googleOAuth.codeVerifier).digest("base64url");
  assert.equal(url.searchParams.get("code_challenge"), expected);
});

test("redirectUriFor: env override wins, then base URL, then request origin", () => {
  const req = { protocol: "https", get: () => "cozio.karanrajbhar.in", headers: {} };
  assert.equal(redirectUriFor(req, { GOOGLE_REDIRECT_URI: "https://x.example/cb" }), "https://x.example/cb");
  assert.equal(redirectUriFor(req, { APP_BASE_URL: "https://cozio.karanrajbhar.in/" }),
    "https://cozio.karanrajbhar.in/auth/google/callback");
  assert.equal(redirectUriFor(req, {}), "https://cozio.karanrajbhar.in/auth/google/callback");
});

test("verifyIdToken accepts a valid token and rejects bad aud/nonce/exp/signature/iss", async () => {
  const good = signIdToken(validClaims());
  const claims = await verifyIdToken(good, { clientId: CLIENT_ID, nonce: "the-nonce", jwks: [jwk] });
  assert.equal(claims.email, "new.user@example.com");

  await assert.rejects(verifyIdToken(signIdToken(validClaims({ aud: "other" })),
    { clientId: CLIENT_ID, nonce: "the-nonce", jwks: [jwk] }), /audience/);
  await assert.rejects(verifyIdToken(good, { clientId: CLIENT_ID, nonce: "wrong", jwks: [jwk] }), /nonce/);
  await assert.rejects(verifyIdToken(signIdToken(validClaims({ exp: Math.floor(Date.now() / 1000) - 10 })),
    { clientId: CLIENT_ID, nonce: "the-nonce", jwks: [jwk] }), /expired/);
  await assert.rejects(verifyIdToken(signIdToken(validClaims({ iss: "https://evil.example" })),
    { clientId: CLIENT_ID, nonce: "the-nonce", jwks: [jwk] }), /issuer/);
  const otherKey = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  await assert.rejects(verifyIdToken(signIdToken(validClaims(), { key: otherKey }),
    { clientId: CLIENT_ID, nonce: "the-nonce", jwks: [jwk] }), /signature/);
  await assert.rejects(verifyIdToken("not.a.jwt", { clientId: CLIENT_ID, jwks: [jwk] }), /Malformed|signing key|signature/);
});

test("new Google user: guest account created with name/avatar, verified, unique username", async () => {
  const User = makeFakeUser([{ username: "new_user", email: "someone@example.com", role: "guest" }]);
  const { user, created } = await findOrCreateGoogleUser(User, validClaims());
  assert.equal(created, true);
  assert.equal(user.email, "new.user@example.com");
  assert.equal(user.role, "guest");
  assert.equal(user.emailVerified, true);
  assert.equal(user.googleId, "google-sub-123");
  assert.equal(user.name, "New User");
  assert.equal(user.avatarUrl, "https://example.com/avatar.png");
  assert.equal(user.username, "new_user1"); // collision with existing username avoided
  assert.equal(User.store.length, 2);
});

test("existing email links to the same account: role/password preserved, no duplicate", async () => {
  const User = makeFakeUser([{
    username: "hosty", email: "new.user@example.com", role: "host",
    emailVerified: false, emailOtpHash: "pending", hash: "pw-hash", salt: "pw-salt",
  }]);
  const { user, created, linked } = await findOrCreateGoogleUser(User, validClaims());
  assert.equal(created, false);
  assert.equal(linked, true);
  assert.equal(User.store.length, 1); // never a duplicate account for one email
  assert.equal(user.username, "hosty");
  assert.equal(user.role, "host"); // host role preserved
  assert.equal(user.hash, "pw-hash"); // password untouched
  assert.equal(user.googleId, "google-sub-123");
  assert.equal(user.emailVerified, true); // Google proved email ownership
  assert.equal(user.emailOtpHash, undefined);

  // Second Google sign-in resolves by googleId to the same account.
  const again = await findOrCreateGoogleUser(User, validClaims());
  assert.equal(again.user, user);
  assert.equal(User.store.length, 1);
});

test("unverified Google email is rejected; different Google id for same email is rejected", async () => {
  const User = makeFakeUser([{ username: "a", email: "new.user@example.com", googleId: "other-sub", role: "guest" }]);
  await assert.rejects(findOrCreateGoogleUser(User, validClaims({ email_verified: false })),
    (err) => err.code === "unverified_email");
  await assert.rejects(findOrCreateGoogleUser(User, validClaims()),
    (err) => err.code === "google_id_conflict");
  assert.equal(User.store.length, 1);
});

test("callback: state mismatch is rejected before any token exchange", async () => {
  let fetchCalled = false;
  const handlers = createGoogleHandlers({
    User: makeFakeUser(), env: CONFIGURED_ENV,
    fetchImpl: async () => { fetchCalled = true; throw new Error("must not be called"); },
  });
  const { req, res } = mockReqRes({
    session: { googleOAuth: { state: "real-state", nonce: "n", codeVerifier: "v", expiresAt: Date.now() + 60000 } },
    query: { state: "forged-state", code: "abc" },
  });
  await handlers.callback(req, res, () => {});
  assert.equal(res.redirectedTo, "/login");
  assert.match(req.flashes[0].msg, /could not be verified/);
  assert.equal(fetchCalled, false);
  assert.equal(req.session.googleOAuth, undefined); // single-use
});

test("callback end-to-end (mocked Google): new user created and logged in", async () => {
  const User = makeFakeUser();
  const claimsRef = { current: validClaims({ nonce: "the-nonce" }) };
  const handlers = createGoogleHandlers({ User, env: CONFIGURED_ENV, fetchImpl: mockGoogleFetch(claimsRef) });
  const { req, res } = mockReqRes({
    session: { googleOAuth: { state: "s1", nonce: "the-nonce", codeVerifier: "v1", expiresAt: Date.now() + 60000 } },
    query: { state: "s1", code: "auth-code" },
  });
  await handlers.callback(req, res, (err) => { throw err; });
  assert.equal(res.redirectedTo, "/listings");
  assert.equal(req.loggedInUser.email, "new.user@example.com");
  assert.equal(User.store.length, 1);
});

test("callback: unverified Google email gets a clear rejection, no account, no login", async () => {
  const User = makeFakeUser();
  const claimsRef = { current: validClaims({ nonce: "the-nonce", email_verified: false }) };
  const handlers = createGoogleHandlers({ User, env: CONFIGURED_ENV, fetchImpl: mockGoogleFetch(claimsRef) });
  const { req, res } = mockReqRes({
    session: { googleOAuth: { state: "s1", nonce: "the-nonce", codeVerifier: "v1", expiresAt: Date.now() + 60000 } },
    query: { state: "s1", code: "auth-code" },
  });
  await handlers.callback(req, res, () => {});
  assert.equal(res.redirectedTo, "/login");
  assert.match(req.flashes[0].msg, /not verified/);
  assert.equal(req.loggedInUser, undefined);
  assert.equal(User.store.length, 0);
});

test("auth URL builder + PKCE pair shape", () => {
  const { codeVerifier, codeChallenge } = createPkcePair();
  assert.ok(codeVerifier.length >= 43 && codeVerifier.length <= 128);
  const url = buildAuthUrl({ clientId: "id", redirectUri: "https://x/cb", state: "s", nonce: "n", codeChallenge });
  assert.match(url, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
});
