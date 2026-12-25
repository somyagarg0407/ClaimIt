const express = require("express");
const router = express.Router();
const {
  registerUser,
  verifyRegistrationOtp,
  resendRegistrationOtp,
  loginUser,
  logoutUser,
  googleAuth,
  googleLoginAuth,
  googleRegisterAuth,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
} = require("../controllers/auth.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const { createRateLimiter, resolveClientIp } = require("../middlewares/rateLimit.middleware");

function ipAndNormalizedEmailKey(req) {
  const ip = resolveClientIp(req);
  const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (rawEmail && rawEmail.length <= 254) {
    return `ip:${ip}:email:${rawEmail}`;
  }
  return `ip:${ip}:email:_missing_`;
}

// 1. Login limits: dual protection (per ip+email brute-force guard, per-IP spray ceiling, and soft cross-IP account ceiling)
const loginAccountLimiter = createRateLimiter({
  windowMs: process.env.LOGIN_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.LOGIN_ACCOUNT_RATE_LIMIT_MAX,
  defaultWindowMs: 15 * 60 * 1000,
  defaultMaxRequests: 10,
  keyGenerator: ipAndNormalizedEmailKey,
  message:
    "Too many login attempts for this account from your network. Please wait a few minutes and try again.",
});

const loginGlobalAccountLimiter = createRateLimiter({
  windowMs: process.env.LOGIN_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.LOGIN_GLOBAL_ACCOUNT_RATE_LIMIT_MAX,
  defaultWindowMs: 15 * 60 * 1000,
  defaultMaxRequests: 30,
  keyGenerator: (req) => {
    const rawEmail =
      typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (rawEmail && rawEmail.length <= 254) {
      return `acct:${rawEmail}`;
    }
    return `ip:${resolveClientIp(req)}`;
  },
  message:
    "Too many login attempts for this account. Please wait a few minutes and try again.",
});

const loginIpLimiter = createRateLimiter({
  windowMs: process.env.LOGIN_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.LOGIN_RATE_LIMIT_MAX,
  defaultWindowMs: 15 * 60 * 1000,
  defaultMaxRequests: 25,
  message:
    "Too many login attempts from this network. Please wait a few minutes and try again.",
});

// 2. Google OAuth limits (stricter for account creation than login)
const googleLoginLimiter = createRateLimiter({
  windowMs: process.env.GOOGLE_AUTH_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.GOOGLE_LOGIN_RATE_LIMIT_MAX,
  defaultWindowMs: 15 * 60 * 1000,
  defaultMaxRequests: 20,
  message:
    "Too many Google sign-in attempts. Please wait a few minutes and try again.",
});

const googleRegisterLimiter = createRateLimiter({
  windowMs: process.env.GOOGLE_AUTH_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.GOOGLE_REGISTER_RATE_LIMIT_MAX,
  defaultWindowMs: 15 * 60 * 1000,
  defaultMaxRequests: 10,
  message:
    "Too many Google registration attempts. Please wait a few minutes and try again.",
});

function googleGenericRateLimiter(req, res, next) {
  const rawMode =
    typeof req.body?.mode === "string" ? req.body.mode.trim().toLowerCase() : "";
  if (rawMode === "login") {
    return googleLoginLimiter(req, res, next);
  }
  return googleRegisterLimiter(req, res, next);
}

// 3. Registration & OTP limits
const registerLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.REGISTER_RATE_LIMIT_MAX || 15,
  message:
    "Too many registration attempts. Please wait a few minutes and try again.",
});

const otpVerifyAccountLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.OTP_VERIFY_ACCOUNT_LIMIT_MAX || 10,
  keyGenerator: ipAndNormalizedEmailKey,
  message:
    "Too many OTP verification attempts for this email. Please wait a few minutes and try again.",
});

const otpVerifyLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.OTP_VERIFY_LIMIT_MAX || 15,
  message:
    "Too many OTP verification attempts. Please wait a few minutes and try again.",
});

const otpResendLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.OTP_RESEND_LIMIT_MAX || 5,
  message:
    "Too many code resend requests. Please wait a few minutes before requesting another code.",
});

// 4. Email verification & Password reset limits
const emailVerifyLimiter = createRateLimiter({
  windowMs: process.env.EMAIL_VERIFY_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.EMAIL_VERIFY_RATE_LIMIT_MAX || 15,
  message:
    "Too many email verification attempts. Please wait a few minutes and try again.",
});

const resendVerificationLimiter = createRateLimiter({
  windowMs: process.env.EMAIL_VERIFY_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.RESEND_VERIFICATION_RATE_LIMIT_MAX || 5,
  message:
    "Too many verification email requests. Please wait a few minutes before trying again.",
});

const forgotPasswordLimiter = createRateLimiter({
  windowMs: process.env.PASSWORD_RESET_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.PASSWORD_RESET_RATE_LIMIT_MAX || 5,
  message:
    "Too many password reset requests. Please wait a few minutes and try again.",
});

const resetPasswordLimiter = createRateLimiter({
  windowMs: process.env.PASSWORD_RESET_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.PASSWORD_RESET_SUBMIT_LIMIT_MAX || 10,
  message:
    "Too many password reset attempts. Please wait a few minutes and try again.",
});

router.get("/me", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    userId: req.user._id,
  });
});

router.post("/register", registerLimiter, registerUser);
router.post("/verify-otp", otpVerifyLimiter, otpVerifyAccountLimiter, verifyRegistrationOtp);
router.post("/resend-otp", otpResendLimiter, resendRegistrationOtp);
router.post(
  "/login",
  loginGlobalAccountLimiter,
  loginIpLimiter,
  loginAccountLimiter,
  loginUser
);
router.post("/logout", authMiddleware, logoutUser);
router.post("/google", googleGenericRateLimiter, googleAuth);
router.post("/google/login", googleLoginLimiter, googleLoginAuth);
router.post("/google/register", googleRegisterLimiter, googleRegisterAuth);
router.get("/verify-email", (req, res) => {
  res.set("Allow", "POST");
  return res.status(405).json({
    success: false,
    code: "METHOD_NOT_ALLOWED",
    message: "Email verification requires a POST request to /api/auth/verify-email.",
  });
});
router.post("/verify-email", emailVerifyLimiter, verifyEmail);
router.post(
  "/resend-verification",
  authMiddleware,
  resendVerificationLimiter,
  resendVerificationEmail
);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);

router.get("/profile", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    message: "Profile route reached",
  });
});

router._rateLimitersForTesting = {
  loginAccountLimiter,
  loginGlobalAccountLimiter,
  loginIpLimiter,
  googleLoginLimiter,
  googleRegisterLimiter,
  registerLimiter,
  otpVerifyAccountLimiter,
  otpVerifyLimiter,
  otpResendLimiter,
  emailVerifyLimiter,
  resendVerificationLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  resetAll() {
    this.loginAccountLimiter._resetForTesting();
    this.loginGlobalAccountLimiter._resetForTesting();
    this.loginIpLimiter._resetForTesting();
    this.googleLoginLimiter._resetForTesting();
    this.googleRegisterLimiter._resetForTesting();
    this.registerLimiter._resetForTesting();
    this.otpVerifyAccountLimiter._resetForTesting();
    this.otpVerifyLimiter._resetForTesting();
    this.otpResendLimiter._resetForTesting();
    this.emailVerifyLimiter._resetForTesting();
    this.resendVerificationLimiter._resetForTesting();
    this.forgotPasswordLimiter._resetForTesting();
    this.resetPasswordLimiter._resetForTesting();
  },
};

module.exports = router;
