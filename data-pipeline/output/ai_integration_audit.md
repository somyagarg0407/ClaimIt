# ClaimIt — AI Integration Audit, Debugging & Implementation Report

## 1. Original AI Architecture
ClaimIt's AI subsystem spans backend REST endpoints ([ai.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/ai.routes.js) and [ai.chat.routes.js](file:///e:/ClaimIt%20AG/back/src/routes/ai.chat.routes.js)), controllers ([ai.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/ai.controller.js) and [ai.chat.controller.js](file:///e:/ClaimIt%20AG/back/src/controllers/ai.chat.controller.js)), services under `back/src/services/ai/`, deterministic eligibility validation ([eligibility.service.js](file:///e:/ClaimIt%20AG/back/src/services/eligibility.service.js)), and React UI components ([AiDiscoverySection.jsx](file:///e:/ClaimIt%20AG/front/src/components/ai/AiDiscoverySection.jsx), [EligibilityExplanationPanel.jsx](file:///e:/ClaimIt%20AG/front/src/components/ai/EligibilityExplanationPanel.jsx), [ChatMessageCard.jsx](file:///e:/ClaimIt%20AG/front/src/components/ai/chat/ChatMessageCard.jsx), [ai.js](file:///e:/ClaimIt%20AG/front/src/lib/ai.js)).

- **Provider:** Google Gemini REST API (`generativelanguage.googleapis.com/v1beta`) configured via `GEMINI_API_KEY` and `GEMINI_MODEL` in backend runtime environment ([ai.provider.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.provider.js)).
- **Three core AI features:**
  1. **Natural-Language Discover** (`POST /api/ai/scheme-discovery`)
  2. **Eligibility Explainer** (`POST /api/ai/eligibility-explanation`)
  3. **Ask ClaimIt Chatbot** (`POST /api/ai/chat` + `/api/ai/conversations*`)
- **Truth Model:** Deterministic eligibility engine ([eligibility.service.js](file:///e:/ClaimIt%20AG/back/src/services/eligibility.service.js) + [ai.eligibilityEvaluation.helper.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.eligibilityEvaluation.helper.js)) remains the single source of truth for mandatory rule checks (`Eligible`, `Potentially Eligible`, `Not Eligible`, `Insufficient Information`).

---

## 2. Root Causes Identified
1. **Strict Model Allowlist Blocking Valid Configured Models (`paid_model_blocked`):**
   - Probing the active local endpoint `GET /api/ai/status` initially returned `configured: true`, `available: false`, `model: "gemini-3.5-flash-lite"`, `statusReason: "paid_model_blocked"`.
   - `ai.provider.js` rejected any `GEMINI_MODEL` outside its 3-item hardcoded `APPROVED_FREE_TIER_MODELS` set before querying `/v1beta/models` or falling back to a live approved free-tier model (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash-lite`).
   - Provider error handling also collapsed HTTP 401/403 authentication errors, request timeouts (`AbortError`), network failures, and retryable 5xx failures into generic `ai_unavailable` responses with minimal logging.
2. **Rigid Verification Filter Hiding Active Curated Demo Schemes (`PDF_SUPPORTED`):**
   - `findCandidateSchemes()` in `ai.schemeDiscovery.service.js` and `retrieveChatContext()` in `ai.retrieval.service.js` filtered strictly on `sourceVerification.verificationStatus === "verified"`, excluding all 25 active `PDF_SUPPORTED` schemes (`verificationStatus: "unverified"` with PDF curation `auditNotes`) — including 11 of 12 Education & Scholarship schemes.
   - `extractIntentDeterministic()` did not parse `"lakhs"` / `"crore"` / `"income of ..."` consistently, lacked `residenceType` (`Rural`/`Urban`), `hasDisability`, `isMinority`, `isBpl`, `hasAgriculturalLand`, and off-topic detection (`"learn Python"`), and falsely inferred `occupation = "Farmer"` from scheme titles like `"PM-KISAN"`.
3. **Chatbot Missing Inline Profile Extraction & Hypothetical Reasoning:**
   - `ai.chat.service.js` passed only the static saved `userContext.safeProfile` to `retrieveChatContext()`, ignoring inline user attributes stated in conversation turns (e.g. `"I am a boy from Bihar. My family income is ₹1.5 lakh and I am studying in college"`).
   - Hypothetical follow-up questions (`"What if my income is lower?"`) were not linked reliably to `activeSchemeIds`, and retrieval errors were swallowed in a silent `catch {}` block.
4. **Opaque Frontend Fallback Messaging:**
   - `front/src/lib/ai.js` and `ChatMessageCard.jsx` collapsed distinct backend reasons (`auth_failed`, `paid_model_blocked`, `model_unavailable`, `timeout`, `network_error`, `not_configured`) into generic `"AI model temporarily unavailable"` / `"AI service is currently unavailable"` notices, and lacked clear `"AI Assisted"` vs `"Deterministic Guidance"` indicators in Discover and Chat cards.

---

## 3. Files Modified & Added
### Backend
- [ai.provider.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.provider.js): Auto-fallback when non-paid configured `GEMINI_MODEL` is unavailable via `/v1beta/models`, explicit classification for `auth_failed`, `quota_exhausted`, `timeout`, `network_error`, `invalid_request`, `paid_model_blocked`, `model_unavailable`, bounded 1-attempt retry on transient timeouts/5xx/network errors, cache invalidation on 404, and redacted error logging.
- [ai.promptTemplates.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.promptTemplates.js): Extended `QUERY_EXTRACTION_SCHEMA` and `buildQueryExtractionPrompt` with Indian currency conversion instructions (`lakh`, `crore`, `₹99,50,000`), `ruralUrban`, `hasDisability`, `isMinority`, `isBpl`, `hasAgriculturalLand`, `isGovernmentSchemeQuery`, and `intentTopic`; included `verificationStatus` caveats in `buildDiscoveryExplanationPrompt`.
- [ai.eligibilityEvaluation.helper.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.eligibilityEvaluation.helper.js): Added shared `isDiscoverableCatalogScheme(scheme)` and `buildDiscoverableSchemeMongoFilter()` helpers so Discover and Chatbot share one curated visibility rule (`verified` OR `unverified` with non-empty `auditNotes`, while strictly excluding `needs_review`, `incomplete`, and unflagged drafts).
- [ai.schemeDiscovery.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.schemeDiscovery.service.js): Added `parseIndianCurrencyFromText()`, `detectGovernmentSchemeRelevance()`, extended attribute extraction, scheme-title-safe `occupation` inference (preventing `"PM-KISAN"` from setting `occupation: "Farmer"`), state/verification/eligibility relevance scoring, shared curated-scheme filtering (`limit(100)`), off-topic short-circuiting, and redacted warning logs.
- [ai.eligibilityExplanation.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.eligibilityExplanation.service.js): Added structured redacted fallback logging for validation and provider errors.
- [ai.intent.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.intent.service.js): Added deictic/hypothetical eligibility follow-up detection (`"Why am I not eligible?"`, `"What if my income is lower?"`) and expanded `"what government benefits can i get"` discovery classification.
- [ai.retrieval.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.retrieval.service.js): Integrated `isDiscoverableCatalogScheme`, query-relevance + state ranking (`limit(100)`), off-topic short-circuiting, and `buildHypotheticalIncomeNotes()` for factual `"What if..."` income threshold comparisons.
- [ai.chat.service.js](file:///e:/ClaimIt%20AG/back/src/services/ai/ai.chat.service.js): Added multi-turn inline profile extraction across conversation history + current message via `buildEffectiveProfile`, grounded hypothetical/off-topic prompt context and deterministic replies, and redacted error logging.
- [aiEndToEnd.test.js](file:///e:/ClaimIt%20AG/back/src/scripts/aiEndToEnd.test.js): Added automated test suite covering currency parsing, NLU attributes, model fallback/error classification, and all 8 user profiles against the 60 demo schemes in an isolated local MongoDB database.

### Frontend
- [ai.js](file:///e:/ClaimIt%20AG/front/src/lib/ai.js): Updated `getFallbackNotice(reason, mode)` with specific user-friendly notices for `quota_exhausted`, `auth_failed`, `not_configured`, `ai_disabled`, `paid_model_blocked`, `model_unavailable`, `timeout`, `network_error`, `invalid_ai_output`, `prompt_injection_blocked`, and `ai_unavailable`.
- [ChatMessageCard.jsx](file:///e:/ClaimIt%20AG/front/src/components/ai/chat/ChatMessageCard.jsx): Added `"AI Assisted"` vs `"Deterministic Guidance"` badge and wired `getFallbackNotice(reason, "guidance")`.
- [AiDiscoverySection.jsx](file:///e:/ClaimIt%20AG/front/src/components/ai/AiDiscoverySection.jsx): Added `"AI Assisted"` vs `"Deterministic Fallback"` badge and `"PDF-Supported · Verify Officially"` badge on unverified records.

---

## 4. AI Provider & Model Used
- **Provider:** Google Gemini (`AI_PROVIDER=gemini`)
- **Free-Tier Policy:** Strict block on paid/disallowed models (`pro`, `ultra`, `opus`, `gemma`).
- **Approved Free-Tier Models:** `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash-lite`, with automatic discovery against `/v1beta/models` if an unlisted non-paid `GEMINI_MODEL` is set in environment configuration.

---

## 5. API Integration Status
- **Status in `E:\ClaimIt AG\back` workspace:** `configured: false`, `available: false`, `statusReason: "not_configured"` (`GEMINI_API_KEY` is not set in `E:\ClaimIt AG\back\.env`).
- **Provider logic verification:** Verified via mocked `/v1beta/models` and `:generateContent` HTTP round-trips in `aiEndToEnd.test.js` (`P1`), confirming auto-resolution from `gemini-3.5-flash-lite` to `gemini-2.5-flash`, JSON schema parsing, and distinct HTTP error classification (`auth_failed` on 401, etc.).
- **Live Gemini API execution:** **Blocked in `E:\ClaimIt AG\back` due to missing `GEMINI_API_KEY` in runtime `.env`.** Do not consider live cloud generation verified until a valid `GEMINI_API_KEY` is configured and tested.

---

## 6. Discover Improvements
- Indian number parser (`parseIndianCurrencyFromText`) accurately converts `₹50,000` -> `50000`, `₹1,50,000` -> `150000`, `₹5,00,000` -> `500000`, `₹99,50,000` -> `9950000`, `₹1 lakh` -> `100000`, `₹99.5 lakh` -> `9950000`, `₹1 crore` -> `10000000`.
- Prevents LLM rounding mistakes from overwriting deterministically matched Indian currency amounts or explicit states/categories.
- Surfaces curated `PDF_SUPPORTED` active schemes (`verificationStatus: "unverified"` with `auditNotes`) alongside `verified` schemes while strictly excluding `needs_review`, `incomplete`, and unflagged draft schemes.
- Explicitly short-circuits irrelevant queries (`"I want to learn Python programming."`) with `schemes: []`.

---

## 7. Eligibility Improvements
- Unified eligibility truth across Discover, Eligibility Explainer, and Chatbot via `evaluateSchemeEligibilityDetailed`.
- High-income users (`₹99.5 lakh` / `₹99,50,000`) fail income ceilings cleanly (`Not Eligible`) and are never falsely promoted as `Eligible`.
- Low-income queries without explicit BPL status (`TEST 5`) do not auto-assume certified BPL ownership and surface exact missing/manual verification criteria.
- Missing profile fields remain tracked cleanly even when queries mention scheme names containing role words (e.g., `"PM-KISAN"` no longer infers `occupation: "Farmer"`).

---

## 8. Chatbot Improvements
- Extracts inline profile attributes (`age`, `gender`, `state`, `annualIncome`, `occupation`, `category`, `education`, `residenceType`, `hasDisability`, `isMinority`, `isBpl`, `hasAgriculturalLand`) across both current message and prior user turns in conversation history.
- Preserves conversation context on follow-ups (`"Why am I not eligible?"`) to surface exact `unmatchedCriteria`.
- Supports factual hypothetical follow-ups (`"What if my income is lower?"`) with `buildHypotheticalIncomeNotes()` detailing scheme income caps without mutating stored eligibility or overriding deterministic labels.
- Surfaces curated `PDF_SUPPORTED` active schemes cleanly when verified open matches are fewer than 4, while preserving `"unverified"` status labels.

---

## 9. Automated Test Results
All checks ran after the final code edits against isolated local throwaway MongoDB test databases (`mongodb://127.0.0.1:27017/claimit_test_*`), leaving live Atlas data untouched:

| Suite / Build | Result |
| --- | --- |
| `node src/scripts/aiEndToEnd.test.js` (Mocked AI + 60 demo schemes) | **11 passed, 0 failed** (Currency C1, NLU C2, Provider P1, Profiles TEST 1–8) |
| `node src/scripts/eligibility.test.js` | **62 passed, 0 failed** |
| `node src/scripts/claim.test.js` | **19 passed, 0 failed** |
| `node src/scripts/notification.test.js` | **15 passed, 0 failed** |
| `node src/scripts/ai.test.js` | **18 passed, 0 failed** |
| `node src/scripts/ai.chat.test.js` | **19 passed, 0 failed** |
| `node src/scripts/schemeIntegration.test.js` | **12 passed, 0 failed** |
| `node src/scripts/googleAuth.test.js` | **17 passed, 0 failed** |
| `node src/scripts/phase5Migration.test.js` | **7 passed, 0 failed** |
| Frontend production build (`cd front && npm run build`) | **Passed** (Vite build exit code 0) |

---

## 10. Real API Test Results
- Executed safe environment status & generation probe in `E:\ClaimIt AG\back` via `aiProvider.getAiStatus({ refresh: true })`.
- **Observed Result:** `{ aiEnabled: true, provider: "gemini", configured: false, available: false, model: null, statusReason: "not_configured" }`.
- Because `GEMINI_API_KEY` is absent in `E:\ClaimIt AG\back\.env` (and `.env` files were strictly left unmodified), a live Gemini HTTP `200` generation test could not be executed in this workspace.
- Earlier live server inspection (`http://localhost:5000/api/ai/status`) showed a separate backend instance running with `configured: true`, `model: "gemini-3.5-flash-lite"`, `statusReason: "paid_model_blocked"` — the exact issue resolved by the updated `ai.provider.js` model resolver once restarted with these changes.

---

## 11. Remaining Limitations
- **Live Gemini API Verification Pending Key:** In `E:\ClaimIt AG\back`, `GEMINI_API_KEY` must be configured before live Gemini NLU and explanations activate.
- **Unverified `PDF_SUPPORTED` Scheme Caveat:** 25 of the 60 demo schemes remain marked `verificationStatus: "unverified"` (`PDF_SUPPORTED`) until officially cross-verified; both Discover and Chatbot explicitly label them `"unverified"` / `"PDF-Supported · Verify Officially"`.
- **Deterministic Fallback Scope:** When offline or missing `GEMINI_API_KEY`, NLU relies on deterministic regex/keyword extraction, which handles standard phrasing and Indian currency units accurately but will benefit from live Gemini semantic understanding for highly colloquial or multi-clause queries.

---

## 12. Environment Variables Required
Set these in `back/.env` (never commit secrets or expose them to `front/`):
- `AI_ENABLED=true`
- `AI_PROVIDER=gemini`
- `GEMINI_API_KEY=<valid_google_ai_studio_api_key>`
- `GEMINI_MODEL=gemini-2.5-flash` (optional; defaults to `gemini-2.5-flash`, and invalid/unlisted non-paid model names auto-resolve against `/v1beta/models`)
- Optional tuning: `AI_TIMEOUT_MS=15000`, `AI_CACHE_TTL_MS=1800000`, `AI_RATE_LIMIT_MAX=20`, `AI_RATE_LIMIT_WINDOW_MS=60000`

---

## 13. Manual Testing Instructions
1. Ensure `back/.env` has valid `MONGODB_URI` (pointing to the 60-active-scheme database), `JWT_SECRET`, `AI_ENABLED=true`, `AI_PROVIDER=gemini`, and `GEMINI_API_KEY`.
2. Start backend (`cd back && npm run dev`) and verify `GET http://localhost:5000/api/ai/status` returns `"available": true`, `"statusReason": null`, and an active free-tier `model`.
3. Start frontend (`cd front && npm run dev`), log in, and verify:
   - **Discover (AI Search):** Query *"I am a 21-year-old male undergraduate student from Bihar, OBC category, family income ₹1.5 lakh per year. I am looking for scholarships."* -> confirm `"AI Assisted"` badge, `₹1,50,000` criteria, and Bihar/National scholarships.
   - **Discover (Income Ceiling):** Change income to `₹99.5 lakh` -> confirm income-capped scholarships are never marked Eligible.
   - **Eligibility Explainer:** Open any scheme details page and click AI Explanation -> confirm deterministic status matches matched/unmatched criteria cleanly.
   - **Ask ClaimIt Chatbot:** Send `"I am a boy from Bihar. My family income is ₹1.5 lakh and I am studying in college. What government benefits can I get?"`, follow up with `"Am I eligible for PM-KISAN?"`, then `"Why am I not eligible?"`, and `"What if my income is lower?"`.
