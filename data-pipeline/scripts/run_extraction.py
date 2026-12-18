"""Phase 2 orchestrator: converts extracted scheme TXT files into structured
ClaimIt-compatible JSON outputs with a configurable batch limit (`BATCH_SIZE = 30`).

Reads from `output/pdf_inventory.json` and `extracted/*.txt` strictly read-only.
Writes:
  - `output/cleaned_text/<stem>.cleaned.txt`
  - `output/sample_schemes.json`
  - `output/needs_review.json`
  - `output/failed_records.json`
  - `output/extraction_report.json`
  - `logs/scheme_extraction.log`
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
PIPELINE_ROOT = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from clean_text import clean_extracted_text  # noqa: E402
from extract_scheme import extract_scheme_record  # noqa: E402
from identify_scheme import identify_scheme, normalize_scheme_key  # noqa: E402
from llm_provider import get_llm_provider  # noqa: E402
from map_scheme_schema import map_to_scheme_schema  # noqa: E402
from validate_scheme import validate_scheme_record  # noqa: E402

DEFAULT_INVENTORY_PATH = PIPELINE_ROOT / "output" / "pdf_inventory.json"
DEFAULT_OUTPUT_DIR = PIPELINE_ROOT / "output"
DEFAULT_LOGS_DIR = PIPELINE_ROOT / "logs"

BATCH_SIZE = 30


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _configure_logger(log_path: Path) -> logging.Logger:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("claimit.phase2_extraction")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    logger.propagate = False
    fmt = logging.Formatter("%(asctime)s | %(levelname)s | %(message)s", datefmt="%Y-%m-%dT%H:%M:%SZ")
    fh = logging.FileHandler(log_path, encoding="utf-8")
    fh.setFormatter(fmt)
    logger.addHandler(fh)
    return logger


def _atomic_write_json(payload: Any, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp, path)


def _atomic_write_text(text: str, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".txt.tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        handle.write(text)
    os.replace(tmp, path)


def _collect_traceability_keys(trace: dict[str, Any] | None, ex_paths: set[str], ex_hashes: set[str]) -> None:
    if not isinstance(trace, dict):
        return
    for key in ("relativePath", "originalPdfFilename", "relative_path", "filename"):
        val = trace.get(key)
        if isinstance(val, str) and val.strip():
            ex_paths.add(val.strip().lower())
    for hkey in ("sha256Hash", "sha256_hash"):
        hval = trace.get(hkey)
        if isinstance(hval, str) and hval.strip():
            ex_hashes.add(hval.strip().lower())


def load_exclusions(exclude_sources: list[Path] | None) -> tuple[set[str], set[str]]:
    """Collect relative paths, filenames, and SHA-256 hashes from prior batch outputs."""
    ex_paths: set[str] = set()
    ex_hashes: set[str] = set()
    if not exclude_sources:
        return ex_paths, ex_hashes

    json_files: list[Path] = []
    for src in exclude_sources:
        if not src.exists():
            raise FileNotFoundError(f"Exclusion source not found: {src}")
        if src.is_dir():
            for fname in ("batch_manifest.json", "sample_schemes.json", "needs_review.json", "failed_records.json"):
                candidate = src / fname
                if candidate.exists():
                    json_files.append(candidate)
        else:
            json_files.append(src)

    for jf in json_files:
        payload = json.loads(jf.read_text(encoding="utf-8"))
        if isinstance(payload, dict):
            records = payload.get("schemes") or payload.get("records") or payload.get("documents") or []
        elif isinstance(payload, list):
            records = payload
        else:
            records = []
        for rec in records:
            if not isinstance(rec, dict):
                continue
            _collect_traceability_keys(rec.get("sourceTraceability"), ex_paths, ex_hashes)
            draft = rec.get("schemeDraft")
            if isinstance(draft, dict):
                _collect_traceability_keys(draft.get("sourceTraceability"), ex_paths, ex_hashes)
            _collect_traceability_keys(rec, ex_paths, ex_hashes)

    return ex_paths, ex_hashes


def select_batch_documents(
    inventory_docs: list[dict[str, Any]],
    *,
    batch_size: int | None = BATCH_SIZE,
    strategy: str = "stratified_even",
    only_files: list[str] | None = None,
    exclude_relative_paths: set[str] | None = None,
    exclude_hashes: set[str] | None = None,
) -> list[dict[str, Any]]:
    """Deterministically select unique successfully-extracted inventory entries."""
    eligible = [
        d
        for d in inventory_docs
        if d.get("duplicate_status") == "unique"
        and d.get("extraction_status") == "success"
        and d.get("extracted_text_file_path")
    ]
    eligible.sort(key=lambda d: str(d.get("relative_path", "")).lower())

    if exclude_relative_paths or exclude_hashes:
        ex_paths = {p.lower() for p in (exclude_relative_paths or set())}
        ex_hashes = {h.lower() for h in (exclude_hashes or set())}
        eligible = [
            d
            for d in eligible
            if str(d.get("relative_path", "")).lower() not in ex_paths
            and str(d.get("filename", "")).lower() not in ex_paths
            and str(d.get("sha256_hash", "")).lower() not in ex_hashes
        ]

    if only_files:
        wanted = {f.lower() for f in only_files}
        eligible = [
            d
            for d in eligible
            if str(d.get("filename", "")).lower() in wanted
            or str(d.get("relative_path", "")).lower() in wanted
        ]

    if batch_size is None or batch_size <= 0 or batch_size >= len(eligible):
        return eligible

    if strategy == "head":
        return eligible[:batch_size]

    # Default 'stratified_even': pick evenly spaced indices across sorted unique list
    step = len(eligible) / batch_size
    chosen_indices: list[int] = []
    seen_idx: set[int] = set()
    for i in range(batch_size):
        idx = min(int(i * step), len(eligible) - 1)
        while idx in seen_idx and idx + 1 < len(eligible):
            idx += 1
        seen_idx.add(idx)
        chosen_indices.append(idx)
    return [eligible[idx] for idx in chosen_indices]


def run_batch_extraction(
    *,
    inventory_path: Path = DEFAULT_INVENTORY_PATH,
    output_dir: Path = DEFAULT_OUTPUT_DIR,
    logs_dir: Path = DEFAULT_LOGS_DIR,
    pipeline_root: Path = PIPELINE_ROOT,
    batch_size: int | None = BATCH_SIZE,
    strategy: str = "stratified_even",
    only_files: list[str] | None = None,
    exclude_from: list[Path] | None = None,
    use_llm: bool = False,
) -> dict[str, Any]:
    """Run the Phase 2 extraction pipeline over the selected batch."""
    t0 = time.perf_counter()
    logger = _configure_logger(logs_dir / "scheme_extraction.log")

    if not inventory_path.exists():
        raise FileNotFoundError(f"Inventory not found at {inventory_path}")

    inventory = json.loads(inventory_path.read_text(encoding="utf-8"))
    ex_paths, ex_hashes = load_exclusions(exclude_from)
    selected_docs = select_batch_documents(
        inventory.get("documents", []),
        batch_size=batch_size,
        strategy=strategy,
        only_files=only_files,
        exclude_relative_paths=ex_paths,
        exclude_hashes=ex_hashes,
    )

    cleaned_dir = output_dir / "cleaned_text"
    cleaned_dir.mkdir(parents=True, exist_ok=True)
    llm_provider = get_llm_provider(use_llm=use_llm)

    logger.info(
        "Phase 2 run started: selected=%d strategy=%s llm_enabled=%s",
        len(selected_docs),
        strategy,
        llm_provider.enabled,
    )

    structured_records: list[dict[str, Any]] = []
    needs_review_records: list[dict[str, Any]] = []
    failed_records: list[dict[str, Any]] = []

    seen_scheme_keys: set[str] = set()
    seen_hashes: set[str] = set()
    duplicate_candidates: list[dict[str, Any]] = []
    all_processed_records: list[dict[str, Any]] = []

    for doc_meta in selected_docs:
        ts = utc_now_iso()
        rel_txt = str(doc_meta["extracted_text_file_path"])
        txt_path = pipeline_root / rel_txt
        rel_pdf = str(doc_meta.get("relative_path") or doc_meta.get("filename"))

        try:
            raw_text = txt_path.read_text(encoding="utf-8")
        except OSError as exc:
            logger.error("Failed reading %s: %s", rel_txt, exc)
            failed_records.append(
                {
                    "extractionStatus": "failed",
                    "error": f"Unable to read extracted text file: {exc}",
                    "sourceTraceability": {
                        "originalPdfFilename": doc_meta.get("filename"),
                        "relativePath": rel_pdf,
                        "sha256Hash": doc_meta.get("sha256_hash"),
                        "extractedTextFilePath": rel_txt,
                        "extractionTimestamp": ts,
                        "extractionStatus": "failed",
                    },
                }
            )
            continue

        try:
            cleaning = clean_extracted_text(raw_text)
            cleaned_rel = (
                output_dir / "cleaned_text" / Path(rel_txt).with_suffix(".cleaned.txt").name
            )
            try:
                cleaned_rel_str = cleaned_rel.resolve().relative_to(pipeline_root.resolve()).as_posix()
            except ValueError:
                cleaned_rel_str = cleaned_rel.as_posix()
            _atomic_write_text(cleaning.cleaned_text, cleaned_rel)

            identification = identify_scheme(
                cleaning.cleaned_text,
                page_title_hint=cleaning.page_title_hint,
            )
            extracted = extract_scheme_record(
                cleaning.cleaned_text,
                identification,
                scheme_closed_banner=cleaning.scheme_closed_banner,
            )

            # Optional LLM enrichment (only if enabled & API key set via env)
            if llm_provider.enabled and extracted.eligibility_source_text:
                llm_hint = llm_provider.refine_complex_eligibility(
                    scheme_name=extracted.scheme_name,
                    eligibility_text=extracted.eligibility_source_text,
                    deterministic_eligibility=extracted.eligibility,
                )
                if llm_hint and llm_hint.get("unverifiedConditions"):
                    existing = set(extracted.eligibility.get("unverifiedConditions", []))
                    for item in llm_hint["unverifiedConditions"]:
                        if isinstance(item, str) and item not in existing:
                            extracted.eligibility.setdefault("unverifiedConditions", []).append(item)

            record = map_to_scheme_schema(
                extracted,
                identification=identification,
                cleaning=cleaning,
                source_meta=doc_meta,
                cleaned_text_rel_path=cleaned_rel_str,
                raw_text=raw_text,
                extraction_timestamp=ts,
            )

            # Track normalized key duplicate candidates separately for reporting
            norm_key = normalize_scheme_key(record.get("name") or "")
            if norm_key and norm_key in seen_scheme_keys:
                duplicate_candidates.append(
                    {
                        "filename": doc_meta.get("filename"),
                        "schemeName": record.get("name"),
                        "normalizedKey": norm_key,
                        "sha256Hash": doc_meta.get("sha256_hash"),
                    }
                )

            outcome = validate_scheme_record(
                record,
                seen_scheme_keys=seen_scheme_keys,
                seen_hashes=seen_hashes,
                document_section_present=extracted.document_source_present,
            )

            all_processed_records.append(record)
            record["sourceTraceability"]["extractionStatus"] = outcome.status

            if outcome.status == "structured":
                structured_records.append(record)
                logger.info("STRUCTURED | %s -> %s", doc_meta.get("filename"), record.get("name"))
            else:
                record["sourceVerification"]["verificationStatus"] = (
                    "incomplete"
                    if not identification.is_scheme
                    else "needs_review"
                )
                needs_review_records.append(
                    {
                        "reviewReason": [e["code"] for e in outcome.errors],
                        "validationErrors": outcome.errors,
                        "validationWarnings": outcome.warnings,
                        "schemeDraft": record,
                    }
                )
                logger.info(
                    "NEEDS_REVIEW | %s -> %s (%s)",
                    doc_meta.get("filename"),
                    record.get("name"),
                    ",".join(e["code"] for e in outcome.errors),
                )
        except Exception as exc:  # noqa: BLE001
            logger.exception("FAILED | %s: %s", doc_meta.get("filename"), exc)
            failed_records.append(
                {
                    "extractionStatus": "failed",
                    "error": f"{type(exc).__name__}: {exc}",
                    "sourceTraceability": {
                        "originalPdfFilename": doc_meta.get("filename"),
                        "relativePath": rel_pdf,
                        "sha256Hash": doc_meta.get("sha256_hash"),
                        "extractedTextFilePath": rel_txt,
                        "extractionTimestamp": ts,
                        "extractionStatus": "failed",
                        "originalSchemeText": raw_text,
                    },
                }
            )

    duration_sec = round(time.perf_counter() - t0, 3)

    # Field-level completeness across all processed records in batch
    total_proc = len(all_processed_records)
    has_name = sum(1 for r in all_processed_records if isinstance(r.get("name"), str) and r["name"].strip())
    has_benefit = sum(1 for r in all_processed_records if isinstance(r.get("estimatedBenefit"), str) and r["estimatedBenefit"].strip())
    has_elig = sum(
        1
        for r in all_processed_records
        if any(
            [
                r.get("eligibility", {}).get("minAge") is not None,
                r.get("eligibility", {}).get("maxAge") is not None,
                r.get("eligibility", {}).get("maxAnnualIncome") is not None,
                bool(r.get("eligibility", {}).get("gender")),
                bool(r.get("eligibility", {}).get("states")),
                bool(r.get("eligibility", {}).get("occupations")),
                bool(r.get("eligibility", {}).get("casteCategories")),
                bool(r.get("eligibility", {}).get("education")),
                bool(r.get("eligibility", {}).get("additionalConditions")),
                bool(r.get("eligibility", {}).get("exclusions")),
                r.get("eligibility", {}).get("bplRequired") is True,
            ]
        )
    )
    has_docs = sum(1 for r in all_processed_records if len(r.get("requiredDocuments") or []) > 0)
    has_dept = sum(1 for r in all_processed_records if isinstance(r.get("department"), str) and r["department"].strip())
    has_urls = sum(
        1
        for r in all_processed_records
        if bool((r.get("officialLinks") or {}).get("officialWebsite"))
    )

    blocker_counts: dict[str, int] = {}
    for nr in needs_review_records:
        for err in nr.get("validationErrors", []):
            blocker_counts[err["code"]] = blocker_counts.get(err["code"], 0) + 1

    eligibility_stats = {
        "with_age_limits": 0,
        "with_income_limits": 0,
        "with_gender_restriction": 0,
        "with_state_restriction": 0,
        "with_excluded_states": 0,
        "with_occupations": 0,
        "with_caste_categories": 0,
        "with_education": 0,
        "with_bpl_required": 0,
        "with_disability_criteria": 0,
        "with_mandatory_disability_criteria": 0,
        "with_minority_criteria": 0,
        "with_land_ownership": 0,
        "with_exclusions": 0,
        "with_or_branches": 0,
        "with_additional_conditions": 0,
        "with_unverified_conditions": 0,
    }
    app_mode_stats = {
        "Online": 0,
        "Offline": 0,
        "Both": 0,
        "Unspecified": 0,
    }
    for r in all_processed_records:
        elig = r.get("eligibility") or {}
        if elig.get("minAge") is not None or elig.get("maxAge") is not None:
            eligibility_stats["with_age_limits"] += 1
        if elig.get("minAnnualIncome") is not None or elig.get("maxAnnualIncome") is not None or bool(elig.get("incomeTiers")):
            eligibility_stats["with_income_limits"] += 1
        if bool(elig.get("gender")):
            eligibility_stats["with_gender_restriction"] += 1
        if bool(elig.get("states")):
            eligibility_stats["with_state_restriction"] += 1
        if bool(elig.get("excludedStates")):
            eligibility_stats["with_excluded_states"] += 1
        if bool(elig.get("occupations")):
            eligibility_stats["with_occupations"] += 1
        if bool(elig.get("casteCategories")):
            eligibility_stats["with_caste_categories"] += 1
        if bool(elig.get("education")):
            eligibility_stats["with_education"] += 1
        if elig.get("bplRequired") is True:
            eligibility_stats["with_bpl_required"] += 1
        if bool(elig.get("disabilityCriteria")):
            eligibility_stats["with_disability_criteria"] += 1
            if (elig.get("disabilityCriteria") or {}).get("required") is True:
                eligibility_stats["with_mandatory_disability_criteria"] += 1
        if bool(elig.get("minorityCriteria")):
            eligibility_stats["with_minority_criteria"] += 1
        if bool(elig.get("landOwnership")):
            eligibility_stats["with_land_ownership"] += 1
        if bool(elig.get("exclusions")):
            eligibility_stats["with_exclusions"] += 1
        if bool(elig.get("orBranches")):
            eligibility_stats["with_or_branches"] += 1
        if bool(elig.get("additionalConditions")):
            eligibility_stats["with_additional_conditions"] += 1
        if bool(elig.get("unverifiedConditions")):
            eligibility_stats["with_unverified_conditions"] += 1

        mode = str(
            (r.get("sourceTraceability") or {}).get("applicationMode")
            or (r.get("application") or {}).get("mode")
            or ""
        ).strip()
        if mode in ("Online", "Offline", "Both"):
            app_mode_stats[mode] += 1
        else:
            app_mode_stats["Unspecified"] += 1

    try:
        out_base = output_dir.resolve().relative_to(pipeline_root.resolve()).as_posix()
    except ValueError:
        out_base = output_dir.as_posix()

    selected_hashes = {
        str(d.get("sha256_hash", "")).lower()
        for d in selected_docs
        if d.get("sha256_hash")
    }
    selected_paths = {
        str(d.get("relative_path") or d.get("filename") or "").lower()
        for d in selected_docs
        if (d.get("relative_path") or d.get("filename"))
    }
    overlap_hashes = len(selected_hashes & ex_hashes)
    overlap_paths = len(selected_paths & ex_paths)

    batch_manifest = {
        "generated_at": utc_now_iso(),
        "selection_strategy": strategy,
        "configured_batch_size": batch_size,
        "excluded_sources": [p.as_posix() for p in (exclude_from or [])],
        "excluded_unique_hashes_loaded": len(ex_hashes),
        "excluded_unique_paths_loaded": len(ex_paths),
        "selected_count": len(selected_docs),
        "unique_sha256_count": len(selected_hashes),
        "verified_zero_overlap": (overlap_hashes == 0 and overlap_paths == 0),
        "overlap_counts": {"sha256": overlap_hashes, "paths": overlap_paths},
        "documents": [
            {
                "index": idx,
                "filename": d.get("filename"),
                "relative_path": d.get("relative_path"),
                "sha256_hash": d.get("sha256_hash"),
                "extracted_text_file_path": d.get("extracted_text_file_path"),
                "page_count": d.get("page_count"),
                "extracted_text_character_count": d.get("extracted_text_character_count"),
            }
            for idx, d in enumerate(selected_docs, start=1)
        ],
    }

    report = {
        "generated_at": utc_now_iso(),
        "pipeline_stage": "phase2_scheme_extraction",
        "selection_strategy": strategy,
        "configured_batch_size": batch_size,
        "excluded_sources": [p.as_posix() for p in (exclude_from or [])],
        "excluded_unique_keys_loaded": len(ex_paths) + len(ex_hashes),
        "llm_used": llm_provider.enabled,
        "summary": {
            "documents_selected": len(selected_docs),
            "documents_processed": total_proc + len(failed_records),
            "unique_pdfs": len(selected_hashes) if selected_hashes else len(selected_docs),
            "schemes_identified": sum(
                1
                for r in all_processed_records
                if (r.get("sourceTraceability") or {}).get("documentType") == "scheme_page"
            ),
            "records_successfully_structured": len(structured_records),
            "records_requiring_review": len(needs_review_records),
            "failed_records": len(failed_records),
            "duplicate_candidates_detected": len(duplicate_candidates),
            "extraction_duration_seconds": duration_sec,
        },
        "field_completeness": {
            "total_evaluated": total_proc,
            "with_scheme_name": has_name,
            "with_benefits": has_benefit,
            "with_eligibility_info": has_elig,
            "with_required_documents": has_docs,
            "missing_required_documents": total_proc - has_docs,
            "with_department": has_dept,
            "with_official_urls": has_urls,
            "missing_official_urls": total_proc - has_urls,
            "with_application_mode": sum(app_mode_stats.get(m, 0) for m in ("Online", "Offline", "Both")),
        },
        "validation_metrics": {
            "invalid_or_missing_url": blocker_counts.get("INVALID_OR_MISSING_URL", 0),
            "invalid_categories": blocker_counts.get("INVALID_CATEGORY", 0),
            "missing_required_documents": blocker_counts.get("MISSING_REQUIRED_DOCUMENTS", 0),
            "records_requiring_manual_verification": len(needs_review_records)
            + sum(
                1
                for r in structured_records
                if (r.get("sourceVerification") or {}).get("verificationStatus") == "needs_review"
            ),
        },
        "eligibility_statistics": eligibility_stats,
        "application_mode_statistics": app_mode_stats,
        "needs_review_blocker_breakdown": blocker_counts,
        "duplicate_candidates": duplicate_candidates,
        "outputs": {
            "batch_manifest": f"{out_base}/batch_manifest.json",
            "cleaned_text_dir": f"{out_base}/cleaned_text",
            "sample_schemes": f"{out_base}/sample_schemes.json",
            "needs_review": f"{out_base}/needs_review.json",
            "failed_records": f"{out_base}/failed_records.json",
            "extraction_report": f"{out_base}/extraction_report.json",
        },
    }

    _atomic_write_json(batch_manifest, output_dir / "batch_manifest.json")

    _atomic_write_json(
        {
            "generated_at": report["generated_at"],
            "schema_target": "Scheme.model.js",
            "note": "All extracted records default to unverified/needs_review sourceVerification and must undergo verification before MongoDB seeding.",
            "count": len(structured_records),
            "schemes": structured_records,
        },
        output_dir / "sample_schemes.json",
    )
    _atomic_write_json(
        {
            "generated_at": report["generated_at"],
            "count": len(needs_review_records),
            "records": needs_review_records,
        },
        output_dir / "needs_review.json",
    )
    _atomic_write_json(
        {
            "generated_at": report["generated_at"],
            "count": len(failed_records),
            "records": failed_records,
        },
        output_dir / "failed_records.json",
    )
    _atomic_write_json(report, output_dir / "extraction_report.json")

    logger.info(
        "Phase 2 run completed in %.3fs: structured=%d needs_review=%d failed=%d",
        duration_sec,
        len(structured_records),
        len(needs_review_records),
        len(failed_records),
    )
    for handler in list(logger.handlers):
        handler.close()
        logger.removeHandler(handler)
    return report


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="ClaimIt Phase 2 Scheme Information Extraction Engine")
    parser.add_argument(
        "--batch-size",
        type=int,
        default=BATCH_SIZE,
        help=f"Number of unique extracted PDFs to process (default: {BATCH_SIZE}). Set 0 for all documents.",
    )
    parser.add_argument(
        "--strategy",
        choices=("stratified_even", "head"),
        default="stratified_even",
        help="Reproducible document selection strategy (default: stratified_even).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="Directory where extraction JSON & cleaned_text outputs are written.",
    )
    parser.add_argument(
        "--files",
        nargs="+",
        default=None,
        help="Optional specific PDF filenames / relative paths to target.",
    )
    parser.add_argument(
        "--exclude-from",
        nargs="+",
        type=Path,
        default=None,
        help="Optional prior output directories or JSON files whose processed PDFs will be excluded before sampling.",
    )
    parser.add_argument(
        "--use-llm",
        action="store_true",
        help="Optionally enable GEMINI_API_KEY LLM refinement for complex conditions (off by default).",
    )
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    batch = None if args.batch_size == 0 else args.batch_size
    out_dir = args.output_dir if args.output_dir.is_absolute() else (PIPELINE_ROOT / args.output_dir)
    exclude_paths = (
        [p if p.is_absolute() else (PIPELINE_ROOT / p) for p in args.exclude_from]
        if args.exclude_from
        else None
    )
    report = run_batch_extraction(
        output_dir=out_dir,
        batch_size=batch,
        strategy=args.strategy,
        only_files=args.files,
        exclude_from=exclude_paths,
        use_llm=args.use_llm,
    )
    s = report["summary"]
    fc = report["field_completeness"]
    vm = report["validation_metrics"]
    am = report["application_mode_statistics"]
    es = report["eligibility_statistics"]
    print("=== ClaimIt Extraction Report ===")
    print(f"  Documents selected            : {s['documents_selected']}")
    print(f"  Documents processed           : {s['documents_processed']}")
    print(f"  Unique PDFs                   : {s['unique_pdfs']}")
    print(f"  Schemes identified            : {s['schemes_identified']}")
    print(f"  Successfully structured       : {s['records_successfully_structured']}")
    print(f"  Requiring manual review       : {s['records_requiring_review']}")
    print(f"  Failed records                : {s['failed_records']}")
    print(f"  Duplicate candidates          : {s['duplicate_candidates_detected']}")
    print(f"  Duration (seconds)            : {s['extraction_duration_seconds']}")
    print("  Field Completeness:")
    print(f"    Scheme name                 : {fc['with_scheme_name']}/{fc['total_evaluated']}")
    print(f"    Benefits                    : {fc['with_benefits']}/{fc['total_evaluated']}")
    print(f"    Eligibility info            : {fc['with_eligibility_info']}/{fc['total_evaluated']}")
    print(f"    Required documents          : {fc['with_required_documents']}/{fc['total_evaluated']}")
    print(f"    Missing required documents  : {fc['missing_required_documents']}/{fc['total_evaluated']}")
    print(f"    Department                  : {fc['with_department']}/{fc['total_evaluated']}")
    print(f"    Official URLs               : {fc['with_official_urls']}/{fc['total_evaluated']}")
    print(f"    Missing official URLs       : {fc['missing_official_urls']}/{fc['total_evaluated']}")
    print(f"    Application mode identified : {fc['with_application_mode']}/{fc['total_evaluated']}")
    print(f"  Validation Metrics:")
    print(f"    Invalid/Missing URL blocker : {vm['invalid_or_missing_url']}")
    print(f"    Invalid categories          : {vm['invalid_categories']}")
    print(f"    Missing documents blocker   : {vm['missing_required_documents']}")
    print(f"    Requiring manual verif.     : {vm['records_requiring_manual_verification']}")
    print(f"  Application Modes:")
    for mode_key, count in am.items():
        print(f"    {mode_key:28s}: {count}")
    print("  Eligibility Extraction Stats:")
    for elig_key, count in es.items():
        print(f"    {elig_key:28s}: {count}")
    if report["needs_review_blocker_breakdown"]:
        print("  Needs-Review Blockers:")
        for code, count in report["needs_review_blocker_breakdown"].items():
            print(f"    {code:28s}: {count}")


if __name__ == "__main__":
    main()
