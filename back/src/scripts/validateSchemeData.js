/**
 * validateSchemeData.js
 *
 * Offline + throwaway-DB validator for ClaimIt's integrated scheme datasets.
 *
 *   node src/scripts/validateSchemeData.js
 *   node src/scripts/validateSchemeData.js --db mongodb://127.0.0.1:27017/claimit_seed_test
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const mongoose = require("mongoose");
const Scheme = require("../models/Scheme.model");
const { resolveSafeTestMongoUri } = require("./testDbGuard");
const {
  validateRecord,
  reviveDates,
  schemeKey,
  enrichResearchedRecord,
  loadRawResearchLookup,
} = require("./seedSchemes");
const { checkSchemeEligibility } = require("../services/eligibility.service");

const ROOT = path.join(__dirname, "../..");
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const NORMALIZED = read("src/data/schemes.normalized.json");
const BASELINE = read("src/data/schemes.baseline.json");
const REVIEW = read("src/data/schemes.review.json").schemes;
const RAW = read("src/data/research/research.raw.json").schemes;
const AUDIT = read("src/data/research/conversion-audit.json");

const results = [];
const check = (area, name, ok, detail = "") => {
  results.push({ area, name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${area}] ${name}${detail ? " — " + detail : ""}`);
};

const dbArgIdx = process.argv.indexOf("--db");
const DB_URI = dbArgIdx > -1 ? process.argv[dbArgIdx + 1] : null;
const hostOf = (u) => new URL(u).hostname;

(async () => {
  const rawLookup = loadRawResearchLookup();
  const enrichedNormalized = NORMALIZED.map((rec) =>
    enrichResearchedRecord(rec, rawLookup)
  );

  let bad = 0;
  for (const rec of enrichedNormalized) {
    const problems = await validateRecord(reviveDates(rec));
    if (problems.length) {
      bad++;
      console.log("   ", rec.name, problems);
    }
  }
  check(
    "1 model",
    `all ${enrichedNormalized.length} production records pass Scheme model + validation`,
    bad === 0
  );

  check(
    "2 nulls",
    "no null values in normalized dataset",
    JSON.stringify(NORMALIZED).indexOf("null") === -1
  );

  const keys = NORMALIZED.map((r) => schemeKey(r.name));
  check(
    "3 duplicates",
    "no duplicate normalized names inside schemes.normalized.json",
    new Set(keys).size === keys.length
  );

  const overlapBaseline = NORMALIZED.filter((r) =>
    BASELINE.some((b) => schemeKey(b.name) === schemeKey(r.name))
  ).map((r) => r.name);
  check(
    "3 duplicates",
    "only PM-KISAN overlaps existing 11 baseline schemes",
    overlapBaseline.length === 1 && /KISAN/.test(overlapBaseline[0]),
    overlapBaseline.join("; ")
  );

  const reviewKeys = REVIEW.map((r) => schemeKey(r.name));
  check(
    "3 duplicates",
    `production (${NORMALIZED.length}) + review (${REVIEW.length}) = all ${RAW.length} researched records`,
    NORMALIZED.length + REVIEW.length === RAW.length &&
      new Set([...keys, ...reviewKeys]).size === RAW.length
  );

  const urls = NORMALIZED.flatMap((r) => [
    r.officialLinks.officialWebsite,
    r.officialLinks.applicationPortal,
  ]);
  check(
    "4 urls",
    "every production URL host is .gov.in / .nic.in",
    urls.every((u) => /\.(gov|nic)\.in$/.test(hostOf(u)))
  );

  check(
    "5 review",
    "no needs_review or incomplete scheme promoted into normalized dataset",
    AUDIT.filter((a) => a.disposition !== "review").every(
      (a) => a.researchStatus === "verified"
    )
  );

  const live = [
    ...BASELINE,
    ...enrichedNormalized.filter((r) => !/KISAN/.test(r.name)),
  ];
  const U = (o) => ({
    age: 35,
    gender: "Male",
    state: "Delhi",
    annualIncome: 200000,
    occupation: "Farmer",
    category: "General",
    education: "Undergraduate",
    ...o,
  });
  const eligibleNames = (user) =>
    live.filter((s) => checkSchemeEligibility(user, s).eligible).map((s) => s.name);
  const has = (list, re) => list.some((n) => re.test(n));

  const gj = eligibleNames(U({ state: "Gujarat" }));
  const br = eligibleNames(U({ state: "Bihar" }));
  const mpSE = eligibleNames(
    U({ state: "Madhya Pradesh", occupation: "Self-employed" })
  );
  check(
    "6 engine",
    "Gujarat farmer matches Kisan Parivahan, PMKSY, KCC (not Bihar Cluster Bagwani)",
    has(gj, /Parivahan/) &&
      has(gj, /Per Drop/) &&
      has(gj, /Kisan Credit/) &&
      !has(gj, /Cluster/)
  );
  check(
    "6 engine",
    "Bihar farmer matches Cluster Bagwani (not Gujarat Parivahan)",
    has(br, /Cluster/) && !has(br, /Parivahan/)
  );
  check(
    "6 engine",
    "Sambal 2.0 matches MP self-employed, not Gujarat",
    has(mpSE, /Sambal/) &&
      !has(eligibleNames(U({ state: "Gujarat", occupation: "Self-employed" })), /Sambal/)
  );

  // Negative validator checks
  const expectBad = async (label, mutate) => {
    const d = JSON.parse(JSON.stringify(NORMALIZED[1]));
    mutate(d);
    const ok = (await validateRecord(reviveDates(d))).length > 0;
    check("7 validator", `rejects ${label}`, ok);
  };
  await expectBad("null minAge", (d) => (d.eligibility.minAge = null));
  await expectBad("unknown eligibility key", (d) => (d.eligibility.bogusRuleKey = true));
  await expectBad("minAge > maxAge", (d) => {
    d.eligibility.minAge = 50;
    d.eligibility.maxAge = 20;
  });

  if (DB_URI) {
    const prevTestUri = process.env.TEST_MONGO_URI;
    process.env.TEST_MONGO_URI = DB_URI;
    let safeDbUri;
    try {
      safeDbUri = resolveSafeTestMongoUri(DB_URI);
    } finally {
      if (prevTestUri === undefined) delete process.env.TEST_MONGO_URI;
      else process.env.TEST_MONGO_URI = prevTestUri;
    }
    const dbName = new URL(safeDbUri).pathname.slice(1);
    const runSeedCli = (uri, extra = []) => {
      let out = "";
      let code = 0;
      try {
        out = execFileSync("node", [path.join(__dirname, "seedSchemes.js"), ...extra], {
          encoding: "utf8",
          env: { ...process.env, MONGO_URI: uri, NODE_NO_WARNINGS: "1" },
        });
      } catch (e) {
        out = (e.stdout || "") + (e.stderr || "");
        code = e.status || 1;
      }
      const num = (label) =>
        Number((out.match(new RegExp(`${label}\\s*:\\s*(\\d+)`)) || [])[1]);
      return {
        out,
        code,
        inserted: num("inserted"),
        updated: num("updated"),
        skipped: num("skipped"),
        failed: num("failed"),
      };
    };

    const hashAll = (docs) =>
      crypto
        .createHash("sha256")
        .update(
          JSON.stringify(docs.sort((a, b) => String(a._id).localeCompare(String(b._id))))
        )
        .digest("hex");

    await mongoose.connect(DB_URI);
    await mongoose.connection.dropDatabase();
    const dry = runSeedCli(DB_URI, ["--dry-run"]);
    check(
      "8 db-seed",
      "--dry-run writes 0 docs",
      dry.code === 0 && (await Scheme.countDocuments()) === 0
    );

    const r1 = runSeedCli(DB_URI);
    const docs1 = await Scheme.find().lean();
    const snap1 = hashAll(docs1);
    const r2 = runSeedCli(DB_URI);
    const docs2 = await Scheme.find().lean();
    const snap2 = hashAll(docs2);

    check(
      "8 db-seed",
      "first run inserts 17 (11 baseline + 6 new) & refreshes PM-KISAN",
      r1.code === 0 && r1.inserted === 17 && r1.updated === 1 && r1.failed === 0 && docs1.length === 17
    );
    check(
      "8 db-seed",
      "second run is completely idempotent (0 inserted, 0 updated, identical hashes)",
      r2.code === 0 && r2.inserted === 0 && r2.updated === 0 && snap1 === snap2
    );

    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }

  const failedCount = results.filter((r) => !r.ok).length;
  console.log(`\nValidation complete: ${results.length - failedCount}/${results.length} passed`);
  process.exitCode = failedCount > 0 ? 1 : 0;
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
