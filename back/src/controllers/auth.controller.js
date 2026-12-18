const crypto = require("crypto");
const User = require("../models/User.model");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const {
  mergeNotificationPreferences,
} = require("../constants/notification.constants");
const {
  buildVerificationEmail,
  resolveAbsoluteUrl,
} = require("../templates/emailTemplates");
const emailService = require("../services/email.service");
const { verifyGoogleCredential } = require("../services/googleAuth.service");

function signAuthToken(userId) {
  return jwt.sign({ _id: userId }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
}

function serializeAuthUser(user) {
  return {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    profilePicture: user.profilePicture || null,
    authProvider: user.authProvider || "local",
    notificationPreferences: mergeNotificationPreferences(
      user.notificationPreferences
    ),
  };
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
  const { fullName, email, password } = req.body;

  try {
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "User already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const { rawToken, tokenHash, expiresAt } = createEmailVerificationToken();

    const user = await User.create({
      fullName,
      email,
      password: hashedPassword,
      authProvider: "local",
      emailVerified: false,
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: expiresAt,
    });

    if (emailService.isEmailConfigured()) {
      setImmediate(() => {
        void sendVerificationEmailToUser(user, rawToken).catch((err) => {
          console.error(
            "[Auth] Verification email failed on register:",
            err.message
          );
        });
      });
    }

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      user: serializeAuthUser(user),
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "User already exists",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const loginUser = async (req, res) => {
  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Invalid email or password",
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
        message: "Invalid credentials",
      });
    }

    const token = signAuthToken(user._id);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      user: serializeAuthUser(user),
      token,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

async function linkOrCreateGoogleUser({
  googleId,
  email,
  fullName,
  profilePicture,
}) {
  // 1. Existing Google user lookup by googleId
  let user = await User.findOne({ googleId });
  if (user) {
    let changed = false;
    if (!user.emailVerified && user.email === email) {
      user.emailVerified = true;
      changed = true;
    }
    if (profilePicture && user.profilePicture !== profilePicture) {
      user.profilePicture = profilePicture;
      changed = true;
    }
    if (!user.authProvider) {
      user.authProvider = user.password ? "both" : "google";
      changed = true;
    }
    if (changed) {
      await user.save();
    }
    return user;
  }

  // 2. Existing user lookup by verified email
  user = await User.findOne({ email });
  if (user) {
    // Reject silently overwriting a different Google identity
    if (user.googleId && user.googleId !== googleId) {
      const err = new Error(
        "This email address is already linked to a different Google account."
      );
      err.statusCode = 409;
      err.code = "GOOGLE_ACCOUNT_MISMATCH";
      throw err;
    }

    user.googleId = googleId;
    user.authProvider = user.password ? "both" : "google";
    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    if (profilePicture && !user.profilePicture) {
      user.profilePicture = profilePicture;
    }
    await user.save();
    return user;
  }

  // 3. Create new Google user (handling simultaneous-request E11000 race safely)
  try {
    user = await User.create({
      fullName,
      email,
      googleId,
      profilePicture,
      authProvider: "google",
      emailVerified: true,
    });
    return user;
  } catch (err) {
    if (err && err.code === 11000) {
      const concurrent = await User.findOne({
        $or: [{ googleId }, { email }],
      });
      if (concurrent) {
        if (concurrent.googleId && concurrent.googleId !== googleId) {
          const conflictErr = new Error(
            "This email address is already linked to a different Google account."
          );
          conflictErr.statusCode = 409;
          conflictErr.code = "GOOGLE_ACCOUNT_MISMATCH";
          throw conflictErr;
        }
        if (!concurrent.googleId) {
          concurrent.googleId = googleId;
          concurrent.authProvider = concurrent.password ? "both" : "google";
          concurrent.emailVerified = true;
          if (profilePicture && !concurrent.profilePicture) {
            concurrent.profilePicture = profilePicture;
          }
          await concurrent.save();
        }
        return concurrent;
      }
    }
    throw err;
  }
}

const createGoogleAuthHandler =
  ({ verifier = verifyGoogleCredential } = {}) =>
  async (req, res) => {
    try {
      const { credential } = req.body || {};

      if (typeof credential !== "string" || credential.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: "Google credential token is required.",
        });
      }

      const verifiedProfile = await verifier(credential);
      const user = await linkOrCreateGoogleUser(verifiedProfile);
      const token = signAuthToken(user._id);

      return res.status(200).json({
        success: true,
        message: "Login successful",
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

const googleAuth = createGoogleAuthHandler();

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
      error: error.message,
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
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports = {
  registerUser,
  loginUser,
  googleAuth,
  verifyEmail,
  resendVerificationEmail,
  _internal: {
    hashVerificationToken,
    createEmailVerificationToken,
    signAuthToken,
    serializeAuthUser,
    linkOrCreateGoogleUser,
    createGoogleAuthHandler,
  },
};
