const express = require("express");
const router = express.Router();
const { submitContactForm } = require("../controllers/contact.controller");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");

const contactLimiter = createRateLimiter({
  windowMs: Number(process.env.CONTACT_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  maxRequests: Number(process.env.CONTACT_RATE_LIMIT_MAX || 5),
  message:
    "Too many contact requests. Please wait a few minutes before submitting again.",
});

router.post("/", express.json({ limit: "16kb" }), contactLimiter, submitContactForm);

module.exports = router;
