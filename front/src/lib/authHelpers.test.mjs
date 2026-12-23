import assert from "node:assert/strict";
import {
  AUTH_TOKEN_KEY,
  executeLogoutFlow,
  getLogoutWarningNotice,
  getStoredToken,
  isAuthRejectionError,
  resolveProtectedRouteState,
  revokeSessionOnServer,
  setStoredToken,
} from "./authHelpers.js";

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

function makeMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

console.log("\n--- Auth Session Restoration, Remember Me & ProtectedRoute Tests ---");

test("1. Slow restoration (loading=true) never redirects prematurely even while isAuthenticated=false", () => {
  const state = resolveProtectedRouteState({
    isAuthenticated: false,
    loading: true,
    hasToken: true,
    authError: null,
  });
  assert.equal(state, "loading");
});

test("2. Valid restored session renders protected route directly", () => {
  const state = resolveProtectedRouteState({
    isAuthenticated: true,
    loading: false,
    hasToken: true,
    authError: null,
  });
  assert.equal(state, "allow");
});

test("3. No token after initialization redirects to login", () => {
  const state = resolveProtectedRouteState({
    isAuthenticated: false,
    loading: false,
    hasToken: false,
    authError: null,
  });
  assert.equal(state, "redirect");
});

test("4. Temporary backend/network outage with stored token enters recoverable error state instead of logging out", () => {
  const networkError = new TypeError("Failed to fetch");
  assert.equal(isAuthRejectionError(networkError), false);

  const serverError = Object.assign(new Error("Service Unavailable"), { status: 503 });
  assert.equal(isAuthRejectionError(serverError), false);

  const state = resolveProtectedRouteState({
    isAuthenticated: false,
    loading: false,
    hasToken: true,
    authError: "Unable to verify your session right now.",
  });
  assert.equal(state, "error");
});

test("5. Genuine invalid/expired token (401/403/404) is classified as auth rejection and redirects", () => {
  assert.equal(isAuthRejectionError({ status: 401 }), true);
  assert.equal(isAuthRejectionError({ status: 403 }), true);
  assert.equal(isAuthRejectionError({ status: 404 }), true);

  const state = resolveProtectedRouteState({
    isAuthenticated: false,
    loading: false,
    hasToken: false,
    authError: null,
  });
  assert.equal(state, "redirect");
});

test("6. Remember Me stores in localStorage when true, sessionStorage when false, and clears both on logout", () => {
  const local = makeMemoryStorage();
  const session = makeMemoryStorage();
  globalThis.window = { localStorage: local, sessionStorage: session };

  setStoredToken("tok-remember", { remember: true });
  assert.equal(local.getItem(AUTH_TOKEN_KEY), "tok-remember");
  assert.equal(session.getItem(AUTH_TOKEN_KEY), null);
  assert.equal(getStoredToken(), "tok-remember");

  setStoredToken("tok-session", { remember: false });
  assert.equal(local.getItem(AUTH_TOKEN_KEY), null);
  assert.equal(session.getItem(AUTH_TOKEN_KEY), "tok-session");
  assert.equal(getStoredToken(), "tok-session");

  setStoredToken(null);
  assert.equal(local.getItem(AUTH_TOKEN_KEY), null);
  assert.equal(session.getItem(AUTH_TOKEN_KEY), null);
  assert.equal(getStoredToken(), null);

  delete globalThis.window;
});

await test("7. Successful server logout revokes JWT immediately, clears local session first, and emits no warning", async () => {
  const order = [];
  const calls = [];
  const res = await executeLogoutFlow({
    activeToken: "jwt-success",
    clearLocalSession: () => order.push("cleared"),
    requestFn: async (endpoint, opts) => {
      order.push("requested");
      calls.push({ endpoint, opts });
      return { success: true };
    },
    onRevocationWarning: () => order.push("warned"),
  });

  assert.deepEqual(order, ["cleared", "requested"]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].endpoint, "/auth/logout");
  assert.equal(calls[0].opts.method, "POST");
  assert.equal(calls[0].opts.keepalive, true);
  assert.equal(calls[0].opts.headers.Authorization, "Bearer jwt-success");
  assert.equal(res.ok, true);
  assert.equal(res.revoked, true);
  assert.equal(res.confirmed, true);
  assert.equal(res.alreadyInvalid, false);
  assert.equal(res.reason, "revoked");
});

await test("8. Network failure clears local session immediately, marks revocation unconfirmed, and warns user", async () => {
  let cleared = false;
  const warnings = [];
  const res = await executeLogoutFlow({
    activeToken: "jwt-net-err",
    clearLocalSession: () => {
      cleared = true;
    },
    requestFn: async () => {
      throw Object.assign(new Error("Unable to reach server"), {
        code: "NETWORK_ERROR",
        isNetworkError: true,
      });
    },
    onRevocationWarning: (notice, result) => warnings.push({ notice, result }),
  });

  assert.equal(cleared, true);
  assert.equal(res.ok, false);
  assert.equal(res.revoked, false);
  assert.equal(res.confirmed, false);
  assert.equal(res.reason, "network_error");
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].notice.title, "Signed out on this device");
});

await test("9. Timeout failure does not claim revocation succeeded and triggers timeout warning", async () => {
  const warnings = [];
  const res = await executeLogoutFlow({
    activeToken: "jwt-timeout",
    clearLocalSession: () => {},
    requestFn: async () => {
      throw Object.assign(new Error("Request timed out"), {
        code: "TIMEOUT",
        isNetworkError: true,
      });
    },
    onRevocationWarning: (notice) => warnings.push(notice),
  });

  assert.equal(res.ok, false);
  assert.equal(res.revoked, false);
  assert.equal(res.confirmed, false);
  assert.equal(res.reason, "timeout");
  assert.equal(warnings.length, 1);
  assert.ok(/timed out/i.test(warnings[0].description));
});

await test("10. HTTP 503 failure clears local session, marks server_error, and emits non-blocking warning", async () => {
  const warnings = [];
  const res = await executeLogoutFlow({
    activeToken: "jwt-503",
    clearLocalSession: () => {},
    requestFn: async () => {
      throw Object.assign(new Error("Service Unavailable"), {
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    },
    onRevocationWarning: (notice) => warnings.push(notice),
  });

  assert.equal(res.ok, false);
  assert.equal(res.revoked, false);
  assert.equal(res.confirmed, false);
  assert.equal(res.reason, "server_error");
  assert.equal(res.status, 503);
  assert.equal(warnings.length, 1);
});

await test("11. Already-invalid token (401) is treated as effectively revoked with no misleading failure warning", async () => {
  const warnings = [];
  const res = await executeLogoutFlow({
    activeToken: "jwt-401",
    clearLocalSession: () => {},
    requestFn: async () => {
      throw Object.assign(new Error("Session invalidated"), {
        status: 401,
        code: "SESSION_INVALIDATED",
      });
    },
    onRevocationWarning: (notice) => warnings.push(notice),
  });

  assert.equal(res.ok, true);
  assert.equal(res.revoked, true);
  assert.equal(res.confirmed, true);
  assert.equal(res.alreadyInvalid, true);
  assert.equal(res.reason, "already_invalid");
  assert.equal(res.status, 401);
  assert.equal(warnings.length, 0);
});

await test("12. Missing token skips server request without warnings", async () => {
  let called = false;
  const warnings = [];
  const res = await executeLogoutFlow({
    activeToken: null,
    clearLocalSession: () => {},
    requestFn: async () => {
      called = true;
    },
    onRevocationWarning: (notice) => warnings.push(notice),
  });

  assert.equal(called, false);
  assert.equal(res.skipped, true);
  assert.equal(res.reason, "no_token");
  assert.equal(warnings.length, 0);
});

await test("13. Account deletion cleanup (skipServerRevoke) clears local storage with zero redundant logout calls", async () => {
  const local = makeMemoryStorage();
  const session = makeMemoryStorage();
  globalThis.window = { localStorage: local, sessionStorage: session };
  setStoredToken("jwt-deleted-user", { remember: true });

  let called = false;
  const warnings = [];
  const res = await executeLogoutFlow({
    activeToken: "jwt-deleted-user",
    skipServerRevoke: true,
    clearLocalSession: () => setStoredToken(null),
    requestFn: async () => {
      called = true;
    },
    onRevocationWarning: (notice) => warnings.push(notice),
  });

  assert.equal(called, false);
  assert.equal(getStoredToken(), null);
  assert.equal(res.skipped, true);
  assert.equal(res.reason, "skipped");
  assert.equal(warnings.length, 0);
  delete globalThis.window;
});

await test("14. Concurrent duplicate logout calls with the same token deduplicate to a single POST /auth/logout request", async () => {
  let callCount = 0;
  const mockApi = async () => {
    callCount += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { success: true };
  };

  const [r1, r2, r3] = await Promise.all([
    revokeSessionOnServer("jwt-dedupe", mockApi),
    revokeSessionOnServer("jwt-dedupe", mockApi),
    revokeSessionOnServer("jwt-dedupe", mockApi),
  ]);

  assert.equal(callCount, 1);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, true);
  assert.equal(getLogoutWarningNotice(r1), null);
});

console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
