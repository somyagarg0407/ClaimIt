# IMPLEMENTATION CHANGELOG — PHASE 08

| File | Finding(s) | Change Summary & Compatibility |
|---|---|---|
| `front/src/App.jsx` | `PERF-01` & CLS | Preserved `<LazyMotion features={loadMotionFeatures} strict>`; raised `RouteFallback` to `min-h-[85vh]` to prevent Footer CLS on lazy routes. |
| `front/src/lib/notificationHelpers.js` *(new)* | `PERF-02` | Pure `createNotificationSyncController` for in-flight deduplication & 15s focus cooldown. |
| `front/src/context/NotificationContext.jsx` | `PERF-02` | Wired `createNotificationSyncController`; removed `unreadCount` dependency loop; `refreshNotifications` uses single `/notifications?limit=5&page=1` call. |
| `front/src/lib/notificationHelpers.test.mjs` *(new)* | `PERF-02` | 5 unit tests verifying dedupe, cooldown, and single-request refresh. |
| `front/public/founder.webp` *(new)* & `front/public/founder.jpg` | `PERF-09` | Resized portrait to 2x-retina `680x907` WebP (`68.5 KB`) + optimized JPEG fallback (`91.2 KB`). |
| `front/src/pages/About.jsx` | `PERF-09` | Switched founder portrait to `<picture>` (`founder.webp` + `founder.jpg` fallback) with `width={680} height={907}`. (Preserves PERF-01 `milestone` fix.) |
| `back/src/middlewares/compression.middleware.js` *(new)* | `PERF-03` | Zero-dependency Node `zlib` Brotli/gzip middleware (`1 KB` threshold, binary/double-compression guards). |
| `back/src/app.js` | `PERF-03` | Registered `compressionMiddleware` after CORS, preserving headers & JSON parsers. |
| `back/src/config/db.js` | `PERF-11` | Configured explicit `maxPoolSize` (default `20`) & `minPoolSize` (default `2`). |
| `back/src/services/eligibility.service.js` | `PERF-07` | Projected only required `User` and `Scheme` fields in `getEligibleSchemes`. |
| `back/src/controllers/claim.controller.js` | `PERF-08`, `PERF-10` | Deterministic `{ updatedAt: -1, _id: -1 }`, backward-compatible `?page=&limit=`, parallel `Promise.all` cleanup in `deleteClaim`. |
| `back/src/controllers/savedScheme.controller.js` | `PERF-07`, `PERF-08`, `PERF-10` | Parallel `Scheme.exists` + lean duplicate check in `saveScheme`; deterministic sort & optional `?page=&limit=` in `getSavedSchemes`. |
| `back/src/controllers/notification.controller.js` | `PERF-05`, `PERF-08` | Deterministic `.sort({ createdAt: -1, _id: -1 })`. |
| `back/src/controllers/ai.conversation.controller.js` & `ai.conversation.service.js` | `PERF-07`, `PERF-08` | Slim projection excluding `contextSummary` & optional pagination in `listConversations`. |
| `back/src/services/ai/ai.context.service.js` | `PERF-07`, `PERF-10` | Parallelized `loadUserAndClaimsContext` & slimmed `getBoundedConversationContext` sort/projection. |
| `back/src/models/Scheme.model.js`, `Claim.model.js`, `SavedScheme.model.js`, `Notification.model.js`, `Conversation.model.js`, `ChatMessage.model.js`, `EmailDelivery.model.js` | `PERF-04`, `PERF-05`, `PERF-06` | Added ESR compound indexes for active/deadline schemes, sorted claims/saved/notifications/chat/conversations, and removed redundant single-field `index: true` prefixes. |
| `back/src/scripts/phase08Performance.test.js` *(new)* & `back/package.json` | Stage 6 | Added 6 automated integration/explain tests & `"test:performance"` script in `npm test`. |
