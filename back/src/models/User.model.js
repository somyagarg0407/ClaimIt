const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: function () {
        return this.authProvider === "local";
      },
    },

    googleId: {
      type: String,
      sparse: true,
      unique: true,
      trim: true,
    },

    googleEmail: {
      type: String,
      lowercase: true,
      trim: true,
    },

    profilePicture: {
      type: String,
      trim: true,
    },

    authProvider: {
      type: String,
      enum: ["local", "google", "both"],
      default: "local",
    },

    age: {
      type: Number,
      min: 0,
    },

    gender: {
      type: String,
      trim: true,
    },

    state: {
      type: String,
      trim: true,
    },

    annualIncome: {
      type: Number,
      min: 0,
    },

    occupation: {
      type: String,
      trim: true,
    },

    category: {
      type: String,
      trim: true,
    },

    education: {
      type: String,
      trim: true,
    },

    residenceType: {
      type: String,
      enum: ["Rural", "Urban"],
      trim: true,
    },

    isBpl: {
      type: Boolean,
    },

    isMinority: {
      type: Boolean,
    },

    hasDisability: {
      type: Boolean,
    },

    disabilityPercentage: {
      type: Number,
      min: 0,
      max: 100,
    },

    mobile: {
      type: String,
      trim: true,
    },

    language: {
      type: String,
      trim: true,
    },

    interestedCategories: {
      type: [String],
      default: [],
    },

    emailVerified: {
      type: Boolean,
      default: false,
    },

    registrationOtpPending: {
      type: Boolean,
      default: false,
    },

    registrationOtpHash: {
      type: String,
      select: false,
    },

    registrationOtpExpiresAt: {
      type: Date,
      select: false,
    },

    registrationOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },

    registrationOtpLastSentAt: {
      type: Date,
      select: false,
    },

    emailVerificationTokenHash: {
      type: String,
      select: false,
    },

    emailVerificationExpiresAt: {
      type: Date,
      select: false,
    },

    pendingEmail: {
      type: String,
      lowercase: true,
      trim: true,
    },

    pendingEmailOtpHash: {
      type: String,
      select: false,
    },

    pendingEmailOtpExpiresAt: {
      type: Date,
      select: false,
    },

    pendingEmailOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },

    pendingEmailOtpLastSentAt: {
      type: Date,
      select: false,
    },

    passwordResetTokenHash: {
      type: String,
      select: false,
    },

    passwordResetExpiresAt: {
      type: Date,
      select: false,
    },

    passwordChangedAt: {
      type: Date,
      select: false,
    },

    tokenVersion: {
      type: Number,
      default: 0,
    },

    notificationPreferences: {
      applicationUpdates: {
        inApp: { type: Boolean, default: true },
        email: { type: Boolean, default: true },
      },
      documentReminders: {
        inApp: { type: Boolean, default: true },
        email: { type: Boolean, default: true },
      },
      deadlineReminders: {
        inApp: { type: Boolean, default: true },
        email: { type: Boolean, default: true },
      },
      applicationFollowUps: {
        inApp: { type: Boolean, default: true },
        email: { type: Boolean, default: true },
      },
      generalUpdates: {
        inApp: { type: Boolean, default: true },
        email: { type: Boolean, default: false },
      },
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("User", userSchema);