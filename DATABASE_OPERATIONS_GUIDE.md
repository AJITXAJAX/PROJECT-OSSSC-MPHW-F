# OSSSC MPHW(F) Practice Portal — Database Operations Guide

This portal is strictly focused on **3 core student capabilities**:
1. **Student Performance Analytics** (`+1` Right / `−0.25` Wrong / `0` Unattempted)
2. **Untimed Error Lab** (zero countdown clock, zero auto-submit; fixes do **not** alter timed exam scores)
3. **Timed CBT Tests** (`60 seconds / question` default, reading dynamically from the 9 `QB_*` Google Sheet tabs)

---

## 1. Normalized Google Sheets Schema (5 Core Tabs + 9 `QB_*` Tabs)

### Core Tabs
| Tab Name | Columns | Purpose |
| --- | --- | --- |
| `STUDENTS` | `A:E` Roster (`Roll No`, `Student Name`, `Linked Emails`, `Status`, `Added On`) + `G:H` Config (`Key`, `Value`) | Canonical student roster (merges multiple emails per student) & portal config (`PORTAL_TITLE`, `DEFAULT_TIME_PER_Q_SEC = 60`, `TARGET_CUTOFF_PCT = 75`, `MARKS_RIGHT = 1`, `MARKS_WRONG = -0.25`, `ERROR_REATTEMPT_TIMED = FALSE`, `REQUIRE_ROSTER_AUTH = TRUE`). Changing `TARGET_CUTOFF_PCT` (1–100) dynamically moves the Performance target line and shifts bar colors (`>= cutoff` green, `cutoff-15` to `< cutoff` amber, below red). |
| `SYLLABUS-TRACKER` | `A:E` Canonical Hierarchy + `F:M` Stats | Single source of truth for the official syllabus plus auto-calculated bank counts, accuracy, net score %, and weakness priority |
| `ATTEMPT-LOG` | `A:AA` | Append-only timed CBT & migrated Google Form submission log (includes `Avg Sec / Q`, `Avg Sec (Correct)`, `Avg Sec (Wrong)`, `Overtime Qs (>60s)`, `Rushed Wrong (<15s)`) |
| `PERFORMANCE-SUMMARY` | `A:Y` | Pre-aggregated per-student KPIs, Subject/Unit Breakdown JSON (with pace quadrants), and timed-only speed metrics (excludes unmeasured historical Form rows) |
| `QUESTION-TIME-LOG` | `A:N` | Append-only per-question timing & `Pace Band` log (`Skipped`, `Rushed (<15s)`, `Fast (15–45s)`, `On Pace (46–60s)`, `Overtime (>60s)`) |
| `ERROR-REATTEMPT-LOG` | `A:N` | Append-only Error Lab retry history (`Timestamp`, `Reattempt ID` = `reattempt-01`, `reattempt-02`, ..., `Roll No`, `Student Name`, `Q_ID`, `Sheet Name`, `Subject`, `Unit`, `Source Section` = `UNSOLVED` / `SOLVED_REVISION`, `Selected Option`, `Correct Option`, `Result`, `Time Taken (sec)`, `Original Exam Time (sec)`). Zero merging—every retry is its own immutable row. Never alters timed CBT scores in `ATTEMPT-LOG` or `PERFORMANCE-SUMMARY`. |

### 9 Subject Question Bank Tabs (`QB_*`)
`QB_COMMUNITY_HEALTH`, `QB_HEALTH_PROMOTION`, `QB_PRIMARY_HEALTH_CARE`, `QB_CHILD_HEALTH`, `QB_MIDWIFERY`, `QB_HEALTH_CENTRE_MGMT`, `QB_PRACTICAL_SKILLS`, `QB_ARITHMETIC`, `QB_ENGLISH`.

- **Fixed Columns (`A:O`):** `Q_ID`, `Section`, `Subject`, `Unit`, `Content`, `Difficulty`, `Question`, `Option A`, `Option B`, `Option C`, `Option D`, `Correct Option`, `Solution`, `Source / Tag`, `Added Date`
- **Dynamic Student State (`P+`):** `RESP::<RollNo> (<Student Name>)`
  - Blank = Unattempted (prioritized first in timed CBT tests)
  - `<STATUS> | <SELECTED_OPT> | <TIME_SEC or UNTIMED> | <YYYY-MM-DD>` (`CORRECT`, `INCORRECT`, `FIXED`, `SKIPPED`)
  - Fixing an error in **Untimed Error Lab** marks it `FIXED` **while preserving its original measured `<TIME_SEC>s`** (only using `UNTIMED` for unmeasured historical Google Form rows).

---

## 2. How Adding New Questions Unlocks Timed `60s/Q` Tests

Whenever you add new rows to any `QB_*` tab (manually or via **OSSSC Portal Admin → 3. Import Questions JSON (Sidebar)**):
1. Each valid question with a `Correct Option` (`A`/`B`/`C`/`D`) is immediately part of the live database pool.
2. Students selecting **Unattempted First** or **Unattempted Only** in the **Tests** tab automatically receive those newly added questions first.
3. Default duration is strictly calculated as `questions.length × DEFAULT_TIME_PER_Q_SEC` (`60s/Q`).

---

## 3. Google Sheet Admin Menu (`OSSSC Portal Admin`)

1. **Initialize / Verify Database Schema & M3 Styling** — Creates/styles all 15 tabs with harmonized Android M3 Light tonal colors (`#D6E3FF` / `#001B3E` headers, `#FFFFFF` / `#F3F3FA` zebra rows, `#C4C6D0` borders, `#C6F0D5` / `#FFDCBC` / `#FFDAD6` / `#E7E8EE` semantic conditional formatting), Roboto typography, `36px` header / `26px` data rows, `CLIP` wrapping on `QB_*` long-text columns, frozen rows, hidden gridlines on summary tabs, and **clears all data-validation dropdowns**.
2. **Sync Student Columns & Auto-Generate Roll Nos** — Assigns `MPHW-XXXXX` Roll Nos, prunes stale `RESP::` columns when `ATTEMPT-LOG` is empty, and adds `RESP::*` columns across all 9 `QB_*` tabs for `ACTIVE` students.
3. **Import Questions JSON (Sidebar)** — Validates, deduplicates, and auto-routes new questions into the 9 `QB_*` tabs.
4. **One-Time Import from Historical Form Responses** — Non-destructively seeds `STUDENTS` (grouping multiple emails per canonical name), `ATTEMPT-LOG` (including `Subject`/`Unit`/`Content`), and historical `QB_*` cells.
5. **Rebuild Performance Summary & Syllabus Stats** — Aggregates `PERFORMANCE-SUMMARY` from `ATTEMPT-LOG` (both historical Form + new CBT), speed metrics from `QUESTION-TIME-LOG`, and recalculates crowd-calibrated `Difficulty` (`Easy`/`Medium`/`Hard`) across all 9 `QB_*` tabs.
6. **Import Historical MCQs & Errors from Google Forms (Batchable)** — Opens source Google Forms from `FORM-RESPONSES-DETAIL` via `FormApp.openById()` in safe `4.5 min` continuation batches to populate `QB_*` choices, keys, solutions, and student responses.
7. **Error Solutions Studio (Export / Import Sidebar)** — Minimal Android M3 2-tab sidebar (`Export` | `Attach`) with a live top KPI counter of **Pending Error Questions** missing detailed Odia solutions, zero dropdowns/filters, an automatic **20-question rolling quality cap (`EXPORT_BATCH_LIMIT = 20`)** per generation, and animated stateful buttons (`Generate Prompt + JSON`, `Copy Prompt + JSON`, `Attach Solutions`, `Clear`). Exports Odia-only (inline English keywords) prompts + JSON, and safely attaches Gemini's JSON back into **Column `M` (`Solution`)** only—automatically dropping those 20 from the pending queue so the next click serves the next 20.

---

## 4. Deployment Checklist

1. Open your Google Sheet → **Extensions → Apps Script**.
2. Replace backend files with `apps-script/Code.gs` and `apps-script/QAEnrichment.gs`.
3. Click **Deploy → Manage deployments → Edit → New version → Deploy**.
4. Reload the Google Sheet and run **OSSSC Portal Admin → 1. Initialize / Verify Database Schema & M3 Styling**.
5. Push the updated frontend files (`index.html`, `app.js`, `styles.css`, `m3-tokens.css`, `config.js`, `sw.js`, `DATABASE_OPERATIONS_GUIDE.md`) to GitHub Pages.

## 5. Past Test Analysis & Reattempt Flow (`getAttemptDetail`)

- Every submitted Timed CBT test is appended with a unique `attemptId` to `ATTEMPT-LOG` and its per-question durations/statuses to `QUESTION-TIME-LOG`.
- Calling `action=getAttemptDetail` with `{ rollNo, attemptId }` returns the attempt summary, full hydrated `QB_*` question objects (including Odia solutions from Column `M`), `canReattempt`, and `isLegacyForm`.
- Historical Google Form rows with no per-question rows in `QUESTION-TIME-LOG` return gracefully with `canReattempt: false, isLegacyForm: true`.
- Reattempting a past test creates a **new** `attemptId` row in `ATTEMPT-LOG` and `QUESTION-TIME-LOG`—never overwriting the original attempt.

## Optional Speed Boost: Enable Google Sheets API Advanced Service (10 Seconds)
To activate single-call `batchGet` / `batchUpdate` across all 9 `QB_*` sheets in `apps-script/Code.gs`:
1. Open the Google Sheet → **Extensions → Apps Script**.
2. In the left sidebar next to **Services**, click **`+`**.
3. Select **Google Sheets API** (v4) and click **Add**.
4. Save and re-deploy the Web App (`Deploy → Manage deployments → Edit → New version → Deploy`).

If the service is not enabled, `Code.gs` automatically falls back to batched `SpreadsheetApp` `getValues()` / `setValues()` calls with zero errors.
