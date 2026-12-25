const User = require("../models/user");
const { createGoogleHandlers } = require("../utils/googleAuth");
const { sendMail, mailConfigured } = require("../utils/mail");
const { otpEmail } = require("../utils/mailTemplates");
const {
  OTP_TTL_MS, MAX_ATTEMPTS, MAX_RESENDS_PER_HOUR,
  generateOtp, hashOtp, verifyOtpHash, isExpired, cooldownLeftMs,
} = require("../utils/otp");

async function issueEmailOtp(user) {
  const code = generateOtp();
  user.emailOtpHash = hashOtp(code, user.email);
  user.emailOtpExpires = new Date(Date.now() + OTP_TTL_MS);
  user.emailOtpAttempts = 0;
  user.emailOtpLastSentAt = new Date();
  await user.save();
  const mail = otpEmail({ code, purpose: "verify", expiryMinutes: OTP_TTL_MS / 60000 });
  return sendMail({ to: user.email, ...mail });
}

module.exports.renderSignupForm = (req, res) => { res.render("users/signup"); };

module.exports.signup = async (req, res, next) => {
  try {
    const { username, email, password, role } = req.body;
    const cleanEmail = String(email || "").trim().toLowerCase();
    const existing = await User.findOne({ email: cleanEmail });
    if (existing) {
      req.flash("error", "An account with this email already exists. Please log in.");
      return res.redirect("/login");
    }
    const user = new User({ username, email: cleanEmail, role: role === "host" ? "host" : "guest", emailVerified: false });
    const registeredUser = await User.register(user, password);
    if (!mailConfigured()) {
      // No mail provider yet: do not lock new users out of the live site.
      // Once RESEND_API_KEY or SMTP_* env vars are set, OTP is enforced.
      registeredUser.emailVerified = true;
      await registeredUser.save();
      console.warn("Signup without OTP: mail provider not configured");
      return req.login(registeredUser, (err) => {
        if (err) return next(err);
        req.flash("success", "Welcome to Cozio!");
        res.redirect("/listings");
      });
    }
    const sent = await issueEmailOtp(registeredUser);
    req.session.pendingVerifyEmail = cleanEmail;
    req.flash(sent.delivered ? "success" : "error",
      sent.delivered ? "We sent a 6-digit verification code to your email."
                     : "Account created, but the verification email could not be sent. Please check your email address and use Resend code below.");
    res.redirect("/verify-email");
  } catch (err) {
    req.flash("error", err.message);
    res.redirect("/signup");
  }
};

module.exports.renderVerifyForm = (req, res) => {
  res.render("users/verify", { email: req.session.pendingVerifyEmail || req.query.email || "" });
};

module.exports.verifyEmail = async (req, res, next) => {
  try {
    const email = String(req.body.email || req.session.pendingVerifyEmail || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    const user = await User.findOne({ email });
    if (!user) { req.flash("error", "No account found for this email."); return res.redirect("/signup"); }
    if (user.emailVerified) { req.flash("success", "Email already verified. Please log in."); return res.redirect("/login"); }
    if (isExpired(user.emailOtpExpires)) { req.flash("error", "Code expired. Please resend a new code."); return res.redirect("/verify-email"); }
    if ((user.emailOtpAttempts || 0) >= MAX_ATTEMPTS) { req.flash("error", "Too many wrong attempts. Please resend a new code."); return res.redirect("/verify-email"); }
    if (!verifyOtpHash(code, email, user.emailOtpHash)) {
      user.emailOtpAttempts = (user.emailOtpAttempts || 0) + 1;
      await user.save();
      req.flash("error", `Incorrect code. ${MAX_ATTEMPTS - user.emailOtpAttempts} attempts left.`);
      return res.redirect("/verify-email");
    }
    user.emailVerified = true;
    user.emailOtpHash = undefined;
    user.emailOtpExpires = undefined;
    user.emailOtpAttempts = 0;
    await user.save();
    delete req.session.pendingVerifyEmail;
    req.login(user, (err) => {
      if (err) return next(err);
      req.flash("success", "Email verified. Welcome to Cozio!");
      res.redirect("/listings");
    });
  } catch (err) { req.flash("error", err.message); res.redirect("/verify-email"); }
};

module.exports.resendOtp = async (req, res) => {
  try {
    const email = String(req.body.email || req.session.pendingVerifyEmail || "").trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user || user.emailVerified) { req.flash("error", "Nothing to verify for this email."); return res.redirect("/login"); }
    const wait = cooldownLeftMs(user.emailOtpLastSentAt);
    if (wait > 0) { req.flash("error", `Please wait ${Math.ceil(wait / 1000)} seconds before resending.`); return res.redirect("/verify-email"); }
    const hourAgo = Date.now() - 60 * 60 * 1000;
    user.emailOtpResends = (user.emailOtpResends || []).filter((d) => new Date(d).getTime() > hourAgo);
    if (user.emailOtpResends.length >= MAX_RESENDS_PER_HOUR) { req.flash("error", "Too many codes requested. Try again after an hour."); return res.redirect("/verify-email"); }
    user.emailOtpResends.push(new Date());
    const sent = await issueEmailOtp(user);
    req.session.pendingVerifyEmail = email;
    req.flash(sent.delivered ? "success" : "error",
      sent.delivered ? "A new verification code was sent to your email."
                     : "The verification email could not be sent. Please check your email address and try Resend code again in a minute.");
    res.redirect("/verify-email");
  } catch (err) { req.flash("error", err.message); res.redirect("/verify-email"); }
};

module.exports.renderLoginForm = (req, res) => { res.render("users/login.ejs"); };

module.exports.login = async (req, res, next) => {
  if (req.user && req.user.emailVerified === false) {
    const email = req.user.email;
    return req.logout((err) => {
      if (err) return next(err);
      req.session.pendingVerifyEmail = email;
      req.flash("error", "Please verify your email first. Enter the code we sent you, or resend it.");
      res.redirect("/verify-email");
    });
  }
  req.flash("success", "Welcome back to Cozio!");
  res.redirect(res.locals.redirectUrl || "/listings");
};

module.exports.logout = (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.flash("success", "Logged you out!");
    res.redirect("/listings");
  });
};

module.exports.renderForgotForm = (req, res) => res.render("users/forgot");

module.exports.forgotPassword = async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  req.session.resetEmail = email;
  if (!mailConfigured()) {
    req.flash("error", "Password reset email could not be sent right now. Please try again later.");
    return res.redirect("/forgot-password");
  }
  try {
    const user = await User.findOne({ email });
    if (user && cooldownLeftMs(user.resetOtpLastSentAt) === 0) {
      const code = generateOtp();
      user.resetOtpHash = hashOtp(code, email);
      user.resetOtpExpires = new Date(Date.now() + OTP_TTL_MS);
      user.resetOtpAttempts = 0;
      user.resetOtpLastSentAt = new Date();
      await user.save();
      const mail = otpEmail({ code, purpose: "reset", expiryMinutes: OTP_TTL_MS / 60000 });
      const sent = await sendMail({ to: email, ...mail });
      if (!sent.delivered) {
        // Never claim a code was sent when delivery failed.
        req.flash("error", "The reset email could not be sent. Please check your email address and try again in a minute.");
        return res.redirect("/forgot-password");
      }
    }
  } catch (e) { console.error("forgot", e.message); }
  req.flash("success", "If an account exists for that email, a reset code is on its way.");
  res.redirect("/reset-password");
};

module.exports.renderResetForm = (req, res) => {
  res.render("users/reset", { email: req.session.resetEmail || "" });
};

module.exports.resetPassword = async (req, res) => {
  try {
    const email = String(req.body.email || req.session.resetEmail || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    const password = String(req.body.password || "");
    if (password.length < 6) { req.flash("error", "Password must be at least 6 characters."); return res.redirect("/reset-password"); }
    const user = await User.findOne({ email });
    if (!user || isExpired(user.resetOtpExpires) || (user.resetOtpAttempts || 0) >= MAX_ATTEMPTS || !verifyOtpHash(code, email, user.resetOtpHash)) {
      if (user && !isExpired(user.resetOtpExpires)) { user.resetOtpAttempts = (user.resetOtpAttempts || 0) + 1; await user.save(); }
      req.flash("error", "Invalid or expired reset code.");
      return res.redirect("/reset-password");
    }
    await user.setPassword(password);
    user.resetOtpHash = undefined;
    user.resetOtpExpires = undefined;
    user.resetOtpAttempts = 0;
    if (user.emailVerified === false) user.emailVerified = true;
    await user.save();
    delete req.session.resetEmail;
    req.flash("success", "Password reset. Please log in.");
    res.redirect("/login");
  } catch (err) { req.flash("error", err.message); res.redirect("/reset-password"); }
};

// GOOGLE SIGN-IN (OAuth 2.0 authorization-code flow; see utils/googleAuth.js).
// Inert until GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET are set: the button is
// hidden and these routes redirect to /login with an explanation.
const googleHandlers = createGoogleHandlers({ User });
module.exports.googleStart = googleHandlers.start;
module.exports.googleCallback = googleHandlers.callback;
