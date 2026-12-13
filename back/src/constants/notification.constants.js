const NOTIFICATION_CATEGORIES = [
  "Document Reminders",
  "Application Updates",
  "Deadline Reminders",
  "Follow-up Reminders",
  "Important Actions",
  "System Notifications",
];

const NOTIFICATION_PRIORITIES = ["Low", "Medium", "High"];

const EMAIL_DELIVERY_STATUSES = ["Pending", "Sent", "Failed"];

const DEFAULT_NOTIFICATION_PREFERENCES = {
  applicationUpdates: { inApp: true, email: true },
  documentReminders: { inApp: true, email: true },
  deadlineReminders: { inApp: true, email: true },
  applicationFollowUps: { inApp: true, email: true },
  generalUpdates: { inApp: true, email: false },
};

const PREFERENCE_KEYS = Object.keys(DEFAULT_NOTIFICATION_PREFERENCES);

const CATEGORY_TO_PREFERENCE_KEY = {
  "Application Updates": "applicationUpdates",
  "Important Actions": "applicationUpdates",
  "Document Reminders": "documentReminders",
  "Deadline Reminders": "deadlineReminders",
  "Follow-up Reminders": "applicationFollowUps",
  "System Notifications": "generalUpdates",
};

function mergeNotificationPreferences(raw) {
  const merged = {};
  for (const key of PREFERENCE_KEYS) {
    const def = DEFAULT_NOTIFICATION_PREFERENCES[key];
    const current = raw && raw[key] ? raw[key] : {};
    merged[key] = {
      inApp: typeof current.inApp === "boolean" ? current.inApp : def.inApp,
      email: typeof current.email === "boolean" ? current.email : def.email,
    };
  }
  return merged;
}

module.exports = {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  EMAIL_DELIVERY_STATUSES,
  DEFAULT_NOTIFICATION_PREFERENCES,
  PREFERENCE_KEYS,
  CATEGORY_TO_PREFERENCE_KEY,
  mergeNotificationPreferences,
};
