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
  _internal: {
    getOtpHashSecret,
    generateRegistrationOtp,
    hashRegistrationOtp,
    verifyRegistrationOtpHash,
    signAuthToken,
    buildEmailChangeOtpEmail,
    OTP_MAX_ATTEMPTS,
    OTP_TTL_MS,
    OTP_RESEND_COOLDOWN_MS,
  },
} = require("./auth.controller");
const emailService = require("../services/email.service");
const { verifyGoogleCredential } = require("../services/googleAuth.service");
const { createRateLimiter, resolveClientIp } = require("../middlewares/rateLimit.middleware");
const {
  sanitizeErrorForLog,
  forwardUnexpectedError,
} = require("../middlewares/errorHandler.middleware");

let activeGoogleVerifier = verifyGoogleCredential;

async function verifyFreshSensitiveReauth({
  user,
  password,
  googleCredential,
  googleVerifier = activeGoogleVerifier,
  missingPasswordMessage,
  invalidPasswordMessage,
  missingGoogleMessage,
}) {
  const hasGoogleCredential =
    typeof googleCredential === "string" && googleCredential.trim().length > 0;

  if (user.password && !(user.googleId && hasGoogleCredential)) {
    if (typeof password !== "string" || !password) {
      return {
        ok: false,
        status: 400,
        body: {
          success: false,
          code: "REAUTH_REQUIRED",
          message: missingPasswordMessage,
        },
      };
    }
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return {
        ok: false,
        status: 401,
        body: {
          success: false,
          code: "INVALID_PASSWORD",
          message: invalidPasswordMessage,
        },
      };
    }
    return { ok: true };
  }

  if (!hasGoogleCredential) {
    return {
      ok: false,
      status: 400,
      body: {
        success: false,
        code: "REAUTH_REQUIRED",
        message: missingGoogleMessage,
      },
    };
  }

  let verifiedGoogle;
  try {
    verifiedGoogle = await googleVerifier(googleCredential, {
      maxTokenAgeSeconds: 600,
    });
  } catch (gErr) {
    const gStatus = gErr?.statusCode || 401;
    const safeCode =
      gStatus === 503 ? "GOOGLE_AUTH_NOT_CONFIGURED" : "INVALID_GOOGLE_REAUTH";
    return {
      ok: false,
      status: gStatus,
      body: {
        success: false,
        code: safeCode,
        message:
          gErr?.message ||
          "Fresh Google verification failed or expired. Please try again.",
      },
    };
  }

  const verifiedGoogleEmail = String(verifiedGoogle.email || "")
    .trim()
    .toLowerCase();
  const storedPrimaryEmail = String(user.email || "")
    .trim()
    .toLowerCase();
  const storedGoogleEmail = String(user.googleEmail || "")
    .trim()
    .toLowerCase();

  const subMatches =
    Boolean(user.googleId) && verifiedGoogle.googleId === user.googleId;
  const emailMatches =
    Boolean(verifiedGoogleEmail) &&
    (verifiedGoogleEmail === storedPrimaryEmail ||
      (user.emailVerified === true &&
        Boolean(storedGoogleEmail) &&
        verifiedGoogleEmail === storedGoogleEmail));

  if (!subMatches || !emailMatches) {
    return {
      ok: false,
      status: 403,
      body: {
        success: false,
        code: "GOOGLE_ACCOUNT_MISMATCH",
        message:
          "The Google account used for verification does not match your signed-in ClaimIt account.",
      },
    };
  }

  return { ok: true };
}

const emailChangeInitiateLimiter = createRateLimiter({
  windowMs: process.env.OTP_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  maxRequests: process.env.EMAIL_CHANGE_INITIATE_LIMIT_MAX || 8,
  keyGenerator: (req) =>
    req.user?._id ? `user:${String(req.user._id)}` : `ip:${resolveClientIp(req)}`,
  message:
    "Too many email change requests. Please wait a few minutes before trying again.",
});

function sanitizeUserResponse(userDoc) {
  const obj = typeof userDoc?.toObject === "function" ? userDoc.toObject() : { ...userDoc };
  const hasPassword = Boolean(obj.password);
  delete obj.password;
  delete obj.emailVerificationTokenHash;
  delete obj.emailVerificationExpiresAt;
  delete obj.passwordResetTokenHash;
  delete obj.passwordResetExpiresAt;
  delete obj.passwordChangedAt;
  delete obj.registrationOtpHash;
  delete obj.registrationOtpExpiresAt;
  delete obj.registrationOtpAttempts;
  delete obj.registrationOtpLastSentAt;
  delete obj.pendingEmailOtpHash;
  delete obj.pendingEmailOtpExpiresAt;
  delete obj.pendingEmailOtpAttempts;
  delete obj.pendingEmailOtpLastSentAt;

  obj.hasPassword = hasPassword;
  obj.emailVerified = Boolean(obj.emailVerified);
  obj.pendingEmail = obj.pendingEmail || null;
  obj.notificationPreferences = mergeNotificationPreferences(
    obj.notificationPreferences
  );
  return obj;
}

function runSyncRateLimiter(limiter, req, res) {
  let allowed = false;
  limiter(req, res, () => {
    allowed = true;
  });
  return allowed && !res.headersSent;
}

function buildPendingEmailOtpContext(userId, pendingEmail) {
  return `email-change:${String(userId)}:${String(pendingEmail || "").trim().toLowerCase()}`;
}

async function sendPendingEmailOtpEmail({ userName, targetEmail, rawOtp }) {
  const { subject, html, text } = buildEmailChangeOtpEmail({
    userName,
    newEmail: targetEmail,
    otp: rawOtp,
    expiresMinutes: Math.round(OTP_TTL_MS / 60000),
  });

  await emailService.sendMail({
    to: targetEmail,
    subject,
    html,
    text,
  });
}

const REVERTABLE_PROFILE_FIELDS = [
  "fullName",
  "age",
  "gender",
  "state",
  "annualIncome",
  "occupation",
  "category",
  "education",
  "residenceType",
  "isBpl",
  "isMinority",
  "hasDisability",
  "disabilityPercentage",
  "mobile",
  "language",
  "interestedCategories",
  "pendingEmail",
  "pendingEmailOtpHash",
  "pendingEmailOtpExpiresAt",
  "pendingEmailOtpAttempts",
  "pendingEmailOtpLastSentAt",
];

function buildProfileRestoreUpdate(snapshotObj) {
  const $set = {};
  const $unset = {};
  for (const field of REVERTABLE_PROFILE_FIELDS) {
    if (snapshotObj[field] !== undefined) {
      $set[field] = snapshotObj[field];
    } else {
      $unset[field] = 1;
    }
  }
  return {
    ...(Object.keys($set).length ? { $set } : {}),
    ...(Object.keys($unset).length ? { $unset } : {}),
  };
}

const getMyProfile = async (req, res, next) => {
  try {
    const rawUser = await User.findById(req.user._id).lean();

    if (!rawUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.status(200).json({
      success: true,
      user: sanitizeUserResponse(rawUser),
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const updateMyProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select(
      "+pendingEmailOtpHash +pendingEmailOtpExpiresAt +pendingEmailOtpAttempts +pendingEmailOtpLastSentAt"
    );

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
      currentPassword,
      googleCredential,
    } = req.body;

    const normalizedRequestedEmail =
      email !== undefined ? email.trim().toLowerCase() : null;
    const isEmailChangeRequested = Boolean(
      normalizedRequestedEmail && normalizedRequestedEmail !== user.email
    );

    let pendingOtpRaw = null;
    let preEmailChangeSnapshot = null;

    if (isEmailChangeRequested) {
      const reauthResult = await verifyFreshSensitiveReauth({
        user,
        password: currentPassword,
        googleCredential,
        missingPasswordMessage:
          "Please enter your current password to change your email address.",
        invalidPasswordMessage: "Incorrect password. Email change cancelled.",
        missingGoogleMessage:
          "Please complete fresh Google Sign-In verification to change your email address.",
      });
      if (!reauthResult.ok) {
        return res.status(reauthResult.status).json(reauthResult.body);
      }

      const duplicate = await User.findOne({
        email: normalizedRequestedEmail,
        _id: { $ne: user._id },
      })
        .select("_id")
        .lean();
      if (duplicate) {
        return res.status(409).json({
          success: false,
          code: "EMAIL_ALREADY_IN_USE",
          message: "That email address is already registered to another account.",
        });
      }

      if (!emailService.isEmailConfigured()) {
        return res.status(503).json({
          success: false,
          code: "EMAIL_NOT_CONFIGURED",
          message:
            "Email verification delivery is not configured on the server yet. Please configure email delivery settings before changing your email.",
        });
      }

      getOtpHashSecret();

      const now = new Date();
      if (
        user.pendingEmailOtpLastSentAt &&
        now.getTime() - user.pendingEmailOtpLastSentAt.getTime() <
          OTP_RESEND_COOLDOWN_MS
      ) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(
            (OTP_RESEND_COOLDOWN_MS -
              (now.getTime() - user.pendingEmailOtpLastSentAt.getTime())) /
              1000
          )
        );
        return res.status(429).json({
          success: false,
          code: "OTP_COOLDOWN",
          pendingEmail: user.pendingEmail || normalizedRequestedEmail,
          retryAfterSeconds,
          message: `Please wait ${retryAfterSeconds} seconds before requesting another email verification code.`,
        });
      }

      if (!runSyncRateLimiter(emailChangeInitiateLimiter, req, res)) {
        return;
      }

      preEmailChangeSnapshot = user.toObject();
      pendingOtpRaw = generateRegistrationOtp();
      const otpHash = hashRegistrationOtp(
        buildPendingEmailOtpContext(user._id, normalizedRequestedEmail),
        pendingOtpRaw
      );

      // Stage new address in pendingEmail without mutating primary email or emailVerified.
      user.pendingEmail = normalizedRequestedEmail;
      user.pendingEmailOtpHash = otpHash;
      user.pendingEmailOtpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);
      user.pendingEmailOtpAttempts = 0;
      user.pendingEmailOtpLastSentAt = now;
    }

    if (fullName !== undefined) user.fullName = fullName.trim();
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

    if (isEmailChangeRequested && pendingOtpRaw) {
      try {
        await sendPendingEmailOtpEmail({
          userName: user.fullName,
          targetEmail: normalizedRequestedEmail,
          rawOtp: pendingOtpRaw,
        });
      } catch (sendErr) {
        if (preEmailChangeSnapshot) {
          await User.updateOne(
            { _id: user._id },
            buildProfileRestoreUpdate(preEmailChangeSnapshot)
          );
        }
        console.error(
          "[User] Email-change OTP delivery failed:",
          sanitizeErrorForLog(sendErr)
        );
        return res.status(502).json({
          success: false,
          code: "EMAIL_DELIVERY_FAILED",
          message:
            "We could not send a verification code to your new email right now. No changes were saved.",
        });
      }
    }

    const sanitized = sanitizeUserResponse(user);

    if (isEmailChangeRequested) {
      return res.status(200).json({
        success: true,
        requiresEmailChangeOtp: true,
        pendingEmail: normalizedRequestedEmail,
        emailChangeExpiresInSeconds: Math.round(OTP_TTL_MS / 1000),
        emailChangeCooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
        message:
          "Profile saved. Enter the 6-digit verification code sent to your new email address to complete the email change.",
        user: sanitized,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: sanitized,
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "That email address is already registered to another account.",
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const verifyEmailChangeOtp = async (req, res, next) => {
  try {
    const otp =
      typeof req.body?.otp === "string" ? req.body.otp.trim() : "";

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OTP_FORMAT",
        message: "Please enter the 6-digit numeric verification code.",
      });
    }

    getOtpHashSecret();

    const user = await User.findById(req.user._id).select(
      "+pendingEmailOtpHash +pendingEmailOtpExpiresAt +pendingEmailOtpAttempts"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!user.pendingEmail) {
      return res.status(400).json({
        success: false,
        code: "NO_PENDING_EMAIL_CHANGE",
        message: "No pending email change was found for this account.",
      });
    }

    if (Number(user.pendingEmailOtpAttempts || 0) >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        code: "OTP_ATTEMPTS_EXCEEDED",
        remainingAttempts: 0,
        message:
          "Too many incorrect verification attempts. Please request a new code.",
      });
    }

    const now = new Date();
    if (
      !user.pendingEmailOtpHash ||
      !user.pendingEmailOtpExpiresAt ||
      user.pendingEmailOtpExpiresAt <= now
    ) {
      await User.updateOne(
        { _id: user._id, pendingEmailOtpHash: user.pendingEmailOtpHash },
        {
          $unset: {
            pendingEmailOtpHash: 1,
            pendingEmailOtpExpiresAt: 1,
          },
        }
      );
      return res.status(400).json({
        success: false,
        code: "EXPIRED_OTP",
        message: "This verification code has expired. Please request a new code.",
      });
    }

    const reservedAttempt = await User.findOneAndUpdate(
      {
        _id: user._id,
        pendingEmail: user.pendingEmail,
        pendingEmailOtpHash: user.pendingEmailOtpHash,
        pendingEmailOtpAttempts: { $lt: OTP_MAX_ATTEMPTS },
      },
      { $inc: { pendingEmailOtpAttempts: 1 } },
      { returnDocument: "after" }
    ).select("+pendingEmailOtpAttempts");

    if (!reservedAttempt) {
      return res.status(429).json({
        success: false,
        code: "OTP_ATTEMPTS_EXCEEDED",
        remainingAttempts: 0,
        message:
          "Too many incorrect verification attempts. Please request a new code.",
      });
    }

    const otpResult = verifyRegistrationOtpHash(
      buildPendingEmailOtpContext(user._id, user.pendingEmail),
      otp,
      user.pendingEmailOtpHash
    );

    if (!otpResult.valid) {
      const attempts = Number(
        reservedAttempt.pendingEmailOtpAttempts ??
          Number(user.pendingEmailOtpAttempts || 0) + 1
      );
      const remainingAttempts = Math.max(0, OTP_MAX_ATTEMPTS - attempts);

      if (remainingAttempts === 0) {
        return res.status(429).json({
          success: false,
          code: "OTP_ATTEMPTS_EXCEEDED",
          remainingAttempts: 0,
          message:
            "Too many incorrect verification attempts. Please request a new code.",
        });
      }

      return res.status(400).json({
        success: false,
        code: "INVALID_OTP",
        remainingAttempts,
        message: `Incorrect verification code. ${remainingAttempts} attempt${
          remainingAttempts === 1 ? "" : "s"
        } remaining.`,
      });
    }

    // Prevent claiming an email already owned by another account
    const duplicate = await User.findOne({
      email: user.pendingEmail,
      _id: { $ne: user._id },
    })
      .select("_id")
      .lean();

    if (duplicate) {
      await User.updateOne(
        { _id: user._id, pendingEmail: user.pendingEmail },
        {
          $unset: {
            pendingEmail: 1,
            pendingEmailOtpHash: 1,
            pendingEmailOtpExpiresAt: 1,
            pendingEmailOtpAttempts: 1,
            pendingEmailOtpLastSentAt: 1,
          },
        }
      );
      return res.status(409).json({
        success: false,
        code: "EMAIL_ALREADY_IN_USE",
        message: "That email address is already registered to another account.",
      });
    }

    let updatedUser;
    try {
      updatedUser = await User.findOneAndUpdate(
        {
          _id: user._id,
          pendingEmail: user.pendingEmail,
          pendingEmailOtpHash: user.pendingEmailOtpHash,
          pendingEmailOtpExpiresAt: { $gt: now },
          pendingEmailOtpAttempts: { $lte: OTP_MAX_ATTEMPTS },
        },
        {
          $set: {
            email: user.pendingEmail,
            emailVerified: true,
            registrationOtpPending: false,
          },
          $inc: {
            tokenVersion: 1,
          },
          $unset: {
            pendingEmail: 1,
            pendingEmailOtpHash: 1,
            pendingEmailOtpExpiresAt: 1,
            pendingEmailOtpAttempts: 1,
            pendingEmailOtpLastSentAt: 1,
            emailVerificationTokenHash: 1,
            emailVerificationExpiresAt: 1,
            passwordResetTokenHash: 1,
            passwordResetExpiresAt: 1,
          },
        },
        { returnDocument: "after" }
      );
    } catch (updateErr) {
      if (updateErr && updateErr.code === 11000) {
        await User.updateOne(
          { _id: user._id, pendingEmail: user.pendingEmail },
          {
            $unset: {
              pendingEmail: 1,
              pendingEmailOtpHash: 1,
              pendingEmailOtpExpiresAt: 1,
              pendingEmailOtpAttempts: 1,
              pendingEmailOtpLastSentAt: 1,
            },
          }
        );
        return res.status(409).json({
          success: false,
          code: "EMAIL_ALREADY_IN_USE",
          message: "That email address is already registered to another account.",
        });
      }
      throw updateErr;
    }

    if (!updatedUser) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OTP",
        message: "This verification code has already been used or expired.",
      });
    }

    const freshToken = signAuthToken(updatedUser._id, updatedUser.tokenVersion);

    // Best-effort security notice to the previous email address (non-blocking)
    if (user.email && user.email !== updatedUser.email && emailService.isEmailConfigured()) {
      emailService
        .sendMail({
          to: user.email,
          subject: "ClaimIt — Your account email address was updated",
          text: `Hi ${updatedUser.fullName || "there"},\n\nYour ClaimIt account email address was just updated to ${updatedUser.email}. If you did not make this change, please contact claimit.india@gmail.com immediately.\n`,
          html: `<p>Hi ${String(updatedUser.fullName || "there").replace(/[<>&"']/g, "")},</p><p>Your ClaimIt account email address was updated to <strong>${String(updatedUser.email).replace(/[<>&"']/g, "")}</strong>.</p><p>If you did not make this change, please contact support immediately.</p>`,
        })
        .catch((noticeErr) => {
          console.warn(
            "[User] Previous-email security notice failed:",
            sanitizeErrorForLog(noticeErr)
          );
        });
    }

    return res.status(200).json({
      success: true,
      verified: true,
      email: updatedUser.email,
      message: "Email address verified and updated successfully.",
      user: sanitizeUserResponse(updatedUser),
      token: freshToken,
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const resendEmailChangeOtp = async (req, res, next) => {
  try {
    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Email verification delivery is not configured on the server yet.",
      });
    }

    getOtpHashSecret();

    const user = await User.findById(req.user._id).select(
      "+pendingEmailOtpHash +pendingEmailOtpExpiresAt +pendingEmailOtpAttempts +pendingEmailOtpLastSentAt"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!user.pendingEmail) {
      return res.status(400).json({
        success: false,
        code: "NO_PENDING_EMAIL_CHANGE",
        message: "No pending email change was found for this account.",
      });
    }

    const now = new Date();
    if (
      user.pendingEmailOtpLastSentAt &&
      now.getTime() - user.pendingEmailOtpLastSentAt.getTime() <
        OTP_RESEND_COOLDOWN_MS
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(
          (OTP_RESEND_COOLDOWN_MS -
            (now.getTime() - user.pendingEmailOtpLastSentAt.getTime())) /
            1000
        )
      );
      return res.status(429).json({
        success: false,
        code: "OTP_COOLDOWN",
        retryAfterSeconds,
        message: `Please wait ${retryAfterSeconds} seconds before requesting a new code.`,
      });
    }

    const snapshot = user.toObject();
    const rawOtp = generateRegistrationOtp();
    const otpHash = hashRegistrationOtp(
      buildPendingEmailOtpContext(user._id, user.pendingEmail),
      rawOtp
    );

    user.pendingEmailOtpHash = otpHash;
    user.pendingEmailOtpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);
    user.pendingEmailOtpAttempts = 0;
    user.pendingEmailOtpLastSentAt = now;
    await user.save();

    try {
      await sendPendingEmailOtpEmail({
        userName: user.fullName,
        targetEmail: user.pendingEmail,
        rawOtp,
      });
    } catch (sendErr) {
      await User.updateOne(
        { _id: user._id },
        buildProfileRestoreUpdate(snapshot)
      );
      console.error(
        "[User] Resend email-change OTP failed:",
        sanitizeErrorForLog(sendErr)
      );
      return res.status(502).json({
        success: false,
        code: "EMAIL_DELIVERY_FAILED",
        message:
          "Could not send verification code right now. Please try again shortly.",
      });
    }

    return res.status(200).json({
      success: true,
      pendingEmail: user.pendingEmail,
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      message: "A new 6-digit verification code has been sent to your pending email.",
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

const cancelPendingEmailChange = async (req, res, next) => {
  try {
    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $unset: {
          pendingEmail: 1,
          pendingEmailOtpHash: 1,
          pendingEmailOtpExpiresAt: 1,
          pendingEmailOtpAttempts: 1,
          pendingEmailOtpLastSentAt: 1,
        },
      },
      { returnDocument: "after" }
    );

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Pending email change cancelled.",
      user: sanitizeUserResponse(updatedUser),
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const getNotificationPreferences = async (req, res, next) => {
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
    return forwardUnexpectedError(error, req, res, next);
  }
};

const updateNotificationPreferences = async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_REQUEST_BODY",
        message: "Request body must be a valid JSON object.",
      });
    }

    const { notificationPreferences, language } = req.body;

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
    return forwardUnexpectedError(error, req, res, next);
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
            sanitizeErrorForLog(rollbackErr)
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
          verifiedGoogle = await googleVerifier(googleCredential, {
            maxTokenAgeSeconds: 600,
          });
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

        const verifiedGoogleEmail = String(verifiedGoogle.email || "")
          .trim()
          .toLowerCase();
        const storedPrimaryEmail = String(user.email || "")
          .trim()
          .toLowerCase();
        const storedGoogleEmail = String(user.googleEmail || "")
          .trim()
          .toLowerCase();

        const subMatches =
          Boolean(user.googleId) && verifiedGoogle.googleId === user.googleId;
        const emailMatches =
          Boolean(verifiedGoogleEmail) &&
          (verifiedGoogleEmail === storedPrimaryEmail ||
            (user.emailVerified === true &&
              Boolean(storedGoogleEmail) &&
              verifiedGoogleEmail === storedGoogleEmail));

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
      console.error("[User] Account deletion failed:", sanitizeErrorForLog(error));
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
  verifyEmailChangeOtp,
  resendEmailChangeOtp,
  cancelPendingEmailChange,
  getNotificationPreferences,
  updateNotificationPreferences,
  deleteMyAccount,
  _internal: {
    sanitizeUserResponse,
    emailChangeInitiateLimiter,
    detectTransactionSupport,
    deleteUserCascadeAtomic,
    createDeleteAccountHandler,
    setGoogleVerifierForTesting(fn) {
      activeGoogleVerifier = typeof fn === "function" ? fn : verifyGoogleCredential;
    },
  },
};
