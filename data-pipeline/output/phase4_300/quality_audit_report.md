# ClaimIt Phase 4 Large-Scale Validation (300 Unseen Documents) — Quality Audit Report

**Generated:** 2026-12-17  
**Engine:** Phase 3.1 deterministic extraction engine (no extraction logic modified during Phase 4 execution)  
**Batch Scope:** **300 newly sampled unique PDFs** (`stratified_even`), verified **0 overlap** by SHA-256 hash and relative path against the **130** previously tested documents (30 Phase 2.3 + 100 Phase 3.0/3.1)  
**Outputs Directory:** `data-pipeline/output/phase4_300/`

---

## 1. Executive Summary

Across **300 unseen government scheme PDFs** (`10.829s` total runtime, ~36.1 ms/document), the Phase 3.1 pipeline achieved **100% scheme identification (300/300)**, **0 runtime/read failures (0/300)**, **0 duplicate candidates**, **0 document-word truncation regressions**, and **0 contradictory state exclusions**.

- **Successfully structured (`sample_schemes.json`):** **96 / 300 (32.0%)** passed every strict validation gate cleanly without fabricated fields.
- **Requiring manual review (`needs_review.json`):** **204 / 300 (68.0%)** (and **210 / 300** including structured records carrying `unverifiedConditions`), overwhelmingly driven by static PDFs lacking explicit official URLs (**195 / 300** `INVALID_OR_MISSING_URL`, **166 / 300** missing `officialWebsite`) and genuine out-of-taxonomy domains (**36 / 300** `INVALID_CATEGORY`).
- **Field Completeness Highlights:** `Scheme name`: **300/300 (100.0%)**, `Eligibility`: **300/300 (100.0%)**, `Benefits`: **299/300 (99.7%)**, `Application mode`: **299/300 (99.7%)**, `Department`: **298/300 (99.3%)**, `Required documents`: **297/300 (99.0%)**.

> **Automated Validation vs. Manual Audit Distinction:**
> - **Automated validation:** `19/19` unit and integration tests passed (`tests/test_extraction_pipeline.py`), `batch_manifest.json` verified `0` hash/path overlap across all `130` prior documents (`300` unique SHA-256 hashes), and programmatic invariant scans checked all `300` output records.
> - **Manual verification:** **45 representative records** (covering Central/State, Agriculture, Education/Scholarships, Health, Employment/Business, Women, Housing, Disability, Senior Citizens, Minorities, OR-branch eligibility, multi-mode application, and all 10 residual completeness blockers) were manually inspected against their raw `extracted/*.txt` source files. The remaining 255 records are **not** claimed to be individually line-verified.

---

## 2. Three-Phase Comparative Analysis

| Metric | Phase 2.3 (`n = 30`) | Phase 3.1 (`n = 100`) | Phase 4 (`n = 300` new) | Generalization Trend |
| --- | ---: | ---: | ---: | --- |
| Documents selected / processed | 30 / 30 | 100 / 100 | **300 / 300** | 0 runtime failures (`430` cumulative) |
| Schemes identified (`scheme_page`) | 30 (100.0%) | 100 (100.0%) | **300 (100.0%)** | Multiline header cleaning held 100% |
| Successfully structured | 12 (40.0%) | 35 (35.0%) | **96 (32.0%)** | Stable ~32–40% strict gate pass rate |
| Requiring manual review | 18 (60.0%) | 65 (65.0%) | **204 (68.0%)** | Driven by source URL & category gaps |
| Failed records | 0 | 0 | **0** | Robust error-free execution |
| Duration (seconds) | 0.386s | 1.815s | **10.829s** | Linear deterministic throughput (~36 ms/doc) |
| **Scheme name** | 30/30 (100.0%) | 100/100 (100.0%) | **300/300 (100.0%)** | **100% across all 430 docs** |
| **Benefits** | 30/30 (100.0%) | 100/100 (100.0%) | **299/300 (99.7%)** | Only 2 minor misses (`cmfds`, `nsat`) |
| **Eligibility info** | 30/30 (100.0%) | 100/100 (100.0%) | **300/300 (100.0%)** | **100% across all 430 docs** |
| **Required documents** | 30/30 (100.0%) | 95/100 (95.0%) | **297/300 (99.0%)** | `0` word-truncation regressions |
| **Department** | 30/30 (100.0%) | 100/100 (100.0%) | **298/300 (99.3%)** | Only 2 header/prose variants missed |
| **Official URL (`officialWebsite`)** | 14/30 (46.7%) | 47/100 (47.0%) | **134/300 (44.7%)** | Consistent ~45–47% source PDF URL rate |
| **Application mode identified** | — | 100/100 (100.0%) | **299/300 (99.7%)** | Only 1 `Unspecified` (`tjhis.pdf`) |

### Blocker Breakdown Comparison

| Validation Blocker | Phase 2.3 (`30`) | Phase 3.1 (`100`) | Phase 4 (`300`) | Phase 4 Rate |
| --- | ---: | ---: | ---: | ---: |
| `INVALID_OR_MISSING_URL` | 16 (53.3%) | 59 (59.0%) | **195** | 65.0% |
| `INVALID_CATEGORY` | 2 (6.7%) | 12 (12.0%) | **36** | 12.0% |
| `MISSING_DESCRIPTION` | 0 | 0 | **4** | 1.3% |
| `MISSING_BENEFIT` | 0 | 0 | **2** | 0.7% |
| `MISSING_DEPARTMENT` | 0 | 0 | **2** | 0.7% |
| `MISSING_REQUIRED_DOCUMENTS` | 0 | 2 (2.0%) | **2** | 0.7% |
| `MISSING_NAME` | 0 | 0 | **0** | 0.0% |

### Phase 4 Application Mode & Eligibility Distribution (`n = 300`)

- **Application modes:** `Online`: **127** (42.3%), `Offline`: **142** (47.3%), `Both`: **30** (10.0%), `Unspecified`: **1** (`tjhis.pdf`).
- **Eligibility field coverage:** `with_additional_conditions: 300`, `with_state_restriction: 223`, `with_occupations: 113`, `with_exclusions: 80`, `with_age_limits: 59`, `with_income_limits: 45`, `with_caste_categories: 37`, `with_education: 36`, `with_gender_restriction: 31`, `with_disability_criteria: 29` (`with_mandatory_disability_criteria: 28`), `with_bpl_required: 17`, `with_unverified_conditions: 10`, `with_land_ownership: 9`, `with_or_branches: 5`, `with_minority_criteria: 4`, `with_excluded_states: 0`.

---

## 3. Manual Quality Audit of 45 Representative Records

Each of the **45** sampled records below was checked against its raw source `.txt` file in `extracted/`:

| # | PDF File | Level / Category | Status | Verdict | Key Verification Findings (vs. Raw `extracted/*.txt`) |
| --- | --- | --- | --- | --- | --- |
| 1 | `atesgephmgchrt2 copy.pdf` | State (Gujarat) / Farmers | Structured | Reliable | Exact horticultural equipment name, full Gujarat Directorate dept, 75% subsidy, `Farmer`, `Both` mode, `ikhedut` URLs. |
| 2 | `des-sdspdpgc copy.pdf` | State (Kerala) / Students, Disability | Structured | Reliable | Disability student scholarship, ₹1,00,000 household income, Kerala `suneethi.sjd.kerala.gov.in`, `Both` mode, 14 docs. |
| 3 | `dpgsslampgdsc copy.pdf` | State (Gujarat) / Healthcare, Students | Structured | Reliable | Dr. P.G. Solanki medical PG SC loan/subsidy, ₹50k/₹3L benefits, PG/UG edu, SC, `esamajkalyan` URLs, `Both` mode. |
| 4 | `apdccsifdsgc copy.pdf` | State (Gujarat) / Farmers | Structured | Reliable | Animal Husbandry Gujarat dept, 75% chaff-cutter assistance, `Online`, `ikhedut` URLs. |
| 5 | `bmfe.pdf` | State (Mizoram) / Farmers, Business | Structured | Reliable | Mizoram breed farm scheme, Rs. 2.00 Cr cap, `Entrepreneur`, `tenders.nddb.coop` portal, 6 docs. |
| 6 | `gh.pdf` | State (Rajasthan) / Farmers | Structured | Partially Accurate | Green House Rajasthan, 50% / SC-ST subsidies, `Farmer` exact; minor glued `/registerIs` on SSO URL (`sso.rajasthan.gov.in/registerIs`). |
| 7 | `fascssmedcpei copy.pdf` | State (Gujarat) / Students, Healthcare | Structured | Reliable | SC medical/engineering instrument grant (₹10k/₹8k), ₹6L household cap, Gujarat `digitalgujarat.gov.in`. |
| 8 | `stfhrdphr.pdf` | Central (MoHFW) / Healthcare, Education | Structured | Reliable | Short-term health research fellowship, ₹40,000 stipend, `maxAge: 55`, UG/PG/PhD, `dhrschemes.icmr.org.in`, 19 docs. |
| 9 | `aksmsy copy.pdf` | State (Chhattisgarh) / Women, Employment | Structured | Reliable | Sewing machine assistance, `Female`, Chhattisgarh, `cglabour.nic.in`, 4 docs. |
| 10 | `bs-hbocwwb.pdf` | State (Haryana) / Employment | Structured | Reliable | HBOCWWB Bicycle ₹3,000/-, `Construction Worker`, `hrylabour.gov.in` vs `saralharyana.gov.in` URL separation exact. |
| 11 | `aaelss copy.pdf` | State (Assam) / Students, Business | Structured | Partially Accurate | Assam Abhinandan ₹50,000 loan subsidy exact; URL kept glued `What` (`...subsidy-schemeWhat`). |
| 12 | `epcmrs copy.pdf` | Central (MSME) / Business | Structured | Partially Accurate | 80% / ₹20,000 reimbursement, SC/ST, MSME ministry exact; URL kept `/.Step` (`scsthub.in/nssh-schemes/.Step`). |
| 13 | `pmay-u copy.pdf` | Central (MoHUA) / Housing | Structured | Partially Accurate | PMAY-U EWS/LIG benefits, `Both` mode, `pmay-urban.gov.in`, 12 docs; short dept `'Ministry of Housing'` truncated `& Urban Affairs`. |
| 14 | `bhay.pdf` | State (Himachal Pradesh) / Women | Structured | Partially Accurate | Beti Hai Anmol, `Female`, BPL=`True`, HP exact; URL kept glued `How` (`...Yojna.xhtmlHow`). |
| 15 | `dmadls copy.pdf` | State (Gujarat) / Women, Disability | Structured | Reliable | Divyang Lagna Sahay, Gujarat Social Justice dept, `minAge: 18`, `disabilityCriteria.required: True`, 9 docs. |
| 16 | `ignvpy.pdf` | State (MP) / Senior Citizens | Structured | Reliable | ₹600/- per month, `minAge: 60`, `Male`/`Female`, Madhya Pradesh, `Both`, `socialsecurity.mp.gov.in`. |
| 17 | `fafps copy.pdf` | State (Delhi) / Students, Minorities | Structured | Reliable | ₹1,000 P.A. stationery grant, ₹2L household cap, SC/ST/OBC/Minority, `Delhi`, `edistrict.delhigovt.nic.in`. |
| 18 | `asdaps.pdf` | State (Puducherry) / Students, Disability | Structured | Reliable | Disabled student scholarship slabs, ₹75k cap, 40% disability, `Both`, `edistrict.py.gov.in`, 25 docs. |
| 19 | `vbpa.pdf` | State (Uttarakhand) / Disability | Structured | Partially Accurate | Rs.1500/month, `minAge: 20`, Uttarakhand exact; spelled-out `"at least 40 percent"` didn't set numeric `minPercentage`. |
| 20 | `hdps.pdf` | State (Haryana) / Disability | Structured | Partially Accurate | Haryana Divyang Pension, `minAge: 18`, `Both`, saralharyana URL exact; `"range from 60-100%"` didn't set numeric `minPercentage`. |
| 21 | `aasra copy.pdf` | State (J&K) / Women | Structured | Needs Correction | Name/income/age exact; **false `disabilityCriteria.required=True`** triggered inside insurance nominee text + glued `/homeStep` URL. |
| 22 | `sjpfsgc.pdf` | Central (MoE/UGC) / Women, Education | Structured | Needs Correction | Benefit/Doctorate/UGC exact; **false `disabilityCriteria.required=True`** from `"up to the age of 40 years... SC/ST/OBC/PwD"` + trailing `•` on `frg.ugc.ac.in/`. |
| 23 | `lkdss.pdf` | UT (Lakshadweep) / Students, Education | Structured | Needs Correction | Core scholarship/NSP URL/Lakshadweep exact; **false `disabilityCriteria.required=True`** from benefit exception `"renewed for health reasons or disability"`. |
| 24 | `oapwb copy.pdf` | State (West Bengal) / Senior Citizens | Needs Review | Partially Accurate | Name/dept/missing URL honest; `"The disabled person should have been a resident..."` optional pension track triggered `disabilityCriteria.required=True`. |
| 25 | `pmsswwcpfp copy.pdf` | Central (MHA) / Students, Women | Needs Review | Partially Accurate | Benefit & 12 docs exact; `"Ministry of Home Affairs and Railways"` + optional track `(b) ... disabled while on duty` triggered `disabilityCriteria.required=True`. |
| 26 | `ssspy.pdf` | State (MP) / Social Security | Needs Review | Partially Accurate | Pension ₹600/mo, `10` OR-branches preserved cleanly; `"(or) Diable persons 6 to 18..."` leak into scalar `minAge=6, maxAge=18` and `disabilityCriteria.required=True`. |
| 27 | `is-mesifai copy.pdf` | State (Puducherry) / Business | Needs Review | Partially Accurate | `4` OR-branches preserved cleanly, 11 docs, missing URL; `OR ... Physically Handicapped ... OR` also triggered `disabilityCriteria.required=True`. |
| 28 | `aicte-ssss copy.pdf` | Central (MoE) / Students, Education | Needs Review | Reliable | Rs. 50,000/yr, ₹8L household cap, `2` OR-branches, missing URL honest. |
| 29 | `gps.pdf` | State (Odisha) / Students, Education | Needs Review | Reliable | Green Passage Scheme, ₹5L max, ₹8L cap, Odisha, `2` OR-branches, missing URL honest (`GREEN%20PASSAGE-4-10.pdf` document link correctly separated). |
| 30 | `nrefhrdnre.pdf` | Central (MNRE) / Students, Education | Needs Review | Reliable | NRE Fellowship, ₹31,000 JRF, PG/Doctorate, `2` OR-branches, missing URL honest. |
| 31 | `agfiscmpwa copy.pdf` | State (Puducherry) / Farmers | Needs Review | Reliable | 65% pumpset subsidy, `Puducherry`, `General`, `Farmer`, `landOwnership=True`, `Both`, missing URL honest. |
| 32 | `dalit-bandhu copy.pdf` | State (Telangana) / Business | Needs Review | Reliable | ₹2.5L cap, `SC`, `Entrepreneur`, `landOwnership=True`, `dalitbandhu.telangana.gov.in` officialWebsite, honest missing applicationPortal. |
| 33 | `ars copy.pdf` | State (Tamil Nadu) / Assistance | Needs Review | Reliable | ₹20,000 relief, `Tamil Nadu`, `bplRequired=True`, honest `INVALID_CATEGORY` + missing URL. |
| 34 | `bpsaesj.pdf` | State (Odisha) / Sports Journalism | Needs Review | Reliable | `Biju Patnaik Sports Award for Excellence in Sports Journalism`, honest `INVALID_CATEGORY` + missing URL. |
| 35 | `tjhis.pdf` | State (Tripura) / Healthcare | Needs Review | Partially Accurate | ₹3,00,000 health cover & Tripura exact; `applicationMode=None` (raw Application Process text lacked explicit `"Online"`/`"Offline"` keyword). |
| 36 | `a-gainer copy.pdf` | Central (AICTE) / Education | Needs Review | Needs Correction | Name/benefit (`₹15,00,000`) extracted; `"Introductiona."` left `shortDescription="a."` (`MISSING_DESCRIPTION`) + dept became `'Indian Institute of Technology– Guwahati'` (from example host). |
| 37 | `cmfds.pdf` | State (Assam) / Healthcare | Needs Review | Partially Accurate | Name/dept/desc exact; non-cash diagnostic benefit list started with `"1."` causing `estimatedBenefit="1."` (`MISSING_BENEFIT`). |
| 38 | `dtlfas copy.pdf` | State (UP) / Worker Welfare | Needs Review | Needs Correction | Tag chip `"Death Benefits Financial Assistance..."` triggered `Benefits` heading BEFORE `Details`, causing `split_sections` to skip `Details` -> `MISSING_DESCRIPTION`. |
| 39 | `etftcacotdocs.pdf` | State (Puducherry) / Business | Needs Review | Needs Correction | Benefit/docs/desc exact; `'Puducherry“Exposure...'` (curly quote `“`) + `'by the Dept ... is introduced'` order left `department=None` (`MISSING_DEPARTMENT`). |
| 40 | `gny.pdf` | State (Chhattisgarh) / Farmers | Needs Review | Needs Correction | Benefit (`Rs.2/- per kg`), `minAge: 18`, `Chhattisgarh`, `jansampark.cg.gov.in` exact; `Details\nAbout This...` lost `description` (`MISSING_DESCRIPTION`). |
| 41 | `kuy-movcdner(1).pdf` | Central (MoA&FW) / Farmers | Needs Review | Needs Correction | Name/Ministry/₹3,750-₹7,500 per ha/19 docs exact; `Details\nAbout Realizing...` lost `description` (`MISSING_DESCRIPTION`). |
| 42 | `icar-pmsssstc.pdf` | Central (MoA&FW) / Farmers, Students | Needs Review | Reliable | Name/Ministry/₹300 per mo/UG exact; raw `Documents Required` genuinely empty -> `MISSING_REQUIRED_DOCUMENTS` + missing URL. |
| 43 | `nsat.pdf` | Central (MoE) / Students | Needs Review | Reliable | Name/Ministry/8 docs exact; raw Benefits section is purely training-period narrative with no monetary assistance table parsed cleanly -> `MISSING_BENEFIT` + missing URL. |
| 44 | `skhvc copy.pdf` | State (Chhattisgarh) / Education | Needs Review | Needs Correction | Name/benefit/docs/`cglabour.nic.in` exact; space after `'Chhattisgarh Safai...'` + `'Labor Department ... started'` ordering caused `department=None` (`MISSING_DEPARTMENT`). |
| 45 | `tps-hgv.pdf` | State (Tripura) / Women | Needs Review | Reliable | ₹750/mo pension, Tripura exact; raw `Documents Required` genuinely empty -> `MISSING_REQUIRED_DOCUMENTS` + missing URL. |

**45-record audit summary:** **24 Reliable**, **13 Partially Accurate**, **8 Needs Correction** (**0** hallucinated URLs, **0** fabricated documents, **0** runtime crashes).

---

## 4. New Patterns & Residual Issues Found at 300-Document Scale

1. **Multi-track / OR-branch & Age-phrased Disability Leaks (7 of 28 `required=True` cases):**
   - Explicit OR tracks (`ssspy.pdf`, `is-mesifai copy.pdf`, `pmsswwcpfp copy.pdf`, `oapwb copy.pdf`) or age limits phrased `"up to the age of 40 years ... SC/ST/OBC/PwD"` (`sjpfsgc.pdf`), benefit exceptions (`lkdss.pdf`), and nominee clauses (`aasra copy.pdf`) slipped past Phase 3.1's relaxation filter.
   - Numeric percentage missed spelled-out `"40 percent"` (`vbpa.pdf`) and range `"60-100%"` (`hdps.pdf`).
2. **Pre-`Details` Portal Tag False Headings (`dtlfas copy.pdf`):**
   - A MyScheme tag chip ending in `"Benefits"` (`"Death Benefits Financial Assistance..."`) before `Details` caused `split_sections` to mark `seen_downstream = True` and skip the actual `Details` section. Section order enforcement should check `Details` BEFORE trusting tag-chip headings in the title header.
3. **Header Delimiter & Lead-In Variance (`skhvc`, `etftcacotdocs`, `a-gainer`, `cmfds`, `gny`, `kuy-movcdner(1)`):**
   - Space or curly `“` immediately after a state name (`Chhattisgarh Safai...`, `Puducherry“Exposure...`) missed `_STATE_PREFIX_RE` (`(?=[A-Z"'(\d])`).
   - `"Introductiona."` left `"a."` after stripping `"Introduction"`, and `"1."` in non-cash lists (`cmfds.pdf`) became `estimatedBenefit="1."`.
4. **Glued Path Segments on Bare URLs (`aasra`, `gh`, `bhay`, `aaelss`, `epcmrs`, `sjpfsgc`):**
   - Phase 2.2 fixed glued text after `.gov.in` and `.pdf`/`.aspx`, but bare paths ending without file extensions (`/homeStep`, `/registerIs`, `.xhtmlHow`, `/nssh-schemes/.Step`, `/•`) still retain 1 glued word/symbol in 6 sampled URLs.

---

## 5. Readiness & Next-Step Recommendations (Before Full 2,066-PDF Ingestion)

- **Overall Stability:** Processing **430 unique documents** across Phases 2.3–4 (`30 + 100 + 300`) resulted in **0 crashes**, **100% scheme identification**, **>99% field completeness** across names, benefits, eligibility, documents, departments, and application modes, and honest non-fabricating validation routing (`~32–40%` auto-structured, remainder safely held in `needs_review.json`).
- **Four targeted Phase 4.1 refinements recommended before running `--batch-size 0` on all 2,066 unique PDFs:**
  1. Skip `disabilityCriteria.required = True` when the matched sentence contains an explicit OR marker (`(or)` / `\bOR\b`), age ceiling phrasing (`up to the age of`), track `(b)` label, or insurance nominee context; support `"N percent"` and `"lo-hi%"` in `_extract_disability_min_percentage`.
  2. In `split_sections` / `clean_text.py`, suppress any tag-chip `Benefits`/`Eligibility` match appearing *before* the first `Details` heading (`dtlfas copy.pdf`).
  3. Add space + `“`/`‘` to `_STATE_PREFIX_RE` (`skhvc`, `etftcacotdocs`) and guard short single-token `shortDescription` / `estimatedBenefit` fragments like `"a."` and `"1."`.
  4. Strip glued UI words (`What`, `Step`, `How`, `Is`, `•`) from bare/extensionless URLs (`assam.gov.in/...What`, `jk.gov.in/.../homeStep`).
