# FRONTEND OPTIMIZATION REPORT — PHASE 08

## 1. PERF-01 Preservation (Framer Motion LazyMotion)
- Preserved `<LazyMotion features={loadMotionFeatures} strict>` and `MotionConfig reducedMotion="user"` in `front/src/App.jsx`, async `domMax` export in `front/src/lib/motionFeatures.js`, `m.*` across 31 files, and `vite.config.js` without an eager `motion-vendor` manual chunk.
- Initial preloaded JS in `dist/index.html` dropped from **`437.32 kB` (`139.19 kB` gzip)** in Phase 08.1 to **`346.47 kB` (`111.71 kB` gzip)** (**`-20.78%` raw / `-19.74%` gzip**) after all Phase 08 frontend additions, keeping `motionFeatures` (`94.22 kB` / `30.35 kB` gzip) deferred as an async chunk.

## 2. PERF-02 — Duplicate Notification API Calls Elimination
- **Root Cause Identified:**
  1. `NotificationContext.jsx` previously listed `unreadCount` in `refreshUnreadCount`'s `useCallback` dependencies (`[token, unreadCount]`). Any `setUnreadCount` state change mutated callback identity and re-triggered both mount and window-`focus` `useEffect` hooks, causing duplicate `GET /api/notifications/unread-count` requests.
  2. `refreshNotifications` fired `Promise.all([refreshUnreadCount(), refreshRecent()])` even though `GET /notifications?limit=5&page=1` already returns `unreadCount`.
- **Implementation:** Extracted a reusable, testable controller in `front/src/lib/notificationHelpers.js` (`createNotificationSyncController`) wired into `front/src/context/NotificationContext.jsx`:
  - Tracks `unreadCount` & `lastUnreadSyncAt` in mutable closure state so callbacks only depend on `[token]`.
  - Deduplicates concurrent in-flight `/notifications/unread-count` and `/notifications?limit=5&page=1` promises.
  - Enforces a `15,000 ms` focus-refresh cooldown (`FOCUS_REFRESH_COOLDOWN_MS`), updated automatically whenever `refreshRecent`, `setUnreadCount`, `markAsRead`, or `markAllAsRead` completes.
  - Consolidated `refreshNotifications` to invoke `refreshRecent(token)` only (`2` requests → `1`).

## 3. PERF-09 — Founder Image Optimization & About/Route CLS Fix
- **Founder Portrait Optimization (`front/public/founder.webp`, `front/public/founder.jpg`, `front/src/pages/About.jsx`):**
  - Resized from `768x1024` (`183,137 B`) to crisp 2x-retina `680x907` matching the `340px` desktop card (`founder.webp`: **`68,534 B`**, `-62.6%`; fallback `founder.jpg`: **`91,168 B`**, `-50.2%`).
  - Updated `About.jsx` to render `<picture><source srcSet="/founder.webp?v=3" type="image/webp" /><img src="/founder.jpg?v=3" width={680} height={907} loading="lazy" decoding="async" ... /></picture>`.
- **Lazy-Route Layout Shift Fix (`front/src/App.jsx`):**
  - Increased `RouteFallback` min-height from `min-h-[50vh]` to `min-h-[85vh]` so `<Footer />` stays below the mobile/desktop viewport while lazy route chunks load, dropping measured mobile `/about` CLS from **`0.4076`** → **`0.0`**.

## 4. Chrome CDP Web Vitals Comparison (`vite preview` 127.0.0.1:4188, Cold Cache)
| Page & Mode | Metric | Pre-Optimization (Phase 08.1/Stage 1) | Post-Stage 2 | Change |
|---|---|---:|---:|---:|
| `/` Desktop (1280x800) | FCP / LCP | `604 ms` / `780 ms` | `512 ms` / `772 ms` | `-15.2%` / `-1.0%` |
| `/` Desktop (1280x800) | CLS / TBT-approx | `0.0031` / `70 ms` | `0.0030` / `47 ms` | `-3.2%` / `-32.9%` |
| `/` Mobile (390x844, 4x CPU) | FCP / LCP / TBT | `956 ms` / `956 ms` / `1040 ms` | `904 ms` / `904 ms` / `788 ms` | `-5.4%` / `-5.4%` / `-24.2%` |
| `/about` Mobile (390x844, 4x CPU) | Image Transfer | `179.9 KB` (`founder.jpg`) | **`68.0 KB`** (`founder.webp`) | **`-62.2%`** |
| `/about` Mobile (390x844, 4x CPU) | Total Page Transfer | `459.1 KB` | **`347.4 KB`** | **`-24.3%`** |
| `/about` Mobile (390x844, 4x CPU) | CLS | `0.4076` | **`0.0000`** | **`-100%`** |
| `/about` Mobile (390x844, 4x CPU) | LCP / FCP | `2436 ms` / `1140 ms` | **`1560 ms`** / **`420 ms`** | **`-36.0%`** / **`-63.2%`** |

*Note: Measured via headless Chromium CDP `PerformanceObserver`; synthetic lab proxy TBT (`longtask > 50ms`), not real-user field INP.*
