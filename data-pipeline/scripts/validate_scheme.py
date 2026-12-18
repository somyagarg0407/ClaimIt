"""Validation engine for Phase 2 extracted government scheme records.

Checks schema requirements, semantic bounds (ages, incomes, dates, URLs),
duplicates (names & source hashes), category membership, and source provenance.
Routes every record transparently into `structured`, `needs_review`, or `failed`.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from urllib.parse import urlparse

from extract_scheme import CANONICAL_CATEGORIES
from identify_scheme import GENERIC_NON_SCHEME_TITLES, normalize_scheme_key

VALID_CATEGORIES = set(CANONICAL_CATEGORIES)
VALID_RURAL_URBAN = {"Rural", "Urban", "Both"}
VALID_INCOME_BASIS = {"individual", "household"}
VALID_APP_STATUSES = {"Active", "Upcoming", "Closed"}
VALID_VERIF_STATUSES = {"verified", "needs_review", "incomplete", "unverified"}


@dataclass
class ValidationOutcome:
    """Result of validating a mapped scheme record."""

    status: str  # 'structured' | 'needs_review' | 'failed'
    errors: list[dict[str, str]] = field(default_factory=list)
    warnings: list[dict[str, str]] = field(default_factory=list)


def _is_valid_http_url(url: Any) -> bool:
    if not isinstance(url, str) or not url.strip():
        return False
    try:
        parsed = urlparse(url.strip())
        return parsed.scheme in ("http", "https") and "." in parsed.netloc
    except ValueError:
        return False


def _parse_iso_dt(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def validate_scheme_record(
    record: dict[str, Any],
    *,
    seen_scheme_keys: set[str] | None = None,
    seen_hashes: set[str] | None = None,
    document_section_present: bool = True,
) -> ValidationOutcome:
    """Validate a mapped record without mutating source text or hiding errors."""
    errors: list[dict[str, str]] = []
    warnings: list[dict[str, str]] = []

    def add_err(code: str, field_name: str, detail: str) -> None:
        errors.append({"code": code, "field": field_name, "detail": detail})

    def add_warn(code: str, field_name: str, detail: str) -> None:
        warnings.append({"code": code, "field": field_name, "detail": detail})

    trace = record.get("sourceTraceability") or {}

    # 1. Missing source references
    if (
        not trace.get("originalPdfFilename")
        or not trace.get("extractedTextFilePath")
        or not isinstance(trace.get("originalSchemeText"), str)
        or not trace.get("originalSchemeText")
    ):
        add_err(
            "MISSING_SOURCE_REFERENCE",
            "sourceTraceability",
            "Missing original PDF filename, extracted text path, or raw source text.",
        )

    # 2. Duplicate source hash check
    sha = trace.get("sha256Hash")
    if sha and seen_hashes is not None:
        if sha in seen_hashes:
            add_err("DUPLICATE_SOURCE_HASH", "sourceTraceability.sha256Hash", f"Duplicate SHA-256 hash: {sha}")
        seen_hashes.add(sha)

    # 3. Scheme name & duplicate name check
    name = record.get("name")
    if not isinstance(name, str) or len(name.strip()) < 3 or name.strip().lower() in GENERIC_NON_SCHEME_TITLES:
        add_err("MISSING_NAME", "name", "Valid scheme name could not be identified from the document.")
    elif seen_scheme_keys is not None:
        key = normalize_scheme_key(name)
        if key in seen_scheme_keys:
            add_err(
                "DUPLICATE_SCHEME_NAME",
                "name",
                f"Duplicate scheme candidate with normalized key '{key}'.",
            )
        else:
            seen_scheme_keys.add(key)

    # 4. Descriptions
    desc = record.get("description") or {}
    short_d = desc.get("shortDescription")
    full_d = desc.get("fullDescription")
    if not isinstance(short_d, str) or len(short_d.strip()) < 15 or not isinstance(full_d, str) or len(full_d.strip()) < 30:
        add_err(
            "MISSING_DESCRIPTION",
            "description",
            "Short or full description is missing or too brief.",
        )

    # 5. Benefits
    est_benefit = record.get("estimatedBenefit")
    if not isinstance(est_benefit, str) or len(est_benefit.strip()) < 5:
        add_err("MISSING_BENEFIT", "estimatedBenefit", "No clear benefit description extracted from source.")

    # 6. Department
    dept = record.get("department")
    if not isinstance(dept, str) or len(dept.strip()) < 3:
        add_err("MISSING_DEPARTMENT", "department", "Implementing ministry or department is missing.")

    # 7. Categories
    cats = record.get("category")
    if not isinstance(cats, list) or len(cats) == 0:
        add_err(
            "INVALID_CATEGORY",
            "category",
            "Could not map scheme confidently to any canonical ClaimIt category.",
        )
    else:
        bad_cats = [c for c in cats if c not in VALID_CATEGORIES]
        if bad_cats:
            add_err(
                "INVALID_CATEGORY",
                "category",
                f"Unsupported category values: {bad_cats}.",
            )

    # 8. Eligibility structure & bounds
    elig = record.get("eligibility")
    if not isinstance(elig, dict):
        add_err("MALFORMED_ELIGIBILITY", "eligibility", "Eligibility must be an object.")
    else:
        for arr_field in ("gender", "states", "occupations", "casteCategories", "education"):
            if not isinstance(elig.get(arr_field), list):
                add_err(
                    "MALFORMED_ELIGIBILITY",
                    f"eligibility.{arr_field}",
                    f"Expected list for eligibility.{arr_field}.",
                )

        min_age = elig.get("minAge")
        max_age = elig.get("maxAge")
        if min_age is not None and (not isinstance(min_age, int) or min_age < 0 or min_age > 120):
            add_err("INVALID_AGE_RANGE", "eligibility.minAge", f"Invalid minAge: {min_age}")
        if max_age is not None and (not isinstance(max_age, int) or max_age < 0 or max_age > 120):
            add_err("INVALID_AGE_RANGE", "eligibility.maxAge", f"Invalid maxAge: {max_age}")
        if min_age is not None and max_age is not None and min_age > max_age:
            add_err(
                "INVALID_AGE_RANGE",
                "eligibility",
                f"minAge ({min_age}) exceeds maxAge ({max_age}).",
            )

        min_inc = elig.get("minAnnualIncome")
        max_inc = elig.get("maxAnnualIncome")
        if min_inc is not None and (not isinstance(min_inc, (int, float)) or min_inc < 0):
            add_err("NEGATIVE_INCOME", "eligibility.minAnnualIncome", f"Negative minAnnualIncome: {min_inc}")
        if max_inc is not None and (not isinstance(max_inc, (int, float)) or max_inc < 0):
            add_err("NEGATIVE_INCOME", "eligibility.maxAnnualIncome", f"Negative maxAnnualIncome: {max_inc}")
        if (
            min_inc is not None
            and max_inc is not None
            and isinstance(min_inc, (int, float))
            and isinstance(max_inc, (int, float))
            and min_inc > max_inc
        ):
            add_err(
                "NEGATIVE_INCOME",
                "eligibility",
                f"minAnnualIncome ({min_inc}) exceeds maxAnnualIncome ({max_inc}).",
            )

        for idx, tier in enumerate(elig.get("incomeTiers") or []):
            t_min = tier.get("minAnnualIncome")
            t_max = tier.get("maxAnnualIncome")
            if (t_min is not None and t_min < 0) or (t_max is not None and t_max < 0):
                add_err("NEGATIVE_INCOME", f"eligibility.incomeTiers[{idx}]", "Negative income tier boundary.")

        ru = elig.get("ruralUrban")
        if ru is not None and ru not in VALID_RURAL_URBAN:
            add_err("UNSUPPORTED_VALUES", "eligibility.ruralUrban", f"Invalid ruralUrban: {ru}")

        ib = elig.get("incomeBasis")
        if ib is not None and ib not in VALID_INCOME_BASIS:
            add_err("UNSUPPORTED_VALUES", "eligibility.incomeBasis", f"Invalid incomeBasis: {ib}")

        if elig.get("unverifiedConditions"):
            add_warn(
                "UNVERIFIED_CONDITIONS_PRESENT",
                "eligibility.unverifiedConditions",
                f"{len(elig['unverifiedConditions'])} open-ended/authority-prescribed condition(s) preserved.",
            )

        states_list = elig.get("states") or []
        excl_states_list = elig.get("excludedStates") or []
        contradictory_states = sorted(
            {s for s in states_list if isinstance(s, str)}
            & {s for s in excl_states_list if isinstance(s, str)}
        )
        if contradictory_states:
            add_err(
                "CONTRADICTORY_STATE_EXCLUSION",
                "eligibility.excludedStates",
                f"Contradictory inclusion and exclusion for state(s): {contradictory_states}.",
            )

    # 9. Required documents
    req_docs = record.get("requiredDocuments")
    if not isinstance(req_docs, list):
        add_err("MISSING_REQUIRED_DOCUMENTS", "requiredDocuments", "requiredDocuments must be a list.")
    elif len(req_docs) == 0:
        if not document_section_present:
            add_err(
                "MISSING_REQUIRED_DOCUMENTS",
                "requiredDocuments",
                "No required documents were extracted from the source PDF.",
            )
        else:
            add_warn(
                "EXPLICITLY_EMPTY_DOCUMENTS",
                "requiredDocuments",
                "Source indicates no documents or empty checklist; verify before production.",
            )

    # 10. Application dates & status
    app = record.get("application") or {}
    if app.get("status") not in VALID_APP_STATUSES:
        add_err("UNSUPPORTED_VALUES", "application.status", f"Unsupported status: {app.get('status')}")
    s_raw = app.get("startDate")
    e_raw = app.get("endDate")
    s_dt = _parse_iso_dt(s_raw) if s_raw else None
    e_dt = _parse_iso_dt(e_raw) if e_raw else None
    if s_raw and not s_dt:
        add_err("INVALID_DATE_RANGE", "application.startDate", f"Malformed startDate: {s_raw}")
    if e_raw and not e_dt:
        add_err("INVALID_DATE_RANGE", "application.endDate", f"Malformed endDate: {e_raw}")
    if s_dt and e_dt and s_dt > e_dt:
        add_err("INVALID_DATE_RANGE", "application", f"startDate ({s_raw}) is after endDate ({e_raw}).")

    # 11. Official URLs (never fabricated -> if absent from PDF, route to needs_review)
    links = record.get("officialLinks") or {}
    ow = links.get("officialWebsite")
    ap = links.get("applicationPortal")
    if not ow or not ap:
        add_err(
            "INVALID_OR_MISSING_URL",
            "officialLinks",
            "Official website or application portal URL was not explicitly present in the PDF text (not fabricated).",
        )
    else:
        if not _is_valid_http_url(ow):
            add_err("INVALID_OR_MISSING_URL", "officialLinks.officialWebsite", f"Invalid URL: {ow}")
        if not _is_valid_http_url(ap):
            add_err("INVALID_OR_MISSING_URL", "officialLinks.applicationPortal", f"Invalid URL: {ap}")

    # 12. Source verification safety check (must never auto-verify)
    sv = record.get("sourceVerification") or {}
    if sv.get("verificationStatus") not in VALID_VERIF_STATUSES or sv.get("verificationStatus") == "verified":
        add_err(
            "UNSUPPORTED_VALUES",
            "sourceVerification.verificationStatus",
            "Extracted record cannot be marked as verified automatically.",
        )

    status = "structured" if not errors else "needs_review"
    return ValidationOutcome(status=status, errors=errors, warnings=warnings)
