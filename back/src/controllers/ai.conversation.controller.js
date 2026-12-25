const conversationService = require("../services/ai/ai.conversation.service");
const { forwardUnexpectedError } = require("../middlewares/errorHandler.middleware");

const listConversations = async (req, res, next) => {
  try {
    const { page, limit } = req.query || {};
    const conversations = await conversationService.listConversations(
      req.user._id,
      { page, limit }
    );
    return res.status(200).json({
      success: true,
      conversations,
    });
  } catch (error) {
    if (error?.statusCode && error.statusCode < 500) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const createConversation = async (req, res, next) => {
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
    if (error?.statusCode && error.statusCode < 500) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const getConversation = async (req, res, next) => {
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
    if (error?.statusCode && error.statusCode < 500) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const patchConversation = async (req, res, next) => {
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
    if (error?.statusCode && error.statusCode < 500) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const deleteConversation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await conversationService.deleteConversation(id, req.user._id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    if (error?.statusCode && error.statusCode < 500) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

module.exports = {
  listConversations,
  createConversation,
  getConversation,
  patchConversation,
  deleteConversation,
};
