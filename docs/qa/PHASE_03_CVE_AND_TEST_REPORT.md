# ClaimIt Phase 03 — CVE Investigation & Test Execution Report

## 1. Dependency Vulnerability Investigation (`BUG-016`)

Instead of running `npm audit fix --force`, all reported advisories were audited individually before applying **only non-breaking `npm audit fix` semver updates** plus removing the unused `"motion": "^15.0.3"` package (`framer-motion` is used exclusively across `front/src`).

### Backend (`back/`)

| Package | Pre-Fix -> Post-Fix | Severity | Advisories Addressed | Notes |
| --- | --- | --- | --- | --- |
| `mongodb` / `mongoose` | `7.2.0` -> `7.9.1` / `9.7.4` -> `9.13.6` | Critical (3) | `GHSA-qmhq-mh7j-xr7c`, `GHSA-77w5-j825-v4qm`, `GHSA-c5cf-gf4q-92vj` | Compatible minor upgrade within `mongoose ^9.x`. |
| `proxy-addr` | `2.0.7` -> `2.0.8` | Critical (1) | `GHSA-jqcg-44mw-7w3h` (IPv4-mapped IPv6 spoofing) | Non-breaking patch inside Express `^5.x`. |
| `body-parser` | `2.3.0` -> `2.4.0` | High (1) | `GHSA-27r3-jxmh-p828` (compressed trailing bytes DoS) | Compatible minor upgrade. |
| `qs` | `6.15.3` -> `6.17.2` | Moderate (3) | `GHSA-x5fp-wj9c-mxmx`, `GHSA-4mjr-xmp4-gh2g`, `GHSA-6pq8-jhm2-2vcw` | Compatible minor upgrade. |
| `semver` | `7.8.5` -> `7.8.6` | Moderate (1) | `GHSA-rfgr-cjwv-66j6` (ReDoS) | Non-breaking patch. |
| `brace-expansion` | `5.0.9` -> `5.1.6` | High (3) | `GHSA-q2hr-2g5m-vwhr`, `GHSA-qhr7-859c-m2p7`, `GHSA-6j4f-fj2g-mc7p` | Dev transitive fix. |
| `minimatch` (via `nodemon`) | `10.2.5` -> `10.2.6` (dev remains on `nodemon` range) | Moderate (2) | `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4` | Dev-only watcher (`nodemon`); avoided `--force` downgrade. |

- **`cd back && npm audit --omit=dev` Result:** **`found 0 vulnerabilities`** (exit code `0`).

### Frontend (`front/`)

| Package | Pre-Fix -> Post-Fix | Severity | Advisories Addressed | Notes |
| --- | --- | --- | --- | --- |
| `motion` | `^15.0.3` -> **Removed** | Unused dep | N/A | Zero imports in `front/src`; `framer-motion` handles all animations. |
| `react-router` / `react-router-dom` | `7.18.2` -> `7.18.8` | High / Moderate | `GHSA-2rq8-3rm6-2w8f`, `GHSA-qhgm-jj2j-75wj`, `GHSA-mjj8-rxh9-q8f5`, `GHSA-7m2v-44vx-v55w`, `GHSA-x8j4-g9rr-8j87`, `GHSA-8wpx-2pj4-ggvx` | Compatible patch upgrade inside `^7.x`. |
| `vite` | `8.2.2` -> `8.4.5` | Critical / High | Windows `launch-editor` & dev middleware advisories (`GHSA-698v-4r3x-3vcv`, `GHSA-r825-w8mm-5pxw`, `GHSA-587h-7wmj-h5pm`, `GHSA-9jrq-w75r-8gcw`, `GHSA-rq7h-c2jc-7f22`, `GHSA-vfpm-58rq-9qcg`, `GHSA-p4f5-76q4-ffq7`) | Compatible minor dev-bundler upgrade. |
| `cross-spawn`, `browserslist`, `brace-expansion`, `postcss-selector-parser`, `baseline-browser-mapping`, `semver` | Patched in lockfile | Critical / High / Moderate | Non-breaking transitive toolchain updates | All resolved cleanly via `npm audit fix`. |
| `glob` -> `eslint` | Kept on `eslint@^8.57.0` | Moderate (5) | `GHSA-c6wh-w8c3-cv3g` | Strictly dev-only linter; `--force` requires breaking `eslint@10.17.0` config migration. |

- **`cd front && npm audit --omit=dev` Result:** **`found 0 vulnerabilities`** (exit code `0`).

---

## 2. Final Verification Run (Executed After Final Group C Edits)

### Backend Automated Suites (`back/`) — 13 Suites, 215 Passed, 0 Failed

| Suite | Command | Passed | Failed |
| --- | --- | --- | --- |
| Eligibility Engine Unit Tests | `node src/scripts/eligibility.test.js` | 62 | 0 |
| Claims Helpers & API Integration | `node src/scripts/claim.test.js` | 19 | 0 |
| Notifications, Email & Scheduler | `node src/scripts/notification.test.js` | 15 | 0 |
| AI Policy, Extraction & Fallback | `node src/scripts/ai.test.js` | 18 | 0 |
| AI Chat RAG, Security & History | `node src/scripts/ai.chat.test.js` | 19 | 0 |
| Scheme Rules & Seeding Integration | `node src/scripts/schemeIntegration.test.js` | 12 | 0 |
| Google Auth & Account Linking | `node src/scripts/googleAuth.test.js` | 17 | 0 |
| Password Reset & Fail-Closed Auth | `node src/scripts/passwordReset.test.js` | 16 | 0 |
| Mobile CORS, Preflight & Health | `node src/scripts/mobileCorsAndHealth.test.js` | 6 | 0 |
| Group A Security & Integrity | `node src/scripts/securityAndIntegrity.test.js` | 8 | 0 |
| Auth & Eligibility HTTP Integration | `node src/scripts/eligibilityIntegration.test.js` | 5 | 0 |
| AI End-to-End Integration | `node src/scripts/aiEndToEnd.test.js` | 11 | 0 |
| Phase 5.3 Migration & Discover API | `node src/scripts/phase5Migration.test.js` | 7 | 0 |
| **Total (`npm test` + 3 scripts)** | — | **215** | **0** |

### Frontend Automated Checks (`front/`)

| Check | Command | Outcome |
| --- | --- | --- |
| ESLint (`--max-warnings 0`) | `npm run lint` | **PASS** (`0` errors, `0` warnings) |
| Smart Scheme Recommendations | `node src/lib/schemeRecommendations.test.mjs` | **PASS** (`13` passed, `0` failed) |
| Auth Persistence & Remember Me | `node src/lib/authHelpers.test.mjs` | **PASS** (`6` passed, `0` failed) |
| Mobile API & Google Origin Helper | `node src/lib/mobileApiAndAuth.test.mjs` | **PASS** (`8` passed, `0` failed) |
| Production Bundle | `npm run build` (`vite v8.4.5`) | **PASS** (`1.60s`, exit `0`) |

### Browser Verification (Executed After Group B `Navbar.jsx` Fix Against Local Isolated Preview)

- Viewport `1024×768` across `/`, `/discover`, `/login`, `/about`: `0` horizontal overflow (`1008.8px <= 1024px`) and `0` nav overlap in both logged-in (`Help.right=677.58 <= nav.right=682.38`, `Search.left=718.50`) and logged-out (`Help.right=657.99 <= nav.right=662.79`, `Search.left=679.33`) states.
- Profile registration, blank `<Select>` `"Select ..."` placeholders, 5 optional fields persistence (`residenceType`, `isBpl`, `isMinority`, `hasDisability`, `disabilityPercentage=45`), and unchecking disability clearing `disabilityPercentage`: **PASS**.
- Discover `[` & `[[[` search returning HTTP `200`, empty state clearing stale count banner, and `/discover` bookmark persisting across full `page.reload()` + `/my-schemes`: **PASS**.
- Contact empty validation blocking submission and valid submit returning honest `503` + `mailto:somyagarg0407@gmail.com` fallback without faking success; Help page `mailto:` and `/contact` navigation; Footer with dead LinkedIn link removed; `0` console errors: **PASS**.
