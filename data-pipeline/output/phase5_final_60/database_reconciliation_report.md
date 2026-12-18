# ClaimIt — Phase 5.2: Database Reconciliation & Migration Plan

**Generated:** 2026-12-18  
**Database Audited (Read-Only):** `test` (via runtime environment; zero writes executed)  
**Target Staging Dataset:** `data-pipeline/output/phase5_final_60/final_60_schemes.json` (`60` schemes)

---

## 1. Existing MongoDB Database Audit (`test`)

### 1.1 Collection Counts

| Collection | Document Count | Scheme-Reference Field |
|---|---:|---|
| `schemes` | **17** | Primary `_id` |
| `claims` | **4** | `scheme` (ObjectId ref) |
| `savedschemes` | **9** | `scheme` (ObjectId ref) |
| `notifications` | **7** | `scheme` (ObjectId ref) |
| `conversations` | **4** | `activeSchemeIds[]` (ObjectId[] ref) |
| `chatmessages` | **20** | Text / contextual mentions only (no FK ref) |
| `emaildeliveries` | **7** | References `notification`, `user` |
| `users` | **10** | None |
| `schedulerlocks` | **1** | None |

### 1.2 All 17 Existing MongoDB Schemes & Foreign-Key References

| # | `_id` | Scheme Name | Disposition | `app.status` | `verifStatus` | Claims | Saved | Notifs | Convs | ChatMsg Hits |
|---:|---|---|---|---|---|---:|---:|---:|---:|---:|
| 1 | `6a7b750a757f923234242778` | National Scholarship Scheme | **LEGACY EXCLUDED (4)** | `Upcoming` | `none` | 0 | 1 | 0 | 0 | 0 |
| 2 | `6a7b750a757f923234242796` | e-Shram | **RETAIN (`_id` preserved)** | `Active` | `none` | 0 | 1 | 0 | 0 | 0 |
| 3 | `6a7b750a757f923234242769` | Ayushman Bharat (PM-JAY) | **RETAIN (`_id` preserved)** | `Active` | `none` | 1 | 0 | 1 | 0 | 0 |
| 4 | `6a7b750a757f92323424277d` | Atal Pension Yojana | **RETAIN (`_id` preserved)** | `Active` | `none` | 0 | 0 | 0 | 0 | 0 |
| 5 | `6a7b750a757f923234242764` | PM Kisan Samman Nidhi | **RETAIN (`_id` preserved)** | `Active` | `verified` | 0 | 0 | 0 | 1 | 1 |
| 6 | `6a7b750a757f923234242773` | Sukanya Samriddhi Yojana | **RETAIN (`_id` preserved)** | `Active` | `none` | 0 | 0 | 0 | 0 | 0 |
| 7 | `6a7b750a757f923234242787` | PM SVANidhi | **RETAIN (`_id` preserved)** | `Active` | `none` | 0 | 0 | 0 | 1 | 3 |
| 8 | `6a7b750a757f92323424278c` | Pradhan Mantri Mudra Yojana | **RETAIN (`_id` preserved)** | `Active` | `none` | 1 | 1 | 3 | 0 | 1 |
| 9 | `6a7b750a757f923234242791` | Skill India Mission | **LEGACY EXCLUDED (4)** | `Upcoming` | `none` | 0 | 1 | 0 | 0 | 0 |
| 10 | `6a7b750a757f92323424276e` | Pradhan Mantri Awas Yojana (PMAY) | **LEGACY EXCLUDED (4)** | `Active` | `none` | 0 | 1 | 0 | 0 | 0 |
| 11 | `6a7b750a757f923234242782` | PM Ujjwala Yojana | **LEGACY EXCLUDED (4)** | `Active` | `none` | 0 | 0 | 0 | 0 | 0 |
| 12 | `6b1ee45ef19dfa0d3d70684c` | Pradhan Mantri Krishi Sinchayee Yojana: Per Drop More Crop (PMKSY-PDMC) | **RETAIN (`_id` preserved)** | `Active` | `verified` | 0 | 0 | 0 | 0 | 0 |
| 13 | `6b1ee45ef19dfa0d3d70684d` | Kisan Credit Card (KCC) | **RETAIN (`_id` preserved)** | `Active` | `verified` | 0 | 0 | 0 | 0 | 0 |
| 14 | `6b1ee45ef19dfa0d3d70684e` | Cluster Mei Bagwani Ki Yojana | **RETAIN (`_id` preserved)** | `Active` | `verified` | 0 | 0 | 0 | 0 | 0 |
| 15 | `6b1ee45ef19dfa0d3d70684f` | Kisan Parivahan Yojana (Gujarat) | **RETAIN (`_id` preserved)** | `Active` | `verified` | 1 | 1 | 3 | 0 | 0 |
| 16 | `6b1ee45ef19dfa0d3d706850` | Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0) | **RETAIN (`_id` preserved)** | `Active` | `verified` | 0 | 1 | 0 | 0 | 0 |
| 17 | `6b1ee45ef19dfa0d3d706851` | Mukhyamantri Jankalyan (Sambal 2.0) Yojana (Madhya Pradesh) | **RETAIN (`_id` preserved)** | `Active` | `verified` | 0 | 1 | 0 | 0 | 0 |

*(Note: Live DB also contains 1 historical orphan Claim `6a6256e7fdf106f9460e423d` referencing `6a57d3201128736cd860c55b` and 1 historical orphan SavedScheme `6a5fa357cfd229000b8ea1ad` referencing `6a57d3201128736cd860c56a` from pre-seed snapshots.)*

---

## 2. References to the 4 Excluded Legacy Schemes

| Legacy Scheme (`_id`) | `Claims` | `SavedSchemes` (Document IDs) | `Notifications` | `Conversations` | Notes |
|---|---:|---|---:|---:|---|
| `Pradhan Mantri Awas Yojana (PMAY)` (`6a7b750a757f92323424276e`) | **0** | **1** (`6ade1a4674d3a049ed2a0278`) | **0** | **0** | Superseded by `S04` `PMAY-U 2.0`; currently `Active` in DB |
| `National Scholarship Scheme` (`6a7b750a757f923234242778`) | **0** | **1** (`6a90793c66cc380ccacec591`) | **0** | **0** | Synthetic baseline (`Upcoming`); 3 text mentions in historical chat text |
| `Skill India Mission` (`6a7b750a757f923234242791`) | **0** | **1** (`6b1ed2b8456428c1def4c876`) | **0** | **0** | Umbrella stub (`Upcoming`); no portal application steps |
| `PM Ujjwala Yojana` (`6a7b750a757f923234242782`) | **0** | **0** | **0** | **0** | Expired window baseline; zero references anywhere |

**Impact Assessment:** All `4` excluded records have **0 active/past Claims, 0 Notifications, and 0 Conversations**. Only **3 `SavedSchemes` bookmarks** point to them (`MySchemes.jsx` filters `.filter((item) => item.scheme)` so UI does not crash if unpopulated, though soft-archiving preserves these bookmarks intact).

---

## 3. Overlapping Schemes (`13`) — `_id` Preservation & Field-Level Diff

All `13` overlapping schemes in `final_60_schemes.json` match live `test.schemes` documents via `schemeKey()` with **`13/13` exact name matches**. Preserving `_id` keeps all **3 live Claims, 5 SavedSchemes, 7 Notifications, and 2 active Conversations** intact.

| Phase 5 ID | Preserved MongoDB `_id` | Scheme Name | Differences (`Live DB` -> `final_60_schemes.json`) |
|---|---|---|---|
| `H01` | `6a7b750a757f923234242769` | Ayushman Bharat (PM-JAY) | `estimatedBenefit` updated; `officialLinks` updated to direct `.gov.in` portals; `eligibility` [maxAnnualIncome, additionalConditions]; `verificationStatus` (`none` -> `verified`) |
| `A01` | `6a7b750a757f923234242764` | PM Kisan Samman Nidhi | **Exact match (`0` diffs)** |
| `A02` | `6b1ee45ef19dfa0d3d70684c` | Pradhan Mantri Krishi Sinchayee Yojana: Per Drop More Crop (PMKSY-PDMC) | **Exact match (`0` diffs)** |
| `A03` | `6b1ee45ef19dfa0d3d70684d` | Kisan Credit Card (KCC) | `department` refined |
| `A04` | `6b1ee45ef19dfa0d3d70684e` | Cluster Mei Bagwani Ki Yojana | **Exact match (`0` diffs)** |
| `A05` | `6b1ee45ef19dfa0d3d70684f` | Kisan Parivahan Yojana (Gujarat) | **Exact match (`0` diffs)** |
| `M01` | `6a7b750a757f92323424278c` | Pradhan Mantri Mudra Yojana | `estimatedBenefit` updated; `officialLinks` updated to direct `.gov.in` portals; `eligibility` [additionalConditions]; `verificationStatus` (`none` -> `verified`) |
| `M02` | `6a7b750a757f923234242787` | PM SVANidhi | `estimatedBenefit` updated; `officialLinks` updated to direct `.gov.in` portals; `application.endDate` updated (`2030-03-31`); `verificationStatus` (`none` -> `verified`) |
| `S01` | `6a7b750a757f923234242796` | e-Shram | `estimatedBenefit` updated; `officialLinks` updated to direct `.gov.in` portals; `eligibility` [exclusions]; `verificationStatus` (`none` -> `verified`) |
| `S02` | `6a7b750a757f923234242773` | Sukanya Samriddhi Yojana | `estimatedBenefit` updated; `verificationStatus` (`none` -> `verified`) |
| `S03` | `6a7b750a757f92323424277d` | Atal Pension Yojana | `officialLinks` updated to direct `.gov.in` portals; `eligibility` [exclusions]; `verificationStatus` (`none` -> `verified`) |
| `S04` | `6b1ee45ef19dfa0d3d706850` | Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0) | `requiredDocuments` (0 -> 7) |
| `S05` | `6b1ee45ef19dfa0d3d706851` | Mukhyamantri Jankalyan (Sambal 2.0) Yojana (Madhya Pradesh) | `eligibility` [minAge, maxAge] |

**Critical Finding (`seedSchemes.js` vs Dedicated Phase 5.2 Importer):** Existing `seedSchemes.js` intentionally skips updating `eligibility` and `application` on matched existing schemes (`UPDATABLE.set` only refreshes display/metadata fields). Therefore, upgrading `H01` (removing synthetic ₹2.5L cap), `M01` (Tarun Plus ₹20L), `M02` (2030 extension), `S01`/`S03` (statutory exclusions), and `S05` (age `18–60`) **in-place while preserving `_id`** requires a dedicated Phase 5.2 reconciliation script rather than unmodified `seedSchemes.js`.

---

## 4. Final 60 Database Plan & Reconciliation Counts

| Operation | Count | Details |
|---|---:|---|
| **Retain & Refresh In-Place (`_id` preserved)** | **13** | Exact matches in `test.schemes` (`H01`, `A01`–`A05`, `M01`–`M02`, `S01`–`S05`) |
| **Insert Net-New Schemes (`0` DB collisions)** | **47** | Validated `mongooseRecord` objects across all 5 categories |
| **Total Official Demo Dataset** | **60** | `12` per category (`35 verified` + `25 unverified`; `60/60 Active`) |
| **Legacy DB Schemes Excluded from Demo** | **4** | `PMAY 1.0`, `National Scholarship Scheme`, `PM Ujjwala Yojana`, `Skill India Mission` |

### Complete 60-Scheme List (`13` Retained + `47` Net-New)

| # | ID | Category | DB Action | `_id` Strategy | Phase 5 Status | Scheme Name |
|---:|---|---|---|---|---|---|
| 1 | `E15` | Education & Scholarships | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | KALIA Scholarship (Krishi Vidya Nidhi Yojana) |
| 2 | `E19` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | PM-YASASVI: Pre-Matric Scholarship for OBC, EBC and DNT Students |
| 3 | `E20` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | WISE Post-Doctoral Fellowship |
| 4 | `E08` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Prime Minister's Scholarship Scheme for Railway Protection Force |
| 5 | `E13` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | West Bengal Student Credit Card Scheme |
| 6 | `E14` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Dr. Panjabrao Deshmukh Hostel Maintenance Allowance |
| 7 | `E01` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Assam Abhinandan Education Loan Subsidy Scheme |
| 8 | `E05` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Educational Assistance For Children Of Victims Of Crime |
| 9 | `E06` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Lakshadweep Scholarship Scheme |
| 10 | `E10` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Savitribai Phule Scholarship For V.J.N.T. And S.B.C. Girl Students Studying In 5th To 7th Standard |
| 11 | `E16` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Economic Help To Tribal Girls For Higher Education (Class 11 & 12) |
| 12 | `E17` | Education & Scholarships | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Grant Of Retention Scholarship to Scheduled Caste Girl Students |
| 13 | `H01` | Health & Healthcare | Retain & Refresh | Preserve `6a7b750a757f923234242769` | `OFFICIALLY_VERIFIED` | Ayushman Bharat (PM-JAY) |
| 14 | `H05` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Pradhan Mantri Matru Vandana Yojana (PMMVY 2.0) |
| 15 | `H06` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Nikshay Poshan Yojana (NPY) |
| 16 | `H17` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Janani Suraksha Yojana (JSY) |
| 17 | `H09` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Thalolam Scheme |
| 18 | `H11` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Scheme for Grant of Financial Assistance to Industrial Workers/Employee for Purchase of Spectacles |
| 19 | `H13` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Pravasi Bharatiya Bima Yojana |
| 20 | `H15` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Delhi Arogya Kosh |
| 21 | `H18` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Chief Minister’s Comprehensive Health Insurance Scheme - Tamil Nadu |
| 22 | `H19` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Chief Minister’s Free Diagnostic Services |
| 23 | `H20` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Mahatma Jyotirao Phule Jan Arogya Yojana |
| 24 | `H07` | Health & Healthcare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Mukhyamantri Mahila Poshan Yojana |
| 25 | `A01` | Agriculture & Farmers Welfare | Retain & Refresh | Preserve `6a7b750a757f923234242764` | `OFFICIALLY_VERIFIED` | PM Kisan Samman Nidhi |
| 26 | `A02` | Agriculture & Farmers Welfare | Retain & Refresh | Preserve `6b1ee45ef19dfa0d3d70684c` | `OFFICIALLY_VERIFIED` | Pradhan Mantri Krishi Sinchayee Yojana: Per Drop More Crop (PMKSY-PDMC) |
| 27 | `A03` | Agriculture & Farmers Welfare | Retain & Refresh | Preserve `6b1ee45ef19dfa0d3d70684d` | `OFFICIALLY_VERIFIED` | Kisan Credit Card (KCC) |
| 28 | `A04` | Agriculture & Farmers Welfare | Retain & Refresh | Preserve `6b1ee45ef19dfa0d3d70684e` | `OFFICIALLY_VERIFIED` | Cluster Mei Bagwani Ki Yojana |
| 29 | `A05` | Agriculture & Farmers Welfare | Retain & Refresh | Preserve `6b1ee45ef19dfa0d3d70684f` | `OFFICIALLY_VERIFIED` | Kisan Parivahan Yojana (Gujarat) |
| 30 | `A14` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Agri-Clinics And Agri-Business Centres Scheme |
| 31 | `A16` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Assistance to General Farmers for Installation of Submersible / Centrifugal Motor Pumpsets With Accessories |
| 32 | `A17` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | National Beekeeping & Honey Mission |
| 33 | `A20` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | RKVY Soil Health and Fertility - Soil Health Card |
| 34 | `A08` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Green House |
| 35 | `A12` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | MMKY-New Tank Excavation Under Brackish Water Aquaculture |
| 36 | `A06` | Agriculture & Farmers Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Assistance for Power Driven Chaff Cutter Scheme under Integrated Fodder Development Scheme (General Category) |
| 37 | `M01` | Entrepreneurship & MSME | Retain & Refresh | Preserve `6a7b750a757f92323424278c` | `OFFICIALLY_VERIFIED` | Pradhan Mantri Mudra Yojana |
| 38 | `M02` | Entrepreneurship & MSME | Retain & Refresh | Preserve `6a7b750a757f923234242787` | `OFFICIALLY_VERIFIED` | PM SVANidhi |
| 39 | `M07` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | PM Vishwakarma Yojana |
| 40 | `M04` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Special Credit Linked Capital Subsidy Scheme (SCLCSS) for Scheduled Caste/Scheduled Tribe |
| 41 | `M06` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Telecom Technology Development Fund |
| 42 | `M08` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Hathkargha Samvardhan Sahayata |
| 43 | `M14` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | Loan Based Schemes For Safai Karamchari - Swachhta Udyami Yojana – Swachhta Se Sampannta Ki Aur |
| 44 | `M20` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `OFFICIALLY_VERIFIED` | National Handloom Development Programme: Concessional Credit/Weaver MUDRA Scheme |
| 45 | `M19` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Tejaswini-the Radiant |
| 46 | `M15` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Mukhya Mantri Yuva Udyami Yojana |
| 47 | `M16` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Promotion of Energy Audit and Conservation of Energy (PEACE): Incentive for Implementing Energy Audit Recommendations |
| 48 | `M18` | Entrepreneurship & MSME | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Startup India Seed Fund Scheme- For Incubators |
| 49 | `S01` | Social Welfare | Retain & Refresh | Preserve `6a7b750a757f923234242796` | `OFFICIALLY_VERIFIED` | e-Shram |
| 50 | `S02` | Social Welfare | Retain & Refresh | Preserve `6a7b750a757f923234242773` | `OFFICIALLY_VERIFIED` | Sukanya Samriddhi Yojana |
| 51 | `S03` | Social Welfare | Retain & Refresh | Preserve `6a7b750a757f92323424277d` | `OFFICIALLY_VERIFIED` | Atal Pension Yojana |
| 52 | `S04` | Social Welfare | Retain & Refresh | Preserve `6b1ee45ef19dfa0d3d706850` | `OFFICIALLY_VERIFIED` | Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0) |
| 53 | `S05` | Social Welfare | Retain & Refresh | Preserve `6b1ee45ef19dfa0d3d706851` | `OFFICIALLY_VERIFIED` | Mukhyamantri Jankalyan (Sambal 2.0) Yojana (Madhya Pradesh) |
| 54 | `S14` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Manav Garima Yojana |
| 55 | `S09` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Asangathit Karmakaar Silai Machine Sahayata Yojana |
| 56 | `S17` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Old Age Assistance |
| 57 | `S16` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Mukhyamantri Raut, Charavaaha Evan Doodh Duhane Vaale Saayakal Sahaayata Yojana |
| 58 | `S08` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Kachara Binane Vaale Hetu Suraksha Upakaran Sahaayata Yojana |
| 59 | `S11` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Disability Pension For Registered Worker (HBOCWWB) |
| 60 | `S12` | Social Welfare | Insert Net-New | New ObjectId | `PDF_SUPPORTED` | Grant Of Incentive For Marriage Between Differently Abled Person And Normal Persons |

### Legacy Schemes Requiring Decision (`4`)

| DB `_id` | Scheme Name | Current Status | Referenced By | Recommended Handling |
|---|---|---|---|---|
| `6a7b750a757f92323424276e` | Pradhan Mantri Awas Yojana (PMAY) | `Active` | `1` SavedScheme (`6ade1a46...`) | Soft-close (`Closed` + `needs_review` + `featured: false`) under Option A; OR repoint bookmark -> `PMAY-U 2.0` under Option B |
| `6a7b750a757f923234242778` | National Scholarship Scheme | `Upcoming` | `1` SavedScheme (`6a90793c...`), 3 chat mentions | Soft-close (`Closed` + `needs_review`) under Option A to preserve bookmark intact without surfacing in demo |
| `6a7b750a757f923234242791` | Skill India Mission | `Upcoming` | `1` SavedScheme (`6b1ed2b8...`) | Soft-close (`Closed` + `needs_review`) under Option A |
| `6a7b750a757f923234242782` | PM Ujjwala Yojana | `Active` | `0` references | Soft-close (`Closed` + `needs_review`) under Option A (or safe archive/remove under Option B) |

---

## 5. Recommended Migration Strategy (`60` Active Demo vs. `64` Stored)

### Why `17 + 47 = 64` Happens Right Now

Without handling the `4` excluded legacy documents, keeping all `17` existing records plus inserting `47` net-new schemes yields **`64` total documents** in `test.schemes`, and `getAllSchemes()` in `back/src/controllers/scheme.controller.js` runs `Scheme.find({})` with no `application.status` filter, surfacing all `64` on `/discover`.

### Option A — Recommended: Non-Destructive Soft-Archive (`64` Stored in DB, `60` Active in Demo — Zero Deletions)

- **Preserve Every Record & Reference:** Retain all `4` legacy records in MongoDB (`0` deletions, keeping all `3` existing `SavedSchemes` intact and preserving `National Scholarship Scheme` / `Skill India Mission` / `PMAY` references cleanly).

- **Update the `4` Legacy Documents Safely:** Set `application.status = "Closed"`, `featured = false`, and `sourceVerification.verificationStatus = "needs_review"` (all valid values under `Scheme.model.js`).

- **Update `13` Overlapping Docs + Insert `47` Net-New (`60` Active):** All `60` demo schemes carry `application.status = "Active"`.

- **1-Line Discover API Guard:** Default `getAllSchemes()` to `"application.status": "Active"` (unless `includeClosed=true` is explicitly requested). Combined with `eligibility.service.js` (already `Active`-only) and `ai.schemeDiscovery.service.js` (`verified`-only), **every user-facing demo endpoint (`/discover`, `/eligibility`, AI Discovery) shows strictly the `60` demo schemes** while preserving `100%` of legacy DB history.

### Option B — Alternative: Strict `60` Stored Documents (Only if `scheme.controller.js` Cannot Be Edited)

- If backend code must stay strictly untouched AND `db.schemes.countDocuments()` itself must equal `60`: export a JSON backup of `schemes` (`17`) and `savedschemes` (`9`), repoint the `PMAY 1.0` bookmark (`6ade1a46...`) to `PMAY-U 2.0` (`6b1ee45e...`), remove the `2` synthetic bookmarks (`National Scholarship Scheme`, `Skill India Mission`), and retire those `4` legacy documents (`0 Claims`, `0 Notifications`, `0 Conversations` affected).

---

## 6. Potential Risks & Mitigations

1. **Stock `seedSchemes.js` Leaves Stale Eligibility Rules on Existing `13` Schemes:** Using `seedSchemes.js` unmodified preserves `H01` synthetic `maxAnnualIncome: 250000`, omits `S05` age bounds (`18–60`), and skips `S01`/`S03` exclusions. *Mitigation:* Use a dedicated Phase 5.2 importer that updates `estimatedBenefit`, `eligibility`, `requiredDocuments`, `application`, `officialLinks`, and `sourceVerification` while preserving `_id`.

2. **Discover Endpoint Exposes Closed/Legacy Records Without Filter:** `getAllSchemes()` currently queries `{}` without filtering `application.status`. *Mitigation:* Apply Option A's default `application.status: "Active"` filter (or Option B if backend stays frozen).

3. **AI Discovery Verification Expectation:** **`35`** of the `60` are `verified` (immediately eligible for AI personalized discovery); **`25`** `PDF_SUPPORTED` schemes remain strictly `unverified` (fully visible on `/discover` and `/eligibility`, and accurately flagged by AI until live-verified).

4. **Partial Migration / `_id` Loss:** Dropping/reinserting schemes would break `3` live Claims, `5` SavedSchemes, `7` Notifications, and `2` Conversations. *Mitigation:* Always snapshot DB first, run on a throwaway local DB (`claimit_phase5_test`), and match existing records strictly by `_id` / `schemeKey()`.

---

## 7. Import Readiness Assessment

- **Payload Unwrapping:** Extract `entry.mongooseRecord` (stripping outer `schemeId`, `targetCategory`, `stagingMetadata`, `selectionMetrics`, `correctionHistory`) and pass ISO dates through `reviveDates()`.

- **Mongoose + `validateRecord()` Compatibility:** **`60 / 60` PASSED** (`0` schema errors, `0` unknown paths, `0` `null` values, `0` non-`https:` URLs, `60/60` non-empty `requiredDocuments`, `60/60` `Active`).

- **Duplicate & Collision Check:** `0` internal duplicates (`60` unique `schemeKey()` keys); `13` exact existing-DB matches; `0` collisions on all `47` net-new inserts.

- **Verdict:** **READY FOR SAFE STAGED MIGRATION** under Option A (recommended zero-deletion archive) or Option B once approved for execution.
