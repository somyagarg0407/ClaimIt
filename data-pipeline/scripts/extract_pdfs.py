"""Extract raw text from PDFs in `input/` using PyMuPDF and build inventory.

Features:
- Recursively discovers PDFs in `input/`
- Preserves original filenames under `extracted/` (mirroring subfolders)
- Computes SHA-256 hashes and skips exact duplicate PDFs
- Caches unchanged successful extractions across reruns (use `--force` to redo)
- Logs extraction warnings and failures to `logs/`
- Writes machine-readable inventory to `output/pdf_inventory.json`

This pipeline stage only extracts raw text and metadata; it does not parse
scheme eligibility or connect to MongoDB.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

import pymupdf

# Support running as `python scripts/extract_pdfs.py` or `python extract_pdfs.py`
SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from generate_inventory import (  # noqa: E402
    DEFAULT_EXTRACTED_DIR,
    DEFAULT_INPUT_DIR,
    DEFAULT_INVENTORY_PATH,
    DEFAULT_LOGS_DIR,
    build_inventory_document,
    compute_sha256,
    configure_logger,
    discover_pdfs,
    load_existing_inventory,
    print_summary,
    target_text_path,
    to_pipeline_relative,
    utc_now_iso,
    write_inventory,
)


def extract_single_pdf(pdf_path: Path) -> tuple[str, int]:
    """Open a PDF with PyMuPDF and return `(extracted_text, page_count)`."""
    with pymupdf.open(pdf_path) as doc:
        if doc.needs_pass and not doc.authenticate(""):
            raise ValueError("PDF is password-protected / encrypted")

        page_count = doc.page_count
        if page_count == 0:
            raise ValueError("PDF contains zero pages")

        pages: list[str] = []
        for page in doc:
            page_text = (page.get_text("text") or "").strip()
            if page_text:
                pages.append(page_text)

        full_text = "\n\n".join(pages)
        return full_text, page_count


def write_text_file(text: str, destination: Path) -> None:
    """Write extracted UTF-8 text to `destination`, creating parent dirs safely."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = destination.with_suffix(".txt.tmp")
    with tmp_path.open("w", encoding="utf-8") as handle:
        handle.write(text)
    os.replace(tmp_path, destination)


def write_error_log(errors: list[dict[str, Any]], error_log_path: Path) -> None:
    """Persist structured extraction error records to `logs/extraction_errors.json`."""
    error_log_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = error_log_path.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as handle:
        json.dump(
            {
                "generated_at": utc_now_iso(),
                "error_count": len(errors),
                "errors": errors,
            },
            handle,
            indent=2,
            ensure_ascii=False,
        )
        handle.write("\n")
    os.replace(tmp_path, error_log_path)


def run_extraction(
    *,
    input_dir: Path,
    extracted_dir: Path,
    inventory_path: Path,
    logs_dir: Path,
    force: bool = False,
) -> dict[str, Any]:
    """Run incremental PDF text extraction and generate the JSON inventory."""
    logger = configure_logger(
        "claimit.extract_pdfs", logs_dir / "extract_pdfs.log"
    )
    input_dir.mkdir(parents=True, exist_ok=True)
    extracted_dir.mkdir(parents=True, exist_ok=True)

    existing_by_rel = {} if force else load_existing_inventory(inventory_path)
    pdf_paths = discover_pdfs(input_dir)
    logger.info(
        "Extraction run started: input_dir=%s discovered=%d force=%s",
        input_dir,
        len(pdf_paths),
        force,
    )

    seen_hashes: dict[str, dict[str, Any]] = {}
    documents: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []

    newly_extracted = 0
    cached_skipped = 0

    for pdf_path in pdf_paths:
        rel_path = pdf_path.relative_to(input_dir).as_posix()
        sha256 = compute_sha256(pdf_path)
        file_size = pdf_path.stat().st_size

        # 1. Exact duplicate detection (by SHA-256)
        if sha256 in seen_hashes:
            canonical = seen_hashes[sha256]
            logger.info(
                "Duplicate skipped: %s matches %s (sha256=%s)",
                rel_path,
                canonical["relative_path"],
                sha256,
            )
            documents.append(
                {
                    "filename": pdf_path.name,
                    "relative_path": rel_path,
                    "sha256_hash": sha256,
                    "file_size_bytes": file_size,
                    "page_count": canonical.get("page_count"),
                    "extracted_text_character_count": canonical.get(
                        "extracted_text_character_count"
                    ),
                    "extraction_status": "skipped_duplicate",
                    "duplicate_status": "duplicate",
                    "duplicate_of": canonical["relative_path"],
                    "extracted_text_file_path": canonical.get(
                        "extracted_text_file_path"
                    ),
                    "warning": None,
                    "error": None,
                    "extracted_at": canonical.get("extracted_at"),
                }
            )
            continue

        txt_path = target_text_path(pdf_path, input_dir, extracted_dir)
        txt_rel = to_pipeline_relative(txt_path)
        cached = existing_by_rel.get(rel_path)

        # 2. Incremental rerun check: skip unchanged files already extracted cleanly
        if (
            not force
            and cached
            and cached.get("sha256_hash") == sha256
            and cached.get("extraction_status") == "success"
            and txt_path.exists()
        ):
            cached_skipped += 1
            logger.info("Unchanged file skipped (cached): %s", rel_path)
            record = {
                "filename": pdf_path.name,
                "relative_path": rel_path,
                "sha256_hash": sha256,
                "file_size_bytes": file_size,
                "page_count": cached.get("page_count"),
                "extracted_text_character_count": cached.get(
                    "extracted_text_character_count"
                ),
                "extraction_status": "success",
                "duplicate_status": "unique",
                "duplicate_of": None,
                "extracted_text_file_path": txt_rel,
                "warning": cached.get("warning"),
                "error": None,
                "extracted_at": cached.get("extracted_at"),
            }
            seen_hashes[sha256] = record
            documents.append(record)
            continue

        # 3. Extract text using PyMuPDF
        try:
            text, page_count = extract_single_pdf(pdf_path)
            write_text_file(text, txt_path)
            char_count = len(text)
            warning = (
                "No extractable text found (possibly scanned/image-only PDF)"
                if char_count == 0
                else None
            )
            if warning:
                logger.warning("%s: %s (pages=%d)", rel_path, warning, page_count)
            else:
                logger.info(
                    "Extracted %s (pages=%d chars=%d -> %s)",
                    rel_path,
                    page_count,
                    char_count,
                    txt_rel,
                )

            newly_extracted += 1
            record = {
                "filename": pdf_path.name,
                "relative_path": rel_path,
                "sha256_hash": sha256,
                "file_size_bytes": file_size,
                "page_count": page_count,
                "extracted_text_character_count": char_count,
                "extraction_status": "success",
                "duplicate_status": "unique",
                "duplicate_of": None,
                "extracted_text_file_path": txt_rel,
                "warning": warning,
                "error": None,
                "extracted_at": utc_now_iso(),
            }
        except Exception as exc:  # noqa: BLE001
            err_msg = f"{type(exc).__name__}: {exc}"
            logger.error("Failed to extract %s: %s", rel_path, err_msg)
            errors.append(
                {
                    "filename": pdf_path.name,
                    "relative_path": rel_path,
                    "sha256_hash": sha256,
                    "error": err_msg,
                    "recorded_at": utc_now_iso(),
                }
            )
            record = {
                "filename": pdf_path.name,
                "relative_path": rel_path,
                "sha256_hash": sha256,
                "file_size_bytes": file_size,
                "page_count": None,
                "extracted_text_character_count": 0,
                "extraction_status": "failed",
                "duplicate_status": "unique",
                "duplicate_of": None,
                "extracted_text_file_path": None,
                "warning": None,
                "error": err_msg,
                "extracted_at": None,
            }

        seen_hashes[sha256] = record
        documents.append(record)

    inventory = build_inventory_document(
        documents,
        input_dir=input_dir,
        extracted_dir=extracted_dir,
        newly_extracted=newly_extracted,
        cached_skipped=cached_skipped,
    )
    write_inventory(inventory, inventory_path)
    write_error_log(errors, logs_dir / "extraction_errors.json")
    logger.info("Extraction run completed: %s", json.dumps(inventory["summary"]))
    return inventory


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Extract text from ClaimIt input PDFs using PyMuPDF."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=DEFAULT_INPUT_DIR,
        help="Input directory containing PDF files (default: data-pipeline/input)",
    )
    parser.add_argument(
        "--extracted",
        type=Path,
        default=DEFAULT_EXTRACTED_DIR,
        help="Directory to write extracted .txt files (default: data-pipeline/extracted)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_INVENTORY_PATH,
        help="Output JSON inventory path (default: data-pipeline/output/pdf_inventory.json)",
    )
    parser.add_argument(
        "--logs",
        type=Path,
        default=DEFAULT_LOGS_DIR,
        help="Logs directory (default: data-pipeline/logs)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-extract all unique PDFs even if unchanged in previous inventory.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit with code 1 if any PDF fails extraction.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    inventory = run_extraction(
        input_dir=args.input.resolve(),
        extracted_dir=args.extracted.resolve(),
        inventory_path=args.output.resolve(),
        logs_dir=args.logs.resolve(),
        force=args.force,
    )
    print_summary(
        inventory["summary"],
        inventory_path=args.output.resolve(),
        title="PDF Extraction Summary",
    )
    if args.strict and inventory["summary"]["failed_pdfs"] > 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
