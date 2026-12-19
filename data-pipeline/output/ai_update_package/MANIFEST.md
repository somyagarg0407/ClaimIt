# ClaimIt — Complete AI Update Package Manifest

**Package Folder:** `data-pipeline/output/ai_update_package/`  
**ZIP Archive:** `data-pipeline/output/ai_update_package.zip`  
**Audit Date:** 2026-12-19  
**Source Project:** `E:\ClaimIt AG`

> [!NOTE]
> `E:\ClaimIt AG` is not initialized as a Git repository (`git status` returns `not a git repository`). Every file below was verified via Antigravity change history, file timestamps, dependency-import checking, and direct SHA-256 comparison against `E:\ClaimIt AG` and `E:\ClaimIt Test`. No `.env`, `node_modules`, `dist`, credentials, database backups, or unrelated Phase 5/theme-only files are included.

---

## Summary Counts
- **Total Files in Package & ZIP:** **28** (exact match; zero empty directory entries in ZIP)
  - **Backend AI & Test Files:** **10** (`9` Modified, `1` New)
  - **Frontend AI Integration & Minimal AI Symbol Files:** **16** (`15` Modified, `1` New)
  - **Documentation & Verification Reports:** **2** (`MANIFEST.md`, `data-pipeline/output/final_ai_verification_report.md`)
- **Deleted Files:** **0**
- **Missing Relative / `@/` Dependencies:** **0**
- **Real Secrets / `.env` / Backups Included:** **0**

---

## 1. Backend AI Services & Tests (10 Files)

| # | Relative Path | Status | Size (B) | SHA-256 | What Changed / Purpose |
| --- | --- | --- | ---: | --- | --- |
| 1 | `back/src/services/ai/ai.provider.js` | Modified | 19,664 | `610007A4B06BE6CBD0539646C4F3509F21159F4CBAFB746D52CF0FE774AADE1F` | Prioritizes accessible free-tier Flash-Lite/Flash models (`gemini-3.5-flash-lite`, `gemini-flash-lite-latest`, `gemini-3.1-flash-lite`, etc.); adds `normalizeModelId()`, transient-503 failover without overwriting `cachedVerifiedModel`, HTTP 404/timeout failover, error classification (`auth_failed`, `quota_exhausted`, `timeout`, `network_error`, `paid_model_blocked`, `model_unavailable`), and secret-redacted diagnostic logging. *(Differs from `ClaimIt Test` — required update.)* |
| 2 | `back/src/services/ai/ai.promptTemplates.js` | Modified | 7,984 | `789CFFBE33551A153DDE68A67A6B6FDF9CDB621B92BF47068A3258A505837F67` | Extends `QUERY_EXTRACTION_SCHEMA` and `buildQueryExtractionPrompt` with `ruralUrban`, `hasDisability`, `isMinority`, `isBpl`, `hasAgriculturalLand`, `isGovernmentSchemeQuery`, `intentTopic`, Indian lakh/crore conversion instructions, and `verificationStatus` warnings in discovery prompts. |
| 3 | `back/src/services/ai/ai.eligibilityEvaluation.helper.js` | Modified | 10,579 | `A9DBCE6E6107BBC1E7BBC308F2BFB93F2747CCFA20CAE1A27BFAB5DD10F3C0F9` | Adds shared `isDiscoverableCatalogScheme()` and `buildDiscoverableSchemeMongoFilter()` helpers so Discover and Chatbot expose `"verified"` and curated `PDF_SUPPORTED` (`"unverified"` with non-empty `auditNotes`) schemes while excluding `needs_review`, `incomplete`, and unflagged drafts. |
| 4 | `back/src/services/ai/ai.schemeDiscovery.service.js` | Modified | 32,617 | `8BA6408D376AE463267C018C10958E3CD48E2BE332F74BA096AC5DE6C79CC515` | Implements `parseIndianCurrencyFromText()`, `detectGovernmentSchemeRelevance()` off-topic filter, scheme-title-safe occupation parsing (`"PM-KISAN"` no longer infers `Farmer`), state-token keyword filtering, state/verification/eligibility ranking (`limit(100)`), and redacted fallback logging. |
| 5 | `back/src/services/ai/ai.eligibilityExplanation.service.js` | Modified | 6,264 | `FE70D7C8DCB95A454251965FDDAA026A7323D7022B5E06F77D4FBB16178EDEE5` | Adds structured backend warning logs for provider fallbacks and invalid AI output while preserving deterministic eligibility truth. |
| 6 | `back/src/services/ai/ai.intent.service.js` | Modified | 6,605 | `936A93A8AAD3CB3AC47B0633C42B40DB8D61D9FF5FEF444927687DA08016CAC3` | Adds conversational follow-up and hypothetical eligibility detection (`"Why am I not eligible?"`, `"What if my income is lower?"`) linked to active schemes, `"what government benefits can i get"` discovery phrasing, and additional scheme aliases. |
| 7 | `back/src/services/ai/ai.retrieval.service.js` | Modified | 23,252 | `C4D02A07E6DBFAF84CA524AB04FBBF2A5EB665BDDA1F6391C91A4A5340B0AFAD` | Uses `isDiscoverableCatalogScheme`, prioritizes compatible open schemes ahead of `Not Eligible` schemes, adds category/keyword/state relevance scoring (`limit(100)`), off-topic handling, and `buildHypotheticalIncomeNotes()`. |
| 8 | `back/src/services/ai/ai.chat.service.js` | Modified | 31,483 | `8AD5FAF8D85D7A2005BAD6D15D89D34403DB45AF10A4720BB3236B6EC7DC33F2` | Extracts and merges inline user profile attributes across conversation turns via `buildEffectiveProfile()`, grounds Gemini and deterministic replies in off-topic/hypothetical context, and logs caught errors with secret redaction. |
| 9 | `back/src/scripts/aiEndToEnd.test.js` | New | 24,568 | `8FE807C2A8D59217B1F61B58E2EA7F59A0CC2807F53EE4BDCBDA37B025AF9861` | Automated integration test suite verifying Indian currency normalization, NLU, provider fallback/401 errors, and all 8 real-world user profiles against the 60 demo schemes in isolated `claimit_test_ai_e2e` local DB. |
| 10 | `back/src/scripts/testDbGuard.js` | Modified | 1,825 | `5B81A861856265858ECE5CCE9E9B9F96E50F71F7C8776CB47BE96199FC884F6E` | Hardened safety guard required by `aiEndToEnd.test.js` (and other test scripts) to enforce local-only hostnames (`127.0.0.1`, `localhost`, `::1`) and reject `mongodb+srv:` / remote URIs before `dropDatabase()`. *(Differs from `ClaimIt Test` — required update.)* |

---

## 2. Frontend AI Integration & Minimal AI Symbol (`ClaimItAiIcon`) (16 Files)

| # | Relative Path | Status | Size (B) | SHA-256 | What Changed / Purpose |
| --- | --- | --- | ---: | --- | --- |
| 11 | `front/src/lib/ai.js` | Modified | 2,248 | `BD63BB7B10C849C8FB58949BF1348594FEE3CD8EB5246917176D026E2C44B4C0` | Splits `paid_model_blocked` vs `model_unavailable` notices cleanly and maps all specific provider fallback reasons (`auth_failed`, `not_configured`, `quota_exhausted`, `timeout`, `network_error`, `invalid_ai_output`, `prompt_injection_blocked`, `ai_disabled`). |
| 12 | `front/src/components/shared/ClaimItAiIcon.jsx` | New | 760 | `FEBEA13475EC69A67DAA9790FBFB77202E1BD6CDBC4242AE32C68D41BAE58259` | Minimal custom 24×24 geometric ClaimIt AI SVG icon (open `C`-aperture arc + centered focal dot + pointer) replacing generic `Sparkles` icons across the app. |
| 13 | `front/src/components/ai/AiDiscoverySection.jsx` | Modified | 19,734 | `99394513D9188A4E8FE85C409ED0F96020EA43E5CFCEB38826E7AD94E7663B6F` | Adds `"AI Assisted"` vs `"Deterministic Fallback"` badge, `"PDF-Supported · Verify Officially"` badge on unverified schemes, and uses `ClaimItAiIcon`. |
| 14 | `front/src/components/ai/chat/ChatMessageCard.jsx` | Modified | 25,448 | `46E5654B716C58B69C75124506BCF4AECBCF199D77FAEA280C01B0A7D5532061` | Adds `"AI Assisted"` vs `"Deterministic Guidance"` badge, wires `getFallbackNotice(reason, "guidance")`, and uses `ClaimItAiIcon`. |
| 15 | `front/src/components/ai/EligibilityExplanationPanel.jsx` | Modified | 7,431 | `D932B2FDF4313448B417F2618688AE65D0B75CD771CAD08251410C0D9B56282F` | Replaces `Sparkles` with `ClaimItAiIcon` in the AI Eligibility Explanation panel header. |
| 16 | `front/src/pages/AskClaimIt.jsx` | Modified | 18,647 | `63E377C1CB6C0367AB38E9D55A2829A33917CD3D4943B74D5C025ACD1866EFED` | Replaces `Sparkles` with `ClaimItAiIcon` in page badge, empty-state emblem, and thinking indicator. |
| 17 | `front/src/components/layout/NavigationDrawer.jsx` | Modified | 8,511 | `E50DD2E942C8835A722CD1F89DFEA11455CD41E397F2640D517947166011A6B9` | Replaces `Sparkles` with `ClaimItAiIcon` for `"Ask ClaimIt AI"` navigation entry. |
| 18 | `front/src/components/schemes/SchemeDetailSections.jsx` | Modified | 28,104 | `B764959734C43935F3A986FF367461D74CE183AAFFC0FE24C2C5E2D14D54D8B6` | Replaces `Sparkles` with `ClaimItAiIcon` on `"Understand Your Eligibility"` and `"Explain My Eligibility with AI"` triggers. |
| 19 | `front/src/pages/Eligibility.jsx` | Modified | 12,330 | `C6A3C2702AAC56848DEFB0A2B6A585A3F6D5AA6BAF33B745F772ECC99E01D490` | Replaces `Sparkles` with `ClaimItAiIcon` on badge and `"Explain My Eligibility with AI"` triggers. |
| 20 | `front/src/components/sections/AskAiShowcase.jsx` | Modified | 9,591 | `0D3399B1E53AB2C201FED610CD145281EE782CF37DB46BE0C9F3FAF375A84B9D` | Replaces `Sparkles` with `ClaimItAiIcon` in the landing Ask ClaimIt AI showcase preview. |
| 21 | `front/src/components/sections/DiscoveryShowcase.jsx` | Modified | 10,757 | `743E572AA1981722BB201C0FAAA79B9C424342E9822098108142F81CC4499F78` | Replaces `Sparkles` with `ClaimItAiIcon` in the landing AI Scheme Discovery showcase. |
| 22 | `front/src/components/sections/Hero.jsx` | Modified | 3,980 | `CDDFD78C4C809C2339EBA7D2DDA3D1647CD0912D2FE800B76F64478695139759` | Replaces `Sparkles` with `ClaimItAiIcon` on `"AI Powered Matching"` hero trust indicator. |
| 23 | `front/src/components/sections/ProductIntro.jsx` | Modified | 3,461 | `0E6A8445A0C55FBBD408C940B937166340EA04816A7C9C11548C4C336B8B317B` | Replaces generic `Sparkles` icon with `FileText` on the `"Document & Process Clarity"` intro card (removed all `Sparkles` from `front/src`). |
| 24 | `front/src/components/shared/NotificationItem.jsx` | Modified | 2,341 | `B4BB25BA79A397F590A731F91F84BA17A546A773B87F842971755A0AE21D0F6B` | Replaces `Sparkles` with `ClaimItAiIcon` for `scheme_recommendation` notifications. |
| 25 | `front/src/pages/About.jsx` | Modified | 11,531 | `7B52E417A5418806FFEA82E9A3140C33AB4308EAE8918028019047CFEAC224CA` | Replaces `Sparkles` with `ClaimItAiIcon` in hero badge and `"The insight"` AI milestone card. |
| 26 | `front/src/pages/HowItWorksPage.jsx` | Modified | 16,879 | `F60F7A0C0867E36F293B10FB6120E2102668025153E4321FD43EC517CFD1688C` | Replaces `Sparkles` with `ClaimItAiIcon` on step 06 (`"Get Assistance Through Ask ClaimIt AI"`). |

---

## 3. Documentation & Reports (2 Files)

| # | Relative Path | Status | Size (B) | SHA-256 | Purpose |
| --- | --- | --- | ---: | --- | --- |
| 27 | `data-pipeline/output/final_ai_verification_report.md` | New | 5,580 | `4D8C976932AE7288B5D0F7606FBE36927B3F0E3777551175DD3DB774525FE057` | Actual live Gemini API, 3-feature, `testDbGuard`, and automated test verification report (`2026-12-19`). |
| 28 | `MANIFEST.md` | New | — | — | This exact package manifest documenting all 28 included files. |

---

## How to Apply to `ClaimIt Test`
1. Extract `ai_update_package.zip`.
2. Copy `back/` and `front/` into `E:\ClaimIt Test\` (skip `MANIFEST.md` and `data-pipeline/` when overlaying source files, or copy `final_ai_verification_report.md` if desired).
   - **Note:** Currently, `24` of the `26` code/test files are already identical in `E:\ClaimIt Test`; overlaying ensures the latest `back/src/services/ai/ai.provider.js` and `back/src/scripts/testDbGuard.js` are applied cleanly.
3. Verify `E:\ClaimIt Test\back\.env` retains `AI_ENABLED=true`, `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and valid `GEMINI_API_KEY`.
4. Restart `ClaimIt Test` backend (`cd back && npm run dev`) and frontend (`cd front && npm run dev` / `npm run build`).
