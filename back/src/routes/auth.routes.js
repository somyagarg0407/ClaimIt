const express = require("express");
const router = express.Router();
const {
  registerUser,
  verifyRegistrationOtp,
  resendRegistrationOtp,
  loginUser,
  googleAuth,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
} = require("../controllers/auth.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");

const registerLimiter = createRateLimiter({
  windowMs: Number(process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  maxRequests: Number(process.env.REGISTER_RATE_LIMIT_MAX || 15),
  message:
    "Too many registration attempts. Please wait a few minutes and try again.",
});

const otpVerifyLimiter = createRateLimiter({
  windowMs: Number(process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  maxRequests: Number(process.env.OTP_VERIFY_LIMIT_MAX || 15),
  message:
    "Too many OTP verification attempts. Please wait a few minutes and try again.",
});

const otpResendLimiter = createRateLimiter({
  windowMs: Number(process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  maxRequests: Number(process.env.OTP_RESEND_LIMIT_MAX || 5),
  message:
    "Too many code resend requests. Please wait a few minutes before requesting another code.",
});

const forgotPasswordLimiter = createRateLimiter({
  windowMs: Number(process.env.PASSWORD_RESET_WINDOW_MS || 15 * 60 * 1000),
  maxRequests: Number(process.env.PASSWORD_RESET_RATE_LIMIT_MAX || 5),
  message:
    "Too many password reset requests. Please wait a few minutes and try again.",
});

const resetPasswordLimiter = createRateLimiter({
  windowMs: Number(process.env.PASSWORD_RESET_WINDOW_MS || 15 * 60 * 1000),
  maxRequests: Number(process.env.PASSWORD_RESET_SUBMIT_LIMIT_MAX || 10),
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
router.post("/verify-otp", otpVerifyLimiter, verifyRegistrationOtp);
router.post("/resend-otp", otpResendLimiter, resendRegistrationOtp);
router.post("/login", loginUser);
router.post("/google", googleAuth);
router.get("/verify-email", verifyEmail);
router.post("/verify-email", verifyEmail);
router.post("/resend-verification", authMiddleware, resendVerificationEmail);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);

router.get("/profile", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    message: "Profile route reached",
  });
});

module.exports = router;
