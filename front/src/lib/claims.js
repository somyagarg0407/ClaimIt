import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  FileText,
  PauseCircle,
  Send,
  XCircle,
} from "lucide-react";

const CLAIM_STATUSES = [
  "Planning to Apply",
  "Preparing Documents",
  "Ready to Submit",
  "Application Submitted",
  "Under Review",
  "Approved",
  "Rejected",
  "On Hold",
];

const LEGACY_STATUS_MAP = {
  Submitted: "Application Submitted",
  "Action Required": "Preparing Documents",
  Disbursed: "Approved",
};

const DOCUMENT_STATUSES = ["Not Prepared", "Ready", "Submitted"];

const LEGACY_DOCUMENT_STATUS_MAP = {
  Pending: "Not Prepared",
  Uploaded: "Ready",
  Verified: "Submitted",
  Rejected: "Not Prepared",
};

const CONFIRMATION_REQUIRED_STATUSES = new Set([
  "Application Submitted",
  "Approved",
  "Rejected",
]);

const TRACKER_STAGES = [
  "Planning",
  "Preparing Documents",
  "Ready to Submit",
  "Application Submitted",
  "Under Review",
  "Decision Received",
];

const STATUS_META = {
  "Planning to Apply": {
    icon: Compass,
    badgeVariant: "outline",
    badgeClass: "",
    stageIndex: 0,
    progressPercent: 15,
    description: "Explore eligibility and understand the application process.",
    nextAction: "Review eligibility criteria and required documents.",
    guidance: [
      "Review eligibility requirements and scheme guidelines on the detail page.",
      "Check the official application portal for deadlines and intake dates.",
      "Move status to Preparing Documents once you begin gathering paperwork.",
    ],
  },
  "Preparing Documents": {
    icon: FileText,
    badgeVariant: "soft",
    badgeClass: "",
    stageIndex: 1,
    progressPercent: 35,
    description: "Collect and prepare the required documents.",
    nextAction: "Update your document checklist as each item becomes ready.",
    guidance: [
      "Review every required document in the checklist below.",
      "Update each document to Ready as soon as you have it prepared.",
      "Obtain any missing certificates or supporting proofs if required.",
    ],
  },
  "Ready to Submit": {
    icon: ClipboardCheck,
    badgeVariant: "soft",
    badgeClass: "border-brand-300 dark:border-brand-500/40",
    stageIndex: 2,
    progressPercent: 55,
    description: "Required documents are ready. You can proceed to the official application portal.",
    nextAction: "Open the official portal to submit your application, then confirm here.",
    guidance: [
      "Double-check all prepared documents against the scheme requirements.",
      "Open the official application portal and submit the application yourself.",
      "Once submitted, update your status to Application Submitted and record your reference ID.",
    ],
  },
  "Application Submitted": {
    icon: Send,
    badgeVariant: "solid",
    badgeClass: "",
    stageIndex: 3,
    progressPercent: 75,
    description: "You have confirmed that you submitted your application.",
    nextAction: "Record your application reference ID and monitor official updates.",
    guidance: [
      "Record your application reference or acknowledgement number below.",
      "Keep your acknowledgement receipt and submitted document copies safe.",
      "Monitor the official portal for status changes or verification notices.",
    ],
  },
  "Under Review": {
    icon: Clock,
    badgeVariant: "soft",
    badgeClass: "",
    stageIndex: 4,
    progressPercent: 88,
    description: "Application is awaiting department verification or processing.",
    nextAction: "Check the official portal periodically for verification requests.",
    guidance: [
      "Check the official portal periodically for review progress.",
      "Respond promptly to any official clarification or verification requests.",
      "Update this tracker once you receive a final decision.",
    ],
  },
  Approved: {
    icon: CheckCircle2,
    badgeVariant: "solid",
    badgeClass: "",
    stageIndex: 5,
    progressPercent: 100,
    description: "You have confirmed that your application was approved.",
    nextAction: "Review approval details and follow official benefit instructions.",
    guidance: [
      "Review your official approval details and sanction letter on the portal.",
      "Follow any official post-approval instructions for receiving benefits.",
      "Keep your application ID and notes saved here for future reference.",
    ],
  },
  Rejected: {
    icon: XCircle,
    badgeVariant: "outline",
    badgeClass: "border-gray-300 text-gray-700 dark:border-white/20 dark:text-gray-300",
    stageIndex: null,
    progressPercent: 100,
    description: "You have confirmed that your application was rejected.",
    nextAction: "Review the official rejection reason or appeal options on the portal.",
    guidance: [
      "Check the official rejection reason provided on the government portal.",
      "Review available grievance redressal or appeal procedures, if applicable.",
      "Record the reason in your personal notes in case you plan to reapply.",
    ],
  },
  "On Hold": {
    icon: PauseCircle,
    badgeVariant: "outline",
    badgeClass: "border-gray-300 text-gray-600 dark:border-white/15 dark:text-[#B5B5B5]",
    stageIndex: null,
    progressPercent: 0,
    description: "You have temporarily paused the application process.",
    nextAction: "Resume tracking and update your status when you are ready to continue.",
    guidance: [
      "Record why this application is paused in your personal notes.",
      "Check if any deadlines or document renewals apply before resuming.",
      "Update your status back to Preparing Documents or Ready to Submit when ready.",
    ],
  },
};

const DOCUMENT_STATUS_META = {
  "Not Prepared": {
    badgeVariant: "outline",
    label: "Not Prepared",
  },
  Ready: {
    badgeVariant: "soft",
    label: "Ready",
  },
  Submitted: {
    badgeVariant: "solid",
    label: "Submitted",
  },
};

function normalizeClaimStatus(status) {
  if (CLAIM_STATUSES.includes(status)) return status;
  if (LEGACY_STATUS_MAP[status]) return LEGACY_STATUS_MAP[status];
  return "Planning to Apply";
}

function normalizeDocumentStatus(status) {
  if (DOCUMENT_STATUSES.includes(status)) return status;
  if (LEGACY_DOCUMENT_STATUS_MAP[status]) return LEGACY_DOCUMENT_STATUS_MAP[status];
  return "Not Prepared";
}

function getDocumentStats(documents = []) {
  const total = documents.length;
  let notPrepared = 0;
  let ready = 0;
  let submitted = 0;

  for (const doc of documents) {
    const status = normalizeDocumentStatus(doc.status);
    if (status === "Submitted") submitted += 1;
    else if (status === "Ready") ready += 1;
    else notPrepared += 1;
  }

  const preparedCount = ready + submitted;
  const percent = total > 0 ? Math.round((preparedCount / total) * 100) : 0;

  return {
    total,
    notPrepared,
    ready,
    submitted,
    preparedCount,
    percent,
  };
}

function formatRelativeDate(isoDate) {
  if (!isoDate) return "recently";
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return "recently";

  const diffDays = Math.floor((Date.now() - time) / 86400000);
  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  const weeks = Math.floor(diffDays / 7);
  if (weeks < 5) return `${weeks} week${weeks > 1 ? "s" : ""} ago`;
  const months = Math.floor(diffDays / 30);
  return `${months} month${months > 1 ? "s" : ""} ago`;
}

function formatShortDate(isoDate) {
  if (!isoDate) return "--";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(isoDate) {
  if (!isoDate) return "--";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export {
  CLAIM_STATUSES,
  DOCUMENT_STATUSES,
  CONFIRMATION_REQUIRED_STATUSES,
  TRACKER_STAGES,
  STATUS_META,
  DOCUMENT_STATUS_META,
  normalizeClaimStatus,
  normalizeDocumentStatus,
  getDocumentStats,
  formatRelativeDate,
  formatShortDate,
  formatDateTime,
};
