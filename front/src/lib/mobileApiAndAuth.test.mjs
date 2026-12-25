import assert from "node:assert/strict";
import {
  apiRequest,
  buildUserFriendlyHttpMessage,
  normalizeEndpoint,
  resolveApiBaseUrl,
} from "./api.js";
import { getGoogleOriginContextWarning } from "./googleAuth.js";
import { getFallbackNotice } from "./ai.js";

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.message}`);
    failed += 1;
  }
}

async function run() {
  console.log("\n--- Mobile API URL, Error Mapping & Google OAuth Context Tests ---");

  await test("1. Configured VITE_API_URL trims spaces and trailing slashes", () => {
    assert.equal(
      resolveApiBaseUrl({ envUrl: "  https://api.claimit.example/api///  " }),
      "https://api.claimit.example/api"
    );
  });

  await test("2. Private LAN HTTP origins derive matching LAN backend host (no localhost trap on phone)", () => {
    assert.equal(
      resolveApiBaseUrl({
        envUrl: "",
        locationObj: { protocol: "http:", hostname: "192.168.1.42", origin: "http://192.168.1.42:5173" },
      }),
      "http://192.168.1.42:5000/api"
    );
    assert.equal(
      resolveApiBaseUrl({
        envUrl: "",
        locationObj: { protocol: "http:", hostname: "10.0.0.15", origin: "http://10.0.0.15:5173" },
      }),
      "http://10.0.0.15:5000/api"
    );
  });

  await test("3. Deployed HTTPS origin never falls back to http://localhost (prevents mixed-content error)", () => {
    assert.equal(
      resolveApiBaseUrl({
        envUrl: "",
        locationObj: { protocol: "https:", hostname: "claimit.in", origin: "https://claimit.in" },
      }),
      "https://claimit.in/api"
    );
  });

  await test("4. normalizeEndpoint handles missing/present leading slashes", () => {
    assert.equal(normalizeEndpoint("auth/login"), "/auth/login");
    assert.equal(normalizeEndpoint("/auth/register"), "/auth/register");
    assert.equal(normalizeEndpoint(""), "");
  });

  await test("5. buildUserFriendlyHttpMessage masks generic 500s and keeps clear 4xx messages", () => {
    assert.equal(
      buildUserFriendlyHttpMessage(500, "Internal server error"),
      "The server is temporarily unavailable. Please try again in a moment."
    );
    assert.equal(
      buildUserFriendlyHttpMessage(409, "An account with this email already exists."),
      "An account with this email already exists."
    );
    assert.equal(
      buildUserFriendlyHttpMessage(401, ""),
      "Authentication failed. Please sign in again."
    );
  });

  await test("6. apiRequest turns TypeError('Failed to fetch') into friendly NETWORK_ERROR", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    try {
      await assert.rejects(
        () => apiRequest("/auth/login", { method: "POST", body: "{}" }),
        (err) => {
          assert.equal(err.code, "NETWORK_ERROR");
          assert.equal(err.isNetworkError, true);
          assert.ok(!/Failed to fetch/i.test(err.message));
          return true;
        }
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("7. apiRequest turns aborted timeout into TIMEOUT error", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          const abortErr = new Error("Aborted");
          abortErr.name = "AbortError";
          reject(abortErr);
        });
      });

    try {
      await assert.rejects(
        () => apiRequest("/auth/login", { method: "POST", body: "{}", timeoutMs: 15 }),
        (err) => err.code === "TIMEOUT" && err.isNetworkError === true
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("8. Google context helper warns on HTTP LAN IP and in-app WebViews, but allows HTTPS & localhost", () => {
    const lanWarn = getGoogleOriginContextWarning({
      locationObj: { protocol: "http:", hostname: "192.168.1.10" },
      userAgent: "Mozilla/5.0 Chrome/120.0 Mobile Safari/537.36",
    });
    assert.ok(lanWarn && /HTTPS/i.test(lanWarn));

    const igWarn = getGoogleOriginContextWarning({
      locationObj: { protocol: "https:", hostname: "claimit.in" },
      userAgent: "Mozilla/5.0 Instagram 310.0.0.0 Android",
    });
    assert.ok(igWarn && /in-app browsers/i.test(igWarn));

    assert.equal(
      getGoogleOriginContextWarning({
        locationObj: { protocol: "https:", hostname: "claimit.in" },
        userAgent: "Mozilla/5.0 Chrome/120.0 Mobile Safari/537.36",
      }),
      null
    );
    assert.equal(
      getGoogleOriginContextWarning({
        locationObj: { protocol: "http:", hostname: "localhost" },
        userAgent: "Mozilla/5.0 Chrome/120.0",
      }),
      null
    );
  });

  await test("9. apiRequest suppresses global AUTH_EXPIRED_EVENT on INVALID_PASSWORD re-auth 401 but dispatches on INVALID_SESSION", async () => {
    const originalFetch = globalThis.fetch;
    const originalWindow = globalThis.window;
    const dispatched = [];
    globalThis.window = {
      location: { protocol: "http:", hostname: "localhost", origin: "http://localhost:5173" },
      dispatchEvent(ev) {
        dispatched.push(ev.type);
      },
    };
    if (typeof globalThis.CustomEvent === "undefined") {
      globalThis.CustomEvent = class {
        constructor(type) {
          this.type = type;
        }
      };
    }

    try {
      globalThis.fetch = async () => ({
        ok: false,
        status: 401,
        async json() {
          return {
            success: false,
            code: "INVALID_PASSWORD",
            message: "Incorrect password. Account deletion cancelled.",
          };
        },
      });
      await assert.rejects(
        () =>
          apiRequest("/users/me", {
            method: "DELETE",
            headers: { Authorization: "Bearer tok" },
          }),
        (err) => err.code === "INVALID_PASSWORD"
      );
      assert.equal(dispatched.length, 0);

      globalThis.fetch = async () => ({
        ok: false,
        status: 401,
        async json() {
          return {
            success: false,
            code: "INVALID_GOOGLE_REAUTH",
            message: "Fresh Google verification failed or expired.",
          };
        },
      });
      await assert.rejects(
        () =>
          apiRequest("/users/me", {
            method: "DELETE",
            headers: { Authorization: "Bearer tok" },
          }),
        (err) => err.code === "INVALID_GOOGLE_REAUTH"
      );
      assert.equal(dispatched.length, 0);

      globalThis.fetch = async () => ({
        ok: false,
        status: 401,
        async json() {
          return {
            success: false,
            code: "INVALID_SESSION",
            message: "Session invalid.",
          };
        },
      });
      await assert.rejects(
        () =>
          apiRequest("/users/me", {
            headers: { Authorization: "Bearer tok" },
          }),
        (err) => err.code === "INVALID_SESSION"
      );
      assert.equal(dispatched.length, 1);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.window = originalWindow;
    }
  });

  await test("10. Google login ACCOUNT_NOT_FOUND preserves registration prompt and does not dispatch AUTH_EXPIRED_EVENT", async () => {
    const originalFetch = globalThis.fetch;
    const originalWindow = globalThis.window;
    const dispatched = [];
    globalThis.window = {
      location: { protocol: "http:", hostname: "localhost", origin: "http://localhost:5173" },
      dispatchEvent(ev) {
        dispatched.push(ev.type);
      },
    };

    try {
      globalThis.fetch = async (_url, init) => {
        const parsed = JSON.parse(init.body || "{}");
        assert.equal(parsed.mode, "login");
        return {
          ok: false,
          status: 404,
          async json() {
            return {
              success: false,
              code: "ACCOUNT_NOT_FOUND",
              message: "No account found with this Google email. Please register first.",
            };
          },
        };
      };

      await assert.rejects(
        () =>
          apiRequest("/auth/google", {
            method: "POST",
            body: JSON.stringify({ credential: "fake-google-tok", mode: "login" }),
          }),
        (err) =>
          err.status === 404 &&
          err.code === "ACCOUNT_NOT_FOUND" &&
          err.message === "No account found with this Google email. Please register first."
      );
      assert.equal(dispatched.length, 0);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.window = originalWindow;
    }
  });

  await test("11. HTTP 429 RATE_LIMITED surfaces helpful rate-limit message, preserves retryAfterSeconds, and does not log out session", async () => {
    const originalFetch = globalThis.fetch;
    const originalWindow = globalThis.window;
    const dispatched = [];
    globalThis.window = {
      location: { protocol: "http:", hostname: "localhost", origin: "http://localhost:5173" },
      dispatchEvent(ev) {
        dispatched.push(ev.type);
      },
    };

    try {
      // Structured backend 429 RATE_LIMITED response on /auth/login
      globalThis.fetch = async () => ({
        ok: false,
        status: 429,
        async json() {
          return {
            success: false,
            code: "RATE_LIMITED",
            message:
              "Too many login attempts for this account from your network. Please wait a few minutes and try again.",
            retryAfterSeconds: 420,
          };
        },
      });

      await assert.rejects(
        () =>
          apiRequest("/auth/login", {
            method: "POST",
            body: JSON.stringify({ email: "user@example.com", password: "wrong" }),
          }),
        (err) =>
          err.status === 429 &&
          err.code === "RATE_LIMITED" &&
          err.data?.retryAfterSeconds === 420 &&
          /Too many login attempts/i.test(err.message)
      );

      // Authenticated 429 on /users/me/email/verify-otp must NOT dispatch AUTH_EXPIRED_EVENT
      await assert.rejects(
        () =>
          apiRequest("/users/me/email/verify-otp", {
            method: "POST",
            headers: { Authorization: "Bearer active-token" },
            body: JSON.stringify({ otp: "000000" }),
          }),
        (err) => err.status === 429 && err.code === "RATE_LIMITED"
      );
      assert.equal(dispatched.length, 0);

      // Non-JSON 429 fallback uses buildUserFriendlyHttpMessage(429)
      globalThis.fetch = async () => ({
        ok: false,
        status: 429,
        async json() {
          throw new Error("Invalid JSON");
        },
      });

      await assert.rejects(
        () =>
          apiRequest("/auth/google", {
            method: "POST",
            body: JSON.stringify({ credential: "tok" }),
          }),
        (err) =>
          err.status === 429 &&
          err.code === "HTTP_429" &&
          /Too many requests right now/i.test(err.message)
      );
      assert.equal(
        buildUserFriendlyHttpMessage(429, ""),
        "Too many requests right now. Please wait a moment and try again."
      );
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.window = originalWindow;
    }
  });

  await test("12. 172.26.83.162 LAN origin resolves matching LAN backend URL while preserving Google OAuth HTTPS warning", () => {
    assert.equal(
      resolveApiBaseUrl({
        envUrl: "",
        locationObj: {
          protocol: "http:",
          hostname: "172.26.83.162",
          origin: "http://172.26.83.162:5173",
        },
      }),
      "http://172.26.83.162:5000/api"
    );

    const oauthWarn = getGoogleOriginContextWarning({
      locationObj: { protocol: "http:", hostname: "172.26.83.162" },
      userAgent: "Mozilla/5.0 Chrome/120.0 Mobile Safari/537.36",
    });
    assert.ok(oauthWarn && /HTTPS/i.test(oauthWarn));
  });

  await test("13. Frontend AI fallback messages never expose internal backend secret names", () => {
    const notConfigured = getFallbackNotice("not_configured");
    const authFailed = getFallbackNotice("auth_failed");
    assert.ok(notConfigured && !/GEMINI_API_KEY/i.test(notConfigured));
    assert.ok(authFailed && !/GEMINI_API_KEY/i.test(authFailed));
  });

  console.log(`\nMobile API/Auth tests complete: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();
