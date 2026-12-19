# ClaimIt — Final Gemini Provider Debugging & Fix Report

**Date:** 2026-12-18  
**Report Path:** `data-pipeline/output/gemini_integration_fix_report.md`

---

## 1. Root Cause Investigation
When you verified `.env` (`AI_ENABLED=true`, `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`, valid `GEMINI_API_KEY`) and got HTTP `200` directly on `gemini-3.5-flash-lite`, the application in `ClaimIt Test` still displayed:
> `"Configured AI model is unavailable under current tier policy."`

Comparing files and tracing `ai.provider.js` + `front/src/lib/ai.js` identified **three distinct causes**:
1. **Stale Provider Deployed in `ClaimIt Test`:** File-hash comparison showed `E:\ClaimIt Test\back\src\services\ai\ai.provider.js` (`C2CC10CC...`) still ran the earlier allowlist (`["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash-lite"]`), which rejected `gemini-3.5-flash-lite` as `paid_model_blocked` and fell back to `gemini-2.5-flash-lite` (deprecated for new users, returning HTTP `404` on `:generateContent`).
2. **Error Misclassification in Frontend (`front/src/lib/ai.js`):** Previously, `getFallbackNotice()` merged `paid_model_blocked` and `model_unavailable` into the exact same message (`"Configured AI model is unavailable under current tier policy."`), causing even HTTP `404` (`model_unavailable`) errors to look like tier-policy blocks.
3. **`models/` Prefix Normalization Gap (`ai.provider.js`):** If `GEMINI_MODEL` included a `models/` prefix (`models/gemini-3.5-flash-lite`), `isFreeTierModelAllowed()` normalized it, whereas `available.includes(configuredModel)` compared against stripped IDs, risking a spurious override/failover or encoded `models%2F...` URL segment.

---

## 2. Provider Fixes Applied
1. **[ai.provider.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.provider.js):**
   - Added `normalizeModelId()` used consistently across `getConfiguredModel()`, `isFreeTierModelAllowed()`, `isExplicitlyDisallowedTier()`, `fetchAvailableModelsForKey()`, `generateJson()`, and `unavailableModelsUntil`.
   - Prioritized active free-tier Flash-Lite models (`gemini-3.5-flash-lite`, `gemini-flash-lite-latest`, `gemini-3.1-flash-lite`, `gemini-3.1-flash-lite-preview`, `gemini-3.5-flash`, `gemini-flash-latest`, plus backward-compatible `2.5`/`2.0` allowlist entries).
   - Preserved `GEMINI_MODEL` (`gemini-3.5-flash-lite`) as primary runtime model when present and not returning `404`; never overrides a healthy configured free-tier model.
   - Added safe diagnostic logging on every `ListModels` and `:generateContent` call (logs `model`, `endpoint=/v1beta/models/...:generateContent`, HTTP `status`, and `category` without ever printing `GEMINI_API_KEY` or `?key=...`).
   - Kept automatic cross-model failover on HTTP `404` (`model_unavailable`) and persistent HTTP `503` spikes (`800ms` retry backoff, `22000ms` default request timeout).
2. **[ai.js](file:///e:/ClaimIt%20AG/front/src/lib/ai.js):**
   - Separated `"paid_model_blocked"` (`"Configured AI model is not permitted under current tier policy..."`) from `"model_unavailable"` (`"Configured AI model was not found or is currently unavailable..."`) so non-policy generation errors are never mislabeled as tier-policy blocks.
3. **Transfer Package Synced:** Updated `data-pipeline/output/ai_update_package/` and `data-pipeline/output/ai_update_package.zip` with the latest `ai.provider.js` and `front/src/lib/ai.js`.

---

## 3. Live Gemini API Test Results (Direct Provider & All 3 Features)
Executed against the live Gemini API (`generativelanguage.googleapis.com/v1beta`) with all 60 active schemes loaded into an isolated local throwaway MongoDB (`claimit_test_gemini_final`), without modifying `.env` or Atlas records:

### A. Status & Direct `aiProvider.generateJson()`
- `GET /v1beta/models` -> `status=200 category=ok count=50`
- `getAiStatus()` -> `aiEnabled: true, provider: "gemini", configured: true, available: true, model: "gemini-3.5-flash-lite", statusReason: null`
- `POST /v1beta/models/gemini-3.5-flash-lite:generateContent` -> recovered a transient `503` on attempt 1 to `status=200 category=ok`, returning a 3-sentence PM-KISAN JSON explanation.

### B. Discover AI — Madhya Pradesh OBC Student Tests
1. **₹1.5 lakh query** (`"I am a 21-year-old undergraduate student from Madhya Pradesh, OBC category, with annual family income ₹1.5 lakh. I am looking for scholarships."`):
   - `aiUsed: true`, `fallbackUsed: false`, `reason: null`
   - Extracted criteria: `{ age: 21, state: "Madhya Pradesh", annualIncome: 150000, occupation: "Student", category: "OBC", education: "Undergraduate", categories: ["Education", "Students"] }`
   - Returned compatible scholarships (`PM-YASASVI: Pre-Matric Scholarship`, `Prime Minister's Scholarship Scheme for Railway Protection Force`, `Agri-Clinics And Agri-Business Centres Scheme`, `PMAY-U 2.0`) with `"unverified"` portal-check caveats. (Observed seamless automatic failover from `gemini-3.5-flash-lite` to `gemini-flash-lite-latest` when `3.5` returned persistent HTTP `503` on the second call.)
2. **₹99.5 lakh query** (same profile with `₹99.5 lakh` income):
   - `aiUsed: true`, `fallbackUsed: false`
   - Correctly normalized `annualIncome: 9950000`.
   - Income-capped schemes (`PM-YASASVI`, ceiling `₹2,50,000`) rejected by deterministic evaluator; AI did not override any `Not Eligible` decision.

### C. Eligibility Explanation
- Tested `₹99.5 lakh` MP OBC Undergraduate Student against `PM-YASASVI: Pre-Matric Scholarship`:
  - `aiUsed: true`, `fallbackUsed: false`, `eligibilityCompatibility: "Not Eligible"`
  - Gemini summary: *"You are currently not eligible for the PM-YASASVI Pre-Matric Scholarship because your annual income exceeds the maximum limit allowed by the scheme."*

### D. Chatbot (Multi-Turn)
- **Turn 1 (`MP 21yo OBC UG ₹1.5L`):** `aiUsed: true`, `fallbackReason: null`, surfaced relevant schemes, disclosed `"unverified"` status, and asked for missing `gender`.
- **Turn 2 (`Am I eligible for PM-YASASVI?` at `₹99.5L`):** `aiUsed: true`, `eligibilityCompatibility: "Not Eligible"`.
- **Turn 3 (`Why am I not eligible?`):** `aiUsed: true`, explained exact `₹2,50,000` ceiling violation and `"unverified"` portal caveat.

---

## 4. Automated Test Suites & Build Verification
Ran after final code edits:
- `eligibility.test.js`: **62 passed, 0 failed**
- `claim.test.js`: **19 passed, 0 failed**
- `notification.test.js`: **15 passed, 0 failed**
- `ai.test.js`: **18 passed, 0 failed**
- `ai.chat.test.js`: **19 passed, 0 failed**
- `schemeIntegration.test.js`: **12 passed, 0 failed**
- `googleAuth.test.js`: **17 passed, 0 failed**
- `phase5Migration.test.js`: **7 passed, 0 failed**
- `aiEndToEnd.test.js`: **11 passed, 0 failed**
- Frontend build (`cd front && npm run build`): **Passed** (`1991` modules transformed, Vite build exit code `0`).

---

## 5. Required Step to Update Running App (`ClaimIt Test`)
`E:\ClaimIt Test` has not yet been overwritten by `ai_update_package.zip`. Copy `back/` and `front/` from `data-pipeline/output/ai_update_package.zip` into `E:\ClaimIt Test\` and restart the `ClaimIt Test` backend (`localhost:5000`) and frontend (`localhost:5173`) processes.
