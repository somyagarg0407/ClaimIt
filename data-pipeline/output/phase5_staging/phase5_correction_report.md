# ClaimIt — Phase 5: Scheme Correction & Staging Dataset Report

**Generated:** 2026-12-18  
**Staging Directory:** `data-pipeline/output/phase5_staging/`  
**Mode:** Strictly isolated staging work — zero modifications to MongoDB, backend/frontend code, Mongoose schemas, seed scripts, original PDFs, original extraction JSONs, or prior audit reports.

---

## 1. Executive Summary & Staging Counts

| Metric | Count | Notes |
|---|---:|---|
| **Total Selected Schemes (`selected_100_schemes.json`)** | **100** | Exactly 20 unique schemes in each of the 5 target buckets (`100` unique normalized names). |
| **Successfully Corrected Schemes (`correction_log.json`)** | **96** | `346` field-level corrections logged with original value, corrected value, reason, and evidence; `4` already-verified DB schemes (`A01`, `A02`, `A04`, `A05`) needed 0 field changes. |
| **Officially Verified (`OFFICIALLY_VERIFIED`)** | **33** | Verified against official `.gov.in` / `.nic.in` portals & guidelines (including `7` verified DB records + `6` verified DB baselines + `2` curated research + `18` PDF + official web verified schemes). Marked `verificationStatus: "verified"`. |
| **PDF-Supported (`PDF_SUPPORTED`)** | **54** | All fields and official URLs verified directly against original source PDFs; pass Mongoose validation cleanly; intentionally kept as `verificationStatus: "unverified"` pending live portal check (never auto-verified). |
| **Pending Verification (`PENDING_VERIFICATION`)** | **11** | Stored in `pending_verification.json`: `6` pass Mongoose schema but have unresolved external gaps (missing `requiredDocuments`, HTTPS check, or continuation check); `5` fail Mongoose/HTTPS URL validation because no official URL was fabricated. |
| **Needs Manual Review (`NEEDS_MANUAL_REVIEW`)** | **2** | Stored in `pending_verification.json`: `E03` (`gpmsup.pdf` odd source clause) and `E12` (`vssy.pdf` 1-yr wording contradiction) require human legal/policy confirmation. |
| **Rejected / Excluded (`excluded_schemes.json`)** | **19** | Duplicates, closed schemes, concluded/superseded schemes, synthetic placeholders, and internal-conflict exclusions. |
| **Mongoose + `seedSchemes.js` Compatibility** | **95 / 100** | `33/33` `OFFICIALLY_VERIFIED`, `54/54` `PDF_SUPPORTED`, `6/11` `PENDING_VERIFICATION`, `2/2` `NEEDS_MANUAL_REVIEW` pass `new Scheme(doc).validate()` and `validateRecord()`. |

---

## 2. Category-Wise Final Counts

| Target Bucket | Selected | `OFFICIALLY_VERIFIED` | `PDF_SUPPORTED` | `PENDING_VERIFICATION` | `NEEDS_MANUAL_REVIEW` | Mongoose Pass |
|---|---:|---:|---:|---:|---:|---:|
| **Education & Scholarships (`E01`–`E20`)** | **20** | 1 | 16 | 1 (`E02`) | 2 (`E03`, `E12`) | **19 / 20** (`E02` `http://`) |
| **Health & Healthcare (`H01`–`H20`)** | **20** | 8 | 3 | 9 (`H06`–`H08`, `H10`–`H12`, `H14`, `H16`, `H17`) | 0 | **16 / 20** (`H08`, `H10`, `H14`, `H16` no URL) |
| **Agriculture & Farmers Welfare (`A01`–`A20`)** | **20** | 10 | 9 | 1 (`A09`) | 0 | **20 / 20** |
| **Entrepreneurship & MSME (`M01`–`M20`)** | **20** | 9 | 11 | 0 | 0 | **20 / 20** |
| **Social Welfare & Other Benefits (`S01`–`S20`)** | **20** | 5 | 15 | 0 | 0 | **20 / 20** |
| **Total** | **100** | **33** | **54** | **11** | **2** | **95 / 100** |

---

## 3. Transparent Candidate Replacements & Excluded Schemes (`19` Excluded)

During Step 1 and Step 3 official-source verification, **5** schemes from the initial candidate plan were found to be **concluded, closed, or superseded** and were **excluded with evidence** in `excluded_schemes.json` and replaced by clean backups from `100_scheme_selection_plan.md`:

1. **`A14` APEDA Financial Assistance Scheme (`2021-22 to 2025-26`)** (`financial-assistance-scheme copy.pdf`) → **Excluded (`CONCLUDED / SUPERSEDED`)**: `apeda.gov.in` confirmed the 15th Finance Commission cycle concluded and transitioned to *Bharat Krishi Niryat Yojana (2026–27 to 2030–31)*. **Replaced by `Agri-Clinics And Agri-Business Centres Scheme (AC&ABC)` (`acandabc copy.pdf`)** — officially verified (`https://www.agriclinics.net`, `https://acabcmis.gov.in`).
2. **`A09` Godhan Nyay Yojana** (`gny.pdf`) → **Excluded (`PHASED_DOWN / RESTRUCTURED`)**: Official status checks confirmed active statewide ₹2/kg dung procurement was phased down / restructured toward *Gaudham Yojana*. **Replaced by `Krishi Unnati Yojana - MOVCDNER` (`kuy-movcdner(1).pdf`)** — `PENDING_VERIFICATION` (`nconf.gov.in` / `jaivikkheti.in` verified; confirm active FY 2026–27 funding post-12th Plan).
3. **`H17` Tripura Health Assurance Scheme for Poor (THASP)** (`thasp.pdf`) → **Excluded (`SUPERSEDED`)**: Superseded in Tripura by *Chief Minister's Jan Arogya Yojana (CM-JAY)* & *AB-PMJAY*. **Replaced by `Janani Suraksha Yojana (JSY)` (`schemes.review.json #14`)** — `PENDING_VERIFICATION` (NHM LPS/HPS cash rates verified; `requiredDocuments` checklist pending).
4. **`M03` Scheme For Waiver Of Loans To Handloom And Powerloom Sector** (`swlhps.pdf`) → **Excluded (`CLOSED_ONE_TIME_WAIVER`)**: One-time debt waiver for loans outstanding as of March 31, 2014 is closed. **Replaced by `SERB-Technology Translation Award` (`serb-tetra.pdf`)** — `PDF_SUPPORTED` (`https://www.serbonline.in`).
5. **`M04` YSR Nethanna Nestham** (`ysrnn.pdf`) → **Excluded (`SUPERSEDED / REBRANDED`)**: Rebranded and replaced in July/August 2026 by *Nethanna Sevalo* (`₹25,000/yr`). **Replaced by `Special Credit Linked Capital Subsidy Scheme (SCLCSS) for SC/ST` (`sclcss.pdf`)** — `OFFICIALLY_VERIFIED` (`https://sclcss.msme.gov.in`, `https://www.scsthub.in`).

Other **14** excluded items in `excluded_schemes.json`: `PMAY` (DB #4), `PMAY-U` (P41 #66), `National Scholarship Scheme` (DB #11), `PM Ujjwala Yojana` (DB #3), `Skill India Mission` (DB #5, backup), `AB-PMJAY` / `SSY` / `APY` (`schemes.review.json` duplicates), `PMKSY-PDMC` (`phase2_3` duplicate), `PM-YASASVI Post-Matric` (P41 #65, overlaps `schemes.review.json`), `AASRA` (closed in PDF), `MABAY` (closed in PDF), `NAIS` (discontinued/replaced by PMFBY), and `ma.pdf`/`bsy.pdf`/`ss-a.pdf` (internal PDF conflicts).

---

## 4. Officially Verified Schemes (`33`)

- **Existing DB Researched (`5`):** `A01` PM-KISAN, `A02` PMKSY-PDMC, `A03` KCC (department refined), `A04` Cluster Mei Bagwani, `A05` Kisan Parivahan (Gujarat).
- **Existing DB Enriched & Verified (`8`):**
  - `H01` Ayushman Bharat (PM-JAY) — removed synthetic ₹2.5L cap; added SECC + 70+ universal *Ayushman Vay Vandana* cover (`pmjay.gov.in`, `beneficiary.nha.gov.in`).
  - `M01` PM Mudra Yojana — updated to Tarun Plus ₹20L limit effective Oct 24, 2024 (`mudra.org.in`, `jansamarth.in`).
  - `M02` PM SVANidhi — updated to restructured extension through March 31, 2030, ₹15k/₹25k/₹50k tranches & RuPay card (`pmsvanidhi.mohua.gov.in`).
  - `S01` e-Shram — added EPFO/ESIC/taxpayer exclusions & `eshram.gov.in`.
  - `S02` Sukanya Samriddhi Yojana — verified 8.2% p.a. & ₹250–₹1.5L limits (`nsiindia.gov.in`).
  - `S03` Atal Pension Yojana — added PFRDA Oct 1, 2022 income-taxpayer exclusion (`jansuraksha.gov.in`, `npscra.nsdl.co.in`).
  - `S04` PMAY-U 2.0 — populated 7-item `requiredDocuments` from MoHUA (`pmay-urban.gov.in`).
  - `S05` Sambal 2.0 — added verified 18–60 registration age bounds (`sambal.mp.gov.in`).
- **Curated Research (`2`):** `H05` PMMVY 2.0 (`excludedStates` preserved), `M07` PM Vishwakarma (added `Ministry of Micro, Small and Medium Enterprises`).
- **PDF + Official Portal Verified (`18`):** `E15` KALIA / Krishi Vidya Nidhi (`scholarship.odisha.gov.in`), `H09` Thalolam (`socialsecuritymission.kerala.gov.in`), `H13` PBBY (`mea.gov.in` / `emigrate.gov.in`), `H15` Delhi Arogya Kosh (`health.delhi.gov.in`), `H18` CMCHIS TN (`cmchistn.com`, ₹5L/yr), `H19` CMFDS Assam (`nhm.assam.gov.in`), `H20` MJPJAY (`jeevandayee.gov.in`), `A13` e-NAM (`enam.gov.in`), `A14` AC&ABC (`agriclinics.net` / `acabcmis.gov.in`), `A16` Puducherry Pumpsets (`agri.py.gov.in`), `A17` NBHM (`nbb.gov.in` / `madhukranti.in`), `A20` Soil Health Card (`soilhealth.dac.gov.in`), `M04` SCLCSS (`sclcss.msme.gov.in` / `scsthub.in`), `M06` TTDF (`usof.gov.in`), `M08` Hathkargha Samvardhan Sahayata (`handlooms.nic.in` / `myhandlooms.gov.in`), `M10` NSKFDC Pay & Use Community Toilets (`nskfdc.nic.in`), `M14` NSKFDC Swachhta Udyami Yojana (`nskfdc.nic.in`), `M20` Weaver MUDRA (`myhandlooms.gov.in` / `jansamarth.in`).

---

## 5. Pending Verification (`11`) & Needs Manual Review (`2`)

All **13** records below are preserved in `pending_verification.json` without inventing missing values:

- **`PENDING_VERIFICATION` (`11`):**
  1. `E02` AICTE-ISTE (`iirps copy.pdf`): `applicationPortal` uses `http://portal.aicte-india.org/...` (fails `seedSchemes.js` strict `https:` rule).
  2. `H06` Nikshay Poshan Yojana: ₹1,000/mo & `nikshay.in` verified, but `requiredDocuments` is `[]` (verify patient doc checklist live).
  3. `H07` Mukhyamantri Mahila Poshan Yojana (`mmpyu.pdf`): `wecduk.in` confirmed; verify direct scheme guideline PDF.
  4. `H08` Mamta Taruni Abhiyan (`mta.pdf`): **No dedicated Gujarat Health/NHM URL** (`officialLinks: {}` — fails Mongoose `required: true`); also confirm ₹6k FAQ cash overlap with JSY/PMMVY.
  5. `H10` Free Medical Card for Media Persons (`fmcmp.pdf`): **No dedicated `.py.gov.in` URL** (`officialLinks: {}` — fails Mongoose `required: true`).
  6. `H11` Goa Spectacles Assistance (`sgfaiweps.pdf`): Linked `https://goa.gov.in`, confirm direct Goa LWB form sub-URL.
  7. `H12` Rehabilitation Treatment For The Disabled (`rtfd copy.pdf`): Linked `https://megsocialwelfare.gov.in`, confirm direct scheme guideline URL & marriage/equipment limits.
  8. `H14` CM Free Cancer Chemotherapy Scheme (`cmfccs.pdf`): **No dedicated `.arunachalpradesh.gov.in` URL** (`officialLinks: {}` — fails Mongoose `required: true`); confirm APST non-employee eligibility.
  9. `H16` Financial Grants to SC/ST Cancer Patients (`grants-in-aid-to-scst-patients.pdf`): **No dedicated Assam Directorate URL** (`officialLinks: {}` — fails Mongoose `required: true`).
  10. `H17` Janani Suraksha Yojana (JSY): NHM rates & `nhm.gov.in` verified, but `requiredDocuments` is `[]` (extract live doc checklist).
  11. `A09` KUY-MOVCDNER (`kuy-movcdner(1).pdf`): Linked `nconf.gov.in` / `jaivikkheti.in`; confirm active FY 2026–27 funding phase post-12th Plan.
- **`NEEDS_MANUAL_REVIEW` (`2`):**
  1. `E03` General Pre Matric Scholarship-UP (`gpmsup.pdf`): Source PDF contains anomalous `"traditionally considered untouchable"` clause; confirm against UP Social Welfare official GO.
  2. `E12` Vishesh Shiksha Sahaayata Yojana (`vssy.pdf`): Source PDF contradicts itself (`"after one year"` vs `"with in one year"` of registration); confirm against Chhattisgarh BOCWWB rules.

---

## 6. Mongoose Schema Compatibility & Safe Import Strategy

### 6.1 Validation Results (`Scheme.model.js` & `seedSchemes.js`)
- Running `validateRecord()` (which invokes `new Scheme(doc).validate()`, checks `MODEL_PATHS`, rejects `null`s, and enforces `https:` URLs) across all **100** `mongooseRecord` objects in `selected_100_schemes.json`:
  - **95 / 100 PASSED** with **0** schema errors, **0** `null` values, **0** non-canonical categories, and **100 / 100** unique normalized scheme names.
  - **5 / 100 FAILED** (all 5 are in `PENDING_VERIFICATION`): `H08`, `H10`, `H14`, `H16` (empty `officialLinks` because no official URLs were fabricated) and `E02` (`http://portal.aicte-india.org/...` fails `isHttpsUrl()`).
  - **87 / 87** (`100%`) of `OFFICIALLY_VERIFIED` (`33`) + `PDF_SUPPORTED` (`54`) records are **100% Mongoose-compatible right now**.

### 6.2 Remaining Gaps Against the 100-Scheme Target
- **87 schemes** (`33 OFFICIALLY_VERIFIED` + `54 PDF_SUPPORTED`) are clean, complete, and Mongoose-ready today (`87` of `100`).
- **8 schemes** (`6 PENDING_VERIFICATION` + `2 NEEDS_MANUAL_REVIEW`) pass Mongoose validation right now, leaving **only 5 schemes** (`E02`, `H08`, `H10`, `H14`, `H16`) blocked on Mongoose/HTTPS URLs.
- To reach **100 / 100** fully verified and Mongoose-passing schemes without lowering standards:
  1. Resolve the 4 missing state Health URLs (`H08`, `H10`, `H14`, `H16`) — or swap any unresolvable state PDF with an active official-URL Health scheme (e.g., `AB-PMJAY` senior 70+ is already inside `H01`; check state health portals directly for Gujarat NHM, Puducherry DIP, Arunachal HFW, and Assam Welfare).
  2. Confirm HTTPS support on `portal.aicte-india.org` for `E02` (or use `https://www.isteonline.in` as `applicationPortal`).
  3. Extract official `requiredDocuments` for `H06` (NPY) and `H17` (JSY), and resolve `E03` / `E12` manual review items.

### 6.3 Recommended Safe MongoDB Import Strategy (For Future Execution)
1. **Do NOT overwrite existing `_id`s:** Preserve existing `_id`s of the `13` retained MongoDB schemes (`Claims` and `SavedSchemes` reference those `_id`s); update those `13` documents in-place via `updateOne` on `_id` (using `schemes.normalized.json` / non-destructive field updates).
2. **Import Staging Clean Subset First (`87` schemes = `74` net-new + `13` existing updates):**
   - Filter `selected_100_schemes.json` to `phase5Status in ["OFFICIALLY_VERIFIED", "PDF_SUPPORTED"]`.
   - Note that `PDF_SUPPORTED` schemes carry `sourceVerification.verificationStatus: "unverified"` — they will appear immediately on `/discover` (`GET /api/schemes`), while AI personalized discovery (`ai.schemeDiscovery.service.js`) will continue to surface only the `"verified"` subset (`33` initially, expanding as the `54` `PDF_SUPPORTED` records are live-verified).
3. **Dry-Run & Throwaway DB Gate:** Validate the staged import script against a throwaway local DB (`claimit_seed_test`) and run `--dry-run` against the target DB before executing writes.
4. **Retire/Clean the 4 Excluded DB Schemes Separately:** Mark `DB #3` (PMUY), `DB #4` (PMAY 1.0), and `DB #11` (National Scholarship Scheme) appropriately (or replace `PMAY 1.0` references cleanly) after checking whether any `Claims`/`SavedSchemes` reference them.

---

## 7. Staging Files Produced (`data-pipeline/output/phase5_staging/`)

1. `selected_100_schemes.json` — All 100 selected & corrected records (`mongooseRecord` + `stagingMetadata`).
2. `pending_verification.json` — 13 schemes (`11 PENDING_VERIFICATION` + `2 NEEDS_MANUAL_REVIEW`).
3. `excluded_schemes.json` — 19 excluded duplicates, closed, concluded, or conflicted records.
4. `source_evidence.json` — Full PDF traceability, page references, and official URLs consulted.
5. `correction_log.json` — All 346 tracked field-level edits across 96 modified schemes.
6. `phase5_correction_report.md` — This validation & readiness report.
