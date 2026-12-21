const express = require("express");

const {
  getMyProfile,
  updateMyProfile,
  getNotificationPreferences,
  updateNotificationPreferences,
  deleteMyAccount,
} = require("../controllers/user.controller");

const protect = require("../middlewares/auth.middleware");
const validateUserProfile = require("../validations/user.validation");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");

const accountDeleteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  message: "Too many account deletion attempts. Please wait a few minutes and try again.",
});

const router = express.Router();

router.get("/me", protect, getMyProfile);
router.put("/me", protect, validateUserProfile, updateMyProfile); // Apply validation middleware before the controller
router.delete("/me", protect, accountDeleteLimiter, deleteMyAccount);
router.get("/preferences", protect, getNotificationPreferences);
router.patch("/preferences", protect, updateNotificationPreferences);

module.exports = router;