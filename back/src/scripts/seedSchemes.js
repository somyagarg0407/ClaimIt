/**
 * seedSchemes.js
 *
 * Idempotent, NON-destructive scheme seeding for ClaimIt.
 *
 *   npm run seed
 *   node src/scripts/seedSchemes.js --dry-run
 *
 * Behavior:
 *  1. BASELINE (src/data/schemes.baseline.json)
 *       Inserts missing baseline schemes without overwriting existing records
 *       or modifying their MongoDB _id values (which Claims & SavedSchemes reference).
 *  2. RESEARCHED (src/data/schemes.normalized.json + verified research metadata)
 *       - New scheme      -> inserts with verified sourceVerification & structured eligibility
 *       - Existing match  -> refreshes display fields + sourceVerification metadata ONLY;
 *                            never modifies existing eligibility, application, category,
 *                            featured, or name of an existing scheme.
 *       - Identical       -> skips (no write)
 *
 * Never calls deleteMany() or drops existing collections.
 */

const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const Scheme = require("../models/Scheme.model");
const connectDB = require("../config/db");

dotenv.config();

const BASELINE_FILE = path.join(__dirname, "../data/schemes.baseline.json");
const RESEARCHED_FILE = path.join(__dirname, "../data/schemes.normalized.json");
const RAW_RESEARCH_FILE = path.join(
  __dirname,
  "../data/research/research.raw.json"
);

// =============================================================================
// NAME MATCHING
// =============================================================================

const ACRONYM_PARENTHETICAL = /\(\s*[A-Z0-9][A-Z0-9 .\-/&]*\s*\)/g;

const NAME_ALIASES = {
  "ayushman bharat pradhan mantri jan arogya yojana": "ayushman bharat",
};

const normalizeSchemeName = (name) =>
  String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(ACRONYM_PARENTHETICAL, " ")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bpm\b/g, "pradhan mantri")
    .replace(/\s+/g, " ")
    .trim();

const schemeKey = (name) => {
  const normalized = normalizeSchemeName(name);
  return NAME_ALIASES[normalized] || normalized;
};

// =============================================================================
// VERIFIED RESEARCH STRUCTURED ENRICHMENT (for NEW researched schemes only)
// Sourced directly from research.raw.json and unsupported-eligibility-conditions.json
// =============================================================================

const RESEARCH_STRUCTURED_ELIGIBILITY = {
  "pradhan mantri krishi sinchayee yojana per drop more crop": {
    landOwnership: {
      required: true,
      maxHectares: 5,
      description:
        "Subsidy capped at an overall ceiling of 5 hectares per beneficiary; BIS-marked systems required.",
    },
    exclusions: [
      "Non-BIS-marked micro-irrigation systems/components are excluded",
      "Subsidy area above 5 hectares per beneficiary is excluded",
    ],
    additionalConditions: [
      "Applicant must be a citizen of India and a practicing farmer",
      "Micro-irrigation equipment must be BIS-marked",
      "Maximum eligible area ceiling is 5 hectares per beneficiary",
    ],
  },
  "kisan credit card": {
    landOwnership: {
      required: true,
      description:
        "Applies to owner-cultivators, tenant farmers, oral lessees, sharecroppers, and farmer SHGs/JLGs.",
    },
    additionalConditions: [
      "Must be an owner-cultivator, tenant farmer, oral lessee, sharecropper, or SHG/JLG member",
      "Collateral security applies above ₹1.60 lakh (or ₹3.00 lakh under tie-up arrangements)",
    ],
  },
  "cluster mei bagwani ki yojana": {
    landOwnership: {
      required: true,
      minAcres: 0.25,
      maxAcres: 10,
      description:
        "Agricultural landholding between 0.25 acres (0.1 ha) and 10 acres (4 ha) per applicant (25 acres for clusters).",
    },
    exclusions: [
      "Second installment (35%) requires at least 75% plant survival rate",
    ],
    additionalConditions: [
      "Requires valid Bihar Agriculture DBT Portal registration number",
      "Eligible crops: guava, amla, lemon, bael, lemongrass, papaya, marigold, dragon fruit, strawberry",
    ],
  },
  "kisan parivahan yojana (gujarat)": {
    landOwnership: {
      required: true,
      description: "Applicant must be a farmer owning agricultural land in Gujarat.",
    },
    exclusions: ["Minimum 5-year cooling period before reclaiming benefits"],
    additionalConditions: [
      "Vehicle carrying capacity must be 600 kg to 1,500 kg purchased from an authorized dealer",
      "Higher subsidy tier (35% up to ₹75,000) applies to Small, Marginal, Women, and SC/ST farmers",
    ],
  },
  "pradhan mantri awas yojana urban 2 0": {
    ruralUrban: "Urban",
    incomeBasis: "household",
    incomeTiers: [
      {
        label: "EWS",
        minAnnualIncome: 0,
        maxAnnualIncome: 300000,
        benefit: "Up to ₹2,50,000 financial assistance under BLC (max 45 sqm)",
        description: "Annual household income up to ₹3,00,000",
      },
      {
        label: "LIG",
        minAnnualIncome: 300001,
        maxAnnualIncome: 600000,
        benefit: "AHP, ARH, or Interest Subsidy Scheme (ISS)",
        description: "Annual household income ₹3,00,001 to ₹6,00,000",
      },
      {
        label: "MIG",
        minAnnualIncome: 600001,
        maxAnnualIncome: 900000,
        benefit: "Interest Subsidy Scheme (ISS) housing support",
        description: "Annual household income ₹6,00,001 to ₹9,00,000",
      },
    ],
    minorityCriteria: {
      required: false,
      description: "Priority focus group includes Minorities alongside SC/ST/OBC, widows, senior citizens, street vendors, and artisans.",
    },
    exclusions: [
      "No member of the beneficiary family (husband, wife, unmarried sons/daughters) may own a pucca house anywhere in India",
    ],
    additionalConditions: [
      "Urban households only",
      "Mandatory ownership or co-ownership of house in the name of female family beneficiary",
      "Evaluated on household annual income rather than individual income",
    ],
  },
  "mukhyamantri jankalyan yojana (madhya pradesh)": {
    ruralUrban: "Both",
    exclusions: [
      "Persons receiving social security benefits such as PF, ESIC, or gratuity",
      "Applicant or spouse owning more than 1 hectare of agricultural land",
      "Applicant or spouse in government service",
      "Applicant or spouse who is an income tax payer",
    ],
    additionalConditions: [
      "Must hold a valid Madhya Pradesh Unorganized Workers Board (Sambal 2.0) registration card",
    ],
  },
};

const loadRawResearchLookup = () => {
  if (!fs.existsSync(RAW_RESEARCH_FILE)) return new Map();
  const parsed = JSON.parse(fs.readFileSync(RAW_RESEARCH_FILE, "utf8"));
  const list = Array.isArray(parsed?.schemes) ? parsed.schemes : [];
  const map = new Map();
  for (const item of list) {
    map.set(schemeKey(item.name), item);
  }
  return map;
};

const buildSourceVerificationFromResearch = (rawEntry) => {
  const sv = rawEntry?.sourceVerification;
  if (!sv || typeof sv !== "object") return undefined;

  const clean = {};
  if (sv.verificationStatus) clean.verificationStatus = sv.verificationStatus;
  if (sv.mySchemeUrl) clean.mySchemeUrl = sv.mySchemeUrl;
  if (sv.additionalVerificationUrl) {
    clean.additionalVerificationUrl = sv.additionalVerificationUrl;
  }
  const primaryUrl = sv.mySchemeUrl || sv.additionalVerificationUrl;
  if (primaryUrl) clean.sourceUrl = primaryUrl;

  if (sv.lastVerifiedDate) {
    const dt = new Date(sv.lastVerifiedDate);
    if (!Number.isNaN(dt.getTime())) {
      clean.lastVerifiedDate = dt;
      clean.verifiedAt = dt;
    }
  }
  if (sv.auditNotes) clean.auditNotes = sv.auditNotes;

  return Object.keys(clean).length > 0 ? clean : undefined;
};

// =============================================================================
// WHAT MAY BE REFRESHED ON A SCHEME THAT ALREADY EXISTS
// (Never modifies eligibility, application, category, featured, or name)
// =============================================================================

const UPDATABLE = {
  set: [
    "estimatedBenefit",
    "requiredDocuments",
    "department",
    "officialLinks.officialWebsite",
    "officialLinks.applicationPortal",
    "description.shortDescription",
    "description.fullDescription",
    "sourceVerification.verificationStatus",
    "sourceVerification.sourceUrl",
    "sourceVerification.verifiedAt",
    "sourceVerification.lastVerifiedDate",
    "sourceVerification.mySchemeUrl",
    "sourceVerification.additionalVerificationUrl",
    "sourceVerification.auditNotes",
  ],
  union: ["tags"],
};

// =============================================================================
// SMALL HELPERS
// =============================================================================

const getPath = (obj, dotted) =>
  dotted
    .split(".")
    .reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj);

const setPath = (obj, dotted, value) => {
  const keys = dotted.split(".");
  let cursor = obj;
  keys.slice(0, -1).forEach((k) => {
    if (typeof cursor[k] !== "object" || cursor[k] === null) cursor[k] = {};
    cursor = cursor[k];
  });
  cursor[keys[keys.length - 1]] = value;
};

const isEmptyValue = (v) =>
  v === undefined ||
  v === null ||
  (typeof v === "string" && v.trim() === "") ||
  (Array.isArray(v) && v.length === 0);

const sameValue = (a, b) => {
  const norm = (val) => (val instanceof Date ? val.toISOString() : val);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
};

const stripTrailingSlash = (u) => String(u).trim().replace(/\/+$/, "");

const clone = (o) => JSON.parse(JSON.stringify(o));

const reviveDates = (record) => {
  const doc = clone(record);
  if (doc.application) {
    ["startDate", "endDate"].forEach((k) => {
      if (doc.application[k] !== undefined) {
        doc.application[k] = new Date(doc.application[k]);
      }
    });
  }
  if (doc.sourceVerification) {
    ["verifiedAt", "lastVerifiedDate"].forEach((k) => {
      if (doc.sourceVerification[k] !== undefined) {
        doc.sourceVerification[k] = new Date(doc.sourceVerification[k]);
      }
    });
  }
  return doc;
};

// =============================================================================
// VALIDATION
// =============================================================================

const MODEL_PATHS = (() => {
  const nested = Object.keys(Scheme.schema.singleNestedPaths || {}).filter(
    (p) => !p.endsWith(".$") && !p.endsWith("._id")
  );
  const top = Object.keys(Scheme.schema.paths).filter(
    (p) => !["_id", "__v", "createdAt", "updatedAt"].includes(p)
  );
  return new Set([...top, ...nested]);
})();

const flattenLeafPaths = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) => {
    const p = prefix ? `${prefix}.${k}` : k;
    const isPlainObject =
      v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
    // Treat structured array/subdoc config fields with nested sub-schemas as known schema prefixes
    if (
      p === "eligibility.incomeTiers" ||
      p === "eligibility.orBranches" ||
      p === "eligibility.disabilityCriteria" ||
      p === "eligibility.minorityCriteria" ||
      p === "eligibility.landOwnership"
    ) {
      return [p];
    }
    return isPlainObject ? flattenLeafPaths(v, p) : [p];
  });

const findNulls = (value, where = "") => {
  if (value === null) return [where || "(root)"];
  if (Array.isArray(value)) {
    return value.flatMap((v, i) => findNulls(v, `${where}[${i}]`));
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.entries(value).flatMap(([k, v]) =>
      findNulls(v, where ? `${where}.${k}` : k)
    );
  }
  return [];
};

const isHttpsUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !/\s/.test(value) && u.hostname.includes(".");
  } catch {
    return false;
  }
};

const nonEmptyStringArray = (v) =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((s) => typeof s === "string" && s.trim() !== "");

const validateRecord = async (doc) => {
  const problems = [];

  if (typeof doc.name !== "string" || doc.name.trim() === "") {
    problems.push("name is empty");
  }

  flattenLeafPaths(doc).forEach((p) => {
    if (!MODEL_PATHS.has(p)) problems.push(`field not in Scheme model: ${p}`);
  });

  findNulls(doc).forEach((p) =>
    problems.push(`null value at ${p} (omit the key instead)`)
  );

  if (!nonEmptyStringArray(doc.category)) {
    problems.push("category must be a non-empty string array");
  }
  if (!nonEmptyStringArray(doc.tags)) {
    problems.push("tags must be a non-empty string array");
  }
  if (
    !Array.isArray(doc.requiredDocuments) ||
    !doc.requiredDocuments.every((s) => typeof s === "string" && s.trim() !== "")
  ) {
    problems.push(
      "requiredDocuments must be an array of non-empty strings (may be empty)"
    );
  }

  ["estimatedBenefit", "department"].forEach((f) => {
    if (typeof doc[f] !== "string" || doc[f].trim() === "") {
      problems.push(`${f} is empty`);
    }
  });

  const links = doc.officialLinks || {};
  ["officialWebsite", "applicationPortal"].forEach((f) => {
    if (!isHttpsUrl(links[f])) {
      problems.push(`officialLinks.${f} is not a valid https URL`);
    }
  });

  const e = doc.eligibility || {};
  if (e.minAge !== undefined && e.maxAge !== undefined && e.minAge > e.maxAge) {
    problems.push("minAge > maxAge");
  }
  ["minAge", "maxAge", "minAnnualIncome", "maxAnnualIncome"].forEach((f) => {
    if (e[f] !== undefined && (!Number.isFinite(e[f]) || e[f] < 0)) {
      problems.push(`eligibility.${f} must be a number >= 0`);
    }
  });

  const a = doc.application || {};
  ["startDate", "endDate"].forEach((f) => {
    if (a[f] !== undefined && Number.isNaN(new Date(a[f]).getTime())) {
      problems.push(`application.${f} is not a valid date`);
    }
  });
  if (a.startDate && a.endDate && new Date(a.startDate) > new Date(a.endDate)) {
    problems.push("application.startDate is after endDate");
  }

  try {
    await new Scheme(doc).validate();
  } catch (err) {
    Object.entries(err.errors || {}).forEach(([p, e2]) =>
      problems.push(`model: ${p} — ${e2.message}`)
    );
    if (!err.errors) problems.push(`model: ${err.message}`);
  }

  return problems;
};

// =============================================================================
// PLANNING & ENRICHMENT
// =============================================================================

const enrichResearchedRecord = (record, rawLookup) => {
  const doc = clone(record);
  const key = schemeKey(doc.name);
  const rawMatch = rawLookup.get(key);

  if (rawMatch && !doc.sourceVerification) {
    const sv = buildSourceVerificationFromResearch(rawMatch);
    if (sv) doc.sourceVerification = sv;
  }

  const structuredExtras = RESEARCH_STRUCTURED_ELIGIBILITY[key];
  if (structuredExtras && doc.eligibility) {
    Object.entries(structuredExtras).forEach(([field, val]) => {
      if (doc.eligibility[field] === undefined) {
        doc.eligibility[field] = clone(val);
      }
    });
  }

  return doc;
};

const planUpdate = (existing, researched) => {
  const set = {};

  UPDATABLE.set.forEach((p) => {
    const next = getPath(researched, p);
    if (isEmptyValue(next)) return;
    const current = getPath(existing, p);
    const unchanged = p.startsWith("officialLinks.")
      ? !isEmptyValue(current) &&
        stripTrailingSlash(current) === stripTrailingSlash(next)
      : sameValue(current, next);
    if (!unchanged) set[p] = next;
  });

  const addTags = [];
  UPDATABLE.union.forEach(() => {
    const have = new Set(
      (existing.tags || []).map((t) => String(t).trim().toLowerCase())
    );
    (researched.tags || []).forEach((t) => {
      const k = String(t).trim().toLowerCase();
      if (!have.has(k)) {
        have.add(k);
        addTags.push(t);
      }
    });
  });

  return { set, addTags };
};

const planIsEmpty = (p) =>
  Object.keys(p.set).length === 0 && p.addTags.length === 0;

const applyPlanInMemory = (doc, p) => {
  Object.entries(p.set).forEach(([k, v]) => setPath(doc, k, v));
  if (p.addTags.length) doc.tags = [...(doc.tags || []), ...p.addTags];
};

const describePlan = (p) => [
  ...Object.keys(p.set),
  ...(p.addTags.length ? [`tags(+${p.addTags.length})`] : []),
];

// =============================================================================
// SEED RUNNER
// =============================================================================

const loadDataFile = (file) => {
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error(`${path.basename(file)} must contain a JSON array`);
  }
  return parsed;
};

const prepareDataset = async (records, label) => {
  const valid = [];
  const failed = [];
  const seen = new Map();

  for (const raw of records) {
    const doc = reviveDates(raw);
    const problems = await validateRecord(doc);
    const key = schemeKey(doc.name);

    if (seen.has(key)) {
      problems.push(
        `duplicate of "${seen.get(key)}" within ${label} (same normalized name)`
      );
    } else {
      seen.set(key, doc.name);
    }

    if (problems.length) {
      failed.push({ name: doc.name || "(unnamed)", reason: problems.join("; ") });
    } else {
      valid.push(doc);
    }
  }
  return { valid, failed };
};

const runSeed = async ({ dryRun = false, log = console.log } = {}) => {
  const report = {
    dryRun,
    baseline: { inserted: [], skipped: [], failed: [] },
    researched: { inserted: [], updated: [], skipped: [], failed: [] },
    untouchedExisting: [],
    writeErrors: [],
  };

  const rawLookup = loadRawResearchLookup();
  const baselineRaw = loadDataFile(BASELINE_FILE);
  const researchedRaw = loadDataFile(RESEARCHED_FILE).map((r) =>
    enrichResearchedRecord(r, rawLookup)
  );

  const baseline = await prepareDataset(baselineRaw, "schemes.baseline.json");
  const researched = await prepareDataset(researchedRaw, "schemes.normalized.json");
  report.baseline.failed.push(...baseline.failed);
  report.researched.failed.push(...researched.failed);

  const existingDocs = await Scheme.find({}).lean();
  const index = new Map();
  existingDocs.forEach((d) => {
    const key = schemeKey(d.name);
    if (!index.has(key)) index.set(key, { kind: "db", docs: [] });
    index.get(key).docs.push(d);
  });

  const matchedKeys = new Set();
  const inserts = [];
  const updates = [];

  for (const doc of baseline.valid) {
    const key = schemeKey(doc.name);
    matchedKeys.add(key);
    const hit = index.get(key);
    if (hit) {
      report.baseline.skipped.push({ name: doc.name, reason: "already present" });
      continue;
    }
    const entry = { doc, label: doc.name, source: "baseline" };
    inserts.push(entry);
    index.set(key, { kind: "pending", entry });
  }

  for (const doc of researched.valid) {
    const key = schemeKey(doc.name);
    matchedKeys.add(key);
    const hit = index.get(key);

    if (!hit) {
      const entry = { doc, label: doc.name, source: "researched" };
      inserts.push(entry);
      index.set(key, { kind: "pending", entry });
      continue;
    }

    if (hit.kind === "pending") {
      const p = planUpdate(hit.entry.doc, doc);
      if (planIsEmpty(p)) {
        report.researched.skipped.push({
          name: doc.name,
          reason: "already up to date",
        });
      } else {
        applyPlanInMemory(hit.entry.doc, p);
        report.researched.updated.push({
          name: doc.name,
          target: hit.entry.doc.name,
          fields: describePlan(p),
          note: "applied to the baseline record inserted in this run",
        });
      }
      continue;
    }

    if (hit.docs.length > 1) {
      report.researched.skipped.push({
        name: doc.name,
        reason: `ambiguous: ${hit.docs.length} existing documents share this normalized name; none modified`,
      });
      continue;
    }

    const target = hit.docs[0];
    const p = planUpdate(target, doc);
    if (planIsEmpty(p)) {
      report.researched.skipped.push({
        name: doc.name,
        target: target.name,
        reason: "already up to date",
      });
    } else {
      updates.push({ _id: target._id, plan: p, label: doc.name });
      report.researched.updated.push({
        name: doc.name,
        target: target.name,
        fields: describePlan(p),
      });
    }
  }

  const ops = [];
  const opMeta = [];

  inserts.forEach((entry) => {
    ops.push({
      updateOne: {
        filter: { name: entry.doc.name },
        update: { $setOnInsert: entry.doc },
        upsert: true,
      },
    });
    opMeta.push({ type: "insert", entry });
  });

  updates.forEach((u) => {
    const update = {};
    if (Object.keys(u.plan.set).length) update.$set = u.plan.set;
    if (u.plan.addTags.length) update.$addToSet = { tags: { $each: u.plan.addTags } };
    ops.push({ updateOne: { filter: { _id: u._id }, update } });
    opMeta.push({ type: "update", update: u });
  });

  const failedIndexes = new Map();
  let upsertedIds = {};

  if (!dryRun && ops.length > 0) {
    try {
      const result = await Scheme.bulkWrite(ops, { ordered: false });
      upsertedIds = result.upsertedIds || {};
    } catch (error) {
      const writeErrors = [].concat(
        error.writeErrors || error.result?.getWriteErrors?.() || []
      );
      if (writeErrors.length === 0) throw error;
      upsertedIds =
        error.result?.upsertedIds || error.result?.result?.upserted || upsertedIds;
      writeErrors.forEach((we) =>
        failedIndexes.set(we.index, we.errmsg || we.err?.errmsg || String(we))
      );
    }
  }

  const wasUpserted = (i) =>
    Array.isArray(upsertedIds)
      ? upsertedIds.some((u) => u.index === i)
      : upsertedIds[i] !== undefined;

  opMeta.forEach((meta, i) => {
    if (failedIndexes.has(i)) {
      const bucket = meta.type === "insert" ? meta.entry : meta.update;
      const target =
        meta.entry?.source === "baseline" ? report.baseline : report.researched;
      target.failed.push({
        name: bucket.label,
        reason: `database write failed: ${failedIndexes.get(i)}`,
      });
      return;
    }
    if (meta.type === "insert") {
      const bucket =
        meta.entry.source === "baseline" ? report.baseline : report.researched;
      if (dryRun || wasUpserted(i)) {
        bucket.inserted.push({ name: meta.entry.label });
      } else {
        bucket.skipped.push({
          name: meta.entry.label,
          reason: "appeared in the database during this run",
        });
      }
    }
  });

  opMeta.forEach((meta, i) => {
    if (meta.type === "update" && failedIndexes.has(i)) {
      report.researched.updated = report.researched.updated.filter(
        (u) => u.name !== meta.update.label
      );
    }
  });

  report.untouchedExisting = existingDocs
    .filter((d) => !matchedKeys.has(schemeKey(d.name)))
    .map((d) => d.name);

  printReport(report, log);
  return report;
};

const printReport = (report, log) => {
  const line = (tag, text) => log(`  ${tag.padEnd(8)} ${text}`);
  log(
    `\n${
      report.dryRun ? "DRY RUN — nothing was written\n" : ""
    }=== Baseline schemes (existing 11) ===`
  );
  report.baseline.inserted.forEach((r) => line("INSERT", r.name));
  report.baseline.skipped.forEach((r) => line("SKIP", `${r.name} — ${r.reason}`));
  report.baseline.failed.forEach((r) => line("FAILED", `${r.name} — ${r.reason}`));

  log("\n=== Researched schemes ===");
  report.researched.inserted.forEach((r) => line("INSERT", r.name));
  report.researched.updated.forEach((r) =>
    line(
      "UPDATE",
      `${r.target || r.name}  [${r.fields.join(", ")}]${
        r.note ? `  (${r.note})` : ""
      }`
    )
  );
  report.researched.skipped.forEach((r) => line("SKIP", `${r.name} — ${r.reason}`));
  report.researched.failed.forEach((r) => line("FAILED", `${r.name} — ${r.reason}`));

  const n = (k) => report.baseline[k].length + report.researched[k].length;
  log("\n=== Summary ===");
  log(
    `  inserted : ${n("inserted")}  (baseline ${report.baseline.inserted.length}, researched ${report.researched.inserted.length})`
  );
  log(`  updated  : ${report.researched.updated.length}`);
  log(`  skipped  : ${n("skipped")}`);
  log(`  failed   : ${n("failed")}`);
  log(
    `  untouched existing schemes not in either dataset: ${report.untouchedExisting.length}`
  );
};

const main = async () => {
  const dryRun = process.argv.includes("--dry-run");

  try {
    await connectDB();
    const report = await runSeed({ dryRun });
    const failures =
      report.baseline.failed.length + report.researched.failed.length;
    if (failures > 0) process.exitCode = 1;
    else console.log(dryRun ? "\nDry run complete." : "\nSeeding complete.");
  } catch (error) {
    console.error("Error seeding database:", error);
    process.exitCode = 1;
  } finally {
    try {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
    } catch (closeError) {
      console.error("Error closing MongoDB connection:", closeError);
      process.exitCode = 1;
    }
  }
};

if (require.main === module) {
  main();
}

module.exports = {
  runSeed,
  normalizeSchemeName,
  schemeKey,
  validateRecord,
  planUpdate,
  reviveDates,
  enrichResearchedRecord,
  loadRawResearchLookup,
  UPDATABLE,
};
