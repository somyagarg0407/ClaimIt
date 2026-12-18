# ClaimIt — Phase 5.1: Final 60 Demo-Ready Schemes Selection Report

**Generated:** 2026-12-18  
**Output Directory:** `data-pipeline/output/phase5_final_60/`  
**Mode:** Strictly isolated staging selection — `phase5_staging/` unmodified, zero MongoDB writes, zero seed executions, zero backend/frontend code edits.

---

## 1. Executive Summary

- **Total Selected Schemes (`final_60_schemes.json`):** **60** (12 unique schemes in each of the 5 target categories; **60 unique normalized names**).
- **Officially Verified (`OFFICIALLY_VERIFIED` / `verificationStatus: "verified"`):** **35 / 60**
- **PDF-Supported Awaiting External Verification (`PDF_SUPPORTED` / `verificationStatus: "unverified"`):** **25 / 60**
- **Unresolved Included (`PENDING_VERIFICATION` / `NEEDS_MANUAL_REVIEW`):** **0 / 60**
- **Mongoose Schema + HTTPS + Null + Non-Empty Documents Compatibility:** **60 / 60 (`100%`) PASSED**
- **Existing MongoDB Database Overlap (`13` retained flagship schemes):** **13** matched in-place (preserving `_id` strategy; 0 duplicate conflicts with the 4 excluded DB records) + **47** net-new schemes.
- **Remaining Excluded / Deferred Schemes (`remaining_40_schemes.json`):** **40**

## 2. Category-Wise Breakdown

| Category | Selected | `OFFICIALLY_VERIFIED` (`verified`) | `PDF_SUPPORTED` (`unverified`) | Required Docs >= 1 | Mongoose Pass |
|---|---:|---:|---:|---:|---:|
| **Education & Scholarships** | **12** | 1 | 11 | 12 / 12 | 12 / 12 |
| **Health & Healthcare** | **12** | 12 | 0 | 12 / 12 | 12 / 12 |
| **Agriculture & Farmers Welfare** | **12** | 9 | 3 | 12 / 12 | 12 / 12 |
| **Entrepreneurship & MSME** | **12** | 8 | 4 | 12 / 12 | 12 / 12 |
| **Social Welfare** | **12** | 5 | 7 | 12 / 12 | 12 / 12 |
| **Total** | **60** | **35** | **25** | **60 / 60** | **60 / 60** |

---

## 3. Phase 5.1 Independent Official Resolutions (Upgrading Health & Enriching `M07`)

Because Phase 5 staging had only **11** non-pending Health schemes (`8 OFFICIALLY_VERIFIED` + `3 PDF_SUPPORTED`), 4 `PENDING_VERIFICATION` Health candidates and 1 document-empty verified MSME candidate were independently resolved in `phase5_final_60/` against live `.gov.in` / `.nic.in` sources (`2026-12-18`):

1. **`H06` Nikshay Poshan Yojana (NPY):** Upgraded `PENDING_VERIFICATION` → **`OFFICIALLY_VERIFIED`**. Resolved 4 official MoHFW/NTEP/PIB required documents (Aadhaar/Photo ID, Aadhaar-seeded or family bank passbook, active mobile number, TB diagnostic/Ni-kshay Patient ID) and verified `₹1,000/month` DBT rules (`nikshay.in`, `mohfw.gov.in`, `pib.gov.in`).
2. **`H17` Janani Suraksha Yojana (JSY):** Upgraded `PENDING_VERIFICATION` → **`OFFICIALLY_VERIFIED`**. Resolved 7 official NHM/state required documents (MCP/MCH card, JSY card, Aadhaar, Aadhaar-linked bank/post office passbook, discharge slip, BPL/SC/ST certificates), corrected launch date to `2005-04-12` (fixing myScheme `2025` anomaly), and documented LPS/HPS + institutional age/parity relaxation (`nhm.gov.in`, `pib.gov.in`).
3. **`H11` Goa Labour Welfare Board Spectacles Assistance (`sgfaiweps.pdf`):** Upgraded `PENDING_VERIFICATION` → **`OFFICIALLY_VERIFIED`**. Confirmed offline *Scheme-V* prescription form hosting via Goa Department of Labour & Employment (`https://labour.goa.gov.in`, `https://goa.gov.in`).
4. **`H07` Mukhyamantri Mahila Poshan Yojana (`mmpyu.pdf`):** Upgraded `PENDING_VERIFICATION` → **`OFFICIALLY_VERIFIED`**. Verified offline Anganwadi Centre registration & supplementary nutrition under Uttarakhand WECD (`https://wecduk.in`, `https://uk.gov.in`, UMANG).
5. **`M07` PM Vishwakarma Yojana:** Already `OFFICIALLY_VERIFIED`; resolved its empty `requiredDocuments: []` gap with 5 official registration documents verified via `pmvishwakarma.gov.in` / SIDBI / PIB guidelines.

---

## 4. Selected 60 Schemes — Complete Audit Matrix

### Education & Scholarships (`12`)

| ID | Scheme Name | Mongoose Categories | Quality Class | Verif. Status | Source PDF & Pages | Official URLs | Elig. Completeness | Benefit Summary | Req. Docs | DB Overlap | Mongoose |
|---|---|---|---|---|---|---|---|---|---:|---|---|
| `E15` | KALIA Scholarship (Krishi Vidya Nidhi Yojana) | Students, Education, Farmers | `OFFICIALLY_VERIFIED` | `verified` | `kalias.pdf` (Pages 1–2) | https://scholarship.odisha.gov.in/ | 5 dims (states, occupations, education, exclusions...) | Full reimbursement of compulsory tuition, annual, one-time, and hostel fees... | 9 docs (Complete) | Net-New | PASS |
| `E19` | PM-YASASVI: Pre-Matric Scholarship for OBC, EBC and DNT Students | Students, Education | `PDF_SUPPORTED` | `unverified` | `pmyasasvipmsobcebcdnts copy.pdf` (Pages 1–2) | https://scholarships.gov.in/ | 8 dims (occupations, casteCategories, education, maxAnnualIncome...) | Coverage Value of Scholarship:The students shall be given a consolidated ac... | 9 docs (Complete) | Net-New | PASS |
| `E20` | WISE Post-Doctoral Fellowship | Students, Education, Women | `PDF_SUPPORTED` | `unverified` | `wise-pdf.pdf` (Pages 1–2) | https://onlinewosa.gov.in/ | 6 dims (gender, education, maxAge, exclusions...) | Fellowship of ₹55,000/month + HRA, Research Grant ₹2.0 Lakhs/annum, small e... | 10 docs (Complete) | Net-New | PASS |
| `E08` | Prime Minister's Scholarship Scheme for Railway Protection Force | Students, Education | `PDF_SUPPORTED` | `unverified` | `pmssrpf copy.pdf` (Pages 1–2) | https://scholarships.gov.in/ | 4 dims (occupations, education, exclusions, additionalConditions) | Monthly scholarship for 2–5 years: ₹2,500/month for male students and ₹3,00... | 7 docs (Complete) | Net-New | PASS |
| `E13` | West Bengal Student Credit Card Scheme | Students, Education | `PDF_SUPPORTED` | `unverified` | `wbsccs.pdf` (Page 1) | https://www.wb.gov.in ; portal: https://wbscc.wb.gov.in | 5 dims (states, occupations, education, additionalConditions...) | Education loan up to ₹10,00,000/- at 4% simple annual interest after subven... | 12 docs (Complete) | Net-New | PASS |
| `E14` | Dr. Panjabrao Deshmukh Hostel Maintenance Allowance | Students, Education | `PDF_SUPPORTED` | `unverified` | `drpdhma copy.pdf` (Page 1) | https://mahadbt.maharashtra.gov.in/ | 6 dims (states, occupations, education, maxAnnualIncome...) | Hostel maintenance allowance for 10 months: ₹3,000/year (metro/regional) or... | 10 docs (Complete) | Net-New | PASS |
| `E01` | Assam Abhinandan Education Loan Subsidy Scheme | Students, Education | `PDF_SUPPORTED` | `unverified` | `aaelss copy.pdf` (Page 1) | https://assam.gov.in/assam-abhinandan-education-loan-subsidy-scheme | 4 dims (states, occupations, education, additionalConditions) | The govt. will provide a loan subsidy of up to ₹ 50,000/- per student. | 9 docs (Complete) | Net-New | PASS |
| `E05` | Educational Assistance For Children Of Victims Of Crime | Students, Education | `PDF_SUPPORTED` | `unverified` | `eacvc copy.pdf` (Page 1) | https://suneethi.sjd.kerala.gov.in | 7 dims (states, occupations, education, maxAnnualIncome...) | Annual educational assistance for children/dependents of crime victims: Cla... | 10 docs (Complete) | Net-New | PASS |
| `E06` | Lakshadweep Scholarship Scheme | Students, Education | `PDF_SUPPORTED` | `unverified` | `lkdss.pdf` (Page 1) | https://scholarships.gov.in/ | 6 dims (states, occupations, education, disabilityCriteria...) | Monthly scholarship ₹200–₹3,000/month (Primary ₹600 to PG Med/Engg/PhD ₹3,0... | 7 docs (Complete) | Net-New | PASS |
| `E10` | Savitribai Phule Scholarship For V.J.N.T. And S.B.C. Girl Students Studying In 5th To 7th Standard | Students, Education, Women | `PDF_SUPPORTED` | `unverified` | `spsvsgs.pdf` (Pages 1–2) | https://mahadbt.maharashtra.gov.in/ | 7 dims (gender, states, occupations, casteCategories...) | The beneficiary is provided ₹ 60/-per month, i.e. ₹ 600/- for ten months. | 10 docs (Complete) | Net-New | PASS |
| `E16` | Economic Help To Tribal Girls For Higher Education (Class 11 & 12) | Students, Education, Women | `PDF_SUPPORTED` | `unverified` | `ehftg copy.pdf` (Page 1) | https://sso.rajasthan.gov.in/signin | 7 dims (gender, states, occupations, casteCategories...) | Rs. 3,500/- One time and fully in July | 6 docs (Complete) | Net-New | PASS |
| `E17` | Grant Of Retention Scholarship to Scheduled Caste Girl Students | Students, Education, Women | `PDF_SUPPORTED` | `unverified` | `grsscgs.pdf` (Page 1) | https://scholarships.gov.in/ | 8 dims (gender, states, occupations, casteCategories...) | The scholarship shall be granted for 10 months in an academic year at the f... | 7 docs (Complete) | Net-New | PASS |

### Health & Healthcare (`12`)

| ID | Scheme Name | Mongoose Categories | Quality Class | Verif. Status | Source PDF & Pages | Official URLs | Elig. Completeness | Benefit Summary | Req. Docs | DB Overlap | Mongoose |
|---|---|---|---|---|---|---|---|---|---:|---|---|
| `H01` | Ayushman Bharat (PM-JAY) | Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://pmjay.gov.in ; portal: https://beneficiary.nha.gov.in/ | 4 dims (maxAge, gender, casteCategories, additionalConditions) | Cashless secondary and tertiary hospitalization health cover of up to ₹5,00... | 4 docs (Complete) | Existing DB (updateOne) | PASS |
| `H05` | Pradhan Mantri Matru Vandana Yojana (PMMVY 2.0) | Women, Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Research Review + Official Source) | https://pmmvy.wcd.gov.in/ | 4 dims (minAge, gender, occupations, excludedStates) | ₹5,000 for 1st live birth (₹3,000 + ₹2,000 in 2 installments); ₹6,000 in a ... | 5 docs (Complete) | Net-New | PASS |
| `H06` | Nikshay Poshan Yojana (NPY) | Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Research Review + Official Source) | https://www.nikshay.in | 1 dims (additionalConditions) | ₹1,000/month financial assistance for nutritional support to each notified ... | 4 docs (Complete) | Net-New | PASS |
| `H17` | Janani Suraksha Yojana (JSY) | Healthcare, Women | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Research Review + Official Source) | https://nhm.gov.in | 2 dims (gender, additionalConditions) | Cash assistance for institutional delivery in government or accredited priv... | 7 docs (Complete) | Net-New | PASS |
| `H09` | Thalolam Scheme | Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `ts-kerala.pdf` (Page 1) | https://socialsecuritymission.kerala.gov.in | 5 dims (states, maxAge, bplRequired, additionalConditions...) | Free medical treatment across 12 designated government/empanelled hospitals... | 8 docs (Complete) | Net-New | PASS |
| `H11` | Scheme for Grant of Financial Assistance to Industrial Workers/Employee for Purchase of Spectacles | Healthcare, Employment | `OFFICIALLY_VERIFIED` | `verified` | `sgfaiweps.pdf` (Page 1) | https://labour.goa.gov.in | 3 dims (states, occupations, additionalConditions) | Financial assistance up to ₹2,000/- for spectacles (frame + lens), repeatab... | 6 docs (Complete) | Net-New | PASS |
| `H13` | Pravasi Bharatiya Bima Yojana | Healthcare, Employment, Disability | `OFFICIALLY_VERIFIED` | `verified` | `pbby copy.pdf` (Page 1) | https://www.mea.gov.in ; portal: https://www.emigrate.gov.in | 3 dims (minAge, maxAge, additionalConditions) | ₹10,00,000 accidental death/permanent total disability cover; ₹1,00,000 med... | 2 docs (Complete) | Net-New | PASS |
| `H15` | Delhi Arogya Kosh | Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `dak copy.pdf` (Page 1) | https://health.delhi.gov.in | 4 dims (states, maxAnnualIncome, incomeBasis, additionalConditions) | Financial assistance up to ₹5,00,000/- for treatment of major illnesses/sur... | 10 docs (Complete) | Net-New | PASS |
| `H18` | Chief Minister’s Comprehensive Health Insurance Scheme - Tamil Nadu | Healthcare, Disability | `OFFICIALLY_VERIFIED` | `verified` | `cmchis-tn.pdf` (Page 1) | https://www.cmchistn.com | 3 dims (states, disabilityCriteria, additionalConditions) | Comprehensive cashless medical and surgical health insurance coverage up to... | 3 docs (Complete) | Net-New | PASS |
| `H19` | Chief Minister’s Free Diagnostic Services | Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `cmfds.pdf` (Page 1) | https://nhm.assam.gov.in | 2 dims (states, additionalConditions) | To provide essential diagnostic services free of cost to all patients visit... | 2 docs (Complete) | Net-New | PASS |
| `H20` | Mahatma Jyotirao Phule Jan Arogya Yojana | Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `mjpjay.pdf` (Pages 1–2) | https://www.jeevandayee.gov.in | 2 dims (states, additionalConditions) | Cashless hospitalization cover up to ₹1,50,000/- per family per year (enhan... | 2 docs (Complete) | Net-New | PASS |
| `H07` | Mukhyamantri Mahila Poshan Yojana | Women, Healthcare | `OFFICIALLY_VERIFIED` | `verified` | `mmpyu.pdf` (Page 1) | https://wecduk.in | 3 dims (gender, states, additionalConditions) | Supplementary nutrition (2 days per week): Eggs, OR Dates (Khajoor) as an a... | 3 docs (Complete) | Net-New | PASS |

### Agriculture & Farmers Welfare (`12`)

| ID | Scheme Name | Mongoose Categories | Quality Class | Verif. Status | Source PDF & Pages | Official URLs | Elig. Completeness | Benefit Summary | Req. Docs | DB Overlap | Mongoose |
|---|---|---|---|---|---|---|---|---|---:|---|---|
| `A01` | PM Kisan Samman Nidhi | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://pmkisan.gov.in/ ; portal: https://pmkisan.gov.in | 5 dims (minAge, maxAge, gender, occupations...) | ₹6,000/annum per farmer family in 3 equal installments of ₹2,000 every 4 mo... | 3 docs (Complete) | Existing DB (updateOne) | PASS |
| `A02` | Pradhan Mantri Krishi Sinchayee Yojana: Per Drop More Crop (PMKSY-PDMC) | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://www.myscheme.gov.in/schemes/pmksypdmc | 4 dims (occupations, additionalConditions, landOwnership, exclusions) | DBT subsidy for BIS-marked micro-irrigation systems, water harvesting struc... | 7 docs (Complete) | Existing DB (updateOne) | PASS |
| `A03` | Kisan Credit Card (KCC) | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://www.myscheme.gov.in/schemes/kcc | 3 dims (occupations, additionalConditions, landOwnership) | Revolving short-term & long-term institutional agricultural credit up to ba... | 7 docs (Complete) | Existing DB (updateOne) | PASS |
| `A04` | Cluster Mei Bagwani Ki Yojana | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://www.myscheme.gov.in/schemes/cmbky | 5 dims (states, occupations, additionalConditions, landOwnership...) | ₹1,00,000/acre for standard horticulture crops (₹65,000 + ₹35,000) or ₹2,00... | 5 docs (Complete) | Existing DB (updateOne) | PASS |
| `A05` | Kisan Parivahan Yojana (Gujarat) | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://ikhedut.gujarat.gov.in/ | 2 dims (states, occupations) | 35% of vehicle cost or ₹75,000 (whichever is lower) for Small, Marginal, Wo... | 7 docs (Complete) | Existing DB (updateOne) | PASS |
| `A14` | Agri-Clinics And Agri-Business Centres Scheme | Farmers, Students, Business, Employment | `OFFICIALLY_VERIFIED` | `verified` | `acandabc copy.pdf` (Pages 1–2) | https://www.agriclinics.net ; portal: https://acabcmis.gov.in | 6 dims (occupations, education, minAge, maxAge...) | Free 45-day residential entrepreneurship training & handholding, bank start... | 5 docs (Complete) | Net-New | PASS |
| `A16` | Assistance to General Farmers for Installation of Submersible / Centrifugal Motor Pumpsets With Accessories | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `agfiscmpwa copy.pdf` (Pages 1–2) | https://agri.py.gov.in | 6 dims (states, occupations, casteCategories, landOwnership...) | 65% subsidy on installation of submersible/centrifugal motor pumpsets with ... | 4 docs (Complete) | Net-New | PASS |
| `A17` | National Beekeeping & Honey Mission | Farmers, Business | `OFFICIALLY_VERIFIED` | `verified` | `nbhm.pdf` (Pages 1–2) | https://www.nbb.gov.in ; portal: https://madhukranti.in | 2 dims (occupations, additionalConditions) | Support under Mini Missions I, II & III for scientific beekeeping, pollinat... | 4 docs (Complete) | Net-New | PASS |
| `A20` | RKVY Soil Health and Fertility - Soil Health Card | Farmers | `OFFICIALLY_VERIFIED` | `verified` | `rkvyshfshc copy.pdf` (Page 1) | https://soilhealth.dac.gov.in | 2 dims (occupations, additionalConditions) | Free Soil Health Card (cost norm ₹300/SHC borne by Govt) providing 12-param... | 2 docs (Complete) | Net-New | PASS |
| `A08` | Green House | Farmers | `PDF_SUPPORTED` | `unverified` | `gh.pdf` (Page 1) | https://sso.rajasthan.gov.in/register | 5 dims (states, occupations, landOwnership, additionalConditions...) | Subsidy for Green House up to 4,000 sq. m: 50% for General farmers, 70% for... | 7 docs (Complete) | Net-New | PASS |
| `A12` | MMKY-New Tank Excavation Under Brackish Water Aquaculture | Farmers | `PDF_SUPPORTED` | `unverified` | `mmky-ntebwa.pdf` (Pages 1–2) | https://sugam.odisha.gov.in/website/home | 5 dims (states, occupations, exclusions, additionalConditions...) | Subsidy for brackish water aquaculture new tank excavation (model cost ₹14,... | 6 docs (Complete) | Net-New | PASS |
| `A06` | Assistance for Power Driven Chaff Cutter Scheme under Integrated Fodder Development Scheme (General Category) | Farmers | `PDF_SUPPORTED` | `unverified` | `apdccsifdsgc copy.pdf` (Page 1) | https://ikhedut.gujarat.gov.in/ | 4 dims (states, occupations, casteCategories, additionalConditions) | Under the scheme, financial assistance up to 75% of the purchase cost of po... | 5 docs (Complete) | Net-New | PASS |

### Entrepreneurship & MSME (`12`)

| ID | Scheme Name | Mongoose Categories | Quality Class | Verif. Status | Source PDF & Pages | Official URLs | Elig. Completeness | Benefit Summary | Req. Docs | DB Overlap | Mongoose |
|---|---|---|---|---|---|---|---|---|---:|---|---|
| `M01` | Pradhan Mantri Mudra Yojana | Business, Employment | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://www.mudra.org.in ; portal: https://www.jansamarth.in | 6 dims (minAge, maxAge, gender, occupations...) | Collateral-free micro-enterprise loans up to ₹20,00,000 across 4 categories... | 6 docs (Complete) | Existing DB (updateOne) | PASS |
| `M02` | PM SVANidhi | Business, Employment | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://pmsvanidhi.mohua.gov.in | 5 dims (minAge, maxAge, gender, occupations...) | Collateral-free working capital loans for street vendors: 1st tranche up to... | 4 docs (Complete) | Existing DB (updateOne) | PASS |
| `M07` | PM Vishwakarma Yojana | Employment, Business | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Research Review + Official Source) | https://rules.myscheme.gov.in/en/check-eligibility/pmv?source=myscheme | 2 dims (minAge, occupations) | ₹500/day training stipend + up to ₹15,000 modern toolkit + collateral-free ... | 5 docs (Complete) | Net-New | PASS |
| `M04` | Special Credit Linked Capital Subsidy Scheme (SCLCSS) for Scheduled Caste/Scheduled Tribe | Business | `OFFICIALLY_VERIFIED` | `verified` | `sclcss.pdf` (Page 1) | https://www.scsthub.in ; portal: https://sclcss.msme.gov.in | 4 dims (occupations, casteCategories, exclusions, additionalConditions) | 25% subsidy to SC/ST MSEs on institutional finance for procurement of Plant... | 5 docs (Complete) | Net-New | PASS |
| `M06` | Telecom Technology Development Fund | Business | `OFFICIALLY_VERIFIED` | `verified` | `ttdf.pdf` (Pages 1–2) | https://usof.gov.in/en/home | 2 dims (exclusions, additionalConditions) | Milestone-based R&D grant (no rigid upper cap; sized per project proposal a... | 10 docs (Complete) | Net-New | PASS |
| `M08` | Hathkargha Samvardhan Sahayata | Business, Employment | `OFFICIALLY_VERIFIED` | `verified` | `hss.pdf` (Page 1) | https://handlooms.nic.in ; portal: https://myhandlooms.gov.in | 3 dims (states, occupations, additionalConditions) | Under HSS, financial assistance to the extent of 90% of the cost of technol... | 3 docs (Complete) | Net-New | PASS |
| `M14` | Loan Based Schemes For Safai Karamchari - Swachhta Udyami Yojana – Swachhta Se Sampannta Ki Aur | Business | `OFFICIALLY_VERIFIED` | `verified` | `lbssk-suy.pdf` (Page 1) | https://nskfdc.nic.in | 5 dims (occupations, exclusions, additionalConditions, unverifiedConditions...) | Term loan up to ₹50.00 Lakhs @ 4% p.a. (1% women rebate, 0.5% timely repaym... | 4 docs (Complete) | Net-New | PASS |
| `M20` | National Handloom Development Programme: Concessional Credit/Weaver MUDRA Scheme | Employment | `OFFICIALLY_VERIFIED` | `verified` | `nhdpccwms.pdf` (Pages 1–2) | https://myhandlooms.gov.in ; portal: https://www.jansamarth.in | 2 dims (occupations, additionalConditions) | Concessional credit under Weaver MUDRA: Margin money 20% up to ₹25,000 (ind... | 4 docs (Complete) | Net-New | PASS |
| `M19` | Tejaswini-the Radiant | Women, Business | `PDF_SUPPORTED` | `unverified` | `ttr.pdf` (Pages 1–2) | https://missionyouthjk.in/ | 8 dims (gender, states, occupations, education...) | Financial assistance to young women entrepreneurs in J&K: up to ₹5,00,000 M... | 7 docs (Complete) | Net-New | PASS |
| `M15` | Mukhya Mantri Yuva Udyami Yojana | Business | `PDF_SUPPORTED` | `unverified` | `myuy.pdf` (Page 1) | https://msme.mponline.gov.in/ ; portal: https://msme.mponline.gov.in/Portal/Services/msme2019/landing.html | 6 dims (states, education, minAge, maxAge...) | Loans from ₹10,00,000 to ₹2,00,00,000: Margin money subsidy 15% (max ₹12,00... | 6 docs (Complete) | Net-New | PASS |
| `M16` | Promotion of Energy Audit and Conservation of Energy (PEACE): Incentive for Implementing Energy Audit Recommendations | Business | `PDF_SUPPORTED` | `unverified` | `peaceifiear copy.pdf` (Pages 1–2) | https://www.msmeonline.tn.gov.in/incentives/know_your_eligibility.php ; portal: https://www.msmeonline.tn.gov.in/incentives/dea_sub.php?id=New%20Application | 3 dims (states, exclusions, additionalConditions) | 50% of the cost of eligible components, subject to a maximum limit of ₹ 10,... | 5 docs (Complete) | Net-New | PASS |
| `M18` | Startup India Seed Fund Scheme- For Incubators | Business | `PDF_SUPPORTED` | `unverified` | `sisfs-fi.pdf` (Pages 1–4) | https://www.startupindia.gov.in ; portal: https://seedfund.startupindia.gov.in/ | 2 dims (occupations, additionalConditions) | Grant up to ₹5 Crore per selected Incubator (plus 5% Management Fee) for pr... | 6 docs (Complete) | Net-New | PASS |

### Social Welfare (`12`)

| ID | Scheme Name | Mongoose Categories | Quality Class | Verif. Status | Source PDF & Pages | Official URLs | Elig. Completeness | Benefit Summary | Req. Docs | DB Overlap | Mongoose |
|---|---|---|---|---|---|---|---|---|---:|---|---|
| `S01` | e-Shram | Employment | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://eshram.gov.in | 6 dims (minAge, maxAge, gender, occupations...) | 12-digit e-Shram UAN card with PMSBY accidental insurance cover (₹2,00,000 ... | 4 docs (Complete) | Existing DB (updateOne) | PASS |
| `S02` | Sukanya Samriddhi Yojana | Women, Students | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://www.nsiindia.gov.in | 3 dims (maxAge, gender, casteCategories) | Government-backed small savings account for girl child currently earning 8.... | 4 docs (Complete) | Existing DB (updateOne) | PASS |
| `S03` | Atal Pension Yojana | Senior Citizens, Employment | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://www.jansuraksha.gov.in ; portal: https://npscra.nsdl.co.in | 6 dims (minAge, maxAge, gender, occupations...) | Guaranteed monthly pension of ₹1,000 to ₹5,000 after age 60 | 4 docs (Complete) | Existing DB (updateOne) | PASS |
| `S04` | Pradhan Mantri Awas Yojana - Urban 2.0 (PMAY-U 2.0) | Housing | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://pmay-urban.gov.in/ ; portal: https://pmaymis.gov.in/pmaymis2_2024/PMAY_SURVEY/EligiblityCheck.aspx | 7 dims (maxAnnualIncome, additionalConditions, ruralUrban, minorityCriteria...) | Up to ₹2,50,000 financial assistance under Beneficiary-Led Construction (BL... | 7 docs (Complete) | Existing DB (updateOne) | PASS |
| `S05` | Mukhyamantri Jankalyan (Sambal 2.0) Yojana (Madhya Pradesh) | Employment | `OFFICIALLY_VERIFIED` | `verified` | `Official / Curated Research` (Existing DB + Official Source) | https://sambal.mp.gov.in/ | 4 dims (states, occupations, minAge, maxAge) | Funeral aid: ₹5,000 (immediate); Ex-gratia via DBT: ₹4,00,000 (accidental d... | 1 docs (Complete) | Existing DB (updateOne) | PASS |
| `S14` | Manav Garima Yojana | Business, Employment | `PDF_SUPPORTED` | `unverified` | `mgy.pdf` (Page 1) | https://esamajkalyan.gujarat.gov.in/ | 8 dims (states, casteCategories, minAge, maxAge...) | Self-employment toolkits provided free of cost across 28 notified trades (m... | 8 docs (Complete) | Net-New | PASS |
| `S09` | Asangathit Karmakaar Silai Machine Sahayata Yojana | Women, Employment | `PDF_SUPPORTED` | `unverified` | `aksmsy copy.pdf` (Page 1) | https://cglabour.nic.in/ShramAyuktHome.aspx | 7 dims (gender, states, occupations, additionalConditions...) | Under the scheme, sewing machines will be supplied every year to the regist... | 4 docs (Complete) | Net-New | PASS |
| `S17` | Old Age Assistance | Senior Citizens | `PDF_SUPPORTED` | `unverified` | `oaa.pdf` (Page 1) | https://edistrict.delhigovt.nic.in/ | 6 dims (states, maxAnnualIncome, incomeBasis, additionalConditions...) | Monthly pension: ₹2,000/month (age 60–69, plus ₹500/month additional for SC... | 7 docs (Complete) | Net-New | PASS |
| `S16` | Mukhyamantri Raut, Charavaaha Evan Doodh Duhane Vaale Saayakal Sahaayata Yojana | Employment | `PDF_SUPPORTED` | `unverified` | `mrcddv.pdf` (Page 1) | https://cglabour.nic.in/ | 6 dims (states, occupations, exclusions, additionalConditions...) | Financial Assistance of ₹ 3,000/- per person for bicycle or the rate fixed ... | 4 docs (Complete) | Net-New | PASS |
| `S08` | Kachara Binane Vaale Hetu Suraksha Upakaran Sahaayata Yojana | Employment | `PDF_SUPPORTED` | `unverified` | `kbvhsusy.pdf` (Page 1) | https://cglabour.nic.in/ | 6 dims (states, occupations, minAge, maxAge...) | Gloves, Shoes and Rain Coat (OR)A cash assistance in the amount determined ... | 3 docs (Complete) | Net-New | PASS |
| `S11` | Disability Pension For Registered Worker (HBOCWWB) | Employment, Disability | `PDF_SUPPORTED` | `unverified` | `dprw-hbocwwb copy.pdf` (Pages 1–2) | https://hrylabour.gov.in/ ; portal: https://saralharyana.gov.in/ | 5 dims (states, occupations, disabilityCriteria, additionalConditions...) | A pension of ₹3000/- per month is given to the worker in case of disability... | 11 docs (Complete) | Net-New | PASS |
| `S12` | Grant Of Incentive For Marriage Between Differently Abled Person And Normal Persons | Disability | `PDF_SUPPORTED` | `unverified` | `gimbdapnp.pdf` (Page 1) | https://socwelfare.py.gov.in/sub--office-social-welfare-department ; portal: https://edistrict.py.gov.in/ | 5 dims (states, minAge, maxAnnualIncome, disabilityCriteria...) | An incentive of ₹1,00,000/- (₹20,000 in cash and ₹80,000/- in NSC). | 24 docs (Complete) | Net-New | PASS |

---

## 5. Existing Database Overlap & Duplicate Check

- **Internal Uniqueness:** **60 / 60** unique normalized scheme names (0 duplicates).
- **Overlap with Existing MongoDB (`17` current docs):** **13** flagship schemes (``H01`, `A01`, `A02`, `A03`, `A04`, `A05`, `M01`, `M02`, `S01`, `S02`, `S03`, `S04`, `S05`) match existing baseline records (`back/src/data/schemes.baseline.json` / `schemes.normalized.json`). During future seeding, these `13` must be updated in-place via `_id` to preserve foreign keys in `Claims` and `SavedSchemes`, while **47** schemes are net-new.
- **Excluded Legacy DB Schemes:** `Pradhan Mantri Awas Yojana (PMAY 1.0)` (superseded by selected `S04` PMAY-U 2.0), `National Scholarship Scheme` (synthetic/expired), `PM Ujjwala Yojana` (expired window), and `Skill India Mission` (umbrella backup) remain excluded — zero conflict.

---

## 6. Remaining 40 Schemes Summary (`remaining_40_schemes.json`)

| ID | Category | Phase 5 Status | Docs | Disposition Reason | Scheme Name |
|---|---|---|---:|---|---|
| `E02` | Education & Scholarships | `PENDING_VERIFICATION` | 16 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | AICTE-ISTE INDUCTION/REFRESHER PROGRAMME SCHEME |
| `E03` | Education & Scholarships | `NEEDS_MANUAL_REVIEW` | 7 | EXCLUDED_NEEDS_MANUAL_REVIEW: Contains unresolved source PDF policy contradiction/anomaly. | General Pre Matric Scholarship-Uttar Pradesh |
| `E04` | Education & Scholarships | `PDF_SUPPORTED` | 3 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Award For Meritorious Students Of Meghalaya In The HSSLC Examination (Science Stream) |
| `E07` | Education & Scholarships | `PDF_SUPPORTED` | 8 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Laptop Purchase Assistance Scheme- Gujarat Labour Welfare Board |
| `E09` | Education & Scholarships | `PDF_SUPPORTED` | 5 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Safai Karmakaar Ke Putr/Putri Hetu Vishesh Coaching Yojana |
| `E11` | Education & Scholarships | `PDF_SUPPORTED` | 8 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Tablet Assistance to Scheduled Caste Students of 12th Standard |
| `E12` | Education & Scholarships | `NEEDS_MANUAL_REVIEW` | 5 | EXCLUDED_NEEDS_MANUAL_REVIEW: Contains unresolved source PDF policy contradiction/anomaly. | Vishesh Shiksha Sahaayata Yojana |
| `E18` | Education & Scholarships | `PDF_SUPPORTED` | 7 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Junior Merit (Class - 11 To 12) |
| `H02` | Health & Healthcare | `PDF_SUPPORTED` | 8 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Hita-dhikaari Ke Samanye Athava Durghatana Me Mrityu Ya Ghayal Hone Ki Dasha Me Sahayata Yojana |
| `H03` | Health & Healthcare | `PDF_SUPPORTED` | 9 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Maternity Assistance Scheme (GBOCWWB) |
| `H04` | Health & Healthcare | `PDF_SUPPORTED` | 14 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Maternity Benefit (A.B.O.C.W.W.B) |
| `H08` | Health & Healthcare | `PENDING_VERIFICATION` | 5 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | Mamta Taruni Abhiyan |
| `H10` | Health & Healthcare | `PENDING_VERIFICATION` | 3 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | Free Medical Card for Media Persons |
| `H12` | Health & Healthcare | `PENDING_VERIFICATION` | 6 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | Rehabilitation Treatment For The Disabled |
| `H14` | Health & Healthcare | `PENDING_VERIFICATION` | 4 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | Chief Minister’s Free Cancer Chemotherapy Scheme |
| `H16` | Health & Healthcare | `PENDING_VERIFICATION` | 6 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | Financial Grants In Aid To SC/ST Patients Suffering From Cancer And Other Malignant Diseases |
| `A07` | Agriculture & Farmers Welfare | `PDF_SUPPORTED` | 5 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Assistance for Tools, Equipment, Shorting/Grading Equipment, PHM Equipment for General Category (HRT-2) |
| `A09` | Agriculture & Farmers Welfare | `PENDING_VERIFICATION` | 7 | EXCLUDED_PENDING_VERIFICATION: Missing dedicated official portal URL or unresolved guideline gap. | Krishi Unnati Yojana - MOVCDNER |
| `A10` | Agriculture & Farmers Welfare | `PDF_SUPPORTED` | 9 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Mukhyamantri Krishi Utpadan Sanrakshan Yojana |
| `A11` | Agriculture & Farmers Welfare | `PDF_SUPPORTED` | 7 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Breed Multiplication Farm Entrepreneurship |
| `A13` | Agriculture & Farmers Welfare | `OFFICIALLY_VERIFIED` | 0 | DEFERRED_INCOMPLETE_DOCUMENTS: Verified scheme lacks requiredDocuments checklist (backup candidate). | National Agriculture Market |
| `A15` | Agriculture & Farmers Welfare | `PDF_SUPPORTED` | 13 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Financial Assistance for Setting up Crab Culture Unit |
| `A18` | Agriculture & Farmers Welfare | `PDF_SUPPORTED` | 7 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Financial Assistance to Mussel Culture and Oyster Farming in Goa |
| `A19` | Agriculture & Farmers Welfare | `PDF_SUPPORTED` | 3 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Supply of Insulated Boxes |
| `M03` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 6 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | SERB-Technology Translation Award |
| `M05` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 6 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Coir Vikas Yojana- Export Market Promotion Scheme |
| `M09` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 4 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Msme Skill Training And Employment Scheme |
| `M10` | Entrepreneurship & MSME | `OFFICIALLY_VERIFIED` | 0 | DEFERRED_INCOMPLETE_DOCUMENTS: Verified scheme lacks requiredDocuments checklist (backup candidate). | Loan Based Schemes For Safai Karamchari - Scheme For Pay And Use Community Toilets |
| `M11` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 10 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Subsidy for Asset Creation for Intellectual Property: Patent Registration |
| `M12` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 8 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Export Promotion Council Membership Reimbursement Scheme for Scheduled Caste/Scheduled Tribe |
| `M13` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 4 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Innovations for Defence Excellence |
| `M17` | Entrepreneurship & MSME | `PDF_SUPPORTED` | 6 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Scheme of Fund for Regeneration of Traditional Industries |
| `S06` | Social Welfare | `PDF_SUPPORTED` | 10 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Bicycle Scheme (HBOCWWB) |
| `S07` | Social Welfare | `PDF_SUPPORTED` | 9 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Death Assistance For Registered Worker (HBOCWWB) |
| `S10` | Social Welfare | `PDF_SUPPORTED` | 9 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Disable Marriage Scheme (Divyang Lagna Sahay) |
| `S13` | Social Welfare | `PDF_SUPPORTED` | 5 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Home Loan Interest Subsidy Scheme- Gujarat Labour Welfare Board |
| `S15` | Social Welfare | `PDF_SUPPORTED` | 7 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Mukhyamantri Nirmaan Shramik Pension Sahayata |
| `S18` | Social Welfare | `PDF_SUPPORTED` | 6 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Prosthetic Aid and Appliances for Person with Disabilities |
| `S19` | Social Welfare | `PDF_SUPPORTED` | 8 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Pension Plan (MBOCWWB) |
| `S20` | Social Welfare | `PDF_SUPPORTED` | 8 | DEFERRED_HIGH_QUALITY_BACKUP: Valid clean PDF_SUPPORTED backup exceeding the 12-per-category quota. | Shramyogi Home Town Scheme- Gujarat Labour Welfare Board |

---

## 7. Readiness & Non-Destructive Next Steps

1. **Stage-Ready Subset:** All **60** records in `final_60_schemes.json` pass `Scheme.model.js` validation, have 0 nulls, valid `https://` official URLs, complete `requiredDocuments`, and accurate eligibility filters.
2. **Verification Transparency:** **`35`** schemes carry `verificationStatus: "verified"` (and will power both `/discover` and AI personalized matching immediately upon future import); **`25`** `PDF_SUPPORTED` schemes strictly retain `verificationStatus: "unverified"` until live portal verification is completed.
3. **Safe Future Seeding:** Test idempotent upsert against a throwaway local DB (`claimit_seed_test`) preserving existing `_id`s for the `13` existing MongoDB matches before any production write.
