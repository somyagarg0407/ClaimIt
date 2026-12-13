const Notification = require("../models/Notification.model");
const EmailDelivery = require("../models/EmailDelivery.model");
const User = require("../models/User.model");
const {
  CATEGORY_TO_PREFERENCE_KEY,
  mergeNotificationPreferences,
} = require("../constants/notification.constants");
const { buildNotificationEmail } = require("../templates/emailTemplates");
const emailService = require("./email.service");

const RETRY_DELAYS_MS = [2 * 60 * 1000, 10 * 60 * 1000];

function getUtcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function getPendingDocumentCount(documents = []) {
  return documents.filter((d) => d.status === "Not Prepared").length;
}

async function attemptEmailDelivery(deliveryId) {
  try {
    const delivery = await EmailDelivery.findById(deliveryId);
    if (!delivery) return null;
    if (delivery.status !== "Pending") return delivery;
    if (delivery.attemptCount >= delivery.maxAttempts) {
      delivery.status = "Failed";
      delivery.nextRetryAt = null;
      await delivery.save();
      return delivery;
    }

    delivery.attemptCount += 1;
    delivery.lastAttemptAt = new Date();

    try {
      const result = await emailService.sendMail({
        to: delivery.recipient,
        subject: delivery.subject,
        html: delivery.html,
        text: delivery.text,
      });

      delivery.status = "Sent";
      delivery.sentAt = new Date();
      delivery.nextRetryAt = null;
      delivery.lastError = "";
      delivery.providerMessageId = result?.messageId || "";
      await delivery.save();
      return delivery;
    } catch (err) {
      delivery.lastError = (err && err.message ? err.message : "Email send failed").slice(
        0,
        500
      );

      if (delivery.attemptCount >= delivery.maxAttempts) {
        delivery.status = "Failed";
        delivery.nextRetryAt = null;
      } else {
        const delayIdx = Math.min(
          delivery.attemptCount - 1,
          RETRY_DELAYS_MS.length - 1
        );
        delivery.status = "Pending";
        delivery.nextRetryAt = new Date(Date.now() + RETRY_DELAYS_MS[delayIdx]);
      }

      await delivery.save();
      return delivery;
    }
  } catch (err) {
    console.error("[NotificationService] attemptEmailDelivery error:", err.message);
    return null;
  }
}

async function processPendingEmailRetries(now = new Date()) {
  const pending = await EmailDelivery.find({
    status: "Pending",
    nextRetryAt: { $lte: now },
  })
    .sort({ nextRetryAt: 1 })
    .limit(25)
    .select("_id attemptCount maxAttempts");

  let processed = 0;
  for (const item of pending) {
    if (item.attemptCount < item.maxAttempts) {
      await attemptEmailDelivery(item._id);
      processed += 1;
    }
  }
  return processed;
}

async function dispatchNotification({
  userId,
  user: providedUser,
  claimId = null,
  schemeId = null,
  schemeName = "",
  title,
  message,
  category,
  priority = "Medium",
  actionUrl = "/my-claims",
  actionLabel = "View Application",
  dedupeKey,
  emailSubject,
  emailTitle,
  emailMessage,
  emailReason,
  skipAsyncTrigger = false,
}) {
  try {
    const user =
      providedUser ||
      (await User.findById(userId).select(
        "fullName email emailVerified notificationPreferences"
      ));

    if (!user) {
      return { skipped: true, reason: "user_not_found" };
    }

    const prefs = mergeNotificationPreferences(user.notificationPreferences);
    const prefKey = CATEGORY_TO_PREFERENCE_KEY[category] || "generalUpdates";
    const channelPref = prefs[prefKey] || { inApp: true, email: false };

    const inAppEnabled = Boolean(channelPref.inApp);
    const emailEnabled = Boolean(channelPref.email);

    if (!inAppEnabled && !emailEnabled) {
      return { skipped: true, reason: "preferences_disabled" };
    }

    let createdNotification = null;

    if (inAppEnabled) {
      try {
        createdNotification = await Notification.create({
          user: user._id,
          claim: claimId || null,
          scheme: schemeId || null,
          title,
          message,
          category,
          priority,
          actionUrl,
          actionLabel,
          dedupeKey,
        });
      } catch (err) {
        if (err && err.code === 11000) {
          return { duplicate: true, skipped: true };
        }
        throw err;
      }
    }

    let emailDelivery = null;

    if (emailEnabled && user.email && user.emailVerified === true) {
      const { subject, html, text } = buildNotificationEmail({
        userName: user.fullName,
        schemeName,
        category,
        title: emailTitle || title,
        message: emailMessage || message,
        actionLabel,
        actionUrl,
        trackerUrl: claimId ? `/my-claims/${claimId}` : "/my-claims",
        subject: emailSubject,
        reasonText: emailReason,
      });

      try {
        emailDelivery = await EmailDelivery.create({
          notification: createdNotification ? createdNotification._id : null,
          user: user._id,
          recipient: user.email,
          subject,
          html,
          text,
          dedupeKey,
          status: "Pending",
          maxAttempts: 3,
        });

        if (!skipAsyncTrigger) {
          setImmediate(() => {
            void attemptEmailDelivery(emailDelivery._id);
          });
        }
      } catch (err) {
        if (err && err.code === 11000) {
          // Duplicate email delivery prevented
          emailDelivery = null;
        } else {
          console.error(
            "[NotificationService] Failed to queue email delivery:",
            err.message
          );
        }
      }
    }

    return {
      notification: createdNotification,
      emailDeliveryId: emailDelivery ? emailDelivery._id : null,
      inAppSent: Boolean(createdNotification),
      emailQueued: Boolean(emailDelivery),
    };
  } catch (err) {
    console.error("[NotificationService] dispatchNotification error:", err.message);
    return { error: err.message };
  }
}

async function notifyClaimStarted({ userId, claim, scheme }) {
  const schemeName = scheme?.name || "Government Scheme";
  const claimUrl = `/my-claims/${claim._id}`;

  const trackingResult = await dispatchNotification({
    userId,
    claimId: claim._id,
    schemeId: scheme?._id || claim.scheme,
    schemeName,
    category: "Application Updates",
    priority: "Medium",
    title: `You're now tracking ${schemeName}`,
    message: `Application tracking has started with status Planning to Apply. Organize your required documents and monitor your steps here.`,
    emailSubject: `Application Tracking Started — ${schemeName}`,
    emailTitle: `Your application tracking has started on ClaimIt.`,
    emailMessage: `You're now tracking ${schemeName} on ClaimIt with status Planning to Apply. Review eligibility, prepare your document checklist, and submit directly on the official portal when ready.`,
    actionUrl: claimUrl,
    actionLabel: "View My Application",
    dedupeKey: `claim-started:${claim._id}`,
  });

  const pendingCount = getPendingDocumentCount(claim.documents || []);
  let pendingResult = null;

  if (pendingCount > 0) {
    const dayKey = getUtcDayKey();
    pendingResult = await dispatchNotification({
      userId,
      claimId: claim._id,
      schemeId: scheme?._id || claim.scheme,
      schemeName,
      category: "Document Reminders",
      priority: "Medium",
      title: "Documents Pending",
      message: `You still have ${pendingCount} document${
        pendingCount === 1 ? "" : "s"
      } to prepare for ${schemeName}.`,
      emailSubject: `Documents Pending — ${schemeName}`,
      emailMessage: `You still have ${pendingCount} document${
        pendingCount === 1 ? "" : "s"
      } left to prepare in your checklist for ${schemeName}. Open your tracker to update document progress.`,
      actionUrl: claimUrl,
      actionLabel: "View My Application",
      dedupeKey: `docs-pending:${claim._id}:${pendingCount}:${dayKey}`,
    });
  }

  return { trackingResult, pendingResult };
}

async function notifyDocumentChecklistUpdated({
  userId,
  claim,
  scheme,
  previousPendingCount,
}) {
  const docs = claim.documents || [];
  if (docs.length === 0) return null;

  const pendingCount = getPendingDocumentCount(docs);
  const schemeName = scheme?.name || "Government Scheme";
  const claimUrl = `/my-claims/${claim._id}`;
  const dayKey = getUtcDayKey();

  // Only fire when transitioning into checklist completion (all docs Ready or Submitted)
  if (pendingCount === 0 && previousPendingCount > 0) {
    return dispatchNotification({
      userId,
      claimId: claim._id,
      schemeId: scheme?._id || claim.scheme,
      schemeName,
      category: "Document Reminders",
      priority: "High",
      title: "Your document checklist is complete.",
      message: `All ${docs.length} required documents for ${schemeName} are marked ready. Note: marking documents ready in ClaimIt does not submit them to the government.`,
      emailSubject: `Document Checklist Complete — ${schemeName}`,
      emailTitle: `You're ready for the next step in your application journey.`,
      emailMessage: `All ${docs.length} required documents in your ClaimIt checklist for ${schemeName} are now marked ready. Please note that marking documents ready in ClaimIt does not mean they have been submitted to the government — submit them on the official portal when you are ready.`,
      actionUrl: claimUrl,
      actionLabel: "View My Application",
      dedupeKey: `docs-complete:${claim._id}:${dayKey}`,
    });
  }

  return null;
}

const STATUS_NOTIFICATION_MESSAGES = {
  "Planning to Apply": (name) =>
    `Your application for ${name} is marked as Planning to Apply.`,
  "Preparing Documents": (name) =>
    `Your application for ${name} is now in Preparing Documents.`,
  "Ready to Submit": (name) =>
    `You marked ${name} as Ready to Submit. Visit the official portal to submit your application.`,
  "Application Submitted": (name) =>
    `You confirmed that your application for ${name} was submitted.`,
  "Under Review": (name) =>
    `Your application for ${name} is now marked as Under Review.`,
  Approved: (name) =>
    `You confirmed that your application for ${name} was approved.`,
  Rejected: (name) =>
    `You confirmed that your application for ${name} was rejected.`,
  "On Hold": (name) =>
    `Your application for ${name} has been placed On Hold.`,
};

async function notifyClaimStatusChanged({
  userId,
  claim,
  scheme,
  previousStatus,
  newStatus,
  timelineEntryId,
}) {
  if (!newStatus || previousStatus === newStatus) return null;

  const schemeName = scheme?.name || "Government Scheme";
  const claimUrl = `/my-claims/${claim._id}`;
  const dayKey = getUtcDayKey();

  const priority = ["Approved", "Rejected", "Application Submitted", "Ready to Submit"].includes(
    newStatus
  )
    ? "High"
    : "Medium";

  const messageBuilder = STATUS_NOTIFICATION_MESSAGES[newStatus];
  const message = messageBuilder
    ? messageBuilder(schemeName)
    : `Your application status for ${schemeName} is now ${newStatus}.`;

  const eventKey = timelineEntryId || `${newStatus}:${claim.timeline?.length || 0}`;

  const statusResult = await dispatchNotification({
    userId,
    claimId: claim._id,
    schemeId: scheme?._id || claim.scheme,
    schemeName,
    category: "Application Updates",
    priority,
    title: "Application Status Updated",
    message,
    emailSubject: `Application Status Updated (${newStatus}) — ${schemeName}`,
    actionUrl: claimUrl,
    actionLabel: "Track Application",
    dedupeKey: `status:${claim._id}:${eventKey}`,
  });

  // Event B: If user moves into Preparing Documents and still has pending docs
  let pendingDocsResult = null;
  if (newStatus === "Preparing Documents") {
    const pendingCount = getPendingDocumentCount(claim.documents || []);
    if (pendingCount > 0) {
      pendingDocsResult = await dispatchNotification({
        userId,
        claimId: claim._id,
        schemeId: scheme?._id || claim.scheme,
        schemeName,
        category: "Document Reminders",
        priority: "Medium",
        title: "Documents Pending",
        message: `You still have ${pendingCount} document${
          pendingCount === 1 ? "" : "s"
        } to prepare for ${schemeName}.`,
        emailSubject: `Documents Pending — ${schemeName}`,
        actionUrl: claimUrl,
        actionLabel: "View My Application",
        dedupeKey: `docs-pending:${claim._id}:${pendingCount}:${dayKey}`,
      });
    }
  }

  // Event E: Marked submitted without Application ID
  let missingAppIdResult = null;
  if (newStatus === "Application Submitted" && !(claim.applicationId || "").trim()) {
    missingAppIdResult = await dispatchNotification({
      userId,
      claimId: claim._id,
      schemeId: scheme?._id || claim.scheme,
      schemeName,
      category: "Important Actions",
      priority: "High",
      title: "Don't forget your application reference number.",
      message: `You marked ${schemeName} as submitted without saving an Application ID. Record your acknowledgement number in your tracker for future reference.`,
      emailSubject: `Save your application acknowledgement details — ${schemeName}`,
      emailTitle: "Save your application acknowledgement details.",
      emailMessage: `You marked your ${schemeName} application as submitted on ClaimIt, but haven't recorded an application reference ID yet. Saving your acknowledgement number helps you check updates on the official portal.`,
      actionUrl: claimUrl,
      actionLabel: "Save Application ID",
      dedupeKey: `missing-app-id:${claim._id}:${dayKey}`,
    });
  }

  return { statusResult, pendingDocsResult, missingAppIdResult };
}

async function notifyDeadlineApproaching({
  userId,
  claim,
  scheme,
  daysRemaining,
  endDate,
}) {
  const schemeName = scheme?.name || "Government Scheme";
  const endDateKey = new Date(endDate).toISOString().slice(0, 10);
  const dayLabel = daysRemaining === 1 ? "1 day" : `${daysRemaining} days`;

  return dispatchNotification({
    userId,
    claimId: claim._id,
    schemeId: scheme._id,
    schemeName,
    category: "Deadline Reminders",
    priority: daysRemaining === 1 ? "High" : "Medium",
    title: "Application Deadline Approaching",
    message: `The application deadline for ${schemeName} is in ${dayLabel}. Visit ClaimIt to review your application progress.`,
    emailSubject: `Application Deadline Approaching — ${schemeName}`,
    emailMessage: `The application deadline for ${schemeName} is approaching (in ${dayLabel}). Visit ClaimIt to review your application progress and document checklist before the deadline passes.`,
    actionUrl: `/schemes/${scheme._id}`,
    actionLabel: "View Scheme",
    dedupeKey: `deadline:${claim._id}:${endDateKey}:${daysRemaining}d`,
    emailReason:
      "You received this deadline reminder because you are actively tracking this scheme on ClaimIt and enabled Deadline Reminders.",
  });
}

async function notifyFollowUpReminder({ userId, claim, scheme, bucketKey }) {
  const schemeName = scheme?.name || "Government Scheme";

  return dispatchNotification({
    userId,
    claimId: claim._id,
    schemeId: scheme?._id || claim.scheme,
    schemeName,
    category: "Follow-up Reminders",
    priority: "Low",
    title: `Follow-up Reminder — ${schemeName}`,
    message: `Your application for ${schemeName} is currently marked as ${claim.status}. Consider checking the official portal for any new requests or updates.`,
    emailSubject: `Application Follow-up Reminder — ${schemeName}`,
    actionUrl: `/my-claims/${claim._id}`,
    actionLabel: "Track Application",
    dedupeKey: `followup:${claim._id}:${bucketKey}`,
    emailReason:
      "You received this periodic follow-up reminder because you have an application marked Submitted or Under Review on ClaimIt.",
  });
}

module.exports = {
  dispatchNotification,
  attemptEmailDelivery,
  processPendingEmailRetries,
  notifyClaimStarted,
  notifyDocumentChecklistUpdated,
  notifyClaimStatusChanged,
  notifyDeadlineApproaching,
  notifyFollowUpReminder,
  _internal: {
    getPendingDocumentCount,
    getUtcDayKey,
  },
};
