"""Generate and verify the ClaimIt PDF extraction inventory.

This script inspects `input/` recursively, computes SHA-256 hashes, detects
exact duplicate PDFs, reconciles existing extraction records and `.txt` files in
`extracted/`, and writes a machine-readable JSON inventory to
`output/pdf_inventory.json`.

It does not modify any Node.js backend files or connect to MongoDB.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pymupdf

PIPELINE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INPUT_DIR = PIPELINE_ROOT / "input"
DEFAULT_EXTRACTED_DIR = PIPELINE_ROOT / "extracted"
DEFAULT_LOGS_DIR = PIPELINE_ROOT / "logs"
DEFAULT_OUTPUT_DIR = PIPELINE_ROOT / "output"
DEFAULT_INVENTORY_PATH = DEFAULT_OUTPUT_DIR / "pdf_inventory.json"

HASH_CHUNK_SIZE = 65536  # 64 KiB


def utc_now_iso() -> str:
    """Return the current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def configure_logger(name: str, log_file: Path) -> logging.Logger:
    """Configure a logger that writes structured lines to `log_file`."""
    log_file.parent.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    logger.propagate = False

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)s | %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%SZ",
    )

    file_handler = logging.FileHandler(log_file, encoding="utf-8")
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)

    return logger


def compute_sha256(file_path: Path) -> str:
    """Compute the lowercase hex SHA-256 digest of a file in streaming chunks."""
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        while chunk := handle.read(HASH_CHUNK_SIZE):
            digest.update(chunk)
    return digest.hexdigest()


def discover_pdfs(input_dir: Path) -> list[Path]:
    """Recursively discover PDF files inside `input_dir`, sorted deterministically."""
    if not input_dir.exists():
        return []
    pdfs = [
        path
        for path in input_dir.rglob("*")
        if path.is_file() and path.suffix.lower() == ".pdf"
    ]
    pdfs.sort(
        key=lambda p: (
            len(p.relative_to(input_dir).parts),
            p.relative_to(input_dir).as_posix().lower(),
        )
    )
    return pdfs


def target_text_path(pdf_path: Path, input_dir: Path, extracted_dir: Path) -> Path:
    """Map an input PDF path to its corresponding `.txt` path under `extracted/`."""
    rel = pdf_path.relative_to(input_dir)
    return extracted_dir / rel.with_suffix(".txt")


def to_pipeline_relative(path: Path, base_dir: Path = PIPELINE_ROOT) -> str:
    """Return a clean POSIX path relative to `base_dir` when possible."""
    try:
        return path.resolve().relative_to(base_dir.resolve()).as_posix()
    except ValueError:
        return path.as_posix()


def load_existing_inventory(inventory_path: Path) -> dict[str, dict[str, Any]]:
    """Load prior inventory records keyed by `relative_path` for incremental reruns."""
    if not inventory_path.exists():
        return {}
    try:
        with inventory_path.open("r", encoding="utf-8") as handle:
            payload = json.load(handle)
    except (OSError, json.JSONDecodeError):
        return {}

    documents = payload.get("documents")
    if not isinstance(documents, list):
        return {}

    by_rel: dict[str, dict[str, Any]] = {}
    for item in documents:
        if isinstance(item, dict) and isinstance(item.get("relative_path"), str):
            by_rel[item["relative_path"]] = item
    return by_rel


def compute_summary(
    documents: list[dict[str, Any]],
    *,
    newly_extracted: int = 0,
    cached_skipped: int = 0,
) -> dict[str, int]:
    """Compute summary counts from normalized inventory document records."""
    total_discovered = len(documents)
    unique_pdfs = sum(1 for d in documents if d.get("duplicate_status") == "unique")
    duplicate_pdfs = sum(
        1 for d in documents if d.get("duplicate_status") == "duplicate"
    )
    successfully_extracted = sum(
        1
        for d in documents
        if d.get("duplicate_status") == "unique"
        and d.get("extraction_status") == "success"
    )
    failed_pdfs = sum(
        1 for d in documents if d.get("extraction_status") == "failed"
    )
    pending_pdfs = sum(
        1 for d in documents if d.get("extraction_status") == "pending"
    )

    summary = {
        "total_pdfs_discovered": total_discovered,
        "unique_pdfs": unique_pdfs,
        "duplicate_pdfs": duplicate_pdfs,
        "successfully_extracted_pdfs": successfully_extracted,
        "failed_pdfs": failed_pdfs,
    }
    if pending_pdfs > 0:
        summary["pending_pdfs"] = pending_pdfs
    if newly_extracted > 0 or cached_skipped > 0:
        summary["newly_extracted_this_run"] = newly_extracted
        summary["unchanged_cached_this_run"] = cached_skipped
    return summary


def build_inventory_document(
    documents: list[dict[str, Any]],
    *,
    input_dir: Path,
    extracted_dir: Path,
    newly_extracted: int = 0,
    cached_skipped: int = 0,
) -> dict[str, Any]:
    """Build the full JSON inventory payload."""
    summary = compute_summary(
        documents,
        newly_extracted=newly_extracted,
        cached_skipped=cached_skipped,
    )
    return {
        "generated_at": utc_now_iso(),
        "pipeline_stage": "raw_pdf_extraction",
        "input_directory": to_pipeline_relative(input_dir),
        "extracted_directory": to_pipeline_relative(extracted_dir),
        "summary": summary,
        "documents": documents,
    }


def write_inventory(inventory: dict[str, Any], inventory_path: Path) -> None:
    """Atomically write the JSON inventory to disk."""
    inventory_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = inventory_path.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as handle:
        json.dump(inventory, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp_path, inventory_path)


def print_summary(
    summary: dict[str, int],
    *,
    inventory_path: Path,
    title: str = "PDF Extraction & Inventory Summary",
) -> None:
    """Print a concise human-readable run summary to stdout."""
    print(f"\n=== {title} ===")
    print(f"  Total PDFs discovered        : {summary['total_pdfs_discovered']}")
    print(f"  Unique PDFs                  : {summary['unique_pdfs']}")
    print(f"  Duplicate PDFs               : {summary['duplicate_pdfs']}")
    print(
        f"  Successfully extracted PDFs  : {summary['successfully_extracted_pdfs']}"
    )
    print(f"  Failed PDFs                  : {summary['failed_pdfs']}")
    if "pending_pdfs" in summary:
        print(f"  Pending extraction           : {summary['pending_pdfs']}")
    if "newly_extracted_this_run" in summary:
        print(
            f"  Extracted this run           : {summary['newly_extracted_this_run']}"
        )
    if "unchanged_cached_this_run" in summary:
        print(
            f"  Unchanged (skipped rerun)    : {summary['unchanged_cached_this_run']}"
        )
    print(f"  Inventory written to         : {to_pipeline_relative(inventory_path)}\n")


def inspect_pdf_page_count(pdf_path: Path) -> tuple[int | None, str | None]:
    """Read PDF page count via PyMuPDF without re-extracting text."""
    try:
        with pymupdf.open(pdf_path) as doc:
            if doc.needs_pass and not doc.authenticate(""):
                return None, "PDF is password-protected / encrypted"
            return doc.page_count, None
    except Exception as exc:  # noqa: BLE001
        return None, f"{type(exc).__name__}: {exc}"


def reconcile_inventory(
    *,
    input_dir: Path,
    extracted_dir: Path,
    inventory_path: Path,
    logs_dir: Path,
) -> dict[str, Any]:
    """Reconcile `input/`, `extracted/`, and any prior inventory into a fresh JSON report."""
    logger = configure_logger(
        "claimit.generate_inventory", logs_dir / "generate_inventory.log"
    )
    existing_by_rel = load_existing_inventory(inventory_path)
    pdf_paths = discover_pdfs(input_dir)
    logger.info(
        "Inventory run started: input_dir=%s discovered=%d",
        input_dir,
        len(pdf_paths),
    )

    seen_hashes: dict[str, dict[str, Any]] = {}
    documents: list[dict[str, Any]] = []

    for pdf_path in pdf_paths:
        rel_path = pdf_path.relative_to(input_dir).as_posix()
        sha256 = compute_sha256(pdf_path)
        file_size = pdf_path.stat().st_size
        cached = existing_by_rel.get(rel_path)

        if sha256 in seen_hashes:
            canonical = seen_hashes[sha256]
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

        if (
            cached
            and cached.get("sha256_hash") == sha256
            and cached.get("extraction_status") == "success"
            and txt_path.exists()
        ):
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
        elif txt_path.exists():
            text_content = txt_path.read_text(encoding="utf-8", errors="replace")
            char_count = len(text_content)
            page_count = (
                cached.get("page_count")
                if cached and cached.get("sha256_hash") == sha256
                else None
            )
            err_msg = None
            if page_count is None:
                page_count, err_msg = inspect_pdf_page_count(pdf_path)

            record = {
                "filename": pdf_path.name,
                "relative_path": rel_path,
                "sha256_hash": sha256,
                "file_size_bytes": file_size,
                "page_count": page_count,
                "extracted_text_character_count": char_count,
                "extraction_status": "failed" if err_msg else "success",
                "duplicate_status": "unique",
                "duplicate_of": None,
                "extracted_text_file_path": None if err_msg else txt_rel,
                "warning": (
                    "No extractable text found (possibly scanned/image-only PDF)"
                    if not err_msg and char_count == 0
                    else None
                ),
                "error": err_msg,
                "extracted_at": (
                    cached.get("extracted_at") if cached else utc_now_iso()
                ),
            }
        else:
            page_count, err_msg = inspect_pdf_page_count(pdf_path)
            record = {
                "filename": pdf_path.name,
                "relative_path": rel_path,
                "sha256_hash": sha256,
                "file_size_bytes": file_size,
                "page_count": page_count,
                "extracted_text_character_count": 0,
                "extraction_status": "failed" if err_msg else "pending",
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
        documents, input_dir=input_dir, extracted_dir=extracted_dir
    )
    write_inventory(inventory, inventory_path)
    logger.info("Inventory run completed: %s", json.dumps(inventory["summary"]))
    return inventory


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate machine-readable inventory for ClaimIt input PDFs."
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
        help="Directory containing extracted .txt files (default: data-pipeline/extracted)",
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
        "--strict",
        action="store_true",
        help="Exit with code 1 if any PDF fails inspection/extraction.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    inventory = reconcile_inventory(
        input_dir=args.input.resolve(),
        extracted_dir=args.extracted.resolve(),
        inventory_path=args.output.resolve(),
        logs_dir=args.logs.resolve(),
    )
    print_summary(
        inventory["summary"],
        inventory_path=args.output.resolve(),
        title="PDF Inventory Summary",
    )
    if args.strict and inventory["summary"]["failed_pdfs"] > 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
