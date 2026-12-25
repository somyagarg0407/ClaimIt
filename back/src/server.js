require("dotenv").config();

const connectDB = require("./config/db");
const { disconnectDB } = require("./config/db");
const { assertValidStartupConfig } = require("./config/env.config");
const { redactSensitiveText } = require("./middlewares/errorHandler.middleware");
const {
  startNotificationSchedulers,
  stopNotificationSchedulers,
} = require("./services/scheduler.service");

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || "0.0.0.0";

let activeServer = null;
let isShuttingDown = false;
let shutdownPromise = null;

async function shutdownServer({
  signal = "SIGTERM",
  exitCode = 0,
  exitFn = process.exit,
  logger = console,
} = {}) {
  if (isShuttingDown && shutdownPromise) {
    return shutdownPromise;
  }
  isShuttingDown = true;

  shutdownPromise = (async () => {
    logger.log(`[Server] Shutdown initiated (${signal}).`);
    try {
      stopNotificationSchedulers();
    } catch (err) {
      logger.error("[Server] Failed stopping schedulers:", redactSensitiveText(err?.message));
    }

    if (activeServer) {
      if (typeof activeServer.closeIdleConnections === "function") {
        activeServer.closeIdleConnections();
      }
      await new Promise((resolve) => {
        activeServer.close(() => resolve());
      });
      activeServer = null;
    }

    try {
      await disconnectDB();
    } catch (err) {
      logger.error("[Server] Failed disconnecting DB:", redactSensitiveText(err?.message));
    }

    if (typeof exitFn === "function") {
      exitFn(exitCode);
    }
  })();

  return shutdownPromise;
}

async function startServer({
  env = process.env,
  listenPort = env.PORT || PORT,
  listenHost = env.HOST || HOST,
  dbConnector = connectDB,
  schedulerStarter = startNotificationSchedulers,
  appLoader,
} = {}) {
  isShuttingDown = false;
  shutdownPromise = null;
  const configResult = assertValidStartupConfig({ env });

  await dbConnector(env.MONGO_URI);

  // Load Express application only after startup configuration and DB initialization succeed
  // so invalid TRUST_PROXY or missing core secrets fail through assertValidStartupConfig first.
  const app = typeof appLoader === "function" ? appLoader() : require("./app");
  if (typeof app?._internal?.configureTrustProxy === "function") {
    app._internal.configureTrustProxy(app, env.TRUST_PROXY);
  }

  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(listenPort, listenHost, () => resolve(srv));
    srv.once("error", reject);
  });

  // Reverse-proxy safety: keepAliveTimeout above common 60s load-balancer idle
  // timeouts prevents spurious upstream 502s when proxies reuse pooled sockets.
  if (typeof server.keepAliveTimeout === "number") {
    server.keepAliveTimeout = 65000;
  }
  if (typeof server.headersTimeout === "number") {
    server.headersTimeout = 66000;
  }

  activeServer = server;
  console.log(
    `[Server] Listening on http://${listenHost}:${listenPort} (env=${configResult.summary.nodeEnv})`
  );

  if (typeof schedulerStarter === "function") {
    schedulerStarter();
  }

  return server;
}

function registerProcessHandlers({
  targetProcess = process,
  shutdownFn = shutdownServer,
  exitFn = process.exit,
  logger = console,
} = {}) {
  const triggerShutdown = (signal, exitCode) => {
    Promise.resolve(shutdownFn({ signal, exitCode, exitFn, logger })).catch((err) => {
      logger.error(
        "[Server] Graceful shutdown failed:",
        redactSensitiveText(err?.message || "Unknown shutdown error")
      );
      if (typeof exitFn === "function") {
        exitFn(exitCode);
      }
    });
  };

  targetProcess.once("SIGINT", () => {
    triggerShutdown("SIGINT", 0);
  });
  targetProcess.once("SIGTERM", () => {
    triggerShutdown("SIGTERM", 0);
  });
  targetProcess.on("unhandledRejection", (reason) => {
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : String(reason || "Unknown rejection");
    logger.error(
      "[Server] Unhandled Promise Rejection:",
      redactSensitiveText(message)
    );
    triggerShutdown("unhandledRejection", 1);
  });
  targetProcess.on("uncaughtException", (err) => {
    logger.error(
      "[Server] Uncaught Exception:",
      redactSensitiveText(err?.message || "Unknown exception")
    );
    triggerShutdown("uncaughtException", 1);
  });
}

if (require.main === module) {
  registerProcessHandlers();
  startServer().catch((err) => {
    console.error(
      "[Server] Startup aborted:",
      redactSensitiveText(err?.message || "Unknown startup error")
    );
    process.exit(1);
  });
}

module.exports = {
  startServer,
  shutdownServer,
  registerProcessHandlers,
};
