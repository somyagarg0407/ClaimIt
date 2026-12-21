import assert from "node:assert/strict";
import {
  AUTH_TOKEN_KEY,
  getStoredToken,
  isAuthRejectionError,
  resolveProtectedRouteState,
  setStoredToken,
} from "./authHelpers.js";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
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

console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
