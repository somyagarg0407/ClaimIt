"""Scheme identification & duplicate-candidate detection module.

Distinguishes verified scheme pages from boilerplate, standalone FAQs,
guidelines, or incomplete extracts; extracts scheme names strictly from
explicit evidence; splits authority (State/UT or Ministry) and portal tags;
and identifies candidate duplicates across documents even when PDFs differ.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

# Canonical 28 States + 8 Union Territories matching ClaimIt frontend/backend
CANONICAL_STATES: tuple[str, ...] = (
    "Andaman and Nicobar Islands",
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chandigarh",
    "Chhattisgarh",
    "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jammu and Kashmir",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Ladakh",
    "Lakshadweep",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Puducherry",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
)

STATE_ALIASES: dict[str, str] = {
    "andaman & nicobar islands": "Andaman and Nicobar Islands",
    "andaman and nicobar": "Andaman and Nicobar Islands",
    "dadra & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    "dnhdd": "Dadra and Nagar Haveli and Daman and Diu",
    "nct of delhi": "Delhi",
    "new delhi": "Delhi",
    "jammu & kashmir": "Jammu and Kashmir",
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "uttaranchal": "Uttarakhand",
}

GENERIC_NON_SCHEME_TITLES = {
    "",
    "sign in",
    "sign out",
    "home",
    "details",
    "benefits",
    "eligibility",
    "myscheme",
    "check eligibility",
    "page not found",
    "error",
}

# Known Central Ministry / Apex Body prefixes appearing right after "Check Eligibility"
AUTHORITY_PREFIX_RE = re.compile(
    r"^(?P<authority>"
    r"(?:Ministry\s+[Oo]f\s+[A-Za-z0-9,&/\-\s()]*?"
    r"(?:Science\s+(?:&|and)\s+Technology|Women\s+(?:&|and)\s+Child\s+Development|"
    r"Social\s+Justice\s+(?:&|and)\s+Empowerment|Youth\s+Affairs\s*(?:&|and)\s*Sports|"
    r"Labour\s+(?:&|and)\s+Employment|Micro,\s*Small\s+(?:&|and)\s+Medium\s+Enterprises|"
    r"Health\s+(?:&|and)\s+Family\s+Welfare|Agriculture\s+(?:&|and)\s+Farmers['’]?\s+Welfare|"
    r"Housing\s+(?:&|and)\s+Urban\s+Affairs|Electronics\s*(?:&|and)\s*(?:IT|Information\s+Technology)|"
    r"Empowerment|Welfare|Education|Technology|Culture|Employment|"
    r"Enterprises|Development|Finance|Health|Agriculture|Commerce|Tourism|"
    r"Textiles|Affairs|Justice|Science|Energy|Environment|Forests|"
    r"Youth|Sports|Railways|Defence|Information|Broadcasting|Housing|"
    r"Urban|Rural|Panchayati Raj|Skill|Entrepreneurship|Shipping|"
    r"Waterways|Roads|Highways|Civil Aviation|Chemicals|Fertilizers|"
    r"Mines|Steel|Coal|Power|Food|Consumer|Fisheries|Animal Husbandry|"
    r"Dairying|Ayush|Statistics|Programme Implementation|Tribal Affairs|"
    r"Minority Affairs|Communications?|Electronics|IT|Social Justice|Women|Child|Shakti)"
    r"|NITI\s+Aayog"
    r"|University Grants Commission"
    r"|AICTE"
    r"))",
    re.IGNORECASE,
)

# Order state patterns longest-first so 'Andaman and Nicobar Islands' matches before shorter names
_STATE_PREFIX_CANDIDATES = sorted(
    [*CANONICAL_STATES, *STATE_ALIASES.keys()],
    key=len,
    reverse=True,
)
_STATE_PREFIX_RE = re.compile(
    r"^(?P<state>" + "|".join(re.escape(s) for s in _STATE_PREFIX_CANDIDATES) + r")(?=(?:\s+[A-Z\"“'‘\(]|[A-Z\"“'‘\(\d]))",
    re.IGNORECASE,
)


def canonicalize_state(raw: str) -> str | None:
    """Normalize a state/UT name to ClaimIt's canonical spelling."""
    norm = re.sub(r"\s+", " ", raw or "").strip()
    if not norm:
        return None
    lower = norm.lower()
    if lower in STATE_ALIASES:
        return STATE_ALIASES[lower]
    for state in CANONICAL_STATES:
        if state.lower() == lower:
            return state
    return None


def split_concatenated_tags(raw_tags: str) -> list[str]:
    """Split concatenated MyScheme tag badges like 'SCFinancial AssistanceTool Kits'."""
    if not raw_tags:
        return []
    cleaned = raw_tags.strip()
    # Protect known mixed-case acronyms like 'PwD', 'PhD' before splitting lowercase->Uppercase
    cleaned = re.sub(r"\bPwD", "\x00PWD\x00", cleaned)
    cleaned = re.sub(r"\bPhD", "\x00PHD\x00", cleaned)
    # Keep acronym runs intact while splitting lowercase->Uppercase transitions
    cleaned = re.sub(r"(?<=[a-z0-9\)])(?=[A-Z])", "|", cleaned)
    # Also split Acronym followed by CapitalizedWord like 'SCFinancial' -> 'SC|Financial'
    cleaned = re.sub(r"(?<=[A-Z])(?=[A-Z][a-z])", "|", cleaned)
    cleaned = cleaned.replace("\x00PWD\x00", "PwD").replace("\x00PHD\x00", "PhD")
    # Split '|PwD|' cleanly if adjacent to capitalized word like 'DisabilityPwDTour'
    cleaned = re.sub(r"(?<=PwD)(?=[A-Z])", "|", cleaned)
    cleaned = re.sub(r"(?<=PhD)(?=[A-Z])", "|", cleaned)
    parts = [p.strip() for p in cleaned.split("|") if p and p.strip()]
    # Deduplicate case-insensitively while preserving order
    seen: set[str] = set()
    tags: list[str] = []
    for part in parts:
        part = re.sub(r"^[\-\.,:;]+|[\-\.,:;]+$", "", part).strip()
        if len(part) >= 2 and part.lower() not in seen:
            seen.add(part.lower())
            tags.append(part)
    return tags


def normalize_scheme_key(name: str) -> str:
    """Mirror ClaimIt backend seedSchemes.js `normalizeSchemeName` for duplicate checks."""
    text = unicodedata.normalize("NFKD", name or "")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = re.sub(r"\(\s*[A-Z0-9][A-Z0-9 .\-/&]*\s*\)", " ", text)
    text = text.lower().replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    text = re.sub(r"\bpm\b", "pradhan mantri", text)
    return re.sub(r"\s+", " ", text).strip()


@dataclass
class SchemeIdentification:
    """Identification result determining whether a file holds a valid government scheme."""

    is_scheme: bool
    document_type: str  # scheme_page | faq_only | guideline_or_manual | incomplete | boilerplate_only
    scheme_name: str | None
    normalized_key: str | None
    authority_header: str | None  # e.g. 'Lakshadweep' or 'Ministry Of Social Justice...'
    authority_level: str | None  # 'state' | 'central' | None
    portal_tags: list[str] = field(default_factory=list)
    confidence: str = "low"  # high | medium | low
    reasons: list[str] = field(default_factory=list)


def identify_scheme(
    cleaned_text: str,
    *,
    page_title_hint: str = "",
) -> SchemeIdentification:
    """Identify whether `cleaned_text` describes a genuine scheme and extract its identity."""
    if not cleaned_text or len(cleaned_text.strip()) < 150:
        return SchemeIdentification(
            is_scheme=False,
            document_type="incomplete",
            scheme_name=None,
            normalized_key=None,
            authority_header=None,
            authority_level=None,
            confidence="low",
            reasons=["Cleaned text has fewer than 150 characters; insufficient evidence."],
        )

    reasons: list[str] = []

    # Check presence of structured MyScheme sections
    has_details = bool(re.search(r"(?:^|\n)Details\b", cleaned_text))
    has_benefits = bool(re.search(r"(?:^|\n)Benefits\b", cleaned_text))
    has_eligibility = bool(re.search(r"(?:^|\n)Eligibility\b", cleaned_text))

    if not (has_details or has_benefits or has_eligibility):
        # Classify non-scheme helper documents conservatively
        if "Frequently Asked Questions" in cleaned_text:
            doc_type = "faq_only"
        elif any(k in cleaned_text.lower() for k in ("guidelines", "user manual", "annexure")):
            doc_type = "guideline_or_manual"
        else:
            doc_type = "incomplete"
        return SchemeIdentification(
            is_scheme=False,
            document_type=doc_type,
            scheme_name=None,
            normalized_key=None,
            authority_header=None,
            authority_level=None,
            confidence="low",
            reasons=[f"Missing core scheme sections (Details/Benefits/Eligibility); classified as {doc_type}."],
        )

    # Extract header segment before "Details"
    m_header = re.search(r"^(?P<header>.+?)\n+Details\b", cleaned_text, re.DOTALL)
    header_block = m_header.group("header").strip() if m_header else ""

    authority_header: str | None = None
    authority_level: str | None = None
    remainder = header_block

    if header_block:
        m_state = _STATE_PREFIX_RE.match(header_block)
        if m_state:
            canon = canonicalize_state(m_state.group("state"))
            if canon:
                authority_header = canon
                authority_level = "state"
                remainder = header_block[m_state.end() :].strip()
        else:
            m_min = AUTHORITY_PREFIX_RE.match(header_block)
            if m_min:
                authority_header = re.sub(r"\s+", " ", m_min.group("authority")).strip()
                # Normalize 'Ministry Of' -> 'Ministry of' cleanly while keeping source text accurate
                authority_header = re.sub(r"\bOf\b", "of", authority_header)
                authority_header = re.sub(r"\bAnd\b", "and", authority_header)
                authority_level = "central"
                remainder = header_block[m_min.end() :].strip()

    # Determine scheme_name strictly from page_title_hint matched against header remainder or validated hint
    scheme_name: str | None = None
    portal_tags: list[str] = []

    norm_hint = re.sub(r"\s+", " ", page_title_hint).strip()
    if norm_hint and norm_hint.lower() not in GENERIC_NON_SCHEME_TITLES and len(norm_hint) >= 3:
        scheme_name = norm_hint
        if remainder:
            # Strip scheme_name prefix from header remainder to isolate concatenated portal tag chips
            esc = re.escape(norm_hint)
            m_match = re.match(rf"^\s*{esc}\s*(?P<tags>.*)$", remainder, re.IGNORECASE | re.DOTALL)
            if m_match:
                portal_tags = split_concatenated_tags(m_match.group("tags"))
            else:
                # Fallback: fuzzy whitespace-normalized comparison if quotes/spaces differed slightly
                rem_norm = re.sub(r"\s+", " ", remainder).strip()
                if rem_norm.lower().startswith(norm_hint.lower()):
                    raw_tags = rem_norm[len(norm_hint) :].strip()
                    portal_tags = split_concatenated_tags(raw_tags)
                else:
                    reasons.append(
                        "Header block differed slightly from page title hint; preserved raw title hint."
                    )
    elif remainder:
        # No reliable page_title_hint; only accept remainder if short/clean enough not to swallow tags blindly
        reasons.append("Missing pre-banner page title hint; scheme name requires manual verification.")

    if not scheme_name or scheme_name.lower() in GENERIC_NON_SCHEME_TITLES:
        return SchemeIdentification(
            is_scheme=False,
            document_type="incomplete",
            scheme_name=None,
            normalized_key=None,
            authority_header=authority_header,
            authority_level=authority_level,
            portal_tags=portal_tags,
            confidence="low",
            reasons=reasons + ["No clear scheme name found from source evidence."],
        )

    confidence = "high" if (has_details and has_benefits and has_eligibility and authority_header) else "medium"
    return SchemeIdentification(
        is_scheme=True,
        document_type="scheme_page",
        scheme_name=scheme_name,
        normalized_key=normalize_scheme_key(scheme_name),
        authority_header=authority_header,
        authority_level=authority_level,
        portal_tags=portal_tags,
        confidence=confidence,
        reasons=reasons,
    )
