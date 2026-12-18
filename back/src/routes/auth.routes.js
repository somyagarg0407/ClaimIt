const express = require("express");
const router = express.Router();
const {
  registerUser,
  loginUser,
  googleAuth,
  verifyEmail,
  resendVerificationEmail,
} = require("../controllers/auth.controller");
const authMiddleware = require("../middlewares/auth.middleware");

router.get("/me", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    userId: req.user._id,
  });
});

router.post("/register", registerUser);
router.post("/login", loginUser);
router.post("/google", googleAuth);
router.get("/verify-email", verifyEmail);
router.post("/verify-email", verifyEmail);
router.post("/resend-verification", authMiddleware, resendVerificationEmail);

router.get("/profile", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    message: "Profile route reached",
  });
});

module.exports = router;
