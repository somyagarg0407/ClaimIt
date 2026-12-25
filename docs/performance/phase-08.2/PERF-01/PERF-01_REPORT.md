# PERF-01: Framer Motion Bundle Optimization Report

## 1. Original Implementation Analysis
- **Framer Motion Version:** `^11.3.19` (`front/package.json`).
- **Scope:** `33` files in `front/src/` imported `framer-motion`:
  - `App.jsx`: `<MotionConfig reducedMotion="user">`
  - `CountUp.jsx`: `useReducedMotion`
  - `31` components/pages/contexts importing `motion` (plus `AnimatePresence` in `ToastContext`, `MySchemes`, `NavigationDrawer`, `FilterPanel`, `SmartRecommendationsSection`, `Accordion`, `Dialog`, `Tooltip`).
- **Feature Requirements:** `ToastContext.jsx` and `MySchemes.jsx` use the `layout` projection prop, which requires `domMax` (not `domAnimation`).
- **Root Bottleneck:** Importing `motion` directly and bundling all of `framer-motion` into a synchronous `motion-vendor` manual chunk in `front/vite.config.js` forced the entire `112.75 kB` (`37.35 kB` gzip) Framer Motion feature engine into the initial `/` critical-path JS bundle.

## 2. Files Modified / Added
- **Added:**
  - `front/src/lib/motionFeatures.js` (exports `domMax` as default for async dynamic import)
- **Modified:**
  - `front/src/App.jsx`: Wrapped `<MotionConfig reducedMotion="user">` inside `<LazyMotion features={loadMotionFeatures} strict>` using async `import("@/lib/motionFeatures")`.
  - `front/vite.config.js`: Removed the `framer-motion` -> `motion-vendor` `manualChunks` rule so Vite/Rolldown splits `motionFeatures` (`domMax`) into an async chunk separate from initial critical-path preloads.
  - Migrated `motion.*` -> `m.*` across all **31** files:
    - Context: `front/src/context/ToastContext.jsx`
    - Layout: `front/src/components/layout/Navbar.jsx`, `NavigationDrawer.jsx`
    - Sections: `AskAiShowcase.jsx`, `CTA.jsx`, `DiscoveryShowcase.jsx`, `EligibilityShowcase.jsx`, `Features.jsx`, `Hero.jsx`, `HowItWorks.jsx`, `PopularSchemes.jsx`, `ProductIntro.jsx`, `TrackingShowcase.jsx`, `TrustTransparency.jsx`
    - UI & Shared & AI: `Accordion.jsx`, `Dialog.jsx`, `SegmentedControl.jsx`, `Switch.jsx`, `Tooltip.jsx`, `EligibilityDashboard.jsx`, `FilterPanel.jsx`, `ScoreRing.jsx`, `SmartRecommendationsSection.jsx`, `ChatMessageCard.jsx`
    - Pages: `About.jsx`, `Contact.jsx`, `CookiePolicy.jsx`, `HowItWorksPage.jsx`, `MySchemes.jsx`, `PrivacyPolicy.jsx`, `TermsOfService.jsx`

## 3. Explanation of Optimization
Replacing `motion.*` with lightweight `m.*` components and loading `domMax` asynchronously via `<LazyMotion features={loadMotionFeatures} strict>` splits the `94.22 kB` (`30.35 kB` gzip) animation/layout engine into an async chunk (`motionFeatures-*.js`) that is no longer preloaded in `dist/index.html` before initial React hydration.

## 4. Before-and-After Bundle Measurements (`vite build`)
| Metric | Before | After | Difference |
|---|---:|---:|---:|
| Initial JavaScript (preloaded in `dist/index.html`, kB) | `437.32 kB` | `345.60 kB` | **`-91.72 kB` (`-20.97%`)** |
| Gzipped initial JavaScript (kB) | `139.19 kB` | `111.31 kB` | **`-27.88 kB` (`-20.03%`)** |
| Total JavaScript (`dist/assets/*.js`) | `783.65 kB` (`783,648 B`) | `787.14 kB` (`787,141 B`) | `+3.49 kB` (async split metadata) |
| Total CSS | `79.75 kB` (`14.13 kB` gzip) | `79.75 kB` (`14.13 kB` gzip) | `0.00 kB` |
| Largest JavaScript chunk | `index-CcZRuHGN.js` (`133.51 kB`) | `index-Cbjr5lp8.js` (`134.73 kB`) | `+1.22 kB` |
| Build duration | `3.39 s` | `1.58 s` | `-1.81 s` |
| Generated JS chunks | `54` | `59` | `+5` |

## 5. Framer Motion Features Retained
- All `m.*` animations, `AnimatePresence` enter/exit transitions, `whileHover`/`whileTap` interactions, `layout` animations (`ToastContext.jsx`, `MySchemes.jsx`), `useReducedMotion` (`CountUp.jsx`), and `<MotionConfig reducedMotion="user">` accessibility support are **100% preserved**.
- `<LazyMotion strict>` enforces that no eager `motion.*` component can accidentally bypass the lazy feature boundary.

## 6. Functional Regression Test Results (`cd front`)
- `npm run lint` (`--max-warnings 0`): **0 errors, 0 warnings** (PASS)
- `npm run build`: **Succeeded in `1.58 s`** (PASS; initial JS `-20.97%` raw, `-20.03%` gzipped preserved)
- `node src/lib/authHelpers.test.mjs`: **14 passed, 0 failed**
- `node src/lib/mobileApiAndAuth.test.mjs`: **11 passed, 0 failed**
- `node src/lib/schemeRecommendations.test.mjs`: **13 passed, 0 failed**
- **Blank `/about` Root-Cause Fix & Browser Verification (`http://localhost:5174`, Vite dev):**
  - **Root cause:** In `front/src/pages/About.jsx:151`, `{MILESTONES.map((m, i) => ...)}` shadowed the imported `m` from `"framer-motion"`, causing `<m.div>` to evaluate `milestoneObject.div` (`undefined`) and throw `Element type is invalid ... got: undefined` during React render. Renamed the callback parameter `m` → `milestone`. Verified no other file importing `m` from `framer-motion` shadows `m`.
  - **Browser checks after fix:**
    - `/about`: Renders cleanly (`2,714` chars, all 3 milestones visible, all 9 animated elements at `opacity: 1`, `0` console/page errors).
    - `/`: Renders cleanly (`2,204` chars, `0` console errors).
    - `/contact`: Renders cleanly (`900` chars, `opacity: 1`, `0` console errors).
    - `/how-it-works`, `/help`, & desktop (`1280x800`) + mobile (`390x844`) navigation drawer: Render and navigate with `0` React/Framer Motion console errors.

## 7. Limitations
- Live backend-dependent routes (`/discover`, `/eligibility`, `/my-schemes` with live API data) and mobile Lighthouse CWV (LCP/TBT/CLS) were not tested against a running backend on `localhost:5000` (port `5174` preflight blocked by backend CORS allowlist); verify authenticated/backend-connected routes in `ClaimIt Test` (`http://localhost:5173`).

## 8. Known Remaining Performance Opportunities (Deferred)
- `PERF-02`: Duplicate `GET /notifications/unread-count` in `NotificationContext.jsx`
- `PERF-09`: `front/public/founder.jpg` (`183.14 KB`) image optimization
- Backend & MongoDB optimizations (`PERF-03`–`PERF-08`, `PERF-10`–`PERF-11`) in Missions `08.3`–`08.4`.
