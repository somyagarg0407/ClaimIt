# ClaimIt Phase 2.2 — Post-Fix Quality Audit & Before/After Comparison Report

**Audit Date:** 2026-12-17  
**Audited Batch:** Exact same 30-document `stratified_even` batch from `output/pdf_inventory.json`  
**Phase 2.2 Outputs:**
- `output/phase2_2/sample_schemes.json` (12 records)
- `output/phase2_2/needs_review.json` (18 records)
- `output/phase2_2/failed_records.json` (0 records)
- `output/phase2_2/extraction_report.json`
- `output/phase2_2/cleaned_text/*.cleaned.txt`

*(Original Phase 2 outputs under `output/`, original `output/cleaned_text/`, `extracted/`, `input/`, and the Node.js backend remain completely unmodified.)*

---

## 1. Before vs. After Comparison (Phase 2.1 vs. Phase 2.2)

| Metric | Phase 2.1 (Before) | Phase 2.2 (After) | Change & Assessment |
| --- | :---: | :---: | --- |
| Documents selected / processed | 30 / 30 | 30 / 30 | Same 30 files verified |
| Successfully structured (`sample_schemes.json`) | 13 | **12** | `-1`: `atdap copy.pdf` (Offline) moved cleanly to `needs_review.json` after blocking `pgportal.gov.in` & `/contact-us` |
| Requiring manual review (`needs_review.json`) | 17 | **18** | `16` `INVALID_OR_MISSING_URL` + `2` `INVALID_CATEGORY` |
| Failed records | 0 | **0** | Unchanged |
| **Reliable extraction (manual audit)** | **6 / 30** | **22 / 30** | **+16 records** became reliable |
| Partially correct extraction | 11 / 30 | **4 / 30** | `-7` resolved |
| Requiring correction | 13 / 30 | **4 / 30** | `-9` critical errors eliminated |
| Extraction duration | 0.484s | **0.393s** | Fast deterministic runtime |

### Field Completeness Comparison
| Field | Phase 2.1 | Phase 2.2 | Notes |
| --- | :---: | :---: | --- |
| Scheme name | 30 / 30 | **30 / 30** | 100% accurate to source titles |
| Benefits | 30 / 30 | **30 / 30** | `doits` `H.S.C.` preserved cleanly; `cmaay` trailing `2.` removed |
| Eligibility info | 30 / 30 | **30 / 30** | `minAge`/`maxAge`, `Doctorate`, `Farmers`, `Students`, `OR` branches added |
| Required documents | 30 / 30 | **30 / 30** | All 5 severed checklists restored; all 9 truncated words fixed |
| Department | 30 / 30 | **30 / 30** | Trailing verb/date clauses eliminated (`msme-stes`, `pss`, `sssghid`) |
| Application mode (`sourceTraceability.applicationMode`) | 6 / 24 explicit | **30 / 30** | Glued `OnlineStep` / `OfflineStep` / `OnlineOffline` handled -> `Online`/`Offline`/`Both` |
| Official URLs (`officialLinks`) | 15 / 30 | **14 / 30** | `pgportal.gov.in` & `/contact-us` filtered out of `officialLinks` into traceability |

---

## 2. Audit Bug Verification Matrix (All Identified Audit Targets)

| # | Audit Issue | Status | Verification Evidence on Reprocessed 30 Docs |
| :---: | --- | :---: | --- |
| 1 | False `Details` split (`Bank Details`, `Details of EPF`, etc.) | **FIXED** | `vetls` (2->5 docs), `pbanbocwwb` (3->13 docs, description leak gone), `pmksypdmc` (2->7 docs), `msme-stes` (1->3 docs), `inspire-ff` (no leaked docs in description, full 37 doc items preserved) |
| 2 | Word truncation in `requiredDocuments` (`Car`, `Certificat`, `Photograp`) | **FIXED** | **0 truncated words** across all 30 records (`Aadhaar Card`, `Caste Certificate`, `Recent Passport-size Photograph` intact in `atdap`, `akpsy`, `cmaay`, `doits`, `els`, `fssaiis`, `mkaps`, `sppy`, `sdaocsg`) |
| 3 | Contradictory `states` vs `excludedStates` + validator check | **FIXED** | `25-ciss` (`Lakshadweep`) and `thasp` (`Tripura`) now have `excludedStates = None`; `CONTRADICTORY_STATE_EXCLUSION` enforced in `validate_scheme.py` |
| 4 | Official URL classification (`pgportal` / `/contact-us` / offline) | **FIXED** | `atdap copy.pdf` classifies URLs under `contact_page` & `grievance_portal`, leaves `officialLinks={}`, routes honestly to `needs_review.json`; `bharatkosh.gov.in` isolated under `refund_payment` on `inspire-ff` |
| 5 | Dotted acronyms (`H.S.C.`, `Ph.D.`, `B.A.`, `U.T.`) | **FIXED** | `doits`: `"Stipend(i) SSLC/ITI/H.S.C. – Rs.1,500"` preserved; `Ph.D.` preserved across fellowships; `B.A., B.Com...` intact on `sppy` |
| 6 | Education mapping (`Ph.D.` -> `Doctorate`; `B.Tech/BE` not PG-only) | **FIXED** | `bsrs`, `inspire-ff`, `jrfrafn`, `rrf`, `sjfs` all extract `Doctorate`; `fssaiis` extracts `['Undergraduate', 'Postgraduate']`; `lascscpt` extracts `['10th Pass', '12th Pass']` |
| 7 | Age extraction (`60+`, `upper age limit 32/45`, multi-tier) | **FIXED** | `mkaps`: `minAge=60`; `inspire-ff`: `maxAge=32` (`42` Divyang relaxation excluded); `rrf`: `maxAge=45`; `jrfrafn`: multi-tier `35/40/45` preserved without collapse |
| 8 | Plural/singular occupations (`Farmers`, `Students`) | **FIXED** | `pmksypdmc` & `pss` now extract `['Farmer']`; `els`, `fssaiis`, `lascscpt`, `jrfrafn`, `sppy`, `sssghid` extract `['Student']` |
| 9 | Glued `Online` / `Offline` / `OnlineOffline` application modes | **FIXED** | **30 / 30** modes extracted (`Online`, `Offline`, `Both`), e.g. `pbanbocwwb`: `Both`, `pmksypdmc`: `Offline`, `vetls`: `Online` |
| 10 | `OR` eligibility conditions (`cmaay.pdf` not forced `ST`) | **FIXED** | `cmaay.pdf`: `casteCategories: []`, `orBranches` populated with 6 alternative tracks; `doits.pdf` captures 2 residence `orBranches` |
| 11 | Clean `department` extraction | **FIXED** | `msme-stes`: `"Department of Micro, Small and Medium Enterprises, Government of Tamil Nadu"`; `pss`: `"Department of Agriculture & Cooperation"`; `sssghid`: `"Department of Higher Education, Government of Nagaland"` |
| 12 | Glued `.pdfWho` extension cleanup | **FIXED** | `nassvsbsimwpscapsfsc.pdf`: `document_url` is cleanly `https://socialjustice.gov.in/writereaddata/UploadFile/Englishfull169.pdf` |
| 13 | Closed-scheme banner detection (`inspire-ff.pdf`) | **FIXED** | `application.status` now accurately reads `"Closed"` (previously `"Active"`) from `"Was this helpful?This scheme is closed"` |

---

## 3. Manual Assessment Breakdown Across Phase 2.2 Records

### Reliable Extraction (22 Records)
- **In `sample_schemes.json` (8 of 12):** `akpsy copy.pdf`, `fapsmcbocwwb copy.pdf`, `lascscpt.pdf`, `mas-glwb.pdf`, `mkaps.pdf`, `msme-stes.pdf`, `nsc-sl.pdf`, `sjfs.pdf`.
- **In `needs_review.json` (14 of 18):** `25-ciss copy.pdf`, `atdap copy.pdf`, `bsrs.pdf`, `cmaay.pdf`, `doits copy.pdf`, `fssaiis.pdf`, `grants-in-aid-to-scst-patients.pdf`, `hsjps.pdf`, `pmksypdmc copy.pdf`, `pss copy.pdf`, `rrf copy.pdf`, `sdaocsg.pdf`, `thasp.pdf`, `vetls.pdf` *(all core fields, docs, eligibility, mode, and honest URL/category flags are accurate)*.

### Partially Correct Extraction (4 Records)
1. `cvy-emps.pdf` — `estimatedBenefit` leads with qualitative benefit headings before the monetary caps (`₹1.00 lakh` / `₹1.50 lakh` appear later in `Benefits`); doc item #1 merges MSME Certificate / Coir Board Registration / IE Code (no spaces in raw source).
2. `els copy.pdf` — `casteCategories: ['OBC']` & `occupations: ['Student']` now accurate, though `"Business"` remains an extra tag alongside `"Education"` & `"Students"`.
3. `inspire-ff.pdf` — Base `maxAge: 32`, `Doctorate`, and `status: "Closed"` are now all accurate; minor note that `officialWebsite` picked `http://www.online-inspire.gov.in` before `https://online-inspire.gov.in` and `docs=37` includes post-selection & tenure-completion items under `Documents Required`.
4. `jrfrafn.pdf` — Multi-tier age rules preserved cleanly and `Doctorate` + `Student` mapped; minor miss on `Postgraduate` because source used curly apostrophe `master’s degree`.

### Remaining Records Requiring Correction (4 Records)
1. `nassvsbsimwpscapsfsc.pdf` — **False `education: ['Doctorate']`**: Nominating-agency text mentions `"PHD Chamber of Commerce and Industry"` (`PHD` without dots matched `\bph\.?\s*d\.?`).
2. `sppy.pdf` — `education: ['Undergraduate']` misses `'Postgraduate'` because eligibility phrases it as `"post-graduation"` rather than `"post-graduate"`.
3. `pbanbocwwb copy.pdf` — `department` captures shorthand `"Department of Labour"` rather than `"Department of Labour, Employment & Training, Andaman & Nicobar Administration"`.
4. `sssghid.pdf` — `applicationMode: "Online"` follows the MyScheme heading `OnlineApplication Process`, whereas step text specifies forms can be obtained online/offline and submitted in person or by post (`Both`).

---

## 4. `sourceTraceability` & Next-Step Readiness
- Every Phase 2.2 record retains `sourceTraceability` (`originalPdfFilename`, `relativePath`, `sha256Hash`, `extractedTextFilePath`, `cleanedTextFilePath`, `extractionTimestamp`, `extractionStatus`, `sourceSections`, `extractedUrls.classified`, `cleaningAudit`, `originalSchemeText`) strictly within pipeline outputs — ready for a future manifest/export step without modifying [Scheme.model.js](file:///e:/ClaimIt%20AG/back/src/models/Scheme.model.js).
- Note for future MongoDB seeding ([seedSchemes.js](file:///e:/ClaimIt%20AG/back/src/scripts/seedSchemes.js)): **3** structured records (`fapsmcbocwwb copy`, `inspire-ff`, `mkaps`) use `http://` links verbatim from PDFs; those should be verified for `https://` reachability during the human verification step prior to production seeding.
