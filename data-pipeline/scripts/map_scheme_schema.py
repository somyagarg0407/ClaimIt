"""Maps intermediate extracted scheme data into ClaimIt's `Scheme.model.js` schema
with full source traceability metadata (never fabricating missing required fields).
"""

from __future__ import annotations

from typing import Any

from clean_text import CleaningResult
from extract_scheme import ExtractedSchemeData
from identify_scheme import SchemeIdentification, normalize_scheme_key


def map_to_scheme_schema(
    extracted: ExtractedSchemeData,
    *,
    identification: SchemeIdentification,
    cleaning: CleaningResult,
    source_meta: dict[str, Any],
    cleaned_text_rel_path: str,
    raw_text: str,
    extraction_timestamp: str,
) -> dict[str, Any]:
    """Build a Scheme.model.js-compatible dictionary plus `sourceTraceability`."""
    application_obj: dict[str, Any] = {
        "status": extracted.application_status or "Active",
    }
    if extracted.application_start_date:
        application_obj["startDate"] = extracted.application_start_date
    if extracted.application_end_date:
        application_obj["endDate"] = extracted.application_end_date
    if extracted.application_processing_time:
        application_obj["processingTime"] = extracted.application_processing_time

    official_links_obj: dict[str, Any] = {}
    if extracted.official_website:
        official_links_obj["officialWebsite"] = extracted.official_website
    if extracted.application_portal:
        official_links_obj["applicationPortal"] = extracted.application_portal

    # Never mark extracted records as verified automatically
    has_unverified_clauses = bool(extracted.eligibility.get("unverifiedConditions"))
    initial_verif_status = "needs_review" if has_unverified_clauses else "unverified"

    audit_parts = [
        f"Phase 2 deterministic extraction from PDF '{source_meta.get('filename')}'",
    ]
    if source_meta.get("sha256_hash"):
        audit_parts.append(f"sha256={source_meta['sha256_hash'][:12]}...")
    if len(extracted.portal_urls) == 1:
        audit_parts.append("Single explicit URL in PDF mapped to officialWebsite and applicationPortal.")
    if extracted.extraction_notes:
        audit_parts.extend(extracted.extraction_notes[:4])

    source_verification: dict[str, Any] = {
        "verificationStatus": initial_verif_status,
        "auditNotes": " | ".join(audit_parts),
    }
    if extracted.official_website:
        source_verification["sourceUrl"] = extracted.official_website
    if extracted.document_urls:
        source_verification["additionalVerificationUrl"] = extracted.document_urls[0]

    record: dict[str, Any] = {
        "name": extracted.scheme_name or None,
        "estimatedBenefit": extracted.estimated_benefit or None,
        "category": extracted.categories,
        "eligibility": extracted.eligibility,
        "requiredDocuments": extracted.required_documents,
        "application": application_obj,
        "description": {
            "shortDescription": extracted.short_description,
            "fullDescription": extracted.full_description,
        },
        "department": extracted.department,
        "officialLinks": official_links_obj,
        "tags": extracted.tags,
        "featured": False,
        "sourceVerification": source_verification,
        "sourceTraceability": {
            "originalPdfFilename": source_meta.get("filename"),
            "relativePath": source_meta.get("relative_path"),
            "sha256Hash": source_meta.get("sha256_hash"),
            "extractedTextFilePath": source_meta.get("extracted_text_file_path"),
            "cleanedTextFilePath": cleaned_text_rel_path,
            "extractionTimestamp": extraction_timestamp,
            "extractionStatus": "pending_validation",
            "normalizedSchemeKey": identification.normalized_key
            or normalize_scheme_key(extracted.scheme_name),
            "documentType": identification.document_type,
            "identificationConfidence": identification.confidence,
            "lastUpdatedInSource": cleaning.last_updated_on,
            "applicationMode": extracted.application_mode,
            "applicationSteps": extracted.application_steps,
            "extractedBenefits": extracted.benefit_details,
            "extractedUrls": {
                "all": extracted.extracted_urls,
                "portals": extracted.portal_urls,
                "documents": extracted.document_urls,
                "classified": extracted.classified_urls,
            },
            "sourceSections": {
                k: v
                for k, v in extracted.sections.items()
                if k in ("details", "benefits", "eligibility", "exclusions", "documents_required")
            },
            "cleaningAudit": cleaning.audit_events,
            "originalSchemeText": raw_text,
        },
    }
    return record
