import {
  AlertCircle,
  Bell,
  CalendarClock,
  ClipboardCheck,
  Clock,
  FileText,
} from "lucide-react";

const NOTIFICATION_FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "read", label: "Read" },
  { key: "Application Updates", label: "Application Updates" },
  { key: "Document Reminders", label: "Document Reminders" },
  { key: "Deadline Reminders", label: "Deadline Reminders" },
  { key: "Follow-up Reminders", label: "Follow-up Reminders" },
];

const CATEGORY_META = {
  "Application Updates": {
    icon: ClipboardCheck,
    badgeVariant: "soft",
  },
  "Document Reminders": {
    icon: FileText,
    badgeVariant: "outline",
  },
  "Deadline Reminders": {
    icon: CalendarClock,
    badgeVariant: "solid",
  },
  "Follow-up Reminders": {
    icon: Clock,
    badgeVariant: "outline",
  },
  "Important Actions": {
    icon: AlertCircle,
    badgeVariant: "solid",
  },
  "System Notifications": {
    icon: Bell,
    badgeVariant: "outline",
  },
};

const PRIORITY_META = {
  High: {
    label: "High",
    className:
      "border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-600/15 dark:text-brand-300",
  },
  Medium: {
    label: "Medium",
    className:
      "border-gray-200 bg-gray-50 text-gray-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#B5B5B5]",
  },
  Low: {
    label: "Low",
    className:
      "border-gray-100 bg-white text-gray-500 dark:border-white/[0.06] dark:bg-transparent dark:text-[#8A8A8A]",
  },
};

const DEFAULT_PREFERENCES = {
  applicationUpdates: { inApp: true, email: true },
  documentReminders: { inApp: true, email: true },
  deadlineReminders: { inApp: true, email: true },
  applicationFollowUps: { inApp: true, email: true },
  generalUpdates: { inApp: true, email: false },
};

const PREFERENCE_ROWS = [
  {
    key: "applicationUpdates",
    label: "Application Updates",
    description:
      "Tracking started, status updates, and missing application reference reminders.",
  },
  {
    key: "documentReminders",
    label: "Document Reminders",
    description:
      "Pending document checklist alerts and checklist completion notices.",
  },
  {
    key: "deadlineReminders",
    label: "Deadline Reminders",
    description:
      "Automatic alerts 14, 7, 3, and 1 day before verified scheme deadlines, plus deadline extension notices for saved and tracked schemes.",
  },
  {
    key: "applicationFollowUps",
    label: "Application Follow-ups",
    description:
      "Periodic reminders to check official portals for submitted or under-review claims.",
  },
  {
    key: "generalUpdates",
    label: "General Updates",
    description:
      "System notices and account-related updates.",
  },
];

export {
  NOTIFICATION_FILTERS,
  CATEGORY_META,
  PRIORITY_META,
  DEFAULT_PREFERENCES,
  PREFERENCE_ROWS,
};
