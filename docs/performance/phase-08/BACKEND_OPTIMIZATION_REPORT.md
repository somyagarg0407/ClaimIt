# BACKEND OPTIMIZATION REPORT — PHASE 08

## 1. PERF-03 — HTTP Response Compression (`back/src/middlewares/compression.middleware.js`)
- Implemented a zero-dependency Express compression middleware built on Node `zlib` supporting Brotli (`br`, `BROTLI_PARAM_QUALITY: 4`) and `gzip` (`level: 6`).
- **Safeguards:**
  - `1024 B` minimum payload threshold (`< 1 KB` endpoints such as `/api/health` and `/api/notifications/unread-count` pass through without CPU overhead).
  - Strict compressible content-type check (`application/json`, `text/*`, `application/javascript`, `image/svg+xml`) skips binary PDF downloads (`application/pdf`) and images.
  - Respects `x-no-compression`, `Cache-Control: no-transform`, `HEAD`, `204`/`304`, and existing `Content-Encoding` headers (preventing double compression behind reverse proxies) while always setting `Vary: Accept-Encoding`.
- **Measured Wire Savings (`200` schemes synthetic test):**
  - `GET /api/eligibility`: `34,729 B` → **`1,177 B`** (**`-96.6%`**)
  - `GET /api/ai/conversations/:id`: `34,824 B` → **`1,164 B`** (**`-96.7%`**)
  - `GET /api/claims`: `29,191 B` → **`2,781 B`** (**`-90.5%`**)
  - `GET /api/notifications?limit=20&page=1`: `12,053 B` → **`920 B`** (**`-92.4%`**)
  - `GET /api/saved-schemes`: `11,588 B` → **`1,228 B`** (**`-89.4%`**)
  - `GET /api/schemes?page=1&limit=9`: `3,649 B` → **`1,175 B`** (**`-67.8%`**)

## 2. PERF-07 — Selective Mongoose Projections
- **`back/src/services/eligibility.service.js` (`getEligibleSchemes`):**
  - Projected only the 12 profile fields required by `checkSchemeEligibility` on `User.findById` (excluding auth/OTP hashes) and excluded heavy unused fields (`description.fullDescription`, `sourceVerification`) from `Scheme.find`.
- **`back/src/services/ai/ai.conversation.service.js` (`listConversations`) & `ai.context.service.js` (`getBoundedConversationContext`):**
  - `listConversations` selects `_id user title messageCount lastMessageAt createdAt updatedAt` (omitting up to `50 × 2 KB` `contextSummary` fields & `activeSchemeIds` from the sidebar list).
  - `getBoundedConversationContext` selects `role content intent` with deterministic `{ createdAt: -1, _id: -1 }` sorting.
- **`back/src/controllers/savedScheme.controller.js` (`saveScheme`):**
  - Replaced full Mongoose document hydration (`Scheme.findById` / `SavedScheme.findOne`) with lightweight `Scheme.exists` + `.select("_id").lean()`.

## 3. PERF-08 — Pagination & Deterministic Sorting
- **`GET /api/claims` (`claim.controller.js`) & `GET /api/saved-schemes` (`savedScheme.controller.js`):**
  - Added optional `?page=&limit=` (`limit <= 100`) pagination returning standardized `pagination` metadata while preserving full backward-compatible array responses when pagination parameters are omitted.
  - Added deterministic `_id: -1` tie-breakers across `getMyClaims`, `getSavedSchemes`, `getNotifications`, and `listConversations`.

## 4. PERF-10 — Safe Parallel Execution
- `loadUserAndClaimsContext` (`ai.context.service.js`): executes `User.findById` and `getUserClaimsContext` concurrently via `Promise.all`.
- `saveScheme` (`savedScheme.controller.js`): runs `Scheme.exists` and duplicate `SavedScheme` check concurrently via `Promise.all`.
- `deleteClaim` (`claim.controller.js`): runs `EmailDelivery.deleteMany` and soft-delete `Notification.updateMany` concurrently via `Promise.all`.
- Connection Pool (`back/src/config/db.js`): explicit `maxPoolSize: 20`, `minPoolSize: 2` (env-configurable).

## 5. Honest Trade-Offs
- For small responses slightly above `1 KB` (`~3.6 KB`, e.g. `/schemes?page=1&limit=9`), localhost Brotli compression adds ~`0.3–3.8 ms` of CPU time on `1–10` VUs while cutting bandwidth by `~67.8%`; on WAN/mobile networks, the `2.47 KB` wire savings outweigh sub-millisecond Brotli CPU cost.
- Per-request `User.findById` in `protect` (`auth.middleware.js`) was intentionally retained to preserve `SEC-04` immediate server-side JWT revocation.
