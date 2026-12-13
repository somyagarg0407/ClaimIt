const User = require("../models/User.model");
const {
  PREFERENCE_KEYS,
  mergeNotificationPreferences,
} = require("../constants/notification.constants");
const {
  _internal: { createEmailVerificationToken },
} = require("./auth.controller");

const getMyProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password").lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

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
      error: error.message,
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
      mobile,
      language,
      interestedCategories,
    } = req.body;

    if (fullName !== undefined) user.fullName = fullName;

    if (email !== undefined) {
      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail !== user.email) {
        user.email = normalizedEmail;
        user.emailVerified = false;
        const { tokenHash, expiresAt } = createEmailVerificationToken();
        user.emailVerificationTokenHash = tokenHash;
        user.emailVerificationExpiresAt = expiresAt;
      }
    }

    if (age !== undefined) user.age = age;
    if (gender !== undefined) user.gender = gender;
    if (state !== undefined) user.state = state;
    if (annualIncome !== undefined) user.annualIncome = annualIncome;
    if (occupation !== undefined) user.occupation = occupation;
    if (category !== undefined) user.category = category;
    if (education !== undefined) user.education = education;
    if (mobile !== undefined) user.mobile = mobile;
    if (language !== undefined) user.language = language;

    if (interestedCategories !== undefined) {
      user.interestedCategories = interestedCategories;
    }

    await user.save();

    const updatedUser = user.toObject();
    delete updatedUser.password;
    delete updatedUser.emailVerificationTokenHash;
    delete updatedUser.emailVerificationExpiresAt;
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
    res.status(500).json({
      success: false,
      message: "Failed to update profile",
      error: error.message,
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
      error: error.message,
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
      error: error.message,
    });
  }
};

module.exports = {
  getMyProfile,
  updateMyProfile,
  getNotificationPreferences,
  updateNotificationPreferences,
};
