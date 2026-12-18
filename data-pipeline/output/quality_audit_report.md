# ClaimIt Phase 2 — Extraction Quality Audit Report (30-Document First Batch)

**Audit Date:** 2026-12-17  
**Audited Outputs:**
- `output/sample_schemes.json` (13 records)
- `output/needs_review.json` (17 records)
- `output/failed_records.json` (0 records)
- Source ground truth: corresponding original `.txt` files in `extracted/` and cleaned outputs in `output/cleaned_text/`

> **Audit Scope & Methodology:** Every single one of the **30** extracted records was manually compared field-by-field against its original unmodified `.txt` file in `extracted/` before making any code or data changes. No existing backend files, extracted TXT files, or batch JSON outputs were modified during this audit.

---

## 1. Executive Summary

| Audit Metric | Count (out of 30) | Notes |
| --- | :---: | --- |
| **Total records audited** | **30** | 13 structured (`sample_schemes.json`) + 17 review (`needs_review.json`) + 0 failed |
| **Records with reliable extraction** | **6** | Core identity, department, benefit, eligibility, documents, and URLs accurate |
| **Records with partially correct extraction** | **11** | Core identity/benefit sound; minor doc truncation, missed education/occupation/age, or `appMode=null` |
| **Records requiring correction** | **13** | Critical logic, URL classification, eligibility over-restriction, clipped acronym, or severed doc/description bugs |

### Key Takeaways
1. **Zero invented values & zero fabricated URLs:** Every `null` URL (15/30 PDFs with no embedded URL) was honestly withheld and routed to `needs_review.json`, and zero documents/benefits were hallucinated.
2. **Several systemic deterministic bugs surfaced on real data** that would cause silent data corruption if scaled to 2,066 PDFs without fixes first:
   - **False `Details` section collisions inside `Documents Required`** (`"Bank Details"`, `"Bank Account Details"`, `"Details of EPF"`, `"Details of infrastructure"`, `"Details of Professional Recognitions"`), severing document lists and leaking document text into `fullDescription` (**5 records**).
   - **Single-character truncation in `requiredDocuments`** caused by `(?=[a-h]\.\s*[A-Z])` matching the final letter of `"Card."`, `"Certificate."`, `"Child."`, `"Photograph."`, `"Code."`, `"Resume."` (**9 records**).
   - **Self-contradictory `states` vs `excludedStates`** (`["Lakshadweep"]` in both, `["Tripura"]` in both) caused by matching the state name inside the scheme title or agency name inside `Exclusions` (**2 records**).
   - **Non-application URL misclassification** on `atdap copy.pdf` (`https://pgportal.gov.in/` grievance portal + `https://socwelfare.py.gov.in/contact-us` mapped to `officialLinks` on an Offline scheme).
   - **Misleading acronym clipping in `estimatedBenefit`** on `doits copy.pdf` (`"H.S.C. – Rs.1,500"` split at `"H."`, leaving `"S.C. – Rs.1,500"`, misleadingly looking like Scheduled Caste).
   - **Eligibility misses & 1 over-restriction**: Missed `minAge`/`maxAge` on 4 schemes (due to filtering `"upper age limit"` too broadly and missing `"is 60 years or more"`), missed plural `"Farmers"`/`"Students"`, missed `"Doctorate"` (`Ph.D.`), and mapped `fssaiis.pdf` (`B.Tech/BE` & `Graduate`/`PG`) to `["Postgraduate"]` (which would block eligible Bachelor's students in `eligibility.service.js`).

---

## 2. Classification Breakdown Across All 30 Audited Records

### A. Reliable Extraction (6 Records)
1. `fapsmcbocwwb copy.pdf` (`sample_schemes.json`) — Financial Assistance for the Purchase of Sewing Machine (CBOCWWB) *(note: `appMode` missed and URL is `http://`)*
2. `mas-glwb.pdf` (`sample_schemes.json`) — Marriage Assistance Scheme- Gujarat Labour Welfare Board *(minor extra `"Business"` category tag)*
3. `nassvsbsimwpscapsfsc.pdf` (`sample_schemes.json`) — National Award For Senior Citizens (Vayoshreshtha Samman) *(minor `.pdfWho` artifact in traceability `extractedUrls` only)*
4. `nsc-sl.pdf` (`sample_schemes.json`) — National Science Chair- Science Leadership
5. `grants-in-aid-to-scst-patients.pdf` (`needs_review.json` — valid `INVALID_OR_MISSING_URL`)
6. `hsjps.pdf` (`needs_review.json` — valid `INVALID_CATEGORY` because Emergency Political Pension is outside ClaimIt's 11 UI categories; authentic `https://saralharyana.gov.in/` URL)

### B. Partially Correct Extraction (11 Records)
1. `akpsy copy.pdf` — 3 docs truncated on final char (`chil`, `certificat`, `Car`); `appMode: null` (raw `Online`)
2. `cvy-emps.pdf` — `estimatedBenefit` leads with qualitative bullets instead of quantified rent/airfare caps; merged doc item #1; `appMode: null`
3. `lascscpt.pdf` — Missed `occupations: ["Student"]` and `education: ["10th Pass"]`; `appMode: null`
4. `mkaps.pdf` — Missed `minAge: 60` (`"60 years or more"`) & `"Senior Citizens"` category; stray `"Detailed "` prefix; 1 doc truncated (`residenc`); `appMode: null`
5. `sjfs.pdf` — Missed `education: ["Doctorate"]`; `"Ph.\nD."` split; `appMode: null`
6. `bsrs.pdf` — Missed `education: ["Doctorate"]` and `occupations: ["Student"]`; `"Ph.\nD."` split; `appMode: null`
7. `els copy.pdf` — Missed `casteCategories: ["OBC"]` (`"Backward Classes"`), `occupations: ["Student"]`; 1 doc truncated (`proo`); `appMode: null`
8. `jrfrafn.pdf` — Multi-tier age limits (35/40/45) & `Postgraduate`/`Doctorate` not mapped; trailing `"OBJECTIVE The objective"` wording in `fullDescription`; `appMode: null`
9. `rrf copy.pdf` — Missed `maxAge: 45` (`"upper age limit for applying is 45 years"`); `"Ph.\nD"` split; `appMode: null`
10. `sdaocsg.pdf` — `d.` split in 1 doc (`seeking the Awar` + `d. Note:`); stray `"Helpdesk"` doc item; `appMode: null` (`INVALID_CATEGORY` routing itself is honest)
11. `sppy.pdf` — `estimatedBenefit` split inside `"B.A., B.Com"`; 3 docs truncated (`cod`, `car`); `occupations: []`; `appMode: null`

### C. Requiring Correction (13 Records)
1. `atdap copy.pdf` — **Wrong official URLs** (`pgportal.gov.in` grievance portal + `/contact-us` on Offline scheme) + **5 truncated documents** (`Car`, `Photograp`, `Certificat`) + `"pw"` tag split from `PwD`
2. `inspire-ff.pdf` — **Leaked `Documents Required` text into `fullDescription`** (4,267 chars) + **lost 1st-installment documents** at `"Details of Professional Recognitions"` + **missed `maxAge: 32`** + **missed `Doctorate`**
3. `msme-stes.pdf` — **Lost 3 of 4 `requiredDocuments`** at `"Details of infrastructure"` + `department` swallowed `"during the years 2021-22"`
4. `pbanbocwwb copy.pdf` — **Leaked `Documents Required` into `fullDescription`** (`"of EPF, if anyProof of address..."`) + **lost ~70% of `requiredDocuments`** at `"Details of EPF"` + truncated `department`
5. `25-ciss copy.pdf` — **Self-contradictory `states: ["Lakshadweep"]` & `excludedStates: ["Lakshadweep"]`** + 1 truncated doc (`buildin`)
6. `thasp.pdf` — **Self-contradictory `states: ["Tripura"]` & `excludedStates: ["Tripura"]`** + missing `incomeBasis: "household"`
7. `cmaay.pdf` — **Over-restricted `casteCategories: ["ST"]`** on OR-eligible scheme (Non-APST & govt employees also eligible) + `"2."` trailing digit in `estimatedBenefit` + 2 truncated docs
8. `doits copy.pdf` — **Clipped acronym `"H.S.C."` to `"S.C."` in `estimatedBenefit`** + truncated doc (`Certificat`) + missed `Unemployed Youth`
9. `fssaiis.pdf` — **`education: ["Postgraduate"]` wrongly blocks eligible B.Tech/Bachelor pursuing students** + missed `Student` + 2 truncated docs (`Photograp`, `Resum`, `Institut`)
10. `pmksypdmc copy.pdf` — **Severed `requiredDocuments` at `"Bank Account Details"` (only 2 of 7 kept)** + missed `occupations: ["Farmer"]` (plural `"farmers"`) + missed `landOwnership.maxHectares: 5`
11. `pss copy.pdf` — **Corrupted `department` clause** (`"Department of Agriculture & Cooperation implements the PSS for procurement of oil seeds"`) + missed `occupations: ["Farmer"]` (plural `"Farmers"`)
12. `sssghid.pdf` — **Corrupted `department` clause** (`"...and eligible students can avail the stipend by contacting..."`) + missed `occupations: ["Student"]` + `appMode` inaccurate (`"Online"` when both online/offline apply)
13. `vetls.pdf` — **Severed `requiredDocuments` at `"Bank Details"` (only 2 of 6 kept)** + merged `"Driving License Bank"`

---

## 3. Field-Level Accuracy Assessment

| Field | Populated | Manual Audit Assessment Across 30 Records |
| --- | :---: | --- |
| **Scheme Name** | 30 / 30 | **30 / 30 accurate** to source MyScheme titles (preserves exact source spelling including typos like `Industrie-Training` and `Insuarance`). |
| **Department** | 30 / 30 | **25 / 30 clean**; 3 overran into full clauses (`msme-stes`, `pss`, `sssghid`), 1 truncated (`pbanbocwwb`), 1 generic state fallback (`doits`). |
| **Description** | 30 / 30 | **26 / 30 clean**; 2 leaked `Documents Required` text via false `Details` split (`inspire-ff`, `pbanbocwwb`), 2 kept stray `"Detailed "` prefix (`mkaps`, `sssghid`). |
| **Estimated Benefit** | 30 / 30 | **26 / 30 clean**; 4 formatting/slicing flaws (`doits` `H.S.C.` -> `S.C.`, `sppy` cut inside `B.A.`, `cmaay` trailing `2.`, `cvy-emps` qualitative lead). Zero invented benefits. |
| **Age Eligibility** | 6 / 10 | **6 / 6** extracted numeric bounds (`18-50`, `18-25`, `>=55`, `30-40`, `>=18`, `18-50`) matched source text accurately; **4 schemes with explicit age rules were missed** (`inspire-ff` 32yr, `rrf` 45yr, `mkaps` 60+, `jrfrafn` multi-tier 35/40/45). |
| **Income Eligibility** | 3 / 4 | All extracted numeric caps (`75,000`, `3,00,000`/`1,50,000` tiers, `1,50,000`) accurate; 1 missed `"family"` -> `incomeBasis: "household"` on `thasp.pdf`. |
| **Gender** | 29 / 30 | Accurate (`akpsy` `Male`/`Female`, `mas-glwb` `Female`); 0 false female restrictions from age-relaxation clauses. Conditional gender nuances preserved in `additionalConditions`. |
| **State Restrictions** | 28 / 30 | All `states` arrays match source, **but 2/30 (`25-ciss`, `thasp`) falsely placed the scheme's own state in `excludedStates`**, creating an impossible contradiction. |
| **Occupation** | 5 / 12 | Accurately mapped on 5 schemes; **7 missed** due to matching singular `"farmer"`/`"student"`/`"unemployed youth"` without plural `"farmers"`/`"students"`/`"youths"`. |
| **Caste / Category** | 2 / 4 | `lascscpt` (`SC`) and `grants-in-aid` (`SC`/`ST`) exact; 1 missed (`els` `"Backward Classes"` -> `OBC`), 1 over-restricted (`cmaay` `["ST"]` despite OR-branches). |
| **Education** | 1 / 7 | Weakest structured field: **4 missed `Doctorate` (`Ph.D.`)**, 1 missed `10th Pass`, 1 missed multi-tier `PG/PhD`, **1 critical over-restriction (`fssaiis` mapped B.Tech/Bachelor+PG to `Postgraduate`)**. |
| **Required Documents** | 11 / 30 | Zero invented docs, but **5 truncated mid-list** by `"Bank Details"` / `"Details of..."` section splits, and **9 suffered 1-character truncation** (`Car`, `Certificat`, `Photograp`) from `[a-h]\.` splitting. |
| **Application Info** | 30 / 30 (`status`) | `application.status = "Active"` valid for all 30; **`applicationMode` missed (`null`) on 18 / 24** docs with glued `OnlineStep` / `OfflineStep` / `OnlineOffline` headers. |
| **Official URLs** | 15 / 30 | Zero fabricated URLs (`15` absent stayed empty -> `needs_review`). Of 15 extracted: **14 belong to genuine portals**, **1 CRITICAL misclassification** (`atdap`: grievance + `/contact-us`), **1 glued traceability artifact** (`Englishfull169.pdfWho`), and **3 `http://` URLs** failing `seedSchemes.js` `https:` rule. |

---

## 4. Detailed Examples (Original Source Text vs. Extracted Values)

### Example 1 — False `Details` Heading Collision Severing Documents & Leaking into `fullDescription`
- **Source (`pbanbocwwb copy.txt`, lines 505–508):**
  ```text
  Documents RequiredDocuments required for registration:Passport size photographProof of ageIdentity proof i.e. Aadhaar CardDetails of EPF, if anyProof of address90 Days Work Duration Certificate issued by the competent authorityBank account details...Documents required for Pension Scheme:Registration ID Card...
  ```
- **Extracted (`sample_schemes.json` -> `Pension Benefit (ANBOCWWB)`):**
  - `requiredDocuments`: `["Documents required for registration:Passport size photograph", "Proof of age", "Identity proof i.e. Aadhaar Card"]` *(lost remaining 5 registration items + entire Pension Scheme document list)*
  - `description.fullDescription`: *"...upon attaining the age of 55 years. **of EPF, if anyProof of address90 Days Work Duration Cert...**"*
- **Root Cause:** `clean_text.py` treated `"Details"` inside `"Aadhaar CardDetails of EPF"` (and `"Bank Details"` / `"Bank Account Details"` in `vetls.pdf` & `pmksypdmc copy.pdf`, `"Details of infrastructure"` in `msme-stes.pdf`, `"Details of Professional Recognitions"` in `inspire-ff.pdf`) as the top-level `Details` section anchor, and `extract_scheme.py`'s `split_sections()` appended subsequent matches into `sections["details"]`.

### Example 2 — Single-Character Document Truncation
- **Source (`atdap copy.txt`, lines 215–217):**
  ```text
  Documents RequiredAadhaar Card.Ration Card.Residence-cum-nativity Certificate...Recent Passport-size Photograph.Bank Passbook.Caste Certificate.Disability Certificate / Medical Certificate.
  ```
- **Extracted (`sample_schemes.json` -> `Annual Tour to the Differently Abled Persons`):**
  ```json
  "requiredDocuments": [
    "Aadhaar Car",
    "Ration Car",
    "Residence-cum-nativity Certificate, Issued by the Competent Authority",
    "Recent Passport-size Photograp",
    "Bank Passbook",
    "Caste Certificat",
    "Disability Certificate / Medical Certificat",
    "Financial Assistance Identity Card"
  ]
  ```
- **Root Cause:** `re.sub(r"(?:^|\s|(?<=[a-zA-Z\)]))\s*(?=(?:\d{1,2}|[a-h])\.\s*[A-Z])", "\n", work)` in `extract_required_documents()` matched `d.`, `e.`, `h.` inside `"Card."`, `"Certificate."`, `"Photograph."` before the next capitalized document item.

### Example 3 — Non-Application Official URL Misclassification
- **Source (`atdap copy.txt`, lines 203 & 220–222):**
  ```text
  Application ProcessOfflineStep 1: ... visit (during office hours) the Office/ Sub-Office of the Department of Social Welfare...
  What platform can individuals use for grievance redressal? For grievance redressal, visit https://pgportal.gov.in/.
  Where can individuals find the contact information for inquiries? For inquiries, refer to the Contact Us section at https://socwelfare.py.gov.in/contact-us.
  ```
- **Extracted (`sample_schemes.json` -> `Annual Tour to the Differently Abled Persons`):**
  ```json
  "officialLinks": {
    "officialWebsite": "https://pgportal.gov.in/",
    "applicationPortal": "https://socwelfare.py.gov.in/contact-us"
  }
  ```
- **Root Cause:** `extract_urls()` grabbed the first FAQ URL (`pgportal.gov.in`, a central grievance redressal portal unrelated to scheme eligibility/info) as `officialWebsite` and assigned `/contact-us` as `applicationPortal` even though the scheme is strictly `Offline`.

### Example 4 — Clipped Educational Acronym Mistaken as Caste Category in `estimatedBenefit`
- **Source (`doits copy.txt`, lines 370–372):**
  ```text
  BenefitsThe pattern of assistance:For Trainees-Stipend(i) SSLC/ITI/H.S.C. – Rs.1,500 /- per month.(ii) Graduate in Arts and Science/ Diploma in Engineering or equivalent – Rs. 2,500 /- per month.
  ```
- **Extracted (`needs_review.json` -> `Development of Industrie-Training Scheme`):**
  ```text
  "estimatedBenefit": "S.C. – Rs.1,500 /- per month. | (ii) Graduate in Arts and Science/ Diploma in Engineering or equivalent – Rs. 2,500 /- per month."
  ```
- **Root Cause:** `_split_sentences()` broke on `H.` inside `H.S.C.` because multi-letter dotted abbreviations (`H.S.C.`, `Ph.D.`, `B.A.`, `U.T.`) were split at internal periods.

### Example 5 — Self-Contradictory `states` & `excludedStates`
- **Source (`thasp.txt`, line 668):**
  ```text
  Eligibility...Government employees are not eligible to apply for the Tripura Health Assurance Scheme for Poor (THASP).
  ```
- **Extracted (`needs_review.json` -> `Tripura Health Insuarance Scheme For Poor`):**
  ```json
  "states": ["Tripura"],
  "excludedStates": ["Tripura"]
  ```
- **Root Cause:** Exclusion parser matched `"not eligible"` + `"Tripura"` inside the scheme's own title/board name (same in `25-ciss copy.pdf`: `"Lakshadweep Development Cooperation"`).

### Example 6 — Eligibility Education Over-Restriction (`fssaiis.pdf`)
- **Source (`fssaiis.txt`, lines 586–591):**
  ```text
  EligibilityThe students pursuing a full-time Graduate/Post Graduate Degree/higher degree ... in any of the following:Post Graduate Degree/B.Tech/BE ...
  ```
- **Extracted (`needs_review.json` -> `Food Safety & Standards Authority Of India (FSSAI) Internship Scheme`):**
  ```json
  "education": ["Postgraduate"]
  ```
- **Impact:** In ClaimIt's [eligibility.service.js](file:///e:/ClaimIt%20AG/back/src/services/eligibility.service.js), `education` represents a **minimum** rank threshold — setting `["Postgraduate"]` rejects eligible 3rd/4th-year `B.Tech/BE` and `Undergraduate` students.

### Example 7 — Glued `.pdf` Text Loss Risk & Clean Hindi Preservation
- **Mojibake / Indian-language preservation check**: Across inspected Hindi/Cyrillic-corrupted files (`akpsy copy`, `25-ciss copy`, `mgy`, `icar-jrf-pgs`), all currency symbols (`₹`), quotes, and legitimate Unicode/Devanagari words were restored or preserved cleanly with **zero observed loss of scheme prose during navigation removal**, aside from the internal `Details` anchor collision and 1-char `[a-h]\.` document bug documented above.
- **Duplicate scheme candidates check**: All **30** batch PDFs represent distinct schemes (`0` exact or near-duplicate normalized scheme keys in the 30-file slice, matching `0` same-title duplicates observed across the 2,066 unique Phase 1 documents).

---

## 5. `sourceTraceability` Compatibility Check with Backend `Scheme.model.js`

Verified directly against [Scheme.model.js](file:///e:/ClaimIt%20AG/back/src/models/Scheme.model.js) and [seedSchemes.js](file:///e:/ClaimIt%20AG/back/src/scripts/seedSchemes.js) (no backend files modified):

1. **Mongoose Schema (`Scheme.model.js`)**:
   - Uses default `strict: true` and defines `sourceVerification`, **not** `sourceTraceability`.
   - Core schema field types/enums match all 13 records in `sample_schemes.json` (`name`, `estimatedBenefit`, `category`, `eligibility`, `requiredDocuments`, `application.status`, `description`, `department`, `officialLinks`, `tags`, `featured`, `sourceVerification`).
   - Passing `sample_schemes` items directly to `new Scheme(doc)` will silently drop `sourceTraceability` rather than storing it in MongoDB.
2. **Backend Seeder (`seedSchemes.js`) Incompatibility Findings**:
   - `seedSchemes.js` expects a top-level JSON array `[ ... ]`, whereas `sample_schemes.json` wraps records inside `{ generated_at, schema_target, note, count, schemes: [...] }`.
   - `seedSchemes.js` `validateRecord()` enforces `flattenLeafPaths(doc)` against `MODEL_PATHS` — **any record retaining `sourceTraceability` will be rejected** with `"field not in Scheme model: sourceTraceability..."`.
   - `seedSchemes.js` `isHttpsUrl()` rejects `http://` links; **3 of 13** `sample_schemes.json` records currently use `http://` URLs verbatim from PDFs (`http://labour.chd.gov.in/`, `http://www.online-inspire.gov.in`, `http://socialsecurity.mp.gov.in/`).
   - **Recommendation**: Keep `sourceTraceability` strictly in the pipeline outputs for audit/lineage, and build a dedicated future export/promotion step that strips `sourceTraceability` (saving a separate provenance manifest), unwraps `.schemes` into a normalized array, and verifies `https://` URLs after human review.

---

## 6. Prioritized Recommendations Before Scaling Beyond 30 Documents

### P0 — Critical Fixes (Must Fix Before Next Batch)
1. **Prevent mid-section `Details` / `Eligibility` / `Benefits` splits**: Require section headings to match ONLY in valid MyScheme structural order (`Details -> Benefits -> Eligibility -> [Exclusions] -> Application Process -> Documents Required -> Frequently Asked Questions -> Sources And References`), or never match `"Details of"`, `"Bank Details"`, `"Bank Account Details"` as the overview `Details` heading. This simultaneously eliminates all `fullDescription` leaks and all truncated `Documents Required` lists (`5/30` records).
2. **Fix the `[a-h]\.` document regex**: Remove `(?<=[a-zA-Z\)])` before `[a-h]\.` so letter-list items only split after whitespace or line-start (`(?:^|\s)`), stopping single-character truncation on `"Card."`, `"Certificate."`, `"Photograph."`, `"Child."`, `"Code."` (`9/30` records).
3. **Fix `excludedStates` self-contradiction & guard**: Never add a state to `excludedStates` if it only appears inside the scheme's own name/department/board or matches an already-identified `states` entry without explicit `"residents of <State> are excluded / except <State>"` syntax (`2/30` records), and add `CONTRADICTORY_STATE_EXCLUSION` to `validate_scheme.py`.
4. **Filter generic/non-application URLs in `extract_urls()`**: Explicitly denylist/demote `pgportal.gov.in`, `/contact-us`, grievance/helpline links, and `.gov.in/refund` portals (`bharatkosh.gov.in`) from `officialWebsite` / `applicationPortal`; and do **not** map a generic contact/grievance URL to `applicationPortal` for `Offline` schemes.
5. **Fix `H.S.C.`, `B.A.`, `Ph.D.`, `U.T.` dotted acronym splitting** in `_split_sentences()` so acronyms never fracture into `"S.C."`, `"D."`, or `"A.)"`.

### P1 — High-Value Eligibility & Metadata Improvements
6. **Fix `education` extraction**:
   - Support `"Ph.D."` / `"Doctoral"` / `"Doctorate"` mapping (`4` fellowships missed).
   - For `"Graduate / Post Graduate / B.Tech / BE"`, map to the **lowest** eligible level (`"Undergraduate"`), never `["Postgraduate"]` (`fssaiis.pdf` fix).
   - Do not map failing/current-enrollment students directly to higher completed credentials.
7. **Fix `age` extraction misses**: Stop skipping general `"upper age limit ... for General Category"` sentences when filtering relaxed SC/ST/Women clauses (`inspire-ff`), support `"is 60 years or more"` (`mkaps`), and preserve multi-track age limits (`rrf` 45yr, `jrfrafn` JRF/RA tiers).
8. **Support plural occupation nouns & `"OfflineOnline"` glued modes**: Add `farmers?`, `students?`, `(?:unemployed\s+)?youths?` in occupation rules, add `(?=\b(?:Online|Offline))` or prefix matching on `Application Process`, and tighten `extract_department()` clause terminators (`", and "` / `"during the years"` / `"implements the"`).
9. **Guard multi-branch OR caste rules** (`cmaay.pdf` APST vs Non-APST vs Govt Employees) so `ST` is not marked unconditionally mandatory when alternative eligibility paths exist.
10. **Separate `.pdf` extensions cleanly from glued words** (`Englishfull169.pdfWho` -> `Englishfull169.pdf`) in `clean_text.py`.
