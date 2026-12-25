const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync");
const passport = require("passport");
const { saveRedirectUrl } = require("../middlewares");

// Require the user controller
const userController = require("../controllers/users");

// SIGNUP ROUTES
router
  .route("/signup")
  .get(userController.renderSignupForm)
  .post(wrapAsync(userController.signup));

// LOGIN ROUTES
router
  .route("/login")
  .get(userController.renderLoginForm)
  .post(
    saveRedirectUrl,
    passport.authenticate("local", {
      failureRedirect: "/login",
      failureFlash: true,
    }),
    userController.login
  );

// EMAIL OTP VERIFICATION
router.route("/verify-email")
  .get(userController.renderVerifyForm)
  .post(wrapAsync(userController.verifyEmail));
router.post("/verify-email/resend", wrapAsync(userController.resendOtp));

// PASSWORD RESET VIA EMAIL OTP
router.route("/forgot-password")
  .get(userController.renderForgotForm)
  .post(wrapAsync(userController.forgotPassword));
router.route("/reset-password")
  .get(userController.renderResetForm)
  .post(wrapAsync(userController.resetPassword));

// GOOGLE SIGN-IN
router.get("/auth/google", userController.googleStart);
router.get("/auth/google/callback", wrapAsync(userController.googleCallback));

// LOGOUT ROUTE
router.get("/logout", userController.logout);

module.exports = router;
