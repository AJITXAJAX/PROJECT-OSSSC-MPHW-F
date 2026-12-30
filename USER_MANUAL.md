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

---

## Update (v30): Split Question Banks (`QBANK-2026` / `QBANK-2027`), `REVISION-NOTES` & Revision Lab

### 8 Essential Google Sheet Tabs
1. `PERFORMANCE` (`A:AD`) — Cumulative CBT/Form KPIs (`Total Q-Attempts`, `Excluded Abandoned CBTs`) + Unique Bank metrics (`Unique Bank Seen`, `Unique Bank Unattempted`, `Repeat Q-Attempts`, `Bank Total Qs`).
2. `STUDENTS` (`A:E` roster + `G:H` config including `TARGET_CUTOFF_PCT` and `REV_AVG_ONLY_POPULATED`).
3. `SYLLABUS-TRACKER` (`A:O`) — Official hierarchy + `Total Bank Qs`, difficulty counts, accuracy, weakness priority, plus `N:O` (`QBANK-2026 Qs`, `QBANK-2027 Qs`).
4. `ATTEMPT-LOG` (`A:AA`) — All test & `Revision Practice` sessions (`Source = "Revision Practice"` rows are excluded from competitive CBT rankings and timed speed metrics).
5. `QUESTION-LOG` (`A:R`) — Per-question event log (`CBT`, `ERROR_REATTEMPT`, `REVISION_PRACTICE`) with Column `R` = `Bank` (`QBANK-2026` / `QBANK-2027`).
6. `QBANK-2026` (`A:O` + `P+` `RESP::`) — Legacy ~4,807 deduplicated questions (read-only by default in Studio).
7. `QBANK-2027` (`A:O` + `P+` `RESP::`) — Active new-format bank (`<SUBJ>27-0001` IDs). Drives **Revision Lab** progress bars and untimed Content **Practice Problems**.
8. `REVISION-NOTES` (`A:J`) — Dynamic structured Markdown/Odia Content Notes (`Note_ID`, `Section`, `Subject`, `Unit`, `Content`, `Part`, `Title`, `Notes_Body` plain text `@`, `Status`, `Updated_At`).

### Canonical `New` vs. `Old` Pool Rule
- **`New` (`pool = "new"`):** Cell is **empty** OR starts with **`SKIPPED`**.
- **`Old` (`pool = "old"`):** Cell starts with **`CORRECT`**, **`INCORRECT`**, or **`FIXED`**.
- A `SKIPPED` response in a new CBT never overwrites an existing `CORRECT`, `INCORRECT`, or `FIXED` cell.

### Studio Sidebar (4 Tabs)
- **`Import Qs`:** Defaults to **`QBANK-2027`** with `27-` prefixed `Q_ID`s.
- **`Export` & `Attach`:** Scans/routes across both `QBANK-2026` and `QBANK-2027` via `sheetName` + `qId`.
- **`Notes`:** Upload/update `REVISION-NOTES` via **JSON Batch** mode (single object or array; auto-chunked at 45,000 chars per part, plain-text `@` protected).

---

## Update (v31): Unified Scoring Ledger & 3-Mode Class Leaderboard

### Unified Scoring Rule (All Channels)
- **1-Time Mastery Credit (`+1.0` once per unique `(Bank, Q_ID)`):** First correct answer anywhere (`Google Form`, `Timed CBT`, `Error Lab`, or `Revision Practice`) latches sticky `| E:1` in `RESP::<RollNo>` and earns **`+1.0`** permanently. Answering an already-earned question correctly again earns **`+0.0`**.
- **Unlimited Wrong Penalty (`−0.25` per wrong attempt):** Every `INCORRECT` / `ERROR_RETRY_WRONG` attempt anywhere deducts **`0.25`** marks (even on a previously earned question — `E:1` is preserved!).
- **Negative Marks Allowed:** No zero floor is applied to session deltas or lifetime `Net Marks` / `Net Score %`.
- **Speed Metrics Isolation:** `Timed Qs Count`, `Avg Sec / Q`, `Overtime Qs`, and `Rushed Wrong Qs` are calculated strictly from **Timed CBT** rows (`Log Type === "CBT"`).

### 3-Mode Class Leaderboard (`Marks` | `Accuracy` | `Speed`)
- **`Marks`**: Sorted by unified lifetime `Net Marks` (DESC), tie-break `Unique Earned`, `Accuracy %`, `Avg Pace`.
- **`Accuracy`**: Sorted by all-channel `Accuracy %` (DESC), tie-break `Total Attempted`, `Net Marks`.
- **`Speed`**: Sorted by timed CBT `Avg Sec / Q` (ASC); requires `>= MIN_TIMED_QS_FOR_SPEED_RANK` (config in `STUDENTS!G:H`, default `1`). Untimed students stay unranked (`—`) below the podium.

---

## Update (v32): Fresh-Only Marks + Universal XP + 9-Tab Schema + 4-Mode Leaderboard + Skill Lab

### 9 Essential Google Sheet Tabs
`PERFORMANCE` (`A:AA`), `STUDENTS` (`A:E` + `G:H` config incl. XP rates), `SYLLABUS-TRACKER` (`A:O`), `ATTEMPT-LOG` (`A:AA`), `QUESTION-LOG` (`A:R`), `QBANK-2026`, `QBANK-2027`, `REVISION-NOTES` (`A:J`), and **`SKILL-XP-LOG` (`A:J`)**.

### Fresh-Only Marks & Universal XP Model
- **Marks (`+1` / `−0.25`, negative allowed):** Earned/lost **only once** on a question's **fresh graded attempt** (latched as sticky `| F:C` or `| F:W` in `RESP::<RollNo>`). Reattempts in CBT, Error Lab retries, and Revision Lab Practice earn **`0` marks** (never deduct `−0.25`!).
- **Revision Lab Practice (`P:1`):** Advances `QBANK-2027` progress bars without latching `F:C`/`F:W` or affecting exam marks.
- **Universal XP (configurable in `STUDENTS!G:H`):**
  - `XP_QBANK_CORRECT = 10` | `XP_QBANK_INCORRECT = 2` | `XP_ERROR_FIXED_BONUS = 5`
  - `XP_SKILL_CORRECT = 5` | `XP_SKILL_WRONG = 1`
- **`SKILL-XP-LOG` (`A:J`):** Tracks Mental Math & English Mastery sprints (`recordSkillXp`, idempotent on `Session ID`). Never alters exam marks, Q-Bank attempts, accuracy, or timed pace.

### 4-Mode Class Leaderboard
`Marks` | `XP` | `Accuracy` | `Speed` — exact 8 columns: `Rank`, `Student`, `Attempts`, `Errors Fixed`, `Net Marks` (`<right>/<total> right • <wrong> wrong`), `XP`, `Avg Accuracy`, `Avg Pace`.

---

## Update (v33): Native M3 Skill Lab, `VOCAB-BANK`, New XP Table & 3-Item Admin Menu

### 3-Item `OSSSC Portal Admin` Menu
1. **`1. Question & Solution Studio`** (5 tabs: `Import` | `Export` | `Attach` | `Notes` | `Vocab`)
2. **`2. Sync Students & Rebuild Stats`** (recalculates `SKILL-XP-LOG` & `PERFORMANCE` XP with decimals/negatives)
3. **`3. Apply M3 Theme & Verify Schema`** (verifies all **10** tabs incl. `VOCAB-BANK`, auto-migrates XP defaults)

### Updated XP Table (`STUDENTS!G:H`)
- `XP_QBANK_CORRECT = 1` | `XP_QBANK_INCORRECT = -0.25` | `XP_QBANK_SKIPPED = 0`
- `XP_ERROR_FIXED_BONUS = 10` | `XP_SKILL_CORRECT = 1` | `XP_SKILL_WRONG = 0`
- Decimals (`.25`, `.5`, `.75`) and negative XP values are supported with no rounding or zero floor.

### `VOCAB-BANK` (`A:N`) & Native Skill Lab (`skill-lab.js`)
- `VOCAB-BANK` stores `Vocab_ID`, `Word`, `Phonetic`, `Odia_Pronunciation`, `English_Meaning`, `Odia_Meaning`, `Sentence_1..3`, `Synonyms`, `Antonyms`, `Word_Date`, `Status`, `Added_Date` (`C:L` plain text `@`).
- **Studio `Vocab` Tab:** JSON-only batch/single upsert + `Fetch Recent / Refresh` + live `Vocab: <N>` pill.
- **Native Skill Lab (Zero Iframes):** Always-visible sticky `← Back` button on every sub-screen, portal M3 Light/Dark themes, **Skill Math** (`1/2/3-Digit`, all 10 ops incl. `Tables 1–20`, Math Notes & HSC Formulas), and **Skill English** (strictly `VOCAB-BANK` driven: Today's 5 Words, searchable word browser, 6 drills incl. `Odia Pronunciation → Spelling`, HSC Grammar Notes).

---

## Update (v34): Untimed Skill Lab (Forward Stopwatch) & Score Trend Line Graphs

- **Zero Countdown Time Limits:** Both **Skill Math** and **Skill English** use a forward-counting stopwatch (`Elapsed 00:00`) with zero auto-submit and a `Finish & Save` button (0-attempt finishes return cleanly without logging empty rows).
- **`SKILL-XP-LOG` (`A:K`):** Appended Column `K` = **`Elapsed_Sec`**. New live endpoint **`getSkillHistory`** returns chronological `mathSessions` and `englishSessions`.
- **Progress Line Graphs:** Both Skill Math and Skill English feature interactive, offline-safe SVG line graphs with operation/drill filter chips, `Score (Solved)` | `Accuracy %` toggle, summary KPIs (`Sessions`, `Total Solved`, `Best Score`, `Avg Acc`), inline tap/hover readout bar, and collapsible Recent Sessions (latest 5).


---

## Appearance & Sound Controls (`v36`)

- **Pastel Theme Picker (Top App Bar → Palette icon):** Switch between **Light / Dark** mode and **6 pastel themes** (*Ocean Blue*, *Matcha Sage*, *Lavender Mist*, *Peach Blossom*, *Mint Sky*, *Butter Honey*). Selection is saved in `localStorage` (`ossscDarkMode`, `ossscColorPalette`) with zero flash on reload.
- **Sound Toggle (Top App Bar → Speaker icon):** Enables or mutes gentle synthesized Web Audio study chimes (`tap`, `correct`, `wrong`, `fanfare`, `unlock`, `theme`, `start`). Defaults to **ON** and persists in `localStorage` (`ossscSoundEnabled`).
- **Revision Notes & Glossary:** Markdown bold markers (`**Term:**`) are stripped cleanly into color-cycled `.glossary-term` pills, `### Case Study` blocks render as distinct pastel sub-cards, and tables use portal `.m3-table` styling.


---

## Studio Tabs, Vocab Schema & Podcasts (`v41`)

- **Studio Sidebar (`3×2` M3 Pill Grid):** Row 1: **`Question`** | **`Error`** | **`Solution`**. Row 2: **`Notes`** | **`Vocab`** | **`Podcast`**.
- **`VOCAB-BANK` (Phonetics Removed):** Now `A:M` (`Vocab_ID | Word | Odia_Pronunciation | English_Meaning | Odia_Meaning | Sentence_1 | Sentence_2 | Sentence_3 | Synonyms | Antonyms | Word_Date | Status | Added_Date`). Running **Apply M3 Theme & Verify Schema** deletes any legacy `Phonetic` column non-destructively while keeping all word rows intact.
- **Skill English Voice Selector:** Persistent **Female Voice** (default) / **Male Voice** toggle (`ossscVocabVoiceGender`) with `en-IN` priority and natural pitch fallback.
- **`PODCASTS` Sheet (`A:J`) & Drive Folder (`OSSSC-PORTAL-PODCASTS`):** Upload audio files (≤15 MB) directly from the Studio **Podcast** tab or paste a Google Drive / direct audio URL. Students listen in **Skill Lab → Podcasts** with seek, `±10s`, speed toggle (`0.75x`–`1.5x`), resume timestamps, and lock-screen Media Session controls.
- **Deployment Reminder:** After updating `apps-script/Code.gs` and `apps-script/Studio.gs`, deploy a **New version** of the Web App and run **OSSSC Portal Admin → Apply M3 Theme & Verify Schema** once to create `PODCASTS` and strip any legacy `Phonetic` column.


---

## Simplified Podcast Workflow (`v42`)

- **`PODCASTS` Sheet (`A:F`):** `Podcast_ID | Title | Audio_File_ID | Audio_URL | Date_Added | Status`. Running **Apply M3 Theme & Verify Schema** safely removes legacy `Category`, `Language`, `Description`, and `Duration` columns while keeping existing rows intact.
- **Studio → `Podcast` Tab:** Only **2 fields** (**`Podcast Title *`** + **`Google Drive File Link *`**) and **`Add Podcast`** / **`Clear`**. Drive file ID is extracted automatically and shared as view-only when permitted.
- **Portal → `Skill Lab → Podcasts`:** Minimalist color-coded vertical list (**New/Pending** in soft primary tint vs. **Listened ✓** in soft success tint) with docked inline player (`Play/Pause`, `−10s`/`+10s`, seek bar, `1x/1.25x/1.5x`). Per-student progress saves locally (`ossscPodcastState_v2_<ROLLNO>`).
