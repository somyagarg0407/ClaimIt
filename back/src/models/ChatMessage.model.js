const mongoose = require("mongoose");

const CHAT_ROLES = ["user", "assistant"];

const chatMessageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    role: {
      type: String,
      enum: CHAT_ROLES,
      required: true,
    },

    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },

    intent: {
      type: String,
      trim: true,
      default: null,
    },

    clientMessageId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null,
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

chatMessageSchema.index({ conversation: 1, createdAt: 1 });
chatMessageSchema.index({ user: 1, conversation: 1, createdAt: 1 });
chatMessageSchema.index(
  { user: 1, conversation: 1, clientMessageId: 1, role: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } },
  }
);

const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);

module.exports = {
  ChatMessage,
  CHAT_ROLES,
};
