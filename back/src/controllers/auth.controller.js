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

    const userData = {
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      notificationPreferences: mergeNotificationPreferences(
        user.notificationPreferences
      ),
    };

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      user: userData,
    });
  } catch (error) {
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

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    const token = jwt.sign(
      {
        _id: user._id,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    const userData = {
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      notificationPreferences: mergeNotificationPreferences(
        user.notificationPreferences
      ),
    };

    return res.status(200).json({
      success: true,
      message: "Login successful",
      user: userData,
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
  verifyEmail,
  resendVerificationEmail,
  _internal: {
    hashVerificationToken,
    createEmailVerificationToken,
  },
};
