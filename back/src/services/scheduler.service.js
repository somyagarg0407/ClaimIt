const cron = require("node-cron");
const Claim = require("../models/Claim.model");
const SchedulerLock = require("../models/SchedulerLock.model");
const {
  notifyDeadlineApproaching,
  notifyFollowUpReminder,
  processPendingEmailRetries,
} = require("./notification.service");

const DEADLINE_MILESTONE_DAYS = new Set([7, 3, 1]);
const ACTIVE_TRACKING_STATUSES = [
  "Planning to Apply",
  "Preparing Documents",
  "Ready to Submit",
  "On Hold",
];
const FOLLOW_UP_STATUSES = ["Application Submitted", "Under Review"];
const FOLLOW_UP_MIN_AGE_DAYS = 7;
const SCHEDULER_TIMEZONE = process.env.SCHEDULER_TIMEZONE || "Asia/Kolkata";

function getCalendarDayUtcMs(date, timeZone = SCHEDULER_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(date));

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return Date.UTC(year, month - 1, day);
}

function getDaysRemainingInZone(endDate, now = new Date(), timeZone = SCHEDULER_TIMEZONE) {
  const parsedEnd = new Date(endDate);
  if (Number.isNaN(parsedEnd.getTime())) return null;

  const endDayMs = getCalendarDayUtcMs(parsedEnd, timeZone);
  const todayMs = getCalendarDayUtcMs(now, timeZone);
  return Math.round((endDayMs - todayMs) / 86400000);
}

async function acquireJobLock(jobName, ttlMs = 55 * 1000) {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + ttlMs);

  const lock = await SchedulerLock.findOneAndUpdate(
    {
      jobName,
      $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: { $exists: false } }],
    },
    {
      $set: {
        jobName,
        lockedUntil,
        lastRunAt: now,
      },
    },
    {
      upsert: true,
      new: true,
    }
  ).catch((err) => {
    // Duplicate key means another instance already acquired the lock cleanly
    if (err && err.code === 11000) return null;
    throw err;
  });

  return Boolean(lock);
}

async function runDeadlineRemindersJob(now = new Date(), { skipLock = false } = {}) {
  if (!skipLock) {
    const acquired = await acquireJobLock("deadline-reminders", 10 * 60 * 1000);
    if (!acquired) return { skipped: true, reason: "locked" };
  }

  const activeClaims = await Claim.find({
    status: { $in: ACTIVE_TRACKING_STATUSES },
  })
    .populate("scheme", "name application.endDate application.status")
    .lean();

  let checked = 0;
  let notified = 0;

  for (const claim of activeClaims) {
    const scheme = claim.scheme;
    if (!scheme || !scheme.application || !scheme.application.endDate) continue;
    if (scheme.application.status === "Closed") continue;

    checked += 1;
    const daysRemaining = getDaysRemainingInZone(
      scheme.application.endDate,
      now,
      SCHEDULER_TIMEZONE
    );

    if (daysRemaining === null || daysRemaining < 0) continue;
    if (!DEADLINE_MILESTONE_DAYS.has(daysRemaining)) continue;

    const result = await notifyDeadlineApproaching({
      userId: claim.user,
      claim,
      scheme,
      daysRemaining,
      endDate: scheme.application.endDate,
    });

    if (result && !result.duplicate && !result.skipped) {
      notified += 1;
    }
  }

  return { checked, notified };
}

async function runFollowUpRemindersJob(now = new Date(), { skipLock = false } = {}) {
  if (!skipLock) {
    const acquired = await acquireJobLock("followup-reminders", 10 * 60 * 1000);
    if (!acquired) return { skipped: true, reason: "locked" };
  }

  const cutoff = new Date(
    now.getTime() - FOLLOW_UP_MIN_AGE_DAYS * 24 * 60 * 60 * 1000
  );

  const submittedClaims = await Claim.find({
    status: { $in: FOLLOW_UP_STATUSES },
    updatedAt: { $lte: cutoff },
  })
    .populate("scheme", "name")
    .lean();

  // 7-day rolling bucket key so a user gets at most 1 follow-up reminder per 7 days per claim
  const weekBucket = Math.floor(
    now.getTime() / (FOLLOW_UP_MIN_AGE_DAYS * 24 * 60 * 60 * 1000)
  );

  let checked = 0;
  let notified = 0;

  for (const claim of submittedClaims) {
    if (!claim.scheme) continue;
    checked += 1;

    const result = await notifyFollowUpReminder({
      userId: claim.user,
      claim,
      scheme: claim.scheme,
      bucketKey: String(weekBucket),
    });

    if (result && !result.duplicate && !result.skipped) {
      notified += 1;
    }
  }

  return { checked, notified };
}

async function runEmailRetrySweep(now = new Date(), { skipLock = false } = {}) {
  if (!skipLock) {
    const acquired = await acquireJobLock("email-retry-sweep", 90 * 1000);
    if (!acquired) return { skipped: true, reason: "locked" };
  }

  const processed = await processPendingEmailRetries(now);
  return { processed };
}

let scheduledTasks = [];

function startNotificationSchedulers() {
  if (scheduledTasks.length > 0) return scheduledTasks;

  // Daily deadline reminders at 08:00 IST
  const deadlineTask = cron.schedule(
    "0 8 * * *",
    () => {
      void runDeadlineRemindersJob().catch((err) =>
        console.error("[Scheduler] Deadline reminders failed:", err.message)
      );
    },
    { timezone: SCHEDULER_TIMEZONE }
  );

  // Daily follow-up reminders at 09:30 IST
  const followUpTask = cron.schedule(
    "30 9 * * *",
    () => {
      void runFollowUpRemindersJob().catch((err) =>
        console.error("[Scheduler] Follow-up reminders failed:", err.message)
      );
    },
    { timezone: SCHEDULER_TIMEZONE }
  );

  // Retry failed temporary email deliveries every 2 minutes
  const retryTask = cron.schedule("*/2 * * * *", () => {
    void runEmailRetrySweep().catch((err) =>
      console.error("[Scheduler] Email retry sweep failed:", err.message)
    );
  });

  scheduledTasks = [deadlineTask, followUpTask, retryTask];
  return scheduledTasks;
}

function stopNotificationSchedulers() {
  for (const task of scheduledTasks) {
    task.stop();
  }
  scheduledTasks = [];
}

module.exports = {
  startNotificationSchedulers,
  stopNotificationSchedulers,
  runDeadlineRemindersJob,
  runFollowUpRemindersJob,
  runEmailRetrySweep,
  _internal: {
    getDaysRemainingInZone,
    getCalendarDayUtcMs,
    DEADLINE_MILESTONE_DAYS,
  },
};
