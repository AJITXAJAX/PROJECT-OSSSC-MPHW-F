# OSSSC MPHW(F) CBT Portal v4.0 — Database Operations Guide

In **v4.0**, the web-based Teacher Portal (`admin.html` / `admin.js`) has been **completely removed** for security and simplicity. All administration now happens directly inside your Google Sheet (`OSSSC-MPHWF-STUDENT-RESULTS`) via the **`OSSSC Database Admin`** menu.

---

## 1. V4 Normalized Database Layout (4 Core Tabs + 9 `QB_*` Subject Tabs)

### A. Four Core Tabs
| Tab Name | Columns | Purpose |
| --- | --- | --- |
| `STUDENTS` | `A:F` Roster (`Roll No`, `Student Name`, `Batch`, `Status`, `Linked Emails`, `Added On`) + `H:I` Config (`Key`, `Value`) | Student authentication roster & compact portal config (`INSTITUTE_NAME`, `EXAM_DATE`, `ANNOUNCEMENT`, `REQUIRE_ROSTER_AUTH`, `DEFAULT_TIME_PER_Q_SEC`, `MARKS_CORRECT`, `MARKS_WRONG`, `ERROR_RECOVERY_SCORE`, `SPEED_SCORE_PER_10_CORRECT`) |
| `MASTER-TRACKER` | `A:Q` | Pre-aggregated per-student KPIs, unified `Total Score`, `Bank Coverage %`, and `Subject Accuracy JSON` |
| `STUDENT-SCOREBOARD` | `A:K` Rankings + `M:Y` CBT History Log | Unified Leaderboard (with `Masked ID`) and chronological submitted CBT attempts |
| `SYLLABUS-TRACKER` | `A:O` | Complete syllabus mastery & gap radar (`Section`, `Subject`, `Unit`, `Content`, difficulty counts, accuracy, weakness priority) |

### B. Nine Dedicated Subject Question Bank Tabs (`QB_*`)
| Tab Name | Official Section | Subject Name |
| --- | --- | --- |
| `QB_COMMUNITY_HEALTH` | `ANM Syllabus Theory` | `Community Health Nursing` |
| `QB_HEALTH_PROMOTION` | `ANM Syllabus Theory` | `Health Promotion` |
| `QB_PRIMARY_HEALTH_CARE` | `ANM Syllabus Theory` | `Primary Health Care Nursing` |
| `QB_CHILD_HEALTH` | `ANM Syllabus Theory` | `Child Health Nursing` |
| `QB_MIDWIFERY` | `ANM Syllabus Theory` | `Midwifery` |
| `QB_HEALTH_CENTRE_MGMT` | `ANM Syllabus Theory` | `Health Centre Management` |
| `QB_PRACTICAL_SKILLS` | `Practical Skills` | `Practical Skills` |
| `QB_ARITHMETIC` | `Arithmetic (HSC Standard)` | `Arithmetic (HSC Standard)` |
| `QB_ENGLISH` | `English (HSC Standard)` | `English (HSC Standard)` |

- **Fixed Question Metadata (`A:N`):** `Q_ID`, `Section`, `Subject`, `Unit`, `Content`, `Difficulty`, `Question`, `Option A`, `Option B`, `Option C`, `Option D`, `Correct Option`, `Solution`, `Source / Tag`.
- **Dynamic Student Response Columns (`O+`):** One column per `ACTIVE` student (`RESP::MPHW-XXXXX (Student Name)`).
  - Blank = **Unattempted**
  - Attempted = `<STATUS> | <SELECTED_OPT> | <TIME_SEC>s | <YYYY-MM-DD>` (e.g., `CORRECT | B | 34s | 2026-12-27`, `INCORRECT | A | 52s | 2026-12-27`, `FIXED | B | 52s | 2026-12-27`, `SKIPPED | - | 14s | 2026-12-27`).
  - Auto-colored via conditional formatting (Mint = `CORRECT`, Sky = `FIXED`, Rose = `INCORRECT`, Gray = `SKIPPED`).

---

## 2. Custom Menu: `OSSSC Database Admin`

1. **Initialize / Verify V4 Database Schema** — Creates/validates all 4 core tabs and 9 `QB_*` subject tabs with frozen headers, data validation dropdowns, widths, and conditional formatting.
2. **Migrate Legacy QA-BANK → Subject QB_* Sheets** — Safe, non-destructive migration that deduplicates questions into unique `Q_ID` rows, routes them to their matching `QB_*` tab, splits options & keys cleanly, and merges every student's historical responses inline. Optionally renames `QA-BANK` to `_ARCHIVE_QA-BANK` (never deletes).
3. **Sync Student Columns & Auto-Generate Roll Nos** — Fills blank `Roll No` cells in `STUDENTS` with unpredictable `MPHW-XXXXX` codes (excluding `0, O, 1, I, L`) and ensures every `ACTIVE` student has a response column on all 9 `QB_*` tabs.
4. **Import Questions JSON (Sidebar)** — Paste `OSSSC_MPHWF_QUIZ_V1` JSON or a flat question array to validate, skip duplicates, and auto-route new questions into their matching `QB_*` tab.
5. **Q/A Enrichment Studio (Sidebar)** — Scans all 9 `QB_*` sheets for missing `Solution` or `Content` mapping, exports pending batches with a Gemini prompt, and writes enriched updates directly back by `sheetName` + `Q_ID`.
6. **Rebuild Master Tracker, Scoreboard & Syllabus Tracker** — Recalculates all 3 summary tabs in fast batch operations.
7. **Reset Student Error Fixes / Clear Test Responses** — Prompted maintenance dialog to reset `FIXED` cells back to `INCORRECT` (or clear a student's test responses).

---

## 3. Security Guarantees (v4.0)
- **No Web Admin Surface:** All web-exposed teacher admin actions (`adminOverview`, `publishTest`, `deleteTest`, `manageStudents`, etc.) are permanently removed from `StudentResults_Code.gs` and return an error if invoked.
- **Masked Leaderboard:** `getLeaderboard` NEVER returns raw classmate Roll Numbers — only `maskedId` (e.g., `MPHW-•••W2`) and `isCurrentUser: true/false`. Leaderboard search filters strictly by `studentName`.

---

## 4. One-Time V4 Deployment Checklist
1. Open `OSSSC-MPHWF-STUDENT-RESULTS` → **Extensions → Apps Script**.
2. Replace `StudentResults_Code.gs`, `LegacyMigration.gs`, and `QAEnrichment.gs` with the v4.0 files from `osssc-cbt-portal/apps-script/`.
3. Save and click **Deploy → Manage deployments → Edit → Version: New version → Deploy** (keeps your existing `/exec` URL in `config.js`).
4. Reload the Google Sheet and run:
   - **OSSSC Database Admin → 1. Initialize / Verify V4 Database Schema**
   - **OSSSC Database Admin → 2. Migrate Legacy QA-BANK → Subject QB_* Sheets** (one-time)
5. Commit and push the frontend changes (`index.html`, `app.js`, `styles.css`, `sw.js`, `DATABASE_OPERATIONS_GUIDE.md`, and deletion of `admin.html` / `admin.js`) to GitHub Pages.
