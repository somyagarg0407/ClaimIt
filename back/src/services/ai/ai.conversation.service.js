const mongoose = require("mongoose");
const Conversation = require("../../models/Conversation.model");
const { ChatMessage } = require("../../models/ChatMessage.model");

async function findOwnedConversation(conversationId, userId) {
  if (!mongoose.isValidObjectId(conversationId)) {
    const err = new Error("Invalid conversation ID.");
    err.statusCode = 400;
    throw err;
  }

  const conversation = await Conversation.findById(conversationId);
  if (!conversation) {
    const err = new Error("Conversation not found.");
    err.statusCode = 404;
    throw err;
  }

  if (String(conversation.user) !== String(userId)) {
    const err = new Error("You are not authorized to access this conversation.");
    err.statusCode = 403;
    throw err;
  }

  return conversation;
}

async function listConversations(userId, { page, limit } = {}) {
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 50));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const skip = (pageNum - 1) * limitNum;

  return Conversation.find({ user: userId })
    .select("_id user title messageCount lastMessageAt createdAt updatedAt")
    .sort({ lastMessageAt: -1, updatedAt: -1, _id: -1 })
    .skip(skip)
    .limit(limitNum)
    .lean();
}

async function createConversation(userId, title = "New Conversation") {
  const cleanTitle =
    typeof title === "string" && title.trim()
      ? title.trim().slice(0, 120)
      : "New Conversation";

  const conversation = await Conversation.create({
    user: userId,
    title: cleanTitle,
  });

  return conversation.toObject();
}

async function getConversationWithMessages(conversationId, userId) {
  const conversation = await findOwnedConversation(conversationId, userId);

  const newestMessages = await ChatMessage.find({
    conversation: conversation._id,
    user: userId,
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();

  const messages = newestMessages.reverse();

  return {
    conversation: conversation.toObject(),
    messages,
  };
}

async function updateConversation(conversationId, userId, { title, action } = {}) {
  const conversation = await findOwnedConversation(conversationId, userId);

  if (action === "clear") {
    await ChatMessage.deleteMany({
      conversation: conversation._id,
      user: userId,
    });
    conversation.contextSummary = "";
    conversation.activeSchemeIds = [];
    conversation.messageCount = 0;
    conversation.lastMessageAt = new Date();
    await conversation.save();
    return {
      conversation: conversation.toObject(),
      messages: [],
    };
  }

  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      const err = new Error("Conversation title must be a non-empty string.");
      err.statusCode = 400;
      throw err;
    }
    conversation.title = title.trim().slice(0, 120);
    await conversation.save();
  }

  return {
    conversation: conversation.toObject(),
  };
}

async function deleteConversation(conversationId, userId) {
  const conversation = await findOwnedConversation(conversationId, userId);

  await ChatMessage.deleteMany({
    conversation: conversation._id,
    user: userId,
  });

  await conversation.deleteOne();
  return { deleted: true, conversationId: String(conversation._id) };
}

module.exports = {
  findOwnedConversation,
  listConversations,
  createConversation,
  getConversationWithMessages,
  updateConversation,
  deleteConversation,
};
