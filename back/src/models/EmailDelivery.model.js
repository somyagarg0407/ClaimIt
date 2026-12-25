const mongoose = require("mongoose");
const { EMAIL_DELIVERY_STATUSES } = require("../constants/notification.constants");

const emailDeliverySchema = new mongoose.Schema(
  {
    notification: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Notification",
      default: null,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    recipient: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    subject: {
      type: String,
      required: true,
      trim: true,
    },

    html: {
      type: String,
      required: true,
    },

    text: {
      type: String,
      default: "",
    },

    dedupeKey: {
      type: String,
      required: true,
      trim: true,
    },

    status: {
      type: String,
      enum: EMAIL_DELIVERY_STATUSES,
      default: "Pending",
    },

    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    maxAttempts: {
      type: Number,
      default: 3,
      min: 1,
    },

    lastAttemptAt: {
      type: Date,
      default: null,
    },

    nextRetryAt: {
      type: Date,
      default: null,
    },

    sentAt: {
      type: Date,
      default: null,
    },

    providerMessageId: {
      type: String,
      default: "",
      trim: true,
    },

    lastError: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

emailDeliverySchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
emailDeliverySchema.index({ status: 1, nextRetryAt: 1 });
emailDeliverySchema.index({ user: 1, notification: 1, status: 1 });

const EmailDelivery = mongoose.model("EmailDelivery", emailDeliverySchema);

module.exports = EmailDelivery;
