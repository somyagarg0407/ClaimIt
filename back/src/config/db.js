const mongoose = require("mongoose");
const { redactSensitiveText } = require("../middlewares/errorHandler.middleware");

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

const connectDB = async (uri = process.env.MONGO_URI) => {
  if (!uri || typeof uri !== "string" || !uri.trim()) {
    throw new Error("MONGO_URI is required to connect to MongoDB.");
  }

  const parsedMaxPool = Number(process.env.MONGO_MAX_POOL_SIZE);
  const parsedMinPool = Number(process.env.MONGO_MIN_POOL_SIZE);
  const maxPoolSize =
    Number.isInteger(parsedMaxPool) && parsedMaxPool >= 5 ? parsedMaxPool : 20;
  const minPoolSize =
    Number.isInteger(parsedMinPool) && parsedMinPool >= 0 && parsedMinPool <= maxPoolSize
      ? parsedMinPool
      : 2;

  try {
    await mongoose.connect(uri.trim(), {
      maxPoolSize,
      minPoolSize,
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      family: 4,
    });

    console.log("[DB] MongoDB connected successfully");
    return mongoose.connection;
  } catch (error) {
    const safeMsg = redactSensitiveText(
      error?.message || "MongoDB connection error"
    );
    console.error("[DB] MongoDB connection failed:", safeMsg);
    throw error;
  }
};

const disconnectDB = async () => {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
};

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.disconnectDB = disconnectDB;
module.exports.isDatabaseConnected = isDatabaseConnected;
