/* OSSSC MPHW(F) CBT Practice Portal v2.0 — Student Learning Portal (Zero chrome.* APIs) */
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
    verified: "ossscVerifiedStudentV2",
    completed: "ossscCompletedTests",
    pendingQueue: "ossscPendingSyncQueue",
    sessionPrefix: "ossscActiveSession_",
    syllabus: "ossscSyllabusProgressV2",
    bookmarks: "ossscSavedMistakesV2"
  };

  const LETTERS = ["A", "B", "C", "D"];
  const ICON_MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  const ICON_SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';

  const el = (id) => document.getElementById(id);
  const M = () => window.MotionUtils || {
    animateViewEnter() {},
    animateStagger() {},
    animatePop() {},
    animateBarWidth(node, pct) { if (node) node.style.width = `${pct}%`; },
    animateDrawerOpen() {}
  };

  // App State
  let catalog = [];
  let portalSettings = { requireRosterAuth: true, announcement: "", examDate: "", instituteName: "" };
  let activeTab = "tests";
  let activeHomeFilter = "all";
  let activeSylFilter = "all";
  let activeProgMode = "full_mock";
  let activeProgMetric = "score";
  let perfAttemptsCache = [];
  let unitStatsList = []; // live QUESTION-ANALYTICS + LEGACY-UNIT-COUNTS stats
  let errorSummary = { totalErrors: 0, pendingErrors: 0, resolvedErrors: 0, recoveryRate: 0 };
  let errorBankPending = [];
  let errSessionQueue = [];
  let errSessionIdx = 0;
  let errSessionConquered = 0;
  let errCurrentTry = 1;
  let errDimmedOpts = new Set();
  let errLocked = false;
  let sylExpandAll = false;
  let quoteOffset = 0;

  let verifiedStudent = null; // { rollNo, name, batch, completedTestIds: [] }
  let pendingAuthCallback = null;

  // CBT Runner State
  let currentTestKey = "";
  let currentTestMeta = null;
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
  let sectionsMeta = [];
  let paletteCollapsedDesktop = false;
  let sylSyncTimer = null;

  /* ---------- Safe Storage ---------- */
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }
  function removeKey(key) {
    try { localStorage.removeItem(key); } catch (_) {}
  }

  /* ---------- Theme ---------- */
  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem(STORAGE.theme, isDark ? "1" : "0"); } catch (_) {}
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
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
  }
  function normText(s) {
    return String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function cleanSingleLine(str) {
    return String(str ?? "").replace(/\s+/g, " ").trim();
  }
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }
  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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
  function formatPublishedDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const datePart = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    const timePart = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
    return `Published ${datePart} • ${timePart}`;
  }
  function formatShortDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" });
  }
  function modeLabel(mode) {
    if (mode === "full_mock") return "Full-Length Mock";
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
    const isExam = screenId === "examScreen";
    document.body.classList.toggle("exam-locked", isExam);
    ["homeScreen", "preExamScreen", "examScreen", "resultScreen"].forEach((id) => {
      const s = el(id);
      if (s) s.classList.toggle("active", id === screenId);
    });
    const target = el(screenId);
    if (target) {
      if (isExam) {
        target.style.transform = "";
        M().animateViewEnter(target, true);
      } else {
        M().animateViewEnter(target);
      }
    }
    if (!isExam) window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* ---------- Network Helpers (Direct GAS) ---------- */
  async function gasGet(paramsObj) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL not configured");
    const u = new URL(WEB_APP_URL);
    Object.entries(paramsObj || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
    });
    const res = await fetch(u.toString(), { method: "GET", redirect: "follow" });
    const data = await res.json();
    return data;
  }
  async function gasPost(payload) {
    if (!WEB_APP_URL) return { ok: false, noUrl: true, error: "WEB_APP_URL not configured" };
    const res = await fetch(WEB_APP_URL, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const txt = await res.text();
    let json = null;
    try { json = JSON.parse(txt); } catch (_) {}
    if (!res.ok || !json) throw new Error((json && json.error) || `HTTP ${res.status}`);
    return json;
  }

  /* ---------- Hero Greeting Strip (Live Date, Clock, Daily Quote, Countdown) ---------- */
  function updateLiveClock() {
    const now = new Date();
    const dateNode = el("liveDateText");
    const clockNode = el("liveClockText");
    if (dateNode) {
      dateNode.textContent = now.toLocaleDateString("en-IN", {
        weekday: "long", day: "numeric", month: "short", year: "numeric"
      });
    }
    if (clockNode) {
      clockNode.textContent = now.toLocaleTimeString("en-IN", {
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true
      }).toUpperCase();
    }
  }
  function renderDailyQuote() {
    const quotes = Array.isArray(window.DAILY_QUOTES) && window.DAILY_QUOTES.length
      ? window.DAILY_QUOTES
      : ["Stay consistent—every question practiced builds confidence."];
    const now = new Date();
    const daySeed = now.getFullYear() * 366 + now.getMonth() * 31 + now.getDate();
    const idx = (daySeed + quoteOffset) % quotes.length;
    const node = el("dailyQuoteText");
    if (node) node.textContent = `“${quotes[idx]}”`;
  }
  function renderPortalSettingsBanner() {
    if (portalSettings.instituteName && el("homeInstituteName")) {
      el("homeInstituteName").textContent = portalSettings.instituteName;
    }
    const noticeBox = el("pinnedNoticeBox");
    const noticeTxt = el("pinnedNoticeText");
    if (noticeBox && noticeTxt) {
      if (portalSettings.announcement) {
        noticeTxt.textContent = portalSettings.announcement;
        noticeBox.classList.add("show");
      } else {
        noticeBox.classList.remove("show");
      }
    }
    const cdPill = el("examCountdownPill");
    if (cdPill) {
      if (portalSettings.examDate) {
        const target = new Date(portalSettings.examDate + "T00:00:00");
        const diffDays = Math.ceil((target.getTime() - Date.now()) / 86400000);
        if (!isNaN(diffDays)) {
          cdPill.textContent = diffDays > 0 ? `${diffDays}d to Exam` : (diffDays === 0 ? "Exam Day Today!" : "Exam Completed");
          cdPill.style.display = "inline-flex";
          return;
        }
      }
      cdPill.style.display = "none";
    }
  }
  function updateVerifiedChip() {
    const lbl = el("verifiedStudentLabel");
    const btn = el("switchStudentBtn");
    const topBtn = el("topSignInBtn");
    if (verifiedStudent && verifiedStudent.rollNo) {
      if (lbl) lbl.textContent = `${verifiedStudent.name} • ${verifiedStudent.rollNo}`;
      if (btn) btn.textContent = "Switch";
      if (topBtn) topBtn.textContent = verifiedStudent.rollNo;
    } else {
      if (lbl) lbl.textContent = "Guest Student";
      if (btn) btn.textContent = "Verify";
      if (topBtn) topBtn.textContent = "Sign In";
    }
  }

  /* ---------- Tab Navigation (Bottom Bar + Desktop Rail) ---------- */
  function switchTab(tabName) {
    activeTab = tabName;
    const map = {
      tests: "tabTests",
      leaderboard: "tabLeaderboard",
      performance: "tabPerformance",
      syllabus: "tabSyllabus",
      errors: "tabErrors",
      saved: "tabSaved"
    };
    document.querySelectorAll(".m3-nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    Object.entries(map).forEach(([key, id]) => {
      const panel = el(id);
      if (panel) {
        const isActive = key === tabName;
        panel.classList.toggle("active", isActive);
        if (isActive) M().animateViewEnter(panel);
      }
    });

    if (tabName === "leaderboard") {
      populateLeaderboardSelect();
      loadLeaderboard(el("lbTestSelect").value || "ALL");
    } else if (tabName === "performance") {
      loadPerformanceMatrix();
    } else if (tabName === "syllabus") {
      renderSyllabus();
    } else if (tabName === "errors") {
      openErrorLabQueue();
    } else if (tabName === "saved") {
      renderSavedMistakes();
    }
  }

  function updateErrorSummaryUI() {
    const s = errorSummary || { totalErrors: 0, pendingErrors: 0, resolvedErrors: 0, recoveryRate: 0 };
    const badgeText = s.pendingErrors > 0 ? String(s.pendingErrors) : "";
    ["railErrBadge", "bottomErrBadge"].forEach((id) => {
      const b = el(id);
      if (!b) return;
      b.textContent = badgeText;
      b.classList.toggle("hide", s.pendingErrors <= 0);
    });
    const homeCard = el("homeErrorsVitalCard");
    if (homeCard) {
      homeCard.style.display = (verifiedStudent && (s.totalErrors > 0 || s.pendingErrors > 0)) ? "flex" : "none";
      if (el("homeErrSolved")) el("homeErrSolved").textContent = String(s.resolvedErrors);
      if (el("homeErrPending")) el("homeErrPending").textContent = String(s.pendingErrors);
      if (el("homeErrRate")) el("homeErrRate").textContent = `${s.recoveryRate}%`;
    }
    if (el("perfErrSolved")) el("perfErrSolved").textContent = String(s.resolvedErrors);
    if (el("perfErrPending")) el("perfErrPending").textContent = String(s.pendingErrors);
    if (el("perfErrRate")) el("perfErrRate").textContent = `${s.recoveryRate}%`;
    if (el("sylErrorsSolvedChip")) el("sylErrorsSolvedChip").textContent = `${s.resolvedErrors} Errors Solved`;
    if (el("labErrSolved")) el("labErrSolved").textContent = `${s.resolvedErrors} / ${s.totalErrors}`;
    if (el("labErrPending")) el("labErrPending").textContent = String(s.pendingErrors);
    if (el("labErrRate")) el("labErrRate").textContent = `${s.recoveryRate}%`;
    if (el("labRecoveryBar")) M().animateBarWidth(el("labRecoveryBar"), s.recoveryRate);
  }

  /* ---------- Authorized Student Verification Modal ---------- */
  function openAuthModal(onSuccess) {
    pendingAuthCallback = typeof onSuccess === "function" ? onSuccess : null;
    const err = el("authModalError");
    err.classList.remove("show");
    if (verifiedStudent) {
      el("authNameInput").value = verifiedStudent.name || "";
      el("authRollInput").value = verifiedStudent.rollNo || "";
      el("authLogoutBtn").style.display = "inline-flex";
    } else {
      const prof = readJson(STORAGE.profile, { name: "", id: "" });
      el("authNameInput").value = prof.name || "";
      el("authRollInput").value = prof.id || "";
      el("authLogoutBtn").style.display = "none";
    }
    el("authModal").classList.add("show");
    setTimeout(() => el("authNameInput").focus(), 60);
  }
  function closeAuthModal() {
    el("authModal").classList.remove("show");
    pendingAuthCallback = null;
  }

  async function verifyStudentCredentials(name, rollNo) {
    const cleanName = cleanSingleLine(name);
    const cleanRoll = cleanSingleLine(rollNo);
    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: "Please enter your full name." };
    }
    if (!cleanRoll || cleanRoll.length < 2) {
      return { ok: false, error: "Please enter your Roll No." };
    }
    if (!WEB_APP_URL) {
      // Offline / local fallback
      return {
        ok: true,
        student: { name: cleanName, rollNo: cleanRoll, batch: "Local" },
        completedTestIds: []
      };
    }
    const data = await gasGet({ action: "verifyStudent", rollNo: cleanRoll, name: cleanName });
    if (!data || !data.ok || !data.authorized) {
      return {
        ok: false,
        error: (data && data.error) || "Invalid Name or Roll No. Please check with your teacher."
      };
    }
    return {
      ok: true,
      student: data.student || { name: cleanName, rollNo: cleanRoll },
      completedTestIds: Array.isArray(data.completedTestIds) ? data.completedTestIds : []
    };
  }

  async function handleAuthModalSubmit() {
    const btn = el("authVerifyBtn");
    const err = el("authModalError");
    err.classList.remove("show");
    btn.disabled = true;
    btn.textContent = "Verifying...";
    try {
      const res = await verifyStudentCredentials(el("authNameInput").value, el("authRollInput").value);
      if (!res.ok) {
        err.textContent = res.error;
        err.classList.add("show");
        return;
      }
      verifiedStudent = Object.assign({}, res.student, { completedTestIds: res.completedTestIds || [] });
      writeJson(STORAGE.verified, verifiedStudent);
      writeJson(STORAGE.profile, { name: verifiedStudent.name, id: verifiedStudent.rollNo });
      updateVerifiedChip();
      renderTestsGrid();
      const cb = pendingAuthCallback;
      closeAuthModal();
      if (activeTab === "performance") loadPerformanceMatrix();
      if (activeTab === "leaderboard") loadLeaderboard(el("lbTestSelect").value || "ALL");
      if (activeTab === "syllabus") { loadUnitStatsQuietly(); }
      if (cb) cb(verifiedStudent);
    } catch (e) {
      err.textContent = "Could not verify right now: " + (e.message || e);
      err.classList.add("show");
    } finally {
      btn.disabled = false;
      btn.textContent = "Verify";
    }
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
    savePendingQueue(getPendingQueue().filter((item) => item.attemptId !== id));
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
  async function retryPendingQueue() {
    if (!WEB_APP_URL || !navigator.onLine) return;
    const queue = getPendingQueue();
    if (queue.length === 0) return;
    const btn = el("homeRetrySyncBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Syncing..."; }
    for (const item of [...queue]) {
      try {
        const res = await gasPost(item);
        if (res && res.ok) removePendingPayload(item.attemptId);
      } catch (_) {}
    }
    if (btn) { btn.disabled = false; btn.textContent = "Retry Sync Now"; }
    renderHomePendingBanner();
  }

  /* ---------- Catalog & Bootstrap ---------- */
  async function loadCatalog() {
    const items = [];
    // 1. Static built-in tests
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
                testId: `static:${t.slug}`,
                testTitle: t.testTitle || t.title || t.slug,
                mode: normalizeMode(t.mode, t.totalQuestions || 25),
                totalQuestions: Number(t.totalQuestions) || 25,
                durationMinutes: Number(t.durationMinutes) || 30,
                negativeMarking: typeof t.negativeMarking === "number" ? t.negativeMarking : DEFAULT_NEG,
                publishedAt: t.publishedAt || "",
                allowReattempt: t.allowReattempt !== false,
                description: t.description || ""
              });
            }
          });
        }
      }
    } catch (_) {}

    // 2. Dynamic tests + portal settings from GAS v2.0 bootstrap (with listTests fallback)
    if (ENABLE_SHEET_TESTS && WEB_APP_URL) {
      try {
        const data = await gasGet({ action: "bootstrap" });
        if (data && data.ok && Array.isArray(data.activeTests)) {
          if (data.settings) {
            portalSettings = Object.assign({}, portalSettings, data.settings);
            renderPortalSettingsBanner();
          }
          data.activeTests.forEach((t) => {
            items.push({
              key: `sheet:${t.testId}`,
              source: "sheet",
              testId: t.testId,
              testTitle: t.testTitle || t.testId,
              mode: normalizeMode(t.mode, t.totalQuestions || 25),
              totalQuestions: Number(t.totalQuestions) || 25,
              durationMinutes: Number(t.durationMinutes) || 30,
              negativeMarking: typeof t.negativeMarking === "number" ? t.negativeMarking : DEFAULT_NEG,
              publishedAt: t.publishedAt || "",
              allowReattempt: t.allowReattempt !== false,
              cutoffMarks: Number(t.cutoffMarks) || 0,
              attemptCount: Number(t.attemptCount) || 0,
              description: t.sectionsSummary || ""
            });
          });
        } else {
          // Fallback to legacy listTests if older script deployed
          const legacy = await gasGet({ action: "listTests" });
          if (legacy && legacy.ok && Array.isArray(legacy.tests)) {
            legacy.tests.forEach((t) => {
              items.push({
                key: `sheet:${t.testId}`,
                source: "sheet",
                testId: t.testId,
                testTitle: t.testTitle || t.testId,
                mode: normalizeMode(t.mode, t.totalQuestions || 25),
                totalQuestions: Number(t.totalQuestions) || 25,
                durationMinutes: Number(t.durationMinutes) || 30,
                negativeMarking: typeof t.negativeMarking === "number" ? t.negativeMarking : DEFAULT_NEG,
                publishedAt: t.publishedAt || "",
                allowReattempt: t.allowReattempt !== false,
                cutoffMarks: Number(t.cutoffMarks) || 0,
                description: t.sectionsSummary || ""
              });
            });
          }
        }
      } catch (_) {}
    }

    catalog = items;
    populateLeaderboardSelect();
    renderTestsGrid();
  }

  function isTestCompletedByStudent(t) {
    const completedMap = readJson(STORAGE.completed, {});
    if (completedMap[t.key]) return true;
    if (verifiedStudent && Array.isArray(verifiedStudent.completedTestIds)) {
      return verifiedStudent.completedTestIds.some(
        (id) => id === t.testId || normText(id) === normText(t.testTitle)
      );
    }
    return false;
  }

  function renderTestsGrid() {
    const grid = el("testsGrid");
    const empty = el("testsEmpty");
    const completedMap = readJson(STORAGE.completed, {});

    const totalCount = catalog.length;
    const doneCount = catalog.filter(isTestCompletedByStudent).length;
    const pendingCount = Math.max(0, totalCount - doneCount);
    const topicCount = catalog.filter((t) => t.mode === "topic_wise").length;
    const sectionCount = catalog.filter((t) => t.mode === "section_wise").length;
    const mockCount = catalog.filter((t) => t.mode === "full_mock").length;

    el("statTotalTests").textContent = String(totalCount);
    el("statDoneTests").textContent = String(doneCount);
    el("statPendingTests").textContent = String(pendingCount);
    if (el("cntAll")) el("cntAll").textContent = String(totalCount);
    if (el("cntPending")) el("cntPending").textContent = String(pendingCount);
    if (el("cntCompleted")) el("cntCompleted").textContent = String(doneCount);
    if (el("cntTopic")) el("cntTopic").textContent = String(topicCount);
    if (el("cntSection")) el("cntSection").textContent = String(sectionCount);
    if (el("cntMock")) el("cntMock").textContent = String(mockCount);

    const filtered = catalog.filter((t) => {
      const done = isTestCompletedByStudent(t);
      if (activeHomeFilter === "pending") return !done;
      if (activeHomeFilter === "completed") return done;
      if (activeHomeFilter === "all") return true;
      return t.mode === activeHomeFilter;
    });

    grid.innerHTML = "";
    if (filtered.length === 0) {
      empty.style.display = "block";
      return;
    }
    empty.style.display = "none";

    const cards = [];
    filtered.forEach((t) => {
      const doneLocal = completedMap[t.key];
      const done = isTestCompletedByStudent(t);
      const savedSession = readJson(STORAGE.sessionPrefix + t.key, null);
      const lockedNoReattempt = done && t.allowReattempt === false;
      const pubText = formatPublishedDate(t.publishedAt);

      const card = document.createElement("article");
      card.className = "test-card";

      const badgeHtml = doneLocal
        ? `<span class="completion-badge">Scored ${escapeHtml(formatNum(doneLocal.netScore))} / ${escapeHtml(formatNum(doneLocal.maxMarks))}</span>`
        : (done
            ? `<span class="completion-badge">Completed</span>`
            : (savedSession && !savedSession.isSubmitted ? `<span class="resume-badge">In Progress</span>` : `<span class="source-tag">${t.source === "sheet" ? "Live Sheet" : "Built-in"}</span>`));

      const primaryLabel = lockedNoReattempt
        ? "Completed"
        : (savedSession && !savedSession.isSubmitted ? "Continue" : (done ? "Reattempt" : "Start Test"));

      card.innerHTML = `
        <div class="test-card-top">
          <span class="mode-badge mode-${escapeHtml(t.mode)}">${escapeHtml(modeLabel(t.mode))}</span>
          ${badgeHtml}
        </div>
        <h3>${escapeHtml(t.testTitle)}</h3>
        ${pubText ? `<span class="test-pub-date">${escapeHtml(pubText)}</span>` : ""}
        <div class="test-meta">
          <span>${t.totalQuestions} Qs</span>
          <span>${t.durationMinutes} mins</span>
          <span>+1 / &minus;${formatNum(t.negativeMarking)}</span>
        </div>
        <div class="test-card-actions">
          <div class="test-card-btn-row">
            <button type="button" class="btn ${lockedNoReattempt ? "btn-tonal" : "btn-primary"} btn-sm start-btn">${primaryLabel}</button>
            ${t.source === "sheet" ? `<button type="button" class="btn btn-surface btn-sm lb-jump-btn">Leaderboard</button>` : ""}
          </div>
        </div>
      `;

      card.querySelector(".start-btn").addEventListener("click", () => {
        if (lockedNoReattempt) {
          el("lbTestSelect").value = t.testId;
          switchTab("leaderboard");
          return;
        }
        openTestFromCatalog(t);
      });
      const lbBtn = card.querySelector(".lb-jump-btn");
      if (lbBtn) {
        lbBtn.addEventListener("click", () => {
          populateLeaderboardSelect();
          el("lbTestSelect").value = t.testId;
          switchTab("leaderboard");
        });
      }

      grid.appendChild(card);
      cards.push(card);
    });
    M().animateStagger(cards, 0.04);
  }

  /* ---------- Tab 2: Live Leaderboard ---------- */
  function populateLeaderboardSelect() {
    const sel = el("lbTestSelect");
    const prev = sel.value || "ALL";
    sel.innerHTML = `<option value="ALL">Overall Batch Leaderboard</option>`;
    catalog.filter((t) => t.source === "sheet").forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t.testId;
      opt.textContent = t.testTitle;
      sel.appendChild(opt);
    });
    if (Array.from(sel.options).some((o) => o.value === prev)) sel.value = prev;
  }

  async function loadLeaderboard(testId) {
    const tbody = el("lbTableBody");
    const podium = el("lbPodium");
    const rankBanner = el("lbYourRankBanner");
    if (!WEB_APP_URL) {
      podium.innerHTML = "";
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--md-sys-color-on-surface-variant);">Configure WEB_APP_URL in config.js to view live rankings.</td></tr>`;
      return;
    }
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--md-sys-color-on-surface-variant);">Loading rankings...</td></tr>`;
    try {
      const data = await gasGet({
        action: "getLeaderboard",
        testId: testId || "ALL",
        viewerRollNo: verifiedStudent ? verifiedStudent.rollNo : ""
      });
      if (!data || !data.ok || !Array.isArray(data.entries) || data.entries.length === 0) {
        podium.innerHTML = "";
        rankBanner.style.display = "none";
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--md-sys-color-on-surface-variant);">No submissions recorded yet for this selection.</td></tr>`;
        return;
      }

      const myEntry = data.entries.find((e) => Boolean(e.isSelf));
      if (myEntry) {
        el("lbYourRankText").textContent = `Your Rank: #${myEntry.rank} of ${data.entries.length} • Net Score: ${formatNum(myEntry.netScore)} • Accuracy: ${myEntry.accuracy}%`;
        rankBanner.style.display = "flex";
      } else {
        rankBanner.style.display = "none";
      }

      // Top 3 Podium
      const top3 = data.entries.slice(0, 3);
      podium.innerHTML = "";
      top3.forEach((e) => {
        const card = document.createElement("div");
        card.className = `podium-card rank-${e.rank}`;
        card.innerHTML = `
          <div class="podium-medal">${e.rank === 1 ? "🥇" : (e.rank === 2 ? "🥈" : "🥉")}</div>
          <div class="podium-name">${escapeHtml(e.studentName)}</div>
          <div class="podium-score">${escapeHtml(formatNum(e.netScore))}</div>
          <div class="podium-meta">${escapeHtml(e.maskedRollNo || "MPHW-••••")} &bull; ${e.accuracy}% Acc${e.testsTaken ? ` &bull; ${e.testsTaken} Tests` : ""}</div>
        `;
        podium.appendChild(card);
      });
      M().animateStagger(podium.children, 0.06);

      // Full Table (Roll Nos strictly masked)
      tbody.innerHTML = "";
      data.entries.forEach((e) => {
        const isMe = Boolean(e.isSelf);
        const tr = document.createElement("tr");
        if (isMe) tr.className = "is-me-row";
        tr.innerHTML = `
          <td><strong>#${e.rank}</strong></td>
          <td>${escapeHtml(e.studentName)}${isMe ? `<span class="you-badge">You</span>` : ""}</td>
          <td>${escapeHtml(e.maskedRollNo || "MPHW-••••")}</td>
          <td><strong>${escapeHtml(formatNum(e.netScore))}</strong></td>
          <td>${e.correct} / ${e.wrong}</td>
          <td>${e.accuracy}%</td>
          <td>${escapeHtml(e.timeTakenFormatted || formatMMSS(e.timeTakenSec || 0))}</td>
          <td>${escapeHtml(formatShortDate(e.submittedAt))}</td>
        `;
        tbody.appendChild(tr);
      });
    } catch (err) {
      podium.innerHTML = "";
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--md-sys-color-error);">Failed to load leaderboard: ${escapeHtml(err.message || err)}</td></tr>`;
    }
  }

  /* ---------- Tab 3: Performance Matrix ---------- */
  async function loadPerformanceMatrix() {
    if (!verifiedStudent || !verifiedStudent.rollNo) {
      el("perfLockedCard").style.display = "block";
      el("perfContent").style.display = "none";
      return;
    }
    el("perfLockedCard").style.display = "none";
    el("perfContent").style.display = "block";
    el("perfStudentSub").textContent = `${verifiedStudent.name} (${verifiedStudent.rollNo})`;

    if (!WEB_APP_URL) return;
    try {
      const data = await gasGet({
        action: "getStudentDashboard",
        rollNo: verifiedStudent.rollNo,
        name: verifiedStudent.name
      });
      if (!data || !data.ok) {
        el("perfStudentSub").textContent = (data && data.error) || "Could not load performance data.";
        return;
      }

      const attempts = Array.isArray(data.attempts) ? data.attempts : [];
      perfAttemptsCache = attempts;
      if (Array.isArray(data.unitStats)) {
        unitStatsList = data.unitStats;
        if (activeTab === "syllabus") renderSyllabus();
      }
      if (data.errorSummary) {
        errorSummary = data.errorSummary;
        updateErrorSummaryUI();
      }
      const totalTests = Number(data.totalPublishedTests) || catalog.length;
      const uniqueAttempted = new Set(attempts.map((a) => a.testId || normText(a.testTitle))).size;
      const avgScore = attempts.length ? (attempts.reduce((s, a) => s + a.netScore, 0) / attempts.length) : 0;
      const bestScore = attempts.length ? Math.max(...attempts.map((a) => a.netScore)) : 0;
      const totalCorrect = attempts.reduce((s, a) => s + a.correct, 0);
      const totalAttemptedQ = attempts.reduce((s, a) => s + a.attempted, 0);
      const overallAcc = totalAttemptedQ > 0 ? Math.round((totalCorrect / totalAttemptedQ) * 100) : 0;
      const activeDays = new Set(attempts.map((a) => (a.submittedAt || "").slice(0, 10)).filter(Boolean)).size;

      el("pkTests").textContent = `${uniqueAttempted}/${totalTests}`;
      el("pkAvg").textContent = formatNum(avgScore);
      el("pkBest").textContent = formatNum(bestScore);
      el("pkAcc").textContent = `${overallAcc}%`;
      el("pkQs").textContent = String(totalAttemptedQ);
      el("pkStreak").textContent = `${activeDays}d`;
      M().animateStagger(document.querySelectorAll("#perfContent .kpi-card"), 0.045);

      // Auto-select Full-Length Mock if present, otherwise the mode with most attempts
      const modeCounts = { full_mock: 0, section_wise: 0, topic_wise: 0 };
      attempts.forEach((a) => {
        const m = normalizeMode(a.mode, a.totalQuestions);
        modeCounts[m] = (modeCounts[m] || 0) + 1;
      });
      if (modeCounts.full_mock > 0) activeProgMode = "full_mock";
      else if (modeCounts.section_wise >= modeCounts.topic_wise && modeCounts.section_wise > 0) activeProgMode = "section_wise";
      else if (modeCounts.topic_wise > 0) activeProgMode = "topic_wise";
      else activeProgMode = "ALL";
      document.querySelectorAll("[data-prog-mode]").forEach((p) => {
        p.classList.toggle("active", p.dataset.progMode === activeProgMode);
      });
      renderInteractiveProgressGraph();

      // 4-Section mastery bars (Accuracy % + Avg Time Spent)
      const mList = el("perfMasteryList");
      mList.innerHTML = "";
      const accents = ["sky", "mint", "peach", "lavender"];
      (data.sectionBreakdown || []).forEach((s, idx) => {
        const avgQ = s.avgTimePerQSec !== undefined ? `${s.avgTimePerQSec}s/Q` : "—";
        const totT = s.totalTimeSec ? formatDurationLabel(s.totalTimeSec) : "0s";
        const row = document.createElement("div");
        row.className = "mastery-row";
        row.innerHTML = `
          <div class="mastery-head">
            <span>${escapeHtml(s.name)}</span>
            <span>${s.accuracy}% (${s.correct}/${s.correct + s.wrong}) &bull; ${totT} (${avgQ})</span>
          </div>
          <div class="mastery-track"><div class="mastery-fill ${accents[idx % accents.length]}"></div></div>
        `;
        mList.appendChild(row);
        const fill = row.querySelector(".mastery-fill");
        requestAnimationFrame(() => M().animateBarWidth(fill, s.accuracy));
      });

      // Weakest ANM units
      const wList = el("perfWeakUnitsList");
      wList.innerHTML = "";
      const weak = Array.isArray(data.weakUnits) ? data.weakUnits : [];
      if (weak.length === 0) {
        wList.innerHTML = `<p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">No weak units flagged yet. Complete more tests to generate recommendations.</p>`;
      } else {
        weak.forEach((u) => {
          const item = document.createElement("div");
          item.className = "syl-unit-row";
          item.innerHTML = `
            <div style="min-width:0; flex:1;">
              <div style="font-size:13px; font-weight:700;">${escapeHtml(u.unit)}</div>
              <div style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant);">${escapeHtml(u.subject)} &bull; ${u.correct}C / ${u.wrong}W</div>
            </div>
            <span class="review-status-pill ${u.accuracy < 50 ? "rs-wrong" : "rs-skipped"}">${u.accuracy}% Acc</span>
          `;
          wList.appendChild(item);
        });
      }

      // Personal test history
      const hBody = el("perfHistoryBody");
      hBody.innerHTML = "";
      if (attempts.length === 0) {
        hBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:18px; color:var(--md-sys-color-on-surface-variant);">No tests attempted yet.</td></tr>`;
      } else {
        [...attempts].reverse().forEach((a) => {
          const tr = document.createElement("tr");
          tr.innerHTML = `
            <td><strong>${escapeHtml(a.testTitle)}</strong></td>
            <td>${escapeHtml(formatShortDate(a.submittedAt))}</td>
            <td>${escapeHtml(modeLabel(a.mode))}</td>
            <td><strong>${escapeHtml(formatNum(a.netScore))}</strong></td>
            <td>${a.accuracy}%</td>
            <td>${escapeHtml(a.timeTakenFormatted || "—")}</td>
            <td>${a.rank ? `#${a.rank}` : "—"}</td>
          `;
          hBody.appendChild(tr);
        });
      }

      // Hydrate cloud syllabus progress if local is empty
      if (data.syllabusProgress && data.syllabusProgress.progress) {
        const localSyl = readJson(STORAGE.syllabus, {});
        if (Object.keys(localSyl).length === 0) {
          writeJson(STORAGE.syllabus, data.syllabusProgress.progress);
        }
      }
    } catch (_) {}
  }

  function filterAttemptsByMode(attempts, mode) {
    if (!attempts || !attempts.length) return [];
    if (!mode || mode === "ALL") return [...attempts];
    return attempts.filter((a) => normalizeMode(a.mode, a.totalQuestions) === mode);
  }

  function renderInteractiveProgressGraph() {
    renderProgressGraph({
      canvas: el("perfTrendCanvas"),
      tooltip: el("perfGraphTooltip"),
      insightEl: el("perfInsightPill"),
      emptyNoteEl: el("perfGraphEmptyNote"),
      attempts: filterAttemptsByMode(perfAttemptsCache, activeProgMode),
      mode: activeProgMode,
      metric: activeProgMetric
    });
  }

  function renderProgressGraph({ canvas, tooltip, insightEl, emptyNoteEl, attempts, mode, metric }) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.clientWidth || 720;
    const h = canvas.parentElement ? (canvas.parentElement.clientHeight || 240) : 240;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (tooltip) tooltip.classList.remove("show");
    if (emptyNoteEl) emptyNoteEl.textContent = "";

    const css = getComputedStyle(document.documentElement);
    const muted = css.getPropertyValue("--md-sys-color-on-surface-variant").trim() || "#525b6e";
    const gridCol = css.getPropertyValue("--md-sys-color-outline-variant").trim() || "#e1e7f2";
    const primary = css.getPropertyValue("--md-sys-color-primary").trim() || "#4b74e6";
    const mint = css.getPropertyValue("--pastel-mint-bar").trim() || "#49bd78";
    const peach = css.getPropertyValue("--pastel-peach-bar").trim() || "#f2a350";
    const rose = css.getPropertyValue("--pastel-rose-bar").trim() || "#ec7370";

    if (!attempts || attempts.length === 0) {
      if (insightEl) insightEl.style.display = "none";
      ctx.fillStyle = muted;
      ctx.font = "600 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No attempts recorded in this mode yet.", w / 2, h / 2);
      return;
    }

    const usePctForScore = mode === "ALL" && metric === "score";
    const values = attempts.map((a) => {
      if (metric === "accuracy") return Number(a.accuracy) || 0;
      if (metric === "time") return +(((Number(a.timeTakenSec) || 0) / 60)).toFixed(1);
      if (usePctForScore) {
        const mx = Number(a.totalQuestions) || 1;
        return Math.max(0, Math.round(((Number(a.netScore) || 0) / mx) * 1000) / 10);
      }
      return Number(a.netScore) || 0;
    });

    // Insight pill
    if (insightEl) {
      const last = values[values.length - 1];
      const best = Math.max(...values);
      const avg = values.reduce((s, v) => s + v, 0) / values.length;
      const unit = metric === "accuracy" || usePctForScore ? "%" : (metric === "time" ? " min" : " marks");
      if (values.length >= 2) {
        const delta = +(last - values[values.length - 2]).toFixed(2);
        const up = metric === "time" ? delta <= 0 : delta >= 0;
        insightEl.className = "progress-insight-pill " + (up ? "up" : "down");
        const arrow = delta >= 0 ? "▲ +" : "▼ ";
        insightEl.textContent = `${arrow}${formatNum(delta)}${unit} vs last • Best: ${formatNum(best)}${unit} • Avg: ${formatNum(avg)}${unit}`;
      } else {
        insightEl.className = "progress-insight-pill";
        insightEl.textContent = `First attempt: ${formatNum(last)}${unit}`;
      }
      insightEl.style.display = "inline-flex";
    }

    if (emptyNoteEl && attempts.length === 1) {
      emptyNoteEl.textContent = "Complete 1 more test in this mode to see your progress curve.";
    }

    // Cutoff reference value (if score metric and teacher set a cutoff)
    let cutoffVal = null;
    if (metric === "score") {
      const withCutoff = attempts.filter((a) => Number(a.cutoffMarks) > 0);
      if (withCutoff.length > 0) {
        if (usePctForScore) {
          cutoffVal = withCutoff.reduce((s, a) => s + ((Number(a.cutoffMarks) / Math.max(1, Number(a.totalQuestions))) * 100), 0) / withCutoff.length;
        } else {
          cutoffVal = Number(withCutoff[withCutoff.length - 1].cutoffMarks) || 0;
        }
      }
    }

    const lineColor = metric === "accuracy" ? mint : (metric === "time" ? peach : primary);
    const maxY = metric === "accuracy" || usePctForScore
      ? 100
      : Math.max(10, ...values, cutoffVal || 0, ...attempts.map((a) => (metric === "score" ? (Number(a.totalQuestions) || 25) : 10)));
    const minY = 0;

    const pad = { top: 22, right: 44, bottom: 32, left: 42 };
    const plotW = Math.max(40, w - pad.left - pad.right);
    const plotH = Math.max(40, h - pad.top - pad.bottom);
    const xAt = (i) => attempts.length === 1 ? pad.left + plotW / 2 : pad.left + (plotW * i) / (attempts.length - 1);
    const yAt = (v) => pad.top + plotH - ((Math.max(minY, Math.min(maxY, v)) - minY) / Math.max(1, maxY - minY)) * plotH;

    // Horizontal grid + Y labels
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    ctx.font = "600 10.5px sans-serif";
    ctx.fillStyle = muted;
    ctx.textAlign = "right";
    for (let i = 0; i <= 4; i++) {
      const val = minY + ((maxY - minY) * (4 - i)) / 4;
      const y = pad.top + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(String(Math.round(val)), pad.left - 6, y + 3.5);
    }

    // Dashed Cutoff line
    if (cutoffVal !== null && cutoffVal > 0) {
      const cy = yAt(cutoffVal);
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = rose;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pad.left, cy);
      ctx.lineTo(w - pad.right, cy);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = rose;
      ctx.font = "700 10px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Cutoff", w - pad.right + 4, cy + 3);
    }

    // Area gradient + line
    const pts = attempts.map((a, i) => ({ x: xAt(i), y: yAt(values[i]), val: values[i], a }));
    if (pts.length > 1) {
      const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
      grad.addColorStop(0, lineColor + "40");
      grad.addColorStop(1, lineColor + "05");
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pad.top + plotH);
      pts.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, pad.top + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }

    // Nodes + X labels
    const prefix = mode === "full_mock" ? "M" : (mode === "section_wise" ? "S" : "T");
    pts.forEach((p, i) => {
      ctx.fillStyle = lineColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = muted;
      ctx.font = "600 10.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${prefix}${i + 1}`, p.x, h - 10);
    });

    // Interactive hover & touch tooltip
    if (tooltip) {
      const showTip = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        const mx = clientX - rect.left;
        let closest = pts[0];
        let minDist = Infinity;
        pts.forEach((p) => {
          const d = Math.abs(p.x - mx);
          if (d < minDist) { minDist = d; closest = p; }
        });
        if (!closest) return;
        const a = closest.a;
        const cutTxt = Number(a.cutoffMarks) > 0
          ? (a.netScore >= a.cutoffMarks ? "Cutoff Cleared ✓" : "Below Cutoff")
          : "No Cutoff";
        tooltip.innerHTML = `
          <div style="font-weight:700; margin-bottom:2px;">${escapeHtml(a.testTitle)}</div>
          <div>${escapeHtml(formatShortDate(a.submittedAt))}</div>
          <div>Score: <strong>${formatNum(a.netScore)} / ${a.totalQuestions}</strong></div>
          <div>${cutTxt} &bull; Acc: ${a.accuracy}%</div>
          <div>Time: ${escapeHtml(a.timeTakenFormatted || formatMMSS(a.timeTakenSec || 0))}</div>
        `;
        tooltip.classList.add("show");
        const left = Math.min(Math.max(8, closest.x - 95), Math.max(8, w - 210));
        const top = Math.max(6, closest.y - 96);
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
      };
      canvas.onmousemove = (e) => showTip(e.clientX, e.clientY);
      canvas.onmouseleave = () => tooltip.classList.remove("show");
      canvas.ontouchstart = (e) => {
        if (e.touches && e.touches[0]) showTip(e.touches[0].clientX, e.touches[0].clientY);
      };
    }
  }

  /* ---------- Tab 4: INC ANM 118-Topic Syllabus Checklist (Full Contents + Live Qs Solved, Zero Notes) ---------- */
  function stripUnitPrefix(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/\b(unit|topic|domain|chapter)\s*[a-z]?\s*\d+(\.\d+)?\s*[:\-–.]?\s*/gi, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  function normalizeMatchKey(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  function getSolvedStatsForUnit(course, unit) {
    const agg = { solved: 0, totalPracticed: 0, correct: 0, wrong: 0, skipped: 0, accuracy: 0 };
    if (!unitStatsList.length) return agg;
    const uClean = stripUnitPrefix(unit.title);
    const cClean = normalizeMatchKey(course.section);
    const uCodeClean = normalizeMatchKey(unit.code);

    unitStatsList.forEach((st) => {
      const sSec = normalizeMatchKey(st.section);
      const sUnit = stripUnitPrefix(st.unit);
      const sSubj = normalizeMatchKey(st.subject);
      const rawUnit = normalizeMatchKey(st.unit);

      // Section compatibility guard for non-theory sections
      if (cClean.includes("practical") && !sSec.includes("practical") && !sSubj.includes("practical")) return;
      if (cClean.includes("arithmetic") && !sSec.includes("arith") && !sSubj.includes("arith")) return;
      if (cClean.includes("english") && !sSec.includes("english") && !sSubj.includes("english")) return;

      const exactMatch = sUnit && uClean && (sUnit === uClean || rawUnit === normalizeMatchKey(unit.title));
      const containsMatch = sUnit && uClean && uClean.length >= 5 && (sUnit.includes(uClean) || uClean.includes(sUnit));
      const codeMatch = uCodeClean && rawUnit.includes(uCodeClean) && sSubj && normalizeMatchKey(course.title).includes(sSubj.split(" ")[0]);

      if (exactMatch || containsMatch || codeMatch) {
        agg.totalPracticed += Number(st.totalPracticed) || 0;
        agg.solved += Number(st.solved) || ((Number(st.correct) || 0) + (Number(st.wrong) || 0));
        agg.correct += Number(st.correct) || 0;
        agg.wrong += Number(st.wrong) || 0;
        agg.skipped += Number(st.skipped) || 0;
      }
    });
    agg.accuracy = agg.solved > 0 ? Math.round((agg.correct / agg.solved) * 100) : 0;
    return agg;
  }

  async function loadUnitStatsQuietly() {
    if (!verifiedStudent || !verifiedStudent.rollNo || !WEB_APP_URL) return;
    try {
      const data = await gasGet({
        action: "getStudentDashboard",
        rollNo: verifiedStudent.rollNo,
        name: verifiedStudent.name
      });
      if (data && data.ok) {
        if (Array.isArray(data.unitStats)) unitStatsList = data.unitStats;
        if (Array.isArray(data.attempts)) perfAttemptsCache = data.attempts;
        if (data.errorSummary) {
          errorSummary = data.errorSummary;
          updateErrorSummaryUI();
        }
        if (data.syllabusProgress && data.syllabusProgress.progress) {
          const localSyl = readJson(STORAGE.syllabus, {});
          if (Object.keys(localSyl).length === 0) writeJson(STORAGE.syllabus, data.syllabusProgress.progress);
        }
        renderSyllabus();
      }
    } catch (_) {}
  }

  function mergeSubmittedQuestionsIntoUnitStats(qRows) {
    if (!Array.isArray(qRows) || !qRows.length) return;
    const buckets = {};
    unitStatsList.forEach((u) => {
      const k = `${u.section}|||${u.subject}|||${u.unit}`;
      buckets[k] = Object.assign({}, u);
    });
    qRows.forEach((q) => {
      const k = `${q.section || ""}|||${q.subject || ""}|||${q.unit || ""}`;
      if (!buckets[k]) {
        buckets[k] = {
          section: q.section || "", subject: q.subject || "", unit: q.unit || "",
          totalPracticed: 0, solved: 0, correct: 0, wrong: 0, skipped: 0, accuracy: 0
        };
      }
      const b = buckets[k];
      b.totalPracticed++;
      if (q.status === "Correct") { b.correct++; b.solved++; }
      else if (q.status === "Incorrect") { b.wrong++; b.solved++; }
      else { b.skipped++; }
      b.accuracy = b.solved > 0 ? +((b.correct / b.solved) * 100).toFixed(1) : 0;
    });
    unitStatsList = Object.values(buckets);
  }

  function getSyllabusMap() {
    const raw = readJson(STORAGE.syllabus, {});
    const clean = {};
    // Gracefully strip any legacy note fields on read
    Object.entries(raw || {}).forEach(([k, v]) => {
      if (v && typeof v === "object") {
        clean[k] = { status: v.status || "pending", updatedAt: v.updatedAt || "" };
      }
    });
    return clean;
  }
  function saveSyllabusMap(map) {
    const clean = {};
    Object.entries(map || {}).forEach(([k, v]) => {
      if (v && typeof v === "object") {
        clean[k] = { status: v.status || "pending", updatedAt: v.updatedAt || new Date().toISOString() };
      }
    });
    writeJson(STORAGE.syllabus, clean);
    el("sylSyncStatus").textContent = "Saved locally • Tap Sync to back up to cloud.";
    if (verifiedStudent && WEB_APP_URL) {
      if (sylSyncTimer) clearTimeout(sylSyncTimer);
      sylSyncTimer = setTimeout(() => syncSyllabusToCloud(true), 2500);
    }
  }
  function countCompletedSyllabus(map) {
    const courses = window.OSSSC_SYLLABUS || [];
    let total = 0, done = 0;
    courses.forEach((c) => c.units.forEach((u) => {
      total++;
      const st = map[u.id] && map[u.id].status;
      if (st === "studied" || st === "revised") done++;
    }));
    return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }
  async function syncSyllabusToCloud(silent) {
    if (!verifiedStudent || !verifiedStudent.rollNo) {
      if (!silent) openAuthModal(() => syncSyllabusToCloud(false));
      return;
    }
    if (!WEB_APP_URL) {
      if (!silent) el("sylSyncStatus").textContent = "Cloud sync requires WEB_APP_URL in config.js.";
      return;
    }
    const map = getSyllabusMap();
    const stats = countCompletedSyllabus(map);
    el("sylSyncStatus").textContent = "Syncing to cloud...";
    try {
      const res = await gasPost({
        action: "saveSyllabusProgress",
        rollNo: verifiedStudent.rollNo,
        name: verifiedStudent.name,
        progress: map,
        completedCount: stats.done
      });
      if (!res || !res.ok) throw new Error((res && res.error) || "Sync failed");
      el("sylSyncStatus").textContent = `Synced to cloud (${stats.done}/${stats.total} completed).`;
    } catch (err) {
      el("sylSyncStatus").textContent = "Sync failed (saved safely on device).";
    }
  }

  function highlightMatchHtml(text, rawQuery) {
    const safe = escapeHtml(text);
    const q = String(rawQuery || "").trim();
    if (!q || q.length < 2) return safe;
    const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return safe.replace(new RegExp(`(${escapedQ})`, "gi"), "<mark>$1</mark>");
  }

  function renderSyllabus() {
    const courses = window.OSSSC_SYLLABUS || [];
    const map = getSyllabusMap();
    const rawQuery = String(el("sylSearchInput").value || "").trim();
    const query = normText(rawQuery);
    const stats = countCompletedSyllabus(map);
    el("sylSummaryText").textContent = `${stats.done} / ${stats.total} topics completed • ${stats.pct}%`;
    M().animateBarWidth(el("sylOverallBar"), stats.pct);

    const verifyStrip = el("sylVerifyStrip");
    if (verifyStrip) verifyStrip.classList.toggle("show", !(verifiedStudent && verifiedStudent.rollNo));

    let grandTotalAttempted = 0;
    let grandTotalCorrect = 0;
    let grandTotalErrors = 0;
    const wrap = el("sylAccordionsWrap");
    wrap.innerHTML = "";
    const cycleOrder = { pending: "studied", studied: "revised", revised: "pending" };
    const stateLabels = { pending: "Pending", studied: "Studied", revised: "Revised ✓" };

    courses.forEach((course, cIdx) => {
      let courseAttempted = 0;
      let courseCorrect = 0;
      let courseErrors = 0;
      const unitMetaList = course.units.map((u) => {
        const entry = map[u.id] || { status: "pending" };
        const st = entry.status || "pending";
        const uStats = getSolvedStatsForUnit(course, u);
        courseAttempted += uStats.solved;
        courseCorrect += uStats.correct;
        courseErrors += uStats.wrong;
        grandTotalAttempted += uStats.solved;
        grandTotalCorrect += uStats.correct;
        grandTotalErrors += uStats.wrong;
        const contentsArr = Array.isArray(u.contents) ? u.contents : [];
        const hayTitle = normText(`${course.title} ${u.code} ${u.title}`);
        const hayContents = normText(contentsArr.join(" "));
        const matchesQuery = !query || hayTitle.includes(query) || hayContents.includes(query);
        const contentHit = query && hayContents.includes(query);
        return { u, st, uStats, contentsArr, matchesQuery, contentHit };
      });

      const matchingUnits = unitMetaList.filter(({ st, uStats, matchesQuery }) => {
        if (!matchesQuery) return false;
        if (activeSylFilter === "unpracticed") return uStats.solved === 0;
        if (activeSylFilter !== "all" && st !== activeSylFilter) return false;
        return true;
      });
      if (matchingUnits.length === 0) return;

      const cDone = course.units.filter((u) => {
        const st = map[u.id] && map[u.id].status;
        return st === "studied" || st === "revised";
      }).length;
      const cPct = Math.round((cDone / course.units.length) * 100);

      const acc = document.createElement("div");
      acc.className = "syl-accordion" + (query || sylExpandAll || cIdx === 0 ? " open" : "");
      acc.innerHTML = `
        <button type="button" class="syl-acc-header ${escapeHtml(course.accent || "sky")}">
          <div style="min-width:0; flex:1;">
            <div style="font-size:11.5px; font-weight:700; color:var(--md-sys-color-on-surface-variant); text-transform:uppercase;">${escapeHtml(course.code)}</div>
            <div style="font-size:15px; font-weight:700; color:var(--md-sys-color-on-surface);">${escapeHtml(course.title)}</div>
          </div>
          <span class="info-chip">${cDone}/${course.units.length} (${cPct}%) &bull; ${courseAttempted} Att &bull; ${courseCorrect} Cor &bull; ${courseErrors} Err</span>
        </button>
        <div class="syl-acc-body"></div>
      `;

      acc.querySelector(".syl-acc-header").addEventListener("click", () => acc.classList.toggle("open"));
      const body = acc.querySelector(".syl-acc-body");

      matchingUnits.forEach(({ u, st, uStats, contentsArr, contentHit }) => {
        const shouldExpand = sylExpandAll || Boolean(contentHit);
        const row = document.createElement("div");
        row.className = "syl-unit-row" + (shouldExpand ? " expanded" : "");
        const contentsHtml = contentsArr.map((item) => `<li>${highlightMatchHtml(item, rawQuery)}</li>`).join("");
        const errPillHtml = uStats.wrong > 0
          ? `<button type="button" class="syl-err-pill" title="Open Error Lab for this unit">${uStats.wrong} Errors &bull; Fix &rarr;</button>`
          : (uStats.solved > 0 ? `<span class="syl-err-pill clean">0 Errors ✓</span>` : "");

        row.innerHTML = `
          <div class="syl-unit-main">
            <span class="q-num-badge" style="font-size:11px; padding:3px 8px;">${escapeHtml(u.code)}</span>
            <span class="syl-unit-title" style="font-size:13.5px; font-weight:600; cursor:pointer;">${highlightMatchHtml(u.title, rawQuery)}</span>
          </div>
          <div class="syl-unit-actions">
            <button type="button" class="syl-solved-pill${uStats.solved > 0 ? " has-qs" : ""}" title="Tap for unit breakdown">${uStats.solved} Attempted</button>
            <span class="syl-ok-pill">${uStats.correct} Correct</span>
            ${errPillHtml}
            <button type="button" class="syl-contents-toggle">${shouldExpand ? "Hide" : "Contents"} ${shouldExpand ? "▴" : "▾"}</button>
            <button type="button" class="syl-state-btn st-${st}">${stateLabels[st]}</button>
          </div>
          <div class="syl-unit-breakdown">${uStats.solved > 0 ? `${uStats.correct} Correct &bull; ${uStats.wrong} Pending Errors &bull; ${uStats.skipped} Skipped &bull; ${uStats.accuracy}% Accuracy` : "No MCQs practiced from this unit yet."}</div>
          <div class="syl-contents-panel">
            <ul class="syl-contents-list">${contentsHtml}</ul>
          </div>
        `;

        const cToggle = row.querySelector(".syl-contents-toggle");
        const toggleContents = () => {
          const isExp = row.classList.toggle("expanded");
          cToggle.textContent = `${isExp ? "Hide" : "Contents"} ${isExp ? "▴" : "▾"}`;
        };
        cToggle.addEventListener("click", toggleContents);
        row.querySelector(".syl-unit-title").addEventListener("click", toggleContents);

        const breakdownEl = row.querySelector(".syl-unit-breakdown");
        row.querySelector(".syl-solved-pill").addEventListener("click", () => {
          breakdownEl.classList.toggle("show");
        });

        const errBtn = row.querySelector("button.syl-err-pill");
        if (errBtn) {
          errBtn.addEventListener("click", () => launchErrorLabForUnit(u.title, course.section));
        }

        const stBtn = row.querySelector(".syl-state-btn");
        stBtn.addEventListener("click", () => {
          const curMap = getSyllabusMap();
          const cur = curMap[u.id] || { status: "pending" };
          const next = cycleOrder[cur.status || "pending"] || "studied";
          curMap[u.id] = { status: next, updatedAt: new Date().toISOString() };
          saveSyllabusMap(curMap);
          stBtn.className = `syl-state-btn st-${next}`;
          stBtn.textContent = stateLabels[next];
          M().animatePop(stBtn);
          const s = countCompletedSyllabus(curMap);
          el("sylSummaryText").textContent = `${s.done} / ${s.total} topics completed • ${s.pct}%`;
          M().animateBarWidth(el("sylOverallBar"), s.pct);
        });
        body.appendChild(row);
      });
      wrap.appendChild(acc);
    });

    if (el("sylTotalSolvedChip")) el("sylTotalSolvedChip").textContent = `${grandTotalAttempted} Attempted`;
    if (el("sylTotalCorrectChip")) el("sylTotalCorrectChip").textContent = `${grandTotalCorrect} Correct`;
    if (el("sylTotalErrorsChip")) el("sylTotalErrorsChip").textContent = `${grandTotalErrors} Errors`;
    updateErrorSummaryUI();
    const expBtn = el("sylExpandAllBtn");
    if (expBtn) expBtn.textContent = sylExpandAll ? "Collapse All" : "Expand All";
  }

  /* ---------- Tab 5: Untimed Error Correction Lab (2-Chance Guided Mastery) ---------- */
  async function fetchErrorBank() {
    if (!verifiedStudent || !verifiedStudent.rollNo || !WEB_APP_URL) return;
    try {
      const data = await gasGet({
        action: "getErrorBank",
        rollNo: verifiedStudent.rollNo,
        name: verifiedStudent.name
      });
      if (data && data.ok) {
        errorSummary = data.summary || errorSummary;
        errorBankPending = Array.isArray(data.pendingList) ? data.pendingList : [];
        updateErrorSummaryUI();
        populateErrorLabFilters();
        updateErrorQueueSummary();
      }
    } catch (_) {}
  }

  async function openErrorLabQueue() {
    el("errArenaWrap").style.display = "none";
    el("errCompleteWrap").style.display = "none";
    if (!verifiedStudent || !verifiedStudent.rollNo) {
      el("errLockedCard").style.display = "block";
      el("errQueueWrap").style.display = "none";
      return;
    }
    el("errLockedCard").style.display = "none";
    el("errQueueWrap").style.display = "block";
    updateErrorSummaryUI();
    await fetchErrorBank();
  }

  async function launchErrorLabForUnit(unitTitle, sectionName) {
    if (!verifiedStudent || !verifiedStudent.rollNo) {
      openAuthModal(() => launchErrorLabForUnit(unitTitle, sectionName));
      return;
    }
    switchTab("errors");
    await fetchErrorBank();
    const uNorm = stripUnitPrefix(unitTitle);
    const matching = errorBankPending.filter((e) => {
      const eNorm = stripUnitPrefix(e.unit);
      return (eNorm && uNorm && (eNorm === uNorm || eNorm.includes(uNorm) || uNorm.includes(eNorm))) ||
        (sectionName && normText(e.section) === normText(sectionName) && normText(e.unit).includes(uNorm));
    });
    if (matching.length > 0) startErrorSession(matching);
  }

  function populateErrorLabFilters() {
    const secSel = el("errSectionFilter");
    const unitSel = el("errUnitFilter");
    const prevSec = secSel.value || "ALL";
    const prevUnit = unitSel.value || "ALL";
    const secs = Array.from(new Set(errorBankPending.map((e) => e.section).filter(Boolean))).sort();
    secSel.innerHTML = `<option value="ALL">All Sections</option>`;
    secs.forEach((s) => {
      const o = document.createElement("option");
      o.value = s; o.textContent = s; secSel.appendChild(o);
    });
    if (secs.includes(prevSec)) secSel.value = prevSec;

    const units = Array.from(new Set(
      errorBankPending
        .filter((e) => secSel.value === "ALL" || e.section === secSel.value)
        .map((e) => e.unit)
        .filter(Boolean)
    )).sort();
    unitSel.innerHTML = `<option value="ALL">All Units</option>`;
    units.forEach((u) => {
      const o = document.createElement("option");
      o.value = u; o.textContent = u; unitSel.appendChild(o);
    });
    if (units.includes(prevUnit)) unitSel.value = prevUnit;
  }

  function getFilteredPendingErrors() {
    const sec = el("errSectionFilter").value || "ALL";
    const unit = el("errUnitFilter").value || "ALL";
    const src = el("errSourceFilter").value || "ALL";
    return errorBankPending.filter((e) =>
      (sec === "ALL" || e.section === sec) &&
      (unit === "ALL" || e.unit === unit) &&
      (src === "ALL" || e.sourceType === src)
    );
  }

  function updateErrorQueueSummary() {
    const list = getFilteredPendingErrors();
    const btn = el("startErrorSessionBtn");
    el("errQueueSummary").textContent = list.length > 0
      ? `${list.length} pending error${list.length === 1 ? "" : "s"} ready to master.`
      : "No pending errors for this filter — great work!";
    btn.textContent = `Start Untimed Error Correction (${list.length} Qs)`;
    btn.disabled = list.length === 0;
  }

  function startErrorSession(customList) {
    const list = Array.isArray(customList) ? customList : getFilteredPendingErrors();
    if (!list.length) return;
    errSessionQueue = [...list];
    errSessionIdx = 0;
    errSessionConquered = 0;
    el("errQueueWrap").style.display = "none";
    el("errCompleteWrap").style.display = "none";
    el("errArenaWrap").style.display = "block";
    renderErrorArenaQuestion();
  }

  function getCleanHintText(errItem) {
    if (errItem.hint && errItem.hint.trim().length > 10) return errItem.hint.trim();
    if (errItem.solution) {
      const cleaned = errItem.solution
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !/correct answer|option\s*\(?[a-d1-4]\)?/i.test(l));
      if (cleaned.length > 0) return cleaned[0];
    }
    return `Focus on key concepts from ${errItem.subject || errItem.section} — ${errItem.unit}. Eliminate the least relevant option first.`;
  }

  function getUnitContentsFallback(unitTitle) {
    const uNorm = stripUnitPrefix(unitTitle);
    const courses = window.OSSSC_SYLLABUS || [];
    for (const c of courses) {
      for (const u of c.units) {
        const cNorm = stripUnitPrefix(u.title);
        if (cNorm && uNorm && (cNorm === uNorm || cNorm.includes(uNorm) || uNorm.includes(cNorm))) {
          return (u.contents || []).slice(0, 4).join(" • ");
        }
      }
    }
    return "";
  }

  function renderErrorArenaQuestion() {
    const item = errSessionQueue[errSessionIdx];
    if (!item) { showErrorSessionComplete(); return; }
    errCurrentTry = 1;
    errDimmedOpts = new Set();
    errLocked = false;

    const total = errSessionQueue.length;
    el("errArenaProgress").textContent = `Untimed Mastery • Error ${errSessionIdx + 1} of ${total}`;
    M().animateBarWidth(el("errArenaBar"), Math.round((errSessionIdx / total) * 100));
    el("errArenaMeta").textContent = `${item.subject || item.section} • ${item.unit}`;
    el("errArenaTryBadge").textContent = "Try 1 of 2";
    el("errArenaPrevNote").textContent = item.testTitle ? `Previously missed in: ${item.testTitle}` : "";
    el("errArenaQuestion").textContent = item.question;
    el("errFeedbackBox").style.display = "none";
    el("errNextBtn").style.display = "none";
    renderErrorArenaOptions(item, -1, false);
    M().animateViewEnter(el("errArenaCard"));
  }

  function renderErrorArenaOptions(item, selectedOpt1Based, revealCorrect) {
    const wrap = el("errArenaOptions");
    wrap.innerHTML = "";
    const correctOpt = Number(item.correctOption) || 1;
    item.options.forEach((optText, i) => {
      const optNum = i + 1;
      const btn = document.createElement("button");
      btn.type = "button";
      let cls = "opt-card";
      if (revealCorrect) {
        if (optNum === correctOpt) cls += " is-correct";
        else if (optNum === selectedOpt1Based) cls += " is-wrong";
      } else if (errDimmedOpts.has(optNum)) {
        cls += " err-opt-dimmed";
      }
      btn.className = cls;
      btn.innerHTML = `<span class="opt-badge">${LETTERS[i] || optNum}</span><span class="opt-text">${escapeHtml(optText)}</span><span class="opt-radio"></span>`;
      if (!revealCorrect && !errLocked && !errDimmedOpts.has(optNum)) {
        btn.addEventListener("click", () => handleErrorArenaChoice(item, optNum, btn));
      }
      wrap.appendChild(btn);
    });
  }

  async function syncErrorAttempt(item, outcome) {
    // Update local state immediately for snappy UX
    if (outcome === "RESOLVED") {
      errorBankPending = errorBankPending.filter((e) => e.errorId !== item.errorId);
      errorSummary.resolvedErrors = (errorSummary.resolvedErrors || 0) + 1;
      errorSummary.pendingErrors = Math.max(0, (errorSummary.pendingErrors || 1) - 1);
      errorSummary.recoveryRate = errorSummary.totalErrors > 0
        ? Math.round((errorSummary.resolvedErrors / errorSummary.totalErrors) * 100)
        : 0;
      updateErrorSummaryUI();
      // Adjust matching unitStats row (-1 error, +1 correct)
      const uNorm = stripUnitPrefix(item.unit);
      unitStatsList.forEach((u) => {
        if (stripUnitPrefix(u.unit) === uNorm && (Number(u.wrong) || 0) > 0) {
          u.wrong = Math.max(0, u.wrong - 1);
          u.correct = (u.correct || 0) + 1;
          u.accuracy = u.solved > 0 ? +((u.correct / u.solved) * 100).toFixed(1) : 0;
        }
      });
    }
    if (WEB_APP_URL && verifiedStudent) {
      try {
        const res = await gasPost({
          action: "recordErrorAttempt",
          rollNo: verifiedStudent.rollNo,
          name: verifiedStudent.name,
          errorId: item.errorId,
          outcome,
          attemptsUsed: errCurrentTry
        });
        if (res && res.ok && res.summary) {
          errorSummary = res.summary;
          updateErrorSummaryUI();
        }
      } catch (_) {}
    }
  }

  function handleErrorArenaChoice(item, chosenOpt, btnEl) {
    if (errLocked) return;
    const correctOpt = Number(item.correctOption) || 1;
    const fb = el("errFeedbackBox");

    if (chosenOpt === correctOpt) {
      errLocked = true;
      errSessionConquered++;
      renderErrorArenaOptions(item, chosenOpt, true);
      fb.className = "err-feedback-box win";
      const msg = errCurrentTry === 1
        ? "<strong>Awesome! Error conquered on the first try!</strong> +1 Error Solved."
        : "<strong>Great recovery! Using the hint paid off!</strong> +1 Error Solved.";
      fb.innerHTML = `${msg}${item.solution ? `<div style="margin-top:8px; font-size:12.5px;">${escapeHtml(item.solution)}</div>` : ""}`;
      fb.style.display = "block";
      el("errNextBtn").style.display = "inline-flex";
      M().animateCelebrate(el("errArenaCard"));
      M().burstConfetti();
      syncErrorAttempt(item, "RESOLVED");
      return;
    }

    // Wrong on Try 1 -> Shake + Dim chosen + 50-50 Clue + Hint
    if (errCurrentTry === 1) {
      M().animateShake(btnEl);
      errDimmedOpts.add(chosenOpt);
      // Offer automatic 50-50 clue by dimming 1 additional wrong distractor
      const wrongCandidates = [1, 2, 3, 4].filter((n) => n !== correctOpt && !errDimmedOpts.has(n));
      if (wrongCandidates.length >= 2) {
        errDimmedOpts.add(wrongCandidates[0]);
      }
      errCurrentTry = 2;
      el("errArenaTryBadge").textContent = "Try 2 of 2 (Final Chance)";
      setTimeout(() => renderErrorArenaOptions(item, -1, false), 260);
      fb.className = "err-feedback-box hint";
      fb.innerHTML = `<strong>Almost there! Don't give up — try once more.</strong><div style="margin-top:6px;">${escapeHtml(getCleanHintText(item))}</div><div style="margin-top:4px; font-size:12px;"><em>50-50 Clue applied: 2 choices narrowed down.</em></div>`;
      fb.style.display = "block";
      return;
    }

    // Wrong on Try 2 -> Reveal full solution & keep PENDING
    errLocked = true;
    renderErrorArenaOptions(item, chosenOpt, true);
    const conceptExtra = getUnitContentsFallback(item.unit);
    fb.className = "err-feedback-box reveal";
    fb.innerHTML = `<strong>No worries — study this carefully and you'll nail it next time!</strong>
      <div style="margin-top:6px;"><strong>Correct Answer:</strong> ${escapeHtml(LETTERS[correctOpt - 1] || correctOpt)} — ${escapeHtml(item.options[correctOpt - 1] || "")}</div>
      ${item.solution ? `<div style="margin-top:6px; font-size:12.5px;">${escapeHtml(item.solution)}</div>` : ""}
      ${conceptExtra ? `<div style="margin-top:6px; font-size:12px;"><strong>Revise Unit Contents:</strong> ${escapeHtml(conceptExtra)}</div>` : ""}`;
    fb.style.display = "block";
    el("errNextBtn").style.display = "inline-flex";
    syncErrorAttempt(item, "STILL_WRONG");
  }

  function showErrorSessionComplete() {
    el("errArenaWrap").style.display = "none";
    el("errCompleteWrap").style.display = "block";
    el("errCompleteSummary").textContent = `You conquered ${errSessionConquered} error${errSessionConquered === 1 ? "" : "s"} this session! Remaining pending: ${errorSummary.pendingErrors} • Total Errors Solved: ${errorSummary.resolvedErrors}.`;
    M().burstConfetti();
  }

  /* ---------- Tab 5: Saved Mistakes & Bookmarks ---------- */
  function getBookmarks() {
    const arr = readJson(STORAGE.bookmarks, []);
    return Array.isArray(arr) ? arr : [];
  }
  function toggleBookmark(item) {
    const list = getBookmarks();
    const key = `${item.testTitle}::${item.qNo}`;
    const idx = list.findIndex((b) => b.key === key);
    if (idx >= 0) {
      list.splice(idx, 1);
      writeJson(STORAGE.bookmarks, list);
      return false;
    }
    list.unshift(Object.assign({ key, savedAt: new Date().toISOString() }, item));
    writeJson(STORAGE.bookmarks, list);
    return true;
  }
  function renderSavedMistakes() {
    const wrap = el("savedListWrap");
    const q = normText(el("savedSearchInput").value);
    const list = getBookmarks().filter((b) =>
      !q || normText(`${b.question} ${b.section} ${b.subject} ${b.testTitle}`).includes(q)
    );
    wrap.innerHTML = "";
    if (list.length === 0) {
      wrap.innerHTML = `<div class="empty-state">No bookmarked questions yet. Tap <strong>★ Save</strong> on any question during Solution Review to collect tricky questions here!</div>`;
      return;
    }
    list.forEach((b) => {
      const card = document.createElement("article");
      card.className = "review-card";
      card.innerHTML = `
        <div class="q-header">
          <div class="q-header-left">
            <span class="q-num-badge">Q.${escapeHtml(b.qNo)}</span>
            <span class="q-sub-tag">${escapeHtml(b.section || b.subject || "")}</span>
          </div>
          <button type="button" class="btn btn-outline btn-sm mastered-btn">Mark Mastered</button>
        </div>
        <div style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant); margin-bottom:6px;">${escapeHtml(b.testTitle || "")}</div>
        <div class="q-text" style="font-size:14.5px;">${escapeHtml(b.question)}</div>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn btn-tonal btn-sm reveal-btn">Tap to Reveal Answer</button>
        </div>
        <div class="solution-box" style="display:none; margin-top:10px;">
          <h4>Answer: ${escapeHtml(LETTERS[b.correctIndex] || b.correctIndex + 1)} &mdash; ${escapeHtml((b.options && b.options[b.correctIndex]) || "")}</h4>
          <p style="font-size:13px; margin-top:4px;">${escapeHtml(b.solution || "No explanation provided.")}</p>
        </div>
      `;
      const revBtn = card.querySelector(".reveal-btn");
      const solBox = card.querySelector(".solution-box");
      revBtn.addEventListener("click", () => {
        const showing = solBox.style.display !== "none";
        solBox.style.display = showing ? "none" : "block";
        revBtn.textContent = showing ? "Tap to Reveal Answer" : "Hide Answer";
      });
      card.querySelector(".mastered-btn").addEventListener("click", () => {
        toggleBookmark(b);
        renderSavedMistakes();
      });
      wrap.appendChild(card);
    });
  }

  /* ---------- Quiz Normalization ---------- */
  function resolveCorrectOptionIndex(q, optionCount) {
    if (typeof q.correctOption === "number" && q.correctOption >= 1 && q.correctOption <= optionCount) return q.correctOption - 1;
    if (typeof q.correctOption === "string" && /^\d+$/.test(q.correctOption.trim())) {
      const n = parseInt(q.correctOption.trim(), 10);
      if (n >= 1 && n <= optionCount) return n - 1;
    }
    if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < optionCount) return q.correctIndex;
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
    const sectionDistribution = {};
    questions.forEach((q) => { sectionDistribution[q.section] = (sectionDistribution[q.section] || 0) + 1; });

    return {
      format: isLegacy ? "PRACTICESYNC_QUIZ_V1" : (raw.format || "OSSSC_MPHWF_QUIZ_V1"),
      testId: raw.testId || "",
      allowReattempt: raw.allowReattempt !== false,
      cutoffMarks: raw.cutoffMarks !== undefined && raw.cutoffMarks !== null && raw.cutoffMarks !== "" ? Number(raw.cutoffMarks) || 0 : 0,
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
      if (!map.has(q.section)) map.set(q.section, { name: q.section, firstIdx: idx, count: 1 });
      else map.get(q.section).count++;
    });
    return Array.from(map.values());
  }

  async function openTestFromCatalog(entry) {
    currentTestMeta = entry;
    try {
      if (entry.source === "sheet") await loadAndShowPreExamBySheetId(entry.testId);
      else await loadAndShowPreExamBySlug(entry.slug);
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
    currentQuiz.testId = currentQuiz.testId || `static:${slug}`;
    renderPreExam();
  }
  async function loadAndShowPreExamBySheetId(testId) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL is not configured in config.js.");
    currentTestKey = `sheet:${testId}`;
    const data = await gasGet({ action: "getTest", testId });
    if (!data || !data.ok || !data.quiz) {
      throw new Error((data && data.error) || `Sheet test "${testId}" could not be loaded.`);
    }
    currentQuiz = normalizeQuiz(data.quiz);
    currentQuiz.testId = testId;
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
    const preCutoff = el("preCutoffRow");
    if (preCutoff) {
      const cm = Number(currentQuiz.cutoffMarks) || (currentTestMeta ? Number(currentTestMeta.cutoffMarks) || 0 : 0);
      if (cm > 0) {
        const pct = currentQuiz.maxMarks > 0 ? Math.round((cm / currentQuiz.maxMarks) * 100) : 0;
        preCutoff.textContent = `Cutoff: ${formatNum(cm)} / ${formatNum(currentQuiz.maxMarks)} (${pct}%)`;
        preCutoff.style.display = "block";
      } else {
        preCutoff.style.display = "none";
      }
    }

    const tbody = el("preSectionTbody");
    tbody.innerHTML = "";
    sectionsMeta.forEach((s) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(s.name)}</td><td style="text-align:right; font-weight:700;">${s.count}</td>`;
      tbody.appendChild(tr);
    });

    if (verifiedStudent) {
      el("studentNameInput").value = verifiedStudent.name || "";
      el("studentIdInput").value = verifiedStudent.rollNo || "";
    } else {
      const savedProfile = readJson(STORAGE.profile, { name: "", id: "" });
      if (!el("studentNameInput").value) el("studentNameInput").value = savedProfile.name || "";
      if (!el("studentIdInput").value) el("studentIdInput").value = savedProfile.id || "";
    }
    el("preFormError").classList.remove("show");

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

  async function validateStudentBeforeExam() {
    const err = el("preFormError");
    err.classList.remove("show");
    const name = el("studentNameInput").value.trim();
    const roll = el("studentIdInput").value.trim();
    const btn = el("startExamBtn");
    const oldText = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Verifying..."; }
    try {
      const res = await verifyStudentCredentials(name, roll);
      if (!res.ok) {
        err.textContent = res.error;
        err.classList.add("show");
        return false;
      }
      verifiedStudent = Object.assign({}, res.student, { completedTestIds: res.completedTestIds || [] });
      writeJson(STORAGE.verified, verifiedStudent);
      currentStudent = { name: verifiedStudent.name, id: verifiedStudent.rollNo };
      writeJson(STORAGE.profile, currentStudent);
      updateVerifiedChip();

      // Check per-test allowReattempt === false
      if (currentQuiz && currentQuiz.allowReattempt === false && currentQuiz.testId) {
        const already = (verifiedStudent.completedTestIds || []).some(
          (id) => id === currentQuiz.testId || normText(id) === normText(currentQuiz.testTitle)
        );
        if (already) {
          err.textContent = "You have already submitted this test. Reattempts are disabled by your teacher.";
          err.classList.add("show");
          return false;
        }
      }
      return true;
    } catch (e) {
      err.textContent = "Verification failed: " + (e.message || e);
      err.classList.add("show");
      return false;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = oldText || "Verify & Start Exam"; }
    }
  }

  /* ---------- CBT Exam Engine ---------- */
  async function startNewExam() {
    if (!(await validateStudentBeforeExam())) return;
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
  async function resumeSavedExam() {
    if (!(await validateStudentBeforeExam())) return;
    const s = readJson(STORAGE.sessionPrefix + currentTestKey, null);
    if (!s) { startNewExam(); return; }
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
    timeSpentMs[currentIdx] = (timeSpentMs[currentIdx] || 0) + Math.max(0, now - activeQStartedAt);
    activeQStartedAt = now;
  }
  function saveSessionState() {
    if (!currentQuiz || isSubmitted || !currentTestKey) return;
    flushActiveQuestionTime();
    writeJson(STORAGE.sessionPrefix + currentTestKey, {
      attemptId, responses, marked, visited, timeSpentMs, remainingSec, currentIdx, isSubmitted: false, updatedAt: Date.now()
    });
  }
  function onTick() {
    if (isSubmitted) return;
    remainingSec = Math.max(0, remainingSec - 1);
    updateTimerDisplay();
    if (remainingSec <= 0) finalizeSubmission();
  }
  function updateTimerDisplay() {
    const pill = el("examTimerPill");
    pill.textContent = formatMMSS(remainingSec);
    pill.classList.toggle("warn", remainingSec <= 300);
  }
  function renderSectionBar() {
    const bar = el("sectionBar");
    if (sectionsMeta.length <= 1) { bar.classList.remove("show"); bar.innerHTML = ""; return; }
    const currentSec = currentQuiz.questions[currentIdx].section;
    bar.innerHTML = "";
    sectionsMeta.forEach((sec) => {
      let attempted = 0;
      currentQuiz.questions.forEach((q, idx) => { if (q.section === sec.name && responses[idx] !== null) attempted++; });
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
      btn.innerHTML = `<span class="opt-badge">${LETTERS[i] || i + 1}</span><span class="opt-text">${escapeHtml(optText)}</span><span class="opt-radio" aria-hidden="true"></span>`;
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
    el("saveNextBtn").textContent = currentIdx === currentQuiz.totalQuestions - 1 ? "Submit" : "Save & Next";
    const mkBtn = el("markBtn");
    mkBtn.classList.toggle("active", Boolean(marked[currentIdx]));
    mkBtn.textContent = marked[currentIdx] ? "Unmark" : "Mark";
  }
  function renderPalette() {
    const n = currentQuiz.totalQuestions;
    el("paletteProgressText").textContent = `${responses.filter((r) => r !== null).length}/${n}`;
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
      const panel = el("palettePanel");
      panel.classList.add("open");
      el("paletteBackdrop").classList.add("show");
      M().animateDrawerOpen(panel);
    }
  }
  function closePaletteDrawer() {
    el("palettePanel").classList.remove("open");
    el("paletteBackdrop").classList.remove("show");
  }

  /* ---------- Submit, Scoring & Cutoff Indicator ---------- */
  function openSubmitModal() {
    flushActiveQuestionTime();
    const ans = responses.filter((r) => r !== null).length;
    el("modAnswered").textContent = String(ans);
    el("modMarked").textContent = String(marked.filter(Boolean).length);
    el("modUnanswered").textContent = String(currentQuiz.totalQuestions - ans);
    el("submitModal").classList.add("show");
  }
  function closeSubmitModal() { el("submitModal").classList.remove("show"); }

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
      if (!secStats[q.section]) secStats[q.section] = { section: q.section, correct: 0, wrong: 0, skipped: 0, total: 0, timeSec: 0 };
      secStats[q.section].total++;
      const qTimeSec = Math.round((timeSpentMs[i] || 0) / 1000);
      secStats[q.section].timeSec += qTimeSec;
      if (status === "Correct") secStats[q.section].correct++;
      else if (status === "Incorrect") secStats[q.section].wrong++;
      else secStats[q.section].skipped++;
      qRows.push({
        qNo: q.qNo, section: q.section, subject: q.subject, unit: q.unit,
        difficulty: q.difficulty, questionStyle: q.questionStyle,
        selected: sel === null ? "" : sel + 1, correctOption: q.correctIndex + 1,
        status, timeSec: qTimeSec,
        question: status === "Incorrect" ? q.question : "",
        options: status === "Incorrect" ? q.options : [],
        solution: status === "Incorrect" ? q.solution : ""
      });
    });
    const attempted = correct + wrong;
    const grossMarks = +(correct * marksPerQ).toFixed(2);
    const negativeMarks = +(wrong * neg).toFixed(2);
    const netScore = +(grossMarks - negativeMarks).toFixed(2);
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const totalTimeSec = Math.max(0, totalDurationSec - remainingSec);
    const sectionTimes = {};
    const sectionBreakdown = Object.values(secStats).map((s) => {
      const sScore = +(s.correct * marksPerQ - s.wrong * neg).toFixed(2);
      const sAtt = s.correct + s.wrong;
      sectionTimes[s.section] = s.timeSec;
      return {
        ...s,
        score: sScore,
        accuracy: sAtt > 0 ? Math.round((s.correct / sAtt) * 100) : 0,
        avgTimePerQSec: s.total > 0 ? Math.round(s.timeSec / s.total) : 0,
        timeSharePct: totalTimeSec > 0 ? Math.round((s.timeSec / totalTimeSec) * 100) : 0
      };
    });
    const getSecScore = (kw) => {
      const f = sectionBreakdown.find((s) => s.section.toLowerCase().includes(kw));
      return f ? f.score : "";
    };
    const cutoffMarks = Number(currentQuiz.cutoffMarks) || (currentTestMeta ? Number(currentTestMeta.cutoffMarks) || 0 : 0);
    return {
      action: "submitResult",
      attemptId,
      testId: currentQuiz.testId || "",
      cutoffMarks,
      submittedAt: new Date().toISOString(),
      studentName: currentStudent.name,
      studentId: currentStudent.id,
      testTitle: currentQuiz.testTitle,
      mode: currentQuiz.mode,
      totalQuestions: currentQuiz.totalQuestions,
      attempted, correct, wrong, skipped, grossMarks, negativeMarks, netScore,
      maxMarks: currentQuiz.maxMarks, accuracy, timeTakenSec: totalTimeSec,
      timeTakenFormatted: formatMMSS(totalTimeSec),
      sectionScores: {
        anmTheory: getSecScore("theory"),
        practical: getSecScore("practical"),
        arithmetic: getSecScore("arithmetic"),
        english: getSecScore("english")
      },
      sectionTimes,
      sectionBreakdown,
      questions: qRows
    };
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
    mergeSubmittedQuestionsIntoUnitStats(lastResultPayload.questions);
    const completed = readJson(STORAGE.completed, {});
    completed[currentTestKey] = {
      netScore: lastResultPayload.netScore,
      maxMarks: lastResultPayload.maxMarks,
      accuracy: lastResultPayload.accuracy,
      completedAt: lastResultPayload.submittedAt
    };
    writeJson(STORAGE.completed, completed);

    if (verifiedStudent && lastResultPayload.testId) {
      const set = new Set(verifiedStudent.completedTestIds || []);
      set.add(lastResultPayload.testId);
      verifiedStudent.completedTestIds = Array.from(set);
      writeJson(STORAGE.verified, verifiedStudent);
    }

    renderResultScreen(lastResultPayload);
    showScreen("resultScreen");
    syncCurrentResult();
  }

  function setSyncPill(cls, text, showRetry) {
    const pill = el("resSyncPill");
    pill.className = "sync-pill " + cls;
    pill.textContent = text;
    el("resRetrySyncBtn").style.display = showRetry ? "inline-flex" : "none";
  }
  async function syncCurrentResult() {
    if (!lastResultPayload) return;
    if (!WEB_APP_URL) { setSyncPill("warn", "Local mode (WEB_APP_URL not set)", false); return; }
    setSyncPill("", "Syncing result...", false);
    try {
      const res = await gasPost(lastResultPayload);
      if (res && res.ok) {
        removePendingPayload(lastResultPayload.attemptId);
        setSyncPill("ok", res.duplicate ? "Already Synced" : "Synced to Sheet", false);
      } else {
        throw new Error((res && res.error) || "Sync failed");
      }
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

    // Teacher-Controlled Test Cutoff Check (Zero-Overlap)
    const scorePct = p.maxMarks > 0 ? Math.max(0, Math.round((p.netScore / p.maxMarks) * 1000) / 10) : 0;
    const cutoff = Number(p.cutoffMarks) || 0;
    const cutoffPct = cutoff > 0 && p.maxMarks > 0 ? Math.min(100, Math.round((cutoff / p.maxMarks) * 1000) / 10) : 0;
    const fill = el("cutoffFillBar");
    const pin = el("cutoffPinMarker");
    const verdict = el("cutoffVerdictBadge");
    const targetTxt = el("cutoffTargetText");
    const helperTxt = el("cutoffHelperText");

    el("cutoffScorePctText").textContent = `Your Score: ${formatNum(p.netScore)} / ${formatNum(p.maxMarks)} (${scorePct}%)`;
    M().animateBarWidth(fill, Math.min(100, scorePct));

    if (cutoff > 0) {
      const cleared = p.netScore >= cutoff;
      fill.classList.toggle("below", !cleared);
      pin.style.display = "block";
      pin.style.left = `${cutoffPct}%`;
      verdict.className = "cutoff-badge " + (cleared ? "cleared" : "below");
      verdict.textContent = cleared ? "Cutoff Cleared ✓" : "Below Cutoff";
      targetTxt.textContent = `Test Cutoff: ${formatNum(cutoff)} / ${formatNum(p.maxMarks)} (${cutoffPct}%)`;
      const diff = +(p.netScore - cutoff).toFixed(2);
      helperTxt.textContent = cleared
        ? `You beat the cutoff by +${formatNum(diff)} mark${Math.abs(diff) === 1 ? "" : "s"}.`
        : `Need ${formatNum(Math.abs(diff))} more mark${Math.abs(diff) === 1 ? "" : "s"} to clear cutoff.`;
    } else {
      fill.classList.remove("below");
      pin.style.display = "none";
      verdict.className = "cutoff-badge none";
      verdict.textContent = "Not Set";
      targetTxt.textContent = "Cutoff: Not Set by Teacher";
      helperTxt.textContent = "";
    }

    // Donut
    const C = 2 * Math.PI * 48;
    const total = Math.max(1, p.totalQuestions);
    const corLen = (p.correct / total) * C;
    const wrgLen = (p.wrong / total) * C;
    el("donutCorrectArc").setAttribute("stroke-dasharray", `${corLen} ${C}`);
    el("donutCorrectArc").setAttribute("stroke-dashoffset", "0");
    el("donutWrongArc").setAttribute("stroke-dasharray", `${wrgLen} ${C}`);
    el("donutWrongArc").setAttribute("stroke-dashoffset", String(-corLen));

    // Section-Wise Performance & Time Breakdown
    const tbody = el("resSectionTbody");
    tbody.innerHTML = "";
    p.sectionBreakdown.forEach((s) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHtml(s.section)}</strong><div class="time-share-track"><div class="time-share-fill" style="width:${s.timeSharePct || 0}%;"></div></div></td>
        <td><strong>${formatNum(s.score)} / ${s.total}</strong></td>
        <td><span style="color:var(--md-sys-color-success); font-weight:700;">${s.correct}</span> / <span style="color:var(--md-sys-color-error); font-weight:700;">${s.wrong}</span> / ${s.skipped}</td>
        <td>${s.accuracy}%</td>
        <td>${escapeHtml(formatDurationLabel(s.timeSec || 0))} <span style="font-size:11px; color:var(--md-sys-color-on-surface-variant);">(${s.timeSharePct || 0}%)</span></td>
        <td>${s.avgTimePerQSec || 0}s/Q</td>
      `;
      tbody.appendChild(tr);
    });

    // Mini progress card in this mode (if student has 2+ attempts)
    const miniCard = el("resMiniProgressCard");
    if (miniCard) {
      const modeHist = filterAttemptsByMode(perfAttemptsCache, p.mode);
      const combined = [...modeHist];
      if (!combined.some((a) => a.attemptId === p.attemptId)) combined.push(p);
      if (combined.length >= 2) {
        miniCard.style.display = "block";
        renderProgressGraph({
          canvas: el("resMiniCanvas"),
          tooltip: el("resMiniTooltip"),
          insightEl: el("resMiniInsightPill"),
          emptyNoteEl: null,
          attempts: combined,
          mode: p.mode,
          metric: "score"
        });
      } else {
        miniCard.style.display = "none";
      }
    }

    el("revCntAll").textContent = String(p.totalQuestions);
    el("revCntCorrect").textContent = String(p.correct);
    el("revCntIncorrect").textContent = String(p.wrong);
    el("revCntSkipped").textContent = String(p.skipped);
    activeReviewFilter = "all";
    document.querySelectorAll("[data-review-filter]").forEach((t) => t.classList.toggle("active", t.dataset.reviewFilter === "all"));
    renderSolutionList();
  }

  function renderSolutionList() {
    const wrap = el("reviewList");
    wrap.innerHTML = "";
    const savedKeys = new Set(getBookmarks().map((b) => b.key));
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
      const bmKey = `${currentQuiz.testTitle}::${q.qNo}`;
      const isSaved = savedKeys.has(bmKey);
      const optsHtml = q.options.map((opt, idx) => {
        if (!opt && idx >= 2) return "";
        let cls = "opt-card";
        if (idx === q.correctIndex) cls += " is-correct";
        else if (sel === idx && idx !== q.correctIndex) cls += " is-wrong";
        return `<div class="${cls}" style="cursor:default;"><span class="opt-badge">${LETTERS[idx] || idx + 1}</span><span class="opt-text">${escapeHtml(opt)}</span><span class="opt-radio"></span></div>`;
      }).join("");
      const solLines = (q.solution || "No detailed explanation provided.").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => `<li>${escapeHtml(l)}</li>`).join("");
      const card = document.createElement("article");
      card.className = "review-card";
      card.innerHTML = `
        <div class="q-header">
          <div class="q-header-left">
            <span class="q-num-badge">Q.${escapeHtml(q.qNo)}</span>
            <span class="review-status-pill ${stCls}">${stLbl}</span>
            <span class="marks-tag">Time: ${formatDurationLabel(timeSec)}</span>
          </div>
          <button type="button" class="bookmark-btn ${isSaved ? "saved" : ""}">${isSaved ? "★ Saved" : "☆ Save"}</button>
        </div>
        <div class="q-text" style="font-size:15px;">${escapeHtml(q.question)}</div>
        <div class="options-list">${optsHtml}</div>
        <div class="solution-box">
          <h4>Solution (Correct Option: ${LETTERS[q.correctIndex] || q.correctIndex + 1})</h4>
          <ul class="solution-lines">${solLines}</ul>
        </div>
      `;
      const bmBtn = card.querySelector(".bookmark-btn");
      bmBtn.addEventListener("click", () => {
        const nowSaved = toggleBookmark({
          testTitle: currentQuiz.testTitle,
          qNo: q.qNo,
          section: q.section,
          subject: q.subject,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          solution: q.solution
        });
        bmBtn.classList.toggle("saved", nowSaved);
        bmBtn.textContent = nowSaved ? "★ Saved" : "☆ Save";
        M().animatePop(bmBtn);
      });
      wrap.appendChild(card);
    });
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    ["homeThemeBtn", "preThemeBtn", "examThemeBtn", "resThemeBtn"].forEach((id) => {
      const b = el(id);
      if (b) b.addEventListener("click", toggleTheme);
    });
    document.querySelectorAll(".m3-nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });
    document.querySelectorAll("[data-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeHomeFilter = pill.dataset.filter;
        document.querySelectorAll("[data-filter]").forEach((p) => p.classList.toggle("active", p === pill));
        renderTestsGrid();
      });
    });
    document.querySelectorAll("[data-syl-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeSylFilter = pill.dataset.sylFilter;
        document.querySelectorAll("[data-syl-filter]").forEach((p) => p.classList.toggle("active", p === pill));
        renderSyllabus();
      });
    });
    document.querySelectorAll("[data-prog-mode]").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeProgMode = pill.dataset.progMode;
        document.querySelectorAll("[data-prog-mode]").forEach((p) => p.classList.toggle("active", p === pill));
        renderInteractiveProgressGraph();
      });
    });
    document.querySelectorAll("[data-prog-metric]").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeProgMetric = pill.dataset.progMetric;
        document.querySelectorAll("[data-prog-metric]").forEach((p) => p.classList.toggle("active", p === pill));
        renderInteractiveProgressGraph();
      });
    });
    el("refreshQuoteBtn").addEventListener("click", () => {
      quoteOffset++;
      renderDailyQuote();
      M().animatePop(el("refreshQuoteBtn"));
    });
    el("topSignInBtn").addEventListener("click", () => openAuthModal());
    el("switchStudentBtn").addEventListener("click", () => openAuthModal());
    el("perfVerifyBtn").addEventListener("click", () => openAuthModal());
    el("authCancelBtn").addEventListener("click", closeAuthModal);
    el("authVerifyBtn").addEventListener("click", handleAuthModalSubmit);
    el("authLogoutBtn").addEventListener("click", () => {
      verifiedStudent = null;
      removeKey(STORAGE.verified);
      updateVerifiedChip();
      renderTestsGrid();
      closeAuthModal();
      if (activeTab === "performance") loadPerformanceMatrix();
    });

    el("lbTestSelect").addEventListener("change", () => loadLeaderboard(el("lbTestSelect").value));
    el("lbRefreshBtn").addEventListener("click", () => loadLeaderboard(el("lbTestSelect").value));
    el("perfRefreshBtn").addEventListener("click", loadPerformanceMatrix);
    el("sylSearchInput").addEventListener("input", renderSyllabus);
    el("sylExpandAllBtn").addEventListener("click", () => {
      sylExpandAll = !sylExpandAll;
      renderSyllabus();
    });
    el("sylVerifyBtn").addEventListener("click", () => openAuthModal(() => loadUnitStatsQuietly()));
    el("sylSyncCloudBtn").addEventListener("click", () => syncSyllabusToCloud(false));
    el("homeFixErrorsBtn").addEventListener("click", () => switchTab("errors"));
    el("perfFixErrorsBtn").addEventListener("click", () => switchTab("errors"));
    el("errVerifyBtn").addEventListener("click", () => openAuthModal(() => openErrorLabQueue()));
    el("errSectionFilter").addEventListener("change", () => { populateErrorLabFilters(); updateErrorQueueSummary(); });
    el("errUnitFilter").addEventListener("change", updateErrorQueueSummary);
    el("errSourceFilter").addEventListener("change", updateErrorQueueSummary);
    el("errRefreshBtn").addEventListener("click", fetchErrorBank);
    el("startErrorSessionBtn").addEventListener("click", () => startErrorSession());
    el("errExitArenaBtn").addEventListener("click", openErrorLabQueue);
    el("errNextBtn").addEventListener("click", () => {
      errSessionIdx++;
      if (errSessionIdx >= errSessionQueue.length) showErrorSessionComplete();
      else renderErrorArenaQuestion();
    });
    el("errBackToQueueBtn").addEventListener("click", openErrorLabQueue);
    el("errGoSyllabusBtn").addEventListener("click", () => switchTab("syllabus"));
    el("errGoPerfBtn").addEventListener("click", () => switchTab("performance"));
    el("savedSearchInput").addEventListener("input", renderSavedMistakes);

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
    el("paletteSubmitBtn").addEventListener("click", () => { closePaletteDrawer(); openSubmitModal(); });

    el("prevBtn").addEventListener("click", () => goToQuestion(currentIdx - 1));
    el("markBtn").addEventListener("click", () => {
      marked[currentIdx] = !marked[currentIdx];
      renderQuestion(); renderPalette(); saveSessionState();
    });
    el("clearBtn").addEventListener("click", () => {
      responses[currentIdx] = null;
      renderQuestion(); renderPalette(); renderSectionBar(); saveSessionState();
    });
    el("saveNextBtn").addEventListener("click", () => {
      if (currentIdx === currentQuiz.totalQuestions - 1) openSubmitModal();
      else goToQuestion(currentIdx + 1);
    });

    el("cancelSubmitBtn").addEventListener("click", closeSubmitModal);
    el("confirmSubmitBtn").addEventListener("click", finalizeSubmission);
    el("resHomeBtn").addEventListener("click", goHome);
    el("resRetrySyncBtn").addEventListener("click", syncCurrentResult);
    el("resLeaderboardBtn").addEventListener("click", () => {
      const targetId = (lastResultPayload && lastResultPayload.testId) || "ALL";
      goHome();
      populateLeaderboardSelect();
      if (Array.from(el("lbTestSelect").options).some((o) => o.value === targetId)) {
        el("lbTestSelect").value = targetId;
      }
      switchTab("leaderboard");
    });
    el("reattemptBtn").addEventListener("click", () => {
      removeKey(STORAGE.sessionPrefix + currentTestKey);
      renderPreExam();
    });
    el("jumpToSolutionsBtn").addEventListener("click", () => el("solutionsAnchor").scrollIntoView({ behavior: "smooth" }));
    document.querySelectorAll("[data-review-filter]").forEach((tab) => {
      tab.addEventListener("click", () => {
        activeReviewFilter = tab.dataset.reviewFilter;
        document.querySelectorAll("[data-review-filter]").forEach((t) => t.classList.toggle("active", t === tab));
        renderSolutionList();
      });
    });

    window.addEventListener("beforeunload", () => {
      if (!isSubmitted && currentQuiz && el("examScreen").classList.contains("active")) saveSessionState();
    });
    window.addEventListener("online", retryPendingQueue);
  }

  function goHome() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (autoSaveTimer) { clearInterval(autoSaveTimer); autoSaveTimer = null; }
    if (window.location.search) window.history.replaceState({}, "", window.location.pathname);
    showScreen("homeScreen");
    renderHomePendingBanner();
    renderTestsGrid();
  }

  async function init() {
    if (CFG.PORTAL_TITLE) {
      document.title = CFG.PORTAL_TITLE;
      el("homePortalTitle").textContent = CFG.PORTAL_TITLE;
    }
    if (CFG.INSTITUTE_NAME) el("homeInstituteName").textContent = CFG.INSTITUTE_NAME;

    verifiedStudent = readJson(STORAGE.verified, null);
    updateVerifiedChip();

    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    updateLiveClock();
    setInterval(updateLiveClock, 1000);
    renderDailyQuote();
    bindEvents();
    renderHomePendingBanner();
    retryPendingQueue();

    const params = new URLSearchParams(window.location.search);
    const slug = params.get("test");
    const sheetTestId = params.get("sheetTest");
    try {
      if (slug) { await loadAndShowPreExamBySlug(slug); return; }
      if (sheetTestId) { await loadAndShowPreExamBySheetId(sheetTestId); return; }
    } catch (err) {
      alert("Direct test link failed: " + (err.message || err));
    }

    await loadCatalog();
    if (verifiedStudent && verifiedStudent.rollNo) loadUnitStatsQuietly();
    renderSyllabus();
  }

  init();
})();
