# ClaimIt — Phase 6 Gemini AI Provider Fix & Live Verification Report

**Date:** 2026-12-18  
**Target Output:** `data-pipeline/output/ai_provider_fix_report.md`  
**Updated Package Re-synced:** `data-pipeline/output/ai_update_package/` & `data-pipeline/output/ai_update_package.zip`

---

## 1. Original Root Cause
Even after updating error handling, Discover AI and Explain Scheme continued falling back with:
> `"Configured AI model is unavailable under current tier policy. Showing deterministic guidance."`

Tracing the live Gemini provider integration against `ClaimIt Test` revealed **two compounding root causes** in `back/src/services/ai/ai.provider.js`:
1. `APPROVED_FREE_TIER_MODELS` previously allowed only `["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash-lite"]`, blocking `gemini-3.5-flash-lite` as `paid_model_blocked` and causing selection of `gemini-2.5-flash-lite` / `gemini-2.5-flash`.
2. Google's `GET /v1beta/models` endpoint returned `HTTP 200` and **still listed** `gemini-2.5-flash` and `gemini-2.5-flash-lite` with `supportedGenerationMethods: ["generateContent"]`, causing `resolveAvailableFreeModel()` (and `GET /api/ai/status`) to report `"available": true`. However, when `POST /v1beta/models/<model>:generateContent` was actually called, Gemini rejected both `2.5` models with **HTTP 404** (`model_unavailable`). Because `ai.provider.js` did not try the next accessible Flash model on HTTP 404 (or persistent HTTP 503), every real generation request immediately fell back to deterministic mode.

---

## 2. Actual Gemini Provider Error & HTTP Status
Observed directly from Gemini API `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent` (and `gemini-2.5-flash:generateContent`):
- **HTTP Status:** `404`
- **Provider Error Status / Reason Mapped:** `model_unavailable`
- **Verbatim Gemini Error Message:**
  > `"This model models/gemini-2.5-flash-lite is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started)."`
- Additionally, during peak traffic, `gemini-3.5-flash-lite` and `gemini-flash-lite-latest` occasionally returned transient **HTTP `503`** (`Service Unavailable`), which timed out at 15s when retried only against the exact same model.

---

## 3. Previously Configured Model
- Live `localhost:5000` (`ClaimIt Test`) environment initially ran `gemini-3.5-flash-lite` (`paid_model_blocked` before allowlist update) and later `gemini-2.5-flash-lite` (returning `HTTP 200` on `/api/ai/status`, then `HTTP 404` on `:generateContent`).
- **Endpoint Called:** `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- **API Key Project Verification:** `GET /v1beta/models?key=...` returned `HTTP 200` with `50` `generateContent`-capable models — confirming the configured API key is valid and active, not an authentication failure.

---

## 4. Verified Accessible Gemini Models (Live Probing Results)
Probed directly against `POST /v1beta/models/{model}:generateContent` using JSON generation:

| Model Tested | `:generateContent` HTTP Status | Response Behavior |
| --- | :---: | --- |
| `gemini-3.5-flash-lite` | `200` | Returned valid clean JSON (`{"ok": true}` / full schema outputs) |
| `gemini-flash-lite-latest` | `200` | Returned valid clean JSON (`{"ok": true}`) |
| `gemini-3.1-flash-lite` | `200` | Returned valid clean JSON (`{ "ok": true }`) |
| `gemini-3.1-flash-lite-preview` | `200` | Returned valid clean JSON (`{"ok": true}`) |
| `gemini-3.5-flash` | `200` | Consumed reasoning/thinking budget at low `maxOutputTokens` (`40`) |
| `gemini-flash-latest` | `200` | Consumed reasoning/thinking budget at low `maxOutputTokens` (`40`) |
| `gemini-3-flash-preview` | `200` | Returned non-JSON prose prefix (`Here...`) at low `maxOutputTokens` |
| `gemini-2.5-flash` | `404` | Error: no longer available to new users |
| `gemini-2.5-flash-lite` | `404` | Error: no longer available to new users |

---

## 5. Changes Made
1. **[ai.provider.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.provider.js):**
   - Updated `APPROVED_FREE_TIER_MODELS` priority order to `["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-3.1-flash-lite-preview", "gemini-3.5-flash", "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash-lite"]` (keeping unit-test backward compatibility while prioritizing live 2026 free-tier Flash-Lite models).
   - Added `unavailableModelsUntil` (`15` min TTL) so any model returning HTTP `404` on `:generateContent` is immediately black-listed in memory and cached selection moves forward cleanly.
   - Added automatic cross-model failover loop (`maxModelFallbacks = 4`) inside `generateJson()`:
     - On **HTTP 404** (`model_unavailable`), blacklists the dead model and immediately retries the next approved live model.
     - On transient **HTTP 503**, retries once after `800ms`, and if still returning `503`, fails over cleanly to the next approved live model.
     - Increased default request timeout (`AI_REQUEST_TIMEOUT_MS`) from `15000ms` to `22000ms` and fixed `lastConfiguredModel` cache invalidation.
2. **[ai.schemeDiscovery.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.schemeDiscovery.service.js):**
   - Excluded detected state tokens (e.g., `"bihar"`) from generic keyword matching so state names match via state eligibility instead of pulling unrelated farmer/agriculture schemes sharing the state string.
3. **[ai.retrieval.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.retrieval.service.js):**
   - Updated chatbot open scheme selection (`openCompatible` / `openCompatibleVerified`) so `Not Eligible` verified schemes (`KALIA` Odisha, `Cluster Mei Bagwani` Farmers) no longer displace `Potentially Eligible` curated `PDF_SUPPORTED` schemes when answering student/scholarship questions.
4. **Synced Transfer Package:** Updated [ai_update_package](file:///e:/ClaimIt%20AG/data-pipeline/output/ai_update_package/MANIFEST.md) and rebuilt `data-pipeline/output/ai_update_package.zip`.

---

## 6. Real Gemini API Test Results
Executed directly against Google Gemini API (`v1beta`) using live credentials (without logging/exposing secrets) and isolated throwaway local MongoDB loaded with all 60 demo schemes:
- **Test 4A (`Explain PM-KISAN in simple language in 3 sentences.`):**
  - **Result:** `ok: true`, `model: "gemini-3.5-flash-lite"`
  - **Output:** Accurate 3-sentence JSON explanation describing PM-KISAN's ₹6,000/year DBT benefit in 3 equal ₹2,000 installments for landholding farmers.
- **Test 4B (`I am a 21-year-old male undergraduate student from Bihar, OBC category, with annual family income of ₹1.5 lakh. I am looking for scholarships.`):**
  - **Result:** `ok: true`, `model: "gemini-3.5-flash-lite"`
  - **Extracted JSON:** `{"isGovernmentSchemeQuery":true,"categories":["Education","Students"],"keywords":["scholarship","undergraduate","student","OBC"],"age":21,"annualIncome":150000,"category":"OBC","education":"Undergraduate","gender":"Male","intentTopic":"college scholarship","occupation":"Student","state":"Bihar"}`

---

## 7. Discover AI Test Results (Live Gemini + 60 Schemes)
- **Student Profile (`₹1.5 lakh`, Bihar, OBC, 21, Male, Undergraduate):**
  - `aiUsed: true`, `fallbackUsed: false`, `reason: null`, `extractedCriteria.annualIncome: 150000`
  - Returned curated scholarships + compatible schemes (`Prime Minister's Scholarship Scheme for Railway Protection Force`, `PM-YASASVI`, `Agri-Clinics`, `PMAY-U 2.0`), preserving `verificationStatus: "unverified"` on PDF-supported records and advising official portal confirmation.
  - Observed live resilience when starting with deprecated `GEMINI_MODEL=gemini-2.5-flash`: HTTP 404 triggered automatic failover to `gemini-3.5-flash-lite`, and persistent HTTP 503 on `3.5` failed over cleanly to `gemini-flash-lite-latest` (HTTP 200, `aiUsed: true`).
- **High-Income Student (`₹99.5 lakh`):**
  - Parsed `annualIncome: 9950000`, `aiUsed: true`, `fallbackUsed: false`. Income-capped scholarships (`PM-YASASVI`, cap `₹2,50,000`) rejected as `Not Eligible`; no scheme violated income ceilings.

---

## 8. Eligibility Explanation Test Results (Live Gemini + 60 Schemes)
- **Scheme:** `PM-YASASVI: Pre-Matric Scholarship for OBC, EBC and DNT Students` (for `₹99,50,000` profile)
- **Result:** `aiUsed: true`, `fallbackUsed: false`, `reason: null`, `eligibilityCompatibility: "Not Eligible"`
- **Live Gemini Summary:** *"You are currently not eligible for the PM-YASASVI Pre-Matric Scholarship because your annual income exceeds the scheme's limit."*
- Deterministic `Not Eligible` decision preserved with zero overrides or invented rules.

---

## 9. Chatbot Test Results (Live Gemini + 60 Schemes)
- **Turn 1 (`I am a boy from Bihar. My family income is ₹1.5 lakh and I am studying in college. What government benefits can I get?`):**
  - `aiUsed: true`, `fallbackUsed: false`
  - Filtered out unrelated `Not Eligible` farmer/Odisha schemes; summarized `Agri-Clinics`, `PM Scholarship (RPF)`, `PM-YASASVI`, and `PMAY-U 2.0`, asking for missing `Age` and `Category`, and disclosing `"unverified"` status clearly.
- **Turn 2 (`Am I eligible for PM-YASASVI...` as `₹99.5 lakh` student):**
  - `aiUsed: true`, `eligibilityCompatibility: "Not Eligible"`
- **Turn 3 (`Why am I not eligible?`):**
  - `aiUsed: true`. Explained exact failure (`₹99,50,000` exceeds `₹2,50,000` ceiling) and portal caveat (`https://scholarships.gov.in/`).
- **Turn 4 (`What if my income is lower?`):**
  - `aiUsed: true`. Explained factual `₹2,50,000` threshold while confirming remaining conditions (Class IX/X enrollment, verification) still apply without mutating DB profile.

---

## 10. Automated Suites & Remaining Limitations
### Automated Regression Suites (Post-Final-Edit, `claimit_test_*` Isolated Local DB)
- `eligibility.test.js`: **62 passed, 0 failed**
- `claim.test.js`: **19 passed, 0 failed**
- `notification.test.js`: **15 passed, 0 failed**
- `ai.test.js`: **18 passed, 0 failed**
- `ai.chat.test.js`: **19 passed, 0 failed**
- `schemeIntegration.test.js`: **12 passed, 0 failed**
- `googleAuth.test.js`: **17 passed, 0 failed**
- `phase5Migration.test.js`: **7 passed, 0 failed**
- `aiEndToEnd.test.js`: **11 passed, 0 failed**
- **Total:** **180 passed, 0 failed** across all 9 backend suites. Frontend production build (`cd front && npm run build`) previously passed cleanly (no frontend source files were modified in Phase 6).

### Remaining Limitations
1. **Live Server Restart Needed in `ClaimIt Test`:** The fixes live in `E:\ClaimIt AG` and in the refreshed transfer archive `data-pipeline/output/ai_update_package.zip`. Copy `back/` and `front/` from `ai_update_package/` into `ClaimIt Test/` and restart the `ClaimIt Test` backend (`localhost:5000`) for the running browser UI (`localhost:5173`) to reflect the fixed provider.
2. **UI Browser Rendering:** Frontend code badges (`AI Assisted`, `Deterministic Fallback`, `Deterministic Guidance`, specific fallback reasons in `front/src/lib/ai.js`) are verified by inspection and Vite build (`npm run build`), not yet clicked interactively in `localhost:5173` until `ClaimIt Test` is restarted with this updated package.
3. **Intermittent Gemini Free-Tier 503 Load:** `gemini-3.5-flash-lite` occasionally returns transient HTTP 503 under load; the updated `ai.provider.js` automatically fails over to `gemini-flash-lite-latest` / `gemini-3.1-flash-lite`, adding a few seconds latency when a hop occurs.
