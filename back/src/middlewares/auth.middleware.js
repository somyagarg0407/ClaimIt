const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User.model");

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }

  const rawUserId = decoded?._id || decoded?.id;
  if (!rawUserId || !mongoose.Types.ObjectId.isValid(String(rawUserId))) {
    return res.status(401).json({
      success: false,
      message: "Invalid authentication token.",
    });
  }

  if (
    decoded.tokenVersion !== undefined &&
    (typeof decoded.tokenVersion !== "number" ||
      !Number.isInteger(decoded.tokenVersion) ||
      decoded.tokenVersion < 0)
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid authentication token.",
    });
  }

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      code: "SERVICE_UNAVAILABLE",
      message:
        "Authentication service is temporarily unavailable. Please try again shortly.",
    });
  }

  let dbUser;
  try {
    dbUser = await User.findById(rawUserId)
      .select("tokenVersion passwordChangedAt emailVerified registrationOtpPending")
      .lean();
  } catch (dbError) {
    return res.status(503).json({
      success: false,
      code: "SERVICE_UNAVAILABLE",
      message:
        "Authentication service is temporarily unavailable. Please try again shortly.",
    });
  }

  if (!dbUser) {
    return res.status(401).json({
      success: false,
      code: "INVALID_SESSION",
      message: "Session is no longer valid. Please sign in again.",
    });
  }

  if (dbUser.registrationOtpPending === true && dbUser.emailVerified !== true) {
    return res.status(403).json({
      success: false,
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address before accessing protected features.",
    });
  }

  const currentVersion = Number.isInteger(dbUser.tokenVersion)
    ? dbUser.tokenVersion
    : 0;
  const tokenVersion =
    decoded.tokenVersion === undefined ? 0 : decoded.tokenVersion;

  if (currentVersion !== tokenVersion) {
    return res.status(401).json({
      success: false,
      code: "SESSION_INVALIDATED",
      message: "Your session is no longer active. Please log in again.",
    });
  }

  if (
    dbUser.passwordChangedAt &&
    (typeof decoded.iat !== "number" ||
      decoded.iat * 1000 < new Date(dbUser.passwordChangedAt).getTime() - 1000)
  ) {
    return res.status(401).json({
      success: false,
      code: "SESSION_INVALIDATED",
      message:
        "Your session has expired after a password change. Please log in again.",
    });
  }

  // Attach the decoded user information to the request object
  req.user = decoded;

  return next();
};

module.exports = protect;