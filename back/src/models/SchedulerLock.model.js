const mongoose = require("mongoose");

const schedulerLockSchema = new mongoose.Schema(
  {
    jobName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    lockedUntil: {
      type: Date,
      required: true,
    },
    lastRunAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

const SchedulerLock = mongoose.model("SchedulerLock", schedulerLockSchema);

module.exports = SchedulerLock;
