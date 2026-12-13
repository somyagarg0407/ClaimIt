const mongoose = require("mongoose");
const aiProvider = require("../services/ai/ai.provider");
const { processChatMessage } = require("../services/ai/ai.chat.service");

const postChatMessage = async (req, res) => {
  try {
    const { message, conversationId, schemeId, clientMessageId } = req.body || {};

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Message is required.",
      });
    }

    if (message.trim().length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Message must be 2000 characters or fewer.",
      });
    }

    if (
      conversationId !== undefined &&
      conversationId !== null &&
      !mongoose.isValidObjectId(conversationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid conversationId.",
      });
    }

    if (
      schemeId !== undefined &&
      schemeId !== null &&
      !mongoose.isValidObjectId(schemeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid schemeId.",
      });
    }

    if (
      clientMessageId !== undefined &&
      clientMessageId !== null &&
      (typeof clientMessageId !== "string" || clientMessageId.trim().length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "clientMessageId must be a string up to 100 characters.",
      });
    }

    const result = await processChatMessage({
      userId: req.user._id,
      conversationId: conversationId || null,
      message: message.trim(),
      schemeId: schemeId || null,
      clientMessageId:
        typeof clientMessageId === "string" && clientMessageId.trim()
          ? clientMessageId.trim()
          : null,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error(
      "[AI Chat Controller] postChatMessage error:",
      aiProvider.redactSecrets(error?.message || "Unknown error")
    );
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to process chat message.",
    });
  }
};

module.exports = {
  postChatMessage,
};
