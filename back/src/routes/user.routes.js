const express = require("express");

const {
  getMyProfile,
  updateMyProfile,
  getNotificationPreferences,
  updateNotificationPreferences,
} = require("../controllers/user.controller");

const protect = require("../middlewares/auth.middleware");
const validateUserProfile = require("../validations/user.validation");

const router = express.Router();

router.get("/me", protect, getMyProfile);
router.put("/me", protect, validateUserProfile, updateMyProfile); // Apply validation middleware before the controller
router.get("/preferences", protect, getNotificationPreferences);
router.patch("/preferences", protect, updateNotificationPreferences);

module.exports = router;