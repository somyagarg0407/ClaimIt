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

function normalizeClaimStatus(status) {
  if (CLAIM_STATUSES.includes(status)) return status;
  if (LEGACY_STATUS_MAP[status]) return LEGACY_STATUS_MAP[status];
  return null;
}

function normalizeDocumentStatus(status) {
  if (DOCUMENT_STATUSES.includes(status)) return status;
  if (LEGACY_DOCUMENT_STATUS_MAP[status]) return LEGACY_DOCUMENT_STATUS_MAP[status];
  return null;
}

module.exports = {
  CLAIM_STATUSES,
  LEGACY_STATUS_MAP,
  DOCUMENT_STATUSES,
  LEGACY_DOCUMENT_STATUS_MAP,
  normalizeClaimStatus,
  normalizeDocumentStatus,
};
