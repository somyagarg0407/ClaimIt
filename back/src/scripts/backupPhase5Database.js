/**
 * backupPhase5Database.js
 *
 * Read-only backup utility for ClaimIt Phase 5.3 migration.
 * Exports a lossless Extended JSON snapshot of:
 *   - schemes
 *   - claims
 *   - savedschemes
 *   - notifications
 *   - conversations
 *
 * Usage:
 *   node src/scripts/backupPhase5Database.js [--out <dir>] [--uri <mongoUri>]
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const { EJSON } = require("mongoose").mongo.BSON;

dotenv.config();

const BACKUP_COLLECTIONS = [
  "schemes",
  "claims",
  "savedschemes",
  "notifications",
  "conversations",
];

const DEFAULT_BACKUP_ROOT = path.resolve(
  __dirname,
  "../../../data-pipeline/output/phase5_final_60/backups"
);

function timestampSlug(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, "-");
}

function sha256(content) {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

/**
 * Exports all required collections from an active MongoDB Db handle using Extended JSON
 * so ObjectIds and Dates are preserved losslessly for deterministic restore.
 */
async function createDatabaseBackup({ db, outDir, collections = BACKUP_COLLECTIONS }) {
  if (!db) {
    throw new Error("Database handle `db` is required for createDatabaseBackup().");
  }

  const targetDir =
    outDir || path.join(DEFAULT_BACKUP_ROOT, `backup_${timestampSlug()}`);
  fs.mkdirSync(targetDir, { recursive: true });

  const manifest = {
    createdAt: new Date().toISOString(),
    databaseName: db.databaseName,
    format: "mongodb-extended-json-relaxed-false",
    collections: {},
    totalDocuments: 0,
  };

  for (const name of collections) {
    const docs = await db.collection(name).find({}).toArray();
    const serialized = EJSON.stringify(docs, null, 2, { relaxed: false });
    const fileName = `${name}.ejson.json`;
    const filePath = path.join(targetDir, fileName);
    fs.writeFileSync(filePath, serialized, "utf8");

    manifest.collections[name] = {
      file: fileName,
      count: docs.length,
      sha256: sha256(serialized),
    };
    manifest.totalDocuments += docs.length;
  }

  const manifestPath = path.join(targetDir, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");

  return { backupDir: targetDir, manifestPath, manifest };
}

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx > -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

async function main() {
  const uri = parseArg("--uri") || process.env.MONGO_URI;
  const outDir = parseArg("--out");
  if (!uri) {
    throw new Error("MONGO_URI is required (via env or --uri <mongoUri>).");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, family: 4 });
  try {
    const result = await createDatabaseBackup({
      db: mongoose.connection.db,
      outDir,
    });
    console.log(`Backup written cleanly to: ${result.backupDir}`);
    console.log(JSON.stringify(result.manifest, null, 2));
  } finally {
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Backup failed:", err);
    process.exit(1);
  });
}

module.exports = {
  BACKUP_COLLECTIONS,
  createDatabaseBackup,
};
