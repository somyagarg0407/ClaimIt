const mongoose = require("mongoose");
const Claim = require("../models/Claim.model");
const Scheme = require("../models/Scheme.model");
const {
  CLAIM_STATUSES,
  DOCUMENT_STATUSES,
  normalizeClaimStatus,
  normalizeDocumentStatus,
} = require("../constants/claim.constants");
const notificationService = require("../services/notification.service");

const SCHEME_POPULATE_FIELDS =
  "name estimatedBenefit category department officialLinks application.processingTime application.status requiredDocuments description.shortDescription";

function serializeClaim(claimDoc) {
  const obj =
    typeof claimDoc.toObject === "function"
      ? claimDoc.toObject()
      : { ...claimDoc };

  return {
    ...obj,
    status: normalizeClaimStatus(obj.status) || "Planning to Apply",
    applicationId: obj.applicationId || "",
    notes: obj.notes || "",
    documents: Array.isArray(obj.documents)
      ? obj.documents.map((doc) => ({
          ...doc,
          status: normalizeDocumentStatus(doc.status) || "Not Prepared",
        }))
      : [],
    timeline: Array.isArray(obj.timeline) ? obj.timeline : [],
  };
}

function computeSummary(claims) {
  let planningOrPreparing = 0;
  let submittedOrUnderReview = 0;
  let approved = 0;
  let needsAttention = 0;

  for (const claim of claims) {
    if (
      claim.status === "Planning to Apply" ||
      claim.status === "Preparing Documents"
    ) {
      planningOrPreparing += 1;
    } else if (
      claim.status === "Application Submitted" ||
      claim.status === "Under Review"
    ) {
      submittedOrUnderReview += 1;
    } else if (claim.status === "Approved") {
      approved += 1;
    } else if (
      claim.status === "Ready to Submit" ||
      claim.status === "On Hold" ||
      claim.status === "Rejected"
    ) {
      needsAttention += 1;
    }
  }

  return {
    total: claims.length,
    planningOrPreparing,
    submittedOrUnderReview,
    approved,
    needsAttention,
  };
}

async function findOwnedClaim(claimId, userId, { populate = false } = {}) {
  if (!mongoose.isValidObjectId(claimId)) {
    return {
      error: {
        status: 400,
        message: "Invalid claim ID.",
      },
    };
  }

  let query = Claim.findById(claimId);
  if (populate) {
    query = query.populate("scheme", SCHEME_POPULATE_FIELDS);
  }

  const claim = await query;
  if (!claim) {
    return {
      error: {
        status: 404,
        message: "Claim not found.",
      },
    };
  }

  if (String(claim.user) !== String(userId)) {
    return {
      error: {
        status: 403,
        message: "You are not authorized to access this claim.",
      },
    };
  }

  return { claim };
}

const getMyClaims = async (req, res) => {
  const userId = req.user._id;

  try {
    const rawClaims = await Claim.find({ user: userId })
      .populate("scheme", SCHEME_POPULATE_FIELDS)
      .sort({ updatedAt: -1 })
      .lean();

    const claims = rawClaims.map(serializeClaim);
    const summary = computeSummary(claims);

    return res.status(200).json({
      success: true,
      message: "Claims fetched successfully.",
      claims,
      summary,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const getClaimById = async (req, res) => {
  const { claimId } = req.params;
  const userId = req.user._id;

  try {
    const { claim, error } = await findOwnedClaim(claimId, userId, {
      populate: true,
    });

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Claim fetched successfully.",
      claim: serializeClaim(claim),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const createClaim = async (req, res) => {
  const { schemeId, applicationId, notes } = req.body || {};
  const userId = req.user._id;

  try {
    if (!schemeId || !mongoose.isValidObjectId(schemeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid Scheme ID is required.",
      });
    }

    if (applicationId !== undefined && typeof applicationId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Application ID must be a string.",
      });
    }

    if (typeof applicationId === "string" && applicationId.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: "Application ID must be 100 characters or fewer.",
      });
    }

    if (notes !== undefined && typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Notes must be a string.",
      });
    }

    if (typeof notes === "string" && notes.trim().length > 5000) {
      return res.status(400).json({
        success: false,
        message: "Notes must be 5000 characters or fewer.",
      });
    }

    const scheme = await Scheme.findById(schemeId);

    if (!scheme) {
      return res.status(404).json({
        success: false,
        message: "Scheme not found.",
      });
    }

    const existingClaim = await Claim.findOne({
      user: userId,
      scheme: schemeId,
    });

    if (existingClaim) {
      return res.status(409).json({
        success: false,
        message: "You are already tracking an application for this scheme.",
        claimId: existingClaim._id,
      });
    }

    const documents = (scheme.requiredDocuments || []).map((documentName) => ({
      name: documentName,
      status: "Not Prepared",
    }));

    const claim = await Claim.create({
      user: userId,
      scheme: schemeId,
      status: "Planning to Apply",
      applicationId:
        typeof applicationId === "string" ? applicationId.trim() : "",
      notes: typeof notes === "string" ? notes.trim() : "",
      documents,
      timeline: [
        {
          event: "Tracking Started",
          description: `Added "${scheme.name}" to My Claims with status Planning to Apply.`,
        },
      ],
    });

    const populatedClaim = await Claim.findById(claim._id)
      .populate("scheme", SCHEME_POPULATE_FIELDS)
      .lean();

    const serialized = serializeClaim(populatedClaim);
    await notificationService.notifyClaimStarted({
      userId,
      claim: serialized,
      scheme,
    });

    return res.status(201).json({
      success: true,
      message: "Application tracking started.",
      claim: serialized,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "You are already tracking an application for this scheme.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const updateClaimStatus = async (req, res) => {
  const { claimId } = req.params;
  const { status, applicationId, note } = req.body || {};
  const userId = req.user._id;

  try {
    if (!status || !CLAIM_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Allowed values: ${CLAIM_STATUSES.join(", ")}.`,
      });
    }

    if (applicationId !== undefined && typeof applicationId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Application ID must be a string.",
      });
    }

    if (typeof applicationId === "string" && applicationId.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: "Application ID must be 100 characters or fewer.",
      });
    }

    if (note !== undefined && typeof note !== "string") {
      return res.status(400).json({
        success: false,
        message: "Note must be a string.",
      });
    }

    if (typeof note === "string" && note.trim().length > 500) {
      return res.status(400).json({
        success: false,
        message: "Status note must be 500 characters or fewer.",
      });
    }

    const { claim, error } = await findOwnedClaim(claimId, userId);

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const previousStatus =
      normalizeClaimStatus(claim.status) || "Planning to Apply";

    let statusTimelineEntryId = null;

    if (previousStatus !== status) {
      claim.status = status;

      let eventTitle = "Status Changed";
      if (status === "Application Submitted") {
        eventTitle = "Application Marked Submitted";
      } else if (status === "Approved") {
        eventTitle = "Application Marked Approved";
      } else if (status === "Rejected") {
        eventTitle = "Application Marked Rejected";
      } else if (status === "On Hold") {
        eventTitle = "Application Placed On Hold";
      }

      const trimmedNote = typeof note === "string" ? note.trim() : "";
      const description = trimmedNote
        ? `Updated status from "${previousStatus}" to "${status}". Note: ${trimmedNote}`
        : `Updated status from "${previousStatus}" to "${status}".`;

      claim.timeline.push({
        event: eventTitle,
        description,
      });
      statusTimelineEntryId = String(claim.timeline[claim.timeline.length - 1]._id);
    }

    if (applicationId !== undefined) {
      const trimmedAppId = applicationId.trim();
      const previousAppId = claim.applicationId || "";

      if (trimmedAppId !== previousAppId) {
        claim.applicationId = trimmedAppId;
        claim.timeline.push({
          event: "Application ID Updated",
          description: trimmedAppId
            ? `Recorded application reference ID: ${trimmedAppId}.`
            : "Cleared application reference ID.",
        });
      }
    }

    await claim.save();
    await claim.populate("scheme", SCHEME_POPULATE_FIELDS);

    const serialized = serializeClaim(claim);

    if (previousStatus !== status) {
      await notificationService.notifyClaimStatusChanged({
        userId,
        claim: serialized,
        scheme: claim.scheme,
        previousStatus,
        newStatus: status,
        timelineEntryId: statusTimelineEntryId,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Application status updated.",
      claim: serialized,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const updateApplicationId = async (req, res) => {
  const { claimId } = req.params;
  const { applicationId } = req.body || {};
  const userId = req.user._id;

  try {
    if (typeof applicationId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Application ID must be a string.",
      });
    }

    const trimmedAppId = applicationId.trim();
    if (trimmedAppId.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Application ID must be 100 characters or fewer.",
      });
    }

    const { claim, error } = await findOwnedClaim(claimId, userId);

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const previousAppId = claim.applicationId || "";
    if (trimmedAppId !== previousAppId) {
      claim.applicationId = trimmedAppId;
      claim.timeline.push({
        event: "Application ID Updated",
        description: trimmedAppId
          ? `Recorded application reference ID: ${trimmedAppId}.`
          : "Cleared application reference ID.",
      });
      await claim.save();
    }

    await claim.populate("scheme", SCHEME_POPULATE_FIELDS);

    return res.status(200).json({
      success: true,
      message: "Application ID updated.",
      claim: serializeClaim(claim),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const updateDocumentStatus = async (req, res) => {
  const { claimId, documentId } = req.params;
  const { status } = req.body || {};
  const userId = req.user._id;

  try {
    if (!mongoose.isValidObjectId(documentId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document ID.",
      });
    }

    if (!status || !DOCUMENT_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid document status. Allowed values: ${DOCUMENT_STATUSES.join(", ")}.`,
      });
    }

    const { claim, error } = await findOwnedClaim(claimId, userId);

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const doc = claim.documents.id(documentId);
    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Document item not found in checklist.",
      });
    }

    const previousDocStatus =
      normalizeDocumentStatus(doc.status) || "Not Prepared";
    const previousPendingCount = (claim.documents || []).filter(
      (d) => (normalizeDocumentStatus(d.status) || "Not Prepared") === "Not Prepared"
    ).length;

    if (previousDocStatus !== status) {
      doc.status = status;
      doc.uploadedAt = status === "Not Prepared" ? undefined : new Date();

      let eventTitle = "Document Status Updated";
      let description = `Updated "${doc.name}" to ${status}.`;

      if (status === "Ready") {
        eventTitle = "Document Marked Ready";
        description = `Marked "${doc.name}" as Ready.`;
      } else if (status === "Submitted") {
        eventTitle = "Document Marked Submitted";
        description = `Marked "${doc.name}" as Submitted.`;
      } else if (status === "Not Prepared") {
        description = `Reset "${doc.name}" to Not Prepared.`;
      }

      claim.timeline.push({
        event: eventTitle,
        description,
      });

      await claim.save();
    }

    await claim.populate("scheme", SCHEME_POPULATE_FIELDS);
    const serialized = serializeClaim(claim);

    if (previousDocStatus !== status) {
      await notificationService.notifyDocumentChecklistUpdated({
        userId,
        claim: serialized,
        scheme: claim.scheme,
        previousPendingCount,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Document status updated.",
      claim: serialized,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const updateClaimNotes = async (req, res) => {
  const { claimId } = req.params;
  const { notes } = req.body || {};
  const userId = req.user._id;

  try {
    if (typeof notes !== "string") {
      return res.status(400).json({
        success: false,
        message: "Notes must be a string.",
      });
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 5000) {
      return res.status(400).json({
        success: false,
        message: "Notes must be 5000 characters or fewer.",
      });
    }

    const { claim, error } = await findOwnedClaim(claimId, userId);

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    const previousNotes = (claim.notes || "").trim();
    if (trimmedNotes !== previousNotes) {
      claim.notes = trimmedNotes;

      let eventTitle = "Personal Note Updated";
      let description = "Updated personal notes.";

      if (trimmedNotes === "") {
        eventTitle = "Personal Note Cleared";
        description = "Cleared personal notes.";
      } else if (previousNotes === "") {
        eventTitle = "Personal Note Added";
        description = "Added personal notes.";
      }

      claim.timeline.push({
        event: eventTitle,
        description,
      });

      await claim.save();
    }

    await claim.populate("scheme", SCHEME_POPULATE_FIELDS);

    return res.status(200).json({
      success: true,
      message: "Personal notes updated.",
      claim: serializeClaim(claim),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const getClaimTimeline = async (req, res) => {
  const { claimId } = req.params;
  const userId = req.user._id;

  try {
    const { claim, error } = await findOwnedClaim(claimId, userId);

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Timeline fetched successfully.",
      timeline: serializeClaim(claim).timeline,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const deleteClaim = async (req, res) => {
  const { claimId } = req.params;
  const userId = req.user._id;

  try {
    const { claim, error } = await findOwnedClaim(claimId, userId);

    if (error) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    await claim.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Application removed from My Claims.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports = {
  getMyClaims,
  getClaimById,
  createClaim,
  updateClaimStatus,
  updateApplicationId,
  updateDocumentStatus,
  updateClaimNotes,
  getClaimTimeline,
  deleteClaim,
  _internal: {
    serializeClaim,
    computeSummary,
  },
};
