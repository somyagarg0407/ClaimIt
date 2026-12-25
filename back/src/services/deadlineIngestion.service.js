const mongoose = require("mongoose");
const Scheme = require("../models/Scheme.model");

function isHttpsUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function validateVerifiedDeadlineRecord(record) {
  const errors = [];
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return { valid: false, errors: ["Record must be a JSON object."] };
  }

  const hasId =
    typeof record.schemeId === "string" && mongoose.isValidObjectId(record.schemeId);
  const hasName =
    typeof record.schemeName === "string" && record.schemeName.trim().length > 0;
  if (!hasId && !hasName) {
    errors.push("Must provide a valid schemeId or non-empty schemeName.");
  }

  if (record.deadlineVerified !== true) {
    errors.push("deadlineVerified must be explicitly true (never infer verified status).");
  }

  if (record.deadlineType !== "fixed") {
    errors.push('deadlineType must be "fixed" for verified deadline ingestion.');
  }

  const endDate = new Date(record.endDate);
  if (!record.endDate || Number.isNaN(endDate.getTime())) {
    errors.push("endDate must be a valid ISO date string.");
  }

  if (!isHttpsUrl(record.officialSourceUrl)) {
    errors.push("officialSourceUrl must be a valid https:// URL.");
  }

  if (typeof record.verifiedBy !== "string" || !record.verifiedBy.trim()) {
    errors.push("verifiedBy must be a non-empty string.");
  }

  const verifiedAt = new Date(record.verifiedAt);
  if (!record.verifiedAt || Number.isNaN(verifiedAt.getTime())) {
    errors.push("verifiedAt must be a valid ISO date string.");
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized:
      errors.length === 0
        ? {
            schemeId: hasId ? record.schemeId : null,
            schemeName: hasName ? record.schemeName.trim() : null,
            endDate,
            deadlineType: "fixed",
            deadlineVerified: true,
            officialSourceUrl: record.officialSourceUrl.trim(),
            verifiedBy: record.verifiedBy.trim(),
            verifiedAt,
          }
        : null,
  };
}

async function ingestVerifiedDeadlines(records, { dryRun = false } = {}) {
  if (!Array.isArray(records)) {
    throw new Error("Deadline manifest must be a JSON array of verified deadline records.");
  }

  const summary = {
    total: records.length,
    updated: 0,
    dryRunMatched: 0,
    notFound: 0,
    rejected: 0,
    errors: [],
  };

  for (let i = 0; i < records.length; i += 1) {
    const check = validateVerifiedDeadlineRecord(records[i]);
    if (!check.valid) {
      summary.rejected += 1;
      summary.errors.push({ index: i, errors: check.errors });
      continue;
    }

    const { normalized } = check;
    const query = normalized.schemeId
      ? { _id: normalized.schemeId }
      : { name: normalized.schemeName };

    const scheme = await Scheme.findOne(query).select("_id name application sourceVerification");
    if (!scheme) {
      summary.notFound += 1;
      summary.errors.push({
        index: i,
        errors: [`Scheme not found for ${normalized.schemeId || normalized.schemeName}.`],
      });
      continue;
    }

    if (dryRun) {
      summary.dryRunMatched += 1;
      continue;
    }

    await Scheme.updateOne(
      { _id: scheme._id },
      {
        $set: {
          "application.deadlineType": "fixed",
          "application.endDate": normalized.endDate,
          "application.deadlineVerified": true,
          "officialLinks.applicationPortal":
            scheme.officialLinks?.applicationPortal || normalized.officialSourceUrl,
          "sourceVerification.sourceUrl": normalized.officialSourceUrl,
          "sourceVerification.verifiedAt": normalized.verifiedAt,
          "sourceVerification.lastVerifiedDate": normalized.verifiedAt,
          "sourceVerification.auditNotes": `Deadline verified by ${normalized.verifiedBy} (${normalized.officialSourceUrl})`,
        },
      }
    );
    summary.updated += 1;
  }

  return summary;
}

module.exports = {
  validateVerifiedDeadlineRecord,
  ingestVerifiedDeadlines,
};
