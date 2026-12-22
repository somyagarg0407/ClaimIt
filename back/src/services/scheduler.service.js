const cron = require("node-cron");
const Claim = require("../models/Claim.model");
const SavedScheme = require("../models/SavedScheme.model");
const Scheme = require("../models/Scheme.model");
const SchedulerLock = require("../models/SchedulerLock.model");
const User = require("../models/User.model");
const { normalizeClaimStatus } = require("../constants/claim.constants");
const {
  notifyDeadlineApproaching,
  notifyDeadlineExtended,
  notifyFollowUpReminder,
  processPendingEmailRetries,
} = require("./notification.service");

const DEADLINE_MILESTONE_DAYS = new Set([14, 7, 3, 1]);
const DEADLINE_MILESTONES_ASC = [1, 3, 7, 14];
const UNVERIFIED_SOURCE_STATUSES = new Set([
  "needs_review",
  "incomplete",
  "unverified",
]);
const NON_FIXED_DEADLINE_TYPES = new Set(["rolling", "seasonal"]);
const ACTIVE_TRACKING_STATUSES = [
  "Planning to Apply",
  "Preparing Documents",
  "Ready to Submit",
  "On Hold",
];
const ACTIVE_TRACKING_STATUS_SET = new Set(ACTIVE_TRACKING_STATUSES);
const FOLLOW_UP_STATUSES = ["Application Submitted", "Under Review"];
const FOLLOW_UP_MIN_AGE_DAYS = 7;
const EXTENSION_SWEEP_WINDOW_DAYS = 7;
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

function isVerifiedSchemeDeadline(scheme, now = new Date()) {
  if (!scheme || !scheme.application) {
    return { valid: false, reason: "missing_application" };
  }
  if (scheme.application.status === "Closed") {
    return { valid: false, reason: "scheme_closed" };
  }
  if (NON_FIXED_DEADLINE_TYPES.has(scheme.application.deadlineType)) {
    return { valid: false, reason: "non_fixed_deadline" };
  }
  if (scheme.application.deadlineVerified !== true) {
    return { valid: false, reason: "unverified_deadline" };
  }
  if (UNVERIFIED_SOURCE_STATUSES.has(scheme.sourceVerification?.verificationStatus)) {
    return { valid: false, reason: "unverified_source" };
  }
  if (!scheme.application.endDate) {
    return { valid: false, reason: "missing_end_date" };
  }

  const parsedEnd = new Date(scheme.application.endDate);
  if (Number.isNaN(parsedEnd.getTime())) {
    return { valid: false, reason: "invalid_end_date" };
  }

  const daysRemaining = getDaysRemainingInZone(parsedEnd, now, SCHEDULER_TIMEZONE);
  if (daysRemaining === null || daysRemaining < 0) {
    return { valid: false, reason: "expired_deadline" };
  }

  return {
    valid: true,
    endDate: parsedEnd,
    daysRemaining,
    deadlineType: scheme.application.deadlineType || "fixed",
  };
}

function resolveDeadlineMilestone(daysRemaining, { endDate, trackedSince } = {}) {
  if (daysRemaining === null || daysRemaining < 0) return null;

  if (DEADLINE_MILESTONE_DAYS.has(daysRemaining)) {
    return daysRemaining;
  }

  // Catch up missed milestones after backend downtime ONLY if the user was
  // already tracking/saving the scheme on or before the missed milestone day.
  if (!trackedSince || !endDate || daysRemaining >= 14) {
    return null;
  }

  let missedMilestone = null;
  if (daysRemaining === 0) missedMilestone = 1;
  else if (daysRemaining === 2) missedMilestone = 3;
  else if (daysRemaining >= 4 && daysRemaining <= 6) missedMilestone = 7;
  else if (daysRemaining >= 8 && daysRemaining <= 13) missedMilestone = 14;

  if (!missedMilestone) return null;

  const trackedDaysBeforeDeadline = getDaysRemainingInZone(
    endDate,
    trackedSince,
    SCHEDULER_TIMEZONE
  );
  if (
    trackedDaysBeforeDeadline !== null &&
    trackedDaysBeforeDeadline >= missedMilestone
  ) {
    return missedMilestone;
  }

  return null;
}

async function collectDeadlineAudienceByScheme(schemeIds) {
  if (!Array.isArray(schemeIds) || schemeIds.length === 0) {
    return new Map();
  }

  const [claims, savedSchemes] = await Promise.all([
    Claim.find({ scheme: { $in: schemeIds } })
      .select("user scheme status documents createdAt")
      .lean(),
    SavedScheme.find({ scheme: { $in: schemeIds } })
      .select("user scheme createdAt")
      .lean(),
  ]);

  const byUserScheme = new Map();

  for (const claim of claims) {
    if (!claim?.user || !claim?.scheme) continue;
    const key = `${String(claim.user)}:${String(claim.scheme)}`;
    const normalizedStatus = normalizeClaimStatus(claim.status) || claim.status;
    const isActive = ACTIVE_TRACKING_STATUS_SET.has(normalizedStatus);
    const existing = byUserScheme.get(key);

    if (!existing) {
      byUserScheme.set(key, {
        userId: claim.user,
        schemeId: claim.scheme,
        claim: isActive ? claim : null,
        isActiveClaim: isActive,
        saved: null,
        trackedSince: isActive ? claim.createdAt || null : null,
      });
    } else if (isActive && !existing.isActiveClaim) {
      // If multiple claims somehow exist for the same (user, scheme), retain one active claim
      existing.claim = claim;
      existing.isActiveClaim = true;
      existing.trackedSince = claim.createdAt || existing.trackedSince;
    }
  }

  for (const saved of savedSchemes) {
    if (!saved?.user || !saved?.scheme) continue;
    const key = `${String(saved.user)}:${String(saved.scheme)}`;
    const existing = byUserScheme.get(key);
    if (existing) {
      existing.saved = saved;
      if (
        saved.createdAt &&
        (!existing.trackedSince ||
          new Date(saved.createdAt).getTime() < new Date(existing.trackedSince).getTime())
      ) {
        existing.trackedSince = saved.createdAt;
      }
    } else {
      byUserScheme.set(key, {
        userId: saved.user,
        schemeId: saved.scheme,
        claim: null,
        isActiveClaim: false,
        saved,
        trackedSince: saved.createdAt || null,
      });
    }
  }

  const eligibleEntries = [];
  const userIdSet = new Set();

  for (const entry of byUserScheme.values()) {
    // Active claim (with or without SavedScheme) -> consolidated active-claim reminder.
    // SavedScheme with NO claim or only a terminal claim -> saved-scheme reminder (no claim context).
    // Terminal claim ONLY (no SavedScheme, no active claim) -> suppressed.
    if (!entry.isActiveClaim && !entry.saved) {
      continue;
    }

    const selectedClaim = entry.isActiveClaim ? entry.claim : null;
    const trackedSince = entry.isActiveClaim
      ? entry.trackedSince
      : entry.saved?.createdAt || null;

    eligibleEntries.push({
      userId: entry.userId,
      schemeId: entry.schemeId,
      claim: selectedClaim,
      trackedSince,
    });
    userIdSet.add(String(entry.userId));
  }

  const users =
    userIdSet.size > 0
      ? await User.find({ _id: { $in: [...userIdSet] } })
          .select("fullName email emailVerified notificationPreferences")
          .lean()
      : [];
  const usersById = new Map(users.map((u) => [String(u._id), u]));

  const audienceByScheme = new Map();
  for (const entry of eligibleEntries) {
    const schemeKey = String(entry.schemeId);
    if (!audienceByScheme.has(schemeKey)) {
      audienceByScheme.set(schemeKey, []);
    }
    audienceByScheme.get(schemeKey).push({
      userId: entry.userId,
      user: usersById.get(String(entry.userId)) || null,
      claim: entry.claim,
      trackedSince: entry.trackedSince,
    });
  }

  return audienceByScheme;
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
      returnDocument: "after",
    }
  ).catch((err) => {
    // Duplicate key means another instance already acquired the lock cleanly
    if (err && err.code === 11000) return null;
    throw err;
  });

  return Boolean(lock);
}

async function notifyAffectedUsersOfExtension(scheme, previousEndDate, newEndDate) {
  const audienceMap = await collectDeadlineAudienceByScheme([scheme._id]);
  const targets = audienceMap.get(String(scheme._id)) || [];

  let notified = 0;
  for (const target of targets) {
    const res = await notifyDeadlineExtended({
      userId: target.userId,
      user: target.user,
      claim: target.claim,
      scheme,
      previousEndDate,
      newEndDate,
    });
    if (res && !res.duplicate && !res.skipped && !res.error) {
      notified += 1;
    }
  }
  return notified;
}

async function applyVerifiedSchemeDeadlineUpdate(
  schemeId,
  {
    newEndDate,
    deadlineType = "fixed",
    deadlineVerified = true,
    deadlineSource = "",
    deadlineLastCheckedAt = new Date(),
    notifyUsers = true,
    now = new Date(),
  } = {}
) {
  if (deadlineVerified !== true || NON_FIXED_DEADLINE_TYPES.has(deadlineType)) {
    return { updated: false, reason: "unverified_or_non_fixed_deadline", notifiedCount: 0 };
  }

  const parsedNewEnd = new Date(newEndDate);
  if (Number.isNaN(parsedNewEnd.getTime())) {
    return { updated: false, reason: "invalid_new_end_date", notifiedCount: 0 };
  }

  const existing = await Scheme.findById(schemeId).lean();
  if (!existing) {
    return { updated: false, reason: "scheme_not_found", notifiedCount: 0 };
  }

  const oldEndRaw = existing.application?.endDate;
  const oldEndParsed = oldEndRaw ? new Date(oldEndRaw) : null;
  const hasValidOldEnd =
    Boolean(oldEndParsed) && !Number.isNaN(oldEndParsed.getTime());

  const wasPreviouslyVerified =
    existing.application?.deadlineVerified === true &&
    !NON_FIXED_DEADLINE_TYPES.has(existing.application?.deadlineType) &&
    !UNVERIFIED_SOURCE_STATUSES.has(existing.sourceVerification?.verificationStatus) &&
    hasValidOldEnd;

  const newDayMs = getCalendarDayUtcMs(parsedNewEnd, SCHEDULER_TIMEZONE);
  const oldDayMs = hasValidOldEnd
    ? getCalendarDayUtcMs(oldEndParsed, SCHEDULER_TIMEZONE)
    : null;
  const todayMs = getCalendarDayUtcMs(now, SCHEDULER_TIMEZONE);

  const isExtension =
    Boolean(wasPreviouslyVerified) &&
    oldDayMs !== null &&
    newDayMs > oldDayMs &&
    newDayMs >= todayMs;

  const setUpdate = {
    "application.endDate": parsedNewEnd,
    "application.deadlineType": deadlineType,
    "application.deadlineVerified": true,
    "application.deadlineLastCheckedAt": new Date(deadlineLastCheckedAt),
  };

  if (deadlineSource) {
    setUpdate["application.deadlineSource"] = String(deadlineSource).trim();
  }
  if (hasValidOldEnd && oldDayMs !== newDayMs) {
    setUpdate["application.previousEndDate"] = oldEndParsed;
    setUpdate["application.deadlineUpdatedAt"] = new Date(now);
  }

  const updatedScheme = await Scheme.findByIdAndUpdate(
    existing._id,
    { $set: setUpdate },
    { returnDocument: "after" }
  ).lean();

  let notifiedCount = 0;
  if (notifyUsers && isExtension && updatedScheme) {
    notifiedCount = await notifyAffectedUsersOfExtension(
      updatedScheme,
      oldEndParsed,
      parsedNewEnd
    );
  }

  return {
    updated: true,
    extended: isExtension,
    notifiedCount,
    scheme: updatedScheme,
  };
}

async function runDeadlineExtensionSweep(now = new Date()) {
  const windowStart = new Date(
    now.getTime() - EXTENSION_SWEEP_WINDOW_DAYS * 24 * 60 * 60 * 1000
  );

  const extendedSchemes = await Scheme.find({
    "application.status": { $ne: "Closed" },
    "application.deadlineVerified": true,
    "application.deadlineType": { $nin: [...NON_FIXED_DEADLINE_TYPES] },
    "application.endDate": { $ne: null },
    "application.previousEndDate": { $ne: null },
    "application.deadlineUpdatedAt": { $gte: windowStart },
    "sourceVerification.verificationStatus": { $nin: [...UNVERIFIED_SOURCE_STATUSES] },
  })
    .select("name application sourceVerification")
    .lean();

  if (extendedSchemes.length === 0) {
    return { checked: 0, notified: 0 };
  }

  const todayMs = getCalendarDayUtcMs(now, SCHEDULER_TIMEZONE);
  const validExtended = extendedSchemes.filter((scheme) => {
    const check = isVerifiedSchemeDeadline(scheme, now);
    if (!check.valid) return false;
    const prev = new Date(scheme.application.previousEndDate);
    if (Number.isNaN(prev.getTime())) return false;
    const prevMs = getCalendarDayUtcMs(prev, SCHEDULER_TIMEZONE);
    const nextMs = getCalendarDayUtcMs(check.endDate, SCHEDULER_TIMEZONE);
    return nextMs > prevMs && nextMs >= todayMs;
  });

  if (validExtended.length === 0) {
    return { checked: 0, notified: 0 };
  }

  const audienceMap = await collectDeadlineAudienceByScheme(
    validExtended.map((s) => s._id)
  );

  let notified = 0;
  for (const scheme of validExtended) {
    const targets = audienceMap.get(String(scheme._id)) || [];
    for (const target of targets) {
      const res = await notifyDeadlineExtended({
        userId: target.userId,
        user: target.user,
        claim: target.claim,
        scheme,
        previousEndDate: scheme.application.previousEndDate,
        newEndDate: scheme.application.endDate,
      });
      if (res && !res.duplicate && !res.skipped && !res.error) {
        notified += 1;
      }
    }
  }

  return { checked: validExtended.length, notified };
}

async function runDeadlineRemindersJob(now = new Date(), { skipLock = false } = {}) {
  if (!skipLock) {
    const acquired = await acquireJobLock("deadline-reminders", 10 * 60 * 1000);
    if (!acquired) return { skipped: true, reason: "locked" };
  }

  // Only inspect schemes that declare a verified non-rolling closing deadline
  const candidateSchemes = await Scheme.find({
    "application.status": { $ne: "Closed" },
    "application.deadlineVerified": true,
    "application.deadlineType": { $nin: [...NON_FIXED_DEADLINE_TYPES] },
    "application.endDate": { $ne: null },
    "sourceVerification.verificationStatus": { $nin: [...UNVERIFIED_SOURCE_STATUSES] },
  })
    .select("name requiredDocuments application sourceVerification")
    .lean();

  const verifiedSchemes = [];
  const validationBySchemeId = new Map();

  for (const scheme of candidateSchemes) {
    const check = isVerifiedSchemeDeadline(scheme, now);
    if (check.valid) {
      verifiedSchemes.push(scheme);
      validationBySchemeId.set(String(scheme._id), check);
    }
  }

  let checked = 0;
  let notified = 0;

  if (verifiedSchemes.length > 0) {
    const audienceByScheme = await collectDeadlineAudienceByScheme(
      verifiedSchemes.map((s) => s._id)
    );

    for (const scheme of verifiedSchemes) {
      const check = validationBySchemeId.get(String(scheme._id));
      const targets = audienceByScheme.get(String(scheme._id)) || [];

      for (const target of targets) {
        checked += 1;
        const milestoneDays = resolveDeadlineMilestone(check.daysRemaining, {
          endDate: check.endDate,
          trackedSince: target.trackedSince,
        });
        if (!milestoneDays) continue;

        const result = await notifyDeadlineApproaching({
          userId: target.userId,
          user: target.user,
          claim: target.claim,
          scheme,
          daysRemaining: check.daysRemaining,
          milestoneDays,
          endDate: check.endDate,
        });

        if (result && !result.duplicate && !result.skipped && !result.error) {
          notified += 1;
        }
      }
    }
  }

  const extensionSweep = await runDeadlineExtensionSweep(now);
  notified += extensionSweep.notified || 0;

  return {
    checked,
    notified,
    extensionsChecked: extensionSweep.checked || 0,
    extensionsNotified: extensionSweep.notified || 0,
  };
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

function startNotificationSchedulers({
  runStartupCatchUp = process.env.NODE_ENV !== "test",
} = {}) {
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

  if (runStartupCatchUp) {
    setImmediate(() => {
      void runDeadlineRemindersJob().catch((err) =>
        console.error("[Scheduler] Startup deadline catch-up failed:", err.message)
      );
    });
  }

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
  runDeadlineExtensionSweep,
  runFollowUpRemindersJob,
  runEmailRetrySweep,
  applyVerifiedSchemeDeadlineUpdate,
  _internal: {
    getDaysRemainingInZone,
    getCalendarDayUtcMs,
    isVerifiedSchemeDeadline,
    resolveDeadlineMilestone,
    collectDeadlineAudienceByScheme,
    DEADLINE_MILESTONE_DAYS,
    DEADLINE_MILESTONES_ASC,
  },
};
