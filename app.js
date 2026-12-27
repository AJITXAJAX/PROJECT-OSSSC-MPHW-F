/* OSSSC MPHW(F) Practice Portal — Streamlined Student App
 * Strictly serves 3 capabilities:
 *  1. Student Performance Analytics (+1 Right / -0.25 Wrong / 0 Unattempted)
 *  2. Untimed Error Reattempt (ZERO countdown clock, ZERO auto-submit)
 *  3. Timed CBT Test Engine (default 60s / question from config)
 */
(() => {
  const CFG = window.PORTAL_CONFIG || {};
  const WEB_APP_URL = String(CFG.WEB_APP_URL || "").trim();
  const LETTERS = ["A", "B", "C", "D"];

  const STORAGE = {
    theme: "ossscDarkMode",
    student: "ossscStudentV5",
    syllabusCache: "ossscSyllabusCacheV5",
    pendingQueue: "ossscPendingSyncV5"
  };

  const ICON_MOON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const ICON_SUN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

  const el = (id) => document.getElementById(id);

  // Runtime config (overridden by bootstrap from STUDENTS G:H)
  let runtimeCfg = {
    DEFAULT_TIME_PER_Q_SEC: Number(CFG.DEFAULT_TIME_PER_Q_SEC) || 60,
    MARKS_RIGHT: Number(CFG.MARKS_RIGHT) || 1,
    MARKS_WRONG: Math.abs(Number(CFG.MARKS_WRONG) || 0.25),
    REQUIRE_ROSTER_AUTH: true
  };

  let currentStudent = null; // { rollNo, name }
  let activeTab = "tests";
  let catalog = { totals: { total: 0, unattempted: 0, incorrect: 0, fixed: 0 }, blueprint: { "ANM Syllabus Theory": 60, "Practical Skills": 25, "Arithmetic (HSC Standard)": 10, "English (HSC Standard)": 5 }, sections: [] };
  let syllabusTree = [];

  // Launcher State
  let launcherMode = "content_wise";
  let launcherSection = "ANM Syllabus Theory";
  let launcherCount = 25;
  let launcherPool = "unattempted_first";
  let launcherDiff = "all";

  // Error Lab State (Forward-counting stopwatch, NO time limit, NO auto-submit)
  let errStatusFilter = "INCORRECT";
  let errItems = [];
  let untimedQueue = [];
  let untimedIdx = 0;
  let errSearchTimer = null;
  let errQStartEpochMs = 0;
  let errTimerInterval = null;
  let errElapsedStoppedSec = 0;

  // Leaderboard (Ranks) State
  let lbRows = [];
  let lbSortKey = "netMarks";

  const SECTION_FIXED_COUNTS = {
    "ANM Syllabus Theory": 60,
    "Practical Skills": 25,
    "Arithmetic (HSC Standard)": 10,
    "English (HSC Standard)": 5
  };

  // Timed CBT State
  let activeQuiz = null;
  let cbtResponses = [];
  let cbtMarked = [];
  let cbtVisited = [];
  let cbtVisits = [];
  let cbtFirstSelectMs = [];
  let cbtTimeMs = [];
  let cbtIdx = 0;
  let cbtRemainingSec = 0;
  let cbtTotalSec = 0;
  let cbtEndEpochMs = 0;
  let cbtPerQSec = 60;
  let cbtQStart = 0;
  let cbtPaused = false;
  let cbtTimer = null;
  let cbtSubmitted = false;
  let lastMissedQuestions = [];
  let lastScorecardPayload = [];
  let resReviewFilter = "all";
  let resSortSlowest = false;
  let paletteCollapsedDesktop = false;

  function paceBadgeMeta(sec, status) {
    if (String(status || "").toUpperCase() === "SKIPPED") return { label: "Skipped", cls: "" };
    const t = Number(sec) || 0;
    if (t <= 0) return { label: "Untimed", cls: "" };
    if (t < 15) return { label: "Rushed", cls: "warning" };
    if (t <= 45) return { label: "Fast", cls: "success" };
    if (t <= cbtPerQSec) return { label: "On Pace", cls: "primary" };
    return { label: "Overtime", cls: "error" };
  }

  function quadrantBadgeCls(q) {
    if (q === "Fast & Accurate") return "success";
    if (q === "Slow & Accurate") return "warning";
    if (q === "Rushed Errors" || q === "Slow & Struggling") return "error";
    return "";
  }

  /* ---------- Helpers ---------- */
  function readJson(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (_) { return fb; } }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function removeKey(k) { try { localStorage.removeItem(k); } catch (_) {} }
  function esc(s) { const d = document.createElement("div"); d.textContent = String(s ?? ""); return d.innerHTML; }
  function fmtNum(n) { const x = Number(n) || 0; return Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/\.?0+$/, ""); }
  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }
  function genId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8));
  }

  let snackTimer = null;
  function showSnackbar(msg) {
    const sb = el("snackbar");
    if (!sb) return;
    sb.textContent = msg;
    sb.classList.add("show");
    if (snackTimer) clearTimeout(snackTimer);
    snackTimer = setTimeout(() => sb.classList.remove("show"), 3200);
  }

  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem(STORAGE.theme, isDark ? "1" : "0"); } catch (_) {}
    const btn = el("themeToggleBtn");
    if (btn) btn.innerHTML = isDark ? ICON_SUN : ICON_MOON;
  }

  function showScreen(id) {
    ["homeScreen", "examScreen", "resultScreen"].forEach((sid) => {
      const node = el(sid);
      if (node) node.classList.toggle("active", sid === id);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".m3-nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === "tab-" + tab));
    if (tab === "errors") loadErrorLab();
    if (tab === "performance") loadPerformance();
    if (tab === "ranks") loadLeaderboard();
  }

  /* ---------- API & Offline Sync Queue ---------- */
  async function apiGet(params) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL is not configured.");
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`${WEB_APP_URL}?${qs}`, { redirect: "follow" });
    const data = await res.json();
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || "Request failed");
    return data;
  }

  async function apiPost(payload) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL is not configured.");
    const res = await fetch(WEB_APP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow",
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || "Sync failed");
    return data;
  }

  function getQueue() { const q = readJson(STORAGE.pendingQueue, []); return Array.isArray(q) ? q : []; }
  function saveQueue(q) { writeJson(STORAGE.pendingQueue, q); renderPendingBanner(); }
  function enqueue(item) {
    const q = getQueue();
    const id = item.attemptId || item.queueId;
    if (!q.some((x) => (x.attemptId || x.queueId) === id)) { q.push(item); saveQueue(q); }
  }
  function dequeue(id) { saveQueue(getQueue().filter((x) => (x.attemptId || x.queueId) !== id)); }

  function renderPendingBanner() {
    const q = getQueue();
    const b = el("pendingSyncBanner");
    if (!b) return;
    if (q.length > 0) {
      el("pendingSyncText").textContent = `${q.length} offline item${q.length === 1 ? "" : "s"} waiting to sync.`;
      b.classList.add("show");
    } else {
      b.classList.remove("show");
    }
  }

  async function flushPendingQueue() {
    if (!WEB_APP_URL || !navigator.onLine) return;
    const q = getQueue();
    for (const item of [...q]) {
      try {
        await apiPost(item);
        dequeue(item.attemptId || item.queueId);
      } catch (_) {}
    }
  }

  /* ---------- Profile ---------- */
  function updateProfileUI() {
    const chip = el("studentProfileChip");
    if (!chip) return;
    chip.textContent = currentStudent ? (currentStudent.name || currentStudent.rollNo) : "Sign In";
    if (el("signOutBtn")) el("signOutBtn").style.display = currentStudent ? "inline-flex" : "none";
  }

  function openSignInDialog(msg) {
    const err = el("signInError");
    err.textContent = msg || "";
    err.classList.toggle("show", Boolean(msg));
    el("signInIdentifier").value = currentStudent ? currentStudent.rollNo : "";
    el("signInDialog").classList.add("show");
  }

  /* ---------- Bootstrap & Catalog ---------- */
  async function loadBootstrap() {
    // Load cached syllabus tree immediately for instant render
    const cachedSyl = readJson(STORAGE.syllabusCache, null);
    if (Array.isArray(cachedSyl)) syllabusTree = cachedSyl;

    try {
      const data = await apiGet({ action: "bootstrap" });
      if (data.config) {
        runtimeCfg = {
          DEFAULT_TIME_PER_Q_SEC: Number(data.config.DEFAULT_TIME_PER_Q_SEC) || 60,
          MARKS_RIGHT: Math.abs(Number(data.config.MARKS_RIGHT)) || 1,
          MARKS_WRONG: Math.abs(Number(data.config.MARKS_WRONG)) || 0.25,
          REQUIRE_ROSTER_AUTH: data.config.REQUIRE_ROSTER_AUTH !== false
        };
        if (data.config.PORTAL_TITLE && el("portalTitle")) el("portalTitle").textContent = data.config.PORTAL_TITLE;
      }
      if (data.blueprint) catalog.blueprint = data.blueprint;
      if (Array.isArray(data.syllabusTree)) {
        syllabusTree = data.syllabusTree;
        writeJson(STORAGE.syllabusCache, syllabusTree);
      }
      if (data.totals) catalog.totals = data.totals;
      if (Array.isArray(data.sections)) catalog.sections = data.sections;
    } catch (_) {
      showSnackbar("Offline mode: using cached syllabus.");
    }

    el("kpiTimePerQ").textContent = `${runtimeCfg.DEFAULT_TIME_PER_Q_SEC}s`;
    el("launcherPaceLabel").textContent = `${runtimeCfg.DEFAULT_TIME_PER_Q_SEC} seconds per question`;
    await refreshCatalogMeta();
  }

  async function refreshCatalogMeta() {
    try {
      const data = await apiGet({
        action: "getTestCatalogMeta",
        rollNo: currentStudent ? currentStudent.rollNo : ""
      });
      if (data.totals) catalog.totals = data.totals;
      if (data.blueprint) catalog.blueprint = data.blueprint;
      if (Array.isArray(data.sections)) catalog.sections = data.sections;
    } catch (_) {}

    el("kpiBankTotal").textContent = String(catalog.totals.total || 0);
    el("kpiBankUnattempted").textContent = String(catalog.totals.unattempted || 0);
    el("kpiBankErrors").textContent = String(catalog.totals.incorrect || 0);
    el("bankStatusPill").textContent = `${catalog.totals.total || 0} Qs • ${catalog.totals.unattempted || 0} New`;
    renderLauncherSelectors();
    renderSectionCards();
    renderCountChips();
    updatePreviewPill();
  }

  function allSubjects() {
    const out = [];
    (catalog.sections || []).forEach((sec) => {
      (sec.subjects || []).forEach((sub) => out.push(Object.assign({ section: sec.section }, sub)));
    });
    return out;
  }

  function renderLauncherSelectors() {
    const subs = allSubjects();
    const html = subs.map((s) => `<option value="${esc(s.subject)}">${esc(s.subject)} (${s.total} Qs, ${s.unattempted} new)</option>`).join("") || `<option value="">No questions in bank</option>`;
    ["selContentSubj", "selUnitSubj", "selSubjectOnly"].forEach((id) => {
      const node = el(id);
      if (!node) return;
      const prev = node.value;
      node.innerHTML = html;
      if (prev && subs.some((s) => s.subject === prev)) node.value = prev;
    });
    renderUnitsFor("selContentSubj", "selContentUnit", () => renderContentsFor("selContentSubj", "selContentUnit", "selContentTopic"));
    renderUnitsFor("selUnitSubj", "selUnitOnly");
  }

  function renderUnitsFor(subjId, unitId, afterCb) {
    const sub = allSubjects().find((s) => s.subject === el(subjId)?.value);
    const uNode = el(unitId);
    if (!uNode) return;
    const units = sub && Array.isArray(sub.units) ? sub.units : [];
    const prev = uNode.value;
    uNode.innerHTML = `<option value="">All Units</option>` + units.map((u) => `<option value="${esc(u.unit)}">${esc(u.unit)} (${u.total} Qs, ${u.unattempted} new)</option>`).join("");
    if (prev && units.some((u) => u.unit === prev)) uNode.value = prev;
    if (typeof afterCb === "function") afterCb();
  }

  function renderContentsFor(subjId, unitId, topicId) {
    const sub = allSubjects().find((s) => s.subject === el(subjId)?.value);
    const un = sub ? (sub.units || []).find((u) => u.unit === el(unitId)?.value) : null;
    const cNode = el(topicId);
    if (!cNode) return;
    const contents = un && Array.isArray(un.contents) ? un.contents : [];
    cNode.innerHTML = `<option value="">All Contents</option>` + contents.map((c) => `<option value="${esc(c.content)}">${esc(c.content)} (${c.total} Qs, ${c.unattempted} new)</option>`).join("");
  }

  function renderSectionCards() {
    const wrap = el("sectionCardsGrid");
    if (!wrap) return;
    const names = ["ANM Syllabus Theory", "Practical Skills", "Arithmetic (HSC Standard)", "English (HSC Standard)"];
    wrap.innerHTML = names.map((name) => {
      const found = (catalog.sections || []).find((s) => s.section === name) || { total: 0, unattempted: 0 };
      const reqCnt = SECTION_FIXED_COUNTS[name] || 25;
      const durMin = Math.round((reqCnt * runtimeCfg.DEFAULT_TIME_PER_Q_SEC) / 60);
      return `<button type="button" class="section-select-card ${launcherSection === name ? "active" : ""}" data-sec="${esc(name)}">
        <div class="title-small">${esc(name)}</div>
        <div class="label-medium tabular" style="opacity:0.85; margin-top:4px;">Locked: ${reqCnt} Qs (${String(durMin).padStart(2, "0")}:00) &bull; ${found.total} in bank &bull; ${found.unattempted} new</div>
      </button>`;
    }).join("");
    wrap.querySelectorAll("[data-sec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        launcherSection = btn.dataset.sec;
        launcherCount = SECTION_FIXED_COUNTS[launcherSection] || 25;
        renderSectionCards();
        updatePreviewPill();
      });
    });
  }

  function renderCountChips() {
    const row = el("questionCountRow");
    const isLocked = launcherMode === "full_mock" || launcherMode === "section_wise";
    if (row) row.style.display = isLocked ? "none" : "flex";
    const wrap = el("countChips");
    if (!wrap || isLocked) return;
    const opts = [[10, "10 Qs"], [15, "15 Qs"], [25, "25 Qs"], [50, "50 Qs"], ["all", "All Available"]];
    wrap.innerHTML = opts.map(([val, lbl]) =>
      `<button type="button" class="filter-chip ${String(launcherCount) === String(val) ? "active" : ""}" data-cnt="${val}">${lbl}</button>`
    ).join("");
    wrap.querySelectorAll("[data-cnt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        launcherCount = btn.dataset.cnt === "all" ? "all" : Number(btn.dataset.cnt);
        if (el("customCountInput")) el("customCountInput").value = "";
        renderCountChips();
        updatePreviewPill();
      });
    });
  }

  function updatePreviewPill() {
    const pill = el("previewDurationPill");
    if (!pill) return;
    if (launcherMode === "full_mock") {
      pill.textContent = `100 Qs • ${fmtMMSS(100 * runtimeCfg.DEFAULT_TIME_PER_Q_SEC)} (Locked)`;
      return;
    }
    if (launcherMode === "section_wise") {
      const n = SECTION_FIXED_COUNTS[launcherSection] || 25;
      pill.textContent = `${n} Qs • ${fmtMMSS(n * runtimeCfg.DEFAULT_TIME_PER_Q_SEC)} (Locked)`;
      return;
    }
    if (launcherCount === "all") {
      pill.textContent = `All Qs • ${runtimeCfg.DEFAULT_TIME_PER_Q_SEC}s/Q`;
    } else {
      const n = Number(launcherCount) || 25;
      pill.textContent = `${n} Qs • ${fmtMMSS(n * runtimeCfg.DEFAULT_TIME_PER_Q_SEC)}`;
    }
  }

  function switchLauncherMode(mode) {
    launcherMode = mode;
    document.querySelectorAll(".seg-btn[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    document.querySelectorAll(".mode-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + mode));
    if (mode === "full_mock") launcherCount = 100;
    else if (mode === "section_wise") launcherCount = SECTION_FIXED_COUNTS[launcherSection] || 60;
    else launcherCount = 25;
    renderCountChips();
    updatePreviewPill();
  }

  /* ---------- Timed CBT Engine (60s / question default) ---------- */
  async function launchTimedTest() {
    const err = el("launcherError");
    err.classList.remove("show");
    if (!currentStudent) {
      openSignInDialog("Please sign in with your Roll No, Name, or Email before starting a test.");
      return;
    }

    const params = {
      action: "generateTest",
      rollNo: currentStudent.rollNo,
      mode: launcherMode,
      pool: launcherPool,
      difficulty: launcherDiff,
      count: String(launcherCount),
      shuffle: "1"
    };
    if (launcherMode === "content_wise") {
      if (el("selContentSubj").value) params.subject = el("selContentSubj").value;
      if (el("selContentUnit").value) params.unit = el("selContentUnit").value;
      if (el("selContentTopic").value) params.content = el("selContentTopic").value;
    } else if (launcherMode === "unit_wise") {
      if (el("selUnitSubj").value) params.subject = el("selUnitSubj").value;
      if (el("selUnitOnly").value) params.unit = el("selUnitOnly").value;
    } else if (launcherMode === "subject_wise") {
      if (el("selSubjectOnly").value) params.subject = el("selSubjectOnly").value;
    } else if (launcherMode === "section_wise") {
      params.section = launcherSection;
    }

    const btn = el("launchTestBtn");
    btn.disabled = true;
    btn.textContent = "Loading...";
    try {
      const data = await apiPost(params);
      if (!data.quiz || !Array.isArray(data.quiz.questions) || !data.quiz.questions.length) {
        throw new Error("No questions found for this selection.");
      }
      startTimedSession(data.quiz);
    } catch (e) {
      err.textContent = e.message || "Could not generate test.";
      err.classList.add("show");
    } finally {
      btn.disabled = false;
      btn.textContent = "Start Timed CBT";
    }
  }

  function startTimedSession(quiz) {
    activeQuiz = quiz;
    const n = quiz.questions.length;
    cbtResponses = new Array(n).fill(null);
    cbtMarked = new Array(n).fill(false);
    cbtVisited = new Array(n).fill(false);
    cbtVisits = new Array(n).fill(0);
    if (n > 0) cbtVisits[0] = 1;
    cbtFirstSelectMs = new Array(n).fill(null);
    cbtTimeMs = new Array(n).fill(0);
    cbtIdx = 0;
    cbtSubmitted = false;
    cbtPaused = false;
    resReviewFilter = "all";
    resSortSlowest = false;

    cbtPerQSec = Number(quiz.timePerQuestionSec) || runtimeCfg.DEFAULT_TIME_PER_Q_SEC || 60;
    cbtTotalSec = Number(quiz.durationSec) > 0 ? Number(quiz.durationSec) : n * cbtPerQSec;
    cbtEndEpochMs = Date.now() + cbtTotalSec * 1000;
    cbtRemainingSec = cbtTotalSec;
    cbtQStart = Date.now();

    el("examTitleText").textContent = quiz.testTitle || "Timed CBT";
    showScreen("examScreen");
    renderCBTQuestion();
    renderCBTPalette();
    syncTimersFromWallClock();

    if (cbtTimer) clearInterval(cbtTimer);
    cbtTimer = setInterval(syncTimersFromWallClock, 250);
  }

  function syncTimersFromWallClock() {
    if (cbtSubmitted || !activeQuiz) return;
    cbtRemainingSec = Math.max(0, Math.ceil((cbtEndEpochMs - Date.now()) / 1000));
    updateTimerDisplay();
    updateQuestionStopwatch();
    if (cbtRemainingSec <= 0) {
      // Immediately lock all option buttons and controls before auto-submitting
      el("optionsList")?.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      ["prevBtn", "markBtn", "clearBtn", "saveNextBtn", "topSubmitBtn"].forEach((id) => {
        if (el(id)) el(id).disabled = true;
      });
      if (cbtTimer) { clearInterval(cbtTimer); cbtTimer = null; }
      showSnackbar("Time expired — Test auto-submitted");
      finalizeTimedTest();
    }
  }

  function updateTimerDisplay() {
    const pill = el("examTimerPill");
    if (!pill) return;
    pill.textContent = fmtMMSS(cbtRemainingSec);
    pill.classList.toggle("warn", cbtRemainingSec <= Math.min(300, Math.floor(cbtTotalSec * 0.2)));
  }

  function updateQuestionStopwatch() {
    const pill = el("qElapsedPill");
    if (!pill || !activeQuiz) return;
    const liveMs = (cbtTimeMs[cbtIdx] || 0) + (!cbtPaused && cbtQStart ? Math.max(0, Date.now() - cbtQStart) : 0);
    const liveSec = Math.floor(liveMs / 1000);
    pill.textContent = `${fmtMMSS(liveSec)} / ${fmtMMSS(cbtPerQSec)}`;
    pill.classList.remove("warn", "over");
    if (liveSec > cbtPerQSec) pill.classList.add("over");
    else if (liveSec >= Math.min(45, Math.floor(cbtPerQSec * 0.75))) pill.classList.add("warn");
  }

  function flushQuestionTime() {
    if (cbtSubmitted || cbtPaused || !cbtQStart) return;
    const now = Date.now();
    cbtTimeMs[cbtIdx] = (cbtTimeMs[cbtIdx] || 0) + Math.max(0, now - cbtQStart);
    cbtQStart = now;
  }

  function renderCBTQuestion() {
    const q = activeQuiz.questions[cbtIdx];
    if (!cbtVisited[cbtIdx]) cbtVisited[cbtIdx] = true;
    el("qNumBadge").textContent = `Q.${cbtIdx + 1} / ${activeQuiz.questions.length}`;
    el("qSubjectTag").textContent = `${q.subject}${q.unit ? " • " + q.unit : ""}`;
    el("qText").textContent = q.question;
    const sel = cbtResponses[cbtIdx];
    el("optionsList").innerHTML = (q.options || []).map((opt, idx) => `
      <button type="button" class="opt-card ${sel === idx ? "selected" : ""}" data-opt="${idx}" role="radio" aria-checked="${sel === idx}">
        <span class="opt-badge">${LETTERS[idx]}</span>
        <span>${esc(opt)}</span>
      </button>`).join("");
    el("optionsList").querySelectorAll("[data-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (cbtFirstSelectMs[cbtIdx] === null) {
          cbtFirstSelectMs[cbtIdx] = (cbtTimeMs[cbtIdx] || 0) + (!cbtPaused && cbtQStart ? Math.max(0, Date.now() - cbtQStart) : 0);
        }
        cbtResponses[cbtIdx] = Number(btn.dataset.opt);
        renderCBTQuestion();
        renderCBTPalette();
      });
    });
    el("prevBtn").disabled = cbtIdx === 0;
    el("markBtn").textContent = cbtMarked[cbtIdx] ? "Unmark" : "Mark";
    el("saveNextBtn").textContent = cbtIdx === activeQuiz.questions.length - 1 ? "Submit Test" : "Save & Next";
    updateQuestionStopwatch();
  }

  function renderCBTPalette() {
    const n = activeQuiz.questions.length;
    el("paletteProgressText").textContent = `${cbtResponses.filter((r) => r !== null).length}/${n}`;
    el("paletteGrid").innerHTML = Array.from({ length: n }, (_, i) => {
      const a = cbtResponses[i] !== null, m = Boolean(cbtMarked[i]);
      const st = a && m ? "marked-ans" : m ? "marked" : a ? "answered" : cbtVisited[i] ? "not-ans" : "";
      return `<button type="button" class="pal-tile ${st} ${i === cbtIdx ? "current" : ""}" data-pidx="${i}">${i + 1}</button>`;
    }).join("");
    el("paletteGrid").querySelectorAll("[data-pidx]").forEach((b) => {
      b.addEventListener("click", () => {
        goToCBTQuestion(Number(b.dataset.pidx));
        if (window.innerWidth < 840) closePalette();
      });
    });
  }

  function goToCBTQuestion(idx) {
    if (idx < 0 || idx >= activeQuiz.questions.length) return;
    flushQuestionTime();
    cbtIdx = idx;
    cbtVisits[idx] = (cbtVisits[idx] || 0) + 1;
    cbtQStart = Date.now();
    renderCBTQuestion();
    renderCBTPalette();
  }

  function closePalette() {
    el("palettePanel").classList.remove("open");
    el("paletteBackdrop").classList.remove("show");
  }

  function openSubmitDialog() {
    flushQuestionTime();
    cbtPaused = true;
    cbtQStart = 0;
    const ans = cbtResponses.filter((r) => r !== null).length;
    const mk = cbtMarked.filter(Boolean).length;
    el("subAnswered").textContent = String(ans);
    el("subMarked").textContent = String(mk);
    el("subSkipped").textContent = String(activeQuiz.questions.length - ans);
    el("submitDialog").classList.add("show");
  }

  async function finalizeTimedTest() {
    if (cbtSubmitted || !activeQuiz) return;
    cbtSubmitted = true;
    el("submitDialog").classList.remove("show");
    closePalette();
    if (cbtTimer) { clearInterval(cbtTimer); cbtTimer = null; }
    flushQuestionTime();

    const rightVal = runtimeCfg.MARKS_RIGHT;
    const wrongPen = runtimeCfg.MARKS_WRONG;
    let correct = 0, incorrect = 0, skipped = 0;
    lastMissedQuestions = [];

    const qPayload = activeQuiz.questions.map((q, i) => {
      const selIdx = cbtResponses[i];
      const corrIdx = LETTERS.indexOf(String(q.correctLetter || "").toUpperCase());
      const resolvedCorr = corrIdx >= 0 ? corrIdx : (Number(q.correctOption) - 1);
      const selLetter = selIdx === null ? "-" : LETTERS[selIdx];
      let status = "SKIPPED";
      if (selIdx !== null) {
        status = selIdx === resolvedCorr ? "CORRECT" : "INCORRECT";
      }
      if (status === "CORRECT") correct++;
      else if (status === "INCORRECT") {
        incorrect++;
        lastMissedQuestions.push({
          qId: q.qId,
          sheetName: q.sheetName,
          subject: q.subject,
          unit: q.unit,
          content: q.content,
          question: q.question,
          options: q.options,
          correctLetter: LETTERS[resolvedCorr] || q.correctLetter,
          solution: q.solution,
          studentSelected: selLetter
        });
      } else {
        skipped++;
      }
      return {
        qId: q.qId,
        sheetName: q.sheetName,
        subject: q.subject,
        unit: q.unit,
        question: q.question,
        selectedLetter: selLetter,
        correctLetter: LETTERS[resolvedCorr] || q.correctLetter,
        timeSec: Math.round((cbtTimeMs[i] || 0) / 1000),
        status
      };
    });

    const totalQs = activeQuiz.questions.length;
    const attempted = correct + incorrect;
    const negPenalty = +(incorrect * wrongPen).toFixed(2);
    const netMarks = +((correct * rightVal) - negPenalty).toFixed(2);
    const maxMarks = +(totalQs * rightVal).toFixed(2);
    const netScorePct = maxMarks > 0 ? +((netMarks / maxMarks) * 100).toFixed(2) : 0;
    const accuracy = attempted > 0 ? +((correct / attempted) * 100).toFixed(2) : 0;
    const timeTakenSec = Math.max(0, cbtTotalSec - cbtRemainingSec);

    renderScorecard({ totalQs, correct, incorrect, skipped, negPenalty, netMarks, maxMarks, netScorePct, accuracy, timeTakenSec, qPayload });
    showScreen("resultScreen");

    const submitPayload = {
      action: "submitTest",
      attemptId: genId(),
      rollNo: currentStudent.rollNo,
      studentName: currentStudent.name,
      mode: activeQuiz.mode,
      testTitle: activeQuiz.testTitle,
      subject: activeQuiz.subject || "",
      unit: activeQuiz.unit || "",
      content: activeQuiz.content || "",
      totalQuestions: totalQs,
      timeLimitSec: cbtTotalSec,
      timeTakenSec,
      questions: qPayload
    };

    el("resSyncStatus").textContent = "Syncing...";
    el("resSyncStatus").className = "tonal-pill";
    try {
      await apiPost(submitPayload);
      el("resSyncStatus").textContent = "Synced";
      el("resSyncStatus").className = "tonal-pill success";
      refreshCatalogMeta();
    } catch (_) {
      enqueue(submitPayload);
      el("resSyncStatus").textContent = "Saved offline";
      el("resSyncStatus").className = "tonal-pill warning";
    }
  }

  function renderScorecard(res) {
    el("resTitle").textContent = activeQuiz.testTitle || "Test Scorecard";
    el("resMeta").textContent = `${currentStudent ? currentStudent.name : ""} • ${res.totalQs} Questions • Net Score ${fmtNum(res.netScorePct)}%`;
    el("resNetMarks").textContent = fmtNum(res.netMarks);
    el("resMaxMarks").textContent = `/ ${fmtNum(res.maxMarks)} max`;
    el("resCorrect").textContent = String(res.correct);
    el("resAccuracy").textContent = `${fmtNum(res.accuracy)}% accuracy`;
    el("resIncorrect").textContent = String(res.incorrect);
    el("resNegPenalty").textContent = `−${fmtNum(res.negPenalty)} penalty`;
    el("resUnattempted").textContent = String(res.skipped);
    el("resTimeTaken").textContent = `${fmtMMSS(res.timeTakenSec)} / ${fmtMMSS(cbtTotalSec)}`;

    const cta = el("resLaunchErrorLabBtn");
    if (cta) {
      cta.style.display = lastMissedQuestions.length > 0 ? "inline-flex" : "none";
      cta.textContent = `Reattempt ${lastMissedQuestions.length} Missed (Untimed)`;
    }

    // Time & Pacing Breakdown KPIs
    let timedN = 0, timeSum = 0, corrN = 0, corrSum = 0, wrongN = 0, wrongSum = 0;
    let overtimeQs = 0, rushedWrong = 0;
    res.qPayload.forEach((r) => {
      if (r.status === "SKIPPED" || r.timeSec <= 0) return;
      timedN++;
      timeSum += r.timeSec;
      if (r.timeSec > cbtPerQSec) overtimeQs++;
      if (r.status === "CORRECT") { corrN++; corrSum += r.timeSec; }
      else if (r.status === "INCORRECT") {
        wrongN++; wrongSum += r.timeSec;
        if (r.timeSec < 15) rushedWrong++;
      }
    });
    const avgAll = timedN ? Math.round(timeSum / timedN) : 0;
    const avgCorr = corrN ? Math.round(corrSum / corrN) : 0;
    const avgWrong = wrongN ? Math.round(wrongSum / wrongN) : 0;
    const savedSec = Math.max(0, cbtTotalSec - res.timeTakenSec);
    if (el("resAvgSec")) el("resAvgSec").textContent = timedN ? `${avgAll}s` : "—";
    if (el("resTimeSavedSub")) el("resTimeSavedSub").textContent = `Saved ${fmtMMSS(savedSec)} vs ${cbtPerQSec}s/Q`;
    if (el("resAvgCorrSec")) el("resAvgCorrSec").textContent = corrN ? `${avgCorr}s` : "—";
    if (el("resAvgWrongSec")) el("resAvgWrongSec").textContent = wrongN ? `${avgWrong}s` : "—";
    if (el("resOvertimeQs")) el("resOvertimeQs").textContent = String(overtimeQs);
    if (el("resRushedWrongSub")) el("resRushedWrongSub").textContent = `${rushedWrong} rushed wrong (<15s)`;

    lastScorecardPayload = res.qPayload;
    resReviewFilter = "all";
    resSortSlowest = false;
    document.querySelectorAll("[data-rev-filter]").forEach((b) => {
      b.classList.toggle("active", b.dataset.revFilter === "all");
    });
    renderScorecardReview();
  }

  function renderScorecardReview() {
    if (!activeQuiz || !Array.isArray(lastScorecardPayload)) return;
    let items = activeQuiz.questions.map((q, i) => ({ q, r: lastScorecardPayload[i], num: i + 1 }));
    if (resReviewFilter === "incorrect") items = items.filter(({ r }) => r.status === "INCORRECT");
    else if (resReviewFilter === "overtime") items = items.filter(({ r }) => r.timeSec > cbtPerQSec);
    else if (resReviewFilter === "rushed") items = items.filter(({ r }) => r.status !== "SKIPPED" && r.timeSec > 0 && r.timeSec < 15);
    if (resSortSlowest) items.sort((a, b) => (b.r.timeSec || 0) - (a.r.timeSec || 0));

    el("resReviewList").innerHTML = items.map(({ q, r, num }) => {
      const pillCls = r.status === "CORRECT" ? "success" : (r.status === "INCORRECT" ? "error" : "");
      const pace = paceBadgeMeta(r.timeSec, r.status);
      return `<article class="error-card">
        <div class="q-meta-row">
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <span class="tonal-pill ${pillCls}">Q.${num} • ${r.status}</span>
            <span class="tonal-pill ${pace.cls} tabular">${r.timeSec}s • ${pace.label}</span>
          </div>
          <span class="label-medium" style="color:var(--md-sys-color-on-surface-variant);">${esc(q.subject)}</span>
        </div>
        <div class="title-medium" style="margin-bottom:8px;">${esc(q.question)}</div>
        <div class="body-medium">Your answer: <strong>${esc(r.selectedLetter)}</strong> &nbsp;|&nbsp; Correct: <strong>${esc(r.correctLetter)}</strong></div>
        <div class="solution-box">${esc(q.solution || "No explanation added yet.")}</div>
      </article>`;
    }).join("") || `<div class="empty-state">No questions match this filter.</div>`;
  }

  /* ---------- Error Lab (STRICTLY UNTIMED — ZERO TIMER, ZERO AUTO-SUBMIT) ---------- */
  async function loadErrorLab() {
    const wrap = el("errorLabList");
    if (!currentStudent) {
      wrap.innerHTML = `<div class="empty-state">Sign in to review and fix your incorrect answers untimed.</div>`;
      return;
    }
    wrap.innerHTML = `<div class="empty-state">Loading Error Lab...</div>`;
    let loadedOk = false;
    try {
      const data = await apiPost({
        action: "getErrorLab",
        rollNo: currentStudent.rollNo,
        status: errStatusFilter,
        subject: el("errSubjectFilter").value,
        difficulty: el("errDiffFilter").value,
        search: el("errSearchInput").value.trim(),
        page: 1,
        pageSize: 100
      });
      errItems = Array.isArray(data.items) ? data.items : [];
      const c = data.counts || {};
      el("cntErrPending").textContent = String(c.incorrect || 0);
      el("cntErrFixed").textContent = String(c.fixed || 0);
      el("cntErrCorrect").textContent = String(c.correct || 0);
      el("cntErrAll").textContent = String(c.all || 0);

      const subjSel = el("errSubjectFilter");
      if (subjSel && Array.isArray(data.subjects)) {
        const cur = subjSel.value;
        subjSel.innerHTML = `<option value="">All Subjects</option>` + data.subjects.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
        subjSel.value = cur;
      }
      loadedOk = true;
      renderErrorLabList();
    } catch (e) {
      wrap.innerHTML = `<div class="empty-state">${esc(e.message || "Could not load Error Lab.")}</div>`;
    } finally {
      if (!loadedOk && wrap.textContent.includes("Loading Error Lab")) {
        wrap.innerHTML = `<div class="empty-state">No error items available right now.</div>`;
      }
    }
  }

  function renderErrorLabList() {
    const wrap = el("errorLabList");
    if (!errItems.length) {
      wrap.innerHTML = `<div class="empty-state">No questions in this filter. Great work!</div>`;
      return;
    }
    wrap.innerHTML = errItems.map((it, idx) => {
      const isFixed = it.status === "ERROR_CORRECTED";
      const cls = it.status === "CORRECT" ? "success" : (isFixed ? "primary" : "error");
      let origTimeHtml = "";
      if (it.origTimeSec !== null && it.origTimeSec !== undefined && Number(it.origTimeSec) > 0) {
        const pace = paceBadgeMeta(it.origTimeSec, "INCORRECT");
        origTimeHtml = `<span class="tonal-pill ${pace.cls} tabular">Original: ${it.origTimeSec}s (${pace.label})</span>`;
      }
      const retryHtml = it.lastRetrySec ? `<span class="tonal-pill tabular">Last retry: ${it.lastRetrySec}s</span>` : "";
      return `<article class="error-card">
        <div class="q-meta-row">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="tonal-pill ${cls}">${it.status.replace("_", " ")}</span>
            <span class="tonal-pill untimed">No Limit</span>
            ${origTimeHtml}
            ${retryHtml}
          </div>
          <span class="label-medium" style="color:var(--md-sys-color-on-surface-variant);">${esc(it.subject)} &bull; ${esc(it.unit)}</span>
        </div>
        <div class="title-medium" style="margin-bottom:8px;">${esc(it.question)}</div>
        <div class="body-medium">Previous: <strong>${esc(it.studentSelectedText || "Skipped")}</strong> &nbsp;|&nbsp; Correct: <strong>${esc(it.correctLetter)}</strong></div>
        <div class="btn-row" style="margin-top:10px;">
          <button type="button" class="btn btn-tonal" data-fix-idx="${idx}">Reattempt (No Time Limit)</button>
        </div>
      </article>`;
    }).join("");
    wrap.querySelectorAll("[data-fix-idx]").forEach((btn) => {
      btn.addEventListener("click", () => openUntimedWorkspace(errItems, Number(btn.dataset.fixIdx)));
    });
  }

  function stopErrorStopwatch() {
    if (errTimerInterval) { clearInterval(errTimerInterval); errTimerInterval = null; }
    if (errQStartEpochMs > 0) {
      errElapsedStoppedSec = Math.max(0, Math.round((Date.now() - errQStartEpochMs) / 1000));
      errQStartEpochMs = 0;
    }
    return errElapsedStoppedSec;
  }

  function startErrorStopwatch() {
    stopErrorStopwatch();
    errElapsedStoppedSec = 0;
    errQStartEpochMs = Date.now();
    const updatePill = () => {
      const pill = el("untimedElapsedPill");
      if (!pill || !errQStartEpochMs) return;
      const sec = Math.max(0, Math.floor((Date.now() - errQStartEpochMs) / 1000));
      pill.textContent = `No Limit • Elapsed ${fmtMMSS(sec)}`;
    };
    updatePill();
    errTimerInterval = setInterval(updatePill, 250);
  }

  function openUntimedWorkspace(queue, startIdx) {
    if (!queue || !queue.length) {
      showSnackbar("No missed questions to reattempt.");
      return;
    }
    untimedQueue = queue.slice();
    untimedIdx = Math.max(0, Math.min(startIdx || 0, untimedQueue.length - 1));
    el("untimedDialog").classList.add("show");
    renderUntimedItem();
  }

  function renderUntimedItem() {
    const item = untimedQueue[untimedIdx];
    if (!item) return;
    el("untimedProgress").textContent = `${untimedIdx + 1} / ${untimedQueue.length}`;
    el("untimedMeta").textContent = `${item.subject} • ${item.unit || "General"}`;
    el("untimedTitle").textContent = item.question;
    el("untimedFeedback").style.display = "none";
    el("untimedPrevBtn").disabled = untimedIdx <= 0;
    el("untimedNextBtn").textContent = untimedIdx < untimedQueue.length - 1 ? "Next →" : "Done";
    startErrorStopwatch();

    const corrLetter = String(item.correctLetter || "").toUpperCase();
    const wrap = el("untimedOptions");
    wrap.innerHTML = (item.options || []).map((opt, idx) => `
      <button type="button" class="opt-card" data-uopt="${idx}">
        <span class="opt-badge">${LETTERS[idx]}</span>
        <span>${esc(opt)}</span>
      </button>`).join("");

    wrap.querySelectorAll("[data-uopt]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const reattemptTimeSec = stopErrorStopwatch();
        const chosenLetter = LETTERS[Number(btn.dataset.uopt)];
        const isCorrect = chosenLetter === corrLetter;
        wrap.querySelectorAll("button").forEach((b) => { b.disabled = true; });

        if (isCorrect) {
          btn.classList.add("is-correct");
        } else {
          btn.classList.add("is-wrong");
          const corrIdx = LETTERS.indexOf(corrLetter);
          if (corrIdx >= 0) wrap.querySelector(`[data-uopt="${corrIdx}"]`)?.classList.add("is-correct");
        }

        if (currentStudent && item.sheetName && item.qId) {
          const retryPayload = {
            action: "recordErrorReattempt",
            queueId: "err-" + item.sheetName + "-" + item.qId + "-" + Date.now(),
            rollNo: currentStudent.rollNo,
            studentName: currentStudent.name,
            sheetName: item.sheetName,
            qId: item.qId,
            isCorrect,
            reattemptTimeSec
          };
          apiPost(retryPayload)
            .then(() => {
              if (isCorrect) {
                showSnackbar(`Fixed in ${reattemptTimeSec}s (original exam score unchanged).`);
                item.status = "ERROR_CORRECTED";
              }
              item.lastRetrySec = reattemptTimeSec;
            })
            .catch(() => enqueue(retryPayload));
        }

        const origNote = (item.origTimeSec !== null && item.origTimeSec !== undefined && Number(item.origTimeSec) > 0)
          ? ` (Original exam time: ${item.origTimeSec}s)`
          : "";
        const fb = el("untimedFeedback");
        fb.innerHTML = `<strong>${isCorrect ? "Solved in " + reattemptTimeSec + "s" + origNote + "!" : "Reviewed in " + reattemptTimeSec + "s" + origNote + " • Correct Answer: " + esc(corrLetter)}</strong><div style="margin-top:6px;">${esc(item.solution || "No explanation added yet.")}</div>`;
        fb.style.display = "block";
      });
    });
  }

  /* ---------- Performance Analytics ---------- */
  async function loadPerformance() {
    if (!currentStudent) {
      el("perfSubjectBars").innerHTML = `<div class="empty-state">Sign in to view your personal performance analytics.</div>`;
      return;
    }
    try {
      const data = await apiPost({ action: "getStudentPerformance", rollNo: currentStudent.rollNo });
      const s = data.summary || {};
      el("perfNetMarks").textContent = fmtNum(s.netMarks);
      el("perfMaxMarksSub").textContent = `out of ${fmtNum(s.maxMarks)} max`;
      el("perfNetScorePct").textContent = `${fmtNum(s.netScorePct)}%`;
      el("perfAccuracySub").textContent = `Accuracy: ${fmtNum(s.accuracy)}%`;
      el("perfNegLost").textContent = fmtNum(s.negPenalty);
      el("perfIncorrectSub").textContent = `${s.incorrect || 0} incorrect`;
      el("perfCoverage").textContent = `${fmtNum(s.bankCoverage)}%`;
      el("perfErrorsFixedSub").textContent = `${s.errorsFixed || 0} errors fixed`;

      // Solving Speed & Time Efficiency
      const hasTimed = Number(s.timedQs) > 0;
      if (el("perfTimedCountPill")) el("perfTimedCountPill").textContent = `${s.timedQs || 0} Timed Qs`;
      if (el("perfSpeedHint")) {
        el("perfSpeedHint").textContent = hasTimed
          ? `Measured strictly from timed CBT questions (Target: ${cbtPerQSec}s / Q). Unmeasured historical Form rows are excluded.`
          : "Take a timed CBT to unlock solving speed & pace analytics.";
      }
      if (el("perfAvgSec")) el("perfAvgSec").textContent = hasTimed ? `${fmtNum(s.avgSecPerQ)}s` : "—";
      if (el("perfAvgCorrSec")) el("perfAvgCorrSec").textContent = hasTimed && s.avgCorrectSec > 0 ? `${fmtNum(s.avgCorrectSec)}s` : "—";
      if (el("perfAvgWrongSec")) el("perfAvgWrongSec").textContent = hasTimed && s.avgIncorrectSec > 0 ? `${fmtNum(s.avgIncorrectSec)}s` : "—";
      if (el("perfOvertimePct")) el("perfOvertimePct").textContent = hasTimed ? `${fmtNum(s.overtimePct)}%` : "—";
      if (el("perfOvertimeCountSub")) el("perfOvertimeCountSub").textContent = `${s.overtimeQs || 0} Qs > 60s`;
      if (el("perfRushedWrong")) el("perfRushedWrong").textContent = hasTimed ? String(s.rushedWrongQs || 0) : "—";

      // Subject-wise ranking: Weakest -> Strongest
      const subjArr = Object.entries(s.subjectBreakdown || {}).map(([name, v]) => Object.assign({ name }, v))
        .sort((a, b) => a.accuracy - b.accuracy || b.incorrect - a.incorrect);
      el("perfSubjectBars").innerHTML = subjArr.length ? subjArr.map((v) => {
        const cls = v.accuracy >= 75 ? "success" : (v.accuracy >= 60 ? "warning" : "error");
        const qLabel = v.quadrant && v.quadrant !== "No Timed Data Yet" ? `<span class="tonal-pill ${quadrantBadgeCls(v.quadrant)}">${esc(v.quadrant)}</span>` : "";
        const avgLabel = v.timedQs > 0 ? ` &bull; Avg ${fmtNum(v.avgSec)}s/Q` : "";
        return `<div class="progress-row">
          <div class="progress-meta" style="flex-wrap:wrap;">
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;"><strong>${esc(v.name)}</strong>${qLabel}</div>
            <span class="tabular">${fmtNum(v.accuracy)}% Acc &bull; Net ${fmtNum(v.netMarks)}/${fmtNum(v.maxMarks)}${avgLabel}</span>
          </div>
          <div class="progress-track"><div class="progress-fill ${cls}" style="width:${Math.max(0, Math.min(100, v.accuracy))}%;"></div></div>
        </div>`;
      }).join("") : `<div class="empty-state">No subject attempts yet.</div>`;

      // Unit-wise weakness ranking
      const units = Array.isArray(s.unitBreakdown) ? s.unitBreakdown : [];
      el("perfUnitBars").innerHTML = units.length ? units.slice(0, 20).map((u) => {
        const cls = u.accuracy >= 75 ? "success" : (u.accuracy >= 60 ? "warning" : "error");
        const qLabel = u.quadrant && u.quadrant !== "No Timed Data Yet" ? `<span class="tonal-pill ${quadrantBadgeCls(u.quadrant)}">${esc(u.quadrant)}</span>` : "";
        const avgLabel = u.timedQs > 0 ? ` &bull; Avg ${fmtNum(u.avgSec)}s/Q` : "";
        return `<div class="progress-row">
          <div class="progress-meta" style="flex-wrap:wrap;">
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;"><span><strong>${esc(u.unit)}</strong> <span class="label-small" style="opacity:0.75;">(${esc(u.subject)})</span></span>${qLabel}</div>
            <span class="tabular">${fmtNum(u.accuracy)}% (${u.correct}R/${u.incorrect}W)${avgLabel}</span>
          </div>
          <div class="progress-track"><div class="progress-fill ${cls}" style="width:${Math.max(0, Math.min(100, u.accuracy))}%;"></div></div>
        </div>`;
      }).join("") : `<div class="empty-state">No unit attempts yet.</div>`;

      // Syllabus mastery table
      const syl = Array.isArray(data.syllabus) ? data.syllabus : [];
      el("perfSyllabusTbody").innerHTML = syl.slice(0, 60).map((r) => `
        <tr>
          <td><strong>${esc(r.subject)}</strong></td>
          <td>${esc(r.unit)}</td>
          <td>${esc(r.content)}</td>
          <td class="tabular">${r.totalQs || 0}</td>
          <td class="tabular">${r.accuracy ? fmtNum(r.accuracy) + "%" : "—"}</td>
          <td><span class="tonal-pill ${r.priority.includes("Strong") ? "success" : r.priority.includes("Critical") ? "error" : r.priority.includes("Needs") ? "warning" : ""}">${esc(r.priority)}</span></td>
        </tr>`).join("") || `<tr><td colspan="6" class="empty-state">No syllabus rows loaded.</td></tr>`;

      // Chronological history
      const hist = Array.isArray(data.history) ? data.history : [];
      el("perfHistoryTbody").innerHTML = hist.map((h) => {
        const dt = h.timestamp ? new Date(h.timestamp).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" }) : "—";
        const timePace = (h.source === "Google Form" || !h.timeTakenSec)
          ? "— (Untimed Form)"
          : `${fmtMMSS(h.timeTakenSec)}${h.avgSecPerQ > 0 ? ` (${fmtNum(h.avgSecPerQ)}s/Q)` : ""}`;
        return `<tr>
          <td class="tabular">${esc(dt)}</td>
          <td><strong>${esc(h.title || h.mode)}</strong></td>
          <td>${esc(h.source)}</td>
          <td class="tabular">${h.correct} / ${h.incorrect}</td>
          <td class="tabular"><strong>${fmtNum(h.netMarks)}</strong> / ${fmtNum(h.maxMarks)}</td>
          <td class="tabular">${fmtNum(h.netScorePct)}%</td>
          <td class="tabular">${fmtNum(h.accuracy)}%</td>
          <td class="tabular">${esc(timePace)}</td>
        </tr>`;
      }).join("") || `<tr><td colspan="8" class="empty-state">No test history yet.</td></tr>`;

      // Slowest Questions Radar (Top 10 Time Traps)
      const slowWrap = el("perfSlowestList");
      if (slowWrap) {
        const slow = Array.isArray(data.slowestQuestions) ? data.slowestQuestions : [];
        slowWrap.innerHTML = slow.length ? slow.map((sq) => {
          const pace = paceBadgeMeta(sq.timeSec, sq.status);
          const stCls = sq.status === "CORRECT" ? "success" : (sq.status === "INCORRECT" ? "error" : "primary");
          return `<div class="slow-row">
            <div>
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                <span class="tonal-pill ${pace.cls} tabular">${sq.timeSec}s • ${esc(sq.paceBand || pace.label)}</span>
                <span class="tonal-pill ${stCls}">${esc(sq.status)}</span>
              </div>
              <div class="title-small">${esc(sq.subject)} &bull; ${esc(sq.unit || "General")}</div>
              <div class="label-small" style="color:var(--md-sys-color-on-surface-variant);">ID: ${esc(sq.qId)}</div>
            </div>
            <button type="button" class="btn btn-tonal" data-jump-slow-subj="${esc(sq.subject)}">Review</button>
          </div>`;
        }).join("") : `<div class="empty-state">No timed questions recorded yet.</div>`;
        slowWrap.querySelectorAll("[data-jump-slow-subj]").forEach((btn) => {
          btn.addEventListener("click", () => {
            errStatusFilter = "ALL";
            document.querySelectorAll("[data-err-status]").forEach((x) => x.classList.toggle("active", x.dataset.errStatus === "ALL"));
            switchTab("errors");
            setTimeout(() => {
              const sel = el("errSubjectFilter");
              if (sel) { sel.value = btn.dataset.jumpSlowSubj; loadErrorLab(); }
            }, 120);
          });
        });
      }
    } catch (e) {
      showSnackbar(e.message || "Could not load performance.");
    }
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    el("themeToggleBtn").addEventListener("click", () => applyTheme(document.documentElement.getAttribute("data-theme") !== "dark"));
    document.querySelectorAll(".m3-nav-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    el("retrySyncBtn").addEventListener("click", flushPendingQueue);

    // Sign In Dialog
    el("studentProfileChip").addEventListener("click", () => openSignInDialog(""));
    el("signInCancelBtn").addEventListener("click", () => el("signInDialog").classList.remove("show"));
    el("signOutBtn").addEventListener("click", () => {
      currentStudent = null;
      removeKey(STORAGE.student);
      updateProfileUI();
      el("signInDialog").classList.remove("show");
      refreshCatalogMeta();
      showSnackbar("Signed out.");
    });
    el("signInSubmitBtn").addEventListener("click", async () => {
      const id = el("signInIdentifier").value.trim();
      const err = el("signInError");
      if (!id) { err.textContent = "Enter your Roll No, Name, or Linked Email."; err.classList.add("show"); return; }
      err.classList.remove("show");
      el("signInSubmitBtn").disabled = true;
      el("signInSubmitBtn").textContent = "Verifying...";
      try {
        const res = await apiPost({ action: "verifyStudent", identifier: id, email: id.includes("@") ? id : "" });
        currentStudent = res.student;
        writeJson(STORAGE.student, currentStudent);
        updateProfileUI();
        el("signInDialog").classList.remove("show");
        showSnackbar(`Welcome, ${currentStudent.name}!`);
        refreshCatalogMeta();
        if (activeTab === "errors") loadErrorLab();
        if (activeTab === "performance") loadPerformance();
      } catch (e) {
        err.textContent = e.message || "Sign in failed.";
        err.classList.add("show");
      } finally {
        el("signInSubmitBtn").disabled = false;
        el("signInSubmitBtn").textContent = "Sign In";
      }
    });

    // Test Launcher
    document.querySelectorAll(".seg-btn[data-mode]").forEach((b) => b.addEventListener("click", () => switchLauncherMode(b.dataset.mode)));
    el("selContentSubj").addEventListener("change", () => renderUnitsFor("selContentSubj", "selContentUnit", () => renderContentsFor("selContentSubj", "selContentUnit", "selContentTopic")));
    el("selContentUnit").addEventListener("change", () => renderContentsFor("selContentSubj", "selContentUnit", "selContentTopic"));
    el("selUnitSubj").addEventListener("change", () => renderUnitsFor("selUnitSubj", "selUnitOnly"));
    document.querySelectorAll("[data-pool]").forEach((b) => b.addEventListener("click", () => {
      launcherPool = b.dataset.pool;
      document.querySelectorAll("[data-pool]").forEach((x) => x.classList.toggle("active", x === b));
    }));
    document.querySelectorAll("[data-diff]").forEach((b) => b.addEventListener("click", () => {
      launcherDiff = b.dataset.diff;
      document.querySelectorAll("[data-diff]").forEach((x) => x.classList.toggle("active", x === b));
    }));
    el("launchTestBtn").addEventListener("click", launchTimedTest);

    // Timed CBT Controls
    el("prevBtn").addEventListener("click", () => goToCBTQuestion(cbtIdx - 1));
    el("markBtn").addEventListener("click", () => { cbtMarked[cbtIdx] = !cbtMarked[cbtIdx]; renderCBTQuestion(); renderCBTPalette(); });
    el("clearBtn").addEventListener("click", () => { cbtResponses[cbtIdx] = null; renderCBTQuestion(); renderCBTPalette(); });
    el("saveNextBtn").addEventListener("click", () => {
      if (cbtIdx === activeQuiz.questions.length - 1) openSubmitDialog();
      else goToCBTQuestion(cbtIdx + 1);
    });
    el("topSubmitBtn").addEventListener("click", openSubmitDialog);
    el("paletteSubmitBtn").addEventListener("click", () => { closePalette(); openSubmitDialog(); });
    el("paletteToggleBtn").addEventListener("click", () => {
      if (window.innerWidth >= 840) {
        paletteCollapsedDesktop = !paletteCollapsedDesktop;
        el("palettePanel").classList.toggle("collapsed", paletteCollapsedDesktop);
      } else {
        el("palettePanel").classList.add("open");
        el("paletteBackdrop").classList.add("show");
      }
    });
    el("paletteCloseBtn").addEventListener("click", closePalette);
    el("paletteBackdrop").addEventListener("click", closePalette);
    el("submitCancelBtn").addEventListener("click", () => {
      el("submitDialog").classList.remove("show");
      if (!cbtSubmitted && activeQuiz) {
        cbtPaused = false;
        cbtQStart = Date.now();
        syncTimersFromWallClock();
      }
    });
    el("submitConfirmBtn").addEventListener("click", finalizeTimedTest);

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && activeQuiz && !cbtSubmitted) {
        syncTimersFromWallClock();
      }
    });

    // Scorecard review filters & slowest sort
    document.querySelectorAll("[data-rev-filter]").forEach((btn) => btn.addEventListener("click", () => {
      const f = btn.dataset.revFilter;
      if (f === "slowest") {
        resSortSlowest = !resSortSlowest;
        btn.classList.toggle("active", resSortSlowest);
      } else {
        resReviewFilter = f;
        document.querySelectorAll("[data-rev-filter]").forEach((x) => {
          if (x.dataset.revFilter !== "slowest") x.classList.toggle("active", x === btn);
        });
      }
      renderScorecardReview();
    }));

    // Scorecard Actions
    el("resBackBtn").addEventListener("click", () => { showScreen("homeScreen"); switchTab("performance"); });
    el("resNewTestBtn").addEventListener("click", () => { showScreen("homeScreen"); switchTab("tests"); });
    el("resLaunchErrorLabBtn").addEventListener("click", () => openUntimedWorkspace(lastMissedQuestions, 0));

    // Error Lab Controls
    document.querySelectorAll("[data-err-status]").forEach((b) => b.addEventListener("click", () => {
      errStatusFilter = b.dataset.errStatus;
      document.querySelectorAll("[data-err-status]").forEach((x) => x.classList.toggle("active", x === b));
      loadErrorLab();
    }));
    el("errSubjectFilter").addEventListener("change", loadErrorLab);
    el("errDiffFilter").addEventListener("change", loadErrorLab);
    el("errSearchInput").addEventListener("input", () => {
      if (errSearchTimer) clearTimeout(errSearchTimer);
      errSearchTimer = setTimeout(loadErrorLab, 280);
    });
    el("openUntimedSessionBtn").addEventListener("click", () => openUntimedWorkspace(errItems, 0));
    el("untimedCloseBtn").addEventListener("click", () => {
      stopErrorStopwatch();
      el("untimedDialog").classList.remove("show");
      if (activeTab === "errors") loadErrorLab();
    });
    el("untimedPrevBtn").addEventListener("click", () => {
      stopErrorStopwatch();
      if (untimedIdx > 0) { untimedIdx--; renderUntimedItem(); }
    });
    el("untimedNextBtn").addEventListener("click", () => {
      stopErrorStopwatch();
      if (untimedIdx < untimedQueue.length - 1) { untimedIdx++; renderUntimedItem(); }
      else { el("untimedDialog").classList.remove("show"); if (activeTab === "errors") loadErrorLab(); }
    });

    el("customCountInput")?.addEventListener("input", () => {
      const v = parseInt(el("customCountInput").value, 10);
      if (!isNaN(v) && v >= 5 && v <= 100) {
        launcherCount = v;
        renderCountChips();
        updatePreviewPill();
      }
    });

    document.querySelectorAll("[data-lb-sort]").forEach((btn) => btn.addEventListener("click", () => {
      lbSortKey = btn.dataset.lbSort;
      document.querySelectorAll("[data-lb-sort]").forEach((x) => x.classList.toggle("active", x === btn));
      renderLeaderboard();
    }));

    window.addEventListener("online", flushPendingQueue);
  }

  /* ---------- Class Leaderboard (Ranks Tab) ---------- */
  async function loadLeaderboard() {
    const tbody = el("lbTableBody");
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="empty-state">Loading rankings...</td></tr>`;
    try {
      const data = await apiPost({
        action: "getLeaderboard",
        rollNo: currentStudent ? currentStudent.rollNo : ""
      });
      lbRows = Array.isArray(data.rows) ? data.rows : [];
      renderLeaderboard();
    } catch (e) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="empty-state">${esc(e.message || "Could not load leaderboard.")}</td></tr>`;
    }
  }

  function renderLeaderboard() {
    const sorted = lbRows.slice().sort((a, b) => {
      if (lbSortKey === "netScorePct") {
        return (b.netScorePct - a.netScorePct) || (b.netMarks - a.netMarks) || (b.accuracy - a.accuracy);
      }
      return (b.netMarks - a.netMarks) || (b.netScorePct - a.netScorePct) || (b.accuracy - a.accuracy);
    }).map((r, i) => Object.assign({}, r, { displayRank: i + 1 }));

    const standing = el("lbStandingBanner");
    if (standing) {
      const me = sorted.find((r) => r.isCurrentUser);
      if (me) {
        const leader = sorted[0];
        const gap = lbSortKey === "netScorePct"
          ? `${fmtNum(Math.max(0, leader.netScorePct - me.netScorePct))}% behind Rank #1`
          : `${fmtNum(Math.max(0, leader.netMarks - me.netMarks))} marks behind Rank #1`;
        standing.innerHTML = `<span>You are <strong>Rank #${me.displayRank}</strong> &bull; ${me.displayRank === 1 ? "Leading the class!" : gap}</span><span class="tabular">${fmtNum(me.netMarks)} marks (${fmtNum(me.netScorePct)}%)</span>`;
        standing.classList.add("show");
      } else {
        standing.classList.remove("show");
      }
    }

    const pod = el("lbPodiumGrid");
    if (pod) {
      pod.innerHTML = sorted.slice(0, 3).map((r) => `
        <div class="podium-card rank-${r.displayRank}">
          <span class="tonal-pill">#${r.displayRank}</span>
          <div class="title-medium">${esc(r.studentName)}</div>
          <div class="label-small" style="opacity:0.8;">${esc(r.maskedId)}</div>
          <div class="headline-small tabular">${lbSortKey === "netScorePct" ? fmtNum(r.netScorePct) + "%" : fmtNum(r.netMarks)}</div>
          <div class="label-small tabular" style="opacity:0.85;">${r.testsTaken} tests &bull; ${fmtNum(r.accuracy)}% acc</div>
        </div>`).join("");
    }

    const tbody = el("lbTableBody");
    if (tbody) {
      tbody.innerHTML = sorted.map((r) => `
        <tr class="${r.isCurrentUser ? "lb-you-row" : ""}">
          <td class="tabular"><strong>#${r.displayRank}</strong></td>
          <td>${esc(r.studentName)}${r.isCurrentUser ? ` <span class="tonal-pill primary">You</span>` : ""}<div class="label-small" style="opacity:0.75;">${esc(r.maskedId)}</div></td>
          <td class="tabular">${r.testsTaken}</td>
          <td class="tabular">${r.correct} / ${r.incorrect}</td>
          <td class="tabular"><strong>${fmtNum(r.netMarks)}</strong> / ${fmtNum(r.maxMarks)}</td>
          <td class="tabular">${fmtNum(r.netScorePct)}%</td>
          <td class="tabular">${fmtNum(r.accuracy)}%</td>
          <td class="tabular">${r.avgSecPerQ > 0 ? fmtNum(r.avgSecPerQ) + "s/Q" : "—"}</td>
        </tr>`).join("") || `<tr><td colspan="8" class="empty-state">No active students ranked yet.</td></tr>`;
    }
  }

  async function init() {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    currentStudent = readJson(STORAGE.student, null);
    updateProfileUI();
    bindEvents();
    renderPendingBanner();
    flushPendingQueue();
    await loadBootstrap();
  }

  init();
})();
