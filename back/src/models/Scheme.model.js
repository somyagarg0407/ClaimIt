const mongoose = require("mongoose");

const schemeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    estimatedBenefit: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: [String],
      required: true,
    },

    eligibility: {
      type: {
        minAge: {
          type: Number,
          min: 0,
        },

        maxAge: {
          type: Number,
          min: 0,
        },

        gender: {
          type: [String],
          default: [],
        },

        states: {
          type: [String],
          default: [],
        },

        occupations: {
          type: [String],
          default: [],
        },

        maxAnnualIncome: {
          type: Number,
          min: 0,
        },

        casteCategories: {
          type: [String],
          default: [],
        },

        education: {
          type: [String],
          default: [],
        },

        excludedStates: {
          type: [String],
          default: undefined,
        },

        minAnnualIncome: {
          type: Number,
          min: 0,
        },

        additionalConditions: {
          type: [String],
          default: undefined,
        },

        ruralUrban: {
          type: String,
          enum: ["Rural", "Urban", "Both"],
        },

        bplRequired: {
          type: Boolean,
        },

        disabilityCriteria: {
          type: {
            required: { type: Boolean },
            minPercentage: { type: Number, min: 0, max: 100 },
            description: { type: String, trim: true },
          },
          _id: false,
          default: undefined,
        },

        minorityCriteria: {
          type: {
            required: { type: Boolean },
            communities: { type: [String], default: undefined },
            description: { type: String, trim: true },
          },
          _id: false,
          default: undefined,
        },

        landOwnership: {
          type: {
            required: { type: Boolean },
            minAcres: { type: Number, min: 0 },
            maxAcres: { type: Number, min: 0 },
            maxHectares: { type: Number, min: 0 },
            description: { type: String, trim: true },
          },
          _id: false,
          default: undefined,
        },

        incomeBasis: {
          type: String,
          enum: ["individual", "household"],
        },

        incomeTiers: {
          type: [
            {
              _id: false,
              label: { type: String, trim: true },
              minAnnualIncome: { type: Number, min: 0 },
              maxAnnualIncome: { type: Number, min: 0 },
              benefit: { type: String, trim: true },
              description: { type: String, trim: true },
            },
          ],
          default: undefined,
        },

        exclusions: {
          type: [String],
          default: undefined,
        },

        orBranches: {
          type: [
            {
              _id: false,
              label: { type: String, trim: true },
              conditions: { type: mongoose.Schema.Types.Mixed },
            },
          ],
          default: undefined,
        },

        unverifiedConditions: {
          type: [String],
          default: undefined,
        },
      },

      required: true,
    },

    requiredDocuments: {
      type: [String],
      required: true,
    },

    application: {
      type: {
        startDate: Date,

        endDate: Date,

        previousEndDate: Date,

        deadlineUpdatedAt: Date,

        deadlineType: {
          type: String,
          enum: ["fixed", "rolling", "seasonal", "unknown"],
          default: "unknown",
        },

        deadlineVerified: {
          type: Boolean,
          default: false,
        },

        deadlineSource: {
          type: String,
          trim: true,
        },

        deadlineLastCheckedAt: Date,

        processingTime: String,

        status: {
          type: String,
          enum: ["Active", "Upcoming", "Closed"],
          required: true,
        },
      },

      required: true,
    },

    description: {
      type: {
        shortDescription: {
          type: String,
          required: true,
          trim: true,
        },

        fullDescription: {
          type: String,
          required: true,
          trim: true,
        },
      },

      required: true,
    },

    department: {
      type: String,
      required: true,
      trim: true,
    },

    officialLinks: {
      type: {
        officialWebsite: {
          type: String,
          required: true,
          trim: true,
        },

        applicationPortal: {
          type: String,
          required: true,
          trim: true,
        },
      },

      required: true,
    },

    tags: {
      type: [String],
      required: true,
    },

    featured: {
      type: Boolean,
      default: false,
    },

    sourceVerification: {
      verificationStatus: {
        type: String,
        enum: ["verified", "needs_review", "incomplete", "unverified"],
      },
      sourceUrl: {
        type: String,
        trim: true,
      },
      verifiedAt: {
        type: Date,
      },
      lastVerifiedDate: {
        type: Date,
      },
      mySchemeUrl: {
        type: String,
        trim: true,
      },
      additionalVerificationUrl: {
        type: String,
        trim: true,
      },
      auditNotes: {
        type: String,
        trim: true,
      },
    },
  },

  {
    timestamps: true,
  }
);

schemeSchema.index({ "application.status": 1, createdAt: -1 });
schemeSchema.index({ "application.status": 1, "application.endDate": 1, "application.deadlineType": 1 });
schemeSchema.index({ "application.status": 1, category: 1, createdAt: -1 });
schemeSchema.index({ "application.status": 1, featured: 1, createdAt: -1 });
schemeSchema.index({ "application.status": 1, "application.deadlineVerified": 1, "application.endDate": 1 });

const Scheme = mongoose.model("Scheme", schemeSchema);

module.exports = Scheme;