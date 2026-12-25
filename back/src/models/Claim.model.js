const mongoose = require("mongoose");
const {
  CLAIM_STATUSES,
  LEGACY_STATUS_MAP,
  DOCUMENT_STATUSES,
  LEGACY_DOCUMENT_STATUS_MAP,
  normalizeClaimStatus,
  normalizeDocumentStatus,
} = require("../constants/claim.constants");

const ALL_STATUS_VALUES = [
  ...CLAIM_STATUSES,
  ...Object.keys(LEGACY_STATUS_MAP),
];

const ALL_DOCUMENT_STATUS_VALUES = [
  ...DOCUMENT_STATUSES,
  ...Object.keys(LEGACY_DOCUMENT_STATUS_MAP),
];

const claimSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    scheme: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Scheme",
      required: true,
    },

    applicationId: {
      type: String,
      trim: true,
      default: "",
    },

    status: {
      type: String,
      enum: ALL_STATUS_VALUES,
      default: "Planning to Apply",
    },

    documents: [
      {
        name: {
          type: String,
          required: true,
          trim: true,
        },

        status: {
          type: String,
          enum: ALL_DOCUMENT_STATUS_VALUES,
          default: "Not Prepared",
        },

        url: {
          type: String,
          trim: true,
        },

        uploadedAt: {
          type: Date,
        },
      },
    ],

    timeline: [
      {
        event: {
          type: String,
          required: true,
          trim: true,
        },
        description: {
          type: String,
          required: true,
          trim: true,
        },
        createdAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    notes: {
      type: String,
      trim: true,
      default: "",
    },
  },

  {
    timestamps: true,
  }
);

claimSchema.pre("validate", function normalizeLegacyValues() {
  if (this.status) {
    const normalized = normalizeClaimStatus(this.status);
    if (normalized) {
      this.status = normalized;
    }
  }

  if (Array.isArray(this.documents)) {
    for (const doc of this.documents) {
      if (doc && doc.status) {
        const normalizedDoc = normalizeDocumentStatus(doc.status);
        if (normalizedDoc) {
          doc.status = normalizedDoc;
        }
      }
    }
  }
});

claimSchema.index({ user: 1, scheme: 1 }, { unique: true });
claimSchema.index({ user: 1, updatedAt: -1, _id: -1 });
claimSchema.index({ status: 1, updatedAt: 1 });

const Claim = mongoose.model("Claim", claimSchema);

module.exports = Claim;
