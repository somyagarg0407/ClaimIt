const conversationService = require("../services/ai/ai.conversation.service");

const listConversations = async (req, res) => {
  try {
    const conversations = await conversationService.listConversations(
      req.user._id
    );
    return res.status(200).json({
      success: true,
      conversations,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to load conversations.",
    });
  }
};

const createConversation = async (req, res) => {
  try {
    const { title } = req.body || {};
    if (title !== undefined && typeof title !== "string") {
      return res.status(400).json({
        success: false,
        message: "Title must be a string.",
      });
    }

    const conversation = await conversationService.createConversation(
      req.user._id,
      title
    );

    return res.status(201).json({
      success: true,
      conversation,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to create conversation.",
    });
  }
};

const getConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await conversationService.getConversationWithMessages(
      id,
      req.user._id
    );
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to fetch conversation.",
    });
  }
};

const patchConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, action } = req.body || {};

    if (action !== undefined && action !== "clear") {
      return res.status(400).json({
        success: false,
        message: "Unsupported conversation action.",
      });
    }

    const result = await conversationService.updateConversation(
      id,
      req.user._id,
      { title, action }
    );

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to update conversation.",
    });
  }
};

const deleteConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await conversationService.deleteConversation(id, req.user._id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to delete conversation.",
    });
  }
};

module.exports = {
  listConversations,
  createConversation,
  getConversation,
  patchConversation,
  deleteConversation,
};
