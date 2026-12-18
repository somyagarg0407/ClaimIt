"""Text cleaning module for Phase 2 of the ClaimIt government scheme pipeline.

Reads extracted `.txt` files read-only (never modifying `extracted/`), fixes
mojibake / broken encoding safely, strips MyScheme web-interface boilerplate
and duplicate footer preview cards while keeping full auditability, normalizes
broken PDF line wrapping, and preserves legitimate Unicode/Indian-language
characters, numbers, currency values, and symbols.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

# Common mojibake artifacts observed in MyScheme PyMuPDF text exports where UTF-8
# bytes were decoded as cp1252/latin1 and C1 control bytes (0x81, 0x8D, 0x8F,
# 0x90, 0x9D) were emitted as zero-width spaces (\u200b) or dropped.
DIRECT_MOJIBAKE_MAP: dict[str, str] = {
    "ï»¿": "",
    "\ufeff": "",
    "â€\u200b": "”",
    "â€”": "—",
    "â€“": "–",
    "â€™": "’",
    "â€˜": "‘",
    "â€œ": "“",
    "â€Ÿ": "‟",
    "â€¢": "•",
    "â—\u200b": "•",
    "â‚¹": "₹",
    "â‚¬": "€",
    "ï‚·": "•",
    "ïƒ˜": "•",
    "Â©": "©",
    "Â®": "®",
    "Â\u200b": "",
    "Ã—": "×",
}

# Pre-regex to fix sequences where \u200b replaced unassigned cp1252 C1 bytes
# inside Russian/Cyrillic-homoglyph UTF-8 double-encodings (e.g. D1 81 -> Ñ\u200b = 'с')
_ZWSP_CYRILLIC_MAP: dict[str, str] = {
    "Ð\u200b": "А",  # D0 81 / similar lost C1 byte in observed OCR/PDF export
    "Ñ\u200b": "с",  # D1 81 ('с' Cyrillic small es)
}

# Mix-context Cyrillic homoglyph lookup (only applied inside mixed Latin+Cyrillic tokens
# or English sentence contexts where homoglyphs corrupt English words like 'аррly fоr Оnline')
_CYRILLIC_HOMOGLYPHS = str.maketrans(
    {
        "А": "A",
        "В": "B",
        "Е": "E",
        "К": "K",
        "М": "M",
        "Н": "H",
        "О": "O",
        "Р": "P",
        "С": "C",
        "Т": "T",
        "Х": "X",
        "а": "a",
        "е": "e",
        "і": "i",
        "о": "o",
        "р": "p",
        "с": "c",
        "у": "y",
        "х": "x",
        "Ж": "A",
    }
)

_MOJIBAKE_RUN_RE = re.compile(
    r"(?:(?:[ÃÂàÐÑ][^\x00-\x7F\s]|[â][^\x00-\x7F\s]{1,2}|ï[»‚ƒ][^\x00-\x7F\s])+)"
)
_CYRILLIC_RE = re.compile(r"[\u0400-\u04FF]")
_INLINE_NOISE_RE = re.compile(
    r"(?:Something went wrong\.\s*Please try again\s*later\.\s*Ok|"
    r"You need to sign in before applying for\s*schemes\s*Cancel\s*Sign\s*In|"
    r"It seems you have already initiated your application\s*earlier\.\s*To\s*know more please visit\s*Cancel|"
    r"Apply Now\s*Check Eligibility|"
    r"Was this helpful\?\s*News and Updates\s*No new news and updates\s*available)",
    re.IGNORECASE,
)

SECTION_ANCHORS: tuple[str, ...] = (
    "Details",
    "Benefits",
    "Eligibility",
    "Exclusions",
    "Application Process",
    "Documents Required",
    "Frequently Asked Questions",
    "Sources And References",
)


@dataclass
class CleaningResult:
    """Cleaned text plus an auditable trace of every transformation applied."""

    cleaned_text: str
    raw_char_count: int
    cleaned_char_count: int
    page_title_hint: str
    last_updated_on: str | None
    scheme_closed_banner: bool = False
    audit_events: list[dict[str, Any]] = field(default_factory=list)


def _repair_utf8_mojibake_segment(segment: str) -> str:
    """Attempt reversible cp1252/latin1 -> utf-8 repair on an isolated run."""
    for encoding in ("cp1252", "latin1"):
        try:
            raw_bytes = segment.encode(encoding)
            decoded = raw_bytes.decode("utf-8")
            if decoded and decoded != segment:
                return decoded
        except (UnicodeEncodeError, UnicodeDecodeError):
            continue
    return segment


def fix_encoding_issues(text: str) -> tuple[str, list[dict[str, Any]]]:
    """Carefully detect and fix common UTF-8 mojibake without damaging valid Unicode."""
    audit: list[dict[str, Any]] = []
    updated = text

    # 1. Exact replacements for C1/ZWSP mojibake & UTF-8 BOM artifacts
    replaced_counts: dict[str, int] = {}
    for bad, good in DIRECT_MOJIBAKE_MAP.items():
        if bad in updated:
            cnt = updated.count(bad)
            updated = updated.replace(bad, good)
            replaced_counts[bad] = cnt

    for bad, good in _ZWSP_CYRILLIC_MAP.items():
        if bad in updated:
            cnt = updated.count(bad)
            updated = updated.replace(bad, good)
            replaced_counts[bad] = cnt

    if replaced_counts:
        audit.append(
            {
                "rule": "direct_mojibake_map",
                "replacements": sum(replaced_counts.values()),
            }
        )

    # 2. Reversible segment-level cp1252/latin1 -> utf-8 decoding (fixes Indic text like à¤¹à¤¿à¤‚à¤¦à¥€)
    segment_fixes = 0

    def _replace_run(match: re.Match[str]) -> str:
        nonlocal segment_fixes
        seg = match.group(0)
        fixed = _repair_utf8_mojibake_segment(seg)
        if fixed != seg:
            segment_fixes += 1
        return fixed

    # Run per contiguous non-ASCII span to restore full Indic / smart punctuation strings safely
    updated = re.sub(r"[^\x00-\x7F\n]{2,}", _replace_run, updated)
    # Handle isolated stray 'Â' immediately before copyright/deg/space artifacts
    stray_a_cnt = updated.count("Â")
    if stray_a_cnt:
        # Only strip 'Â' when followed by non-word symbol or whitespace
        new_updated = re.sub(r"Â(?=[\s©®°•–—-])", "", updated)
        if new_updated != updated:
            segment_fixes += stray_a_cnt
            updated = new_updated

    if segment_fixes:
        audit.append({"rule": "utf8_mojibake_decode", "segments_repaired": segment_fixes})

    # 3. Strip intra-word zero-width spaces (e.g. 'Mukh\u200byamantri')
    zwsp_count = updated.count("\u200b")
    if zwsp_count:
        updated = updated.replace("\u200b", "")
        audit.append({"rule": "strip_zero_width_space", "count": zwsp_count})

    # 4. Repair Cyrillic lookalike characters ONLY in English-dominant documents where
    # Cyrillic chars appear inside Latin tokens or adjacent to ASCII words
    cyr_matches = len(_CYRILLIC_RE.findall(updated))
    if cyr_matches:
        ascii_letters = len(re.findall(r"[A-Za-z]", updated))
        if ascii_letters > cyr_matches * 3:
            repaired_tokens = 0

            def _fix_mixed_token(m: re.Match[str]) -> str:
                nonlocal repaired_tokens
                tok = m.group(0)
                if _CYRILLIC_RE.search(tok):
                    repaired_tokens += 1
                    return tok.translate(_CYRILLIC_HOMOGLYPHS)
                return tok

            updated = re.sub(r"[A-Za-z\u0400-\u04FF]+", _fix_mixed_token, updated)
            if repaired_tokens:
                audit.append(
                    {
                        "rule": "cyrillic_homoglyph_repair",
                        "tokens_repaired": repaired_tokens,
                    }
                )

    return updated, audit


def _strip_myscheme_chrome(
    text: str,
) -> tuple[str, str, str | None, bool, list[dict[str, Any]]]:
    """Strip MyScheme header/footer navigation chrome while preserving title & audit info."""
    audit: list[dict[str, Any]] = []
    page_title_hint = ""
    last_updated_on: str | None = None
    scheme_closed_banner = False

    # Extract MyScheme footer metadata & banner closed indicator before trimming
    m_updated = re.search(
        r"Last\s+Updated\s+On\s*:\s*([0-9]{1,2}/[0-9]{1,2}/[0-9]{4})",
        text,
        re.IGNORECASE,
    )
    if m_updated:
        last_updated_on = m_updated.group(1)

    if re.search(r"Was this helpful\?\s*This scheme is closed", text, re.IGNORECASE):
        scheme_closed_banner = True
        audit.append({"rule": "detected_closed_scheme_banner"})

    working = text

    # 1. Remove top nav block from "Are you sure you want to sign out?" through "Check Eligibility"
    # Note: \s+ handles line breaks inside long titles or wrapped UI prompt text (e.g. "Are you sure you\nwant to sign out?").
    m_top = re.search(
        r"^(?P<title>.+?)\s*Are\s+you\s+sure\s+you\s+want\s+to\s+sign\s+out\?.*?Check\s+Eligibility\s*",
        working,
        re.DOTALL | re.IGNORECASE,
    )
    if m_top:
        page_title_hint = re.sub(r"\s+", " ", m_top.group("title")).strip()
        working = working[m_top.end() :]
        audit.append(
            {
                "rule": "strip_top_navigation_banner",
                "removed_chars": m_top.end() - len(page_title_hint),
                "preserved_title_hint": page_title_hint,
            }
        )

    # 2. Remove bottom duplicate MyScheme preview card + DIC footer starting at "OkWas this helpful?"
    # Handles optional "This scheme is closed" / "Share" text between "Was this helpful?" and "News and Updates".
    m_bottom = re.search(
        r"(?:Ok\s*)?Was this helpful\?(?:\s*This scheme is closed)?\s*(?:Share\s*)?News and Updates",
        working,
        re.IGNORECASE,
    )
    if m_bottom:
        removed_len = len(working) - m_bottom.start()
        working = working[: m_bottom.start()]
        audit.append(
            {
                "rule": "strip_bottom_duplicate_preview_and_footer",
                "removed_chars": removed_len,
            }
        )
    else:
        # Fallback if DIC footer appears without "Was this helpful?"
        m_dic = re.search(r"©\s*20\d{2}\s*Powered by\s*Digital India", working, re.IGNORECASE)
        if m_dic:
            removed_len = len(working) - m_dic.start()
            working = working[: m_dic.start()]
            audit.append(
                {
                    "rule": "strip_bottom_dic_footer",
                    "removed_chars": removed_len,
                }
            )

    # 3. Strip stray inline toast/dialog snippets if any remain
    working, noise_hits = _INLINE_NOISE_RE.subn(" ", working)
    if noise_hits:
        audit.append({"rule": "strip_inline_ui_messages", "matches": noise_hits})

    # 4. Strip "Sign in to apply" right before Details
    working, sign_in_hits = re.subn(r"Sign in to apply(?=\s*Details)", "", working)
    if sign_in_hits:
        audit.append({"rule": "strip_sign_in_cta", "matches": sign_in_hits})

    return working, page_title_hint, last_updated_on, scheme_closed_banner, audit


# Phrases commonly preceding "Details" mid-document that are NEVER top-level section headers
_NON_HEADING_DETAILS_PREFIX_RE = (
    r"(?<!Bank\s)(?<!Account\s)(?<!Personal\s)(?<!Contact\s)(?<!Family\s)"
    r"(?<!Complete\s)(?<!Other\s)(?<!Nominee\s)(?<!Ceremony\s)(?<!Course\s)"
    r"(?<!Registration\s)(?<!Project\s)(?<!Patent\s)(?<!Income\s)(?<!Address\s)"
    r"(?<!Employer\s)(?<!Card\s)"
)
_NON_HEADING_DETAILS_SUFFIX_RE = r"(?!\s+(?:of|for|like|regarding|about|on|such)\b)"


def _normalize_whitespace_and_lines(text: str) -> str:
    """Normalize broken line wraps and repeated whitespace without corrupting section headers."""
    # Rejoin hyphenated line breaks like 'self-\nemployment' -> 'self-employment'
    text = re.sub(r"-\s*\n\s*(?=[a-z])", "-", text)
    # Protect standalone section-heading lines before flattening wrapped PDF lines
    anchor_alt = "|".join(re.escape(a) for a in SECTION_ANCHORS)
    text = re.sub(
        rf"(?:^|\n)[ \t]*({anchor_alt})[ \t]*(?=\n|$)",
        r"\n@@CLAIM_SEC_\1@@\n",
        text,
    )
    # Replace remaining single newlines with single spaces (PDF page line wraps)
    text = re.sub(r"[ \t]*\n+[ \t]*", " ", text)
    text = re.sub(r"\s*@@CLAIM_SEC_([^@]+)@@\s*", r"\n\n\1\n", text)
    # Collapse excess spaces
    text = re.sub(r"[ \t]{2,}", " ", text)

    # Clean up glued words after explicit URLs and PDF/file extensions
    # e.g., 'https://cglabour.nic.in/What', 'awards.gov.inCan', 'www.serbonline.in.What',
    # 'login.doStep', 'Englishfull169.pdfWho', 'Beti_Hai_Anmol_Yojna.xhtmlHow'
    text = re.sub(
        r"((?:https?://|www\.)[^\s<>\"'\)\]]+?\.(?:gov\.in|nic\.in|ac\.in|org\.in|res\.in|edu\.in|ernet\.in|com|org|in)/?)"
        r"\.?(?=[A-Z][a-z]{1,})",
        r"\1 ",
        text,
    )
    text = re.sub(
        r"((?:https?://|www\.)[^\s<>\"'\)\]]+?\.(?:pdf|doc|docx|xls|xlsx|do|php|aspx|xhtml|html|htm|jsp|ashx|cfm))"
        r"(?=[A-Z][a-z]{1,})",
        r"\1 ",
        text,
    )
    # Strip bullet symbols and glued UI words ('Step', 'What', 'How', 'Is', etc.) appended directly to URLs
    text = re.sub(
        r"((?:https?://|www\.)[^\s<>\"'\)\]]+?)[•●▪◦]+",
        r"\1 ",
        text,
    )
    text = re.sub(
        r"((?:https?://|www\.)[^\s<>\"'\)\]]+?[a-z0-9/.\-_])"
        r"(?=(?:Step(?=\s*[-–:\d]|\s|$)|What(?=\s+(?:is|are|can|does)\b|\s|$)|"
        r"How(?=\s+(?:to|can|do)\b|\s|$)|Who(?=\s+(?:can|are|is)\b|\s|$)|"
        r"Is(?=\s|$)|Does(?=\s|$)|Sources(?=\s+And|\s|$)|Apply(?=\s+Now|\s|$)|Check(?=\s+Eligibility|\s|$)))",
        r"\1 ",
        text,
    )

    # Restore clean spacing around concatenated section headings and FAQ/bullet markers
    # including boundaries followed by lowercase text, quotes, or currency symbols
    # (e.g. 'Details"Dr.', 'Detailse-National', 'Benefits₹500/-'), while guarding against
    # false splits on 'Bank Details', 'Details of EPF', or prose phrases like 'Benefits of'.
    glued_before_re = r"[A-Za-z0-9\.\)\/:\?\"”’\-]"
    glued_after_re = r"[A-Za-z0-9•\"“‘₹$€£\(]"
    any_after_re = r"(?:[A-Za-z0-9\s\.\-:•\"“”‘'₹$€£\(]|$)"

    for anchor in SECTION_ANCHORS:
        esc = re.escape(anchor)
        if anchor == "Details":
            text = re.sub(
                rf"(?<={glued_before_re}){_NON_HEADING_DETAILS_PREFIX_RE}"
                rf"(?={esc}(?!['’]s\b){any_after_re}{_NON_HEADING_DETAILS_SUFFIX_RE})",
                "\n\n",
                text,
            )
            text = re.sub(
                rf"\s+{_NON_HEADING_DETAILS_PREFIX_RE}(?={esc}(?!['’]s\b){glued_after_re}{_NON_HEADING_DETAILS_SUFFIX_RE})",
                "\n\n",
                text,
            )
        else:
            non_prose_suffix = r"(?!\s+(?:of|to|for|from|in|under|will|are|is|were|may|can|shall)\b)"
            text = re.sub(
                rf"(?<={glued_before_re})(?={esc}(?!['’]s\b){any_after_re}{non_prose_suffix})",
                "\n\n",
                text,
            )
            text = re.sub(
                rf"\s+(?={esc}(?!['’]s\b){glued_after_re})",
                "\n\n",
                text,
            )

    # Insert newline after Section Anchor before immediately glued content
    for anchor in SECTION_ANCHORS:
        esc = re.escape(anchor)
        if anchor == "Details":
            text = re.sub(
                rf"(?:^|\n)({esc}){_NON_HEADING_DETAILS_SUFFIX_RE}(?={glued_after_re})",
                r"\n\1\n",
                text,
            )
        else:
            text = re.sub(
                rf"(?:^|\n)({esc})(?!['’]s\b)(?={glued_after_re})",
                r"\n\1\n",
                text,
            )

    # Collapse consecutive duplicated headings emitted by MyScheme PDF tabs (e.g. 'DetailsDetails', 'Benefits\n\nBenefits')
    for anchor in SECTION_ANCHORS:
        esc = re.escape(anchor)
        text = re.sub(rf"(?:^|\n)({esc})(?:\s+{esc})+(?=\n|$)", r"\n\1", text)

    # Clean repeated spaces/newlines
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def clean_extracted_text(raw_text: str) -> CleaningResult:
    """Clean raw extracted PDF text while preserving source fidelity and an audit log."""
    if not raw_text:
        return CleaningResult(
            cleaned_text="",
            raw_char_count=0,
            cleaned_char_count=0,
            page_title_hint="",
            last_updated_on=None,
            scheme_closed_banner=False,
            audit_events=[{"rule": "empty_input"}],
        )

    audit: list[dict[str, Any]] = []

    repaired_text, encoding_audit = fix_encoding_issues(raw_text)
    audit.extend(encoding_audit)

    stripped_text, page_title_hint, last_updated_on, closed_banner, chrome_audit = (
        _strip_myscheme_chrome(repaired_text)
    )
    audit.extend(chrome_audit)

    if page_title_hint:
        page_title_hint = re.sub(r"\s+", " ", page_title_hint).strip()

    normalized = _normalize_whitespace_and_lines(stripped_text)

    return CleaningResult(
        cleaned_text=normalized,
        raw_char_count=len(raw_text),
        cleaned_char_count=len(normalized),
        page_title_hint=page_title_hint,
        last_updated_on=last_updated_on,
        scheme_closed_banner=closed_banner,
        audit_events=audit,
    )
