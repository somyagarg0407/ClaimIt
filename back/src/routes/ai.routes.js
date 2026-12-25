const express = require("express");
const protect = require("../middlewares/auth.middleware");
const { createRateLimiter } = require("../middlewares/rateLimit.middleware");
const {
  getStatus,
  discoverSchemes,
  explainEligibility,
} = require("../controllers/ai.controller");
const { createAiChatRouter } = require("./ai.chat.routes");

const router = express.Router();

const aiRateLimiter = createRateLimiter({
  windowMs: process.env.AI_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.AI_RATE_LIMIT_MAX,
  defaultWindowMs: 60 * 1000,
  defaultMaxRequests: 12,
});

const aiDailyLimiter = createRateLimiter({
  windowMs: process.env.AI_DAILY_RATE_LIMIT_WINDOW_MS,
  maxRequests: process.env.AI_DAILY_RATE_LIMIT_MAX,
  defaultWindowMs: 24 * 60 * 60 * 1000,
  defaultMaxRequests: 100,
  message: "You have reached today's AI request limit. Please try again tomorrow.",
});

router.get("/status", getStatus);
router.post(
  "/scheme-discovery",
  express.json({ limit: "16kb" }),
  protect,
  aiDailyLimiter,
  aiRateLimiter,
  discoverSchemes
);
router.post(
  "/eligibility-explanation",
  express.json({ limit: "16kb" }),
  protect,
  aiDailyLimiter,
  aiRateLimiter,
  explainEligibility
);

router.use("/", createAiChatRouter(aiRateLimiter));

router._rateLimiter = aiRateLimiter;
router._dailyRateLimiter = aiDailyLimiter;

module.exports = router;
