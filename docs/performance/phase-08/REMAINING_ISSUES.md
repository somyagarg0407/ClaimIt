# REMAINING ISSUES & DEPLOYMENT LIMITATIONS — PHASE 08

1. **Staging / Production Core Web Vitals & Real-User Field Data (INP / CrUX):**
   - Local measurement used headless Chrome CDP on `vite preview` (`PerformanceObserver` FCP, LCP, CLS, longtask TBT proxy). Real-user INP, live Gemini API responsiveness, and mobile cellular Lighthouse audits require deployed HTTPS hosting (`Phase 09`).
2. **High-Concurrency Stress Tests (`50`, `100`, `200` VUs):**
   - Local benchmark verified `1`, `5`, `10`, and `25` VUs (`0%` errors) with temporary `AUTH_RATE_LIMIT_MAX=5000` in the isolated benchmark harness. Sustained `50`–`200` VU tests against MongoDB Atlas Replica Set and multi-instance/reverse-proxy deployments remain for staging (`Phase 09`).
3. **Database Index Synchronization on Existing Environments:**
   - Mongoose creates new indexes on app startup (`autoIndex` default `true`), or explicitly via `syncIndexes()` in maintenance scripts. Existing environments (`ClaimIt Test`, production Atlas) with removed redundant single-field indexes (`Notification.user_1`, `ChatMessage.conversation_1`, `EmailDelivery.user_1`, etc.) will retain the old index until `syncIndexes()` or explicit `dropIndex` runs safely during maintenance.
4. **In-Memory Rate Limiters Across Multiple Backend Instances (`SEC-02`/`SEC-03`):**
   - `rateLimit.middleware.js` uses in-process `Map` storage, which is single-instance optimal. Multi-replica horizontal scaling in future infrastructure would require a shared Redis store.
5. **Unanchored Regex Search (`GET /schemes?search=`):**
   - Acceptable at ClaimIt's current scheme count (`< 500`); migrating to MongoDB `$text` index or Atlas Search is recommended if the catalog exceeds `2,000+` schemes.
