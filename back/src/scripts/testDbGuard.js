function resolveSafeTestMongoUri(defaultTestUri) {
  const candidate = String(process.env.TEST_MONGO_URI || defaultTestUri || "").trim();
  if (!candidate) {
    throw new Error("Database Test Safety Error: No test MongoDB URI configured.");
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Database Test Safety Error: Invalid MongoDB URI "${candidate}".`);
  }

  const host = (parsed.hostname || "").toLowerCase();
  const isLocalHost = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (parsed.protocol === "mongodb+srv:" || !isLocalHost) {
    throw new Error(
      `Database Test Safety Error: Refusing non-local or SRV MongoDB URI ("${parsed.protocol}//${host}") for destructive tests.`
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (!dbName || !/(test|tmp|scratch)/i.test(dbName)) {
    throw new Error(
      `Database Test Safety Error: Refusing to run destructive tests against database "${dbName || "(empty)"}". Database name must contain "test", "tmp", or "scratch".`
    );
  }

  const prodUri = String(process.env.MONGO_URI || "").trim();
  if (prodUri) {
    if (candidate === prodUri) {
      throw new Error(
        "Database Test Safety Error: TEST_MONGO_URI matches production MONGO_URI. Aborting dropDatabase()."
      );
    }
    try {
      const prodDb = new URL(prodUri).pathname.replace(/^\/+/, "");
      if (prodDb && prodDb.toLowerCase() === dbName.toLowerCase()) {
        throw new Error(
          `Database Test Safety Error: Target database "${dbName}" matches production MONGO_URI database. Aborting.`
        );
      }
    } catch (err) {
      if (err.message.startsWith("Database Test Safety Error")) throw err;
    }
  }

  return candidate;
}

module.exports = {
  resolveSafeTestMongoUri,
};
