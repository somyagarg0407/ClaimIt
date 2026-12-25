# ClaimIt — Phase 06 Security Vulnerability Remediation Report
## SEC-06: Regex Injection, ReDoS & Malformed Input Handling

**Date:** 2026-12-23  
**Remediation Scope:** Exclusively `SEC-06` ([CLAIMIT_FULL_SECURITY_AUDIT.md](file:///e:/ClaimIt%20AG/docs/qa/CLAIMIT_FULL_SECURITY_AUDIT.md))  
**Workspace:** `E:\ClaimIt AG`  

---

## 1. Original Vulnerability

- **Finding:** `SEC-06` — Unescaped Regex Injection / ReDoS (`GET /api/schemes?occupation=`) & Malformed Query / Request-Body Crashes (Medium, CVSS `5.3`).
- **Security Impact:**
  1. Unauthenticated callers could pass malformed regex metacharacters (`(`, `[`) in `GET /api/schemes?occupation=` to trigger uncaught `SyntaxError` HTTP `500` responses, or pass nested quantifier patterns (`((a+)+)$`) / wildcard patterns (`.*`) into MongoDB `$regex` evaluation.
  2. Repeated query parameters (`?category=a&category=b`, `?benefitType=a&benefitType=b`, etc.) triggered uncaught `TypeError` HTTP `500` exceptions (`category.split is not a function`, `benefitType.toLowerCase is not a function`) because Express parses repeated query parameters as `Array`s.
  3. Sending `PUT /api/users/me` without a request body (`req.body === undefined`) triggered an uncaught `TypeError: Cannot convert undefined or null to object` at `Object.keys(req.body)` (HTTP `500`), while JSON array bodies (`[]`) bypassed object validation.

---

## 2. Root Cause

1. [scheme.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/scheme.controller.js) (`getAllSchemes`, line 353 prior to fix) interpolated unescaped query values directly into `new RegExp(\`^${occ}$\`, 'i')` and assumed `category`, `state`, `occupation`, `casteCategory`, `education`, and `benefitType` were always `string`s when calling `.split(",")` / `.toLowerCase()`.
2. [user.validation.js](file:///e:/ClaimIt%20AG/back/src/validations/user.validation.js) (`validateUserProfile`, line 22 prior to fix) called `Object.keys(req.body)` before verifying that `req.body` is a non-null, non-array object, and lacked `Number.isFinite` / string length bounds.
3. [user.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/user.controller.js) (`updateNotificationPreferences`, line 227 prior to fix) fell back via `req.body || {}`, allowing empty/missing bodies or JSON arrays (`[]`) to proceed and return `200` instead of `400`.

---

## 3. Files Changed

| File Path | What Changed | Why It Changed |
| --- | --- | --- |
| [back/src/controllers/scheme.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/scheme.controller.js) | Added `escapeRegex`, `parseScalarQueryParam`, and `parseMultiValueQueryParam`; validated all `getAllSchemes` query params (`search`, `category`, `state`, `occupation`, `casteCategory`, `education`, `gender`, `benefitType`, `age`, `income`, `includeClosed`, `status`, `featured`, `sort`, `page`, `limit`); escaped `occupation` regexes via `escapeRegex(occ)`; exported helpers via `_internal`. | Eliminate regex injection / ReDoS (`500` on `(`, `[`), enforce length/item bounds, intentionally support repeated multi-value filter params (`?category=a&category=b`), and reject unexpected scalar arrays/objects with `400 INVALID_QUERY`. |
| [back/src/validations/user.validation.js](file:///e:/ClaimIt%20AG/back/src/validations/user.validation.js) | Added non-null plain-object guard (`!req.body \|\| typeof req.body !== "object" \|\| Array.isArray(req.body)`) returning `400 INVALID_REQUEST_BODY`; added `Number.isFinite` checks on `age`/`annualIncome` and length caps (`fullName <= 120`, `email <= 254`, profile string fields `<= 120`, `interestedCategories <= 30` items / `<= 100` chars). | Prevent `Object.keys(req.body)` crash when body is omitted (`500`), reject array bodies, and bound string/email inputs before regex/DB processing. |
| [back/src/controllers/user.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/user.controller.js) | Added non-null plain-object body guard (`400 INVALID_REQUEST_BODY`) at the start of `updateNotificationPreferences`. | Prevent missing/array bodies on `PATCH /api/users/preferences` from silently mutating/succeeding. |
| [back/src/scripts/regexAndMalformedInput.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/regexAndMalformedInput.test.js) | Created 13-test SEC-06 unit & HTTP integration suite. | Verify regex escaping, ReDoS mitigation, repeated/malformed query handling, length caps, and malformed request body responses. |
| [back/package.json](file:///e:/ClaimIt%20AG/back/package.json) | Added `"test:regex-security"` script and appended `regexAndMalformedInput.test.js` to `"test"`. | Integrate SEC-06 validation into standard test runs. |
| [docs/PHASE_06_SEC_06_REMEDIATION_REPORT.md](file:///e:/ClaimIt%20AG/docs/PHASE_06_SEC_06_REMEDIATION_REPORT.md) | Created this remediation report. | Document findings, evidence, test coverage, and SEC-07 boundary. |

*(No `.env`, `.env.example`, frontend files, scheme dataset files, or `package-lock.json` were modified.)*

---

## 4. What Was Fixed

1. **Regex Injection & ReDoS (`scheme.controller.js`):**
   - `occupation` now passes every expanded occupation string through `escapeRegex(occ)` before `new RegExp(\`^${escapeRegex(occ)}$\`, "i")`.
   - `search` uses the shared `escapeRegex` helper and enforces `MAX_SEARCH_LENGTH = 200` (`400 INVALID_QUERY` when exceeded).
   - Multi-value filter items are capped at `MAX_FILTER_ITEMS = 20`, `MAX_FILTER_ITEM_LENGTH = 100`, and `MAX_FILTER_RAW_LENGTH = 500`.
2. **Repeated & Malformed Query Parameters (`scheme.controller.js`):**
   - `parseMultiValueQueryParam` supports both comma-separated strings (`?category=Farmers,Education`) and repeated query parameters (`?category=Farmers&category=Education`) while rejecting objects (`{ $ne: ... }`) and non-string array items with `400 INVALID_QUERY`.
   - `parseScalarQueryParam` enforces single-string types and length limits on `search`, `gender`, `benefitType`, `age`, `income`, `includeClosed`, `status`, `featured`, `sort`, `page`, and `limit`, eliminating `TypeError` `500` crashes on repeated scalar params (`?benefitType=a&benefitType=b`).
3. **Malformed Request Bodies (`user.validation.js`, `user.controller.js`):**
   - `PUT /api/users/me` without a body (`req.body === undefined`) or with an array (`[]`) now returns `400 INVALID_REQUEST_BODY` instead of `500` or `200`. (Note: Express 5 `express.json()` `strict: true` already rejects raw JSON primitives `null`, `"hello"`, `123` with `400 INVALID_JSON` in `app.js`.)
   - `PATCH /api/users/preferences` rejects missing or array request bodies with `400 INVALID_REQUEST_BODY`.
   - `validateUserProfile` enforces `Number.isFinite` and string/array length limits (`email <= 254`, `fullName <= 120`, other strings `<= 120`, `interestedCategories <= 30`).

---

## 5. What Was Intentionally Left Unchanged

- **AI Services (`ai.retrieval.service.js`, `ai.schemeDiscovery.service.js`, `ai.intent.service.js`):** Inspected and confirmed all dynamic `new RegExp(...)` calls already wrap user-derived terms in `escapeRegex(...)`, and `ai.controller.js` / `ai.chat.controller.js` already enforce strict string type and length limits (`600` / `2000` chars). All static intent regexes use bounded literals without nested catastrophic quantifiers.
- **Notifications Query (`notification.controller.js`):** Inspected `getNotifications` — `filter`, `category`, and `priority` check literal equality / `Array.includes` against static allowlists, so unexpected arrays or objects cannot inject Mongo operators or crash `.split()`.
- **`GET /api/users/me` (`user.controller.js`):** Ignores `req.query` completely (`User.findById(req.user._id).lean()`).
- **Security Controls SEC-01 through SEC-05 & Auth/CORS/Rate-Limiting/CSP/Proxy/Error-Handling Architecture:** Completely untouched per strict SEC-06 scope.

---

## 6. Claude PDF Findings Verified Against Current Code

| Reported Finding | Classification | Evidence in Current `ClaimIt AG` Codebase |
| --- | --- | --- |
| 1. `GET /schemes?occupation=(` produces HTTP 500 | **Confirmed and open** *(now fixed)* | [scheme.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/scheme.controller.js) interpolated `occ` unescaped into `new RegExp(\`^${occ}$\`, 'i')`, throwing `SyntaxError` (`500`). Fixed via `escapeRegex(occ)`. |
| 2. Unescaped user input reaches `new RegExp` | **Partially fixed** *(remaining instance now fixed)* | Already fixed for `search` (`scheme.controller.js:242`) and AI services (`ai.retrieval.service.js:115,298,314`, `ai.schemeDiscovery.service.js:653`). Remained open only for `occupation` in `scheme.controller.js:353`; now fixed. |
| 3. `GET /schemes?category=a&category=b` produces HTTP 500 | **Confirmed and open** *(now fixed)* | `category.split(",")` (and `state`, `occupation`, `casteCategory`, `education`, plus `benefitType.toLowerCase()`) threw `TypeError` (`500`) when Express parsed repeated query params as an `Array`. Fixed via `parseMultiValueQueryParam` and `parseScalarQueryParam`. *(Also note: under Express 5's default `simple` query parser, bracket params like `?category[$ne]=Farmers` are parsed as literal keys and ignored, while direct object calls are explicitly rejected with `400`.)* |
| 4. `PUT /users/me` without a request body produces HTTP 500 | **Confirmed and open** *(now fixed)* | [user.validation.js](file:///e:/ClaimIt%20AG/back/src/validations/user.validation.js) called `Object.keys(req.body)` unconditionally, throwing `TypeError` (`500`) when `req.body` was `undefined`. Fixed via `!req.body \|\| typeof req.body !== "object" \|\| Array.isArray(req.body)` returning `400 INVALID_REQUEST_BODY`. |

---

## 7. Tests Added (`back/src/scripts/regexAndMalformedInput.test.js`)

- **U1:** `escapeRegex` escapes all regex metacharacters (`([.*+?^${}|\\])`) into literal matchers.
- **U2:** `parseScalarQueryParam` and `parseMultiValueQueryParam` validate scalar strings, arrays, objects (`{ $ne: ... }`), non-string array items, and max length/item limits.
- **U3:** Adversarial ReDoS-like pattern `((a+)+)+$` becomes strictly literal after `escapeRegex` and does not match/backtrack on 5,000-char `'a'` input.
- **Tests 1–11 (Integration `/api/schemes` & `/api/eligibility`):**
  - Normal `occupation=Farmer` and alias `occupation=Self-employed` matching.
  - `occupation=(`, `occupation=[`, `search=[`, and metacharacters `*`, `+`, `.`, `$`, `^`, `|`, `\`, `?`, `{1,2}` return `200` cleanly as literal searches (never `500`, and `.*` does not match `"Farmer"`).
  - Adversarial ReDoS patterns (`((a+)+)+$`, `([a-zA-Z]+)*$`, `(x+x+)+y`, `(?<bad`, `\`, `[a-z`, `a{999999}`) return `200` cleanly.
  - Oversized `search` (`250` chars), `occupation` (`120` chars), and `> 20` categories return `400 INVALID_QUERY`.
  - Repeated query params `?category=Farmers&category=Education` and `?occupation=Farmer&occupation=Student` return `200` with combined results; repeated scalar params (`?benefitType=cash&benefitType=loan`, `?search=a&search=b`, `?gender=Male&gender=Female`, `?status=Active&status=Closed`) return `400 INVALID_QUERY`.
  - Bracket keys under Express 5 simple parser (`?category[$ne]=Farmers`, `?gender[$ne]=Male`, etc.) safely do not inject operators or return `500`, and direct object inputs into `getAllSchemes` return `400 INVALID_QUERY`.
  - Existing category, benefitType, search, and `/api/eligibility` behaviors remain intact.
- **Test 12 (`GET /api/users/me`, `PUT /api/users/me`, `PATCH /api/users/preferences`):**
  - `GET /api/users/me?foo=(&a=1&a=2&x[$ne]=1` returns `200`.
  - `PUT /api/users/me` without body or with `[]` returns `400 INVALID_REQUEST_BODY`; JSON primitives (`null`, `"hello"`, `123`) return `400 INVALID_JSON`; oversized `fullName` returns `400`; DB user remains unmodified; valid `PUT /api/users/me` updates cleanly (`200`).
  - `PATCH /api/users/preferences` without body or with `[]` returns `400 INVALID_REQUEST_BODY`; `null` returns `400 INVALID_JSON`.

---

## 8. Exact Test Results

Executed after final code edit against local MongoDB (`127.0.0.1:27017`) with mocked Google OAuth / mocked SMTP transport:

- **`npm run test:regex-security`:** **13 passed, 0 failed** (`exit code 0`).
- **`npm test` (complete backend regression suite — all 17 suites):** **266 passed, 0 failed** (`exit code 0`):
  - `eligibility.test.js`: 62/62
  - `claim.test.js`: 19/19
  - `notification.test.js`: 16/16
  - `ai.test.js`: 18/18
  - `ai.chat.test.js`: 19/19
  - `schemeIntegration.test.js`: 12/12
  - `googleAuth.test.js` (SEC-01): 23/23
  - `passwordReset.test.js`: 16/16
  - `mobileCorsAndHealth.test.js`: 6/6
  - `securityAndIntegrity.test.js`: 8/8
  - `otpAndAccountDelete.test.js`: 13/13
  - `emailBrandingAndDeliverability.test.js`: 7/7
  - `authRateLimit.test.js` (SEC-02): 8/8
  - `proxyIpRateLimit.test.js` (SEC-03): 7/7
  - `jwtRevocation.test.js` (SEC-04): 9/9
  - `securityHeadersAndCsp.test.js` (SEC-05): 10/10
  - `regexAndMalformedInput.test.js` (SEC-06): 13/13
- **Frontend tests/build:** Not required (no frontend files were modified).

---

## 9. Any Unresolved Issues

- None within SEC-06 scope. (Note: `GET /api/schemes` intentionally ignores unrecognized query keys like `utm_source` or Express 5 `simple`-parser bracket strings such as `category[$ne]`; if strict unknown-key rejection is ever desired, it should be evaluated carefully against frontend/analytics query params.)

---

## 10. Remaining SEC-07 Work

The following items from the security audit belong strictly to **SEC-07** and were intentionally NOT implemented in SEC-06:
1. Adding a terminal 4-argument JSON catch-all error middleware in [back/src/app.js](file:///e:/ClaimIt%20AG/back/src/app.js) so any unexpected unhandled exception returns clean JSON (`{ success: false, message: "Internal Server Error" }`) without Express default stack-trace HTML when `NODE_ENV !== "production"`.
2. Adding startup environment secret assertions (`JWT_SECRET`, `OTP_HASH_SECRET`, `MONGO_URI`) and production `REQUIRE_TRANSACTION_FOR_ACCOUNT_DELETE=true` enforcement in [back/src/server.js](file:///e:/ClaimIt%20AG/back/src/server.js).
