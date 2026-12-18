"""Unit & real-dataset integration tests for ClaimIt Phase 2 extraction engine."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

PIPELINE_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = PIPELINE_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from clean_text import clean_extracted_text, fix_encoding_issues  # noqa: E402
from extract_scheme import extract_scheme_record  # noqa: E402
from identify_scheme import identify_scheme  # noqa: E402
from map_scheme_schema import map_to_scheme_schema  # noqa: E402
from run_extraction import load_exclusions, run_batch_extraction, select_batch_documents  # noqa: E402
from validate_scheme import validate_scheme_record  # noqa: E402


class TextCleaningTests(unittest.TestCase):
    def test_mojibake_and_indian_language_preservation(self) -> None:
        sample = "Grant up to â‚¹6.25 lakhs â€“ â€œNo industrial Areaâ€\u200b | English/à¤¹à¤¿à¤‚à¤¦à¥€ | Valid Devanagari: योजना"
        fixed, _ = fix_encoding_issues(sample)
        self.assertIn("₹6.25 lakhs", fixed)
        self.assertIn("–", fixed)
        self.assertIn("“No industrial Area”", fixed)
        self.assertIn("English/हिंदी", fixed)
        self.assertIn("Valid Devanagari: योजना", fixed)

    def test_navigation_removal_and_glued_urls(self) -> None:
        raw = (
            "Test YojanaAre you sure you want to sign out?CancelSign OutEngEnglish/à¤¹à¤¿à¤‚à¤¦à¥€"
            "Sign InBackDetailsBenefitsCheck EligibilityGujaratTest YojanaBusinessDetails"
            "Launched by Gujarat. Apply at www.serbonline.in.What is this?Official"
            "OkWas this helpful?News and UpdatesNo new news and updates availableShare"
        )
        res = clean_extracted_text(raw)
        self.assertEqual(res.page_title_hint, "Test Yojana")
        self.assertNotIn("Are you sure you want to sign out?", res.cleaned_text)
        self.assertNotIn("Was this helpful?", res.cleaned_text)
        self.assertIn("www.serbonline.in What", res.cleaned_text)


class SchemeIdentificationTests(unittest.TestCase):
    def test_rejects_incomplete_or_generic_document(self) -> None:
        ident = identify_scheme("Sign In Back Home Only a short noise snippet.", page_title_hint="Sign In")
        self.assertFalse(ident.is_scheme)
        self.assertIsNone(ident.scheme_name)

    def test_splits_ministry_authority_and_tags(self) -> None:
        cleaned = (
            "Ministry of EducationTest Fellowship SchemeFellowshipPhDResearch\n\n"
            "Details\nThis scheme supports researchers.\n\nBenefits\n₹50,000 per month.\n\n"
            "Eligibility\nApplicant must hold a PhD."
        )
        ident = identify_scheme(cleaned, page_title_hint="Test Fellowship Scheme")
        self.assertTrue(ident.is_scheme)
        self.assertEqual(ident.authority_header, "Ministry of Education")
        self.assertEqual(ident.authority_level, "central")
        self.assertIn("Fellowship", ident.portal_tags)


class ExtractionAndEligibilityTests(unittest.TestCase):
    def _extract_from_body(self, body: str, title: str = "Sample Scheme", authority: str = "Gujarat"):
        cleaned = f"{authority}{title}Subsidy\n\n{body}"
        ident = identify_scheme(cleaned, page_title_hint=title)
        return ident, extract_scheme_record(cleaned, ident)

    def test_age_limits_and_duration_exclusion(self) -> None:
        body = (
            "Details\nScheme by Department of Welfare, Government of Gujarat.\n\n"
            "Benefits\nFinancial assistance of ₹25,000.\n\n"
            "Eligibility\nCourse duration up to 2 years is covered. "
            "Applicants must be between 18 and 35 years of age.\n\n"
            "Documents Required\nAadhaar Card"
        )
        _, ext = self._extract_from_body(body)
        self.assertEqual(ext.eligibility.get("minAge"), 18)
        self.assertEqual(ext.eligibility.get("maxAge"), 35)

    def test_strict_under_age_and_unverified_condition(self) -> None:
        body = (
            "Details\nScheme by Department of Youth, Government of Gujarat.\n\n"
            "Benefits\nScholarship of ₹10,000 per annum.\n\n"
            "Eligibility\nApplicant must be under 30 years of age. "
            "Applicants belonging to BPL households are eligible. "
            "Applicants must satisfy the conditions prescribed by the concerned authority.\n\n"
            "Documents Required\nAadhaar Card\nBPL Card"
        )
        _, ext = self._extract_from_body(body)
        self.assertEqual(ext.eligibility.get("maxAge"), 29)
        self.assertTrue(ext.eligibility.get("bplRequired"))
        self.assertTrue(
            any("concerned authority" in c.lower() for c in ext.eligibility.get("unverifiedConditions", []))
        )

    def test_household_vs_individual_income_and_currency(self) -> None:
        body = (
            "Details\nFinancial help.\n\n"
            "Benefits\nSubsidy up to ₹2,50,000 for house construction.\n\n"
            "Eligibility\nAnnual family income must not exceed ₹3,00,000/-.\n\n"
            "Documents Required\nIncome CertificateAadhaar Card"
        )
        _, ext = self._extract_from_body(body)
        self.assertEqual(ext.eligibility.get("maxAnnualIncome"), 300000)
        self.assertEqual(ext.eligibility.get("incomeBasis"), "household")
        self.assertIn("₹2,50,000", ext.estimated_benefit or "")
        self.assertIn("Income Certificate", ext.required_documents)
        self.assertIn("Aadhaar Card", ext.required_documents)

    def test_age_relaxation_does_not_force_gender_or_disability(self) -> None:
        body = (
            "Details\nResearch fellowship.\n\n"
            "Benefits\n₹1,25,000 per month.\n\n"
            "Eligibility\nCandidates must be between 27 and 32 years of age. "
            "For SC/ST/Women candidates and persons with benchmark disabilities (40%), upper age limit will be 42 years.\n\n"
            "Documents Required\nPhD Certificate"
        )
        _, ext = self._extract_from_body(body, title="Fellowship Scheme", authority="Ministry of Science and Technology")
        self.assertEqual(ext.eligibility.get("gender"), [])
        self.assertEqual(ext.eligibility.get("casteCategories"), [])
        self.assertIsNone(ext.eligibility.get("disabilityCriteria"))


class ValidationTests(unittest.TestCase):
    def test_flags_invalid_ages_negative_income_missing_url_and_duplicates(self) -> None:
        base_record = {
            "name": "Duplicate Test Scheme",
            "estimatedBenefit": "₹10,000 grant",
            "category": ["Education"],
            "eligibility": {
                "minAge": 40,
                "maxAge": 20,
                "minAnnualIncome": -500,
                "gender": [],
                "states": [],
                "occupations": [],
                "casteCategories": [],
                "education": [],
            },
            "requiredDocuments": ["Aadhaar Card"],
            "application": {"status": "Active"},
            "description": {
                "shortDescription": "A detailed education support scheme.",
                "fullDescription": "Full description explaining the scheme purpose and benefits clearly.",
            },
            "department": "Ministry of Education",
            "officialLinks": {},
            "tags": ["education"],
            "featured": False,
            "sourceVerification": {"verificationStatus": "verified"},
            "sourceTraceability": {
                "originalPdfFilename": "a.pdf",
                "sha256Hash": "abc123",
                "extractedTextFilePath": "extracted/a.txt",
                "originalSchemeText": "raw content",
            },
        }
        seen_keys: set[str] = set()
        seen_hashes: set[str] = set()
        out1 = validate_scheme_record(base_record, seen_scheme_keys=seen_keys, seen_hashes=seen_hashes)
        codes1 = {e["code"] for e in out1.errors}
        self.assertEqual(out1.status, "needs_review")
        self.assertIn("INVALID_AGE_RANGE", codes1)
        self.assertIn("NEGATIVE_INCOME", codes1)
        self.assertIn("INVALID_OR_MISSING_URL", codes1)
        self.assertIn("UNSUPPORTED_VALUES", codes1)  # auto-verified blocked

        out2 = validate_scheme_record(base_record, seen_scheme_keys=seen_keys, seen_hashes=seen_hashes)
        codes2 = {e["code"] for e in out2.errors}
        self.assertIn("DUPLICATE_SCHEME_NAME", codes2)
        self.assertIn("DUPLICATE_SOURCE_HASH", codes2)

    def test_contradictory_state_exclusion_is_flagged(self) -> None:
        rec = {
            "name": "Contradiction Scheme",
            "estimatedBenefit": "₹5,000 benefit",
            "category": ["Healthcare"],
            "eligibility": {
                "gender": [],
                "states": ["Tripura"],
                "excludedStates": ["Tripura"],
                "occupations": [],
                "casteCategories": [],
                "education": [],
            },
            "requiredDocuments": ["Aadhaar Card"],
            "application": {"status": "Active"},
            "description": {
                "shortDescription": "Short health cover summary.",
                "fullDescription": "Detailed health cover summary for testing contradictory states.",
            },
            "department": "Government of Tripura",
            "officialLinks": {
                "officialWebsite": "https://health.tripura.gov.in",
                "applicationPortal": "https://health.tripura.gov.in",
            },
            "tags": ["healthcare"],
            "featured": False,
            "sourceVerification": {"verificationStatus": "unverified"},
            "sourceTraceability": {
                "originalPdfFilename": "t.pdf",
                "extractedTextFilePath": "extracted/t.txt",
                "originalSchemeText": "raw text",
            },
        }
        out = validate_scheme_record(rec)
        codes = {e["code"] for e in out.errors}
        self.assertEqual(out.status, "needs_review")
        self.assertIn("CONTRADICTORY_STATE_EXCLUSION", codes)


class Phase22AuditRegressionTests(unittest.TestCase):
    """Regression suite covering all 15 audit findings on real problematic source files."""

    def _run_on_real_files(self, filenames: list[str]) -> dict[str, dict]:
        with tempfile.TemporaryDirectory() as tmpdir:
            report = run_batch_extraction(
                output_dir=Path(tmpdir) / "output",
                logs_dir=Path(tmpdir) / "logs",
                batch_size=len(filenames),
                only_files=filenames,
            )
            self.assertEqual(report["summary"]["failed_records"], 0)
            out_dir = Path(tmpdir) / "output"
            ss = json.loads((out_dir / "sample_schemes.json").read_text(encoding="utf-8"))
            nr = json.loads((out_dir / "needs_review.json").read_text(encoding="utf-8"))
            by_file: dict[str, dict] = {}
            for s in ss["schemes"]:
                by_file[s["sourceTraceability"]["originalPdfFilename"]] = s
            for r in nr["records"]:
                d = r["schemeDraft"]
                by_file[d["sourceTraceability"]["originalPdfFilename"]] = d
            return by_file

    def test_audit_regressions_on_real_documents(self) -> None:
        files = [
            "vetls.pdf",                       # 1. Bank Details split & age duration vs 18-50
            "atdap copy.pdf",                  # 2-4, 6. Card/Cert/Photo + grievance URL not applicationPortal
            "thasp.pdf",                       # 5. Tripura not excluded
            "25-ciss copy.pdf",                # 5. Lakshadweep not excluded
            "doits copy.pdf",                  # 7. H.S.C. preserved (not S.C.)
            "inspire-ff.pdf",                  # 8, 12. Ph.D. -> Doctorate, base maxAge 32, closed banner
            "fssaiis.pdf",                     # 9. B.Tech not forced solely to Postgraduate
            "pmksypdmc copy.pdf",              # 10. Farmers recognized + Bank Account Details intact
            "sssghid.pdf",                     # 10, 14, 15. Students + mode + clean department
            "mkaps.pdf",                       # 11. Age 60+ -> minAge 60
            "jrfrafn.pdf",                     # 12. Multi-tier age preserved cleanly
            "cmaay.pdf",                       # 13. OR-branch eligibility not forced ST-only
            "pbanbocwwb copy.pdf",             # 1, 14. Details of EPF intact, no desc leak, Online/Offline/Both
            "pss copy.pdf",                    # 10, 15. Farmers + clean department
            "msme-stes.pdf",                   # 1, 15. Details of infrastructure intact + clean dept
            "nassvsbsimwpscapsfsc.pdf",        # Glued Englishfull169.pdfWho + PHD Chamber guard
            "sppy.pdf",                        # post-graduation -> Postgraduate
        ]
        by_file = self._run_on_real_files(files)

        # 1. Bank Details / Details of ... do NOT split Details or sever documents
        self.assertGreaterEqual(len(by_file["vetls.pdf"]["requiredDocuments"]), 5)
        self.assertNotIn("Proof of address", by_file["pbanbocwwb copy.pdf"]["description"]["fullDescription"])
        self.assertGreaterEqual(len(by_file["pbanbocwwb copy.pdf"]["requiredDocuments"]), 6)
        self.assertGreaterEqual(len(by_file["msme-stes.pdf"]["requiredDocuments"]), 3)
        self.assertGreaterEqual(len(by_file["pmksypdmc copy.pdf"]["requiredDocuments"]), 5)

        # 2-4. Card, Certificate, Photograph intact
        atdap_docs = " | ".join(by_file["atdap copy.pdf"]["requiredDocuments"])
        self.assertIn("Aadhaar Card", atdap_docs)
        self.assertIn("Caste Certificate", atdap_docs)
        self.assertIn("Recent Passport-size Photograph", atdap_docs)

        # 5. Scheme state not excluded by title/board match
        self.assertNotIn("Tripura", by_file["thasp.pdf"]["eligibility"].get("excludedStates", []))
        self.assertNotIn("Lakshadweep", by_file["25-ciss copy.pdf"]["eligibility"].get("excludedStates", []))

        # 6. Grievance/contact URL NOT mapped to applicationPortal or officialWebsite on offline scheme
        atdap_links = by_file["atdap copy.pdf"]["officialLinks"]
        self.assertNotEqual(atdap_links.get("officialWebsite"), "https://pgportal.gov.in/")
        self.assertNotIn("contact-us", atdap_links.get("applicationPortal", "") or "")
        self.assertEqual(by_file["atdap copy.pdf"]["sourceTraceability"]["applicationMode"], "Offline")

        # 7. H.S.C. preserved (not converted to S.C.)
        self.assertIn("H.S.C.", by_file["doits copy.pdf"]["estimatedBenefit"])

        # 8 & 12. Ph.D. -> Doctorate, INSPIRE base maxAge 32 preserved
        self.assertIn("Doctorate", by_file["inspire-ff.pdf"]["eligibility"].get("education", []))
        self.assertEqual(by_file["inspire-ff.pdf"]["eligibility"].get("maxAge"), 32)
        self.assertEqual(by_file["inspire-ff.pdf"]["application"]["status"], "Closed")

        # 9. B.Tech/Graduate + PG in FSSAI includes Undergraduate, not Postgraduate-only
        fssai_edu = by_file["fssaiis.pdf"]["eligibility"].get("education", [])
        self.assertIn("Undergraduate", fssai_edu)

        # 10. Farmers and Students recognized
        self.assertIn("Farmer", by_file["pmksypdmc copy.pdf"]["eligibility"].get("occupations", []))
        self.assertIn("Farmer", by_file["pss copy.pdf"]["eligibility"].get("occupations", []))
        self.assertIn("Student", by_file["sssghid.pdf"]["eligibility"].get("occupations", []))

        # 11. Age 60+ extracted
        self.assertEqual(by_file["mkaps.pdf"]["eligibility"].get("minAge"), 60)

        # 12. Multi-tier age conditions preserved in additionalConditions without single-scalar collapse
        jrf_elig = by_file["jrfrafn.pdf"]["eligibility"]
        self.assertIsNone(jrf_elig.get("maxAge"))
        self.assertTrue(any("35 years" in c and "40 years" in c for c in jrf_elig.get("additionalConditions", [])))

        # 13. OR eligibility branches in cmaay preserved without forcing ST-only
        cmaay_elig = by_file["cmaay.pdf"]["eligibility"]
        self.assertEqual(cmaay_elig.get("casteCategories"), [])
        self.assertTrue(bool(cmaay_elig.get("orBranches")))

        # 14. Glued Online/Offline application modes detected
        self.assertEqual(by_file["vetls.pdf"]["sourceTraceability"]["applicationMode"], "Online")
        self.assertEqual(by_file["pbanbocwwb copy.pdf"]["sourceTraceability"]["applicationMode"], "Both")
        self.assertEqual(by_file["pmksypdmc copy.pdf"]["sourceTraceability"]["applicationMode"], "Offline")

        # 15. Department names clean without trailing clauses
        self.assertNotIn("during the years", by_file["msme-stes.pdf"]["department"])
        self.assertNotIn("implements the", by_file["pss copy.pdf"]["department"])
        self.assertNotIn("can avail", by_file["sssghid.pdf"]["department"])

        # G. Glued .pdfWho URL cleaned
        nass_urls = by_file["nassvsbsimwpscapsfsc.pdf"]["sourceTraceability"]["extractedUrls"]["all"]
        self.assertTrue(all(not u.endswith(".pdfWho") for u in nass_urls))
        self.assertTrue(any(u.endswith("Englishfull169.pdf") for u in nass_urls))

        # Phase 2.3 #1: PHD Chamber of Commerce must NOT trigger Doctorate; real Ph.D. stays Doctorate
        self.assertNotIn("Doctorate", by_file["nassvsbsimwpscapsfsc.pdf"]["eligibility"].get("education", []))

        # Phase 2.3 #2: post-graduation maps to Postgraduate cleanly alongside Undergraduate
        sppy_edu = by_file["sppy.pdf"]["eligibility"].get("education", [])
        self.assertIn("Postgraduate", sppy_edu)
        self.assertIn("Undergraduate", sppy_edu)
        self.assertIn("Postgraduate", by_file["jrfrafn.pdf"]["eligibility"].get("education", []))

        # Phase 2.3 #3: Full department name preserved for pbanbocwwb copy.pdf
        self.assertEqual(
            by_file["pbanbocwwb copy.pdf"]["department"],
            "Department of Labour, Employment & Training, Andaman & Nicobar Administration",
        )

        # Phase 2.3 #4: Both online and offline submission cues in sssghid.pdf -> Both
        self.assertEqual(by_file["sssghid.pdf"]["sourceTraceability"]["applicationMode"], "Both")

    def test_phd_chamber_vs_qualification_and_masters_variants(self) -> None:
        cleaned_chamber = (
            "Ministry of Social JusticeTest Award\n\nDetails\nAward details.\n\n"
            "Benefits\nCitation.\n\nEligibility\nNomination by PHD Chamber of Commerce and Industry and Master's qualification."
        )
        ident1 = identify_scheme(cleaned_chamber, page_title_hint="Test Award")
        ext1 = extract_scheme_record(cleaned_chamber, ident1)
        self.assertNotIn("Doctorate", ext1.eligibility["education"])
        self.assertIn("Postgraduate", ext1.eligibility["education"])

        cleaned_phd = (
            "Ministry of ScienceTest Fellowship\n\nDetails\nFellowship details.\n\n"
            "Benefits\n₹50,000.\n\nEligibility\nApplicant must have a Ph.D. degree or Master’s degree."
        )
        ident2 = identify_scheme(cleaned_phd, page_title_hint="Test Fellowship")
        ext2 = extract_scheme_record(cleaned_phd, ident2)
        self.assertIn("Doctorate", ext2.eligibility["education"])
        self.assertIn("Postgraduate", ext2.eligibility["education"])


class RealDatasetIntegrationTests(unittest.TestCase):
    def test_real_txt_files_end_to_end_without_mutating_extracted(self) -> None:
        sample_files = ["25-ciss copy.pdf", "akpsy copy.pdf", "mgy.pdf", "vetls.pdf", "icar-jrf-pgs.pdf"]
        before_mtimes = {
            f: (PIPELINE_ROOT / "extracted" / Path(f).with_suffix(".txt")).stat().st_mtime_ns
            for f in sample_files
        }
        with tempfile.TemporaryDirectory() as tmpdir:
            report = run_batch_extraction(
                output_dir=Path(tmpdir) / "output",
                logs_dir=Path(tmpdir) / "logs",
                batch_size=len(sample_files),
                only_files=sample_files,
            )
            self.assertEqual(report["summary"]["documents_processed"], 5)
            self.assertEqual(report["summary"]["failed_records"], 0)
            self.assertTrue((Path(tmpdir) / "output" / "sample_schemes.json").exists())
            self.assertTrue((Path(tmpdir) / "output" / "needs_review.json").exists())
            self.assertTrue((Path(tmpdir) / "output" / "failed_records.json").exists())

            # Validate output JSON parses cleanly and vetls minAge/maxAge is 18..50
            all_docs = []
            ss = json.loads((Path(tmpdir) / "output" / "sample_schemes.json").read_text(encoding="utf-8"))
            nr = json.loads((Path(tmpdir) / "output" / "needs_review.json").read_text(encoding="utf-8"))
            all_docs.extend(ss["schemes"])
            all_docs.extend(r["schemeDraft"] for r in nr["records"])
            by_file = {d["sourceTraceability"]["originalPdfFilename"]: d for d in all_docs}

            self.assertEqual(by_file["vetls.pdf"]["eligibility"].get("minAge"), 18)
            self.assertEqual(by_file["vetls.pdf"]["eligibility"].get("maxAge"), 50)
            self.assertEqual(by_file["mgy.pdf"]["eligibility"].get("maxAnnualIncome"), 600000)
            self.assertEqual(by_file["mgy.pdf"]["eligibility"].get("incomeBasis"), "household")
            self.assertEqual(by_file["mgy.pdf"]["eligibility"].get("casteCategories"), ["SC"])
            # icar-jrf-pgs had Cyrillic homoglyphs mixed with ASCII ('aррly fоr Оnline')
            icar_cleaned = (Path(tmpdir) / "output" / "cleaned_text" / "icar-jrf-pgs.cleaned.txt").read_text(
                encoding="utf-8"
            )
            self.assertIn("apply for Online", icar_cleaned)

        after_mtimes = {
            f: (PIPELINE_ROOT / "extracted" / Path(f).with_suffix(".txt")).stat().st_mtime_ns
            for f in sample_files
        }
        self.assertEqual(before_mtimes, after_mtimes)

    def test_phase3_stratified_selection_excludes_phase2_3_and_reports_metrics(self) -> None:
        inventory_path = PIPELINE_ROOT / "output" / "pdf_inventory.json"
        phase2_3_dir = PIPELINE_ROOT / "output" / "phase2_3"
        if not inventory_path.exists() or not phase2_3_dir.exists():
            self.skipTest("Real inventory or Phase 2.3 baseline not present")

        inventory = json.loads(inventory_path.read_text(encoding="utf-8"))
        ex_paths, ex_hashes = load_exclusions([phase2_3_dir])
        baseline_30 = select_batch_documents(
            inventory["documents"],
            batch_size=30,
            strategy="stratified_even",
        )
        baseline_paths = {str(d["relative_path"]).lower() for d in baseline_30}
        self.assertEqual(len(baseline_paths), 30)

        run1 = select_batch_documents(
            inventory["documents"],
            batch_size=100,
            strategy="stratified_even",
            exclude_relative_paths=ex_paths,
            exclude_hashes=ex_hashes,
        )
        run2 = select_batch_documents(
            inventory["documents"],
            batch_size=100,
            strategy="stratified_even",
            exclude_relative_paths=ex_paths,
            exclude_hashes=ex_hashes,
        )
        paths1 = [str(d["relative_path"]).lower() for d in run1]
        paths2 = [str(d["relative_path"]).lower() for d in run2]
        self.assertEqual(len(run1), 100)
        self.assertEqual(len(set(paths1)), 100)
        self.assertEqual(paths1, paths2)
        self.assertEqual(baseline_paths.intersection(paths1), set())

        # Also assert enhanced report structure using a tiny excluded batch
        with tempfile.TemporaryDirectory() as tmpdir:
            report = run_batch_extraction(
                output_dir=Path(tmpdir) / "output",
                logs_dir=Path(tmpdir) / "logs",
                batch_size=3,
                strategy="head",
                exclude_from=[phase2_3_dir],
            )
            self.assertEqual(report["summary"]["documents_selected"], 3)
            self.assertIn("missing_official_urls", report["field_completeness"])
            self.assertIn("validation_metrics", report)
            self.assertIn("eligibility_statistics", report)
            self.assertIn("application_mode_statistics", report)
            self.assertEqual(sum(report["application_mode_statistics"].values()), 3)


class Phase31ImprovementsTests(unittest.TestCase):
    """Regression tests for all four Phase 3.1 deterministic engine improvements."""

    def test_multiline_header_cleaning_and_glued_headings_synthetic(self) -> None:
        raw = (
            "Very Long Scheme Name\nSpanning Two LinesAre you sure you\nwant to sign out?"
            "CancelSign OutEngEnglish/HindiSign InBackDetailsBenefitsEligibilityApplication Process"
            "Documents\nRequiredFeedbackOkApply NowCheck EligibilityMinistry Of Communication"
            'Very Long Scheme Name Spanning Two LinesTestTagDetails"Quoted overview sentence about Bank Details and benefits of scheme.\n'
            "Benefits₹500/- per month financial assistance.\n"
            "EligibilityFamily income should not be more than 8 Lakhs.\n"
            "Application ProcessOnlineApply on portal.\n"
            "Documents RequiredAadhaar Card"
        )
        cln = clean_extracted_text(raw)
        self.assertEqual(cln.page_title_hint, "Very Long Scheme Name Spanning Two Lines")
        self.assertNotIn("want to sign out", cln.cleaned_text.lower())

        ident = identify_scheme(cln.cleaned_text, page_title_hint=cln.page_title_hint)
        self.assertTrue(ident.is_scheme)
        self.assertEqual(ident.document_type, "scheme_page")
        ext = extract_scheme_record(cln.cleaned_text, ident)
        self.assertTrue(ext.short_description and "Quoted overview" in ext.short_description)
        self.assertTrue(ext.estimated_benefit and "₹500/-" in ext.estimated_benefit)
        self.assertEqual(ext.eligibility.get("maxAnnualIncome"), 800000)

        # Duplicate consecutive headings + lowercase glued heading + prose guards
        raw2 = (
            "Ministry Of AgricultureNational Agri SchemeTagDetailsDetails\n"
            "BenefitsBenefitsGrant of ₹2,000.\n"
            "EligibilityAnnual family income below 3 Lakhs."
        )
        cln2 = clean_extracted_text(raw2)
        ident2 = identify_scheme(cln2.cleaned_text, page_title_hint="National Agri Scheme")
        ext2 = extract_scheme_record(cln2.cleaned_text, ident2)
        self.assertEqual(ext2.eligibility.get("maxAnnualIncome"), 300000)
        self.assertIn("Grant of", ext2.estimated_benefit or "")

    def test_income_lakhs_variants_and_benefit_separation(self) -> None:
        from extract_scheme import _extract_income

        r1 = _extract_income(["Annual family income should be more than 8 Lakhs."])
        self.assertEqual(r1["minAnnualIncome"], 800000)
        self.assertIsNone(r1["maxAnnualIncome"])

        r2 = _extract_income(["The Total Annual Income of Family / Guardian should not be more than 8 Lakhs."])
        self.assertEqual(r2["maxAnnualIncome"], 800000)
        self.assertEqual(r2["incomeBasis"], "household")

        r3 = _extract_income(["Family annual income up to 5 Lakhs."])
        self.assertEqual(r3["maxAnnualIncome"], 500000)

        r4 = _extract_income(["Annual family income below 3 Lakhs will receive assistance of ₹12,000 per year."])
        self.assertEqual(r4["maxAnnualIncome"], 300000)
        self.assertEqual(r4["incomeBasis"], "household")
        self.assertFalse(r4["incomeTiers"])

        r5 = _extract_income(["Income Limit: More than 2.50 Lakh."])
        self.assertEqual(r5["minAnnualIncome"], 250000)
        self.assertIsNone(r5["maxAnnualIncome"])

    def test_disability_classification_and_education_variants(self) -> None:
        from extract_scheme import _classify_disability_sentence

        # Type A: Mandatory
        k1, p1 = _classify_disability_sentence("All rural girl students of Punjab having 40 % and above disability.")
        self.assertEqual(k1, "mandatory")
        self.assertEqual(p1, 40)

        # Type B: Optional relaxation / reservation quota (never extracts marks/seats % as disability minPercentage)
        k2, p2 = _classify_disability_sentence("For reserved categories (SC/ST/OBC/PWD), a minimum of 50% of marks is required.")
        self.assertEqual(k2, "optional")
        self.assertIsNone(p2)
        k3, p3 = _classify_disability_sentence("3% seats will also be reserved for differently abled persons.")
        self.assertEqual(k3, "optional")
        self.assertIsNone(p3)

        # Type C: Benefit continuation & SARAL form dump
        k4, _ = _classify_disability_sentence("Periodical payments of Permanent Disability Benefit (PDB) under ESI shall continue.")
        self.assertEqual(k4, "unrelated")
        k5, _ = _classify_disability_sentence("5) Caste*: All 6) Religion: All 7) Disability: Disability Percentage (%): Minimum:40%")
        self.assertEqual(k5, "unrelated")

        # Education: Master's standalone & PHDCCI non-PhD guard
        cleaned = (
            "Ministry Of Minority AffairsScholar Abroad\n\nDetails\nOverview.\n\n"
            "Benefits\nInterest subsidy.\n\nEligibility\nAdmitted to an approved master's, M.Phil, or Ph.D. program. "
            "Endorsed by PHDCCI."
        )
        ident = identify_scheme(cleaned, page_title_hint="Scholar Abroad")
        ext = extract_scheme_record(cleaned, ident)
        self.assertIn("Postgraduate", ext.eligibility["education"])
        self.assertIn("Doctorate", ext.eligibility["education"])

    def test_phase3_problematic_real_files_fixed(self) -> None:
        files = [
            "dot-pli-scheme copy.pdf",
            "hksadmmyghkdms.pdf",
            "fafpfrgnrgnwa copy.pdf",
            "gifogc-fp.pdf",
            "rescaw copy.pdf",
            "csspostmsossi.pdf",
            "e-nam.pdf",
            "faoapstbc copy.pdf",
            "wrflsncs-idra copy.pdf",
            "bbs.pdf",
            "abvky copy.pdf",
            "pdfwc copy.pdf",
            "mmvsy.pdf",
            "usttad.pdf",
            "assgsdra copy.pdf",
            "gfsdapomv.pdf",
            "drpdhma copy.pdf",
            "ppma copy.pdf",
        ]
        by_file = Phase22AuditRegressionTests._run_on_real_files(self, files)

        # 1. Multiline header cleaning -> all 5 former 'incomplete' docs now identified as scheme_page
        for fn in ("dot-pli-scheme copy.pdf", "hksadmmyghkdms.pdf", "fafpfrgnrgnwa copy.pdf", "gifogc-fp.pdf", "rescaw copy.pdf"):
            self.assertEqual(by_file[fn]["sourceTraceability"]["documentType"], "scheme_page", fn)
            self.assertTrue(by_file[fn]["name"], fn)
            self.assertTrue(by_file[fn]["department"], fn)

        # 2. Glued headings -> descriptions, depts, and currency benefits recovered
        self.assertTrue(by_file["csspostmsossi.pdf"]["department"])
        self.assertTrue(by_file["csspostmsossi.pdf"]["description"]["shortDescription"])
        self.assertTrue(by_file["e-nam.pdf"]["department"] and "e-NAM" not in by_file["e-nam.pdf"]["department"])
        self.assertTrue(by_file["e-nam.pdf"]["description"]["shortDescription"])
        self.assertTrue(by_file["bbs.pdf"]["description"]["shortDescription"])
        self.assertEqual(by_file["bbs.pdf"]["eligibility"].get("minAnnualIncome"), 250000)
        self.assertIsNone(by_file["bbs.pdf"]["eligibility"].get("maxAnnualIncome"))
        self.assertIn("₹", by_file["faoapstbc copy.pdf"]["estimatedBenefit"] or "")
        self.assertIn("1,00,000", by_file["wrflsncs-idra copy.pdf"]["estimatedBenefit"] or "")

        # 3. Disability precision
        self.assertIsNone(by_file["abvky copy.pdf"]["eligibility"].get("disabilityCriteria"))
        self.assertIsNone(by_file["mmvsy.pdf"]["eligibility"].get("disabilityCriteria"))
        self.assertEqual(by_file["pdfwc copy.pdf"]["eligibility"]["disabilityCriteria"]["required"], False)
        self.assertNotIn("minPercentage", by_file["pdfwc copy.pdf"]["eligibility"]["disabilityCriteria"])
        self.assertEqual(by_file["usttad.pdf"]["eligibility"]["disabilityCriteria"]["required"], False)
        self.assertEqual(by_file["assgsdra copy.pdf"]["eligibility"]["disabilityCriteria"]["required"], True)
        self.assertEqual(by_file["assgsdra copy.pdf"]["eligibility"]["disabilityCriteria"]["minPercentage"], 40)
        self.assertEqual(by_file["gfsdapomv.pdf"]["eligibility"]["disabilityCriteria"]["required"], True)
        self.assertEqual(by_file["gfsdapomv.pdf"]["eligibility"]["disabilityCriteria"]["minPercentage"], 40)

        # 4. Income & Education improvements
        self.assertEqual(by_file["drpdhma copy.pdf"]["eligibility"].get("maxAnnualIncome"), 800000)
        self.assertIn("Postgraduate", by_file["ppma copy.pdf"]["eligibility"]["education"])
        self.assertIn("Doctorate", by_file["ppma copy.pdf"]["eligibility"]["education"])

    def test_phase4_selection_excludes_130_prior_hashes_and_writes_manifest(self) -> None:
        inventory_path = PIPELINE_ROOT / "output" / "pdf_inventory.json"
        phase2_3_dir = PIPELINE_ROOT / "output" / "phase2_3"
        phase3_1_dir = PIPELINE_ROOT / "output" / "phase3_1"
        if not inventory_path.exists() or not phase2_3_dir.exists() or not phase3_1_dir.exists():
            self.skipTest("Inventory or prior phase directories missing")

        inventory = json.loads(inventory_path.read_text(encoding="utf-8"))
        ex_paths, ex_hashes = load_exclusions([phase2_3_dir, phase3_1_dir])
        self.assertEqual(len(ex_hashes), 130)

        sel = select_batch_documents(
            inventory["documents"],
            batch_size=300,
            strategy="stratified_even",
            exclude_relative_paths=ex_paths,
            exclude_hashes=ex_hashes,
        )
        sel_hashes = {str(d["sha256_hash"]).lower() for d in sel}
        sel_paths = {str(d["relative_path"]).lower() for d in sel}
        self.assertEqual(len(sel), 300)
        self.assertEqual(len(sel_hashes), 300)
        self.assertEqual(sel_hashes & ex_hashes, set())
        self.assertEqual(sel_paths & ex_paths, set())


class Phase41CorrectionsTests(unittest.TestCase):
    """Regression suite covering all five Phase 4.1 correction areas."""

    def test_pre_details_tag_heading_and_url_query_preservation_synthetic(self) -> None:
        from extract_scheme import _extract_disability_min_percentage, split_sections

        # Pre-Details tag containing "Benefits" must NOT suppress genuine Details block
        raw = (
            "Uttar PradeshTest Death SchemeDeath BenefitsFinancial Assistance\n\n"
            "Details\nThe scheme provides death relief to workers. Apply at "
            "https://itrack.apeda.gov.in/default.aspx?UType=E and "
            "https://example.gov.in/homeStep 1: follow instructions. Visit https://frg.ugc.ac.in/•\n\n"
            "Benefits\n1. Free diagnostic services across public clinics.\n"
            "Eligibility\nApplicant disability should be 40% or more."
        )
        cln = clean_extracted_text(raw)
        secs = split_sections(cln.cleaned_text)
        self.assertIn("provides death relief", secs.get("details", ""))
        ident = identify_scheme(cln.cleaned_text, page_title_hint="Test Death Scheme")
        ext = extract_scheme_record(cln.cleaned_text, ident)
        self.assertIn("Free diagnostic services", ext.estimated_benefit or "")
        self.assertIn("https://itrack.apeda.gov.in/default.aspx?UType=E", ext.extracted_urls)
        self.assertIn("https://example.gov.in/home", ext.extracted_urls)
        self.assertIn("https://frg.ugc.ac.in/", ext.extracted_urls)
        self.assertEqual(_extract_disability_min_percentage("Disability of 40 percent or more"), 40)
        self.assertEqual(_extract_disability_min_percentage("Disability range from 60-100%"), 60)

    def test_phase4_problematic_real_files_fixed(self) -> None:
        files = [
            "aasra copy.pdf",
            "sjpfsgc.pdf",
            "lkdss.pdf",
            "oapwb copy.pdf",
            "pmsswwcpfp copy.pdf",
            "ssspy.pdf",
            "is-mesifai copy.pdf",
            "vbpa.pdf",
            "hdps.pdf",
            "dmadls copy.pdf",
            "dtlfas copy.pdf",
            "gny.pdf",
            "kuy-movcdner(1).pdf",
            "a-gainer copy.pdf",
            "etftcacotdocs.pdf",
            "skhvc copy.pdf",
            "pmay-u copy.pdf",
            "cmfds.pdf",
            "nsat.pdf",
            "gh.pdf",
            "bhay.pdf",
            "aaelss copy.pdf",
            "epcmrs copy.pdf",
            "ysrnn.pdf",
        ]
        by_file = Phase22AuditRegressionTests._run_on_real_files(self, files)

        # 1. Disability precision & percentage parsing
        self.assertIsNone(by_file["aasra copy.pdf"]["eligibility"].get("disabilityCriteria"))
        for fn in ("sjpfsgc.pdf", "lkdss.pdf", "oapwb copy.pdf", "pmsswwcpfp copy.pdf", "ssspy.pdf", "is-mesifai copy.pdf"):
            dc = by_file[fn]["eligibility"].get("disabilityCriteria")
            if dc is not None:
                self.assertFalse(dc.get("required"), f"{fn} must not force disabilityCriteria.required=True")
        self.assertTrue(by_file["ssspy.pdf"]["eligibility"].get("orBranches"))
        self.assertTrue(by_file["is-mesifai copy.pdf"]["eligibility"].get("orBranches"))
        self.assertEqual(by_file["dmadls copy.pdf"]["eligibility"]["disabilityCriteria"]["required"], True)
        self.assertEqual(by_file["vbpa.pdf"]["eligibility"]["disabilityCriteria"]["required"], True)
        self.assertEqual(by_file["vbpa.pdf"]["eligibility"]["disabilityCriteria"].get("minPercentage"), 40)
        self.assertEqual(by_file["hdps.pdf"]["eligibility"]["disabilityCriteria"]["required"], True)
        self.assertEqual(by_file["hdps.pdf"]["eligibility"]["disabilityCriteria"].get("minPercentage"), 60)

        # 2. Section heading fixes (pre-Details tag & Details\nAbout)
        for fn in ("dtlfas copy.pdf", "gny.pdf", "kuy-movcdner(1).pdf"):
            self.assertTrue(by_file[fn]["description"]["shortDescription"], fn)
            self.assertTrue(by_file[fn]["description"]["fullDescription"], fn)

        # 3. Department fixes
        self.assertEqual(by_file["a-gainer copy.pdf"]["department"], "Ministry of Education")
        self.assertIn("Industries and Commerce", by_file["etftcacotdocs.pdf"]["department"] or "")
        self.assertIn("Puducherry", by_file["etftcacotdocs.pdf"]["department"] or "")
        self.assertIn("Chhattisgarh", by_file["skhvc copy.pdf"]["department"] or "")
        self.assertEqual(by_file["pmay-u copy.pdf"]["department"], "Ministry of Housing & Urban Affairs")

        # 4. Description & Benefit fixes
        self.assertGreater(len(by_file["a-gainer copy.pdf"]["description"]["shortDescription"] or ""), 20)
        self.assertNotEqual(by_file["a-gainer copy.pdf"]["description"]["shortDescription"], "a.")
        self.assertIn("diagnostic services free of cost", (by_file["cmfds.pdf"]["estimatedBenefit"] or "").lower())
        self.assertNotEqual(by_file["cmfds.pdf"]["estimatedBenefit"], "1.")
        self.assertIsNone(by_file["nsat.pdf"]["estimatedBenefit"])

        # 5. URL cleaning fixes (no glued Step/Is/How/What/bullet suffixes)
        self.assertEqual(by_file["aasra copy.pdf"]["officialLinks"].get("officialWebsite"), "https://www.jk.gov.in/jkeservices/home")
        self.assertEqual(by_file["gh.pdf"]["officialLinks"].get("officialWebsite"), "https://sso.rajasthan.gov.in/register")
        self.assertEqual(by_file["bhay.pdf"]["officialLinks"].get("officialWebsite"), "https://edistrict.hp.gov.in/pages/services/designForm/InfoPages/Beti_Hai_Anmol_Yojna.xhtml")
        self.assertEqual(by_file["aaelss copy.pdf"]["officialLinks"].get("officialWebsite"), "https://assam.gov.in/assam-abhinandan-education-loan-subsidy-scheme")
        self.assertEqual(by_file["epcmrs copy.pdf"]["officialLinks"].get("officialWebsite"), "https://www.scsthub.in/nssh-schemes/")
        self.assertEqual(by_file["sjpfsgc.pdf"]["officialLinks"].get("applicationPortal"), "https://frg.ugc.ac.in/")
        self.assertEqual(by_file["ysrnn.pdf"]["officialLinks"].get("officialWebsite"), "https://www.aphandtex.gov.in/open_record.php?ID=178")


if __name__ == "__main__":
    unittest.main(verbosity=2)
