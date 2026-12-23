const crypto = require("crypto");
const User = require("../models/User.model");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const {
  mergeNotificationPreferences,
} = require("../constants/notification.constants");
const {
  buildVerificationEmail,
  buildRegistrationOtpEmail,
  buildPasswordResetEmail,
  resolveAbsoluteUrl,
} = require("../templates/emailTemplates");
const emailService = require("../services/email.service");
const { verifyGoogleCredential } = require("../services/googleAuth.service");

const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 5);
const OTP_RESEND_COOLDOWN_MS = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 60) * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "If an account with that email exists, we have sent a password reset link. Please check your inbox and spam folder.";
const GENERIC_OTP_RESEND_MESSAGE =
  "If an unverified registration exists for this email, a new 6-digit verification code has been sent.";

function signAuthToken(userId, tokenVersion = 0) {
  return jwt.sign(
    { _id: userId, tokenVersion: Number(tokenVersion || 0) },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );
}

function serializeAuthUser(user) {
  return {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    profilePicture: user.profilePicture || null,
    authProvider: user.authProvider || "local",
    hasPassword: Boolean(user.password),
    notificationPreferences: mergeNotificationPreferences(
      user.notificationPreferences
    ),
  };
}

const OTP_HASH_PREFIX = "v2";
const MIN_OTP_SECRET_LENGTH = 16;

function getOtpHashSecret() {
  const secret = process.env.OTP_HASH_SECRET;
  if (typeof secret !== "string" || secret.trim().length < MIN_OTP_SECRET_LENGTH) {
    const err = new Error(
      "OTP verification secret is not configured properly on the server."
    );
    err.statusCode = 503;
    err.code = "OTP_CONFIG_ERROR";
    throw err;
  }
  return secret.trim();
}

function generateRegistrationOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashRegistrationOtp(email, otp, existingSalt = null) {
  const secret = getOtpHashSecret();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanOtp = String(otp || "").trim();
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`${OTP_HASH_PREFIX}:${salt}:${normalizedEmail}:${cleanOtp}`)
    .digest("hex");
  return `${OTP_HASH_PREFIX}:${salt}:${digest}`;
}

function verifyRegistrationOtpHash(email, otp, storedHash) {
  if (typeof storedHash !== "string") {
    return { valid: false, incompatibleLegacy: false };
  }
  if (!storedHash.startsWith(`${OTP_HASH_PREFIX}:`)) {
    // Safely invalidate pre-HMAC legacy OTP records instead of crashing or weakening checks
    return { valid: false, incompatibleLegacy: true };
  }
  const parts = storedHash.split(":");
  if (parts.length !== 3) {
    return { valid: false, incompatibleLegacy: false };
  }
  const [, salt, storedDigest] = parts;
  if (!salt || !storedDigest || storedDigest.length !== 64 || !/^[a-f0-9]+$/i.test(storedDigest)) {
    return { valid: false, incompatibleLegacy: false };
  }
  const candidate = hashRegistrationOtp(email, otp, salt);
  const candidateDigest = candidate.split(":")[2];
  const storedBuf = Buffer.from(storedDigest, "hex");
  const candidateBuf = Buffer.from(candidateDigest, "hex");
  if (storedBuf.length !== candidateBuf.length) {
    return { valid: false, incompatibleLegacy: false };
  }
  return {
    valid: crypto.timingSafeEqual(storedBuf, candidateBuf),
    incompatibleLegacy: false,
  };
}

async function sendRegistrationOtpEmailToUser(user, rawOtp) {
  const { subject, html, text } = buildRegistrationOtpEmail({
    userName: user.fullName,
    otp: rawOtp,
    expiresMinutes: Math.round(OTP_TTL_MS / 60000),
  });

  await emailService.sendMail({
    to: user.email,
    subject,
    html,
    text,
  });
}

function hashVerificationToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function createEmailVerificationToken() {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashVerificationToken(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return { rawToken, tokenHash, expiresAt };
}

function createPasswordResetToken() {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashVerificationToken(rawToken);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
  return { rawToken, tokenHash, expiresAt };
}

function validatePasswordStrength(password) {
  if (typeof password !== "string" || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

async function sendPasswordResetEmailToUser(user, rawToken) {
  const resetUrl = resolveAbsoluteUrl(
    `/reset-password?token=${encodeURIComponent(rawToken)}`
  );
  const { subject, html, text } = buildPasswordResetEmail({
    userName: user.fullName,
    resetUrl,
    expiresMinutes: 15,
  });

  await emailService.sendMail({
    to: user.email,
    subject,
    html,
    text,
  });
}

async function sendVerificationEmailToUser(user, rawToken) {
  const verifyUrl = resolveAbsoluteUrl(
    `/verify-email?token=${encodeURIComponent(rawToken)}`
  );
  const { subject, html, text } = buildVerificationEmail({
    userName: user.fullName,
    verifyUrl,
  });

  await emailService.sendMail({
    to: user.email,
    subject,
    html,
    text,
  });
}

const registerUser = async (req, res) => {
  const { fullName, email, password } = req.body || {};

  if (
    typeof fullName !== "string" ||
    fullName.trim().length === 0 ||
    fullName.trim().length > 120
  ) {
    return res.status(400).json({
      success: false,
      message: "Full name is required (up to 120 characters).",
    });
  }

  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 254) {
    return res.status(400).json({
      success: false,
      message: "Please enter a valid email address.",
    });
  }

  const strengthError = validatePasswordStrength(password);
  if (strengthError) {
    return res.status(400).json({
      success: false,
      message: strengthError,
    });
  }

  if (!emailService.isEmailConfigured()) {
    return res.status(503).json({
      success: false,
      code: "EMAIL_NOT_CONFIGURED",
      message:
        "Email verification delivery is not configured on the server yet. Please configure SMTP settings to enable registration.",
    });
  }

  try {
    getOtpHashSecret();
    const existingUser = await User.findOne({ email: normalizedEmail }).select(
      "+registrationOtpLastSentAt"
    );

    if (existingUser && !existingUser.registrationOtpPending) {
      return res.status(409).json({
        success: false,
        message: "User already exists",
      });
    }

    const now = new Date();
    if (
      existingUser &&
      existingUser.registrationOtpPending &&
      existingUser.registrationOtpLastSentAt &&
      now.getTime() - existingUser.registrationOtpLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(
          (OTP_RESEND_COOLDOWN_MS -
            (now.getTime() - existingUser.registrationOtpLastSentAt.getTime())) /
            1000
        )
      );
      return res.status(429).json({
        success: false,
        code: "OTP_COOLDOWN",
        email: normalizedEmail,
        retryAfterSeconds,
        message: `Please wait ${retryAfterSeconds} seconds before requesting a new verification code.`,
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const rawOtp = generateRegistrationOtp();
    const otpHash = hashRegistrationOtp(normalizedEmail, rawOtp);
    const otpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);

    let user;
    let createdNew = false;

    if (existingUser && existingUser.registrationOtpPending) {
      existingUser.fullName = fullName.trim();
      existingUser.password = hashedPassword;
      existingUser.authProvider = "local";
      existingUser.emailVerified = false;
      existingUser.registrationOtpPending = true;
      existingUser.registrationOtpHash = otpHash;
      existingUser.registrationOtpExpiresAt = otpExpiresAt;
      existingUser.registrationOtpAttempts = 0;
      existingUser.registrationOtpLastSentAt = now;
      user = await existingUser.save();
    } else {
      user = await User.create({
        fullName: fullName.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        authProvider: "local",
        emailVerified: false,
        registrationOtpPending: true,
        registrationOtpHash: otpHash,
        registrationOtpExpiresAt: otpExpiresAt,
        registrationOtpAttempts: 0,
        registrationOtpLastSentAt: now,
      });
      createdNew = true;
    }

    try {
      await sendRegistrationOtpEmailToUser(user, rawOtp);
    } catch (sendErr) {
      if (createdNew) {
        await User.deleteOne({ _id: user._id, registrationOtpPending: true });
      } else {
        await User.updateOne(
          { _id: user._id },
          {
            $unset: {
              registrationOtpHash: 1,
              registrationOtpExpiresAt: 1,
            },
          }
        );
      }
      console.error("[Auth] Registration OTP email delivery failed:", sendErr.message);
      return res.status(502).json({
        success: false,
        code: "EMAIL_DELIVERY_FAILED",
        message:
          "We could not send your verification code right now. Please try again shortly.",
      });
    }

    return res.status(201).json({
      success: true,
      requiresOtpVerification: true,
      email: user.email,
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      message:
        "Account created. Enter the 6-digit verification code sent to your email address.",
      user: serializeAuthUser(user),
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
        message: "User already exists",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const verifyRegistrationOtp = async (req, res) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const otp =
      typeof req.body?.otp === "string" ? req.body.otp.trim() : "";

    if (!email || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_INPUT",
        message: "Please provide a valid registered email address.",
      });
    }

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OTP_FORMAT",
        message: "Please enter the 6-digit numeric verification code.",
      });
    }

    const user = await User.findOne({ email }).select(
      "+registrationOtpHash +registrationOtpExpiresAt +registrationOtpAttempts"
    );

    if (!user || !user.registrationOtpPending || user.emailVerified) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OTP",
        message: "Invalid or expired verification code.",
      });
    }

    if (Number(user.registrationOtpAttempts || 0) >= OTP_MAX_ATTEMPTS) {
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
      !user.registrationOtpHash ||
      !user.registrationOtpExpiresAt ||
      user.registrationOtpExpiresAt <= now
    ) {
      await User.updateOne(
        { _id: user._id, registrationOtpHash: user.registrationOtpHash },
        {
          $unset: {
            registrationOtpHash: 1,
            registrationOtpExpiresAt: 1,
          },
        }
      );
      return res.status(400).json({
        success: false,
        code: "EXPIRED_OTP",
        message: "This verification code has expired. Please request a new code.",
      });
    }

    const otpResult = verifyRegistrationOtpHash(
      email,
      otp,
      user.registrationOtpHash
    );

    if (otpResult.incompatibleLegacy) {
      await User.updateOne(
        { _id: user._id, registrationOtpHash: user.registrationOtpHash },
        {
          $unset: {
            registrationOtpHash: 1,
            registrationOtpExpiresAt: 1,
          },
          $set: { registrationOtpAttempts: 0 },
        }
      );
      return res.status(400).json({
        success: false,
        code: "INVALID_OTP",
        message:
          "Your previous verification code format is no longer valid. Please request a new code.",
      });
    }

    if (!otpResult.valid) {
      const incremented = await User.findOneAndUpdate(
        {
          _id: user._id,
          registrationOtpHash: user.registrationOtpHash,
        },
        { $inc: { registrationOtpAttempts: 1 } },
        { returnDocument: "after" }
      ).select("+registrationOtpAttempts");

      const attempts = Number(
        incremented?.registrationOtpAttempts ?? Number(user.registrationOtpAttempts || 0) + 1
      );
      const remainingAttempts = Math.max(0, OTP_MAX_ATTEMPTS - attempts);

      if (remainingAttempts === 0) {
        return res.status(429).json({
          success: false,
          code: "OTP_ATTEMPTS_EXCEEDED",
          remainingAttempts: 0,
          message:
            "Too many incorrect verification attempts. Please request a new verification code.",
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

    const verifiedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        registrationOtpPending: true,
        registrationOtpHash: user.registrationOtpHash,
        registrationOtpExpiresAt: { $gt: now },
        registrationOtpAttempts: { $lt: OTP_MAX_ATTEMPTS },
      },
      {
        $set: {
          emailVerified: true,
          registrationOtpPending: false,
        },
        $unset: {
          registrationOtpHash: 1,
          registrationOtpExpiresAt: 1,
          registrationOtpAttempts: 1,
          registrationOtpLastSentAt: 1,
          emailVerificationTokenHash: 1,
          emailVerificationExpiresAt: 1,
        },
      },
      { returnDocument: "after" }
    );

    if (!verifiedUser) {
      return res.status(400).json({
        success: false,
        code: "INVALID_OTP",
        message: "This verification code has already been used or expired.",
      });
    }

    return res.status(200).json({
      success: true,
      verified: true,
      email: verifiedUser.email,
      message: "Email verified successfully. You can now log in.",
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const resendRegistrationOtp = async (req, res) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!email || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Email verification delivery is not configured on the server yet. Please configure SMTP settings.",
      });
    }

    getOtpHashSecret();

    const user = await User.findOne({ email }).select(
      "+registrationOtpLastSentAt"
    );

    if (!user || !user.registrationOtpPending || user.emailVerified) {
      return res.status(200).json({
        success: true,
        cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
        message: GENERIC_OTP_RESEND_MESSAGE,
      });
    }

    const now = new Date();
    if (
      user.registrationOtpLastSentAt &&
      now.getTime() - user.registrationOtpLastSentAt.getTime() <
        OTP_RESEND_COOLDOWN_MS
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(
          (OTP_RESEND_COOLDOWN_MS -
            (now.getTime() - user.registrationOtpLastSentAt.getTime())) /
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

    const rawOtp = generateRegistrationOtp();
    const otpHash = hashRegistrationOtp(email, rawOtp);
    user.registrationOtpHash = otpHash;
    user.registrationOtpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);
    user.registrationOtpAttempts = 0;
    user.registrationOtpLastSentAt = now;
    await user.save();

    try {
      await sendRegistrationOtpEmailToUser(user, rawOtp);
    } catch (sendErr) {
      await User.updateOne(
        { _id: user._id, registrationOtpHash: otpHash },
        {
          $unset: {
            registrationOtpHash: 1,
            registrationOtpExpiresAt: 1,
          },
        }
      );
      console.error("[Auth] Resend registration OTP failed:", sendErr.message);
      return res.status(502).json({
        success: false,
        code: "EMAIL_DELIVERY_FAILED",
        message:
          "Could not send verification code right now. Please try again shortly.",
      });
    }

    return res.status(200).json({
      success: true,
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      message: "A new 6-digit verification code has been sent to your email.",
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const loginUser = async (req, res) => {
  const { email, password } = req.body || {};

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    return res.status(400).json({
      success: false,
      message: "Valid email and password are required.",
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    if (!user.password) {
      return res.status(401).json({
        success: false,
        message:
          "This account uses Google Sign-In. Please continue with Google to sign in.",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    if (user.registrationOtpPending === true && user.emailVerified !== true) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        email: user.email,
        message:
          "Please verify your email address with the 6-digit OTP before signing in.",
      });
    }

    const token = signAuthToken(user._id, user.tokenVersion);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      user: serializeAuthUser(user),
      token,
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const logoutUser = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;
    const reqTokenVersion =
      req.user?.tokenVersion === undefined ? 0 : req.user.tokenVersion;

    const versionFilter =
      reqTokenVersion === 0
        ? {
            $or: [
              { tokenVersion: 0 },
              { tokenVersion: { $exists: false } },
              { tokenVersion: null },
            ],
          }
        : { tokenVersion: reqTokenVersion };

    const updatedUser = await User.findOneAndUpdate(
      { _id: userId, ...versionFilter },
      { $set: { tokenVersion: reqTokenVersion + 1 } },
      { returnDocument: "after" }
    )
      .select("_id tokenVersion")
      .lean();

    if (!updatedUser) {
      const existing = await User.findById(userId)
        .select("_id tokenVersion")
        .lean();
      if (!existing) {
        return res.status(401).json({
          success: false,
          code: "INVALID_SESSION",
          message: "Session is no longer valid. Please sign in again.",
        });
      }
      // A concurrent logout/reset already bumped tokenVersion beyond reqTokenVersion.
      return res.status(200).json({
        success: true,
        message: "Logged out successfully.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Logged out successfully.",
    });
  } catch (error) {
    return res.status(503).json({
      success: false,
      code: "SERVICE_UNAVAILABLE",
      message:
        "Authentication service is temporarily unavailable. Please try again shortly.",
    });
  }
};

function isVerifiedAndLinkedToGoogle(userDoc, googleId) {
  return Boolean(
    userDoc &&
      userDoc.googleId === googleId &&
      userDoc.emailVerified === true &&
      userDoc.registrationOtpPending !== true &&
      (userDoc.authProvider === "google" || userDoc.authProvider === "both")
  );
}

function createGoogleLinkConflictError() {
  const err = new Error(
    "Unable to complete Google account linking due to a concurrent update. Please try again."
  );
  err.statusCode = 409;
  err.code = "GOOGLE_LINK_CONFLICT";
  return err;
}

async function linkExistingAccountWithGoogle(
  initialUser,
  { googleId, profilePicture }
) {
  let currentUser = initialUser;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (!currentUser) {
      throw createGoogleLinkConflictError();
    }

    // Reject silently overwriting a different Google identity
    if (currentUser.googleId && currentUser.googleId !== googleId) {
      const conflictErr = new Error(
        "This email address is already linked to a different Google account."
      );
      conflictErr.statusCode = 409;
      conflictErr.code = "GOOGLE_ACCOUNT_MISMATCH";
      throw conflictErr;
    }

    // SEC-01: Treat any account that has not verified email ownership before
    // Google linking as unverified/pending and strip any pre-seeded password.
    const isUnverifiedOrPending =
      currentUser.emailVerified !== true ||
      currentUser.registrationOtpPending === true;

    if (isUnverifiedOrPending) {
      const unverifiedSetFields = {
        googleId,
        authProvider: "google",
        emailVerified: true,
        registrationOtpPending: false,
        registrationOtpAttempts: 0,
      };
      if (profilePicture && !currentUser.profilePicture) {
        unverifiedSetFields.profilePicture = profilePicture;
      }

      const updated = await User.findOneAndUpdate(
        {
          _id: currentUser._id,
          $and: [
            {
              $or: [
                { googleId: { $exists: false } },
                { googleId: null },
                { googleId },
              ],
            },
            {
              $or: [
                { emailVerified: { $ne: true } },
                { registrationOtpPending: true },
              ],
            },
          ],
        },
        {
          $set: unverifiedSetFields,
          $unset: {
            password: 1,
            registrationOtpHash: 1,
            registrationOtpExpiresAt: 1,
            registrationOtpLastSentAt: 1,
            emailVerificationTokenHash: 1,
            emailVerificationExpiresAt: 1,
            passwordResetTokenHash: 1,
            passwordResetExpiresAt: 1,
          },
          $inc: {
            tokenVersion: 1,
          },
        },
        { returnDocument: "after" }
      );

      if (isVerifiedAndLinkedToGoogle(updated, googleId)) {
        return updated;
      }

      currentUser = await User.findById(currentUser._id);
      continue;
    }

    // Already verified and already linked to this Google account
    if (currentUser.googleId === googleId) {
      let changed = false;
      if (profilePicture && currentUser.profilePicture !== profilePicture) {
        currentUser.profilePicture = profilePicture;
        changed = true;
      }
      if (!currentUser.authProvider) {
        currentUser.authProvider = currentUser.password ? "both" : "google";
        changed = true;
      }
      if (changed) {
        await currentUser.save();
      }
      if (isVerifiedAndLinkedToGoogle(currentUser, googleId)) {
        return currentUser;
      }
      currentUser = await User.findById(currentUser._id);
      continue;
    }

    // Case B: Already verified local account linking Google — preserve password
    const verifiedSetFields = {
      googleId,
      authProvider: currentUser.password ? "both" : "google",
    };
    if (profilePicture && !currentUser.profilePicture) {
      verifiedSetFields.profilePicture = profilePicture;
    }

    const updated = await User.findOneAndUpdate(
      {
        _id: currentUser._id,
        emailVerified: true,
        registrationOtpPending: { $ne: true },
        $or: [
          { googleId: { $exists: false } },
          { googleId: null },
          { googleId },
        ],
      },
      {
        $set: verifiedSetFields,
        $unset: {
          registrationOtpHash: 1,
          registrationOtpExpiresAt: 1,
          registrationOtpLastSentAt: 1,
          emailVerificationTokenHash: 1,
          emailVerificationExpiresAt: 1,
        },
      },
      { returnDocument: "after" }
    );

    if (isVerifiedAndLinkedToGoogle(updated, googleId)) {
      return updated;
    }

    currentUser = await User.findById(currentUser._id);
  }

  if (currentUser?.googleId && currentUser.googleId !== googleId) {
    const conflictErr = new Error(
      "This email address is already linked to a different Google account."
    );
    conflictErr.statusCode = 409;
    conflictErr.code = "GOOGLE_ACCOUNT_MISMATCH";
    throw conflictErr;
  }

  // Never fall back to returning an unconfirmed or unlinked user after retries are exhausted
  throw createGoogleLinkConflictError();
}

const VALID_GOOGLE_AUTH_MODES = new Set(["login", "register"]);

async function resolveGoogleUserAccount({
  googleId,
  email,
  fullName,
  profilePicture,
  mode = "register",
}) {
  if (!VALID_GOOGLE_AUTH_MODES.has(mode)) {
    const modeErr = new Error("Invalid Google authentication mode.");
    modeErr.statusCode = 400;
    modeErr.code = "INVALID_AUTH_MODE";
    throw modeErr;
  }

  // 1. Existing Google user lookup by googleId
  let user = await User.findOne({ googleId });
  if (user) {
    const linked = await linkExistingAccountWithGoogle(user, {
      googleId,
      profilePicture,
    });
    return { user: linked, isNewUser: false };
  }

  // 2. Existing user lookup by verified email
  user = await User.findOne({ email });
  if (user) {
    const linked = await linkExistingAccountWithGoogle(user, {
      googleId,
      profilePicture,
    });
    return { user: linked, isNewUser: false };
  }

  // 3. Login mode must NEVER silently register a new account
  if (mode === "login") {
    const notFoundErr = new Error(
      "No account found with this Google email. Please register first."
    );
    notFoundErr.statusCode = 404;
    notFoundErr.code = "ACCOUNT_NOT_FOUND";
    throw notFoundErr;
  }

  // 4. Register mode: create new Google account (handling E11000 race safely)
  try {
    user = await User.create({
      fullName,
      email,
      googleId,
      profilePicture,
      authProvider: "google",
      emailVerified: true,
    });
    return { user, isNewUser: true };
  } catch (err) {
    if (err && err.code === 11000) {
      const concurrent = await User.findOne({
        $or: [{ googleId }, { email }],
      });
      if (concurrent) {
        const linked = await linkExistingAccountWithGoogle(concurrent, {
          googleId,
          profilePicture,
        });
        return { user: linked, isNewUser: false };
      }
    }
    throw err;
  }
}

async function linkOrCreateGoogleUser(params) {
  const { user } = await resolveGoogleUserAccount({
    ...params,
    mode: params?.mode || "register",
  });
  return user;
}

const createGoogleAuthHandler =
  ({
    verifier = verifyGoogleCredential,
    defaultMode = "register",
    fixedMode = null,
  } = {}) =>
  async (req, res) => {
    try {
      const { credential, mode: rawMode } = req.body || {};

      if (typeof credential !== "string" || credential.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: "Google credential token is required.",
        });
      }

      let normalizedBodyMode;
      if (rawMode !== undefined) {
        const candidateMode =
          typeof rawMode === "string" ? rawMode.trim().toLowerCase() : "";
        if (!VALID_GOOGLE_AUTH_MODES.has(candidateMode)) {
          return res.status(400).json({
            success: false,
            code: "INVALID_AUTH_MODE",
            message: "Invalid Google authentication mode. Use 'login' or 'register'.",
          });
        }
        normalizedBodyMode = candidateMode;
      }

      // Explicit endpoints (/auth/google/login, /auth/google/register) enforce fixedMode
      // so the request body can never override endpoint semantics.
      const mode = fixedMode || normalizedBodyMode || defaultMode;

      const verifiedProfile = await verifier(credential);
      const { user, isNewUser } = await resolveGoogleUserAccount({
        ...verifiedProfile,
        mode,
      });

      if (!isVerifiedAndLinkedToGoogle(user, verifiedProfile.googleId)) {
        throw createGoogleLinkConflictError();
      }

      const token = signAuthToken(user._id, user.tokenVersion);

      return res.status(200).json({
        success: true,
        message: isNewUser ? "Account created with Google" : "Login successful",
        isNewUser,
        user: serializeAuthUser(user),
        token,
      });
    } catch (error) {
      const statusCode = error?.statusCode || 500;
      return res.status(statusCode).json({
        success: false,
        message:
          statusCode === 500
            ? "Internal Server Error"
            : error.message || "Google authentication failed.",
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  };

const googleAuth = createGoogleAuthHandler({ defaultMode: "register" });
const googleLoginAuth = createGoogleAuthHandler({ fixedMode: "login" });
const googleRegisterAuth = createGoogleAuthHandler({ fixedMode: "register" });

const verifyEmail = async (req, res) => {
  const rawToken = req.query.token || req.body?.token;

  try {
    if (!rawToken || typeof rawToken !== "string") {
      return res.status(400).json({
        success: false,
        message: "Verification token is required.",
      });
    }

    const tokenHash = hashVerificationToken(rawToken.trim());

    const user = await User.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: new Date() },
    }).select("+emailVerificationTokenHash +emailVerificationExpiresAt");

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Verification link is invalid or has expired.",
      });
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Email verified successfully.",
      emailVerified: true,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to verify email.",
    });
  }
};

const resendVerificationEmail = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (user.emailVerified) {
      return res.status(200).json({
        success: true,
        message: "Your email address is already verified.",
        emailVerified: true,
      });
    }

    const { rawToken, tokenHash, expiresAt } = createEmailVerificationToken();
    user.emailVerificationTokenHash = tokenHash;
    user.emailVerificationExpiresAt = expiresAt;
    await user.save();

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "Email service is not configured yet. Please configure SMTP settings on the server.",
      });
    }

    try {
      await sendVerificationEmailToUser(user, rawToken);
      return res.status(200).json({
        success: true,
        message: `Verification link sent to ${user.email}.`,
      });
    } catch (sendErr) {
      console.error("[Auth] Resend verification email failed:", sendErr.message);
      return res.status(502).json({
        success: false,
        message:
          "Could not send verification email right now. Please try again shortly.",
      });
    }
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const forgotPassword = async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();

    if (!email || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (!emailService.isEmailConfigured()) {
      return res.status(503).json({
        success: false,
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Password reset email delivery is not configured on the server yet. Please contact support or configure SMTP settings.",
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(200).json({
        success: true,
        message: GENERIC_FORGOT_PASSWORD_MESSAGE,
      });
    }

    const { rawToken, tokenHash, expiresAt } = createPasswordResetToken();
    user.passwordResetTokenHash = tokenHash;
    user.passwordResetExpiresAt = expiresAt;
    await user.save();

    try {
      await sendPasswordResetEmailToUser(user, rawToken);
    } catch (sendErr) {
      // Clear unsent token without leaking email existence or raw token
      await User.updateOne(
        { _id: user._id, passwordResetTokenHash: tokenHash },
        { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
      );
      console.error("[Auth] Password reset email delivery failed:", sendErr.message);
      return res.status(502).json({
        success: false,
        message:
          "We could not deliver the reset email right now. Please try again shortly.",
      });
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const resetPassword = async (req, res) => {
  try {
    const rawToken = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const password = req.body?.password;
    const confirmPassword = req.body?.confirmPassword;

    if (!rawToken || rawToken.length < 16) {
      return res.status(400).json({
        success: false,
        code: "INVALID_RESET_TOKEN",
        message:
          "This password reset link is invalid or incomplete. Please request a new reset link.",
      });
    }

    const strengthError = validatePasswordStrength(password);
    if (strengthError) {
      return res.status(400).json({
        success: false,
        code: "WEAK_PASSWORD",
        message: strengthError,
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        code: "PASSWORD_MISMATCH",
        message: "Passwords do not match.",
      });
    }

    const tokenHash = hashVerificationToken(rawToken);
    const candidate = await User.findOne({
      passwordResetTokenHash: tokenHash,
    }).select("+passwordResetTokenHash +passwordResetExpiresAt");

    if (!candidate) {
      return res.status(400).json({
        success: false,
        code: "INVALID_RESET_TOKEN",
        message:
          "This password reset link is invalid or has already been used. Please request a new one.",
      });
    }

    const now = new Date();
    if (!candidate.passwordResetExpiresAt || candidate.passwordResetExpiresAt <= now) {
      await User.updateOne(
        { _id: candidate._id, passwordResetTokenHash: tokenHash },
        { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
      );
      return res.status(400).json({
        success: false,
        code: "EXPIRED_RESET_TOKEN",
        message:
          "This password reset link has expired. Please request a new one.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const nextAuthProvider = candidate.googleId
      ? "both"
      : candidate.authProvider || "local";

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: candidate._id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now },
      },
      {
        $set: {
          password: hashedPassword,
          authProvider: nextAuthProvider,
          passwordChangedAt: new Date(),
        },
        $inc: { tokenVersion: 1 },
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
        },
      },
      { returnDocument: "after" }
    );

    if (!updatedUser) {
      return res.status(400).json({
        success: false,
        code: "INVALID_RESET_TOKEN",
        message:
          "This password reset link has already been used or has expired. Please request a new one.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        "Your password has been updated successfully. You can now sign in with your new password.",
    });
  } catch (error) {
    if (error && error.code === "OTP_CONFIG_ERROR") {
      return res.status(503).json({
        success: false,
        code: "OTP_CONFIG_ERROR",
        message: "Email OTP verification is temporarily unavailable on the server.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

module.exports = {
  registerUser,
  verifyRegistrationOtp,
  resendRegistrationOtp,
  loginUser,
  logoutUser,
  googleAuth,
  googleLoginAuth,
  googleRegisterAuth,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
  _internal: {
    hashVerificationToken,
    createEmailVerificationToken,
    sendVerificationEmailToUser,
    generateRegistrationOtp,
    getOtpHashSecret,
    hashRegistrationOtp,
    verifyRegistrationOtpHash,
    sendRegistrationOtpEmailToUser,
    createPasswordResetToken,
    validatePasswordStrength,
    signAuthToken,
    serializeAuthUser,
    resolveGoogleUserAccount,
    linkOrCreateGoogleUser,
    createGoogleAuthHandler,
    GENERIC_FORGOT_PASSWORD_MESSAGE,
    GENERIC_OTP_RESEND_MESSAGE,
    OTP_MAX_ATTEMPTS,
  },
};
