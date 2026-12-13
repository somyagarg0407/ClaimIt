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

const aiRateLimiter = createRateLimiter();

router.get("/status", getStatus);
router.post(
  "/scheme-discovery",
  express.json({ limit: "16kb" }),
  protect,
  aiRateLimiter,
  discoverSchemes
);
router.post(
  "/eligibility-explanation",
  express.json({ limit: "16kb" }),
  protect,
  aiRateLimiter,
  explainEligibility
);

router.use("/", createAiChatRouter(aiRateLimiter));

router._rateLimiter = aiRateLimiter;

module.exports = router;
