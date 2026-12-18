# ClaimIt Phase 2.3 — Quality Audit & Three-Stage Comparison Report

**Audit Date:** 2026-12-17  
**Audited Batch:** Exact same 30-document `stratified_even` batch from `output/pdf_inventory.json`  
**Phase 2.3 Outputs:**
- `output/phase2_3/sample_schemes.json` (12 records)
- `output/phase2_3/needs_review.json` (18 records)
- `output/phase2_3/failed_records.json` (0 records)
- `output/phase2_3/extraction_report.json`
- `output/phase2_3/cleaned_text/*.cleaned.txt`

*(Original Phase 2 outputs under `output/`, Phase 2.2 outputs under `output/phase2_2/`, `extracted/`, `input/`, and the Node.js backend remain completely unmodified.)*

---

## 1. Phase 2.1 vs. Phase 2.2 vs. Phase 2.3 Comparison

| Metric | Phase 2.1 | Phase 2.2 | Phase 2.3 |
| --- | :---: | :---: | :---: |
| Documents selected / processed | 30 / 30 | 30 / 30 | **30 / 30** |
| Successfully structured (`sample_schemes.json`) | 13 | 12 | **12** |
| Requiring manual review (`needs_review.json`) | 17 | 18 | **18** (`16` `INVALID_OR_MISSING_URL` + `2` `INVALID_CATEGORY`) |
| Failed records | 0 | 0 | **0** |
| Duplicate candidates detected | 0 | 0 | **0** |
| **Manual audit — Reliable extraction** | **6 / 30** | **22 / 30** | **27 / 30** |
| **Manual audit — Partially correct** | **11 / 30** | **4 / 30** | **3 / 30** |
| **Manual audit — Requiring correction** | **13 / 30** | **4 / 30** | **0 / 30** |
| `applicationMode` populated | 6 / 30 | 30 / 30 | **30 / 30** |
| Extraction duration (seconds) | 0.484s | 0.393s | **0.386s** |

### Field Completeness (`extraction_report.json`)
| Field | Phase 2.1 | Phase 2.2 | Phase 2.3 |
| --- | :---: | :---: | :---: |
| Scheme name | 30 / 30 | 30 / 30 | **30 / 30** |
| Benefits | 30 / 30 | 30 / 30 | **30 / 30** |
| Eligibility info | 30 / 30 | 30 / 30 | **30 / 30** |
| Required documents | 30 / 30 | 30 / 30 | **30 / 30** |
| Department | 30 / 30 | 30 / 30 | **30 / 30** |
| Official URLs | 15 / 30 | 14 / 30 | **14 / 30** |

---

## 2. Verification of the Four Phase 2.3 Fixes Against Source Texts

| # | Issue & File | Before (Phase 2.2) | After (Phase 2.3) | Status |
| :---: | --- | --- | --- | :---: |
| 1 | Education false positive (`nassvsbsimwpscapsfsc.pdf`) | `education: ["Doctorate"]` (from `"PHD Chamber of Commerce and Industry"`) | `education: []` (while genuine `Ph.D.` in `bsrs`, `inspire-ff`, `jrfrafn`, `rrf`, `sjfs` stays `["Doctorate"]`; `inspire-ff` also protected from `Desirable` section's `"graduation or post-graduation"`) | **FIXED** |
| 2 | Postgraduate mapping (`sppy.pdf`, plus `jrfrafn.pdf`) | `sppy`: `["Undergraduate"]`; `jrfrafn`: `["Doctorate"]` | `sppy`: `["Undergraduate", "Postgraduate"]` (`"post-graduation"`); `jrfrafn`: `["Postgraduate", "Doctorate"]` (`"master’s degree"`) | **FIXED** |
| 3 | Department extraction (`pbanbocwwb copy.pdf`, plus `pmksypdmc`, `nassvsbsimwpscapsfsc`) | `pbanbocwwb`: `"Department of Labour"` | `pbanbocwwb`: `"Department of Labour, Employment & Training, Andaman & Nicobar Administration"`; `pmksypdmc`: `"Ministry of Agriculture & Farmers Welfare, Govt. of India"`; `nassvsbsimwpscapsfsc`: `"Department of Social Justice and Empowerment, Government of India"` | **FIXED** |
| 4 | Application mode (`sssghid.pdf`) | `applicationMode: "Online"` (heading only) | `applicationMode: "Both"` (recognizes `"obtained either online or offline"` & `"by either post or in person"`) | **FIXED** |

*(Automated diff across all remaining 24 files confirmed zero regressions across `bucket`, `department`, `education`, `applicationMode`, `estimatedBenefit`, and `requiredDocuments`.)*

---

## 3. Current Record-by-Record Status (Phase 2.3)

### Reliable Extraction (27 / 30)
- **`sample_schemes.json` (10 of 12):** `akpsy copy.pdf`, `fapsmcbocwwb copy.pdf`, `lascscpt.pdf`, `mas-glwb.pdf`, `mkaps.pdf`, `msme-stes.pdf`, `nassvsbsimwpscapsfsc.pdf`, `nsc-sl.pdf`, `pbanbocwwb copy.pdf`, `sjfs.pdf`
- **`needs_review.json` (17 of 18):** `25-ciss copy.pdf`, `atdap copy.pdf`, `bsrs.pdf`, `cmaay.pdf`, `doits copy.pdf`, `fssaiis.pdf`, `grants-in-aid-to-scst-patients.pdf`, `hsjps.pdf`, `jrfrafn.pdf`, `pmksypdmc copy.pdf`, `pss copy.pdf`, `rrf copy.pdf`, `sdaocsg.pdf`, `sppy.pdf`, `sssghid.pdf`, `thasp.pdf`, `vetls.pdf` *(honestly flagged solely due to `INVALID_OR_MISSING_URL` or `INVALID_CATEGORY`)*

### Partially Correct / Minor Residual Notes (3 / 30)
1. `cvy-emps.pdf` — `estimatedBenefit` leads with qualitative benefit headings before quantitative monetary caps (`₹1.00 lakh` / `₹1.50 lakh`); doc item #1 retains 3 concatenated unpunctuated items from source text.
2. `els copy.pdf` — `casteCategories: ["OBC"]` and `occupations: ["Student"]` are accurate; retains `"Business"` as an extra category alongside `"Education"` and `"Students"`.
3. `inspire-ff.pdf` — Base `maxAge: 32`, `education: ["Doctorate"]`, `status: "Closed"`, and `37` extracted documents are accurate; `officialWebsite` selects `http://www.online-inspire.gov.in` over `https://online-inspire.gov.in` because it appears earlier in source text.

---

## 4. Baseline Readiness for 100-Document Scaling
- All **13** unit & real-dataset integration tests in `tests/test_extraction_pipeline.py` pass (`0` failures).
- **0** critical errors and **0** failed records remain across the 30-document validation batch.
- Before seeding any extracted schemes to MongoDB in the future, retain `sourceTraceability` in a separate provenance manifest and confirm `https://` reachability for any `http://` source URLs (`fapsmcbocwwb copy`, `inspire-ff`, `mkaps`).
