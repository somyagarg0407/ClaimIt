# ClaimIt — 100 Quality Schemes Selection & Correction Plan

**Plan Date:** 2026-12-17  
**Goal:** Curate **100 unique, high-quality government schemes** (20 per bucket across 5 target buckets) for the ClaimIt professor demonstration, backed by primary PDF evidence and strict verification rules.  
**Scope & Mode:** Strictly **planning and audit only** — no JSON outputs, source files, Mongoose schemas, code, `quality_audit_report.md`, or MongoDB records were modified.

---

## 1. Current Database & Dataset Quality Assessment

### 1.1 Existing 17 MongoDB Schemes (`test.schemes` Read-Only Audit)

Of the **17** existing schemes in MongoDB (`11` baseline + `6` net-new researched schemes), **none should be treated as automatically accurate without addressing verification and data gaps**:

| # | DB Scheme Name (`_id`) | Source | `verificationStatus` | Key Findings, Gaps & Recommended Action |
|---:|---|---|---|---|
| 1 | **PM Kisan Samman Nidhi** (`...2764`) | Baseline + Normalized | `verified` | Clean & demo-ready. Benefits, landholding rules, and `pmkisan.gov.in` verified via `myScheme`. **Keep (Agriculture #1).** |
| 2 | **e-Shram** (`...2796`) | Baseline | *None (null)* | `sourceVerification` missing (excluded from AI Discovery); `officialWebsite` is generic `myscheme.gov.in` (portal is `eshram.gov.in`). **Keep after verification (Social #1).** |
| 3 | **PM Ujjwala Yojana** (`...2782`) | Baseline | *None (null)* | **Expired `endDate` (`2026-08-31`)** while `status: "Active"`; synthetic `maxAnnualIncome: 200000` (actual PMUY uses SECC/BPL/SC/ST/AAY categories); generic `myscheme.gov.in`; weak `"Healthcare"` fit. **Exclude from primary 100; remediate in DB separately.** |
| 4 | **Pradhan Mantri Awas Yojana (PMAY)** (`...276e`) | Baseline | *None (null)* | **Superseded / Duplicate** of DB #16 (`PMAY-U 2.0`), which notes PMAY-U 1.0 completion period ended Sept 2026; unverified; `maxAnnualIncome: 1800000` outdated. **Exclude from primary 100.** |
| 5 | **Skill India Mission** (`...2791`) | Baseline | *None (null)* | `status: "Upcoming"` despite `startDate: 2026-09-01` already passed; umbrella mission name pointing to `pmkvyofficial.org`; unverified. **Move to Education Backup.** |
| 6 | **Pradhan Mantri Mudra Yojana** (`...278c`) | Baseline | *None (null)* | Core ₹20L Shishu/Kishor/Tarun info sound, but `sourceVerification` missing and `officialWebsite` is generic `myscheme.gov.in`. **Keep after verification (MSME #1).** |
| 7 | **PM SVANidhi** (`...2787`) | Baseline | *None (null)* | `sourceVerification` missing; generic `myscheme.gov.in`; confirm current ₹10k/₹20k/₹50k tranches & end date (`2027-03-31`) on `pmsvanidhi.mohua.gov.in`. **Keep after verification (MSME #2).** |
| 8 | **Sukanya Samriddhi Yojana** (`...2773`) | Baseline | *None (null)* | `minAge: 0, maxAge: 10`, `Female`, `nsiindia.gov.in` accurate, but `sourceVerification` missing & benefit lacks current interest rate. **Keep after verification (Social #2).** |
| 9 | **Atal Pension Yojana** (`...277d`) | Baseline | *None (null)* | `minAge: 18, maxAge: 40`, ₹1k–₹5k pension, `npscra.nsdl.co.in` accurate, but `sourceVerification` missing & `officialWebsite` is generic `myscheme.gov.in`. **Keep after verification (Social #3).** |
| 10 | **Ayushman Bharat (PM-JAY)** (`...2769`) | Baseline | *None (null)* | `sourceVerification` missing; **`maxAnnualIncome: 250000` is synthetic/inaccurate** (PM-JAY uses SECC 2011 deprivation/occupational criteria + 70+ universal senior cover); generic `officialWebsite`. **Keep after fixing eligibility & verifying (Health #1).** |
| 11 | **National Scholarship Scheme** (`...2778`) | Baseline | *None (null)* | **Expired `endDate` (`2026-11-30`)**, `status: "Upcoming"`, generic umbrella placeholder name (not a real single scheme), synthetic `5–35` age & `₹8L` income, unverified. **Exclude from primary 100.** |
| 12 | **PMKSY: Per Drop More Crop** (`...684c`) | Normalized | `verified` | Clean eligibility & 5-ha ceiling; `auditNotes` flags missing exact subsidy % tier (`55%/45%`) & uses `myscheme` URL. **Keep (Agriculture #2).** |
| 13 | **Kisan Credit Card (KCC)** (`...684d`) | Normalized | `verified` | Clean eligibility & 3–4 day processing; `auditNotes` flags confirming nodal ministry string (`Ministry of Agriculture / DFS`) & interest subvention rate. **Keep (Agriculture #3).** |
| 14 | **Cluster Mei Bagwani Ki Yojana** (`...684e`) | Normalized | `verified` | Clean crop subsidies & 0.25–10 acre bounds; `officialLinks` uses `myscheme` URL rather than direct Bihar horticulture DBT link. **Keep (Agriculture #4).** |
| 15 | **Kisan Parivahan Yojana (Gujarat)** (`...684f`) | Normalized | `verified` | Cleanest researched scheme (`ikhedut.gujarat.gov.in`, 35%/25% rates verified). **Keep (Agriculture #5).** |
| 16 | **PMAY - Urban 2.0 (PMAY-U 2.0)** (`...6850`) | Normalized | `verified` | Verified tiers (EWS/LIG/MIG ≤₹9L) & live portals, but **`requiredDocuments` is `[]` (0 items)**. **Keep after adding documents (Social #4).** |
| 17 | **Mukhyamantri Jankalyan (Sambal 2.0)** (`...6851`) | Normalized | `verified` | Verified MP CM Helpline benefits & portal; `auditNotes` flags confirming registration age bounds (`18–60`) on `sambal.mp.gov.in`. **Keep (Social #5).** |

**Summary of Existing DB:** `7` verified (`1` missing docs), `10` unflagged/unverified (`2` expired windows, `1` superseded duplicate `PMAY`, `1` generic umbrella `National Scholarship Scheme`, `1` umbrella `Skill India Mission`, `9` generic `myscheme.gov.in` placeholders). **13** DB schemes are retained in the 100-scheme primary list (with targeted verification/fixes on the 6 baseline schemes retained).

---

### 1.2 Phase 4.1 Structured (`98`) & `needs_review.json` (`202`) Assessment

- **Phase 4.1 `sample_schemes.json` (`98` records):**
  - `5 RELIABLE`, `36 PARTIAL`, `56 NEEDS_CORRECTION`, `1 DUPLICATE` (`#66 PMAY-U`).
  - **0 / 98** pass `seedSchemes.js` `validateRecord()` as-is due to `sourceTraceability`, `null` frequencies in `84` records, `http://` URLs in `8` records, and `verificationStatus` (`92` `"unverified"`, `6` `"needs_review"`).
- **Phase 4.1 `needs_review.json` (`202` records) Error Breakdown:**

| Rejection / Blocker Pattern | Count | Recoverability Assessment |
|---|---:|---|
| **`INVALID_OR_MISSING_URL` only** | **163** | PDF lacks raw URLs (static `myScheme` printouts). Core scheme fields are extracted, though PDF audits show several also have truncation/eligibility bugs; **all 163 require external official-source URL verification** before MongoDB import (`Scheme.model.js` requires `officialWebsite` + `applicationPortal`). |
| **`INVALID_CATEGORY` only** | **7** | **Already have URLs in `officialLinks`**, only missing ClaimIt's 11-bucket category mapping (`fadcs copy.pdf`, `malmtc.pdf`, `msps.pdf`, `msvy.pdf`, `nfbs.pdf`, `ssfpms.pdf`, `vps.pdf`). Easily recoverable once category + PDF field fixes are applied. |
| **`INVALID_OR_MISSING_URL` + `INVALID_CATEGORY`** | **29** | Require both category assignment and external official URL verification. |
| **Other validation errors (`MISSING_REQUIRED_DOCUMENTS`, `MISSING_BENEFIT`)** | **3** | `icar-pmsssstc.pdf` (no docs + no URL), `tps-hgv.pdf` (no docs + no URL), `nsat.pdf` (no benefits + no URL) — require substantial manual research; **not selected**. |

- **Additional Pools Used to Balance Health, Agriculture & MSME:**
  - `phase2_3` (`12` structured + `18` review) + `phase3_1` (`35` structured + `65` review) = `130` additional unique PDFs.
  - `back/src/data/schemes.review.json` (`21` curated schemes) — provides `PMMVY 2.0` (`verified`), `PM Vishwakarma Yojana` (`verified`), `Nikshay Poshan Yojana (NPY)` (`incomplete`), and backup `PMAY-G` / `Janani Suraksha Yojana`.

---

## 2. Cross-Batch Deduplication & Excluded Schemes

All candidates were checked across DB (`17`), `schemes.review.json` (`21`), `phase4_1` (`300`), `phase3_1` (`100`), and `phase2_3` (`30`) using normalized names, acronyms, and semantic comparison:

| Scheme | Source | Overlap / Issue | Action |
|---|---|---|---|
| `Pradhan Mantri Awas Yojana (PMAY)` | DB #4 (`schemes.baseline.json`) | Superseded by DB #16 (`PMAY-U 2.0`) | **Excluded** |
| `Pradhan Mantri Awas Yojana - Urban` | Phase 4.1 `#66` (`pmay-u copy.pdf`) | Duplicates DB #4 & superseded by DB #16 (`PMAY-U 2.0`) | **Excluded (`DUPLICATE`)** |
| `Ayushman Bharat - PMJAY` | `schemes.review.json` #12 | Duplicates DB #10 (`Ayushman Bharat (PM-JAY)`) | **Excluded** (use review notes to fix DB #10) |
| `Sukanya Samriddhi Yojana (SSY)` | `schemes.review.json` #11 | Duplicates DB #8 | **Excluded** |
| `Atal Pension Yojana (APY)` | `schemes.review.json` #19 | Duplicates DB #9 | **Excluded** |
| `PMKSY: Per Drop More Crop` | `phase2_3` `needs_review` (`pmksypdmc copy.pdf`) | Duplicates DB #12 | **Excluded** |
| `PM-YASASVI: Post-Matric Scholarship (OBC/EBC/DNT)` | Phase 4.1 `#65` (`pm-yasasvipmsobcebcdnts copy.pdf`) | Same scheme as `schemes.review.json` #7 (`postmsobcandebc`) | **Excluded from primary 100** (keep out to prevent double-import) |
| `AASRA Scheme` | Phase 4.1 `#2` (`aasra copy.pdf`) | PDF Page 1 explicitly states `"This scheme is closed"` | **Excluded (Closed)** |
| `Mukhyamantri Aawasiye Bhu-Adhikaar Yojana` | Phase 3.1 `#17` (`mabay.pdf`) | PDF Page 1 explicitly states `"This scheme is closed"` | **Excluded (Closed)** |
| `National Agriculture Insurance Scheme (NAIS)` | `schemes.review.json` #8 | Discontinued / replaced by PMFBY | **Excluded (Legacy/Discontinued)** |
| `National Scholarship Scheme` | DB #11 | Generic umbrella placeholder; expired `2026-11-30` | **Excluded** |
| `PM Ujjwala Yojana` | DB #3 | Expired `2026-08-31` & synthetic ₹2L income cap | **Excluded from primary 100** (remediate in DB separately) |
| `Mukhyamantri Amrutum` (`ma.pdf`), `Bal Sakha` (`bsy.pdf`), `Sneha Sparsha` (`ss-a.pdf`) | Phase 4.1 `needs_review` | Internal PDF contradictions / PM-JAY merger ambiguity | **Excluded from primary 100** |

*Verified distinct (NOT duplicates):* `Creative Art` (`#55`) vs `Centenarian` (`#56`); `PM-YASASVI Pre-Matric` (`#71`) vs `Post-Matric` (`#65`); `PMSS-RPF` (`#70`, Railways) vs `PMSS` (`schemes.review.json`, KSB Defence); `National Family Benefit Scheme` (`nfbs.pdf`) vs `NFBS - Sikkim` (`nfbs-sikkim(1).pdf`); `PMAY-U 2.0` (Urban) vs `PMAY-G` (Rural).

---

## 3. Candidate Counts & Target 100 Distribution

| Target Bucket | Target | Selected (Unique) | Backups | Source Mix (Selected) | External Official URL Verification Needed |
|---|---:|---:|---:|---|---:|
| **1. Education & Scholarships** | 20 | **20** | 6 | 17 Phase 4.1 Struct + 3 Phase 3.1 Struct | 0 missing URLs (verify live portals for 20) |
| **2. Health & Healthcare** | 20 | **20** | 6 | 1 DB + 2 P41-S + 1 P31-S + 2 `schemes.review` + 14 NR (`P41/P31/P23`) | **15** (14 NR + NPY) |
| **3. Agriculture & Farmers Welfare** | 20 | **20** | 6 | 5 DB + 7 P41-S + 2 P31-S + 6 P41-NR | **3** (`agfiscmpwa`, `nbhm`, `rkvyshfshc` lack URLs; 3 Goa Fisheries have `fisheries.goa.gov.in`) |
| **4. Entrepreneurship & MSME** | 20 | **20** | 6 | 2 DB + 10 P41-S + 5 P23/P31-S + 1 `schemes.review` + 2 P41-NR | **2** (`nhdpccwms` needs ministry URL; `hss` has PDF URL, needs portal URL) |
| **5. Social Welfare & Other Benefits** | 20 | **20** | 7 | 5 DB + 15 P41-S | 0 missing URLs (verify live portals & 5 DB baseline links) |
| **Total** | **100** | **100** | **31** | **13 DB + 51 P41-S + 11 P23/P31-S + 22 NR + 3 Review** | **20 missing URLs** (+ live confirmation across all 100) |

---

## 4. Selected 100 Schemes & Backup Candidates

*Legend — Status: `RELIABLE` / `PARTIAL` / `NEEDS_CORRECTION` / `DB_VERIFIED` / `DB_UNVERIFIED` / `CURATED_REVIEW`. Readiness: `Ready (strip trace)` = schema-ready after removing `sourceTraceability`; `Fixable (PDF)` = all corrections evidenced in PDF; `Needs Ext. URL` = missing official URL in PDF; `DB Fix` = update existing DB record.*

### 4.1 Bucket 1: Education & Scholarships (20 Selected + 6 Backups)

| ID | Scheme Name | Source / PDF | Quality | Verif. Status | Corrections Required | Official Source Avail. | Readiness | Priority |
|---:|---|---|---|---|---|---|---|---|
| E01 | Assam Abhinandan Education Loan Subsidy Scheme | P41-S `#1` (`aaelss copy.pdf`) | RELIABLE | `unverified` | Minor: `department` (Finance Dept), add `education`, 25% repayment condition, drop `Business` cat | Yes (`assam.gov.in/...`) | Ready (strip trace) | P1 |
| E02 | AICTE-ISTE Induction/Refresher Programme Scheme | P41-S `#36` (`iirps copy.pdf`) | RELIABLE | `unverified` | Fix `"RTGS/NEF"` typo; check/upgrade `http://` portal URL for `seedSchemes.js` | Yes (`http://portal.aicte-india.org/...`) | Ready (URL check) | P1 |
| E03 | General Pre Matric Scholarship-Uttar Pradesh | P31-S `#11` (`gpmsup.pdf`) | RELIABLE | `unverified` | Add `education` (Class 9–10), `Social Welfare Dept`; verify odd source clause externally | Yes (`scholarship.up.gov.in`) | Ready (strip trace) | P1 |
| E04 | Award For Meritorious Students Of Meghalaya (HSSLC Science) | P41-S `#4` (`amsmhsslc copy.pdf`) | PARTIAL | `unverified` | Add `casteCategories: ["ST"]`, `education` (Class 12 Science), DERT Shillong dept, `Education` cat | Yes (`scholarships.gov.in`) | Fixable (PDF) | P1 |
| E05 | Educational Assistance For Children Of Victims Of Crime | P41-S `#20` (`eacvc copy.pdf`) | PARTIAL | `unverified` | Expand `estimatedBenefit` (HS/Grad/PG tiers), add `Student`, `education`, `incomeBasis`, split FIR/Passbook | Yes (`suneethi.sjd.kerala.gov.in`) | Fixable (PDF) | P1 |
| E06 | Lakshadweep Scholarship Scheme | P41-S `#42` (`lkdss.pdf`) | PARTIAL | `unverified` | Fix `estimatedBenefit` truncation/lump-sum freq, add `education`, move `exclusions`, April window | Yes (`scholarships.gov.in`) | Fixable (PDF) | P1 |
| E07 | Laptop Purchase Assistance Scheme- GLWB | P41-S `#43` (`lpas-glwb.pdf`) | PARTIAL | `unverified` | Split `requiredDocuments[4]` (Aadhaar + 12th marksheet), add `education`, parent worker, drop `Business` | Yes (`sanman.gujarat.gov.in`) | Fixable (PDF) | P1 |
| E08 | PM's Scholarship Scheme for Railway Protection Force | P41-S `#70` (`pmssrpf copy.pdf`) | PARTIAL | `unverified` | Add `Postgraduate` (MBA/MCA) & `12th Pass`, clean `additionalConditions` & `requiredDocuments` headers | Yes (`scholarships.gov.in`) | Fixable (PDF) | P1 |
| E09 | Safai Karmakaar Ke Putr/Putri Hetu Vishesh Coaching Yojana | P41-S `#85` (`skhvc copy.pdf`) | PARTIAL | `unverified` | Add `education` (Class 10th+), 2-child cap in `additionalConditions`, move exclusion | Yes (`cglabour.nic.in`) | Fixable (PDF) | P1 |
| E10 | Savitribai Phule Scholarship For V.J.N.T. & S.B.C. Girls (5th–7th) | P41-S `#88` (`spsvsgs.pdf`) | PARTIAL | `unverified` | Add `VJNT`/`SBC`, `Student`, `Class 5–7`, remove `"NA"` exclusion, drop Step 1 fix | Yes (`mahadbt.maharashtra.gov.in`) | Fixable (PDF) | P1 |
| E11 | Tablet Assistance to SC Students of 12th Standard | P41-S `#91` (`tascs12s.pdf`) | PARTIAL | `unverified` | Split `requiredDocuments[4]` (Affidavit + 12th marksheet), add `education`, SC Welfare dept | Yes (`digitalgujarat.gov.in`) | Fixable (PDF) | P1 |
| E12 | Vishesh Shiksha Sahaayata Yojana | P41-S `#94` (`vssy.pdf`) | PARTIAL | `unverified` | Complete `estimatedBenefit` (Technical Ed Scheme), add `Student`, `Students` cat, strip doc Note | Yes (`cglabour.nic.in`) | Fixable (PDF) | P1 |
| E13 | West Bengal Student Credit Card Scheme | P41-S `#95` (`wbsccs.pdf`) | PARTIAL | `unverified` | Add `maxAge: 40`, `education`, fix `estimatedBenefit` & swapped `officialLinks`, drop `Business` | Yes (`wbscc.wb.gov.in`) | Fixable (PDF) | P1 |
| E14 | Dr. Panjabrao Deshmukh Hostel Maintenance Allowance | P31-S `#7` (`drpdhma copy.pdf`) | PARTIAL | `unverified` | Add ₹30k/₹20k tier in `estimatedBenefit`, add Diploma `education`, clean `.4/.5/.7` doc artifacts | Yes (`mahadbt.maharashtra.gov.in/...`) | Fixable (PDF) | P1 |
| E15 | KALIA Scholarship | P31-S `#14` (`kalias.pdf`) | PARTIAL | `unverified` | Add full tuition/hostel fee DBT to `estimatedBenefit`, add Diploma/ITI `education`, strip doc Notes | Yes (`scholarship.odisha.gov.in`) | Fixable + Ext. Status | P2 |
| E16 | Economic Help To Tribal Girls For Higher Education (11–12) | P41-S `#22` (`ehftg copy.pdf`) | NEEDS_CORR | `unverified` | Set `gender: ["Female"]`, `education` (11–12), move hostel/tax exclusions, add Bhamashah card | Yes (`sso.rajasthan.gov.in`) | Fixable (PDF) | P2 |
| E17 | Grant Of Retention Scholarship to SC Girl Students | P41-S `#30` (`grsscgs.pdf`) | NEEDS_CORR | `unverified` | Set `gender: ["Female"]`, `education` (Std I–V), restore Step 01 | Yes (`scholarships.gov.in`) | Fixable (PDF) | P2 |
| E18 | Junior Merit (Class - 11 To 12) | P41-S `#38` (`jms-11and12.pdf`) | NEEDS_CORR | `unverified` | Fix false `casteCategories` (include General/SEBC/EBC), add `education`, fix split docs | Yes (`scholarship.odisha.gov.in/...`) | Fixable (PDF) | P2 |
| E19 | PM-YASASVI: Pre-Matric Scholarship for OBC, EBC & DNT | P41-S `#71` (`pmyasasvipmsobcebcdnts copy.pdf`) | NEEDS_CORR | `unverified` | **Remove inclusion rule from `exclusions`**, add `OBC` (+ EBC/DNT note), `Class IX–X`, drop `Minorities` | Yes (`scholarships.gov.in`) | Fixable (PDF) | P2 |
| E20 | WISE Post-Doctoral Fellowship | P41-S `#96` (`wise-pdf.pdf`) | NEEDS_CORR | `unverified` | **Fix inverted `maxAge: 26` → `minAge: 27, maxAge: 60`**, fix `estimatedBenefit`, strip doc Note, add DST | Yes (`onlinewosa.gov.in`) | Fixable (PDF) | P2 |

**Education Backups (6):** (B-E1) `Skill India Mission` (`DB #5`), (B-E2) `Young Artists Scholarship` (`P41-S#7`, fix `18–25` age), (B-E3) `E-YUVA Fellows` (`P41-S#19`, add ₹7.5k/qtr + ₹2.5L), (B-E4) `Rajiv Gandhi Scholarship For Academic Excellence` (`P41-S#76`, add ₹50L tuition), (B-E5) `Women Scientist Scheme-B` (`P41-S#97`, fix false caste filter), (B-E6) `PM-USP CSIS` (`P31-S#27`, fix false `EWS` caste).

---

### 4.2 Bucket 2: Health & Healthcare (20 Selected + 6 Backups)

| ID | Scheme Name | Source / PDF | Quality | Verif. Status | Corrections Required | Official Source Avail. | Readiness | Priority |
|---:|---|---|---|---|---|---|---|---|
| H01 | Ayushman Bharat (PM-JAY) | `DB #10` | DB_UNVERIFIED | *Unflagged* | **Remove synthetic `maxAnnualIncome: 250000`**; add SECC/70+ rules, `pmjay.gov.in` as `officialWebsite`, verify | Partial (`pmjay.gov.in` in portal) | DB Fix + Verify | P1 |
| H02 | Hita-dhikaari Ke Samanye Athava Durghatana Me Mrityu Ya Ghayal... | P31-S `#12` (`hksadmmyghkdms.pdf`) | RELIABLE | `unverified` | Minor: expand `estimatedBenefit` (include ₹20k/₹5k injury & ₹75k normal death), add Labour/BOCW dept | Yes (`sso.rajasthan.gov.in/signin`) | Ready (strip trace) | P1 |
| H03 | Maternity Assistance Scheme (GBOCWWB) | P41-S `#44` (`masgbocwwb.pdf`) | NEEDS_CORR | `unverified` | **Fix `gender: ["Female"]` → `[]`**, set `applicationPortal: https://sanman.gujarat.gov.in/`, fix truncated benefit/docs | Yes (`sanman.gujarat.gov.in`) | Fixable (PDF) | P1 |
| H04 | Maternity Benefit (A.B.O.C.W.W.B) | P41-S `#45` (`mbabocwwb.pdf`) | NEEDS_CORR | `unverified` | Set `gender: ["Female"]`, `minAge: 18, maxAge: 55`, 90-day work condition, clean `:1` doc headers | Yes (`abocwwb.assam.gov.in`) | Fixable (PDF) | P1 |
| H05 | Pradhan Mantri Matru Vandana Yojana (PMMVY 2.0) | `schemes.review` `#10` | CURATED_REVIEW | `verified` | Map `occupations` (`Labourer`/`Other` → valid vocab or omit with exclusions/notes), check `excludedStates` | Yes (`myScheme` / WCD) | Fixable (Schema map) | P1 |
| H06 | Nikshay Poshan Yojana (NPY) | `schemes.review` `#13` | CURATED_REVIEW | `incomplete` | Populate `requiredDocuments`, `application` mode, and official portal URL (`nikshay.in` / `tbcindia.gov.in`) | Needs Ext. URL | Needs Ext. Verify | P2 |
| H07 | Mukhyamantri Mahila Poshan Yojana | P41-NR `#115` (`mmpyu.pdf`) | PARTIAL | `needs_review` | Add Egg/Dates alternative note, `Government of Uttarakhand` to dept, obtain official Uttarakhand WCD URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H08 | Mamta Taruni Abhiyan | P41-NR `#122` (`mta.pdf`) | PARTIAL | `needs_review` | Add **₹6,000 cash incentive** & free checkups/IFA to `estimatedBenefit`, strip doc heading, obtain Gujarat Health URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H09 | Thalolam Scheme | P41-NR `#194` (`ts-kerala.pdf`) | PARTIAL | `needs_review` | Add `"diseases other than cancer"` to `exclusions`, 12 hospitals to benefit, Kerala SJM dept & URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H10 | Free Medical Card for Media Persons | P41-NR `#63` (`fmcmp.pdf`) | PARTIAL | `needs_review` | Add `occupations: ["Press Correspondent"]`, expand benefit (A-Class ward), Puducherry DIP dept & URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H11 | Spectacles Assistance for Industrial Workers/Employees | P41-NR `#165` (`sgfaiweps.pdf`) | PARTIAL | `needs_review` | Remove `"Business"` cat, add `Industrial Worker`, add 5-yr/₹400 rules, GLWB dept & URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H12 | Rehabilitation Treatment For The Disabled | P41-NR `#155` (`rtfd copy.pdf`) | PARTIAL | `needs_review` | Add rehab/training to benefit, `>40%` to `disabilityCriteria`, replace `key_contacts.html` with scheme URL | Partial (`key_contacts.html`) | Needs Ext. URL | P2 |
| H13 | Pravasi Bharatiya Bima Yojana | P41-NR `#140` (`pbby copy.pdf`) | PARTIAL | `needs_review` | Remove `["NA"]` exclusion, add ECR rule, expand ₹1L/₹50k/₹45k benefits, separate enrollment vs claim docs, MEA URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H14 | Chief Minister’s Free Cancer Chemotherapy Scheme | P31-NR `#10` (`cmfccs.pdf`) | PARTIAL | `needs_review` | Remove stray `"1."`, add free consultation/counseling, clarify APST vs Govt employee eligibility & Arunachal URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H15 | Delhi Arogya Kosh | P31-NR `#12` (`dak copy.pdf`) | PARTIAL | `needs_review` | Strip trailing `" Eligibility"` in benefit, replace `DAJSAl.pdf` with official `health.delhigovt.nic.in` DAK URL | Partial (`DAJSAl.pdf` form) | Needs Ext. URL | P2 |
| H16 | Financial Grants In Aid To SC/ST Cancer Patients | P23-NR `#8` (`grants-in-aid-to-scst-patients.pdf`) | PARTIAL | `needs_review` | Deduplicate Caste Certificate, add full Assam Directorate dept, obtain official Directorate URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H17 | Tripura Health Assurance Scheme for Poor (THASP) | P23-NR `#17` (`thasp.pdf`) | PARTIAL | `needs_review` | Fix `"Insuarance"` typo in `name`, add ₹10,000 transport benefit, obtain Tripura Health URL & confirm active status | **No URL in PDF** | Needs Ext. URL | P2 |
| H18 | Chief Minister’s Comprehensive Health Insurance Scheme - TN | P41-NR `#31` (`cmchis-tn.pdf`) | NEEDS_CORR | `needs_review` | Fix truncated `department`, clear bogus FAQ `exclusions`, verify TN CMCHIS URL (`cmchistn.com`) & sum insured | **No URL in PDF** | Needs Ext. URL | P2 |
| H19 | Chief Minister’s Free Diagnostic Services | P41-NR `#32` (`cmfds.pdf`) | NEEDS_CORR | `needs_review` | Remove `"Employment"` category, strip `.2`/`1.` artifacts, verify Assam NHM URL | **No URL in PDF** | Needs Ext. URL | P2 |
| H20 | Mahatma Jyotirao Phule Jan Arogya Yojana | P41-NR `#112` (`mjpjay.pdf`) | NEEDS_CORR | `needs_review` | **Remove false `gender: ["Female"]`**, fix `processingTime` (`12 hours`, not `30 days`), add Ration/SHAS docs, verify `jeevandayee.gov.in` | **No URL in PDF** | Needs Ext. URL | P2 |

**Health Backups (6):** (B-H1) `Janani Suraksha Yojana` (`schemes.review` #14, hydrate benefit/rules), (B-H2) `Thayi Bhagya` (`P41-NR#190`), (B-H3) `Odisha State Treatment Fund` (`P31-NR#42`, fix broken `40000–60000` income tier), (B-H4) `CM Arogya Arunachal Yojana` (`P23-NR#4`), (B-H5) `Tripura Journalist Health Insurance` (`P41-NR#191`), (B-H6) `Short Term Fellowship for Health Research` (`P41-S#89`).

---

### 4.3 Bucket 3: Agriculture & Farmers Welfare (20 Selected + 6 Backups)

| ID | Scheme Name | Source / PDF | Quality | Verif. Status | Corrections Required | Official Source Avail. | Readiness | Priority |
|---:|---|---|---|---|---|---|---|---|
| A01 | PM Kisan Samman Nidhi | `DB #1` | DB_VERIFIED | `verified` | None (already verified & complete) | Yes (`pmkisan.gov.in`) | **Import/Demo Ready** | P1 |
| A02 | PMKSY: Per Drop More Crop (PMKSY-PDMC) | `DB #12` | DB_VERIFIED | `verified` | Minor: add exact % subsidy rate (`55%` Small/Marginal, `45%` Other) & direct govt URL | Yes (`myscheme` URL) | **Ready (Minor enrich)** | P1 |
| A03 | Kisan Credit Card (KCC) | `DB #13` | DB_VERIFIED | `verified` | Minor: refine nodal ministry string & confirm current interest subvention rate | Yes (`myscheme` URL) | **Ready (Minor enrich)** | P1 |
| A04 | Cluster Mei Bagwani Ki Yojana | `DB #14` | DB_VERIFIED | `verified` | Minor: add direct Bihar Agriculture/Horticulture DBT portal URL alongside `myscheme` | Yes (`myscheme` URL) | **Ready (Minor enrich)** | P1 |
| A05 | Kisan Parivahan Yojana (Gujarat) | `DB #15` | DB_VERIFIED | `verified` | None (already verified & complete) | Yes (`ikhedut.gujarat.gov.in`) | **Import/Demo Ready** | P1 |
| A06 | Assistance for Power Driven Chaff Cutter (General) | P41-S `#5` (`apdccsifdsgc copy.pdf`) | PARTIAL | `unverified` | Add `casteCategories: ["General"]`, `occupations: ["Farmer"]`, fix portal root URL | Yes (`ikhedut.gujarat.gov.in`) | Fixable (PDF) | P1 |
| A07 | Assistance for Tools, Equipment, PHM Equipment (HRT-2) | P41-S `#8` (`atesgephmgchrt2 copy.pdf`) | PARTIAL | `unverified` | Fix truncated `estimatedBenefit` (₹7.50L PHM), split glued docs, move Note 01 out of `unverifiedConditions` | Yes (`ikhedut.gujarat.gov.in`) | Fixable (PDF) | P1 |
| A08 | Green House | P41-S `#27` (`gh.pdf`) | PARTIAL | `unverified` | Add 4,000 sq m cap & +25% grant to benefit, set `ruralUrban: "Both"`, split irrigation/caste doc | Yes (`sso.rajasthan.gov.in`) | Fixable (PDF) | P1 |
| A09 | Godhan Nyay Yojana | P41-S `#29` (`gny.pdf`) | PARTIAL | `unverified` | Clarify `applicationMode: "Offline"` / counter submission (`jansampark.cg.gov.in` is form download only) | Yes (`jansampark.cg.gov.in`) | Fixable (PDF) | P1 |
| A10 | Mukhyamantri Krishi Utpadan Sanrakshan Yojana | P41-S `#49` (`mkusy.pdf`) | PARTIAL | `unverified` | Add `Government of Himachal Pradesh` to `department`, expand Components 2 & 3 in `estimatedBenefit` | Yes (`agridbt.hp.gov.in/...`) | Fixable (PDF) | P1 |
| A11 | Breed Multiplication Farm Entrepreneurship | P41-S `#10` (`bmfe.pdf`) | NEEDS_CORR | `unverified` | Fix **pan-India `states: []`** (remove `"Mizoram"`), add `"50% capital subsidy"` & `2 Cr` amount, use `https://www.nddb.coop/...` | Yes (`nddb.coop`) | Fixable (PDF) | P2 |
| A12 | MMKY-New Tank Excavation Under Brackish Water Aquaculture | P41-S `#50` (`mmky-ntebwa.pdf`) | NEEDS_CORR | `unverified` | Replace table-header benefit with ₹5.6L/₹8.4L subsidy, add `Farmer` & `landOwnership`, fix glued doc & coastal limit | Yes (`sugam.odisha.gov.in/...`) | Fixable (PDF) | P2 |
| A13 | National Agriculture Market (e-NAM) | P31-S `#8` (`e-nam.pdf`) | NEEDS_CORR | `unverified` | Fix broken `estimatedBenefit` (`of trading...`), replace `pfms.nic.in` portal with `enam.gov.in` registration URL, move PAC out of `unverified` | Yes (`enam.gov.in`) | Fixable (PDF) | P2 |
| A14 | APEDA Agriculture & Processed Foods Export Promotion Scheme | P31-S `#10` (`financial-assistance-scheme copy.pdf`) | NEEDS_CORR | `unverified` | **Remove false `Female` & `SC/ST` restrictions**, fix `apeda.gov.in/apedawebsite/What`, verify **post-March 2026 renewal** | Yes (`apeda.gov.in`, `itrack...`) | Fixable + Ext. Status | P2 |
| A15 | Financial Assistance for Setting up Crab Culture Unit | P41-NR `#58` (`fasuccu copy.pdf`) | PARTIAL | `needs_review` | **Fix false `processingTime: "within 30 days"`** (Grievance SLA), add `2 ha` cap, add `Crab-Unit-1.pdf` as `applicationPortal` | Yes (`fisheries.goa.gov.in`) | Fixable (PDF) | P2 |
| A16 | Assistance to General Farmers for Motor Pumpsets (Puducherry) | P41-NR `#5` (`agfiscmpwa copy.pdf`) | PARTIAL | `needs_review` | **Fix `processingTime: "within 90 days"`** (deadline), fix `₹50,000/”` encoding, obtain Puducherry Agri Dept URL | **No URL in PDF** | Needs Ext. URL | P2 |
| A17 | National Beekeeping & Honey Mission | P41-NR `#126` (`nbhm.pdf`) | PARTIAL | `needs_review` | Fix truncated benefit & `"ain objectives"` typo, add `occupations`, obtain `nbb.gov.in`/`madhukranti.in` URLs | **No URL in PDF** | Needs Ext. URL | P2 |
| A18 | Financial Assistance to Mussel Culture & Oyster Farming (Goa) | P41-NR `#54` (`famcofg copy.pdf`) | NEEDS_CORR | `needs_review` | Fix `"Form 1 & Form"` → `"Form 14"`, strip `.2–.10` doc suffixes, fix 30-day `processingTime`, add `Mussel-Oyster-1.pdf` | Yes (`fisheries.goa.gov.in`) | Fixable (PDF) | P2 |
| A19 | Supply of Insulated Boxes (Goa Fisheries) | P41-NR `#167` (`sib.pdf`) | NEEDS_CORR | `needs_review` | Add Canoe (₹7k) & Vessel (₹15k) benefit tiers, add `Fisherman` occupation, fix 30-day `processingTime`, add `schemes-services/` | Yes (`fisheries.goa.gov.in`) | Fixable (PDF) | P2 |
| A20 | RKVY Soil Health and Fertility - Soil Health Card | P41-NR `#153` (`rkvyshfshc copy.pdf`) | NEEDS_CORR | `needs_review` | **Remove false `"Healthcare"` category**, add free/`Rs 300 per SHC` details, obtain `soilhealth.dac.gov.in` URL | **No URL in PDF** | Needs Ext. URL | P2 |

**Agriculture Backups (6):** (B-A1) `Agri-Clinics & Agri-Business Centres` (`P41-NR#2`), (B-A2) `KUY-MOVCDNER` (`P41-NR#99`), (B-A3) `Singel/Rampon Net Assistance` (`P41-NR#57`, resolve OBC vs SC/ST PDF contradiction), (B-A4) `Mukhyamantri Krishak Mitra Yojana` (`schemes.review` #9), (B-A5) `Rajiv Gandhi Kisan Nyay Yojana` (`P41-NR#152`, confirm active status), (B-A6) `Fodder/Feed Entrepreneurship` (`P41-NR#62`).

---

### 4.4 Bucket 4: Entrepreneurship & MSME (20 Selected + 6 Backups)

| ID | Scheme Name | Source / PDF | Quality | Verif. Status | Corrections Required | Official Source Avail. | Readiness | Priority |
|---:|---|---|---|---|---|---|---|---|
| M01 | Pradhan Mantri Mudra Yojana | `DB #6` | DB_UNVERIFIED | *Unflagged* | Replace generic `myscheme.gov.in` with `mudra.org.in` / `jansamarth.in`; add `sourceVerification` | Partial (`mudra.org.in` in portal) | DB Fix + Verify | P1 |
| M02 | PM SVANidhi | `DB #7` | DB_UNVERIFIED | *Unflagged* | Replace generic `myscheme.gov.in`; verify tranche amounts (₹10k/₹20k/₹50k) & `endDate` | Partial (`pmsvanidhi.mohua.gov.in`) | DB Fix + Verify | P1 |
| M03 | Scheme For Waiver Of Loans To Handloom & Powerloom Sector | P41-S `#90` (`swlhps.pdf`) | PARTIAL | `unverified` | Add `Weaver` occupation, ₹1L/ind cap in benefit, `Industries & Commerce Dept`, clarify offline/bank-list mode | Yes (`aphandtex.gov.in/...`) | Fixable (PDF) | P1 |
| M04 | YSR Nethanna Nestham | P41-S `#98` (`ysrnn.pdf`) | PARTIAL | `unverified` | Set `bplRequired: true`, add `Handloom Weaver`, fix `applicationMode: "Offline"` (no online portal) | Yes (`aphandtex.gov.in/home.php`) | Fixable (PDF) | P1 |
| M05 | Coir Vikas Yojana- Export Market Promotion Scheme | P23-S `#2` (`cvy-emps.pdf`) | PARTIAL | `unverified` | Add ₹1.00L space / ₹1.50L airfare / ₹25k freight caps to `estimatedBenefit`, split `requiredDocuments[0]` | Yes (`coirservices.gov.in`) | Fixable (PDF) | P1 |
| M06 | Telecom Technology Development Fund | P31-S `#35` (`ttdf.pdf`) | PARTIAL | `unverified` | Clarify 5% USOF funding / seek grant ceiling guidelines, fix concatenated `additionalConditions` & `msm`/`es` tag | Yes (`usof.gov.in/en/home`) | Fixable + Ext. Guideline | P1 |
| M07 | PM Vishwakarma Yojana | `schemes.review` `#15` | CURATED_REVIEW | `verified` | Populate missing `department` (`Ministry of MSME`) & map `Labourer` occupation vocab; verified on `myScheme` | Yes (`pmvishwakarma.gov.in` / `myScheme`) | Fixable (Minor) | P1 |
| M08 | Hathkargha Samvardhan Sahayata | P41-NR `#78` (`hss.pdf`) | PARTIAL | `needs_review` | Promote `handloom.odisha.gov.in/...HSS.pdf` + verify Odisha Handloom / Ministry of Textiles URL, add `Handloom Weaver` | Partial (guideline PDF URL) | Needs Ext. URL | P2 |
| M09 | MSME Skill Training And Employment Scheme | P23-S `#8` (`msme-stes.pdf`) | NEEDS_CORR | `unverified` | **Remove trainee `minAge: 18, maxAge: 25`** from MSME applicant eligibility, add 3-yr TN residency, split `requiredDocuments[2]` | Yes (`msmeonline.tn.gov.in/...`) | Fixable (PDF) | P2 |
| M10 | Safai Karamchari - Pay And Use Community Toilets | P31-S `#15` (`lbssk-spuct.pdf`) | NEEDS_CORR | `unverified` | **Move eligibility out of `exclusions`**, add `minAge: 18` & occupations, replace survey URLs with NSKFDC/SCA channel | Partial (`nskfdc.nic.in` survey) | Fixable + Ext. URL | P2 |
| M11 | Subsidy for Asset Creation for IP: Patent Registration | P31-S `#31` (`sfacfippr.pdf`) | NEEDS_CORR | `unverified` | Fix corrupted `...StatusCould` URL, fix 6-mo `processingTime` (deadline), remove FAQ prose from `additionalConditions` | Yes (`msmeonline.tn.gov.in/...`) | Fixable (PDF) | P2 |
| M12 | Export Promotion Council Membership Reimbursement (SC/ST) | P41-S `#23` (`epcmrs copy.pdf`) | NEEDS_CORR | `unverified` | Fix split/merged `requiredDocuments` (`Pvt`/`Ltd`, `Dy.`/`Director`), complete benefit, add >51% SC/ST shareholding | Yes (`scsthub.in/nssh-schemes/`) | Fixable (PDF) | P2 |
| M13 | Innovations for Defence Excellence (iDEX) | P41-S `#34` (`idex.pdf`) | NEEDS_CORR | `unverified` | Swap `officialWebsite` vs `applicationPortal`, fix `1.5`/`10` Crore parsing, fix `AoA/MoA` split docs | Yes (`idex.gov.in`) | Fixable (PDF) | P2 |
| M14 | Safai Karamchari - Swachhta Udyami Yojana | P41-S `#41` (`lbssk-suy.pdf`) | NEEDS_CORR | `unverified` | Add `minAge: 18` & occupations, replace survey URLs with NSKFDC/offline SCA channel, add capital subsidy tiers | Partial (`nskfdc.nic.in` survey) | Fixable + Ext. URL | P2 |
| M15 | Mukhya Mantri Yuva Udyami Yojana | P41-S `#53` (`myuy.pdf`) | NEEDS_CORR | `unverified` | **Fix `50B` INR magnitude error** (PDF typo `"5,00,000 lakh"`), add `10th` pass, split doc, restore Steps 1–2, use specific URL | Yes (`msme.mponline.gov.in/...`) | Fixable (PDF) | P2 |
| M16 | PEACE: Incentive for Implementing Energy Audit Recommendations | P41-S `#63` (`peaceifiear copy.pdf`) | NEEDS_CORR | `unverified` | Fix `applicationPortal` (`dea_sub.php?id=New%20Application`), strip 10 FAQ Q&As from `additionalConditions` & `<200 kb` doc | Yes (`msmeonline.tn.gov.in/...`) | Fixable (PDF) | P2 |
| M17 | Scheme of Fund for Regeneration of Traditional Industries (SFURTI) | P41-S `#82` (`sfurti.pdf`) | NEEDS_CORR | `unverified` | Fix garbled `department` (MoMSME / Coir Board), fix table-header benefit, merge `MoUs` split, add `landOwnership` | Yes (`sfurti.msme.gov.in/...`) | Fixable (PDF) | P2 |
| M18 | Startup India Seed Fund Scheme - For Incubators | P41-S `#83` (`sisfs-fi.pdf`) | NEEDS_CORR | `unverified` | **Replace `ngodarpan.gov.in` with `seedfund.startupindia.gov.in/`**, fix `5` INR → ₹5 Cr parsing, fix `PoA`/`Aadhaar` split | Yes (`seedfund.startupindia.gov.in`) | Fixable (PDF) | P2 |
| M19 | Tejaswini-the Radiant | P41-S `#92` (`ttr.pdf`) | NEEDS_CORR | `unverified` | Add **₹0.60L interest subsidy** to benefit, add `10th standard`, unglue Aadhaar/DOB/Matric & Project Report/FAQ docs | Yes (`missionyouthjk.in`) | Fixable (PDF) | P2 |
| M20 | NHDP: Concessional Credit / Weaver MUDRA Scheme | P41-NR `#129` (`nhdpccwms.pdf`) | NEEDS_CORR | `needs_review` | **Move eligibility out of `exclusions`**, add interest subvention/CGTMSE, add `Weaver`, obtain Ministry of Textiles/DC Handlooms URL | Partial (`cocd.mypnb.in`) | Needs Ext. URL | P2 |

**MSME Backups (6):** (B-M1) `SERB-Technology Translation Award` (`P41-S#80`), (B-M2) `SCLCSS for SC/ST` (`P41-NR#161`), (B-M3) `New Swarnima Scheme For Women` (`P41-NR#135`, resolve ₹2L vs ₹1L & caste rule), (B-M4) `Goa IPR Reimbursement` (`P41-NR#86`), (B-M5) `Goa Startup Premises Reimbursement` (`P41-NR#151`), (B-M6) `Puducherry Interest Subsidy` (`P41-NR#87`).

---

### 4.5 Bucket 5: Social Welfare & Other Benefits (20 Selected + 7 Backups)

| ID | Scheme Name | Source / PDF | Quality | Verif. Status | Corrections Required | Official Source Avail. | Readiness | Priority |
|---:|---|---|---|---|---|---|---|---|
| S01 | e-Shram | `DB #2` | DB_UNVERIFIED | *Unflagged* | Replace generic `myscheme.gov.in` `officialWebsite` with `eshram.gov.in`; add `sourceVerification` | Partial (`eshram.gov.in` in portal) | DB Fix + Verify | P1 |
| S02 | Sukanya Samriddhi Yojana | `DB #8` | DB_UNVERIFIED | *Unflagged* | Add `sourceVerification` (`nsiindia.gov.in` / `myScheme`) & current quarterly interest rate note | Yes (`nsiindia.gov.in`) | DB Fix + Verify | P1 |
| S03 | Atal Pension Yojana | `DB #9` | DB_UNVERIFIED | *Unflagged* | Replace generic `myscheme.gov.in`; verify against PFRDA / `npscra.nsdl.co.in` | Partial (`npscra.nsdl.co.in`) | DB Fix + Verify | P1 |
| S04 | Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0) | `DB #16` | DB_VERIFIED | `verified` | **Populate empty `requiredDocuments: []`** from official MoHUA PMAY-U 2.0 checklist | Yes (`pmay-urban.gov.in`) | DB Fix (Docs) | P1 |
| S05 | Mukhyamantri Jankalyan (Sambal 2.0) Yojana (MP) | `DB #17` | DB_VERIFIED | `verified` | Minor: confirm registration age bounds (`18–60`) on `sambal.mp.gov.in` per `auditNotes` | Yes (`sambal.mp.gov.in`) | **Ready (Minor confirm)** | P1 |
| S06 | Bicycle Scheme (HBOCWWB) | P41-S `#11` (`bs-hbocwwb.pdf`) | RELIABLE | `unverified` | Minor: note `"once in 3 years"` in benefit, add HBOCWWB dept, remove stray `"1."` | Yes (`hrylabour.gov.in`, `saralharyana.gov.in`) | Ready (strip trace) | P1 |
| S07 | Death Assistance For Registered Worker (HBOCWWB) | P41-S `#13` (`darw-hbocwwb copy.pdf`) | RELIABLE | `unverified` | Minor: split `"Passport-size photograph Residence Poof"`, add HBOCWWB dept | Yes (`saralharyana.gov.in`) | Ready (strip trace) | P1 |
| S08 | Kachara Binane Vaale Hetu Suraksha Upakaran Sahaayata Yojana | P41-S `#39` (`kbvhsusy.pdf`) | RELIABLE | `unverified` | Minor: separate parallel-scheme rule into `exclusions`, fix `applicationSteps` | Yes (`cglabour.nic.in`) | Ready (strip trace) | P1 |
| S09 | Asangathit Karmakaar Silai Machine Sahayata Yojana | P41-S `#3` (`aksmsy copy.pdf`) | PARTIAL | `unverified` | Add `minAge: 18, maxAge: 50`, `occupations`, `exclusions`, full `ShramAyuktHome.aspx` URL | Yes (`cglabour.nic.in/...`) | Fixable (PDF) | P1 |
| S10 | Disable Marriage Scheme (Divyang Lagna Sahay) | P41-S `#16` (`dmadls copy.pdf`) | PARTIAL | `unverified` | Complete `estimatedBenefit` (₹50k clause), note boy `>21` age rule, restore Step 01 | Yes (`esamajkalyan.gujarat.gov.in`) | Fixable (PDF) | P1 |
| S11 | Disability Pension For Registered Worker (HBOCWWB) | P41-S `#18` (`dprw-hbocwwb copy.pdf`) | PARTIAL | `unverified` | Add `disabilityCriteria.minPercentage: 70`, move pension exclusion to `exclusions`, add HBOCWWB dept | Yes (`hrylabour.gov.in`, `saralharyana.gov.in`) | Fixable (PDF) | P1 |
| S12 | Grant Of Incentive For Marriage Between Differently Abled & Normal | P41-S `#28` (`gimbdapnp.pdf`) | PARTIAL | `unverified` | Note groom `>21` age, clarify offline submission vs `edistrict.py.gov.in` status tracker | Yes (`edistrict.py.gov.in/...`) | Fixable (PDF) | P1 |
| S13 | Home Loan Interest Subsidy Scheme- GLWB | P41-S `#33` (`hliss-glwb.pdf`) | PARTIAL | `unverified` | Complete `estimatedBenefit`, split last doc + strip Note, add Organized Worker occupation, drop `Business` | Yes (`sanman.gujarat.gov.in`) | Fixable (PDF) | P1 |
| S14 | Manav Garima Yojana | P41-S `#48` (`mgy.pdf`) | PARTIAL | `unverified` | Replace table-header `estimatedBenefit` with toolkit summary, strip `"Application Attachments"` doc, restore Step 01 | Yes (`esamajkalyan.gujarat.gov.in`) | Fixable (PDF) | P1 |
| S15 | Mukhyamantri Nirmaan Shramik Pension Sahayata | P41-S `#51` (`mnsps.pdf`) | PARTIAL | `unverified` | Add `minAge: 60`, move parallel/Syan/family exclusions to `exclusions`, drop `"Women"` category | Yes (`cglabour.nic.in`) | Fixable (PDF) | P1 |
| S16 | Mukhyamantri Raut, Charavaaha Evan Doodh Duhane Vaale Saayakal... | P41-S `#52` (`mrcddv.pdf`) | PARTIAL | `unverified` | Add `minAge: 18, maxAge: 60`, restore final submit `applicationSteps` | Yes (`cglabour.nic.in`) | Fixable (PDF) | P1 |
| S17 | Old Age Assistance (Delhi) | P41-S `#60` (`oaa.pdf`) | PARTIAL | `unverified` | Add `minAge: 60`, move pension exclusion to `exclusions`, complete ₹500/₹2,500 benefit, add Social Welfare dept | Yes (`edistrict.delhigovt.nic.in`) | Fixable (PDF) | P1 |
| S18 | Prosthetic Aid and Appliances for Person with Disabilities | P41-S `#61` (`paapwd copy.pdf`) | PARTIAL | `unverified` | Summarize equipment & 5-yr frequency in `estimatedBenefit`, drop `"Business"` cat, restore Step 01 | Yes (`esamajkalyan.gujarat.gov.in`) | Fixable (PDF) | P1 |
| S19 | Pension Plan (MBOCWWB) | P41-S `#72` (`ppmbocwwb copy.pdf`) | PARTIAL | `unverified` | Add `minAge: 60`, strip doc headers/fix `"workere"`, check `http://megbocwwb.gov.in/bocw_services` HTTPS | Yes (`megbocwwb.gov.in/...`) | Fixable (URL check) | P1 |
| S20 | Shramyogi Home Town Scheme- GLWB | P41-S `#87` (`smts-glwb.pdf`) | PARTIAL | `unverified` | Add Migrant/Organized Worker `occupations`, strip 4 FAQ Q&As from `additionalConditions`, complete DBT text | Yes (`sanman.gujarat.gov.in`) | Fixable (PDF) | P1 |

**Social Welfare Backups (7):** (B-S1) `PM Rashtriya Bal Puraskar` (`P41-S#69`, add `5–18`), (B-S2) `RMEWF Ex-Servicemen in Penury` (`P41-S#77`), (B-S3) `Vayoshreshtha Samman: Creative Art` (`P41-S#55`), (B-S4) `Vayoshreshtha Samman: Centenarian` (`P41-S#56`, add `minAge: 90`), (B-S5) `National Awards PwD: Sugamya Bharat` (`P41-S#54`), (B-S6) `Atal Beemit Vyakti Kalyan Yojana` (`P31-S#1`, confirm ESIC extension), (B-S7) `PMAY-G` (`schemes.review` #17, needs live hydration).

---

## 5. Scheme-Wise Correction Work Plan (Checklists)

*Global Technical Prerequisite (applies to all 84 PDF-extracted candidates):* Before `seedSchemes.js` import, strip `sourceTraceability` (archiving provenance separately) and eliminate any `null` values; upgrade `http://` links to verified `https://` where supported (e.g., `E02`, `A13`, `M12`, `S19`). **Do not invent any URL, benefit, or eligibility rule not present in the source PDF unless verified against an official `.gov.in` / `.nic.in` source.**

### 5.1 Existing DB Schemes Requiring Fixes (`6` of `13` Retained)
- **`H01` Ayushman Bharat (PM-JAY) (`DB #10`):** `eligibility.maxAnnualIncome: 250000` (synthetic) -> Remove cap & align with SECC 2011 / 70+ universal senior criteria; `officialLinks.officialWebsite` (`myscheme.gov.in`) -> set `https://pmjay.gov.in` / verified `myScheme` slug; **Manual Verification: Yes** (live `pmjay.gov.in` / `myScheme`).
- **`M01` PM Mudra Yojana (`DB #6`):** `sourceVerification: null`, `officialWebsite: myscheme.gov.in` -> Add `sourceVerification` & `https://www.mudra.org.in` / `jansamarth.in`; **Manual Verification: Yes**.
- **`M02` PM SVANidhi (`DB #7`):** `sourceVerification: null`, `officialWebsite: myscheme.gov.in` -> Add `sourceVerification` & confirm current loan tranches (`₹10k/₹20k/₹50k`) & `endDate` on `pmsvanidhi.mohua.gov.in`; **Manual Verification: Yes**.
- **`S01` e-Shram (`DB #2`):** `sourceVerification: null`, `officialWebsite: myscheme.gov.in` -> Add `sourceVerification` & `https://eshram.gov.in`; **Manual Verification: Yes**.
- **`S02` Sukanya Samriddhi Yojana (`DB #8`):** `sourceVerification: null` -> Add `sourceVerification` via `nsiindia.gov.in` & current interest rate note; **Manual Verification: Yes**.
- **`S03` Atal Pension Yojana (`DB #9`):** `sourceVerification: null`, `officialWebsite: myscheme.gov.in` -> Add `sourceVerification` via `npscra.nsdl.co.in` / PFRDA; **Manual Verification: Yes**.
- **`S04` PMAY-U 2.0 (`DB #16`):** `requiredDocuments: []` -> Populate checklist from official MoHUA PMAY-U 2.0 portal; **Manual Verification: Yes**.
- *(Plus minor enrichment on `A02` PMKSY-PDMC, `A03` KCC, `A04` Cluster Mei Bagwani, `S05` Sambal 2.0 per existing `auditNotes`.)*

### 5.2 PDF-Extracted `RELIABLE` & `PARTIAL` Schemes — PDF-Supported Corrections (`45` Schemes)
*(Each fix below is directly evidenced on the cited PDF page; external verification is only needed to promote `verificationStatus` from `"unverified"` to `"verified"` or to confirm `https://` / current active policy where noted.)*

- **`E01` (`aaelss copy.pdf`, P1):** `department` -> `"Finance Department, Government of Assam"`; `eligibility.education` -> `["Undergraduate", "Postgraduate"]` (higher education); `additionalConditions` -> add 25% loan-repayment prerequisite; `category` -> drop `"Business"`. Manual Verify: Portal check only.
- **`E02` (`iirps copy.pdf`, P1):** `additionalConditions[5]` -> `"RTGS/NEFT"`; `officialLinks` -> verify `https://` on `portal.aicte-india.org`. Manual Verify: HTTPS check.
- **`E03` (`gpmsup.pdf`, P1):** `department` -> `"Social Welfare Department, Government of Uttar Pradesh"`; `eligibility.education` -> `["Below 10th"]` (Class 9–10). Manual Verify: **Yes** (verify questionable `"traditionally considered untouchable"` PDF line).
- **`E04` (`amsmhsslc copy.pdf`, P1):** `eligibility.casteCategories` -> `["ST"]`; `eligibility.education` -> `["12th Pass"]` (HSSLC Science >=60%); `department` -> add `"DERT, Shillong"`; `category` -> add `"Education"`. Manual Verify: No (PDF-complete).
- **`E05` (`eacvc copy.pdf`, P1):** `estimatedBenefit` -> include HS (₹7.5k), Grad (₹10k), PG/M.Phil (₹15k); `occupations` -> `["Student"]`; `incomeBasis` -> `"household"`; `requiredDocuments` -> split `"Copy of FIR"` & `"Copy of Bank Passbook..."`. Manual Verify: No.
- **`E06` (`lkdss.pdf`, P1):** `estimatedBenefit` -> replace truncated string with Primary–PhD rates + lump sums; `eligibility.exclusions` -> move non-receipt of other scholarships; `department` -> `"Dept. of Education (MHRD), Lakshadweep"`; `application` -> note April invite window. Manual Verify: No.
- **`E07` (`lpas-glwb.pdf`, P1):** `requiredDocuments[4]` -> split `"Aadhaar Card of Child/Student"` and `"12th Class Marksheet of Child/Student"`; `eligibility.education` -> `["12th Pass"]` (>=70%); `category` -> drop `"Business"`. Manual Verify: No.
- **`E08` (`pmssrpf copy.pdf`, P1–2):** `eligibility.education` -> add `"Postgraduate"` (MBA/MCA/B.Ed) & `"12th Pass"`; `estimatedBenefit` -> drop trailing `"2."`, note 2–5 yrs; `additionalConditions` & `requiredDocuments` -> unglue MEQ table & headers. Manual Verify: No.
- **`E09` (`skhvc copy.pdf`, P1):** `eligibility.education` -> note `"Class 10th and above"`; `additionalConditions` -> add 2-child cap; `exclusions` -> move parallel-scheme exclusion. Manual Verify: No.
- **`E10` (`spsvsgs.pdf`, P1–2):** `eligibility.casteCategories` -> note `VJNT/SBC`; `occupations` -> `["Student"]`; `education` -> `["Below 10th"]` (Class 5–7); `exclusions` -> replace `"NA"` with `[]` (or dropouts/vocational). Manual Verify: No.
- **`E11` (`tascs12s.pdf`, P1):** `requiredDocuments[4]` -> split `"Break Affidavit..."` and `"12th Standard Marksheet..."`; `department` -> `"Director, Scheduled Caste Welfare, Govt. of Gujarat"`. Manual Verify: No.
- **`E12` (`vssy.pdf`, P1):** `estimatedBenefit` -> include `"and Technical Education Scheme"` + 2-child cap; `occupations` -> add `"Student"`; `category` -> add `"Students"`; `requiredDocuments` -> remove `"Note:-..."`. Manual Verify: **Yes** (PDF has internal `"after one year"` vs `"with in one year"` wording conflict).
- **`E13` (`wbsccs.pdf`, P1):** `eligibility.maxAge` -> `40`; `estimatedBenefit` -> strip `"PointsThe"`, add life cover & no-collateral rules; `officialLinks` -> swap `wb.gov.in` (`officialWebsite`) & `wbscc.wb.gov.in` (`applicationPortal`); `category` -> drop `"Business"`. Manual Verify: No.
- **`E14` (`drpdhma copy.pdf`, P1):** `estimatedBenefit` -> add ₹30,000 / ₹20,000 p.a. tier; `requiredDocuments` -> strip `.4/.5/.7`. Manual Verify: Confirm direct `mahadbt` SchemeData link.
- **`E15` (`kalias.pdf`, P1–2):** `estimatedBenefit` -> add full tuition/annual/hostel fee DBT reimbursement; `requiredDocuments` -> strip 3 prose notes; `department` -> add `"Dept. of Agriculture & Farmers Empowerment"`. Manual Verify: **Yes** (confirm Odisha status post-2024).
- **`H02` (`hksadmmyghkdms.pdf`, P1):** `estimatedBenefit` -> add ₹20k serious injury, ₹5k minor injury, ₹75k normal death; `department` -> add `"Labour Dept / BOCW Board"`. Manual Verify: No.
- **`A06` (`apdccsifdsgc copy.pdf`, P1):** `eligibility.casteCategories` -> `["General"]`; `occupations` -> `["Farmer"]`; `officialWebsite` -> `https://ikhedut.gujarat.gov.in/`. Manual Verify: No.
- **`A07` (`atesgephmgchrt2 copy.pdf`, P1):** `estimatedBenefit` -> include `₹7,50,000/-` PHM cap; `requiredDocuments` -> split 2 merged pairs; move Note 01 out of `unverifiedConditions`. Manual Verify: No.
- **`A08` (`gh.pdf`, P1):** `estimatedBenefit` -> add 4,000 sq m cap & +25% ST/small-farmer grant; `ruralUrban` -> `"Both"`; `requiredDocuments` -> split irrigation/caste item & add agreement. Manual Verify: No.
- **`A09` (`gny.pdf`, P1):** `sourceTraceability.applicationMode` -> `"Offline"` (physical counter submission; `jansampark.cg.gov.in` is form download). Manual Verify: Confirm active CG status.
- **`A10` (`mkusy.pdf`, P1–2):** `department` -> `"Department of Agriculture, Government of Himachal Pradesh"`; `estimatedBenefit` -> add Anti-Hail Net (80%) & Green House Renovation (70%). Manual Verify: No.
- **`A15` (`fasuccu copy.pdf`, P1):** `application.processingTime` -> remove `"within 30 days"` (Grievance SLA); `estimatedBenefit` -> add `up to 2 hectares` cap; `applicationPortal` -> add `Crab-Unit-1.pdf` URL. Manual Verify: Portal check.
- **`M03` (`swlhps.pdf`, P1–2):** `occupations` -> `["Weaver"]`; `estimatedBenefit` -> add ₹1L/individual group cap; `department` -> `"Industries & Commerce Dept., Govt. of AP"`; `applicationMode` -> `"Offline"`. Manual Verify: Confirm active status (2014 cut-off loan waiver).
- **`M04` (`ysrnn.pdf`, P1):** `eligibility.bplRequired` -> `true`; `occupations` -> `["Weaver"]`; `applicationMode` -> `"Offline"` (DB-driven); fix `officialWebsite` (`home.php`). Manual Verify: Confirm active AP policy status.
- **`M05` (`cvy-emps.pdf`, P1–2):** `estimatedBenefit` -> add ₹1L space rent, ₹1.5L airfare, ₹25k freight caps; `requiredDocuments[0]` -> split 3 merged items. Manual Verify: Confirm `coirservices.gov.in` active status.
- **`M06` (`ttdf.pdf`, P1–2):** `additionalConditions` -> clean spacing; `tags` -> fix `"msm"`/`"es"`; `estimatedBenefit` -> verify Digital Bharat Nidhi grant caps externally. Manual Verify: **Yes** (grant ceiling guidelines).
- **`S06` (`bs-hbocwwb.pdf`, P1):** `estimatedBenefit` -> note `"once in 3 years"`; `department` -> add HBOCWWB; `additionalConditions` -> drop stray `"1."`. Manual Verify: No.
- **`S07` (`darw-hbocwwb copy.pdf`, P1):** `requiredDocuments` -> split `"Passport-size photograph"` & `"Residence Proof"`; `department` -> add HBOCWWB. Manual Verify: No.
- **`S08` (`kbvhsusy.pdf`, P1):** `eligibility.exclusions` -> move parallel-scheme exclusion from `additionalConditions`. Manual Verify: No.
- **`S09` (`aksmsy copy.pdf`, P1):** `minAge: 18, maxAge: 50`; `occupations` -> `["Unorganized Sector Worker", "Construction Worker"]`; `exclusions` -> move sewing/cycle exclusions; `officialLinks` -> `https://cglabour.nic.in/ShramAyuktHome.aspx`. Manual Verify: No.
- **`S10` (`dmadls copy.pdf`, P1):** `estimatedBenefit` -> complete ₹50,000/- clause; `additionalConditions` -> ensure boy `>21` / girl `>18` clarity; `category` -> include general applicability. Manual Verify: No.
- **`S11` (`dprw-hbocwwb copy.pdf`, P1–2):** `disabilityCriteria.minPercentage` -> `70`; `exclusions` -> move other-Haryana-pension ban; `department` -> add HBOCWWB. Manual Verify: No.
- **`S12` (`gimbdapnp.pdf`, P1):** `additionalConditions` -> preserve groom `>21` / bride `>18`; `applicationMode` -> `"Offline"` (`edistrict.py.gov.in` is tracking URL). Manual Verify: No.
- **`S13` (`hliss-glwb.pdf`, P1):** `estimatedBenefit` -> complete `"on the loan actually taken..."`; `requiredDocuments` -> split last item & strip Note 01; `occupations` -> `["Worker"]`; `category` -> drop `"Business"`. Manual Verify: No.
- **`S14` (`mgy.pdf`, P1):** `estimatedBenefit` -> replace table header with 28-trade toolkit summary; `requiredDocuments` -> remove `"Application Attachments"`. Manual Verify: No.
- **`S15` (`mnsps.pdf`, P1):** `minAge` -> `60`; `exclusions` -> move parallel/Syan/family pension exclusions; `category` -> drop `"Women"`. Manual Verify: No.
- **`S16` (`mrcddv.pdf`, P1):** `minAge: 18, maxAge: 60`; `applicationSteps` -> restore final 3 submit lines. Manual Verify: No.
- **`S17` (`oaa.pdf`, P1):** `minAge` -> `60`; `exclusions` -> move other-pension ban; `estimatedBenefit` -> include ₹500 SC/ST/Minority bonus & ₹2,500 (70+); `department` -> add `"Department of Social Welfare"`. Manual Verify: No.
- **`S18` (`paapwd copy.pdf`, P1):** `estimatedBenefit` -> summarize assistive devices & `"once in 5 years"`; `category` -> drop `"Business"`. Manual Verify: No.
- **`S19` (`ppmbocwwb copy.pdf`, P1):** `minAge` -> `60`; `requiredDocuments` -> strip section headers, fix `"workere"`, add `"Any other documents"`; `officialWebsite` -> verify `https://` for `megbocwwb.gov.in/bocw_services`. Manual Verify: HTTPS check.
- **`S20` (`smts-glwb.pdf`, P1):** `occupations` -> `["Migrant Worker"]`; `additionalConditions` -> strip 4 FAQ Q&As; `estimatedBenefit` -> complete `"account through DBT."`; `department` -> add GLWB. Manual Verify: No.

### 5.3 PDF-Extracted `NEEDS_CORRECTION` & Curated Review Schemes (`25` Schemes with PDF/Review Evidence)
- **`E16` (`ehftg copy.pdf`, P1):** Set `gender: ["Female"]`, `education: ["10th Pass"]` (Class 11–12), move hostel/tax exclusions to `exclusions`, add Bhamashah card. Manual Verify: No.
- **`E17` (`grsscgs.pdf`, P1):** Set `gender: ["Female"]`, `education: ["Below 10th"]` (Std I–V), restore Step 01. Manual Verify: No.
- **`E18` (`jms-11and12.pdf`, P1–2):** `casteCategories` -> `["General", "SC", "ST", "OBC"]` (plus SEBC/EBC in notes); `education` -> `["10th Pass"]` (Class XI–XII); unglue Domicile/ID docs. Manual Verify: No.
- **`E19` (`pmyasasvipmsobcebcdnts copy.pdf`, P1–2):** Remove OBC/EBC/DNT inclusion text from `exclusions`; `casteCategories` -> `["OBC"]` (+ EBC/DNT note); `education` -> `["Below 10th"]` (Class IX–X); drop `"Minorities"`. Manual Verify: No.
- **`E20` (`wise-pdf.pdf`, P1–2):** `minAge: 27, maxAge: 60` (fix `maxAge: 26`); complete `estimatedBenefit` (3 yrs + overheads); strip Note from docs; add DST. Manual Verify: No.
- **`H03` (`masgbocwwb.pdf`, P1–2):** `gender: []` (allow male worker claiming ₹6k for wife); `applicationPortal: "https://sanman.gujarat.gov.in/"`; unglue headers/docs. Manual Verify: No.
- **`H04` (`mbabocwwb.pdf`, P1):** `gender: ["Female"]`, `minAge: 18, maxAge: 55`, add 90-day construction work rule, clean `:1` doc headers. Manual Verify: No.
- **`H05` (`PMMVY 2.0`, `schemes.review` #10):** Verified record; map `occupations` to valid model vocabulary & retain `excludedStates: ["Odisha", "Telangana"]` (supported in `Scheme.model.js`). Manual Verify: Confirm Odisha/Telangana status.
- **`M07` (`PM Vishwakarma`, `schemes.review` #15):** Verified record; set `department: "Ministry of Micro, Small and Medium Enterprises"` & map `occupations` (`Self Employed`, `Artisan`). Manual Verify: No.
- **`M09` (`msme-stes.pdf`, P1):** Remove `minAge: 18, maxAge: 25` (trainee age, not MSME); add 3-yr TN residency; split `requiredDocuments[2]`. Manual Verify: Confirm Udyam update.
- **`M10` (`lbssk-spuct.pdf`, P1):** Move eligibility out of `exclusions`; add `minAge: 18` & `occupations`; replace survey URLs with `nskfdc.nic.in` & offline SCA/bank channel. Manual Verify: **Yes** (official NSKFDC scheme URL).
- **`M11` (`sfacfippr.pdf`, P1):** Fix `...StatusCould` URL to TN MSME portal; remove `"Within 6 months"` `processingTime` (deadline); strip FAQ prose from `additionalConditions`. Manual Verify: Portal URL check.
- **`M12` (`epcmrs copy.pdf`, P1):** Fix split/merged docs (`Pvt`/`Ltd`, `Dy.`/`Director`), complete benefit, add >51% SC/ST shareholding. Manual Verify: No.
- **`M13` (`idex.pdf`, P1–4):** Swap `officialWebsite` (`https://idex.gov.in`) & `applicationPortal` (`https://idex.gov.in/challenge-categories`); fix ₹1.5Cr/₹10Cr parsing; merge `AoA/MoA` & `Pvt Ltd` docs. Manual Verify: No.
- **`M14` (`lbssk-suy.pdf`, P1):** Add `minAge: 18` & `occupations`; add Capital Subsidy tiers; replace survey URLs with NSKFDC/offline SCA channel; clean docs. Manual Verify: **Yes** (official NSKFDC URL).
- **`M15` (`myuy.pdf`, P1):** Fix **`50000000000`** INR parsing error (max ₹5,00,000/yr interest subsidy); add `10th Pass` `education`; split Educational+DOB doc; set `applicationPortal: "https://msme.mponline.gov.in/Portal/Services/msme2019/landing.html"`. Manual Verify: Confirm MP active status.
- **`M16` (`peaceifiear copy.pdf`, P1–2):** Set `applicationPortal: "https://www.msmeonline.tn.gov.in/incentives/dea_sub.php?id=New%20Application"`; strip 10 FAQ Q&As from `additionalConditions` & `<200 kb` doc. Manual Verify: No.
- **`M17` (`sfurti.pdf`, P1–3):** Fix `department` -> `"Ministry of Micro, Small and Medium Enterprises (Coir Board)"`; replace table header benefit with ₹8 Cr/intervention summary; merge `MoUs`; add `landOwnership`. Manual Verify: No.
- **`M18` (`sisfs-fi.pdf`, P1–4):** Set `applicationPortal: "https://seedfund.startupindia.gov.in/"` (not `ngodarpan`); fix `5` INR → ₹5 Cr parsing; merge `PoA`/`Aadhaar` docs. Manual Verify: No.
- **`M19` (`ttr.pdf`, P1–2):** Add ₹0.60L interest subsidy to `estimatedBenefit`; add `10th Pass` `education`; split Aadhaar/DOB/Matric & Project Report/FAQ docs. Manual Verify: No.
- **`A11` (`bmfe.pdf`, P1):** `states: []` (pan-India); `department` -> `"Department of Animal Husbandry and Dairying / NDDB"`; add `"50% capital subsidy up to ₹2.00 Cr"`; `officialWebsite: "https://www.nddb.coop/information/establishment-of-breed-multiplication-farms"`. Manual Verify: Confirm NDDB URL.
- **`A12` (`mmky-ntebwa.pdf`, P1–2):** Replace table header benefit with ₹5.6L/₹8.4L subsidies; add `Farmer` & `landOwnership`; add coastal-district & PMMSY exclusions; split `requiredDocuments[2]`. Manual Verify: No.
- **`A13` (`e-nam.pdf`, P1–2):** Fix broken `estimatedBenefit` (list trading & infra benefits); `applicationPortal: "http://enam.gov.in/NAMV2/home/other_register.html"` (check HTTPS); move PAC out of `unverifiedConditions`. Manual Verify: HTTPS URL check.
- **`A14` (`financial-assistance-scheme copy.pdf`, P1–5):** Remove false `Female` & `SC/ST` restrictions; add Export/Quality/Market caps; fix `apeda.gov.in/apedawebsite/What` & `department`. Manual Verify: **Yes** (confirm post-March 2026 15th FC extension).
- **`A18` (`famcofg copy.pdf`, P1):** Fix `"Form 1 & Form"` → `"Form 1 & Form 14"`, strip `.2–.10` doc suffixes, remove false 30-day `processingTime`, add `Mussel-Oyster-1.pdf` as `applicationPortal`. Manual Verify: URL check.
- **`A19` (`sib.pdf`, P1):** Add Canoe (₹7k) & Vessel (₹15k) tiers, add `Fisherman`, remove false 30-day `processingTime`, add `schemes-services/`. Manual Verify: URL check.

### 5.4 `needs_review.json` Schemes Requiring External Official-Source Verification (`19` Schemes)
All `19` schemes below (`H06`–`H20`, `A16`, `A17`, `A20`, `M08`, `M20`) have their core benefits, eligibility, and documents evidenced directly on Page 1–2 of their source PDFs, **but lack complete official website/application portal URLs in the PDF** (`H12`, `H15`, `M08`, `M20` have partial document/contact/bank links only) and require live `.gov.in` / `.nic.in` verification before import:
- **PDF-Supported Fixes + External URL Lookup:**
  - `H06` (`Nikshay Poshan Yojana`), `H07` (`mmpyu.pdf`), `H08` (`mta.pdf` — add ₹6,000 FAQ cash benefit & verify JSY/PMMVY overlap), `H09` (`ts-kerala.pdf`), `H10` (`fmcmp.pdf`), `H11` (`sgfaiweps.pdf` — remove `Business` cat), `H12` (`rtfd copy.pdf` — replace `key_contacts.html`), `H13` (`pbby copy.pdf`), `H14` (`cmfccs.pdf` — verify APST vs Govt employee), `H15` (`dak copy.pdf` — replace `DAJSAl.pdf` with `health.delhigovt.nic.in`), `H16` (`grants-in-aid-to-scst-patients.pdf`), `H17` (`thasp.pdf` — fix `"Insuarance"` typo, add ₹10k travel, verify active status vs PM-JAY), `H18` (`cmchis-tn.pdf` — fix dept & clear bogus exclusion, verify TN URL & sum insured), `H19` (`cmfds.pdf` — remove `Employment` cat, verify Assam NHM URL), `H20` (`mjpjay.pdf` — remove false `Female` gender, fix `12 hours` processingTime, add primary docs, verify `jeevandayee.gov.in`).
  - `A16` (`agfiscmpwa copy.pdf` — remove 90-day `processingTime`, Puducherry Agri URL), `A17` (`nbhm.pdf` — add `occupations`, verify `nbb.gov.in`/`madhukranti.in`), `A20` (`rkvyshfshc copy.pdf` — remove false `Healthcare` cat, verify `soilhealth.dac.gov.in`).
  - `M08` (`hss.pdf` — add `Weaver`, verify Odisha Handloom portal), `M20` (`nhdpccwms.pdf` — move eligibility out of `exclusions`, add DC Handlooms URL).

---

## 6. Realistic Import-Readiness Forecast & Next Steps

### 6.1 Realistic Import-Readiness Estimate
- **Currently Demo/Import-Ready Today (minimal effort):** **14 schemes** (`7` verified DB schemes [after adding `PMAY-U 2.0` docs] + `7` `RELIABLE` PDF schemes [`E01`, `E02`, `E03`, `H02`, `S06`, `S07`, `S08`] after stripping `sourceTraceability` and confirming HTTPS on `E02`).
- **Phase A — PDF-Evidenced Cleanup & Baseline Verification (`+66` schemes → `80` total):**
  - `34` `PARTIAL` schemes with PDF URLs (`E04`–`E15`, `A06`–`A10`, `A15`, `M03`–`M06`, `S09`–`S20`).
  - `24` `NEEDS_CORRECTION` schemes with PDF URLs (`E16`–`E20`, `H03`–`H04`, `A11`–`A14`, `A18`–`A19`, `M09`–`M19`).
  - `6` retained DB baseline schemes (`H01`, `M01`, `M02`, `S01`, `S02`, `S03`) + `2` curated review records (`H05` PMMVY 2.0, `M07` PM Vishwakarma).
- **Phase B — External Official URL & Policy Verification (`+20` schemes → `100` total):**
  - Look up and verify official `.gov.in` / `.nic.in` URLs and active status for the `20` URL-missing schemes (`H06`–`H20` [15 Health], `A16`, `A17`, `A20` [3 Agriculture], `M08`, `M20` [2 MSME]) plus live policy confirmation where flagged (`A14` APEDA post-Mar 2026, `H17` THASP, `M03` SWLHPS, `E15` KALIA).
  - **Realistic Assessment:** Reaching all **100** unique, high-quality schemes across all 5 buckets (`20 × 5`) is **achievable** from the existing corpus **provided** external official URL verification is performed for those **20** URL-missing schemes (plus the `6` DB baseline verifications). Without external URL lookup, Health & Healthcare can only supply **5** URL-bearing schemes (`H01`–`H05`) from the audited set—making external URL verification of the 15 Health `needs_review` records essential rather than lowering quality standards.

### 6.2 Exact Next Steps to Reach 100 Quality-Approved Schemes
1. **Curate & Clean Staging JSON:** Build a clean staging file (e.g., `back/src/data/schemes.curated100.json`) containing the 87 non-DB schemes from this plan, applying the exact field corrections from Section 5, stripping `sourceTraceability`, removing `null`s, and keeping `verificationStatus: "unverified"` until step 3.
2. **Remediate the 13 Retained DB Schemes:** Update the 6 retained baseline records (`H01`, `M01`, `M02`, `S01`, `S02`, `S03`) and populate `S04` (`PMAY-U 2.0`) `requiredDocuments` via an explicit, non-destructive research update in `schemes.normalized.json` (while separately closing/retiring `DB #3` PMUY, `DB #4` PMAY 1.0, and `DB #11` National Scholarship Scheme).
3. **External `.gov.in`/`.nic.in` Verification Pass:** Verify live URLs and active status for the **20** URL-missing records (especially the **15** Health schemes) and verify HTTPS for the `http://`-only portals (`E02`, `A13`, `M12`, `S19`). Mark `sourceVerification.verificationStatus = "verified"` with `sourceUrl` and `verifiedAt` only as each scheme is confirmed.
4. **Dry-Run & Throwaway DB Validation:** Run `seedSchemes.js` / `validateSchemeData.js` against a throwaway local DB (`mongodb://127.0.0.1:27017/claimit_seed_test`) and `--dry-run` against target MongoDB to confirm `100` unique normalized names (`0` duplicates, `0` validation errors, `0` unintended overwrites).
5. **Controlled MongoDB Import & Smoke Test:** Import the verified batch, then verify `GET /api/schemes` (`totalSchemes: 100`), `GET /api/schemes/quality-summary`, Eligibility Engine matching, and AI Discovery (`verified` count = `100`).
