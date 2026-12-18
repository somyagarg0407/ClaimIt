/**
 * migratePhase5Final60.js
 *
 * Dedicated, idempotent, transaction-aware Phase 5.3 migration script for ClaimIt
 * implementing Option A (Zero-Deletion Soft-Archive):
 *
 *   1. Loads & validates all 60 records from data-pipeline/output/phase5_final_60/final_60_schemes.json
 *   2. Detects duplicates internally and across live `schemes` before any write
 *   3. Updates the 13 overlapping DB schemes IN-PLACE (preserving exact MongoDB `_id`s)
 *   4. Inserts the 47 net-new validated schemes
 *   5. Soft-archives the 4 excluded legacy schemes (`application.status = "Closed"`,
 *      `featured = false`, `sourceVerification.verificationStatus = "needs_review"`)
 *      with ZERO deletions so all existing user SavedSchemes / Claims stay intact
 *   6. Verifies final counts (60 Active, 64 Total stored) and referential integrity
 *
 * Safety controls:
 *   - Supports `--dry-run` (performs ZERO database writes and ZERO backups unless --backup is passed)
 *   - Live write mode requires BOTH `--execute` and an automatic pre-write backup
 *   - Uses multi-document MongoDB transactions automatically when running on a replica set / Atlas
 *   - Idempotent: re-running skips already-synchronized records without duplicates or unintended writes
 */

const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const {
  validateRecord,
  reviveDates,
  schemeKey,
} = require("./seedSchemes");
const { createDatabaseBackup } = require("./backupPhase5Database");

dotenv.config();

const DEFAULT_FINAL_60_PATH = path.resolve(
  __dirname,
  "../../../data-pipeline/output/phase5_final_60/final_60_schemes.json"
);

const LEGACY_ARCHIVE_SPECS = new Map([
  [
    schemeKey("Pradhan Mantri Awas Yojana (PMAY)"),
    {
      expectedName: "Pradhan Mantri Awas Yojana (PMAY)",
      auditNotes:
        "Phase 5.3 soft-archived: Legacy PMAY 1.0 superseded by PMAY-U 2.0; retained with status='Closed' to preserve user bookmarks.",
    },
  ],
  [
    schemeKey("National Scholarship Scheme"),
    {
      expectedName: "National Scholarship Scheme",
      auditNotes:
        "Phase 5.3 soft-archived: Legacy synthetic baseline placeholder replaced by verified Phase 5.1 scholarships; retained with status='Closed' to preserve user bookmarks.",
    },
  ],
  [
    schemeKey("PM Ujjwala Yojana"),
    {
      expectedName: "PM Ujjwala Yojana",
      auditNotes:
        "Phase 5.3 soft-archived: Legacy expired baseline entry outside final 60 demo scope; retained with status='Closed'.",
    },
  ],
  [
    schemeKey("Skill India Mission"),
    {
      expectedName: "Skill India Mission",
      auditNotes:
        "Phase 5.3 soft-archived: Legacy umbrella stub outside final 60 demo scope; retained with status='Closed' to preserve user bookmarks.",
    },
  ],
]);

function stripSubdocIds(val) {
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(stripSubdocIds);
  if (val && typeof val === "object") {
    const out = {};
    for (const k of Object.keys(val).sort()) {
      if (k === "_id" || k === "__v" || k === "createdAt" || k === "updatedAt") continue;
      if (val[k] !== undefined) out[k] = stripSubdocIds(val[k]);
    }
    return out;
  }
  return val;
}

function stableEquals(existingDoc, targetDoc) {
  const cleanA = stripSubdocIds(existingDoc);
  const cleanB = stripSubdocIds(targetDoc);
  return JSON.stringify(cleanA) === JSON.stringify(cleanB);
}

function buildUpdateUnsetSpec(existingDoc, targetDoc) {
  const unset = {};
  const optionalTopFields = ["featured"];
  for (const field of optionalTopFields) {
    if (existingDoc[field] !== undefined && targetDoc[field] === undefined) {
      unset[field] = "";
    }
  }
  return unset;
}

async function detectTransactionSupport(db) {
  try {
    const hello = await db.admin().command({ hello: 1 });
    return Boolean(hello.setName);
  } catch {
    return false;
  }
}

async function checkReferentialIntegrity(db, schemesColName = "schemes") {
  const schemeIds = new Set(
    (await db.collection(schemesColName).find({}, { projection: { _id: 1 } }).toArray()).map((d) =>
      String(d._id)
    )
  );
  const orphanDetails = { claims: [], savedschemes: [], notifications: [], conversations: [] };

  const checks = [
    { col: "claims", extract: (d) => (d.scheme ? [String(d.scheme)] : []) },
    { col: "savedschemes", extract: (d) => (d.scheme ? [String(d.scheme)] : []) },
    { col: "notifications", extract: (d) => (d.scheme ? [String(d.scheme)] : []) },
    {
      col: "conversations",
      extract: (d) => (Array.isArray(d.activeSchemeIds) ? d.activeSchemeIds.map(String) : []),
    },
  ];

  for (const { col, extract } of checks) {
    const docs = await db.collection(col).find({}).toArray();
    for (const d of docs) {
      for (const refId of extract(d)) {
        if (!schemeIds.has(refId)) {
          orphanDetails[col].push({ docId: String(d._id), missingSchemeId: refId });
        }
      }
    }
  }
  return orphanDetails;
}

/**
 * Loads, transforms, and validates all 60 records before planning DB operations.
 */
async function loadAndValidateFinal60(dataPath = DEFAULT_FINAL_60_PATH) {
  const raw = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  const entries = raw.schemes || [];
  if (entries.length !== 60) {
    throw new Error(`Expected 60 entries in ${dataPath}, found ${entries.length}.`);
  }

  const transformed = [];
  const seenKeys = new Map();
  const validationErrors = [];

  for (const item of entries) {
    const doc = reviveDates(item.mongooseRecord);
    const problems = await validateRecord(doc);
    if (problems.length > 0) {
      validationErrors.push({ schemeId: item.schemeId, name: doc.name, problems });
    }
    const key = schemeKey(doc.name);
    if (seenKeys.has(key)) {
      validationErrors.push({
        schemeId: item.schemeId,
        name: doc.name,
        problems: [`Duplicate normalized schemeKey('${key}') collides with ${seenKeys.get(key)}`],
      });
    }
    seenKeys.set(key, item.schemeId);
    transformed.push({
      schemeId: item.schemeId,
      phase5Status: item.phase5Status,
      targetCategory: item.targetCategory,
      key,
      doc,
    });
  }

  if (validationErrors.length > 0) {
    throw new Error(
      `Validation failed for final_60 dataset:\n${JSON.stringify(validationErrors, null, 2)}`
    );
  }

  return transformed;
}

/**
 * Computes exact migration plan by inspecting current DB state read-only.
 */
async function buildMigrationPlan(db, final60Items) {
  const existingDocs = await db.collection("schemes").find({}).toArray();
  const existingByKey = new Map();
  const duplicateDbKeys = [];

  for (const doc of existingDocs) {
    const k = schemeKey(doc.name);
    if (existingByKey.has(k)) {
      duplicateDbKeys.push({ key: k, existingId: String(existingByKey.get(k)._id), dupId: String(doc._id), name: doc.name });
    } else {
      existingByKey.set(k, doc);
    }
  }

  if (duplicateDbKeys.length > 0) {
    throw new Error(`Duplicate normalized names already exist in DB: ${JSON.stringify(duplicateDbKeys)}`);
  }

  const updates = [];
  const updateSkipped = [];
  const inserts = [];
  const softArchives = [];
  const archiveSkipped = [];
  const unexpectedExisting = [];

  const matchedDbIds = new Set();

  for (const item of final60Items) {
    const hit = existingByKey.get(item.key);
    if (hit) {
      matchedDbIds.add(String(hit._id));
      if (stableEquals(hit, item.doc)) {
        updateSkipped.push({ schemeId: item.schemeId, _id: String(hit._id), name: hit.name });
      } else {
        updates.push({
          schemeId: item.schemeId,
          _id: hit._id,
          name: item.doc.name,
          existingDoc: hit,
          targetDoc: item.doc,
          unsetSpec: buildUpdateUnsetSpec(hit, item.doc),
        });
      }
    } else {
      inserts.push({
        schemeId: item.schemeId,
        name: item.doc.name,
        targetDoc: item.doc,
      });
    }
  }

  for (const doc of existingDocs) {
    if (matchedDbIds.has(String(doc._id))) continue;
    const k = schemeKey(doc.name);
    const legacySpec = LEGACY_ARCHIVE_SPECS.get(k);
    if (!legacySpec) {
      unexpectedExisting.push({ _id: String(doc._id), name: doc.name, key: k });
      continue;
    }

    const alreadyArchived =
      doc.application?.status === "Closed" &&
      doc.featured === false &&
      doc.sourceVerification?.verificationStatus === "needs_review" &&
      doc.sourceVerification?.auditNotes === legacySpec.auditNotes;

    if (alreadyArchived) {
      archiveSkipped.push({ _id: String(doc._id), name: doc.name });
    } else {
      softArchives.push({
        _id: doc._id,
        name: doc.name,
        previousStatus: doc.application?.status,
        auditNotes: legacySpec.auditNotes,
      });
    }
  }

  if (unexpectedExisting.length > 0) {
    throw new Error(
      `Aborting safely: found unexpected scheme(s) in DB outside the 13 overlapping + 4 legacy set: ${JSON.stringify(unexpectedExisting)}`
    );
  }

  const simulatedTotal = existingDocs.length + inserts.length;
  const simulatedActive = final60Items.length;
  const simulatedClosed = softArchives.length + archiveSkipped.length;

  return {
    existingCount: existingDocs.length,
    updates,
    updateSkipped,
    inserts,
    softArchives,
    archiveSkipped,
    projected: {
      totalStoredSchemes: simulatedTotal,
      activeSchemes: simulatedActive,
      closedLegacySchemes: simulatedClosed,
    },
  };
}

async function applyMigrationOperations(db, plan, session = null) {
  const col = db.collection("schemes");
  const now = new Date();
  const opts = session ? { session } : {};

  for (const u of plan.updates) {
    const updateDoc = {
      $set: {
        ...u.targetDoc,
        updatedAt: now,
      },
    };
    if (Object.keys(u.unsetSpec).length > 0) {
      updateDoc.$unset = u.unsetSpec;
    }
    await col.updateOne({ _id: u._id }, updateDoc, opts);
  }

  if (plan.inserts.length > 0) {
    const docsToInsert = plan.inserts.map((ins) => ({
      ...ins.targetDoc,
      createdAt: now,
      updatedAt: now,
    }));
    await col.insertMany(docsToInsert, opts);
  }

  for (const a of plan.softArchives) {
    await col.updateOne(
      { _id: a._id },
      {
        $set: {
          "application.status": "Closed",
          featured: false,
          "sourceVerification.verificationStatus": "needs_review",
          "sourceVerification.auditNotes": a.auditNotes,
          updatedAt: now,
        },
      },
      opts
    );
  }
}

/**
 * Executes Phase 5.3 migration cleanly (or simulates in dryRun=true with 0 DB writes).
 */
async function runPhase5Migration({
  dryRun = true,
  dataPath = DEFAULT_FINAL_60_PATH,
  backupDir = null,
  skipBackup = false,
} = {}) {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Mongoose must be connected before calling runPhase5Migration().");
  }

  const final60Items = await loadAndValidateFinal60(dataPath);
  const preOrphans = await checkReferentialIntegrity(db);
  const plan = await buildMigrationPlan(db, final60Items);
  const transactionsSupported = await detectTransactionSupport(db);

  const summary = {
    mode: dryRun ? "DRY_RUN" : "EXECUTE",
    databaseName: db.databaseName,
    transactionsSupported,
    backupDir: null,
    counts: {
      existingBefore: plan.existingCount,
      plannedUpdates: plan.updates.length,
      alreadyUpToDateUpdates: plan.updateSkipped.length,
      plannedInserts: plan.inserts.length,
      plannedSoftArchives: plan.softArchives.length,
      alreadyArchived: plan.archiveSkipped.length,
      projectedTotal: plan.projected.totalStoredSchemes,
      projectedActive: plan.projected.activeSchemes,
      projectedClosed: plan.projected.closedLegacySchemes,
    },
    preExistingOrphans: preOrphans,
    postExecution: null,
  };

  if (dryRun) {
    return { plan, summary };
  }

  if (!skipBackup) {
    const bkp = await createDatabaseBackup({ db, outDir: backupDir });
    summary.backupDir = bkp.backupDir;
  }

  if (transactionsSupported) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await applyMigrationOperations(db, plan, session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applyMigrationOperations(db, plan, null);
  }

  const totalAfter = await db.collection("schemes").countDocuments();
  const activeAfter = await db.collection("schemes").countDocuments({ "application.status": "Active" });
  const closedAfter = await db.collection("schemes").countDocuments({ "application.status": "Closed" });
  const postOrphans = await checkReferentialIntegrity(db);

  // Confirm duplicate-free state after write
  const allAfter = await db.collection("schemes").find({}, { projection: { name: 1 } }).toArray();
  const uniqueKeysAfter = new Set(allAfter.map((d) => schemeKey(d.name)));

  summary.postExecution = {
    totalStored: totalAfter,
    activeSchemes: activeAfter,
    closedSchemes: closedAfter,
    uniqueNormalizedNames: uniqueKeysAfter.size,
    duplicateCount: allAfter.length - uniqueKeysAfter.size,
    postOrphans,
  };

  return { plan, summary };
}

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx > -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run") || !process.argv.includes("--execute");
  const uri = parseArg("--uri") || process.env.MONGO_URI;
  const dataPath = parseArg("--file") || DEFAULT_FINAL_60_PATH;
  const backupDir = parseArg("--backup-dir");

  if (!uri) {
    throw new Error("MONGO_URI is required (via env or --uri <mongoUri>).");
  }
  if (!isDryRun && !process.argv.includes("--execute")) {
    throw new Error("Refusing to write without explicit --execute flag.");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, family: 4 });
  try {
    const { plan, summary } = await runPhase5Migration({
      dryRun: isDryRun,
      dataPath,
      backupDir,
    });
    console.log(`\n=== ClaimIt Phase 5.3 Migration (${summary.mode}) ===`);
    console.log(JSON.stringify(summary, null, 2));
    if (isDryRun) {
      console.log("\nPlanned Updated IDs (13 overlap check):", plan.updates.map((u) => `${u.schemeId}:${u._id}`).concat(plan.updateSkipped.map((u) => `${u.schemeId}:${u._id}(skip)`)));
      console.log("Planned Soft-Archived IDs (4 legacy):", plan.softArchives.map((a) => `${a._id}:${a.name}`).concat(plan.archiveSkipped.map((a) => `${a._id}:${a.name}(skip)`)));
      console.log(`Planned Inserts (${plan.inserts.length}): first=${plan.inserts[0]?.schemeId}, last=${plan.inserts[plan.inserts.length - 1]?.schemeId}`);
    }
  } finally {
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Migration error:", err);
    process.exit(1);
  });
}

module.exports = {
  LEGACY_ARCHIVE_SPECS,
  loadAndValidateFinal60,
  buildMigrationPlan,
  runPhase5Migration,
  checkReferentialIntegrity,
};
