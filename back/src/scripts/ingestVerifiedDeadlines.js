/**
 * ingestVerifiedDeadlines.js
 *
 * Explicit, non-destructive verified-deadline ingestion CLI for ClaimIt (F-02).
 * Refuses any record missing officialSourceUrl (https://), verifiedBy,
 * verifiedAt, valid ISO endDate, deadlineType: "fixed", or deadlineVerified: true.
 *
 * Usage:
 *   node src/scripts/ingestVerifiedDeadlines.js --file path/to/deadlines.json [--dry-run]
 */

const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { ingestVerifiedDeadlines } = require("../services/deadlineIngestion.service");

dotenv.config();

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const fileFlagIdx = args.indexOf("--file");
  const fileArg = fileFlagIdx >= 0 ? args[fileFlagIdx + 1] : null;

  if (!fileArg) {
    console.error("Usage: node src/scripts/ingestVerifiedDeadlines.js --file <manifest.json> [--dry-run]");
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`Manifest file not found: ${resolvedPath}`);
    process.exit(1);
  }

  const records = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
  await connectDB();

  try {
    const summary = await ingestVerifiedDeadlines(records, { dryRun });
    console.log("Verified deadline ingestion summary:", JSON.stringify(summary, null, 2));
    if (summary.rejected > 0 || summary.notFound > 0) {
      process.exitCode = 1;
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Deadline ingestion failed:", err?.message || err);
    process.exit(1);
  });
}
