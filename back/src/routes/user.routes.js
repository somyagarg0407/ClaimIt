const express = require("express");

const {
  getMyProfile,
  updateMyProfile,
  verifyEmailChangeOtp,
  resendEmailChangeOtp,
  cancelPendingEmailChange,
  getNotificationPreferences,
  updateNotificationPreferences,
  deleteMyAccount,
  _internal: { emailChangeInitiateLimiter },
} = require("../controllers/user.controller");

const protect = require("../middlewares/auth.middleware");
const validateUserProfile = require("../validations/user.validation");
const { createRateLimiter, resolveClientIp } = require("../middlewares/rateLimit.middleware");

const accountDeleteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  message: "Too many account deletion attempts. Please wait a few minutes and try again.",
});

const emailChangeVerifyIpLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.EMAIL_CHANGE_VERIFY_IP_LIMIT_MAX || 15,
  keyGenerator: (req) => `ip:${resolveClientIp(req)}`,
  message:
    "Too many email verification attempts from this network. Please wait a few minutes and try again.",
});

const emailChangeVerifyUserLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.EMAIL_CHANGE_VERIFY_USER_LIMIT_MAX || 10,
  keyGenerator: (req) =>
    req.user?._id ? `user:${String(req.user._id)}` : `ip:${resolveClientIp(req)}`,
  message:
    "Too many email verification attempts for this account. Please wait a few minutes and try again.",
});

const emailChangeResendLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.EMAIL_CHANGE_RESEND_LIMIT_MAX || 5,
  keyGenerator: (req) =>
    req.user?._id ? `user:${String(req.user._id)}` : `ip:${resolveClientIp(req)}`,
  message:
    "Too many verification code resend requests. Please wait a few minutes before trying again.",
});

const router = express.Router();

router.get("/me", protect, getMyProfile);
router.put("/me", protect, validateUserProfile, updateMyProfile); // Apply validation middleware before the controller
router.post(
  "/me/email/verify-otp",
  protect,
  emailChangeVerifyIpLimiter,
  emailChangeVerifyUserLimiter,
  verifyEmailChangeOtp
);
router.post(
  "/me/email/resend-otp",
  protect,
  emailChangeResendLimiter,
  resendEmailChangeOtp
);
router.delete("/me/email/pending", protect, cancelPendingEmailChange);
router.delete("/me", protect, accountDeleteLimiter, deleteMyAccount);
router.get("/preferences", protect, getNotificationPreferences);
router.patch("/preferences", protect, updateNotificationPreferences);

router._rateLimitersForTesting = {
  accountDeleteLimiter,
  emailChangeInitiateLimiter,
  emailChangeVerifyIpLimiter,
  emailChangeVerifyUserLimiter,
  emailChangeResendLimiter,
  resetAll() {
    this.accountDeleteLimiter._resetForTesting();
    this.emailChangeInitiateLimiter._resetForTesting();
    this.emailChangeVerifyIpLimiter._resetForTesting();
    this.emailChangeVerifyUserLimiter._resetForTesting();
    this.emailChangeResendLimiter._resetForTesting();
  },
};

module.exports = router;