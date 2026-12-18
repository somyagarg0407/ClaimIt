# ClaimIt Data Pipeline

A standalone Python-based PDF processing and scheme information extraction pipeline for **ClaimIt**.

- **Phase 1**: Recursively discovers government scheme PDFs in `input/`, detects exact duplicates via SHA-256, extracts raw UTF-8 text via **PyMuPDF**, and maintains `output/pdf_inventory.json`.
- **Phase 2**: Cleans raw text read-only, identifies government schemes & duplicate candidates, deterministically extracts structured scheme fields and eligibility rules aligned with ClaimIt's `Scheme.model.js` and `eligibility.service.js`, validates every record, and writes structured + needs-review + failed JSON outputs with full source traceability.

> **Scope & Safety Constraints:** Both Phase 1 and Phase 2 remain completely independent of the Node.js backend (`back/`). They never modify `input/`, `extracted/`, `Scheme.model.js`, or `eligibility.service.js`, and never connect to or import into MongoDB. Extracted records default to `unverified` or `needs_review` — never `verified`.

---

## Directory Structure

```text
data-pipeline/
├── .venv/                        # Python 3.12 virtual environment
├── input/                        # Read-only source PDFs (2,876 total / 2,066 unique)
├── extracted/                    # Read-only Phase 1 UTF-8 .txt files (never modified in Phase 2)
├── logs/
│   ├── extract_pdfs.log          # Phase 1 extraction log
│   ├── extraction_errors.json    # Phase 1 failure log
│   ├── generate_inventory.log    # Phase 1 inventory log
│   └── scheme_extraction.log     # Phase 2 batch extraction & validation log
├── output/
│   ├── cleaned_text/             # Phase 2 cleaned text files (*.cleaned.txt)
│   ├── pdf_inventory.json        # Phase 1 inventory metadata + SHA-256 hashes
│   ├── sample_schemes.json       # Phase 2 validated Scheme.model.js-compatible records
│   ├── needs_review.json         # Phase 2 records flagged for human review + blockers
│   ├── failed_records.json       # Phase 2 failed records (with raw trace if readable)
│   └── extraction_report.json    # Phase 2 run statistics, completeness, duplicates
├── scripts/
│   ├── extract_pdfs.py           # Phase 1 PDF text extractor
│   ├── generate_inventory.py     # Phase 1 inventory reconciliation
│   ├── clean_text.py             # Phase 2 mojibake repair, UI noise stripping & audit log
│   ├── identify_scheme.py        # Phase 2 scheme identification & duplicate key matching
│   ├── extract_scheme.py         # Phase 2 section-aware benefit/eligibility/doc/URL extractor
│   ├── llm_provider.py           # Optional env-var LLM refinement interface (disabled by default)
│   ├── map_scheme_schema.py      # Phase 2 mapper to ClaimIt Scheme.model.js + traceability
│   ├── validate_scheme.py        # Phase 2 structural/semantic validator & status router
│   └── run_extraction.py         # Phase 2 batch orchestrator (default BATCH_SIZE = 30)
├── tests/
│   └── test_extraction_pipeline.py  # Unit & real-dataset integration test suite
├── requirements.txt              # Python dependencies (pymupdf==2.2)
└── README.md
```

---

## Setup Instructions

### 1. Create and Activate the Virtual Environment

From inside `data-pipeline/`:

**Windows (PowerShell):**
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 2. Install Dependencies

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

---

## Running Phase 1 (PDF -> Raw Text & Inventory)

```powershell
# Incremental extraction (skips unchanged unique PDFs)
.\.venv\Scripts\python.exe scripts/extract_pdfs.py

# Reconcile inventory only
.\.venv\Scripts\python.exe scripts/generate_inventory.py
```

---

## Running Phase 2 (Raw Text -> Structured Scheme JSON)

### Run the Default Batch (`BATCH_SIZE = 30`)

From inside `data-pipeline/`:

```powershell
.\.venv\Scripts\python.exe scripts/run_extraction.py
```

By default, `run_extraction.py` selects **30** unique, successfully extracted documents using deterministic `stratified_even` sampling across `output/pdf_inventory.json`.

### Run Automated Tests

```powershell
.\.venv\Scripts\python.exe tests/test_extraction_pipeline.py
```

### Increasing `BATCH_SIZE` Later

Once you have reviewed `output/sample_schemes.json`, `output/needs_review.json`, and `output/extraction_report.json` and want to scale up:

```powershell
# Process 100 evenly-sampled unseen documents (excluding Phase 2.3's 30-doc validation set)
.\.venv\Scripts\python.exe scripts/run_extraction.py --batch-size 100 --strategy stratified_even --exclude-from output/phase2_3 --output-dir output/phase3_100

# Process the first 250 alphabetically (head strategy)
.\.venv\Scripts\python.exe scripts/run_extraction.py --batch-size 250 --strategy head

# Process ALL unique extracted documents (--batch-size 0)
.\.venv\Scripts\python.exe scripts/run_extraction.py --batch-size 0

# Target specific source PDFs by filename
.\.venv\Scripts\python.exe scripts/run_extraction.py --files mgy.pdf vetls.pdf akpsy copy.pdf
```

### Optional LLM Refinement (Disabled by Default)

Phase 2 runs **100% deterministically without any API key**. To optionally enable Gemini refinement for unstructured/complex clauses:

```powershell
$env:GEMINI_API_KEY="your-key-here"
.\.venv\Scripts\python.exe scripts/run_extraction.py --use-llm
```

Never hardcode API keys in source files or commit `.env` secrets.

---

## Validation & Output Routing Rules

Every record is validated by `scripts/validate_scheme.py` and preserves `sourceTraceability` (`originalPdfFilename`, `relativePath`, `sha256Hash`, `extractedTextFilePath`, `cleanedTextFilePath`, `extractionTimestamp`, `extractionStatus`, `cleaningAudit`, `originalSchemeText`):

1. **`output/sample_schemes.json`**: Validated `Scheme.model.js`-compatible records (`name`, `estimatedBenefit`, `category`, `eligibility`, `requiredDocuments`, `application`, `description`, `department`, `officialLinks`, `tags`, `featured`, `sourceVerification`). Always marked `sourceVerification.verificationStatus` as `"unverified"` or `"needs_review"` — never `"verified"`.
2. **`output/needs_review.json`**: Records missing required backend fields (such as explicit `officialLinks` absent from the PDF text, categories outside ClaimIt's 11 UI buckets, missing benefits/descriptions), semantic conflicts, or duplicate candidates — preserved transparently with `reviewReason` and `validationErrors`.
3. **`output/failed_records.json`**: Any files that could not be read or threw unexpected processing errors.
4. **`output/extraction_report.json`**: Batch metrics, field-level completeness counts, needs-review blocker breakdown, duration, and duplicate candidate list.
