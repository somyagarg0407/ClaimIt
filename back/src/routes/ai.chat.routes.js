const express = require("express");
const protect = require("../middlewares/auth.middleware");
const { postChatMessage } = require("../controllers/ai.chat.controller");
const {
  listConversations,
  createConversation,
  getConversation,
  patchConversation,
  deleteConversation,
} = require("../controllers/ai.conversation.controller");

function createAiChatRouter(aiRateLimiter) {
  const router = express.Router();

  router.post(
    "/chat",
    express.json({ limit: "16kb" }),
    protect,
    aiRateLimiter,
    postChatMessage
  );

  router.get("/conversations", protect, listConversations);
  router.post(
    "/conversations",
    express.json({ limit: "8kb" }),
    protect,
    createConversation
  );
  router.get("/conversations/:id", protect, getConversation);
  router.patch(
    "/conversations/:id",
    express.json({ limit: "8kb" }),
    protect,
    patchConversation
  );
  router.delete("/conversations/:id", protect, deleteConversation);

  return router;
}

module.exports = {
  createAiChatRouter,
};
