# OSSSC MPHW(F) CBT Portal v3.6 — Teacher User Manual & Database Guide

## Section A — Portal Overview & Daily Workflow
- **Architecture:** The Student Portal (`index.html`) and Teacher Command Center (`admin.html`) are static GitHub Pages apps communicating directly with your Google Sheet (`OSSSC-MPHWF-STUDENT-RESULTS`) through your Google Apps Script Web App URL in `config.js`.
- **Unified Score Rule:** Every question across all tests is scored on one single ground:
  - **Correct Answer:** `+1.0` point
  - **Wrong Answer:** `−0.25` point
  - **Skipped:** `0` points
  - `Total Score = max(0, (Correct × 1) − (Wrong × 0.25))`
- **Single Unified Leaderboard:** All students are ranked on one board strictly by **Total Score**, with tie-breakers: higher **Accuracy %**, then higher **Total Attempted**.
- **Student Workflow:**
  1. **Tests:** Take timed CBT exams (default `60s` per question). Results auto-sync to `QA-BANK` & `TEST-SUBMISSIONS`.
  2. **Q/A Vault & Error Lab:** Browse all attempted questions (paginated 50 per page). Launch **Reattempt Incorrect (Untimed)** for instant 2-chance guided practice with Prev/Next/Jump navigation.
  3. **Analytics:** Track `Total Score`, `Total Attempted`, `Correct`, `Incorrect`, `Error Corrected`, `Accuracy %`, subject strength bars, and syllabus mastery.
  4. **Skill Gym:** Daily HSC Arithmetic speed sprints and English vocabulary drills (awarding Skill Points).
  5. **Ranks:** View the unified 3-tier Podium and class ranking list.

---

## Section B — Teacher Command Center Tab-by-Tab Guide
1. **Tab 1 — Master Tracker & Student Inspector:**
   - Displays batch KPIs (`Active Tests`, `Students`, `Q/A Bank Rows`, `Batch Accuracy`, `Errors Corrected`, `Avg Score`).
   - Click any student row to open the slide-over **Student Inspector** showing weakest sub-contents and recent submissions.
   - Click **Rebuild Trackers** after any manual sheet edits; use **Export CSV** for offline records.
2. **Tab 2 — Syllabus Gap Radar:**
   - Filter by batch or individual student to see accuracy & priority (`HIGH`, `MEDIUM`, `STRONG`, `UNPRACTICED`) per sub-content.
   - Click **Copy Prompt** to copy a ready-to-use 25-Q test prompt for Gemini / `osssc-mphwf` skill.
3. **Tab 3 — Test Manager:**
   - Paste or upload `OSSSC_MPHWF_QUIZ_V1` JSON, set optional **Cutoff Marks**, click **Validate**, then **Publish to Portal**.
   - **Retire vs. Hard Delete:** Always prefer **Retire** to hide a test from students while preserving all historical `QA-BANK` and tracker data. Use **Delete** only for mistaken/draft tests.
4. **Tab 4 — Roster & Portal Settings:**
   - Add students (leave Roll No blank to auto-generate an unpredictable `MPHW-XXXXX` code) or remove inactive accounts.
   - Manage `Institute Name`, `Target Exam Date`, `Pinned Announcement`, `Error Recovery Score`, and **Require Roster Auth (Strict)**.
5. **Tab 5 — User Manual:**
   - Quick-access built-in reference guide right inside the dashboard.

### Native Google Sheets Q/A Enrichment Studio (Fastest!)
To keep the web portal fast, enrich questions directly inside Google Sheets:
1. Open `OSSSC-MPHWF-STUDENT-RESULTS` → **`OSSSC Portal → Q/A Enrichment Studio`**.
2. Choose **Needs Solution OR Sub-Content Mapping (Recommended)** and batch size (`50` default, up to `100`).
3. Click **Export Batch** → **Copy w/ Prompt** → paste into Gemini.
4. Paste Gemini's JSON response back into **Import Enriched JSON** and click **Apply Updates**.
   - Keep **Rebuild Trackers after import** *unchecked* during multi-round enrichment (~2s per round).
   - Click **Rebuild Trackers** once when you finish all rounds.

---

## Section C — Result Database (`OSSSC-MPHWF-STUDENT-RESULTS`) Reference Map

### Active v3.0 Core Tabs
| Tab Name | Purpose | Key Columns |
| --- | --- | --- |
| `QA-BANK` | Master question-by-question attempt log (A–V) | `Subject`, `Chapter/Unit`, `Content`, `Source / Test Name`, `Date`, `Difficulty`, `Time`, `Q.No`, `Question`, `Options`, `Correct Answer`, `Solution`, `Student ID`, `Student Name`, `Student Answer`, `Reattempt`, `Row Key`, `Status`, `Source Type`, `Test ID`, `Solution Status`, `Mapping Status` |
| `MASTER-TRACKER` | Pre-aggregated per-student KPIs & Total Score | `Student ID`, `Name`, `Batch`, `Total Attempted`, `Correct`, `Incorrect`, `Skipped`, `Error Corrected`, `Accuracy %`, `Net Quiz Marks`, `Quiz Score`, `Error Recovery Score`, `Speed Math Score`, `Speed English Score`, `Total Score`, `Last Active At` |
| `SYLLABUS-TRACKER` | Sub-content mastery & gap radar | `Subject`, `Chapter/Unit`, `Content`, `Unique Qs Banked`, `Batch Attempted`, `Correct`, `Incorrect`, `Error Corrected`, `Accuracy %`, `Priority`, `Student Breakdown JSON` |
| `TEST-BANK` | Published CBT quizzes (chunked JSON) | `Test ID`, `Test Title`, `Mode`, `Total Qs`, `Duration`, `Negative Marking`, `Status`, `Published At`, `Sections Summary`, `JSON_Part1..4`, `Allow Reattempt`, `Cutoff Marks` |
| `TEST-SUBMISSIONS` | Summary row per submitted test | `Timestamp`, `Student ID`, `Student Name`, `Test ID`, `Test Title`, `Mode`, `Total Qs`, `Attempted`, `Correct`, `Wrong`, `Skipped`, `Gross`, `Neg`, `Net Score`, `Score Earned`, `Accuracy %`, `Time (s)`, `Cutoff`, `Source`, `Attempt ID` |
| `STUDENTS` | Authorized student roster | `Roll No`, `Student Name`, `Batch`, `Status`, `Linked Emails`, `Added On` |
| `SKILL-GYM-LOGS` | Speed Math & English drill history | `Timestamp`, `Student ID`, `Name`, `Module`, `Category`, `Attempted`, `Correct`, `Wrong`, `Accuracy %`, `Duration (s)`, `Points Earned` |
| `PORTAL-SETTINGS` | Global portal config key-value pairs | `Key`, `Value` (`REQUIRE_ROSTER_AUTH`, `ANNOUNCEMENT`, `EXAM_DATE`, `INSTITUTE_NAME`, `ERROR_RECOVERY_XP`, `SPEED_XP_PER_10_CORRECT`) |

### Legacy v2.0 Archive Tabs (Keep as Backup — Do Not Edit)
- `STUDENT-RESULTS`, `ERROR-BANK`, `LEGACY-UNIT-COUNTS`, `QUESTION-ANALYTICS`, `WEAK-UNITS-SUMMARY`, `SYLLABUS-PROGRESS`.

### Safety Rules (Do / Don't Edit Manually)
- **DO** click **`OSSSC Portal Setup → Rebuild Master & Syllabus Trackers`** after any manual cell edit in `QA-BANK` or `STUDENTS`.
- **DO NOT** rename Row 1 column headers in any active tab.
- **DO NOT** manually delete `Row Key` (Col Q) in `QA-BANK` — it prevents duplicate rows during re-syncs.
- To reset a student's corrected error for testing, use **`OSSSC Portal Setup → Reset Error Corrections (Testing)`**.

---

## Section D — Troubleshooting & Maintenance
- **Apps Script changes aren't live:** Open Extensions → Apps Script → **Deploy → Manage deployments → Edit → Version: `New version` → Deploy** (keeps the same `/exec` URL).
- **Portal shows stale UI:** Hard-refresh (`Ctrl + Shift + R`) — the Service Worker (`osssc-cbt-v16`) uses Network-First so updates load immediately when online.
- **Duplicate legacy rows in `TEST-SUBMISSIONS`:** Run **`OSSSC Portal Setup → Deduplicate TEST-SUBMISSIONS`** to keep the accurate `LEGACY_FORM` row and automatically rebuild trackers.
