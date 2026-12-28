# OSSSC MPHW(F) Practice Portal — User & Admin Manual

## 1. The 6 Essential Google Sheet Tabs

| Order | Tab Name | Purpose | Edit Rule |
| :---: | :--- | :--- | :--- |
| 1 | **`PERFORMANCE`** | Per-student KPIs (`Net Marks`, `Net Score %`, `Accuracy %`, `Bank Coverage %`), Subject/Unit JSON, and timed-only solving speed metrics. | **Auto-managed** (do not edit manually). |
| 2 | **`STUDENTS`** | `A:E` Canonical Student Roster (`Roll No`, `Student Name`, `Linked Emails`, `Status`, `Added On`) + `G:H` Portal Config (`PORTAL_TITLE`, `DEFAULT_TIME_PER_Q_SEC = 60`, `TARGET_CUTOFF_PCT = 75`, `MARKS_RIGHT = 1`, `MARKS_WRONG = -0.25`). | **Manual edit** allowed for roster & config. |
| 3 | **`SYLLABUS-TRACKER`** | `A:E` Official INC ANM + HSC syllabus hierarchy + `F:M` auto-calculated bank counts, difficulty breakdown, accuracy %, and weakness priority. | Edit `A:E` only; `F:M` is **auto-managed**. |
| 4 | **`ATTEMPT-LOG`** | Append-only log (`A:AA`) of every Timed CBT and migrated Google Form test submission. | **Auto-managed** (never edit). |
| 5 | **`QUESTION-LOG`** | Unified append-only per-question event log (`A:Q`) combining Timed CBT timing rows (`Log Type = CBT`) and Error Lab retries (`Log Type = ERROR_REATTEMPT`). | **Auto-managed** (never edit). |
| 6 | **`QUESTION-BANK`** | Single unified question bank (`A:O` fixed metadata + `P+` dynamic `RESP::<RollNo>` cells). Column `M` stores Odia-only solutions in plain-text (`@`) format with `##` headers. | Add/enrich via **Studio** sidebar. |

---

## 2. The 4 `OSSSC Portal Admin` Menu Buttons

1. **Question & Solution Studio** — Opens the unified 3-tab Android M3 sidebar:
   - **`Import Qs`**: Paste a JSON array of new MCQs to validate, deduplicate, auto-route `Section`/`Subject`/`Q_ID`, and append into `QUESTION-BANK` with plain-text (`@`) protection.
   - **`Export Pending`**: Exports up to **20** unsolved/fixed error questions missing structured Odia solutions (`STUDIO_EXPORT_LIMIT = 20`) with the bundled Gemini prompt.
   - **`Attach Solutions`**: Paste Gemini's returned JSON array to safely update **Column `M` (`Solution`)** only and refresh the live pending counter.
2. **Sync Students & Rebuild Stats** — Assigns `MPHW-XXXXX` Roll Nos to new students, adds missing `RESP::` columns on `QUESTION-BANK`, rebuilds `PERFORMANCE` and `SYLLABUS-TRACKER`, and recalibrates crowd-based `Difficulty`.
3. **Apply M3 Theme & Verify Schema** — Verifies all 6 tabs, auto-repairs any `#ERROR!` solution cells in Column `M`, clears legacy data validations, and applies the unified Android M3 tonal theme (`Roboto`, `38px` headers, `28px` rows, semantic conditional formatting).
4. **Consolidate & Clean Legacy Tabs** — One-time safe migration tool that:
   1. Creates a full Drive backup (`BACKUP_PROJECT-OSSSC-MPHWF_<timestamp>`) first.
   2. Merges all 9 `QB_*` tabs → `QUESTION-BANK`.
   3. Merges `QUESTION-TIME-LOG` + `ERROR-REATTEMPT-LOG` → `QUESTION-LOG`.
   4. Renames `PERFORMANCE-SUMMARY` → `PERFORMANCE`.
   5. Deletes legacy/redundant tabs & clears obsolete clock triggers.

---

## 3. Daily Admin SOPs

### Adding a New Student
1. Open **`STUDENTS`**, add a row with `Student Name`, `Linked Emails` (comma-separated), and `Status = ACTIVE` (leave `Roll No` blank).
2. Run **OSSSC Portal Admin → 2. Sync Students & Rebuild Stats**.

### Importing New MCQs
1. Open **OSSSC Portal Admin → 1. Question & Solution Studio → Import Qs**.
2. Paste your JSON array and click **Import to Bank**. New questions appear immediately in student Timed CBT tests.

### Adding Odia Solutions for Error Questions
1. Open **OSSSC Portal Admin → 1. Question & Solution Studio → Export Pending**.
2. Click **Generate Prompt + JSON** (up to 20 pending error questions), then **Copy Prompt + JSON**.
3. Paste into Gemini, copy its returned JSON array, switch to **Attach Solutions**, paste, and click **Attach Solutions**.

### Deploying Apps Script Updates
1. Open **Extensions → Apps Script**.
2. Replace `Code.gs` and `Studio.gs` (remove old `QAEnrichment.gs` if still present in the Apps Script editor).
3. Click **Deploy → Manage deployments → Edit → New version → Deploy**.
4. Reload the Google Sheet. On first consolidation, run **4. Consolidate & Clean Legacy Tabs** once.
