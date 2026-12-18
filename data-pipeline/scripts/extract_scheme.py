"""Deterministic, section-aware extraction engine for ClaimIt Phase 2.

Extracts structured scheme fields (department, overview, benefits, eligibility,
exclusions, required documents, application procedure, dates, URLs, categories,
and tags) strictly from explicit evidence in cleaned MyScheme / scheme text.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from urllib.parse import urlparse

from identify_scheme import CANONICAL_STATES, SchemeIdentification, canonicalize_state

CANONICAL_CATEGORIES: tuple[str, ...] = (
    "Education",
    "Farmers",
    "Women",
    "Senior Citizens",
    "Healthcare",
    "Housing",
    "Business",
    "Employment",
    "Disability",
    "Minorities",
    "Students",
)

MONTH_MAP = {
    "january": 1,
    "jan": 1,
    "february": 2,
    "feb": 2,
    "march": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "may": 5,
    "june": 6,
    "jun": 6,
    "july": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sep": 9,
    "sept": 9,
    "october": 10,
    "oct": 10,
    "november": 11,
    "nov": 11,
    "december": 12,
    "dec": 12,
}


@dataclass
class ExtractedSchemeData:
    """Intermediate structured representation extracted deterministically from a document."""

    scheme_name: str
    authority_header: str | None
    authority_level: str | None
    department: str | None
    short_description: str | None
    full_description: str | None
    estimated_benefit: str | None
    benefit_details: list[dict[str, Any]] = field(default_factory=list)
    eligibility: dict[str, Any] = field(default_factory=dict)
    eligibility_source_text: str = ""
    required_documents: list[str] = field(default_factory=list)
    document_source_present: bool = False
    application_mode: str | None = None
    application_steps: list[str] = field(default_factory=list)
    application_processing_time: str | None = None
    application_start_date: str | None = None
    application_end_date: str | None = None
    application_status: str = "Active"
    extracted_urls: list[str] = field(default_factory=list)
    portal_urls: list[str] = field(default_factory=list)
    document_urls: list[str] = field(default_factory=list)
    classified_urls: dict[str, list[str]] = field(default_factory=dict)
    official_website: str | None = None
    application_portal: str | None = None
    categories: list[str] = field(default_factory=list)
    tags: list[str] = field(default_factory=list)
    sections: dict[str, str] = field(default_factory=dict)
    extraction_notes: list[str] = field(default_factory=list)


def split_sections(cleaned_text: str) -> dict[str, str]:
    """Split cleaned scheme text into canonical MyScheme sections monotonically."""
    headings = [
        ("details", r"Details"),
        ("benefits", r"Benefits"),
        ("eligibility", r"Eligibility"),
        ("exclusions", r"Exclusions"),
        ("application_process", r"Application\s+Process"),
        ("documents_required", r"Documents\s+Required"),
        ("faq", r"Frequently\s+Asked\s+Questions"),
        ("sources", r"Sources\s+And\s+References"),
    ]
    pattern = re.compile(
        r"(?:^|\n)\s*(" + "|".join(f"(?P<{k}>{pat})" for k, pat in headings) + r")\b",
        re.MULTILINE,
    )
    matches = list(pattern.finditer(cleaned_text))

    # Enforce structural context:
    # 1) When a genuine "Details" section appears followed by later body sections,
    #    skip tag-chip headings (e.g. "Death Benefits") appearing BEFORE that "Details".
    # 2) Ignore "Details of/for/like/regarding/about" prose phrases (horizontal spaces only,
    #    so "Details\nAbout ..." is never discarded) or "Details" appearing after downstream sections.
    valid_details_indices = [
        i
        for i, m in enumerate(matches)
        if next(k for k, _ in headings if m.group(k) is not None) == "details"
        and not re.match(
            r"^[ \t]+(?:of|for|like|regarding|about)\b",
            cleaned_text[m.end() : m.end() + 20],
            re.IGNORECASE,
        )
    ]
    first_details_idx: int | None = None
    if valid_details_indices:
        cand_idx = valid_details_indices[0]
        if any(
            next(k for k, _ in headings if matches[j].group(k) is not None)
            in {"benefits", "eligibility", "application_process", "documents_required"}
            for j in range(cand_idx + 1, len(matches))
        ):
            first_details_idx = cand_idx

    valid_matches: list[tuple[str, re.Match[str]]] = []
    seen_downstream = False
    for idx, match in enumerate(matches):
        if first_details_idx is not None and idx < first_details_idx:
            continue
        key = next(k for k, _ in headings if match.group(k) is not None)
        trailing_slice = cleaned_text[match.end() : match.end() + 20]
        if key == "details":
            if seen_downstream or re.match(r"^[ \t]+(?:of|for|like|regarding|about)\b", trailing_slice, re.IGNORECASE):
                continue
            if "details" in {k for k, _ in valid_matches}:
                if valid_matches[-1][0] == "details" and not cleaned_text[valid_matches[-1][1].end() : match.start()].strip():
                    valid_matches[-1] = (key, match)
                continue
        else:
            seen_downstream = True
        valid_matches.append((key, match))

    sections: dict[str, str] = {}
    for idx, (key, match) in enumerate(valid_matches):
        start = match.end()
        end = valid_matches[idx + 1][1].start() if idx + 1 < len(valid_matches) else len(cleaned_text)
        content = cleaned_text[start:end].strip()
        if key not in sections:
            sections[key] = content
        elif content and content not in sections[key]:
            sections[key] = f"{sections[key]}\n{content}"
    return sections


def _clean_sentence(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


# Multi-letter dotted acronyms/degrees that must never be split at internal periods
_DOTTED_ABBR_RE = re.compile(
    r"\b(?:"
    r"Ph\.\s*D\.?|M\.\s*Phil\.?|B\.\s*Tech\.?|M\.\s*Tech\.?|B\.\s*E\.?|M\.\s*E\.?|"
    r"B\.\s*A\.?|B\.\s*Com\.?|B\.\s*Sc\.?|B\.\s*B\.\s*A\.?|M\.\s*A\.?|M\.\s*Com\.?|M\.\s*Sc\.?|"
    r"M\.\s*B\.\s*B\.\s*S\.?|B\.\s*D\.\s*S\.?|B\.\s*A\.\s*M\.\s*S\.?|B\.\s*H\.\s*M\.\s*S\.?|"
    r"H\.\s*S\.\s*C\.?|S\.\s*S\.\s*C\.?|S\.\s*S\.\s*L\.\s*C\.?|U\.\s*T\.?|"
    r"i\.\s*e\.?|e\.\s*g\.?|p\.\s*a\.?|p\.\s*m\.?|"
    r"(?:[A-Z]\.){2,}[A-Z]?"
    r")"
)


def _split_sentences(text: str) -> list[str]:
    """Split glued/clean scheme prose into sentences without fracturing dotted acronyms."""
    if not text:
        return []

    # Protect multi-dot acronyms temporarily with NUL-wrapped tokens
    protected: list[str] = []

    def _mask_abbr(m: re.Match[str]) -> str:
        token = f"\x00ABBR{len(protected)}\x00"
        protected.append(m.group(0))
        return token

    work = _DOTTED_ABBR_RE.sub(_mask_abbr, text)

    # Insert sentence break before bullet characters
    work = re.sub(r"\s*[•▪]\s*", "\n", work)
    # Break glued period-to-Capital transitions outside single abbreviations
    work = re.sub(
        r"(?<!\bRs)(?<!\bNo)(?<!\bSl)(?<!\bSt)(?<!\bDr)(?<!\bMr)(?<!\bMs)(?<!\bUT)"
        r"(?<!\bGovt)(?<!\betc)(?<!\bLtd)(?<!\bPvt)(?<!\breg)\."
        r"(?=[A-Z\"“(])",
        ".\n",
        work,
    )
    # Break on standard '. Capital' sentence boundaries
    work = re.sub(
        r"(?<!\bRs)(?<!\bNo)(?<!\bSl)(?<!\bDr)(?<!\bMr)(?<!\bMs)(?<!\bGovt)(?<!\breg)\.\s+(?=[A-Z\"“(])",
        ".\n",
        work,
    )

    lines: list[str] = []
    for part in work.splitlines():
        restored = part
        for idx, orig in enumerate(protected):
            restored = restored.replace(f"\x00ABBR{idx}\x00", orig)
        cleaned = _clean_sentence(restored)
        if cleaned:
            lines.append(cleaned)
    return lines


def _clean_department_candidate(candidate: str) -> str:
    """Strip trailing temporal/verb/conjunction clauses from extracted department names."""
    cand = _clean_sentence(candidate).rstrip(".,;")
    # Cut trailing clauses like ', and eligible students can avail...', ' during the years 2021-22', ' implements the...'
    cand = re.split(
        r"(?:,\s*and\s+(?:eligible|applicants?|candidates?|the\s+scheme|is\s+)|"
        r"\s+(?:during\s+the\s+years?|in\s+the\s+year|on\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}|"
        r"implements\s+the|aims\s+to|started\s+this|with\s+effect\s+from)\b)",
        cand,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0]
    # Remove dangling sub-directorate prefix if it ends cleanly, else keep clean clause
    return cand.strip(" ,.;:-")


def extract_department(
    details_text: str,
    faq_text: str,
    identification: SchemeIdentification,
) -> str | None:
    """Extract implementing department / ministry cleanly from explicit cues or header."""
    # 1. Explicit FAQ answer: "Which Department Manages This Scheme?" / "implementing department?"
    faq_patterns = [
        r"(?:implementing\s+department|department\s+manages\s+this\s+scheme|"
        r"implementing\s+agency(?:\s+for\s+this\s+scheme)?|implemented\s+by\s+which\s+department)\s*\?\s*"
        r"(?:This\s+scheme\s+is\s+(?:managed|implemented|run)\s+by(?:\s+the)?\s+)?"
        r"([A-Z][^\n\?]{5,140}?)(?:\.|\n|$)",
    ]
    for pat in faq_patterns:
        m = re.search(pat, faq_text or "", re.IGNORECASE)
        if m:
            candidate = _clean_department_candidate(m.group(1))
            if (
                5 <= len(candidate) <= 140
                and candidate[0].isupper()
                and not re.match(r"^(?:of|the|a|an|for|in|by)\b", candidate, re.IGNORECASE)
                and "myscheme" not in candidate.lower()
                and not re.search(r"\b(?:implements|can avail|eligible students)\b", candidate, re.IGNORECASE)
            ):
                return candidate

    # 2. Details text explicit attribution: "... by the <Dept/Ministry>, Government of <State>"
    # Also handle pre-verb '<X> Department of <State> launched/started...' (e.g. skhvc copy.pdf).
    dept_patterns = (
        (
            r"(?:launched|introduced|implemented|administered|initiated|operated|started|sanctioned)\s+by\s+(?:the\s+)?"
            r"((?:Directorate|Department|Ministry|Commissionerate|Board|Council|Corporation|Office|Tribal Welfare|Social Welfare)"
            r"[^.\n;]{3,140}?)(?:\.|,\s*(?:aims|to\s+|in\s+the\s+year|under\s+which|for\s+the|and\s+eligible)|\s+(?:during\s+the|on\s+\d)|$)",
            False,
        ),
        (
            r"\bis\s+a\s+(?:welfare|subsidy|social security|financial assistance|scholarship)?\s*scheme\s+(?:of|by)\s+(?:the\s+)?"
            r"([A-Z][^.\n;]{4,140}?)(?:\.|,\s*aims|$)",
            False,
        ),
        (
            r"\b([A-Z][A-Za-z,&\-\s]{2,55}?\s+Department(?:\s+of\s+[A-Z][A-Za-z&\-\s]{2,40}?)?)"
            r"\s+(?:started|launched|introduced|administers|implements)\s+(?:this\s+|the\s+)?scheme\b",
            False,
        ),
        (
            r"\bimplemented\s+through\s+(?:the\s+)?([A-Z][^.\n;]{4,100}?)(?:\.|$)",
            True,
        ),
    )
    host_partner_re = re.compile(
        r"\b(?:institute\s+of\s+technology|university|college|hospital|banks?|regional\s+rural|nationalised)\b",
        re.IGNORECASE,
    )
    for pat, is_through in dept_patterns:
        m = re.search(pat, details_text or "", re.IGNORECASE)
        if m:
            candidate = _clean_department_candidate(m.group(1))
            if is_through and host_partner_re.search(candidate):
                continue
            if (
                5 <= len(candidate) <= 140
                and not re.search(r"\b(is|are|will|was|implements|can avail)\b", candidate.lower())
            ):
                return candidate

    # 3. Direct "Department of ..." or "Ministry of ..." mention inside Details (exclude action verbs)
    m_direct = re.search(
        r"\b((?:Department|Directorate|Ministry)\s+of\s+[A-Z][A-Za-z0-9&\-\s]{2,80}?"
        r"(?:,\s*(?:Government|Govt\.?|Union\s+Territory|UT)\s+of\s+[A-Z][A-Za-z]+(?:\s+(?:&|and|of|[A-Z][A-Za-z]+)){0,4}|"
        r",\s*(?!and\s+eligible\b|Government\b|Govt\b|Union\s+Territory\b|UT\b)[A-Z][A-Za-z0-9&\-\s]{2,60}){0,3})"
        r"(?=(?<!Govt)\.(?!\s*of\b)|;|\s+(?:aims|to\s+|in\s+the\s+year|is\s+|are\s+|was\s+|were\s+|wherein\b|whereby\b|has\s+|implements|during\s+|confers\b|on\s+\d)|,\s*and\s+(?:eligible|applicants?)|$)",
        details_text or "",
    )
    if m_direct:
        candidate = _clean_department_candidate(m_direct.group(1))
        if candidate and not re.search(r"\b(?:implements|can avail)\b", candidate, re.IGNORECASE):
            return candidate

    # 4. Authority header fallback
    if identification.authority_header:
        if identification.authority_level == "central":
            return identification.authority_header
        if identification.authority_level == "state":
            return f"Government of {identification.authority_header}"

    return None


def extract_descriptions(details_text: str) -> tuple[str | None, str | None]:
    """Build clean shortDescription and structured fullDescription without fabricating prose."""
    if not details_text or len(details_text.strip()) < 20:
        return None, None

    cleaned = details_text
    # Remove stray leading UI/label prefixes ('Introduction:', 'Detailed ', 'About ')
    cleaned = re.sub(
        r"^(?:Introduction\s*:?\s*(?:[a-z]\.|[0-9]+\.)?\s*|Detailed\s+(?=[A-Z])|About\s+(?=[A-Z]))",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"(?:^|(?<=[\.\?!\)\"\n]))\s*(?:Objectives?(?:\s+of\s+the\s+Scheme)?|OBJECTIVE)\s*(?::\s*|(?=[A-Z]))",
        "\n\nObjective: ",
        cleaned,
    )

    parts = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    sentences = _split_sentences(parts[0]) if parts else _split_sentences(cleaned)
    substantive = [
        s
        for s in sentences
        if len(s) >= 15 and not re.match(r"^(?:[a-z0-9]{1,2}|[ivxlcdm]+)[.)]?$", s, re.IGNORECASE)
    ]
    short_desc: str | None = None
    first = substantive[0] if substantive else (sentences[0] if sentences else None)
    if first:
        if len(first) <= 230:
            short_desc = first
        else:
            # Trim cleanly on word boundary <= 220 chars
            short_desc = first[:217].rsplit(" ", 1)[0].rstrip(",;:") + "..."

    # Build readable multi-paragraph fullDescription
    formatted_paragraphs: list[str] = []
    for block in parts:
        sub_sentences = _split_sentences(block)
        if sub_sentences:
            formatted_paragraphs.append(" ".join(sub_sentences))
    full_desc = "\n\n".join(formatted_paragraphs).strip() or None
    return short_desc, full_desc


def _parse_indian_number(num_str: str, unit: str | None = None) -> float | None:
    """Convert Indian formatted number string (e.g. '2,50,000', '6.25', 'lakhs') to float."""
    raw = re.sub(r"[,\s]", "", num_str or "")
    try:
        val = float(raw)
    except ValueError:
        return None
    u = (unit or "").strip().lower()
    if u.startswith(("lakh", "lac")):
        val *= 100_000
    elif u.startswith(("crore", "cr")):
        val *= 10_000_000
    return val


def extract_benefits(benefits_text: str) -> tuple[str | None, list[dict[str, Any]]]:
    """Extract primary benefit summary and itemized currency/type/frequency details."""
    if not benefits_text or len(benefits_text.strip()) < 8:
        return None, []
    lower_check = benefits_text.strip().lower()
    if lower_check in {"no benefits", "na", "n/a", "nil"}:
        return None, []

    sentences = _split_sentences(benefits_text)
    benefit_details: list[dict[str, Any]] = []

    money_re = re.compile(
        r"(?:₹|Rs\.?\s*)\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(/-)?\s*(lakhs?|lacs?|crores?)?",
        re.IGNORECASE,
    )
    pct_re = re.compile(r"\b(\d+(?:\.\d+)?)\s*%")
    freq_re = re.compile(
        r"\b(per\s+month|monthly|p\.m\.|per\s+annum|per\s+year|annually|p\.a\.|quarterly|one[\s-]time|per\s+day)\b",
        re.IGNORECASE,
    )
    type_keywords = (
        ("subsidy", "Subsidy"),
        ("grant", "Grant"),
        ("scholarship", "Scholarship"),
        ("stipend", "Stipend"),
        ("pension", "Pension"),
        ("loan", "Loan"),
        ("insurance", "Insurance"),
        ("ex-gratia", "Ex-gratia"),
        ("ex gratia", "Ex-gratia"),
        ("allowance", "Allowance"),
        ("award", "Award"),
        ("tool kit", "Toolkit / Equipment"),
        ("toolkit", "Toolkit / Equipment"),
        ("financial assistance", "Financial Assistance"),
        ("reimbursement", "Reimbursement"),
    )

    quantified_lines: list[str] = []
    substantive_lines: list[str] = []
    for sent in sentences:
        # Clean dangling list number artifacts like "...year.2." or leading "1. "
        clean_sent = re.sub(r"^(?:\d{1,3}|[a-z])[.)]\s+", "", re.sub(r"\.\d+\.$", ".", sent)).strip()
        if not clean_sent or re.match(r"^(?:\d{1,3}|[a-z]|[ivxlcdm]+)[.)]?$", clean_sent, re.IGNORECASE) or len(clean_sent) < 6:
            continue
        substantive_lines.append(clean_sent)
        amounts: list[dict[str, Any]] = []
        for m in money_re.finditer(clean_sent):
            val = _parse_indian_number(m.group(1), m.group(3))
            if val is not None:
                amounts.append(
                    {
                        "raw": _clean_sentence(m.group(0)),
                        "amount_inr": int(val) if val.is_integer() else val,
                        "currency": "INR",
                    }
                )
        pcts = [f"{m.group(1)}%" for m in pct_re.finditer(clean_sent)]
        freq_m = freq_re.search(clean_sent)
        b_types = [label for kw, label in type_keywords if kw in clean_sent.lower()]

        benefit_details.append(
            {
                "text": clean_sent,
                "amounts": amounts,
                "percentages": pcts,
                "frequency": freq_m.group(1) if freq_m else None,
                "benefitTypes": b_types,
            }
        )
        if amounts or pcts:
            quantified_lines.append(clean_sent)

    # Build concise, honest estimatedBenefit prioritizing quantified summary lines,
    # falling back cleanly to substantive non-cash benefit descriptions.
    if len(quantified_lines) == 1:
        summary = quantified_lines[0]
    elif len(quantified_lines) > 1:
        summary = " | ".join(quantified_lines[:2])
        if len(quantified_lines) > 2:
            summary += f" (+{len(quantified_lines) - 2} more benefit components)"
    elif len(substantive_lines) == 1:
        summary = substantive_lines[0]
    elif len(substantive_lines) > 1:
        summary = " | ".join(substantive_lines[:2])
    else:
        summary = _clean_sentence(benefits_text) if not sentences else ""

    if len(summary) > 260:
        summary = summary[:257].rsplit(" ", 1)[0].rstrip(",;:") + "..."

    return summary or None, benefit_details


def _extract_age(elig_text: str, notes: list[str]) -> tuple[int | None, int | None, list[str]]:
    """Extract explicit minAge / maxAge cleanly, supporting multi-tier and 60+ phrasing."""
    min_age: int | None = None
    max_age: int | None = None
    extra_notes: list[str] = []

    raw_age_sentences = [
        s
        for s in _split_sentences(elig_text)
        if re.search(r"\b(?:age|aged|years?\s+of\s+age|years?\s+old)\b", s, re.IGNORECASE)
        and not re.match(r"^(?:Course\s+Eligibility|Duration|Repayment|Moratorium)\b", s, re.IGNORECASE)
    ]
    if not raw_age_sentences:
        return None, None, extra_notes

    # Filter out category-specific relaxation sentences (keeping general base age sentences intact)
    relax_only_re = re.compile(
        r"\b(?:age\s+relaxation|relaxation\s+in\s+age|relaxable\s+(?:up\s*to|by)|"
        r"(?:for|in\s+case\s+of)\s+(?:SC|ST|OBC|Women|Divyangjan|persons?\s+with\s+(?:benchmark\s+)?disabilit(?:y|ies)))\b",
        re.IGNORECASE,
    )
    base_sentences = [
        s
        for s in raw_age_sentences
        if not (relax_only_re.search(s) and "general category" not in s.lower())
    ]
    if not base_sentences:
        base_sentences = raw_age_sentences

    # Strip non-age duration clauses inside sentences (e.g. 'duration up to 2 years', 'residing for at least 5 years')
    cleaned_age_sents = [
        re.sub(
            r"\b(?:duration|course|residing|resident|experience|existence|service|past|last|previous|gap\s+of)\s+"
            r"[^.,;]{0,35}?\d+\s*years?",
            " ",
            s,
            flags=re.IGNORECASE,
        )
        for s in base_sentences
    ]

    # Check if there are multiple distinct track/gender-dependent age ceilings across sentences
    # e.g., "For JRF: 35 years for male ... 40 years for female ... For RA: 40 years ... 45 years"
    tier_nums = [int(n) for n in re.findall(r"\b(\d{1,3})\s*years?", " ".join(cleaned_age_sents), re.IGNORECASE) if 10 <= int(n) <= 100]
    has_gender_or_track_tiers = (
        len(set(tier_nums)) > 2
        and bool(re.search(r"\b(?:male|female|JRF|RA|Research\s+Associateship|Fellowship)\b", " ".join(cleaned_age_sents), re.IGNORECASE))
    )
    if has_gender_or_track_tiers:
        extra_notes.append(
            "Multiple track/gender-specific age tiers detected; preserved verbatim in additionalConditions instead of collapsing to a single scalar."
        )
        return None, None, extra_notes

    age_scope = " ".join(cleaned_age_sents)

    # Case 1: "completed 18 years of age and has not completed 60 years" -> min 18, max 59
    m_comp = re.search(
        r"completed\s+(\d{1,3})\s+years?(?:\s+of\s+age)?\s+and\s+(?:has|have)\s+not\s+completed\s+(\d{1,3})\s+years?",
        age_scope,
        re.IGNORECASE,
    )
    if m_comp:
        min_age = int(m_comp.group(1))
        max_age = int(m_comp.group(2)) - 1
        extra_notes.append(
            f"Original age wording: \"{m_comp.group(0)}\" (mapped maxAge={max_age} for inclusive range)."
        )
        return min_age, max_age, extra_notes

    # Case 2: Explicit range "between 18 and 35 years" / "18 to 60 years" / "18-45 years"
    range_patterns = [
        r"(?:between\s+)?(\d{1,3})\s*(?:to|and|-|–)\s*(\d{1,3})\s*years?(?:\s+of\s+age)?",
        r"age\s*(?:group|limit|range)?\s*(?:of|:)?\s*(\d{1,3})\s*[-–to]+\s*(\d{1,3})\s*(?:yrs?|years?)?",
    ]
    for pat in range_patterns:
        m = re.search(pat, age_scope, re.IGNORECASE)
        if m:
            a1, a2 = int(m.group(1)), int(m.group(2))
            min_age, max_age = a1, a2
            if min_age > max_age:
                notes.append(f"Detected inverted age range ({min_age}-{max_age}) in eligibility text.")
            return min_age, max_age, extra_notes

    # Case 3: Lower bound only (including "is 60 years or more", "attaining 55 years", "60 years and above")
    m_min = re.search(
        r"(?:minimum\s+age(?:\s+limit)?(?:\s+is|\s+of|\s*:\s*)?|at\s+least|not\s+less\s+than|above|completed|attaining)\s*(?:of\s+)?(\d{1,3})\s*years?(?:\s+of\s+age)?|"
        r"(\d{1,3})\s*years?(?:\s+of\s+age)?\s*(?:and|or)\s*(?:above|more|older)",
        age_scope,
        re.IGNORECASE,
    )
    if m_min:
        val = int(m_min.group(1) or m_min.group(2))
        if val <= 100:
            min_age = val

    # Case 4: Strict upper bound ("below 30 years", "under 30 years") -> maxAge = N-1 + note
    m_strict_max = re.search(
        r"(?:below|under|less\s+than)\s+(?:the\s+age\s+of\s+)?(\d{1,3})\s*years?(?:\s+of\s+age)?",
        age_scope,
        re.IGNORECASE,
    )
    m_inc_max = re.search(
        r"(?:upper\s+age\s+limit(?:\s+(?:for\s+applying|as\s+of[^,]{0,90}|for\s+general\s+category))?(?:\s*,?\s*is|\s+will\s+be|\s+of)?|"
        r"maximum\s+age(?:\s+limit)?(?:\s+is|\s+of|\s*:\s*)?|(?:age\s+)?up\s*to|not\s+(?:more|exceed|above)\s+(?:than\s+)?)\s*(?:up\s*to\s+)?(\d{1,3})\s*years?",
        age_scope,
        re.IGNORECASE,
    )
    if m_strict_max:
        val = int(m_strict_max.group(1))
        if val <= 110:
            max_age = val - 1
            extra_notes.append(
                f"Original age wording: \"{m_strict_max.group(0)}\" (strict upper bound mapped to maxAge={max_age})."
            )
    elif m_inc_max:
        val = int(m_inc_max.group(1))
        if val <= 110:
            max_age = val

    return min_age, max_age, extra_notes


def _extract_income(sentences: list[str]) -> dict[str, Any]:
    """Extract annual income limits, basis (individual vs household), and tiers."""
    result: dict[str, Any] = {
        "minAnnualIncome": None,
        "maxAnnualIncome": None,
        "incomeBasis": None,
        "incomeTiers": [],
        "incomeNotes": [],
    }
    money_re = re.compile(
        r"(?:(?:₹|Rs\.?\s*)\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:/-\s*)?(lakhs?|lacs?|crores?)?|"
        r"\b([0-9][0-9,]*(?:\.[0-9]+)?)\s*(lakhs?|lacs?|crores?)\b)",
        re.IGNORECASE,
    )
    benefit_prefix_re = re.compile(
        r"\b(?:assistance|benefit|grant|subsidy|pension|loan|scholarship|allowance|"
        r"stipend|aid|relief|incentive|compensation)\s+"
        r"(?:of|up\s*to|upto|worth|@|amount(?:ing)?\s+to)?\s*$",
        re.IGNORECASE,
    )
    income_sentences = [
        s
        for s in sentences
        if re.search(r"\b(?:income|BPL|earnings?)\b", s, re.IGNORECASE)
        and money_re.search(s)
    ]
    if not income_sentences:
        return result

    # Detect household vs individual basis
    joined = " ".join(income_sentences).lower()
    if any(k in joined for k in ("family income", "household income", "families with an annual income", "per family", "parents", "parental", "guardian", "spouse")):
        result["incomeBasis"] = "household"
    elif any(k in joined for k in ("individual income", "personal income", "applicant's income", "own income")):
        result["incomeBasis"] = "individual"

    # Extract annual ceiling / floor per sentence
    distinct_caps: list[tuple[str, int]] = []
    for sent in income_sentences:
        s_low = sent.lower()
        is_annual = any(k in s_low for k in ("annual", "per annum", "per year", "yearly", "p.a."))
        is_monthly = any(k in s_low for k in ("per month", "monthly", "p.m."))
        if is_monthly and not is_annual:
            result["incomeNotes"].append(f"Monthly income condition preserved verbatim: {sent}")
            continue

        amounts = []
        for m in money_re.finditer(sent):
            # Do not confuse a benefit/grant/scholarship payout in the same sentence with an income ceiling
            pre_ctx = sent[max(0, m.start() - 50) : m.start()]
            if benefit_prefix_re.search(pre_ctx):
                continue
            num_str = m.group(1) or m.group(3)
            unit = m.group(2) or m.group(4)
            val = _parse_indian_number(num_str, unit)
            if val is not None:
                amounts.append(int(val))

        if not amounts:
            continue

        if not is_annual and max(amounts) < 100000:
            result["incomeNotes"].append(f"Ambiguous income period preserved verbatim: {sent}")
            continue

        # Normalize negated ceiling/floor phrases BEFORE checking "more than" / "less than"
        s_no_neg_max = re.sub(
            r"\b(?:should\s+not\s+(?:be\s+)?(?:more|greater|higher)\s+than|"
            r"not\s+(?:be\s+)?(?:more|greater|higher)\s+than|"
            r"no\s+(?:more|greater|higher)\s+than|"
            r"not\s+above|does\s+not\s+exceed|should\s+not\s+exceed|not\s+exceed(?:ing)?)\b",
            " __MAX_LIMIT__ ",
            s_low,
        )
        s_norm = re.sub(r"\bnot\s+(?:be\s+)?less\s+than\b", " __MIN_LIMIT__ ", s_no_neg_max)
        is_max = "__MAX_LIMIT__" in s_norm or any(
            k in s_norm for k in ("up to", "upto", "below", "less than", "maximum", "ceiling", "within", "upper limit")
        )
        is_min = "__MIN_LIMIT__" in s_norm or any(
            k in s_norm for k in ("minimum", "at least", "more than", "above", "greater than")
        )

        if len(amounts) == 1:
            amt = amounts[0]
            if is_min and not is_max:
                result["minAnnualIncome"] = amt
            else:
                distinct_caps.append((sent, amt))
        elif len(amounts) == 2 and ("to" in s_low or "between" in s_low or "-" in sent):
            lo, hi = sorted(amounts)
            result["incomeTiers"].append(
                {
                    "label": "Specified Income Bracket",
                    "minAnnualIncome": lo,
                    "maxAnnualIncome": hi,
                    "description": sent,
                }
            )
        else:
            result["incomeNotes"].append(f"Multi-value income rule preserved verbatim: {sent}")

    # Only assign scalar maxAnnualIncome if there is a single unambiguous cap;
    # if multiple conditional caps exist (e.g. Rural vs Urban or different categories), record them as incomeTiers + notes!
    unique_vals = sorted({amt for _, amt in distinct_caps})
    if len(unique_vals) == 1 and not result["incomeTiers"]:
        result["maxAnnualIncome"] = unique_vals[0]
    elif len(unique_vals) > 1:
        for sent, amt in distinct_caps:
            label = "Rural" if "rural" in sent.lower() else ("Urban" if "urban" in sent.lower() else "Category Tier")
            result["incomeTiers"].append(
                {
                    "label": label,
                    "maxAnnualIncome": amt,
                    "description": sent,
                }
            )
        result["incomeNotes"].append(
            "Multiple conditional income limits detected; preserved as separate incomeTiers."
        )

    return result


_DISABILITY_TRIGGER_RE = re.compile(
    r"\b(?:disabled|disability|diable|differently[\s\-]abled|physically\s+handicapped|PwD|benchmark\s+disability|divyang(?:jan)?)\b",
    re.IGNORECASE,
)


def _extract_disability_min_percentage(sentence: str) -> int | None:
    """Extract disability percentage ONLY when attached to disability severity (never marks/seats/weightage)."""
    pct_unit = r"(?:%|percent|per\s*cent)"
    patterns = (
        rf"\b(\d{{1,3}})(?:\s*(?:-|to|–)\s*\d{{1,3}})?\s*{pct_unit}\s*(?:and\s+above\s+|or\s+more\s+)?(?:of\s+)?(?:certified\s+)?(?:disability|benchmark\s+disability)\b",
        rf"\bdisability\s*(?:of\s+(?:the\s+)?(?:applicant|candidate|beneficiary|student|person)\s+)?(?:percentage|extent|of)?(?:\s*\(%\))?\s*(?:(?:should\s+be|must\s+be|should\s+range\s+from|range\s+from|is|[:\-]|above|minimum\s*[:\-]?|at\s+least)\s*)*(\d{{1,3}})(?:\s*(?:-|to|–)\s*\d{{1,3}})?\s*{pct_unit}",
        rf"\bhaving\s+(\d{{1,3}})(?:\s*(?:-|to|–)\s*\d{{1,3}})?\s*{pct_unit}\s*(?:and\s+above\s+|or\s+more\s+)?(?:[^\n.]{{0,30}})?disability\b",
        rf"\b(?:blindness|locomotor\s+disability|hearing\s+impairment|intellectual\s+disability|mental\s+illness|low\s+vision)\D{{0,12}}(\d{{1,3}})\s*{pct_unit}",
    )
    for pat in patterns:
        m = re.search(pat, sentence, re.IGNORECASE)
        if m:
            tail = sentence[m.end() : m.end() + 25].lower()
            if re.match(r"^\s*(?:of\s+)?(?:marks|seats|quota|reservation|weightage|candidates)\b", tail):
                continue
            pct = int(m.group(1))
            if 1 <= pct <= 100:
                return pct
    return None


def _classify_disability_sentence(sentence: str) -> tuple[str, int | None]:
    """Classify disability mention into ('mandatory' | 'optional' | 'unrelated', min_pct)."""
    if not _DISABILITY_TRIGGER_RE.search(sentence):
        return "unrelated", None

    # Type C: Unrelated benefit-name / statutory continuation / institutional rubric /
    # insurance nominee & risk coverage clauses / portal UI form dump
    if re.search(
        r"\b(?:selection\s+criteria|weightage|service\s+for\s+(?:people|persons|children)\s+with\s+[^\n.]{0,30}disabilit|institution\s+has)\b",
        sentence,
        re.IGNORECASE,
    ):
        return "unrelated", None
    if re.search(
        r"\bCaste\s*\*?\s*:\s*All\b|\bReligion\s*:\s*All\b|\b\d+\)\s*Disability\s*:\s*Disability\s+Percentage",
        sentence,
        re.IGNORECASE,
    ):
        return "unrelated", None
    if re.search(
        r"\b(?:name\s+of\s+the\s+nominee|auto[\s\-]?debit|premium\s+will\s+be|risk\s+coverage|accidental\s+death\s+and\s+(?:full\s+)?(?:permanent\s+)?disability)\b",
        sentence,
        re.IGNORECASE,
    ) and not re.search(
        r"\b(?:applicant|candidate|beneficiary|student)\s+(?:must|should|shall)\s+be\s+(?:a\s+)?(?:disabled|differently[\s\-]abled|PwD)\b",
        sentence,
        re.IGNORECASE,
    ):
        return "unrelated", None
    if re.search(
        r"\b(?:permanent|partial|total)?\s*disability\s+(?:benefit|pension|allowance|relief)\b",
        sentence,
        re.IGNORECASE,
    ) and not re.search(
        r"\b(?:applicant|candidate|beneficiary|student)\s+(?:must|should|shall)\s+be\s+(?:a\s+)?(?:disabled|differently[\s\-]abled|PwD)\b",
        sentence,
        re.IGNORECASE,
    ):
        return "unrelated", None

    # Type B: Optional relaxation, reservation quota, OR branch, benefit exception, parent/ward track,
    # multi-category list (SC/ST/OBC and PWD, SC/ST/Women/Physically Handicapped), or inclusive note
    is_explicit_or = bool(
        re.match(r"^\s*(?:\(or\)|OR(?=[A-Z\s]))", sentence)
        or re.search(r"\s+\bOR\b\s+|\(or\)", sentence)
    )
    is_optional_track = bool(
        re.search(
            r"(?:\bSC\s*/\s*ST(?:\s*/\s*(?:OBC|Women))?\s*(?:/|\s+and\s+)\s*(?:PWD|PH|Physically\s+Handicapped)\b|"
            r"\breserved\s+categor(?:y|ies)\s*(?:\([^)]*|i\.?e\.?[^.]{0,30})(?:PWD|PH|disab)|"
            r"\b(?:age\s+)?relax(?:ed|able|ation)\b|\bconcession\b|\bexempt(?:ed|ion)\b|"
            r"\bseats?\s+will\s+(?:also\s+)?be\s+reserved\b|"
            r"\b\d+\s*%\s*(?:seats?|reservation|quota)\b|"
            r"\b(?:stipends?|scholarships?|allowances?|benefits?|pensions?)\s+may\s+be\s+(?:granted|renewed|enhanced|extended)(?:\s+or\s+(?:granted|renewed|enhanced|extended))?\s+for\b.*\bdisabilit|"
            r"\bwards?\s+of\b[^\n.]{0,60}\b(?:disabled|disability)\b|wards\s+of\s+ex-|\border\s+of\s+preference\b|"
            r"^\s*\([b-z]\)\s+[^\n.]{0,60}\bdisabled\b|"
            r"\badditional\s+(?:allowance|benefit|assistance|support)\b.*\b(?:disabled|disabilit|PwD|handicapped)\b|"
            r"\bif\s+(?:the\s+)?(?:student|applicant|beneficiary)\s+is\s+(?:a\s+)?(?:disabled|differently[\s\-]abled|PwD)\b|"
            r"\b(?:priority|preference)\s+(?:will|shall)?\s*(?:be\s+)?given\b|"
            r"\bincluding\b[^\n.]{0,45}\b(?:physically\s+handicapped|disabled|differently[\s\-]abled|PwD|divyang))",
            sentence,
            re.IGNORECASE,
        )
    )
    if is_explicit_or or is_optional_track:
        return "optional", _extract_disability_min_percentage(sentence)

    # Type A: Explicitly mandatory disability eligibility criterion
    return "mandatory", _extract_disability_min_percentage(sentence)


def extract_eligibility(
    elig_text: str,
    excl_text: str,
    details_text: str,
    identification: SchemeIdentification,
    notes: list[str],
) -> dict[str, Any]:
    """Map explicitly stated eligibility & exclusion criteria into ClaimIt's Schema structure."""
    sentences = _split_sentences(elig_text)
    excl_sentences = _split_sentences(excl_text)

    combined_for_exclusions = list(excl_sentences)
    remaining_sentences: list[str] = []
    for s in sentences:
        low = s.lower()
        if any(
            k in low
            for k in (
                "not be eligible",
                "not eligible",
                "will not be allowed",
                "are not allowed",
                "not allowed to apply",
                "excluded",
                "not eligible to avail",
                "not covered under",
                "already availed",
                "already benefited",
            )
        ):
            combined_for_exclusions.append(s)
        else:
            remaining_sentences.append(s)

    # 1. Age
    min_age, max_age, age_notes = _extract_age(elig_text, notes)

    # 2. Income
    income_info = _extract_income(remaining_sentences)

    # 3. States & Excluded States (never treat scheme title/board words as state exclusion)
    states: list[str] = []
    excluded_states: list[str] = []
    for s in remaining_sentences:
        low = s.lower()
        if any(k in low for k in ("resident of", "domicile", "native of", "belonging to", "citizens of", "residing in", "established in", "residents of")):
            for st in CANONICAL_STATES:
                if re.search(rf"\b{re.escape(st)}\b", s, re.IGNORECASE) and st not in states:
                    states.append(st)

    # If scheme authority header is a State/UT and states is empty, check it isn't explicitly pan-India
    if not states and identification.authority_level == "state" and identification.authority_header:
        if "all india" not in elig_text.lower() and "across india" not in elig_text.lower():
            states.append(identification.authority_header)

    for s in combined_for_exclusions:
        for st in CANONICAL_STATES:
            # Require explicit geographic exclusion syntax (not state name inside scheme title / board)
            pat_excl_state = re.compile(
                rf"\b(?:except|excluding|other\s+than)\s+(?:the\s+(?:state|UT|residents?)\s+of\s+)?{re.escape(st)}\b|"
                rf"\b(?:residents?|citizens?|domiciles?|applicants?)\s+(?:of|from)\s+{re.escape(st)}\s+(?:are|shall|will)\s+not\s+(?:be\s+)?eligible\b",
                re.IGNORECASE,
            )
            if pat_excl_state.search(s) and st not in states and st not in excluded_states:
                excluded_states.append(st)

    # 4. Gender & 5. Caste Categories & 10. Disability & OR-branches
    age_relax_re = re.compile(
        r"\b(?:age\s+relaxation|upper\s+age\s+limit|relaxable\s+(?:up\s*to|by)|relaxation\s+in\s+age)\b",
        re.IGNORECASE,
    )
    mandatory_elig_sentences = [
        s for s in remaining_sentences if not age_relax_re.search(s)
    ]
    mandatory_elig_text = " ".join(mandatory_elig_sentences)
    mandatory_elig_low = mandatory_elig_text.lower()

    # Detect explicit OR / alternative eligibility tracks (so alternatives aren't forced mandatory)
    or_branches: list[dict[str, Any]] = []
    direct_elig_hits = [
        s for s in remaining_sentences
        if re.search(r"\b(?:directly\s+eligible|also\s+available\s+to|other\s+category\s+of\s+eligible)\b", s, re.IGNORECASE)
    ]
    explicit_or_hits = [
        s for s in remaining_sentences
        if re.search(r"\bOR\b|\(or\)", s)
    ]
    has_alternative_tracks = bool(direct_elig_hits and len(remaining_sentences) >= 2) or bool(explicit_or_hits)
    if direct_elig_hits:
        # e.g. APST scheduled tribes vs non-APST local district residents vs Govt employees & dependents
        for track_s in remaining_sentences:
            or_branches.append(
                {
                    "label": "Alternative Eligibility Path",
                    "conditions": {"description": track_s},
                }
            )
    elif explicit_or_hits:
        for or_s in explicit_or_hits:
            parts = re.split(r"\s*\(or\)\s*|\s+\bOR\b\s+", or_s, maxsplit=1)
            if len(parts) == 2:
                or_branches.append({"label": "Option A", "conditions": {"description": parts[0].strip()}})
                or_branches.append({"label": "Option B", "conditions": {"description": parts[1].strip()}})

    gender: list[str] = []
    if re.search(r"\b(?:only\s+(?:for\s+)?(?:women|females?|girls?)|applicant\s+must\s+be\s+(?:a\s+)?(?:female|woman|girl|widow))\b", mandatory_elig_low):
        gender = ["Female"]
    elif re.search(r"\b(?:female|women|girl\s+child(?:ren)?|pregnant\s+women|lactating\s+mothers?)\b", mandatory_elig_low) and not re.search(
        r"\b(?:male|men|boys?|including\s+women|irrespective\s+of\s+gender|all\s+genders?)\b",
        mandatory_elig_low,
    ):
        gender = ["Female"]
    elif re.search(r"\b(?:male\s+or\s+female|both\s+male\s+and\s+female|men\s+and\s+women)\b", mandatory_elig_low):
        gender = ["Male", "Female", "Other"] if "transgender" in mandatory_elig_low else ["Male", "Female"]
    elif re.search(r"\b(?:all\s+genders?|irrespective\s+of\s+gender)\b", mandatory_elig_low):
        gender = ["Male", "Female", "Other"]

    # 5. Caste Categories (never force a caste if alternative non-caste tracks exist in OR branches)
    caste_categories: list[str] = []
    caste_map = (
        (r"(?i:\bscheduled\s+castes?\b)|\bSC\b", "SC"),
        (r"(?i:\bscheduled\s+tribes?\b)|\bST\b", "ST"),
        (r"(?i:\bother\s+backward\s+class(?:es)?\b|\bmembers?\s+of\s+backward\s+classes\b)|\bOBC\b", "OBC"),
        (r"(?i:\beconomically\s+weaker\s+sections?\b)|\bEWS\b", "EWS"),
        (r"(?i:\bgeneral\s+category\b)", "General"),
        (r"(?i:\bminority\s+communit(?:y|ies)\b|\bminorities\b)", "Minority"),
    )
    if not direct_elig_hits:
        for pat, label in caste_map:
            for s in mandatory_elig_sentences:
                if re.search(pat, s) and not re.search(r"\b(?:priority|preference|also\s+available)\b", s, re.IGNORECASE):
                    if label not in caste_categories:
                        caste_categories.append(label)
    else:
        notes.append("Alternative non-caste eligibility paths detected; preserved via orBranches instead of mandatory casteCategories.")

    # 6. Occupations (singular + plural target nouns)
    occupations: list[str] = []
    occ_rules = (
        (r"\bunorganized\s+(?:sector\s+)?workers?", "Unorganized Sector Worker"),
        (r"\bconstruction\s+workers?", "Construction Worker"),
        (r"\b(?:landholding\s+farmers?|small\s+(?:and|&)?\s*marginal\s+farmers?|cultivators?|farmers?)", "Farmer"),
        (r"\bstudents?", "Student"),
        (r"\bunemployed\s+youths?", "Unemployed Youth"),
        (r"\bstreet\s+vendors?", "Street Vendor"),
        (r"\bmigrant\s+workers?", "Migrant Worker"),
        (r"\bgig\s+workers?", "Gig Worker"),
        (r"\bentrepreneurs?", "Entrepreneur"),
        (r"\bself[\s\-]employed", "Self Employed"),
    )
    combined_lead = f"{elig_text}\n{details_text[:450]}"
    for pat, canon in occ_rules:
        if re.search(pat, elig_text, re.IGNORECASE) and canon not in occupations:
            occupations.append(canon)
        elif (
            canon in ("Student", "Farmer", "Unorganized Sector Worker", "Unemployed Youth")
            and re.search(rf"\b(?:for|to)\s+(?:the\s+)?(?:(?:bright|eligible|children\s+of)\s+[\w\s]{{0,25}}?)?{pat[2:]}", combined_lead, re.IGNORECASE)
            and canon not in occupations
        ):
            occupations.append(canon)

    # 7. Education (preserve all valid accepted levels; exclude Desirable/prerequisite/portal UI dropdowns & PHD Chamber)
    elig_mandatory_edu_text = re.split(r"(?:^|\b|\.)Desirable(?=[A-Z:\s])", elig_text, maxsplit=1)[0]
    elig_low = elig_mandatory_edu_text.lower()
    edu_source_text = re.sub(
        r"\d+\)\s*Education:\s*Educational\s+Qualification:\s*Class\s+1st.*?Education\s+Status:.*?(?=\d+\)|$)",
        " ",
        elig_mandatory_edu_text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    edu_source_text = re.sub(
        r"\bPHD\s+(?:Chamber(?:\s+of\s+Commerce(?:\s+and\s+Industry)?)?|CCI)\b",
        " ",
        edu_source_text,
        flags=re.IGNORECASE,
    )
    edu_low = edu_source_text.lower()
    education: list[str] = []
    is_negative_or_dropout = bool(re.search(r"\b(?:failed|drop[\s\-]?out)\b", edu_low))
    if not is_negative_or_dropout:
        # Match Ph.D / Doctorate only in educational contexts (never 'PHD Chamber of Commerce' or unrelated acronyms)
        has_doctorate = bool(
            re.search(
                r"(?:\bdoctorate\b|\bdoctoral\s+(?:degree|qualification|program(?:me)?|fellowship|research|scholars?)\b|"
                r"\bph\.?\s*d\.?(?!\s*(?:chamber|cci))(?![A-Za-z0-9])"
                r"(?=(?:\s*(?:degree|programme?|program|theses|thesis|scholars?|candidates?|holders?|course|qualification|fellowship|level|or\b|and\b|,|\.|/|\)|$)))|"
                r"\b(?:possess|having|with|hold(?:ing)?|pursuing|awarded|completed)\s+(?:a\s+)?ph\.?\s*d\.?(?!\s*(?:chamber|cci))(?![A-Za-z0-9]))",
                edu_source_text,
                re.IGNORECASE,
            )
        )
        if has_doctorate:
            education.append("Doctorate")
        if re.search(
            r"\b(?:post[\s\-]?graduat(?:e|ion)|"
            r"master['’]s(?:\s+(?:degree|qualification|program(?:me)?|course|level|students?))?"
            r"(?=(?:\s*(?:degree|qualification|program(?:me)?|course|level|in\b|or\b|and\b|[.,/;:\)]|$)))|"
            r"m\.?\s*tech(?![A-Za-z0-9])|m\.?\s*sc\b|m\.?\s*com\b)",
            edu_low,
        ):
            education.append("Postgraduate")
        # Ignore 'with ... bachelor's degree' when it is a prerequisite beneath a mandatory Master's degree
        ug_check_text = re.sub(
            r"master['’]s\s+(?:degree|qualification)\s+with\s+[^.,;]{0,60}?bachelor['’]s\s+degree",
            " ",
            edu_low,
        )
        if re.search(
            r"\b(?:undergraduate|graduat(?:e\s+degree|e\s+in|ion)|full[\s\-]time\s+graduate|"
            r"bachelor['’]?s\s+(?:degree|qualification)|b\.\s*tech|btech|b\.e\.?\b|\bbe\b(?=\s+examinations?)|b\.sc\.?\b|b\.com\.?\b|b\.a\.?\b|mbbs|bds)\b",
            ug_check_text,
        ):
            education.append("Undergraduate")
        if re.search(r"\b(?:12th\s+pass|10\+2\s+pass|higher\s+secondary(?:\s+school)?\s+certificate)\b", edu_low):
            education.append("12th Pass")
        if re.search(r"\b(?:10th\s+pass|matric(?:ulation)?(?:\s+or|\s+pass))\b", edu_low):
            education.append("10th Pass")

    # Sort education canonically from lowest to highest
    canon_edu_order = ["Below 10th", "10th Pass", "12th Pass", "Undergraduate", "Postgraduate", "Doctorate"]
    education = [e for e in canon_edu_order if e in education]

    # 8. Rural / Urban
    rural_urban: str | None = None
    has_rural_only = bool(re.search(r"\b(?:rural\s+areas?\s+only|only\s+(?:for|in)\s+rural\s+areas?|residing\s+in\s+rural)\b", elig_low))
    has_urban_only = bool(re.search(r"\b(?:urban\s+areas?\s+only|only\s+(?:for|in)\s+urban\s+areas?|residing\s+in\s+urban)\b", elig_low))
    if has_rural_only and has_urban_only:
        rural_urban = "Both"
    elif has_rural_only:
        rural_urban = "Rural"
    elif has_urban_only:
        rural_urban = "Urban"

    # 9. BPL requirement (strictly mandatory only; preferences kept in additionalConditions)
    bpl_required: bool | None = None
    for s in remaining_sentences:
        sl = s.lower()
        if re.search(r"\bBPL\b|below\s+poverty\s+line", s, re.IGNORECASE):
            if not re.search(r"\b(?:preference|priority|preferred)\b", sl):
                bpl_required = True
                break

    # 10. Disability Criteria: distinguish mandatory (Type A) vs optional relaxation/OR/sub-track (Type B) vs unrelated (Type C)
    has_conditional_disability_track = bool(
        re.search(
            r"\bbut\s+in\s+(?:the\s+)?case\s+of\s+(?:a\s+)?(?:physically|mentally|disabled|differently[\s\-]abled|PwD|handicapped)",
            elig_text,
            re.IGNORECASE,
        )
    )
    disability_criteria: dict[str, Any] | None = None
    best_optional_dc: dict[str, Any] | None = None
    for s in mandatory_elig_sentences:
        kind, min_pct = _classify_disability_sentence(s)
        if kind == "unrelated":
            continue
        if kind == "mandatory" and (has_conditional_disability_track or direct_elig_hits):
            kind = "optional"
        candidate_dc: dict[str, Any] = {
            "required": kind == "mandatory",
            "description": s,
        }
        if min_pct is not None:
            candidate_dc["minPercentage"] = min_pct
        if kind == "mandatory":
            disability_criteria = candidate_dc
            break
        if best_optional_dc is None:
            best_optional_dc = candidate_dc

    if disability_criteria is None and best_optional_dc is not None:
        disability_criteria = best_optional_dc

    # 11. Minority Criteria
    minority_criteria: dict[str, Any] | None = None
    if "Minority" in caste_categories:
        communities = [
            c for c in ("Muslim", "Christian", "Sikh", "Buddhist", "Jain", "Parsi", "Zoroastrian")
            if re.search(rf"\b{c}\b", elig_text, re.IGNORECASE)
        ]
        minority_criteria = {
            "required": True,
            "description": next(
                (s for s in remaining_sentences if re.search(r"\bminorit", s, re.IGNORECASE)),
                "Applicant must belong to a notified minority community.",
            ),
        }
        if communities:
            minority_criteria["communities"] = communities

    # 12. Land Ownership
    land_ownership: dict[str, Any] | None = None
    for s in remaining_sentences:
        if re.search(r"\b(?:cultivable\s+land|agricultural\s+land|landholding|own(?:ing)?\s+land|acres?|hectares?)\b", s, re.IGNORECASE):
            lo: dict[str, Any] = {"required": True, "description": s}
            m_ha = re.search(r"(?:up\s*to|maximum|ceiling(?:\s+of)?|not\s+more\s+than)\s*(\d+(?:\.\d+)?)\s*hectares?", s, re.IGNORECASE)
            if m_ha:
                lo["maxHectares"] = float(m_ha.group(1))
            m_ac_range = re.search(r"(\d+(?:\.\d+)?)\s*(?:to|-)\s*(\d+(?:\.\d+)?)\s*acres?", s, re.IGNORECASE)
            if m_ac_range:
                lo["minAcres"] = float(m_ac_range.group(1))
                lo["maxAcres"] = float(m_ac_range.group(2))
            land_ownership = lo
            break

    # 13. Partition remaining nuanced conditions & unverified open-ended rules
    additional_conditions: list[str] = list(age_notes) + list(income_info["incomeNotes"])
    unverified_conditions: list[str] = []

    open_ended_re = re.compile(
        r"\b(?:as\s+prescribed\s+by|concerned\s+authority|subject\s+to\s+availability|"
        r"as\s+fixed\s+by\s+(?:the\s+)?government|competent\s+authority|"
        r"time\s+to\s+time|any\s+other\s+condition|as\s+per\s+norms)\b",
        re.IGNORECASE,
    )
    for s in remaining_sentences:
        clean_s = s.lstrip(":").strip()
        if not clean_s:
            continue
        if open_ended_re.search(clean_s):
            unverified_conditions.append(clean_s)
        elif clean_s not in additional_conditions:
            additional_conditions.append(clean_s)

    if not any([min_age is not None, max_age is not None, gender, states, occupations, caste_categories, education, income_info["maxAnnualIncome"], bpl_required]) and (additional_conditions or unverified_conditions):
        notes.append("Eligibility arrays empty; restrictions preserved verbatim in additionalConditions/unverifiedConditions.")

    eligibility_obj: dict[str, Any] = {
        "gender": gender,
        "states": states,
        "occupations": occupations,
        "casteCategories": caste_categories,
        "education": education,
    }
    if min_age is not None:
        eligibility_obj["minAge"] = min_age
    if max_age is not None:
        eligibility_obj["maxAge"] = max_age
    if income_info["minAnnualIncome"] is not None:
        eligibility_obj["minAnnualIncome"] = income_info["minAnnualIncome"]
    if income_info["maxAnnualIncome"] is not None:
        eligibility_obj["maxAnnualIncome"] = income_info["maxAnnualIncome"]
    if excluded_states:
        eligibility_obj["excludedStates"] = excluded_states
    if rural_urban:
        eligibility_obj["ruralUrban"] = rural_urban
    if bpl_required is True:
        eligibility_obj["bplRequired"] = True
    if disability_criteria:
        eligibility_obj["disabilityCriteria"] = disability_criteria
    if minority_criteria:
        eligibility_obj["minorityCriteria"] = minority_criteria
    if land_ownership:
        eligibility_obj["landOwnership"] = land_ownership
    if income_info["incomeBasis"]:
        eligibility_obj["incomeBasis"] = income_info["incomeBasis"]
    if income_info["incomeTiers"]:
        eligibility_obj["incomeTiers"] = income_info["incomeTiers"]
    if combined_for_exclusions:
        eligibility_obj["exclusions"] = combined_for_exclusions
    if or_branches:
        eligibility_obj["orBranches"] = or_branches
    if additional_conditions:
        eligibility_obj["additionalConditions"] = additional_conditions
    if unverified_conditions:
        eligibility_obj["unverifiedConditions"] = unverified_conditions

    return eligibility_obj


def extract_required_documents(docs_text: str) -> tuple[list[str], bool]:
    """Split & normalize required documents without truncating words like Card/Certificate/Photograph."""
    if not docs_text or len(docs_text.strip()) < 4:
        return [], False
    low = docs_text.strip().lower()
    if any(k in low for k in ("no documents required", "no document required", "not applicable")):
        return [], True

    work = docs_text
    # Remove noisy trailing UI labels
    work = re.sub(r"\b(?:Application\s+Attachments|User\s+Manual|Helpdesk)\b", "", work, flags=re.IGNORECASE)
    # Protect dotted abbreviations inside docs too (i.e., e.g., Govt., No.)
    protected: list[str] = []

    def _mask(m: re.Match[str]) -> str:
        tok = f"\x00DOCA{len(protected)}\x00"
        protected.append(m.group(0))
        return tok

    work = _DOTTED_ABBR_RE.sub(_mask, work)

    # Break on bullets or genuine numbered markers '1. ', '2. ' (not inside Phase-2 or Annexure-II)
    work = re.sub(r"\s*[•▪]\s*", "\n", work)
    work = re.sub(r"(?:^|\s|(?<=[a-zA-Z\)]))\s*(?<![\-\d])(?=\d{1,2}\.\s*[A-Z])", "\n", work)
    # Only break lettered list items [a-h]. when preceded by line start, space, or ')' AND followed by space + Uppercase
    work = re.sub(r"(?:^|(?<=\s)|(?<=\)))(?=[a-h]\.\s+[A-Z])", "\n", work)
    # Break period-followed-by-Capital sentence joins ('Card.Ration' -> 'Card.\nRation') safely BEFORE CamelCase split
    work = re.sub(r"(?<!\bNo)(?<!\bRs)(?<!\bGovt)\.\s*(?=[A-Z])", ".\n", work)
    # Break glued CamelCase document items ('Aadhaar CardBank Account Details' -> 'Aadhaar Card\nBank Account Details')
    work = re.sub(r"(?<=[a-z0-9\)])(?=[A-Z])", "\n", work)
    # Rejoin split proper prefixes like "e-\nSamaj"
    work = re.sub(r"\b(e-|m-|self-)\n", r"\1", work, flags=re.IGNORECASE)

    docs: list[str] = []
    seen: set[str] = set()
    for raw_line in work.splitlines():
        restored = raw_line
        for idx, orig in enumerate(protected):
            restored = restored.replace(f"\x00DOCA{idx}\x00", orig)
        item = _clean_sentence(restored).strip(".;:- ")
        if not item or len(item) < 3:
            continue
        if re.match(r"^(?:Documents\s+required(?:\s+for\s+[^:]+)?|Essential\s+Documents[^:]*):?$", item, re.IGNORECASE):
            continue
        if item.lower() not in seen:
            seen.add(item.lower())
            docs.append(item)
    return docs, True


def _parse_date_string(raw: str) -> str | None:
    """Parse DD/MM/YYYY or 'Month DD, YYYY' into ISO-8601 date string."""
    raw = raw.strip()
    m_num = re.match(r"^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$", raw)
    if m_num:
        d, m, y = int(m_num.group(1)), int(m_num.group(2)), int(m_num.group(3))
        try:
            return datetime(y, m, d).strftime("%Y-%m-%dT00:00:00.000Z")
        except ValueError:
            return None

    m_word = re.match(r"^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})$", raw)
    if m_word:
        d = int(m_word.group(1))
        m = MONTH_MAP.get(m_word.group(2).lower())
        y = int(m_word.group(3))
        if m:
            try:
                return datetime(y, m, d).strftime("%Y-%m-%dT00:00:00.000Z")
            except ValueError:
                return None
    return None


def extract_application_info(
    app_text: str,
    full_clean_text: str,
    *,
    scheme_closed_banner: bool = False,
) -> tuple[str | None, list[str], str | None, str | None, str | None, str]:
    """Extract application mode (Online/Offline/Both), steps, explicit dates, processing time, status."""
    mode: str | None = None
    steps: list[str] = []
    processing_time: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    status = "Closed" if scheme_closed_banner else "Active"

    if app_text:
        head = app_text[:90]
        # Match glued headings like OnlineStep, OfflineStep, OnlineOffline, OfflineOnline, OnlineUnregistered
        has_online = bool(re.search(r"Online(?=[A-Z\s\-•]|$)", head, re.IGNORECASE))
        has_offline = bool(re.search(r"Offline(?=[A-Z\s\-•]|$)", head, re.IGNORECASE))

        # Inspect full application instructions for explicit online/offline submission cues
        app_low = app_text.lower()
        strict_online_only = bool(re.search(r"\b(?:online\s+only|no\s+other\s+mode\s+of\s+submission)\b", app_low))
        if not strict_online_only:
            if re.search(
                r"\b(?:either\s+online\s+or\s+offline|online\s+or\s+offline|"
                r"(?:by\s+(?:either\s+)?)?(?:post|registered\s+post|speed\s+post)\s+or\s+in\s+person|"
                r"submit\s+[^.\n]{0,60}?\b(?:in\s+person|by\s+post|offline|designated\s+authority))\b",
                app_low,
            ):
                has_offline = True
            if re.search(r"\b(?:either\s+online\s+or\s+offline|online\s+or\s+offline|apply\s+online|submit\s+[^.\n]{0,40}?\bonline)\b", app_low):
                has_online = True

        if has_online and has_offline:
            mode = "Both"
        elif has_online:
            mode = "Online"
        elif has_offline:
            mode = "Offline"

        # Extract "Step 01:" / "Step 1:" chunks cleanly
        step_matches = list(re.finditer(r"\bStep\s*0?(\d{1,2})\s*:", app_text, re.IGNORECASE))
        if step_matches:
            for idx, m in enumerate(step_matches):
                start = m.start()
                end = step_matches[idx + 1].start() if idx + 1 < len(step_matches) else len(app_text)
                chunk = _clean_sentence(app_text[start:end])
                if chunk:
                    steps.append(chunk)
        else:
            steps = _split_sentences(app_text)[:10]

        m_proc = re.search(
            r"(?:within|processing\s+time(?:\s+is)?|verified\s+within|disbursed\s+within)\s+"
            r"(\d+\s*(?:to|[-–])\s*\d+\s*(?:working\s+)?days|\d+\s+(?:working\s+)?days|\d+\s+weeks?|\d+\s+months?)",
            app_text,
            re.IGNORECASE,
        )
        if m_proc:
            processing_time = _clean_sentence(m_proc.group(0))

    # Fallback check if both online and offline submission appear in steps when head was empty
    if mode is None and steps:
        steps_low = " ".join(steps).lower()
        has_on = any(k in steps_low for k in ("online", "portal", "website"))
        has_off = any(k in steps_low for k in ("offline", "in person", "by post", "hard copy", "designated office"))
        if has_on and has_off:
            mode = "Both"
        elif has_on:
            mode = "Online"
        elif has_off:
            mode = "Offline"

    # Extract explicit application submission start/end dates (never scheme launch year)
    date_pat = r"(\d{1,2}[/\-]\d{1,2}[/\-]\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+\d{4})"
    m_start = re.search(
        rf"(?:application(?:s)?\s+(?:start|open(?:s|ing)?)\s*(?:date|from)?|start\s+date(?:\s+of\s+application)?)\s*[:\-]?\s*{date_pat}",
        full_clean_text,
        re.IGNORECASE,
    )
    m_end = re.search(
        rf"(?:last\s+date(?:\s+to\s+apply|\s+of\s+application)?|closing\s+date|application\s+deadline|end\s+date)\s*[:\-]?\s*{date_pat}",
        full_clean_text,
        re.IGNORECASE,
    )
    if m_start:
        start_date = _parse_date_string(m_start.group(1))
    if m_end:
        end_date = _parse_date_string(m_end.group(1))

    if re.search(r"\b(?:scheme\s+(?:is|has\s+been)\s+(?:closed|discontinued|withdrawn)|applications?\s+are\s+closed|this\s+scheme\s+is\s+closed)\b", full_clean_text, re.IGNORECASE):
        status = "Closed"

    return mode, steps, processing_time, start_date, end_date, status


def _classify_single_url(url: str, context: str) -> str:
    """Classify an explicit URL based on host, path, and immediate textual context."""
    parsed = urlparse(url)
    host = parsed.netloc.lower()
    path = parsed.path.lower()
    ctx = context.lower()

    if path.endswith((".pdf", ".doc", ".docx", ".xls", ".xlsx")):
        return "document_url"
    if "pgportal.gov.in" in host or "cpgrams" in ctx or "grievance" in ctx or "complaint" in ctx:
        return "grievance_portal"
    if "bharatkosh.gov.in" in host or "refund" in ctx or "remitted to the consolidated fund" in ctx:
        return "refund_payment"
    if "/contact" in path or "contact information" in ctx or "inquiries" in ctx or "helpline" in ctx:
        return "contact_page"
    if any(
        k in host + path + ctx
        for k in (
            "apply",
            "portal",
            "register",
            "registration",
            "/login",
            "esamajkalyan",
            "sanman",
            "serviceonline",
            "saralharyana",
            "awards.gov.in",
            "online-inspire",
            "onlinedst",
            "serbonline",
            "dbtyas",
            "coirservices",
        )
    ):
        return "application_portal"
    if host.endswith((".gov.in", ".nic.in", ".ac.in", ".ernet.in", ".org.in")):
        return "department_website"
    return "unrelated_external"


def extract_urls(
    cleaned_text: str,
    *,
    application_mode: str | None = None,
    notes: list[str] | None = None,
) -> tuple[list[str], list[str], list[str], dict[str, list[str]], str | None, str | None]:
    """Extract and classify explicit URLs; never assign grievance/contact URLs or invent portals."""
    url_re = re.compile(r"(?:https?://|www\.)[^\s<>\"'\)\]]+")
    cleaned_urls: list[str] = []
    seen: set[str] = set()
    classified: dict[str, list[str]] = {
        "official_scheme_website": [],
        "application_portal": [],
        "department_website": [],
        "contact_page": [],
        "grievance_portal": [],
        "refund_payment": [],
        "document_url": [],
        "unrelated_external": [],
    }

    text = cleaned_text or ""
    for m in url_re.finditer(text):
        url = m.group(0).rstrip(".,;:!?\"'”’•●▪◦")
        if url.lower().startswith("www."):
            url = f"https://{url}"
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc or "." not in parsed.netloc:
            continue
        if "digitalindia" in parsed.netloc.lower() and "myscheme" not in parsed.netloc.lower():
            continue
        if url in seen:
            continue
        seen.add(url)
        cleaned_urls.append(url)

        context_window = text[max(0, m.start() - 100) : m.start()]
        role = _classify_single_url(url, context_window)
        classified[role].append(url)

    doc_urls = list(classified["document_url"])
    # Genuine scheme/department portals exclude grievance, refund, contact, and unrelated external links
    scheme_portals = list(classified["application_portal"]) + list(classified["department_website"])

    official_website: str | None = None
    application_portal: str | None = None

    if scheme_portals:
        # Prefer explicit department/official website as officialWebsite, or portal if only portal exists
        if classified["department_website"]:
            official_website = classified["department_website"][0]
        else:
            official_website = classified["application_portal"][0]

        if application_mode == "Offline":
            # Offline schemes do NOT have an online application portal unless explicitly found;
            # leave applicationPortal unset so offline schemes with no separate portal go to review honestly.
            if notes is not None:
                notes.append("Offline scheme: did not map website/contact URLs to applicationPortal.")
        elif classified["application_portal"]:
            application_portal = classified["application_portal"][0]
        elif len(classified["department_website"]) > 1:
            application_portal = classified["department_website"][1]
        else:
            application_portal = official_website
    elif cleaned_urls and notes is not None:
        notes.append(
            "Only non-application URLs (grievance/contact/refund/document) present in source; left officialLinks empty for manual review."
        )

    non_empty_classified = {k: v for k, v in classified.items() if v}
    return cleaned_urls, scheme_portals, doc_urls, non_empty_classified, official_website, application_portal


def infer_categories_and_tags(
    scheme_name: str,
    portal_tags: list[str],
    details_text: str,
    benefits_text: str,
    eligibility: dict[str, Any],
) -> tuple[list[str], list[str]]:
    """Map scheme context conservatively to ClaimIt's canonical 11 UI categories + clean tags."""
    primary_signals = " ".join([scheme_name or "", " ".join(portal_tags)]).lower()
    lead_sentence = (_split_sentences(details_text)[:1] or [""])[0].lower()

    cats: list[str] = []
    rules: tuple[tuple[str, tuple[str, ...]], ...] = (
        ("Farmers", ("farmer", "kisan", "agriculture", "horticulture", "crop", "irrigation", "dairy", "cow", "fishermen", "fisherman", "livestock", "goat", "aquaculture", "nursery")),
        ("Students", ("student", "scholarship", "fellowship", "hostel", "madhyamik", "class 11", "class 12", "phd", "college", "school")),
        ("Education", ("education", "scholarship", "fellowship", "coaching", "tuition", "institute", "university", "aicte", "research")),
        ("Women", ("women", "woman", "girl", "widow", "maternity", "prasuti", "pregnant", "mahila", "lagna")),
        ("Senior Citizens", ("senior citizen", "old age", "elderly", "pensioner")),
        ("Healthcare", ("health", "medical", "hospital", "surgical", "treatment", "disease", "eye screening", "cataract", "spectacles", "insurance cover")),
        ("Housing", ("housing", "awas", "house construction", "pucca house", "shelter")),
        ("Business", ("entrepreneur", "msme", "enterprise", "startup", "start-up", "industrial", "capital investment", "self-employment", "toolkit", "tool kit", "loan", "trade", "handicraft", "artisan", "coir")),
        ("Employment", ("employment", "labour", "labor", "unorganized worker", "construction worker", "wage", "skill training", "stipend", "rojgar", "weaver", "artisan")),
        ("Disability", ("disability", "disabled", "differently abled", "handicapped", "muscular dystrophy", "dwarf", "pwd")),
        ("Minorities", ("minority", "minorities", "obc", "ebc", "dnt")),
    )
    for canon_cat, keywords in rules:
        if any(re.search(rf"\b{re.escape(kw)}", primary_signals) for kw in keywords):
            if canon_cat not in cats:
                cats.append(canon_cat)

    # Fallback on lead intro sentence & benefits ONLY if primary name/tags left categories empty
    if not cats:
        secondary_signals = f"{lead_sentence} {(benefits_text or '')[:250].lower()}"
        for canon_cat, keywords in rules:
            if any(re.search(rf"\b{re.escape(kw)}", secondary_signals) for kw in keywords):
                if canon_cat not in cats:
                    cats.append(canon_cat)

    # Also enforce alignment from explicit structured eligibility signals
    if eligibility.get("gender") == ["Female"] and "Women" not in cats:
        cats.append("Women")
    if eligibility.get("disabilityCriteria", {}).get("required") and "Disability" not in cats:
        cats.append("Disability")
    if eligibility.get("minorityCriteria", {}).get("required") and "Minorities" not in cats:
        cats.append("Minorities")
    if any(o in ("Farmer", "Landholding Farmer") for o in eligibility.get("occupations", [])) and "Farmers" not in cats:
        cats.append("Farmers")
    if "Student" in eligibility.get("occupations", []) and "Students" not in cats:
        cats.append("Students")

    # Build deduplicated lowercase tags from portal_tags + categories
    tags: list[str] = []
    seen_t: set[str] = set()
    for t in portal_tags + cats:
        clean_t = _clean_sentence(t).lower()
        if clean_t and len(clean_t) >= 2 and clean_t not in seen_t:
            seen_t.add(clean_t)
            tags.append(clean_t)

    return cats, tags[:12]


def extract_scheme_record(
    cleaned_text: str,
    identification: SchemeIdentification,
    *,
    scheme_closed_banner: bool = False,
) -> ExtractedSchemeData:
    """Run deterministic extraction across all sections of an identified scheme document."""
    sections = split_sections(cleaned_text)
    notes: list[str] = list(identification.reasons)

    details_text = sections.get("details", "")
    benefits_text = sections.get("benefits", "")
    eligibility_text = sections.get("eligibility", "")
    exclusions_text = sections.get("exclusions", "")
    app_text = sections.get("application_process", "")
    docs_text = sections.get("documents_required", "")
    faq_text = sections.get("faq", "")

    department = extract_department(details_text, faq_text, identification)
    short_desc, full_desc = extract_descriptions(details_text)
    estimated_benefit, benefit_details = extract_benefits(benefits_text)
    eligibility = extract_eligibility(
        eligibility_text, exclusions_text, details_text, identification, notes
    )
    required_docs, doc_section_present = extract_required_documents(docs_text)
    mode, steps, proc_time, start_date, end_date, status = extract_application_info(
        app_text,
        cleaned_text,
        scheme_closed_banner=scheme_closed_banner,
    )
    urls, portal_urls, doc_urls, classified_urls, official_website, application_portal = (
        extract_urls(cleaned_text, application_mode=mode, notes=notes)
    )
    categories, tags = infer_categories_and_tags(
        identification.scheme_name or "",
        identification.portal_tags,
        details_text,
        benefits_text,
        eligibility,
    )

    return ExtractedSchemeData(
        scheme_name=identification.scheme_name or "",
        authority_header=identification.authority_header,
        authority_level=identification.authority_level,
        department=department,
        short_description=short_desc,
        full_description=full_desc,
        estimated_benefit=estimated_benefit,
        benefit_details=benefit_details,
        eligibility=eligibility,
        eligibility_source_text=eligibility_text,
        required_documents=required_docs,
        document_source_present=doc_section_present,
        application_mode=mode,
        application_steps=steps,
        application_processing_time=proc_time,
        application_start_date=start_date,
        application_end_date=end_date,
        application_status=status,
        extracted_urls=urls,
        portal_urls=portal_urls,
        document_urls=doc_urls,
        classified_urls=classified_urls,
        official_website=official_website,
        application_portal=application_portal,
        categories=categories,
        tags=tags,
        sections=sections,
        extraction_notes=notes,
    )
