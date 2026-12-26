/* OSSSC MPHW(F) CBT Practice Portal — Pure Web Application (Zero chrome.* APIs) */
(() => {
  const CFG = window.PORTAL_CONFIG || {};
  const RAW_WEB_APP_URL = String(CFG.WEB_APP_URL || "").trim();
  const IS_WEB_APP_CONFIGURED =
    RAW_WEB_APP_URL.length > 0 &&
    !RAW_WEB_APP_URL.includes("PASTE_YOUR_GOOGLE_APPS_SCRIPT") &&
    !RAW_WEB_APP_URL.includes("YOUR_DEPLOYMENT_ID") &&
    /^https:\/\/script\.google\.com\//i.test(RAW_WEB_APP_URL);
  const WEB_APP_URL = IS_WEB_APP_CONFIGURED ? RAW_WEB_APP_URL : "";
  const ENABLE_SHEET_TESTS = CFG.ENABLE_SHEET_TESTS !== false;
  const DEFAULT_NEG = typeof CFG.DEFAULT_NEGATIVE_MARKING === "number" ? CFG.DEFAULT_NEGATIVE_MARKING : 0.25;
  const DEFAULT_MARKS = typeof CFG.DEFAULT_MARKS_PER_QUESTION === "number" ? CFG.DEFAULT_MARKS_PER_QUESTION : 1;

  const STORAGE = {
    theme: "ossscDarkMode",
    profile: "ossscStudentProfile",
    completed: "ossscCompletedTests",
    pendingQueue: "ossscPendingSyncQueue",
    sessionPrefix: "ossscActiveSession_"
  };

  const LETTERS = ["A", "B", "C", "D"];
  const ICON_MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  const ICON_SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';

  const el = (id) => document.getElementById(id);

  // State
  let catalog = [];
  let activeHomeFilter = "all";
  let currentTestKey = "";
  let currentQuiz = null;
  let currentStudent = { name: "", id: "" };
  let attemptId = "";
  let responses = [];
  let marked = [];
  let visited = [];
  let timeSpentMs = [];
  let currentIdx = 0;
  let remainingSec = 0;
  let totalDurationSec = 0;
  let activeQStartedAt = 0;
  let tickTimer = null;
  let autoSaveTimer = null;
  let isSubmitted = false;
  let lastResultPayload = null;
  let activeReviewFilter = "all";
  let sectionsMeta = []; // [{ name, firstIdx, count }]
  let paletteCollapsedDesktop = false;

  /* ---------- Safe Storage Helpers ---------- */
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function writeJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }
  function removeKey(key) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }

  /* ---------- Theme ---------- */
  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try {
      localStorage.setItem(STORAGE.theme, isDark ? "1" : "0");
    } catch (_) {}
    const html = isDark ? `${ICON_SUN}<span class="theme-label">Light</span>` : `${ICON_MOON}<span class="theme-label">Dark</span>`;
    ["homeThemeBtn", "preThemeBtn", "examThemeBtn", "resThemeBtn"].forEach((id) => {
      const b = el(id);
      if (b) {
        b.innerHTML = html;
        b.title = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
      }
    });
  }
  function toggleTheme() {
    applyTheme(document.documentElement.getAttribute("data-theme") !== "dark");
  }

  /* ---------- Utilities ---------- */
  function genUUID() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
  }

  function cleanSingleLine(str) {
    return String(str ?? "").replace(/\s+/g, " ").trim();
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function formatDurationLabel(sec) {
    const s = Math.max(0, Math.round(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    if (mins === 0) return `${rem}s`;
    if (rem === 0) return `${mins}m`;
    return `${mins}m ${rem}s`;
  }

  function formatNum(num) {
    const n = Number(num) || 0;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }

  function modeLabel(mode) {
    if (mode === "full_mock") return "Full Mock (100Q)";
    if (mode === "section_wise") return "Section-Wise";
    return "Topic-Wise";
  }

  function normalizeMode(rawMode, qCount) {
    const m = String(rawMode || "").trim().toLowerCase();
    if (m === "full_mock" || m === "full_length" || m === "mock") return "full_mock";
    if (m === "section_wise" || m === "section") return "section_wise";
    if (m === "topic_wise" || m === "topic") return "topic_wise";
    return qCount >= 80 ? "full_mock" : "topic_wise";
  }

  function showScreen(screenId) {
    ["homeScreen", "preExamScreen", "examScreen", "resultScreen"].forEach((id) => {
      const s = el(id);
      if (s) s.classList.toggle("active", id === screenId);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* ---------- Quiz Normalization (OSSSC_MPHWF_QUIZ_V1 + PRACTICESYNC_QUIZ_V1) ---------- */
  function resolveCorrectOptionIndex(q, optionCount) {
    if (typeof q.correctOption === "number" && q.correctOption >= 1 && q.correctOption <= optionCount) {
      return q.correctOption - 1;
    }
    if (typeof q.correctOption === "string" && /^\d+$/.test(q.correctOption.trim())) {
      const n = parseInt(q.correctOption.trim(), 10);
      if (n >= 1 && n <= optionCount) return n - 1;
    }
    if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < optionCount) {
      return q.correctIndex;
    }
    if (q.correctAnswer !== undefined && q.correctAnswer !== null) {
      const s = String(q.correctAnswer).trim().toUpperCase();
      const map = { A: 0, B: 1, C: 2, D: 3 };
      if (map[s] !== undefined && map[s] < optionCount) return map[s];
      if (/^\d+$/.test(s)) {
        const n = parseInt(s, 10);
        if (n >= 1 && n <= optionCount) return n - 1;
      }
    }
    return 0;
  }

  function normalizeQuiz(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.questions) || raw.questions.length === 0) {
      throw new Error("Invalid quiz JSON: missing non-empty 'questions' array.");
    }
    const isLegacy = raw.format === "PRACTICESYNC_QUIZ_V1";
    const questions = raw.questions.map((q, i) => {
      const opts = Array.isArray(q.options) ? q.options.map((o) => String(o ?? "").trim()).slice(0, 4) : [];
      if (opts.length < 2) throw new Error(`Question ${i + 1} must have at least 2 options.`);
      while (opts.length < 4) opts.push("");
      const correctIndex = resolveCorrectOptionIndex(q, opts.length);
      return {
        qNo: q.qNo !== undefined && q.qNo !== null ? q.qNo : i + 1,
        section: cleanSingleLine(q.section || q.subject || "ANM Syllabus Theory"),
        subject: cleanSingleLine(q.subject || raw.subject || "General"),
        unit: cleanSingleLine(q.unit || q.chapter || raw.chapter || ""),
        difficulty: cleanSingleLine(q.difficulty || ""),
        questionStyle: cleanSingleLine(q.questionStyle || ""),
        question: String(q.question || "").trim(),
        options: opts,
        correctIndex,
        correctOption: correctIndex + 1,
        solution: String(q.solution || "").trim()
      };
    });

    const totalQuestions = questions.length;
    const durationMinutes = Number(raw.durationMinutes) > 0
      ? Number(raw.durationMinutes)
      : (isLegacy ? totalQuestions : Math.max(10, Math.round(totalQuestions * 1.2)));
    const negativeMarking = typeof raw.negativeMarking === "number" && raw.negativeMarking >= 0
      ? raw.negativeMarking
      : DEFAULT_NEG;
    const marksPerQ = Number(raw.marksPerQuestion) > 0 ? Number(raw.marksPerQuestion) : DEFAULT_MARKS;
    const maxMarks = Number(raw.maxMarks) > 0 ? Number(raw.maxMarks) : totalQuestions * marksPerQ;
    const mode = isLegacy ? "topic_wise" : normalizeMode(raw.mode, totalQuestions);
    const testTitle = cleanSingleLine(raw.testTitle || raw.sourceName || raw.chapter || raw.title || "OSSSC Practice Test");

    // Build section distribution
    const sectionDistribution = {};
    questions.forEach((q) => {
      sectionDistribution[q.section] = (sectionDistribution[q.section] || 0) + 1;
    });

    return {
      format: isLegacy ? "PRACTICESYNC_QUIZ_V1" : (raw.format || "OSSSC_MPHWF_QUIZ_V1"),
      exam: cleanSingleLine(raw.exam || "OSSSC Multipurpose Health Worker (Female)"),
      mode,
      testTitle,
      totalQuestions,
      maxMarks,
      marksPerQuestion: marksPerQ,
      durationMinutes,
      negativeMarking,
      sectionDistribution,
      questions
    };
  }

  function buildSectionsMeta(quiz) {
    const map = new Map();
    quiz.questions.forEach((q, idx) => {
      if (!map.has(q.section)) {
        map.set(q.section, { name: q.section, firstIdx: idx, count: 1 });
      } else {
        map.get(q.section).count++;
      }
    });
    return Array.from(map.values());
  }

  /* ---------- Pending Offline Sync Queue ---------- */
  function getPendingQueue() {
    const q = readJson(STORAGE.pendingQueue, []);
    return Array.isArray(q) ? q : [];
  }
  function savePendingQueue(arr) {
    writeJson(STORAGE.pendingQueue, arr);
    renderHomePendingBanner();
  }
  function enqueuePendingPayload(payload) {
    const queue = getPendingQueue();
    if (!queue.some((item) => item.attemptId === payload.attemptId)) {
      queue.push(payload);
      savePendingQueue(queue);
    }
  }
  function removePendingPayload(id) {
    const next = getPendingQueue().filter((item) => item.attemptId !== id);
    savePendingQueue(next);
  }

  function renderHomePendingBanner() {
    const banner = el("homePendingSyncBanner");
    const text = el("homePendingSyncText");
    const btn = el("homeRetrySyncBtn");
    if (!banner || !text) return;
    if (!WEB_APP_URL) {
      text.textContent = "Setup needed: paste your Google Apps Script /exec URL in config.js to enable live Sheet tests and result sync.";
      if (btn) btn.style.display = "none";
      banner.classList.add("show");
      return;
    }
    const queue = getPendingQueue();
    if (queue.length > 0) {
      text.textContent = `${queue.length} completed test result${queue.length === 1 ? "" : "s"} waiting to sync to Google Sheets.`;
      if (btn) btn.style.display = "";
      banner.classList.add("show");
    } else {
      banner.classList.remove("show");
    }
  }

  async function postResultPayload(payload) {
    if (!WEB_APP_URL) {
      return { ok: false, noUrl: true, error: "WEB_APP_URL not configured" };
    }
    const res = await fetch(WEB_APP_URL, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const txt = await res.text();
    let json = null;
    try { json = JSON.parse(txt); } catch (_) {}
    if (!res.ok || !json || !json.ok) {
      throw new Error((json && json.error) || `HTTP ${res.status}`);
    }
    return json;
  }

  async function retryPendingQueue() {
    if (!WEB_APP_URL || !navigator.onLine) return;
    const queue = getPendingQueue();
    if (queue.length === 0) return;
    const btn = el("homeRetrySyncBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Syncing..."; }
    for (const item of [...queue]) {
      try {
        await postResultPayload(item);
        removePendingPayload(item.attemptId);
      } catch (_) {
        // Keep in queue for next retry
      }
    }
    if (btn) { btn.disabled = false; btn.textContent = "Retry Sync Now"; }
    renderHomePendingBanner();
  }

  /* ---------- Catalog Loading ---------- */
  async function loadCatalog() {
    const items = [];
    // 1. Static catalog from ./tests/index.json
    try {
      const res = await fetch("./tests/index.json?v=" + Date.now(), { cache: "no-store" });
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          list.forEach((t) => {
            if (t && t.slug) {
              items.push({
                key: `static:${t.slug}`,
                source: "static",
                slug: t.slug,
                testTitle: t.testTitle || t.title || t.slug,
                mode: normalizeMode(t.mode, t.totalQuestions || 25),
                totalQuestions: Number(t.totalQuestions) || 25,
                durationMinutes: Number(t.durationMinutes) || 30,
                negativeMarking: typeof t.negativeMarking === "number" ? t.negativeMarking : DEFAULT_NEG,
                description: t.description || ""
              });
            }
          });
        }
      }
    } catch (_) {}

    // 2. Dynamic tests from Google Sheet TEST-BANK
    if (ENABLE_SHEET_TESTS && WEB_APP_URL) {
      try {
        const res = await fetch(`${WEB_APP_URL}?action=listTests`, { method: "GET", redirect: "follow" });
        const data = await res.json();
        if (data && data.ok && Array.isArray(data.tests)) {
          data.tests.forEach((t) => {
            items.push({
              key: `sheet:${t.testId}`,
              source: "sheet",
              testId: t.testId,
              testTitle: t.testTitle || t.testId,
              mode: normalizeMode(t.mode, t.totalQuestions || 25),
              totalQuestions: Number(t.totalQuestions) || 25,
              durationMinutes: Number(t.durationMinutes) || 30,
              negativeMarking: typeof t.negativeMarking === "number" ? t.negativeMarking : DEFAULT_NEG,
              description: t.sectionsSummary || ""
            });
          });
        }
      } catch (_) {}
    }

    catalog = items;
    el("catalogStatusChip").textContent = `${catalog.length} Test${catalog.length === 1 ? "" : "s"} Available`;
    renderTestsGrid();
  }

  function renderTestsGrid() {
    const grid = el("testsGrid");
    const empty = el("testsEmpty");
    const completedMap = readJson(STORAGE.completed, {});
    const filtered = catalog.filter((t) => activeHomeFilter === "all" || t.mode === activeHomeFilter);

    grid.innerHTML = "";
    if (filtered.length === 0) {
      empty.style.display = "block";
      return;
    }
    empty.style.display = "none";

    filtered.forEach((t) => {
      const done = completedMap[t.key];
      const savedSession = readJson(STORAGE.sessionPrefix + t.key, null);
      const card = document.createElement("article");
      card.className = "test-card";

      const badgeHtml = done
        ? `<span class="completion-badge">Completed &bull; ${escapeHtml(formatNum(done.netScore))} / ${escapeHtml(formatNum(done.maxMarks))}</span>`
        : (savedSession && !savedSession.isSubmitted ? `<span class="resume-badge">In Progress</span>` : "");

      card.innerHTML = `
        <div class="test-card-top">
          <span class="mode-badge mode-${escapeHtml(t.mode)}">${escapeHtml(modeLabel(t.mode))}</span>
          ${badgeHtml || `<span class="source-tag">${t.source === "sheet" ? "Live Sheet" : "Built-in"}</span>`}
        </div>
        <h3>${escapeHtml(t.testTitle)}</h3>
        <div class="test-meta">
          <span>${t.totalQuestions} Qs</span>
          <span>${t.durationMinutes} mins</span>
          <span>+1 / &minus;${formatNum(t.negativeMarking)}</span>
        </div>
        ${t.description ? `<p style="font-size:12.5px; color:var(--md-sys-color-on-surface-variant);">${escapeHtml(t.description)}</p>` : ""}
        <div class="test-card-actions">
          <span style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant); font-weight:600;">${done ? `Best Acc: ${done.accuracy}%` : "Ready to start"}</span>
          <button type="button" class="btn btn-primary btn-sm">${savedSession ? "Continue" : (done ? "Reattempt" : "Start Test")}</button>
        </div>
      `;
      card.querySelector("button").addEventListener("click", () => openTestFromCatalog(t));
      grid.appendChild(card);
    });
  }

  async function openTestFromCatalog(entry) {
    try {
      if (entry.source === "sheet") {
        await loadAndShowPreExamBySheetId(entry.testId);
      } else {
        await loadAndShowPreExamBySlug(entry.slug);
      }
    } catch (err) {
      alert("Could not load test: " + (err.message || err));
    }
  }

  async function loadAndShowPreExamBySlug(slug) {
    currentTestKey = `static:${slug}`;
    const res = await fetch(`./tests/${encodeURIComponent(slug)}.json?v=` + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error(`Test "${slug}" not found.`);
    const raw = await res.json();
    currentQuiz = normalizeQuiz(raw);
    renderPreExam();
  }

  async function loadAndShowPreExamBySheetId(testId) {
    if (!WEB_APP_URL) {
      throw new Error("WEB_APP_URL is not configured in config.js.");
    }
    currentTestKey = `sheet:${testId}`;
    const res = await fetch(`${WEB_APP_URL}?action=getTest&testId=${encodeURIComponent(testId)}`, { method: "GET", redirect: "follow" });
    const data = await res.json();
    if (!data || !data.ok || !data.quiz) {
      throw new Error((data && data.error) || `Sheet test "${testId}" could not be loaded.`);
    }
    currentQuiz = normalizeQuiz(data.quiz);
    renderPreExam();
  }

  /* ---------- Pre-Exam Screen ---------- */
  function renderPreExam() {
    if (!currentQuiz) return;
    sectionsMeta = buildSectionsMeta(currentQuiz);

    const badge = el("preModeBadge");
    badge.className = `mode-badge mode-${currentQuiz.mode}`;
    badge.textContent = modeLabel(currentQuiz.mode);
    el("preTestTitle").textContent = currentQuiz.testTitle;
    el("preTotalQ").textContent = String(currentQuiz.totalQuestions);
    el("preDuration").textContent = `${currentQuiz.durationMinutes} min`;
    el("preMaxMarks").textContent = formatNum(currentQuiz.maxMarks);
    el("preMarking").textContent = `+${formatNum(currentQuiz.marksPerQuestion)} / −${formatNum(currentQuiz.negativeMarking)}`;
    el("preNegInline").textContent = formatNum(currentQuiz.negativeMarking);

    const tbody = el("preSectionTbody");
    tbody.innerHTML = "";
    sectionsMeta.forEach((s) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(s.name)}</td><td style="text-align:right; font-weight:700;">${s.count}</td>`;
      tbody.appendChild(tr);
    });

    // Prefill saved student profile
    const savedProfile = readJson(STORAGE.profile, { name: "", id: "" });
    if (!el("studentNameInput").value) el("studentNameInput").value = savedProfile.name || "";
    if (!el("studentIdInput").value) el("studentIdInput").value = savedProfile.id || "";
    el("preFormError").classList.remove("show");

    // Check unfinished saved session
    const savedSession = readJson(STORAGE.sessionPrefix + currentTestKey, null);
    if (savedSession && Array.isArray(savedSession.responses) && savedSession.responses.length === currentQuiz.totalQuestions && !savedSession.isSubmitted) {
      const ansCount = savedSession.responses.filter((r) => r !== null).length;
      el("resumeSummaryText").textContent = `Unfinished attempt found (${ansCount}/${currentQuiz.totalQuestions} answered, ${formatMMSS(savedSession.remainingSec)} left).`;
      el("resumeBox").classList.add("show");
      el("normalStartRow").style.display = "none";
    } else {
      el("resumeBox").classList.remove("show");
      el("normalStartRow").style.display = "flex";
    }

    showScreen("preExamScreen");
  }

  function validateStudentProfile() {
    const name = el("studentNameInput").value.trim();
    const id = el("studentIdInput").value.trim().replace(/\s+/g, " ");
    const err = el("preFormError");
    if (!name || name.length < 2) {
      err.textContent = "Please enter your full name to start the exam.";
      err.classList.add("show");
      el("studentNameInput").focus();
      return false;
    }
    if (!id || id.length < 3) {
      err.textContent = "Please enter your Student ID or Mobile Number.";
      err.classList.add("show");
      el("studentIdInput").focus();
      return false;
    }
    err.classList.remove("show");
    currentStudent = { name, id };
    writeJson(STORAGE.profile, currentStudent);
    return true;
  }

  /* ---------- Exam Engine ---------- */
  function startNewExam() {
    if (!validateStudentProfile()) return;
    const n = currentQuiz.totalQuestions;
    attemptId = genUUID();
    responses = new Array(n).fill(null);
    marked = new Array(n).fill(false);
    visited = new Array(n).fill(false);
    timeSpentMs = new Array(n).fill(0);
    currentIdx = 0;
    totalDurationSec = currentQuiz.durationMinutes * 60;
    remainingSec = totalDurationSec;
    isSubmitted = false;
    activeQStartedAt = Date.now();
    saveSessionState();
    enterExamScreen();
  }

  function resumeSavedExam() {
    if (!validateStudentProfile()) return;
    const s = readJson(STORAGE.sessionPrefix + currentTestKey, null);
    if (!s) {
      startNewExam();
      return;
    }
    attemptId = s.attemptId || genUUID();
    responses = s.responses;
    marked = s.marked;
    visited = s.visited;
    timeSpentMs = s.timeSpentMs;
    currentIdx = Math.min(Math.max(0, s.currentIdx || 0), currentQuiz.totalQuestions - 1);
    totalDurationSec = currentQuiz.durationMinutes * 60;
    remainingSec = Math.max(1, Number(s.remainingSec) || totalDurationSec);
    isSubmitted = false;
    activeQStartedAt = Date.now();
    enterExamScreen();
  }

  function enterExamScreen() {
    el("examTitleCrumb").textContent = currentQuiz.testTitle;
    el("qMarksTag").textContent = `+${formatNum(currentQuiz.marksPerQuestion)} / −${formatNum(currentQuiz.negativeMarking)}`;
    showScreen("examScreen");
    renderSectionBar();
    renderQuestion();
    renderPalette();
    updateTimerDisplay();

    if (tickTimer) clearInterval(tickTimer);
    if (autoSaveTimer) clearInterval(autoSaveTimer);
    tickTimer = setInterval(onTick, 1000);
    autoSaveTimer = setInterval(saveSessionState, 5000);
  }

  function flushActiveQuestionTime() {
    if (isSubmitted || activeQStartedAt <= 0) return;
    const now = Date.now();
    const delta = Math.max(0, now - activeQStartedAt);
    timeSpentMs[currentIdx] = (timeSpentMs[currentIdx] || 0) + delta;
    activeQStartedAt = now;
  }

  function saveSessionState() {
    if (!currentQuiz || isSubmitted || !currentTestKey) return;
    flushActiveQuestionTime();
    writeJson(STORAGE.sessionPrefix + currentTestKey, {
      attemptId,
      responses,
      marked,
      visited,
      timeSpentMs,
      remainingSec,
      currentIdx,
      isSubmitted: false,
      updatedAt: Date.now()
    });
  }

  function onTick() {
    if (isSubmitted) return;
    remainingSec = Math.max(0, remainingSec - 1);
    updateTimerDisplay();
    if (remainingSec <= 0) {
      finalizeSubmission();
    }
  }

  function updateTimerDisplay() {
    const pill = el("examTimerPill");
    pill.textContent = formatMMSS(remainingSec);
    pill.classList.toggle("warn", remainingSec <= 300);
  }

  function renderSectionBar() {
    const bar = el("sectionBar");
    if (sectionsMeta.length <= 1) {
      bar.classList.remove("show");
      bar.innerHTML = "";
      return;
    }
    const currentSec = currentQuiz.questions[currentIdx].section;
    bar.innerHTML = "";
    sectionsMeta.forEach((sec) => {
      let attempted = 0;
      currentQuiz.questions.forEach((q, idx) => {
        if (q.section === sec.name && responses[idx] !== null) attempted++;
      });
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sec-pill" + (sec.name === currentSec ? " active" : "");
      btn.innerHTML = `<span>${escapeHtml(sec.name)}</span><span class="sec-cnt">${attempted}/${sec.count}</span>`;
      btn.addEventListener("click", () => goToQuestion(sec.firstIdx));
      bar.appendChild(btn);
    });
    bar.classList.add("show");
  }

  function renderQuestion() {
    const q = currentQuiz.questions[currentIdx];
    visited[currentIdx] = true;

    el("qNumBadge").textContent = `Q.${q.qNo}`;
    el("qSubTag").textContent = q.subject ? `${q.section} • ${q.subject}` : q.section;
    el("qText").textContent = q.question;

    // Strictly hide difficulty & solution during live exam
    const list = el("optionsList");
    list.innerHTML = "";
    const sel = responses[currentIdx];
    q.options.forEach((optText, i) => {
      if (!optText && i >= 2) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt-card" + (sel === i ? " selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", sel === i ? "true" : "false");
      btn.innerHTML = `
        <span class="opt-badge">${LETTERS[i] || i + 1}</span>
        <span class="opt-text">${escapeHtml(optText)}</span>
        <span class="opt-radio" aria-hidden="true"></span>
      `;
      btn.addEventListener("click", () => {
        responses[currentIdx] = i;
        renderQuestion();
        renderPalette();
        renderSectionBar();
        saveSessionState();
      });
      list.appendChild(btn);
    });

    el("prevBtn").disabled = currentIdx === 0;
    const isLast = currentIdx === currentQuiz.totalQuestions - 1;
    el("saveNextBtn").textContent = isLast ? "Submit" : "Save & Next";
    const mkBtn = el("markBtn");
    mkBtn.classList.toggle("active", Boolean(marked[currentIdx]));
    mkBtn.textContent = marked[currentIdx] ? "Unmark" : "Mark";
  }

  function renderPalette() {
    const n = currentQuiz.totalQuestions;
    const ansTotal = responses.filter((r) => r !== null).length;
    el("paletteProgressText").textContent = `${ansTotal}/${n}`;

    const grid = el("paletteGrid");
    grid.innerHTML = "";
    for (let i = 0; i < n; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isAns = responses[i] !== null;
      const isMk = Boolean(marked[i]);
      let cls = "pal-tile";
      if (isAns && isMk) cls += " st-marked-answered";
      else if (isMk) cls += " st-marked";
      else if (isAns) cls += " st-answered";
      else if (visited[i]) cls += " st-not-answered";
      if (i === currentIdx) cls += " current";
      btn.className = cls;
      btn.textContent = String(i + 1);
      btn.addEventListener("click", () => {
        goToQuestion(i);
        if (window.innerWidth <= 900) closePaletteDrawer();
      });
      grid.appendChild(btn);
    }
  }

  function goToQuestion(idx) {
    if (idx < 0 || idx >= currentQuiz.totalQuestions) return;
    flushActiveQuestionTime();
    currentIdx = idx;
    activeQStartedAt = Date.now();
    renderQuestion();
    renderPalette();
    renderSectionBar();
    saveSessionState();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openPaletteDrawer() {
    if (window.innerWidth > 900) {
      paletteCollapsedDesktop = !paletteCollapsedDesktop;
      el("palettePanel").classList.toggle("collapsed", paletteCollapsedDesktop);
      el("cbtLayout").classList.toggle("palette-collapsed", paletteCollapsedDesktop);
    } else {
      el("palettePanel").classList.add("open");
      el("paletteBackdrop").classList.add("show");
    }
  }
  function closePaletteDrawer() {
    el("palettePanel").classList.remove("open");
    el("paletteBackdrop").classList.remove("show");
  }

  /* ---------- Submit & Scoring ---------- */
  function openSubmitModal() {
    flushActiveQuestionTime();
    const ans = responses.filter((r) => r !== null).length;
    const mk = marked.filter(Boolean).length;
    const un = currentQuiz.totalQuestions - ans;
    el("modAnswered").textContent = String(ans);
    el("modMarked").textContent = String(mk);
    el("modUnanswered").textContent = String(un);
    el("submitModal").classList.add("show");
  }
  function closeSubmitModal() {
    el("submitModal").classList.remove("show");
  }

  function computeAnalytics() {
    const marksPerQ = currentQuiz.marksPerQuestion;
    const neg = currentQuiz.negativeMarking;
    let correct = 0, wrong = 0, skipped = 0;
    const secStats = {};
    const qRows = [];

    currentQuiz.questions.forEach((q, i) => {
      const sel = responses[i];
      const status = sel === null ? "Skipped" : (sel === q.correctIndex ? "Correct" : "Incorrect");
      if (status === "Correct") correct++;
      else if (status === "Incorrect") wrong++;
      else skipped++;

      if (!secStats[q.section]) {
        secStats[q.section] = { section: q.section, correct: 0, wrong: 0, skipped: 0, total: 0 };
      }
      secStats[q.section].total++;
      if (status === "Correct") secStats[q.section].correct++;
      else if (status === "Incorrect") secStats[q.section].wrong++;
      else secStats[q.section].skipped++;

      const timeSec = Math.round((timeSpentMs[i] || 0) / 1000);
      qRows.push({
        qNo: q.qNo,
        section: q.section,
        subject: q.subject,
        unit: q.unit,
        difficulty: q.difficulty,
        questionStyle: q.questionStyle,
        selected: sel === null ? "" : sel + 1,
        correctOption: q.correctIndex + 1,
        status,
        timeSec
      });
    });

    const attempted = correct + wrong;
    const grossMarks = +(correct * marksPerQ).toFixed(2);
    const negativeMarks = +(wrong * neg).toFixed(2);
    const netScore = +(grossMarks - negativeMarks).toFixed(2);
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const totalTimeSec = Math.max(0, totalDurationSec - remainingSec);

    const sectionBreakdown = Object.values(secStats).map((s) => {
      const sScore = +(s.correct * marksPerQ - s.wrong * neg).toFixed(2);
      const sAtt = s.correct + s.wrong;
      const sAcc = sAtt > 0 ? Math.round((s.correct / sAtt) * 100) : 0;
      return { ...s, score: sScore, accuracy: sAcc };
    });

    const getSecScore = (keyword) => {
      const found = sectionBreakdown.find((s) => s.section.toLowerCase().includes(keyword));
      return found ? found.score : "";
    };

    const payload = {
      action: "submitResult",
      attemptId,
      submittedAt: new Date().toISOString(),
      studentName: currentStudent.name,
      studentId: currentStudent.id,
      testTitle: currentQuiz.testTitle,
      mode: currentQuiz.mode,
      totalQuestions: currentQuiz.totalQuestions,
      attempted,
      correct,
      wrong,
      skipped,
      grossMarks,
      negativeMarks,
      netScore,
      maxMarks: currentQuiz.maxMarks,
      accuracy,
      timeTakenSec: totalTimeSec,
      timeTakenFormatted: formatMMSS(totalTimeSec),
      sectionScores: {
        anmTheory: getSecScore("theory"),
        practical: getSecScore("practical"),
        arithmetic: getSecScore("arithmetic"),
        english: getSecScore("english")
      },
      sectionBreakdown,
      questions: qRows
    };
    return payload;
  }

  function finalizeSubmission() {
    if (isSubmitted) return;
    isSubmitted = true;
    closeSubmitModal();
    closePaletteDrawer();
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (autoSaveTimer) { clearInterval(autoSaveTimer); autoSaveTimer = null; }
    flushActiveQuestionTime();
    removeKey(STORAGE.sessionPrefix + currentTestKey);

    lastResultPayload = computeAnalytics();

    // Save local completion badge
    const completed = readJson(STORAGE.completed, {});
    completed[currentTestKey] = {
      netScore: lastResultPayload.netScore,
      maxMarks: lastResultPayload.maxMarks,
      accuracy: lastResultPayload.accuracy,
      completedAt: lastResultPayload.submittedAt
    };
    writeJson(STORAGE.completed, completed);

    renderResultScreen(lastResultPayload);
    showScreen("resultScreen");
    syncCurrentResult();
  }

  function setSyncPill(cls, text, showRetry) {
    const pill = el("resSyncPill");
    const retryBtn = el("resRetrySyncBtn");
    pill.className = "sync-pill " + cls;
    pill.textContent = text;
    retryBtn.style.display = showRetry ? "inline-flex" : "none";
  }

  async function syncCurrentResult() {
    if (!lastResultPayload) return;
    if (!WEB_APP_URL) {
      setSyncPill("warn", "Local mode (WEB_APP_URL not set)", false);
      return;
    }
    setSyncPill("", "Syncing result...", false);
    try {
      const res = await postResultPayload(lastResultPayload);
      removePendingPayload(lastResultPayload.attemptId);
      setSyncPill("ok", res.duplicate ? "Already Synced" : "Synced to Sheet", false);
    } catch (_) {
      enqueuePendingPayload(lastResultPayload);
      setSyncPill("err", "Offline / Sync failed (saved locally)", true);
    }
  }

  function renderResultScreen(p) {
    el("resModeBadge").className = `mode-badge mode-${p.mode}`;
    el("resModeBadge").textContent = modeLabel(p.mode);
    el("resTestTitle").textContent = p.testTitle;
    el("resStudentLine").textContent = `${p.studentName} (${p.studentId})`;
    el("resNetScore").textContent = formatNum(p.netScore);
    el("resAccuracyPct").textContent = `${p.accuracy}% Acc`;
    el("resMaxMarksNote").textContent = `Out of ${formatNum(p.maxMarks)} marks`;

    el("kpiGross").textContent = formatNum(p.grossMarks);
    el("kpiNeg").textContent = p.negativeMarks > 0 ? `−${formatNum(p.negativeMarks)}` : "0";
    el("kpiCorrect").textContent = String(p.correct);
    el("kpiWrong").textContent = String(p.wrong);
    el("kpiSkipped").textContent = String(p.skipped);
    el("kpiTime").textContent = p.timeTakenFormatted;

    // Donut arcs (r=48, circumference ~ 301.59)
    const C = 2 * Math.PI * 48;
    const total = Math.max(1, p.totalQuestions);
    const corLen = (p.correct / total) * C;
    const wrgLen = (p.wrong / total) * C;
    const cArc = el("donutCorrectArc");
    const wArc = el("donutWrongArc");
    cArc.setAttribute("stroke-dasharray", `${corLen} ${C}`);
    cArc.setAttribute("stroke-dashoffset", "0");
    wArc.setAttribute("stroke-dasharray", `${wrgLen} ${C}`);
    wArc.setAttribute("stroke-dashoffset", String(-corLen));

    // Section breakdown table
    const tbody = el("resSectionTbody");
    tbody.innerHTML = "";
    p.sectionBreakdown.forEach((s) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHtml(s.section)}</strong></td>
        <td style="color:var(--md-sys-color-success); font-weight:700;">${s.correct}</td>
        <td style="color:var(--md-sys-color-error); font-weight:700;">${s.wrong}</td>
        <td>${s.skipped}</td>
        <td><strong>${formatNum(s.score)}</strong></td>
        <td>${s.accuracy}%</td>
      `;
      tbody.appendChild(tr);
    });

    // Review tab counts
    el("revCntAll").textContent = String(p.totalQuestions);
    el("revCntCorrect").textContent = String(p.correct);
    el("revCntIncorrect").textContent = String(p.wrong);
    el("revCntSkipped").textContent = String(p.skipped);
    activeReviewFilter = "all";
    document.querySelectorAll("[data-review-filter]").forEach((t) => {
      t.classList.toggle("active", t.dataset.reviewFilter === "all");
    });
    renderSolutionList();
  }

  function renderSolutionList() {
    const wrap = el("reviewList");
    wrap.innerHTML = "";
    const filtered = currentQuiz.questions
      .map((q, i) => ({ q, i, sel: responses[i], timeSec: Math.round((timeSpentMs[i] || 0) / 1000) }))
      .filter(({ q, sel }) => {
        if (activeReviewFilter === "correct") return sel === q.correctIndex;
        if (activeReviewFilter === "incorrect") return sel !== null && sel !== q.correctIndex;
        if (activeReviewFilter === "skipped") return sel === null;
        return true;
      });

    if (filtered.length === 0) {
      wrap.innerHTML = `<div class="empty-state">No questions in this category.</div>`;
      return;
    }

    filtered.forEach(({ q, sel, timeSec }) => {
      const isCorrect = sel === q.correctIndex;
      const isWrong = sel !== null && sel !== q.correctIndex;
      const stCls = isCorrect ? "rs-correct" : (isWrong ? "rs-wrong" : "rs-skipped");
      const stLbl = isCorrect ? "Correct" : (isWrong ? "Incorrect" : "Skipped");

      const metaParts = [q.subject, q.unit, q.questionStyle].filter(Boolean).join(" • ");
      const diffBadge = q.difficulty ? `<span class="diff-badge diff-${escapeHtml(q.difficulty)}">${escapeHtml(q.difficulty)}</span>` : "";

      const optsHtml = q.options.map((opt, idx) => {
        if (!opt && idx >= 2) return "";
        let cls = "opt-card";
        if (idx === q.correctIndex) cls += " is-correct";
        else if (sel === idx && idx !== q.correctIndex) cls += " is-wrong";
        return `
          <div class="${cls}" style="cursor:default;">
            <span class="opt-badge">${LETTERS[idx] || idx + 1}</span>
            <span class="opt-text">${escapeHtml(opt)}</span>
            <span class="opt-radio"></span>
          </div>
        `;
      }).join("");

      const solLines = (q.solution || "No detailed explanation provided.")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => `<li>${escapeHtml(l)}</li>`)
        .join("");

      const card = document.createElement("article");
      card.className = "review-card";
      card.innerHTML = `
        <div class="q-header">
          <div class="q-header-left">
            <span class="q-num-badge">Q.${escapeHtml(q.qNo)}</span>
            <span class="review-status-pill ${stCls}">${stLbl}</span>
            ${diffBadge}
            <span class="marks-tag">Time: ${formatDurationLabel(timeSec)}</span>
          </div>
        </div>
        ${metaParts ? `<p style="font-size:12px; font-weight:600; color:var(--md-sys-color-on-surface-variant); margin-bottom:8px;">${escapeHtml(metaParts)}</p>` : ""}
        <div class="q-text" style="font-size:15px;">${escapeHtml(q.question)}</div>
        <div class="options-list">${optsHtml}</div>
        <div class="solution-box">
          <h4>Solution (Correct Option: ${LETTERS[q.correctIndex] || q.correctIndex + 1})</h4>
          <ul class="solution-lines">${solLines}</ul>
        </div>
      `;
      wrap.appendChild(card);
    });
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    ["homeThemeBtn", "preThemeBtn", "examThemeBtn", "resThemeBtn"].forEach((id) => {
      const b = el(id);
      if (b) b.addEventListener("click", toggleTheme);
    });

    document.querySelectorAll(".filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeHomeFilter = pill.dataset.filter;
        document.querySelectorAll(".filter-pill").forEach((p) => p.classList.toggle("active", p === pill));
        renderTestsGrid();
      });
    });

    el("homeRetrySyncBtn").addEventListener("click", retryPendingQueue);
    el("preBackBtn").addEventListener("click", goHome);
    el("preCancelBtn").addEventListener("click", goHome);
    el("startExamBtn").addEventListener("click", startNewExam);
    el("resumeAttemptBtn").addEventListener("click", resumeSavedExam);
    el("startFreshBtn").addEventListener("click", () => {
      removeKey(STORAGE.sessionPrefix + currentTestKey);
      startNewExam();
    });

    el("paletteToggleBtn").addEventListener("click", openPaletteDrawer);
    el("paletteCloseBtn").addEventListener("click", closePaletteDrawer);
    el("paletteBackdrop").addEventListener("click", closePaletteDrawer);
    el("topSubmitBtn").addEventListener("click", openSubmitModal);
    el("paletteSubmitBtn").addEventListener("click", () => {
      closePaletteDrawer();
      openSubmitModal();
    });

    el("prevBtn").addEventListener("click", () => goToQuestion(currentIdx - 1));
    el("markBtn").addEventListener("click", () => {
      marked[currentIdx] = !marked[currentIdx];
      renderQuestion();
      renderPalette();
      saveSessionState();
    });
    el("clearBtn").addEventListener("click", () => {
      responses[currentIdx] = null;
      renderQuestion();
      renderPalette();
      renderSectionBar();
      saveSessionState();
    });
    el("saveNextBtn").addEventListener("click", () => {
      if (currentIdx === currentQuiz.totalQuestions - 1) openSubmitModal();
      else goToQuestion(currentIdx + 1);
    });

    el("cancelSubmitBtn").addEventListener("click", closeSubmitModal);
    el("confirmSubmitBtn").addEventListener("click", finalizeSubmission);

    el("resHomeBtn").addEventListener("click", goHome);
    el("resRetrySyncBtn").addEventListener("click", syncCurrentResult);
    el("reattemptBtn").addEventListener("click", () => {
      removeKey(STORAGE.sessionPrefix + currentTestKey);
      renderPreExam();
    });
    el("jumpToSolutionsBtn").addEventListener("click", () => {
      el("solutionsAnchor").scrollIntoView({ behavior: "smooth" });
    });

    document.querySelectorAll("[data-review-filter]").forEach((tab) => {
      tab.addEventListener("click", () => {
        activeReviewFilter = tab.dataset.reviewFilter;
        document.querySelectorAll("[data-review-filter]").forEach((t) => t.classList.toggle("active", t === tab));
        renderSolutionList();
      });
    });

    window.addEventListener("beforeunload", () => {
      if (!isSubmitted && currentQuiz && el("examScreen").classList.contains("active")) {
        saveSessionState();
      }
    });
    window.addEventListener("online", retryPendingQueue);
  }

  function goHome() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (autoSaveTimer) { clearInterval(autoSaveTimer); autoSaveTimer = null; }
    if (window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    showScreen("homeScreen");
    renderHomePendingBanner();
    renderTestsGrid();
  }

  async function init() {
    // Apply configured portal titles
    if (CFG.PORTAL_TITLE) {
      document.title = CFG.PORTAL_TITLE;
      el("homePortalTitle").textContent = CFG.PORTAL_TITLE;
      el("heroPortalHeading").textContent = CFG.PORTAL_TITLE;
    }
    if (CFG.INSTITUTE_NAME) {
      el("homeInstituteName").textContent = CFG.INSTITUTE_NAME;
    }

    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    bindEvents();
    renderHomePendingBanner();
    retryPendingQueue();

    // Direct URL routing
    const params = new URLSearchParams(window.location.search);
    const slug = params.get("test");
    const sheetTestId = params.get("sheetTest");
    try {
      if (slug) {
        await loadAndShowPreExamBySlug(slug);
        return;
      }
      if (sheetTestId) {
        await loadAndShowPreExamBySheetId(sheetTestId);
        return;
      }
    } catch (err) {
      alert("Direct test link failed: " + (err.message || err));
    }

    await loadCatalog();
  }

  init();
})();
