const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User.model");
const Claim = require("../models/Claim.model");
const SavedScheme = require("../models/SavedScheme.model");
const Notification = require("../models/Notification.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const Conversation = require("../models/Conversation.model");
const { ChatMessage } = require("../models/ChatMessage.model");
const {
  PREFERENCE_KEYS,
  mergeNotificationPreferences,
} = require("../constants/notification.constants");
const {
  _internal: { createEmailVerificationToken, sendVerificationEmailToUser },
} = require("./auth.controller");
const emailService = require("../services/email.service");
const { verifyGoogleCredential } = require("../services/googleAuth.service");

const getMyProfile = async (req, res) => {
  try {
    const rawUser = await User.findById(req.user._id).lean();

    if (!rawUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const hasPassword = Boolean(rawUser.password);
    const {
      password: _pw,
      ...user
    } = rawUser;

    user.hasPassword = hasPassword;
    user.emailVerified = Boolean(user.emailVerified);
    user.notificationPreferences = mergeNotificationPreferences(
      user.notificationPreferences
    );

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch profile",
    });
  }
};

const updateMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const {
      fullName,
      email,
      age,
      gender,
      state,
      annualIncome,
      occupation,
      category,
      education,
      residenceType,
      isBpl,
      isMinority,
      hasDisability,
      disabilityPercentage,
      mobile,
      language,
      interestedCategories,
    } = req.body;

    if (fullName !== undefined) user.fullName = fullName.trim();

    let verificationRawToken = null;
    if (email !== undefined) {
      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail !== user.email) {
        const duplicate = await User.findOne({
          email: normalizedEmail,
          _id: { $ne: user._id },
        })
          .select("_id")
          .lean();
        if (duplicate) {
          return res.status(409).json({
            success: false,
            message: "That email address is already registered to another account.",
          });
        }
        user.email = normalizedEmail;
        user.emailVerified = false;
        const { rawToken, tokenHash, expiresAt } = createEmailVerificationToken();
        user.emailVerificationTokenHash = tokenHash;
        user.emailVerificationExpiresAt = expiresAt;
        verificationRawToken = rawToken;
      }
    }

    if (age !== undefined) user.age = age;
    if (gender !== undefined) user.gender = gender;
    if (state !== undefined) user.state = state;
    if (annualIncome !== undefined) user.annualIncome = annualIncome;
    if (occupation !== undefined) user.occupation = occupation;
    if (category !== undefined) user.category = category;
    if (education !== undefined) user.education = education;
    if (residenceType !== undefined) {
      user.residenceType =
        residenceType === "" || residenceType === null ? undefined : residenceType;
    }
    if (isBpl !== undefined) user.isBpl = isBpl;
    if (isMinority !== undefined) user.isMinority = isMinority;
    if (hasDisability !== undefined) {
      user.hasDisability = hasDisability;
      if (!hasDisability) {
        user.disabilityPercentage = undefined;
      }
    }
    if (disabilityPercentage !== undefined) {
      if (disabilityPercentage === null || user.hasDisability === false) {
        user.disabilityPercentage = undefined;
      } else {
        user.disabilityPercentage = disabilityPercentage;
      }
    }
    if (mobile !== undefined) user.mobile = mobile;
    if (language !== undefined) user.language = language;

    if (interestedCategories !== undefined) {
      user.interestedCategories = interestedCategories;
    }

    await user.save();

    if (verificationRawToken && emailService.isEmailConfigured()) {
      setImmediate(() => {
        void sendVerificationEmailToUser(user, verificationRawToken).catch((err) => {
          console.error(
            "[User] Verification email failed after profile email update:",
            err.message
          );
        });
      });
    }

    const updatedUser = user.toObject();
    updatedUser.hasPassword = Boolean(user.password);
    delete updatedUser.password;
    delete updatedUser.emailVerificationTokenHash;
    delete updatedUser.emailVerificationExpiresAt;
    delete updatedUser.passwordResetTokenHash;
    delete updatedUser.passwordResetExpiresAt;
    delete updatedUser.passwordChangedAt;
    delete updatedUser.registrationOtpHash;
    delete updatedUser.registrationOtpExpiresAt;
    delete updatedUser.registrationOtpAttempts;
    delete updatedUser.registrationOtpLastSentAt;
    updatedUser.emailVerified = Boolean(updatedUser.emailVerified);
    updatedUser.notificationPreferences = mergeNotificationPreferences(
      updatedUser.notificationPreferences
    );

    res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "That email address is already registered to another account.",
      });
    }
    res.status(500).json({
      success: false,
      message: "Failed to update profile",
    });
  }
};

const getNotificationPreferences = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select("email emailVerified language notificationPreferences")
      .lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      language: user.language || "English",
      notificationPreferences: mergeNotificationPreferences(
        user.notificationPreferences
      ),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch notification preferences.",
    });
  }
};

const updateNotificationPreferences = async (req, res) => {
  try {
    const { notificationPreferences, language } = req.body || {};

    if (
      notificationPreferences !== undefined &&
      (typeof notificationPreferences !== "object" ||
        notificationPreferences === null ||
        Array.isArray(notificationPreferences))
    ) {
      return res.status(400).json({
        success: false,
        message: "notificationPreferences must be an object.",
      });
    }

    if (language !== undefined && typeof language !== "string") {
      return res.status(400).json({
        success: false,
        message: "language must be a string.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const currentMerged = mergeNotificationPreferences(
      user.notificationPreferences
    );

    if (notificationPreferences) {
      for (const key of Object.keys(notificationPreferences)) {
        if (!PREFERENCE_KEYS.includes(key)) {
          return res.status(400).json({
            success: false,
            message: `Invalid notification preference key: ${key}`,
          });
        }

        const entry = notificationPreferences[key];
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          return res.status(400).json({
            success: false,
            message: `Preference entry for ${key} must be an object.`,
          });
        }

        if (entry.inApp !== undefined && typeof entry.inApp !== "boolean") {
          return res.status(400).json({
            success: false,
            message: `${key}.inApp must be a boolean.`,
          });
        }

        if (entry.email !== undefined && typeof entry.email !== "boolean") {
          return res.status(400).json({
            success: false,
            message: `${key}.email must be a boolean.`,
          });
        }

        currentMerged[key] = {
          inApp:
            entry.inApp !== undefined
              ? entry.inApp
              : currentMerged[key].inApp,
          email:
            entry.email !== undefined
              ? entry.email
              : currentMerged[key].email,
        };
      }
    }

    user.notificationPreferences = currentMerged;
    if (language !== undefined) {
      user.language = language.trim();
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Notification preferences updated.",
      language: user.language || "English",
      notificationPreferences: mergeNotificationPreferences(
        user.notificationPreferences
      ),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to update notification preferences.",
    });
  }
};

async function detectTransactionSupport(db) {
  try {
    if (!db || typeof db.admin !== "function") return false;
    const hello = await db.admin().command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch {
    return false;
  }
}

async function deleteUserCascadeAtomic(
  userId,
  { hookBeforeUserDelete = null, forceNonTransactional = false } = {}
) {
  const db = mongoose.connection.db;
  const supportsTx = forceNonTransactional
    ? false
    : await detectTransactionSupport(db);

  if (supportsTx) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await Claim.deleteMany({ user: userId }, { session });
        await SavedScheme.deleteMany({ user: userId }, { session });
        await Notification.deleteMany({ user: userId }, { session });
        await EmailDelivery.deleteMany({ user: userId }, { session });
        await ChatMessage.deleteMany({ user: userId }, { session });
        await Conversation.deleteMany({ user: userId }, { session });
        if (typeof hookBeforeUserDelete === "function") {
          await hookBeforeUserDelete(session);
        }
        await User.deleteOne({ _id: userId }, { session });
      });
    } finally {
      await session.endSession();
    }
    return { mode: "transaction" };
  }

  if (process.env.REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE === "true") {
    const txErr = new Error(
      "Atomic account deletion requires a transaction-capable database cluster."
    );
    txErr.statusCode = 503;
    txErr.code = "TRANSACTION_REQUIRED";
    throw txErr;
  }

  console.warn(
    "[User] MongoDB transactions unsupported on standalone topology; running best-effort snapshot-compensated deletion fallback (NOT guaranteed atomic — set REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true in production)."
  );

  // Best-effort standalone dev fallback: snapshot records before sequential deletion so failures attempt reverse-order restore (not ACID-atomic under concurrent writes or process crash)
  const [
    claimsSnap,
    savedSnap,
    notifsSnap,
    deliveriesSnap,
    messagesSnap,
    convsSnap,
    userSnap,
  ] = await Promise.all([
    Claim.find({ user: userId }).lean(),
    SavedScheme.find({ user: userId }).lean(),
    Notification.find({ user: userId }).lean(),
    EmailDelivery.find({ user: userId }).lean(),
    ChatMessage.find({ user: userId }).lean(),
    Conversation.find({ user: userId }).lean(),
    User.findById(userId).lean(),
  ]);

  const deletedSteps = [];

  try {
    await Claim.deleteMany({ user: userId });
    if (claimsSnap.length > 0) deletedSteps.push([Claim.collection, claimsSnap]);

    await SavedScheme.deleteMany({ user: userId });
    if (savedSnap.length > 0) deletedSteps.push([SavedScheme.collection, savedSnap]);

    await Notification.deleteMany({ user: userId });
    if (notifsSnap.length > 0) deletedSteps.push([Notification.collection, notifsSnap]);

    await EmailDelivery.deleteMany({ user: userId });
    if (deliveriesSnap.length > 0) deletedSteps.push([EmailDelivery.collection, deliveriesSnap]);

    await ChatMessage.deleteMany({ user: userId });
    if (messagesSnap.length > 0) deletedSteps.push([ChatMessage.collection, messagesSnap]);

    await Conversation.deleteMany({ user: userId });
    if (convsSnap.length > 0) deletedSteps.push([Conversation.collection, convsSnap]);

    if (typeof hookBeforeUserDelete === "function") {
      await hookBeforeUserDelete(null);
    }

    await User.deleteOne({ _id: userId });
    if (userSnap) deletedSteps.push([User.collection, [userSnap]]);

    return { mode: "compensated" };
  } catch (err) {
    // Roll back every completed step in reverse order
    for (let i = deletedSteps.length - 1; i >= 0; i -= 1) {
      const [col, docs] = deletedSteps[i];
      if (docs && docs.length > 0) {
        try {
          await col.insertMany(docs, { ordered: false });
        } catch (rollbackErr) {
          console.error(
            "[User] Rollback restoration step failed:",
            rollbackErr?.message || "Unknown rollback error"
          );
        }
      }
    }
    throw err;
  }
}

const createDeleteAccountHandler =
  ({
    googleVerifier = verifyGoogleCredential,
    atomicDeleter = deleteUserCascadeAtomic,
  } = {}) =>
  async (req, res) => {
    try {
      const { confirmText, password, googleCredential } = req.body || {};

      if (typeof confirmText !== "string" || confirmText.trim() !== "DELETE") {
        return res.status(400).json({
          success: false,
          code: "CONFIRMATION_REQUIRED",
          message: 'Please type "DELETE" exactly to confirm account deletion.',
        });
      }

      const user = await User.findById(req.user._id);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      if (user.password) {
        if (typeof password !== "string" || !password) {
          return res.status(400).json({
            success: false,
            code: "REAUTH_REQUIRED",
            message: "Please enter your current password to delete your account.",
          });
        }
        const isValid = await bcrypt.compare(password, user.password);
        if (!isValid) {
          return res.status(401).json({
            success: false,
            code: "INVALID_PASSWORD",
            message: "Incorrect password. Account deletion cancelled.",
          });
        }
      } else {
        if (
          typeof googleCredential !== "string" ||
          !googleCredential.trim()
        ) {
          return res.status(400).json({
            success: false,
            code: "REAUTH_REQUIRED",
            message:
              "Please complete fresh Google Sign-In verification to delete your Google account.",
          });
        }

        let verifiedGoogle;
        try {
          verifiedGoogle = await googleVerifier(googleCredential);
        } catch (gErr) {
          const gStatus = gErr?.statusCode || 401;
          const safeCode =
            gStatus === 503 ? "GOOGLE_AUTH_NOT_CONFIGURED" : "INVALID_GOOGLE_REAUTH";
          return res.status(gStatus).json({
            success: false,
            code: safeCode,
            message:
              gErr?.message ||
              "Fresh Google verification failed or expired. Please try again.",
          });
        }

        const subMatches =
          Boolean(user.googleId) && verifiedGoogle.googleId === user.googleId;
        const emailMatches =
          Boolean(user.email) &&
          verifiedGoogle.email === String(user.email).trim().toLowerCase();

        if (!subMatches || !emailMatches) {
          return res.status(403).json({
            success: false,
            code: "GOOGLE_ACCOUNT_MISMATCH",
            message:
              "The Google account used for verification does not match your signed-in ClaimIt account.",
          });
        }
      }

      await atomicDeleter(user._id);

      return res.status(200).json({
        success: true,
        message: "Your account and all associated data have been permanently deleted.",
      });
    } catch (error) {
      const status = error?.statusCode === 503 ? 503 : 500;
      console.error("[User] Account deletion failed:", error?.message || "Unknown error");
      return res.status(status).json({
        success: false,
        ...(error?.code === "TRANSACTION_REQUIRED"
          ? { code: "TRANSACTION_REQUIRED" }
          : { code: "ACCOUNT_DELETE_FAILED" }),
        message:
          status === 503
            ? "Account deletion service is temporarily unavailable. Please try again later."
            : "Could not delete your account cleanly. No changes were applied.",
      });
    }
  };

const deleteMyAccount = createDeleteAccountHandler();

module.exports = {
  getMyProfile,
  updateMyProfile,
  getNotificationPreferences,
  updateNotificationPreferences,
  deleteMyAccount,
  _internal: {
    detectTransactionSupport,
    deleteUserCascadeAtomic,
    createDeleteAccountHandler,
  },
};
