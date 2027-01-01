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
    syllabusMeta: "ossscSyllabusMetaV1",
    portalCachePrefix: "ossscPortalCacheV2_",
    pendingQueue: "ossscPendingSyncV5",
    errorBatch: "ossscPendingErrorBatchV1"
  };

  const TAB_CACHE_TTL_MS = 90 * 1000;
  const ERR_CACHE_TTL_MS = 120 * 1000;
  const SYLLABUS_TTL_MS = 24 * 60 * 60 * 1000;

  const ICON_MOON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const ICON_SUN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

  const el = (id) => document.getElementById(id);

  // Runtime config (overridden by bootstrap/initPortal from STUDENTS G:H)
  let runtimeCfg = {
    DEFAULT_TIME_PER_Q_SEC: Number(CFG.DEFAULT_TIME_PER_Q_SEC) || 60,
    TARGET_CUTOFF_PCT: Math.max(1, Math.min(100, Number(CFG.TARGET_CUTOFF_PCT) || 75)),
    MARKS_RIGHT: Number(CFG.MARKS_RIGHT) || 1,
    MARKS_WRONG: Math.abs(Number(CFG.MARKS_WRONG) || 0.25),
    REQUIRE_ROSTER_AUTH: true
  };

  let currentStudent = null; // { rollNo, name }
  let activeTab = "tests";
  let lastPortalTab = "tests";
  let currentAnalysisDetail = null; // { attempt, questions, canReattempt, isLegacyForm }
  let catalog = { totals: { total: 0, unattempted: 0, incorrect: 0, fixed: 0 }, blueprint: { "ANM Syllabus Theory": 60, "Practical Skills": 25, "Arithmetic (HSC Standard)": 10, "English (HSC Standard)": 5 }, sections: [] };
  let syllabusTree = [];

  // Launcher State
  let launcherMode = "content_wise";
  let launcherSection = "ANM Syllabus Theory";
  let launcherCount = 20;
  let launcherPool = "mixed";
  let launcherDiff = "mixed";

  // Performance Data & View Mode State (Default = Horizontal Bar Graph, Single Metric)
  let perfCache = null;
  let perfLoadedAt = 0;
  let perfViewModes = { subj: "graph", unit: "graph", cont: "graph", hist: "graph" };
  let perfMetricModes = { subj: "net", unit: "net", cont: "net", hist: "net" };
  let perfSortModes = { subj: "low", unit: "low", cont: "low", hist: "newest" };
  let perfHistSource = "all";
  let perfHistExpanded = false;
  let perfSlowExpanded = false;

  function cleanMixedLabel(val, fallback) {
    const s = String(val || "").trim();
    if (!s || /^n\/?a$/i.test(s)) return fallback || "Mixed";
    return s;
  }

  // Motion loader consolidated to portal-fx.js (motion@15.0.3 + WAAPI fallback)
  const prefersReducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let motionModPromise = null;
  function getMotion() {
    if (prefersReducedMotion()) return Promise.resolve(null);
    if (!motionModPromise) {
      motionModPromise = import("https://cdn.jsdelivr.net/npm/motion@15.0.3/+esm").catch(() => null);
    }
    return motionModPromise;
  }

  function getInitials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function animateCountUp(node, targetVal, suffix, durSec) {
    if (!node) return;
    const end = Number(targetVal) || 0;
    const suf = suffix || "";
    if (prefersReducedMotion()) {
      node.textContent = fmtNum(end) + suf;
      return;
    }
    const durMs = (durSec || 0.6) * 1000;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / durMs);
      const eased = 1 - Math.pow(1 - p, 3);
      node.textContent = fmtNum(end * eased) + suf;
      if (p < 1) requestAnimationFrame(tick);
      else node.textContent = fmtNum(end) + suf;
    };
    requestAnimationFrame(tick);
  }

  // Daily OSSSC MPHW(F) / ANM Aspirant Quotes (32 curated, rotated deterministically by day of year)
  const DAILY_QUOTES = [
    "Consistency beats intensity. 20 focused questions every day build an unshakeable rank.",
    "Every error you understand today is a mark you protect on exam day.",
    "Calm minds read questions accurately. Practice steady, think clear.",
    "Your service as an MPHW(F) starts with the discipline you show at your study desk.",
    "Revision turns hesitation into confidence—revisit your tough topics one by one.",
    "Do not fear wrong answers in practice; they are your clearest roadmap to selection.",
    "Strong fundamentals in Community Health and Midwifery carry half the battle.",
    "A minute per question is plenty when your concepts are crisp and calm.",
    "Small daily improvements compound into remarkable OSSSC exam scores.",
    "Read every option carefully—distractors are designed to catch hurried readers.",
    "Your future patients deserve a knowledgeable, compassionate health worker. Keep learning.",
    "Treat every mock test like the real exam, and the real exam will feel familiar.",
    "Master the syllabus unit by unit; big goals shrink when broken into daily steps.",
    "Accuracy protects you from negative marking. Skip wisely, guess never.",
    "Progress is quiet—keep showing up even on the days you feel tired.",
    "Turning a weak unit into a strong one gives the fastest jump in net score.",
    "Focus on understanding the 'why' behind every answer, not just memorizing letters.",
    "Discipline today creates the appointment letter tomorrow.",
    "Every immunization schedule, dosage, and guideline learned well saves lives and marks.",
    "Stay hydrated, rest well, and keep your study sessions sharp and distraction-free.",
    "Compare yourself only to your score from yesterday.",
    "Speed follows clarity. First get it right, then get it fast.",
    "Honest reattempts build real memory—always try before unlocking the solution.",
    "Arithmetic and English are quick bonus marks when practiced regularly.",
    "Your Error Lab is your personal goldmine—polish every mistake into a strength.",
    "One more topic revised today means one less doubt inside the exam hall.",
    "Believe in your preparation and let your practice logs prove your readiness.",
    "Great nurses stay composed under pressure—train that same composure in timed CBTs.",
    "Never skip the fundamentals; the simplest questions often decide the cutoff.",
    "Keep your notes crisp, your mind calm, and your effort unwavering.",
    "Hard days build strong aspirants. Finish today's set with pride.",
    "You are closer to your goal than you were yesterday—keep moving forward."
  ];

  let heroClockTimer = null;

  function updateTestsHero() {
    const now = new Date();
    const hr = now.getHours();
    const tod = hr < 12 ? "Good Morning" : (hr < 17 ? "Good Afternoon" : "Good Evening");
    const firstName = currentStudent
      ? String(currentStudent.name || currentStudent.rollNo || "").trim().split(/\s+/)[0]
      : "";
    if (el("heroGreeting")) {
      el("heroGreeting").textContent = firstName ? `${tod}, ${firstName}` : "Welcome, Aspirant";
    }
    if (el("heroDateLine")) {
      el("heroDateLine").textContent = new Intl.DateTimeFormat("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(now);
    }
    if (el("heroClockPill")) {
      el("heroClockPill").textContent = new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      }).format(now).toUpperCase();
    }
    if (el("heroQuoteText")) {
      const startOfYear = new Date(now.getFullYear(), 0, 0);
      const dayOfYear = Math.floor((now - startOfYear) / 86400000);
      el("heroQuoteText").textContent = DAILY_QUOTES[dayOfYear % DAILY_QUOTES.length];
    }
  }

  function startHeroClock() {
    updateTestsHero();
    if (heroClockTimer) clearInterval(heroClockTimer);
    heroClockTimer = setInterval(updateTestsHero, 15000);
  }

  // Error Lab State (Two sections: UNSOLVED / SOLVED, forward-counting stopwatch, NO time limit)
  let errActiveBucket = "UNSOLVED";
  let errAllItems = [];
  let errItems = [];
  let errTotalCount = 0;
  let errLoadedAt = 0;
  let untimedQueue = [];
  let untimedIdx = 0;
  let untimedSessionAttempt = null; // { chosenLetter, corrLetter, isCorrect, reattemptTimeSec, item, sourceSection }
  let errSearchTimer = null;
  let errQStartEpochMs = 0;
  let errTimerInterval = null;
  let errElapsedStoppedSec = 0;
  let pendingErrorBatch = [];
  let errorBatchTimer = null;
  let isFlushingErrorBatch = false;

  // Leaderboard (Ranks) State
  let lbRows = [];
  let lbLoadedAt = 0;
  let lbSortKey = "marks";
  let lbMinTimedQs = 1;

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

  const PALETTE_META = {
    ocean: { light: "#365E9D", dark: "#14171D" },
    matcha: { light: "#3F6E52", dark: "#131814" },
    lavender: { light: "#635494", dark: "#15131B" },
    peach: { light: "#A3513E", dark: "#1A1413" },
    mintsky: { light: "#2D6F7A", dark: "#111819" },
    honey: { light: "#84611F", dark: "#181611" }
  };

  function getActivePalette() {
    try {
      const p = localStorage.getItem(STORAGE.palette || "ossscColorPalette") || "ocean";
      return PALETTE_META[p] ? p : "ocean";
    } catch (_) {
      return "ocean";
    }
  }

  function syncThemeDialogState() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const pal = getActivePalette();
    el("modeLightBtn")?.classList.toggle("active", !isDark);
    el("modeDarkBtn")?.classList.toggle("active", isDark);
    document.querySelectorAll("[data-palette-pick]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.palettePick === pal);
    });
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", isDark ? PALETTE_META[pal].dark : PALETTE_META[pal].light);
  }

  function applyPalette(paletteId, playSound) {
    const pal = PALETTE_META[paletteId] ? paletteId : "ocean";
    document.documentElement.setAttribute("data-palette", pal);
    try { localStorage.setItem(STORAGE.palette || "ossscColorPalette", pal); } catch (_) {}
    syncThemeDialogState();
    if (playSound) window.PortalFX?.sfx?.theme();
  }

  function applyTheme(isDark, playSound) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem(STORAGE.theme, isDark ? "1" : "0"); } catch (_) {}
    const btn = el("themeToggleBtn");
    if (btn) btn.innerHTML = isDark ? ICON_SUN : ICON_MOON;
    syncThemeDialogState();
    if (playSound) window.PortalFX?.sfx?.theme();
  }

  function openThemeDialog() {
    syncThemeDialogState();
    const dlg = el("themeDialog");
    if (!dlg) return;
    dlg.classList.add("show");
    window.PortalFX?.sfx?.tabSwitch?.();
    window.PortalFX?.dialogIn(dlg.querySelector(".dialog-card"));
  }

  function closeThemeDialog() {
    el("themeDialog")?.classList.remove("show");
  }

  const ALL_SCREEN_IDS = ["homeScreen", "examScreen", "resultScreen", "notesScreen", "practiceScreen", "practiceResultScreen", "skillMathRunScreen", "skillMathNotesScreen", "skillEngRunScreen", "skillEngNotesScreen"];
  function showScreen(id) {
    document.body.classList.toggle("exam-active", id === "examScreen");
    ALL_SCREEN_IDS.forEach((sid) => {
      const node = el(sid);
      if (node) node.classList.toggle("active", sid === id);
    });
    const target = el(id);
    if (target) window.PortalFX?.enter(target, { opacityOnly: id === "examScreen" });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function switchTab(tab, opts) {
    activeTab = tab;
    let activeBtn = null;
    document.querySelectorAll(".m3-nav-btn").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("active", on);
      if (on) activeBtn = b;
    });
    let activePane = null;
    document.querySelectorAll(".tab-pane").forEach((p) => {
      const on = p.id === "tab-" + tab;
      p.classList.toggle("active", on);
      if (on) activePane = p;
    });
    if (activeBtn) window.PortalFX?.navBounce(activeBtn);
    if (activePane) {
      window.PortalFX?.enter(activePane, { y: 10, duration: 0.24 });
      window.PortalFX?.stagger(activePane.querySelectorAll(":scope > .surface-card, :scope > .kpi-grid > .kpi-tile"), { step: 0.035, maxDelay: 0.28 });
    }
    window.PortalFX?.sfx?.tabSwitch?.();
    if (tab === "tests") {
      window.StudyCoach?.onReturnToDashboard?.();
    }
    if (tab === "errors") loadErrorLab(false);
    if (tab === "performance") {
      if (perfCache && (Date.now() - perfLoadedAt) < TAB_CACHE_TTL_MS) renderPerformanceFromData(perfCache);
      else loadPerformance(false);
    }
    if (tab === "ranks") {
      if (lbRows.length && (Date.now() - lbLoadedAt) < TAB_CACHE_TTL_MS) {
        moveLbSegmentIndicator();
        renderLeaderboard();
      } else {
        loadLeaderboard(false);
      }
    }
    if (tab === "revision" && window.RevisionLab && typeof window.RevisionLab.open === "function") {
      window.RevisionLab.open();
    }
    if (tab === "skills" && window.SkillLab && typeof window.SkillLab.open === "function") {
      window.SkillLab.open(opts && opts.subTab);
    }
  }

  /* ---------- Reusable M3 Loading Toolkit ---------- */
  let inFlightRequests = 0;
  let globalLoaderTimer = null;

  function spinnerSvg(size) {
    const s = size || 16;
    return `<svg class="m3-spinner" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><circle cx="12" cy="12" r="9" opacity="0.28"/><circle cx="12" cy="12" r="9"/></svg>`;
  }

  function setGlobalLinearLoader(active) {
    ["homeLinearLoader", "resLinearLoader"].forEach((id) => {
      const node = el(id);
      if (node) node.classList.toggle("active", Boolean(active));
    });
  }

  function beginRequestLoader() {
    inFlightRequests++;
    if (inFlightRequests === 1 && !globalLoaderTimer) {
      globalLoaderTimer = setTimeout(() => {
        globalLoaderTimer = null;
        if (inFlightRequests > 0) setGlobalLinearLoader(true);
      }, 120);
    }
  }

  function endRequestLoader() {
    inFlightRequests = Math.max(0, inFlightRequests - 1);
    if (inFlightRequests === 0) {
      if (globalLoaderTimer) { clearTimeout(globalLoaderTimer); globalLoaderTimer = null; }
      setGlobalLinearLoader(false);
    }
  }

  function setButtonLoading(btn, isLoading, loadingText, idleText) {
    if (!btn) return;
    if (isLoading) {
      if (!btn.dataset.idleHtml) btn.dataset.idleHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `${spinnerSvg(16)}<span>${esc(loadingText || "Loading...")}</span>`;
    } else {
      btn.disabled = false;
      btn.innerHTML = idleText ? esc(idleText) : (btn.dataset.idleHtml || btn.innerHTML);
    }
  }

  let testPrepTimer = null;
  function openTestPrepOverlay(badgeText) {
    const ov = el("testLoadingOverlay");
    if (!ov) return;
    if (el("testPrepBadge")) el("testPrepBadge").textContent = badgeText || "Preparing Test";
    const msgs = [
      "Selecting questions...",
      "Checking unattempted priority...",
      "Calibrating 60s/Q timer...",
      "Setting up CBT exam interface..."
    ];
    let idx = 0;
    if (el("testPrepCaption")) el("testPrepCaption").textContent = msgs[0];
    if (testPrepTimer) clearInterval(testPrepTimer);
    testPrepTimer = setInterval(() => {
      idx = (idx + 1) % msgs.length;
      if (el("testPrepCaption")) el("testPrepCaption").textContent = msgs[idx];
    }, 1800);
    ov.classList.add("show");
  }

  function closeTestPrepOverlay() {
    if (testPrepTimer) { clearInterval(testPrepTimer); testPrepTimer = null; }
    el("testLoadingOverlay")?.classList.remove("show");
  }

  function skeletonErrorCardsHtml(count) {
    return Array.from({ length: count || 3 }, () => `
      <div class="error-card" aria-hidden="true">
        <div style="display:flex; gap:8px; margin-bottom:12px;">
          <span class="m3-skel skel-pill"></span>
          <span class="m3-skel skel-pill" style="width:70px;"></span>
        </div>
        <div class="m3-skel skel-line" style="margin-bottom:8px;"></div>
        <div class="m3-skel skel-line" style="width:72%; margin-bottom:12px;"></div>
        <div class="m3-skel skel-btn"></div>
      </div>`).join("");
  }

  function skeletonChartHtml() {
    const widths = [78, 62, 85, 54, 71];
    return `<div class="chart-skel" aria-hidden="true">
      <div class="m3-skel skel-pill" style="width:220px; height:36px;"></div>
      <div class="chart-skel-bars">
        ${widths.map((w) => `<div class="chart-skel-row"><span class="m3-skel skel-line sm"></span><div class="chart-skel-track"><span class="m3-skel" style="height:14px; width:${w}%; border-radius:999px;"></span><span class="m3-skel" style="height:14px; flex:1; border-radius:999px; opacity:0.5;"></span></div><span class="m3-skel skel-line sm"></span></div>`).join("")}
      </div>
      <div class="label-small" style="text-align:center; color:var(--md-sys-color-on-surface-variant);">Loading chart...</div>
    </div>`;
  }

  function skeletonTableRowsHtml(cols, rows) {
    return Array.from({ length: rows || 4 }, () =>
      `<tr aria-hidden="true">${Array.from({ length: cols }, () => `<td><div class="m3-skel skel-line sm"></div></td>`).join("")}</tr>`
    ).join("");
  }

  /* ---------- API & Offline Sync Queue ---------- */
  async function apiGet(params) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL is not configured.");
    beginRequestLoader();
    try {
      const qs = new URLSearchParams(params).toString();
      const res = await fetch(`${WEB_APP_URL}?${qs}`, { redirect: "follow" });
      const data = await res.json();
      if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || "Request failed");
      return data;
    } finally {
      endRequestLoader();
    }
  }

  async function apiPost(payload) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL is not configured.");
    beginRequestLoader();
    try {
      const res = await fetch(WEB_APP_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        redirect: "follow",
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || "Sync failed");
      return data;
    } finally {
      endRequestLoader();
    }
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
    if (!q.length) return;
    const btn = el("retrySyncBtn");
    setButtonLoading(btn, true, "Syncing...", "Retry");
    try {
      for (const item of [...q]) {
        try {
          await apiPost(item);
          dequeue(item.attemptId || item.queueId);
        } catch (_) {}
      }
    } finally {
      setButtonLoading(btn, false, "", "Retry");
    }
  }

  /* ---------- Profile ---------- */
  function updateProfileUI() {
    const chip = el("studentProfileChip");
    if (!chip) return;
    if (currentStudent) {
      const fullName = String(currentStudent.name || currentStudent.rollNo || "").trim();
      const firstName = fullName.split(/\s+/)[0] || fullName;
      chip.innerHTML = `<span class="chip-avatar" aria-hidden="true">${esc(getInitials(fullName))}</span><span class="chip-name">${esc(firstName)}</span>`;
      chip.setAttribute("aria-label", `Profile: ${fullName}`);
    } else {
      chip.innerHTML = `<span class="chip-name">Sign In</span>`;
      chip.setAttribute("aria-label", "Student sign in");
    }
    if (el("signOutBtn")) el("signOutBtn").style.display = currentStudent ? "inline-flex" : "none";
    updateTestsHero();
  }

  function openSignInDialog(msg) {
    const err = el("signInError");
    err.textContent = msg || "";
    err.classList.toggle("show", Boolean(msg));
    el("signInIdentifier").value = currentStudent ? currentStudent.rollNo : "";
    el("signInDialog").classList.add("show");
  }

  /* ---------- SWR Boot (initPortal) & Catalog ---------- */
  function portalCacheKey(rollNo) {
    return STORAGE.portalCachePrefix + (rollNo ? String(rollNo).trim().toUpperCase() : "ANON");
  }

  function applyHomeStatsFromSummary(s) {
    if (!s) { renderHomeStatsEmpty(); return; }
    animateCountUp(el("hsAttempted"), s.attempted || 0, "", 0.55);
    animateCountUp(el("hsCorrect"), s.correct || 0, "", 0.55);
    animateCountUp(el("hsIncorrect"), s.incorrect || 0, "", 0.55);
    animateCountUp(el("hsUnattempted"), s.unattempted || 0, "", 0.55);
    animateCountUp(el("hsTotalScore"), s.netMarks || 0, "", 0.6);
    animateCountUp(el("hsAccuracy"), s.accuracy || 0, "%", 0.6);
    if (el("hsAttemptedSub")) el("hsAttemptedSub").textContent = `${s.testsTaken || 0} tests taken`;
    if (el("hsMaxMarksSub")) el("hsMaxMarksSub").textContent = `out of ${fmtNum(s.maxMarks || 0)} max`;
    if (el("hsNetPctSub")) el("hsNetPctSub").textContent = `Net Score ${fmtNum(s.netScorePct || 0)}%`;
  }

  function applyPortalPayload(data, opts) {
    if (!data || typeof data !== "object") return;
    if (data.config) {
      const rawCutoff = Number(data.config.TARGET_CUTOFF_PCT);
      runtimeCfg = {
        DEFAULT_TIME_PER_Q_SEC: Number(data.config.DEFAULT_TIME_PER_Q_SEC) || 60,
        TARGET_CUTOFF_PCT: (isFinite(rawCutoff) && rawCutoff > 0) ? Math.max(1, Math.min(100, rawCutoff)) : runtimeCfg.TARGET_CUTOFF_PCT,
        MARKS_RIGHT: Math.abs(Number(data.config.MARKS_RIGHT)) || 1,
        MARKS_WRONG: Math.abs(Number(data.config.MARKS_WRONG)) || 0.25,
        REQUIRE_ROSTER_AUTH: data.config.REQUIRE_ROSTER_AUTH !== false
      };
      if (data.config.PORTAL_TITLE && el("portalTitle")) {
        const full = el("portalTitle").querySelector(".bt-full");
        if (full) full.textContent = data.config.PORTAL_TITLE;
        else el("portalTitle").textContent = data.config.PORTAL_TITLE;
      }
    }
    if (Array.isArray(data.syllabusTree) && data.syllabusTree.length) {
      syllabusTree = data.syllabusTree;
      writeJson(STORAGE.syllabusCache, syllabusTree);
      writeJson(STORAGE.syllabusMeta, { savedAt: Date.now(), version: data.syllabusVersion || "" });
    }
    const cat = data.catalog || data;
    if (cat.blueprint) catalog.blueprint = cat.blueprint;
    if (cat.totals) catalog.totals = cat.totals;
    if (Array.isArray(cat.sections)) catalog.sections = cat.sections;

    if (el("kpiTimePerQ")) el("kpiTimePerQ").textContent = `${runtimeCfg.DEFAULT_TIME_PER_Q_SEC}s`;
    if (el("launcherPaceLabel")) el("launcherPaceLabel").textContent = `${runtimeCfg.DEFAULT_TIME_PER_Q_SEC} seconds per question`;
    if (el("bankStatusPill")) el("bankStatusPill").textContent = `${catalog.totals.total || 0} Qs • ${catalog.totals.unattempted || 0} New`;
    renderLauncherSelectors();
    renderSectionCards();
    renderCountChips();
    updatePreviewPill();

    if (data.performance && data.performance.summary) {
      perfCache = data.performance;
      perfLoadedAt = (opts && opts.fromCache) ? 0 : Date.now();
      applyHomeStatsFromSummary(data.performance.summary);
      if (activeTab === "performance") renderPerformanceFromData(perfCache);
    } else if (!currentStudent) {
      renderHomeStatsEmpty();
    }

    if (Array.isArray(data.leaderboard)) {
      lbRows = data.leaderboard;
      lbLoadedAt = (opts && opts.fromCache) ? 0 : Date.now();
      if (activeTab === "ranks") {
        moveLbSegmentIndicator();
        renderLeaderboard();
      }
    }
  }

  async function loadInitPortal() {
    const rollNo = currentStudent ? currentStudent.rollNo : "";
    const cachedSyl = readJson(STORAGE.syllabusCache, null);
    if (Array.isArray(cachedSyl)) syllabusTree = cachedSyl;
    const sylMeta = readJson(STORAGE.syllabusMeta, null);
    const hasFreshSyl = Array.isArray(cachedSyl) && cachedSyl.length > 0 && sylMeta && (Date.now() - Number(sylMeta.savedAt || 0)) < SYLLABUS_TTL_MS;

    // 1. Instant Stale-While-Revalidate hydration from localStorage (<50ms)
    const cachedPortal = readJson(portalCacheKey(rollNo), null);
    if (cachedPortal) {
      applyPortalPayload(cachedPortal, { fromCache: true });
    } else {
      if (el("bankStatusPill")) {
        el("bankStatusPill").innerHTML = `<span class="pulse-dot"></span><span>Syncing bank...</span>`;
      }
      ["selContentSubj", "selUnitSubj", "selSubjectOnly"].forEach((id) => {
        const node = el(id);
        if (node && !node.options.length) {
          node.innerHTML = `<option value="">Loading subjects...</option>`;
          node.disabled = true;
        }
      });
      if (el("sectionCardsGrid") && !el("sectionCardsGrid").children.length) {
        el("sectionCardsGrid").innerHTML = Array.from({ length: 4 }, () =>
          `<div class="section-select-card" aria-hidden="true"><div class="m3-skel skel-line" style="width:65%; margin-bottom:8px;"></div><div class="m3-skel skel-line sm" style="width:85%;"></div></div>`
        ).join("");
      }
      if (currentStudent) {
        el("homeStudentStats")?.querySelectorAll(".kpi-tile").forEach((t) => t.classList.add("is-loading"));
      }
    }

    // 2. Single combined background refresh (1 round-trip instead of 3)
    try {
      const data = await apiGet({
        action: "initPortal",
        rollNo,
        skipSyllabus: hasFreshSyl ? "1" : "0"
      });
      const toCache = Object.assign({}, data);
      if (!toCache.syllabusTree && hasFreshSyl) toCache.syllabusTree = cachedSyl;
      writeJson(portalCacheKey(rollNo), data);
      applyPortalPayload(data, { fromCache: false });
    } catch (_) {
      if (!cachedPortal) {
        showSnackbar("Offline mode: using cached syllabus.");
        renderLauncherSelectors();
        renderSectionCards();
        renderCountChips();
        updatePreviewPill();
      }
    } finally {
      el("homeStudentStats")?.querySelectorAll(".kpi-tile").forEach((t) => t.classList.remove("is-loading"));
    }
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

    if (el("bankStatusPill")) el("bankStatusPill").textContent = `${catalog.totals.total || 0} Qs • ${catalog.totals.unattempted || 0} New`;
    renderLauncherSelectors();
    renderSectionCards();
    renderCountChips();
    updatePreviewPill();
  }

  function applyHomeStatsFromSummary(_s) {
    // Top 6-stat strip moved exclusively to Performance tab; Hero card + Recent Test History render in Tests tab.
    updateTestsHero();
    renderRecentTestHistory();
  }

  function renderHomeStatsEmpty() {
    updateTestsHero();
    renderRecentTestHistory();
  }

  async function loadHomeStudentStats() {
    updateTestsHero();
    renderRecentTestHistory();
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
      node.disabled = subs.length === 0;
      if (prev && subs.some((s) => s.subject === prev)) node.value = prev;
    });
    renderUnitsFor("selContentSubj", "selContentUnit", () => renderContentsFor("selContentSubj", "selContentUnit", "selContentTopic"));
    renderUnitsFor("selUnitSubj", "selUnitOnly");
  }

  function naturalSortMixedLast(a, b) {
    const sa = String(a || "").trim();
    const sb = String(b || "").trim();
    const aMix = /^mixed$/i.test(sa);
    const bMix = /^mixed$/i.test(sb);
    if (aMix !== bMix) return aMix ? 1 : -1;
    return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: "base" });
  }

  function renderUnitsFor(subjId, unitId, afterCb) {
    const sub = allSubjects().find((s) => s.subject === el(subjId)?.value);
    const uNode = el(unitId);
    if (!uNode) return;
    const units = (sub && Array.isArray(sub.units) ? sub.units.slice() : []).sort((a, b) => naturalSortMixedLast(a.unit, b.unit));
    const prev = uNode.value;
    uNode.innerHTML = `<option value="">All Units</option>` + units.map((u) => `<option value="${esc(u.unit)}">${esc(u.unit)} (${u.total} Qs, ${u.unattempted} new)</option>`).join("");
    if (prev && units.some((u) => u.unit === prev)) uNode.value = prev;
    window.M3Select?.sync(uNode);
    if (typeof afterCb === "function") afterCb();
  }

  function renderContentsFor(subjId, unitId, topicId) {
    const sub = allSubjects().find((s) => s.subject === el(subjId)?.value);
    const un = sub ? (sub.units || []).find((u) => u.unit === el(unitId)?.value) : null;
    const cNode = el(topicId);
    if (!cNode) return;
    const contents = (un && Array.isArray(un.contents) ? un.contents.slice() : []).sort((a, b) => naturalSortMixedLast(a.content, b.content));
    cNode.innerHTML = `<option value="">All Contents</option>` + contents.map((c) => `<option value="${esc(c.content)}">${esc(c.content)} (${c.total} Qs, ${c.unattempted} new)</option>`).join("");
    window.M3Select?.sync(cNode);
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
    const wrapControls = el("launcherPracticeControls");
    const isLocked = launcherMode === "full_mock" || launcherMode === "section_wise";
    if (wrapControls) {
      wrapControls.classList.toggle("is-hidden", isLocked);
      if (!isLocked) {
        getMotion().then((m) => {
          if (m && m.animate) {
            m.animate(wrapControls, { opacity: [0, 1], transform: ["translateY(-6px)", "translateY(0px)"] }, { duration: 0.22 }).finished.then(() => {
              wrapControls.style.transform = "";
            }).catch(() => {});
          }
        });
      }
    }
    const wrap = el("countChips");
    if (!wrap || isLocked) return;
    const opts = [[10, "10 Qs"], [20, "20 Qs"], [30, "30 Qs"]];
    if (![10, 20, 30].includes(Number(launcherCount))) launcherCount = 20;
    wrap.innerHTML = opts.map(([val, lbl]) =>
      `<button type="button" class="filter-chip ${Number(launcherCount) === val ? "active" : ""}" data-cnt="${val}">${lbl}</button>`
    ).join("");
    wrap.querySelectorAll("[data-cnt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        launcherCount = Number(btn.dataset.cnt);
        renderCountChips();
        updatePreviewPill();
      });
    });
  }

  function updatePreviewPill() {
    const pill = el("previewDurationPill");
    if (!pill) return;
    if (launcherMode === "full_mock") {
      pill.textContent = `Mock • 100 Qs • ${fmtMMSS(100 * runtimeCfg.DEFAULT_TIME_PER_Q_SEC)}`;
      return;
    }
    if (launcherMode === "section_wise") {
      const n = SECTION_FIXED_COUNTS[launcherSection] || 25;
      pill.textContent = `${n} Qs • ${fmtMMSS(n * runtimeCfg.DEFAULT_TIME_PER_Q_SEC)}`;
      return;
    }
    const n = [10, 20, 30].includes(Number(launcherCount)) ? Number(launcherCount) : 20;
    pill.textContent = `${n} Qs • ${fmtMMSS(n * runtimeCfg.DEFAULT_TIME_PER_Q_SEC)}`;
  }

  function switchLauncherMode(mode) {
    launcherMode = mode;
    document.querySelectorAll(".seg-btn[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    document.querySelectorAll(".mode-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + mode));
    if (mode === "full_mock") launcherCount = 100;
    else if (mode === "section_wise") launcherCount = SECTION_FIXED_COUNTS[launcherSection] || 60;
    else launcherCount = 20;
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
    setButtonLoading(btn, true, "Preparing Test...", "Start Timed CBT");
    const badgeTxt = launcherMode === "full_mock"
      ? `Mock • 100 Qs • ${runtimeCfg.DEFAULT_TIME_PER_Q_SEC}s/Q`
      : launcherMode === "section_wise"
        ? `${launcherSection} • ${SECTION_FIXED_COUNTS[launcherSection] || 25} Qs`
        : `${launcherCount} Qs • ${runtimeCfg.DEFAULT_TIME_PER_Q_SEC}s/Q`;
    openTestPrepOverlay(badgeTxt);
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
      closeTestPrepOverlay();
      setButtonLoading(btn, false, "", "Start Timed CBT");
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

    // Explicitly re-enable all CBT controls (fixes buttons stuck disabled after previous 00:00 auto-submit)
    ["prevBtn", "markBtn", "clearBtn", "saveNextBtn", "topSubmitBtn", "paletteToggleBtn", "paletteSubmitBtn"].forEach((id) => {
      if (el(id)) el(id).disabled = false;
    });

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
    if (!cbtSubmitted) {
      el("markBtn").disabled = false;
      el("clearBtn").disabled = false;
      el("saveNextBtn").disabled = false;
      el("topSubmitBtn").disabled = false;
    }
    el("markBtn").textContent = cbtMarked[cbtIdx] ? "Unmark" : "Mark";
    el("saveNextBtn").textContent = cbtIdx === activeQuiz.questions.length - 1 ? "Submit Test" : "Save & Next";
    updateQuestionStopwatch();
  }

  function renderCBTPalette() {
    const n = activeQuiz.questions.length;
    let ansCnt = 0, mkCnt = 0, mkaCnt = 0, nAnsCnt = 0, nVisCnt = 0;
    el("paletteGrid").innerHTML = Array.from({ length: n }, (_, i) => {
      const a = cbtResponses[i] !== null, m = Boolean(cbtMarked[i]);
      let st = "";
      if (a && m) { st = "marked-ans"; mkaCnt++; ansCnt++; }
      else if (m) { st = "marked"; mkCnt++; }
      else if (a) { st = "answered"; ansCnt++; }
      else if (cbtVisited[i]) { st = "not-ans"; nAnsCnt++; }
      else { nVisCnt++; }
      return `<button type="button" class="pal-tile ${st} ${i === cbtIdx ? "current" : ""}" data-pidx="${i}">${i + 1}</button>`;
    }).join("");
    el("paletteProgressText").textContent = `${ansCnt}/${n}`;
    if (el("paletteAnsweredPill")) el("paletteAnsweredPill").textContent = `${ansCnt} / ${n} Answered`;
    const leg = el("paletteLegend");
    if (leg) {
      leg.innerHTML = [
        `<span class="pal-leg-item"><span class="pal-dot ans"></span>Answered (${ansCnt})</span>`,
        `<span class="pal-leg-item"><span class="pal-dot mk"></span>Marked (${mkCnt})</span>`,
        mkaCnt > 0 ? `<span class="pal-leg-item"><span class="pal-dot mka"></span>Marked &amp; Ans (${mkaCnt})</span>` : "",
        `<span class="pal-leg-item"><span class="pal-dot nans"></span>Not Answered (${nAnsCnt})</span>`,
        `<span class="pal-leg-item"><span class="pal-dot nvis"></span>Not Visited (${nVisCnt})</span>`
      ].filter(Boolean).join("");
    }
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
    window.StudyCoach?.markTaskDone?.("cbt_test");
    window.PortalFX?.sfx?.fanfare();
    if (accuracy >= 75) window.PortalFX?.confetti?.({ count: 68 });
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

    const syncEl = el("resSyncStatus");
    if (window.RevisionLab && typeof window.RevisionLab.invalidateCache === "function") window.RevisionLab.invalidateCache();
    if (syncEl) {
      syncEl.className = "tonal-pill";
      syncEl.innerHTML = `${spinnerSvg(14)}<span>Saving to sheet...</span>`;
    }
    const reattBtn = el("resReattemptTestBtn");
    if (reattBtn) {
      reattBtn.style.display = "inline-flex";
      reattBtn.dataset.attemptId = submitPayload.attemptId;
    }
    currentAnalysisDetail = {
      attempt: {
        attemptId: submitPayload.attemptId,
        mode: activeQuiz.mode,
        testTitle: activeQuiz.testTitle,
        subject: activeQuiz.subject || "",
        unit: activeQuiz.unit || "",
        content: activeQuiz.content || ""
      },
      questions: activeQuiz.questions.slice(),
      canReattempt: true,
      isLegacyForm: false
    };
    try {
      const res = await apiPost(submitPayload);
      if (syncEl) {
        syncEl.className = "tonal-pill success";
        if (res && res.sessionDelta) {
          const sd = res.sessionDelta;
          const xp = Number(sd.xpEarned) || 0;
          const nd = Number(sd.netDelta) || 0;
          const ndTxt = `${nd < 0 ? "−" : (nd > 0 ? "+" : "")}${fmtNum(Math.abs(nd))}`;
          syncEl.textContent = `Synced ✓ • Fresh ${ndTxt} • +${xp} XP`;
          const metaEl = el("resMeta");
          if (metaEl) {
            metaEl.textContent += ` • Fresh: +${sd.freshCorrectCount || 0} / −${sd.freshWrongCount || 0} • Reattempts: ${((sd.reattCorrectCount || 0) + (sd.reattWrongCount || 0))} (XP only)`;
          }
        } else {
          syncEl.textContent = "Synced ✓";
        }
      }
      errLoadedAt = 0; // Error Lab refreshes on next visit
      if (res && res.summary) {
        if (!perfCache) perfCache = { summary: res.summary, contentBreakdown: [], history: [], slowestQuestions: [] };
        else perfCache.summary = res.summary;
        perfLoadedAt = Date.now();
        applyHomeStatsFromSummary(res.summary);
      } else {
        loadHomeStudentStats();
      }
      lbLoadedAt = 0;
    } catch (_) {
      enqueue(submitPayload);
      if (syncEl) { syncEl.className = "tonal-pill warning"; syncEl.textContent = "Saved offline"; }
    }
  }

  function renderScorecard(res) {
    const isLegacy = Boolean(res.isLegacyForm);
    el("resTitle").textContent = activeQuiz.testTitle || "Test Scorecard";
    el("resMeta").textContent = `${currentStudent ? currentStudent.name : ""} • ${res.totalQs} Questions • Net Score ${fmtNum(res.netScorePct)}%`;
    el("resNetMarks").textContent = fmtNum(res.netMarks);
    el("resMaxMarks").textContent = `/ ${fmtNum(res.maxMarks)} max`;
    el("resCorrect").textContent = String(res.correct);
    el("resAccuracy").textContent = `${fmtNum(res.accuracy)}% accuracy`;
    el("resIncorrect").textContent = String(res.incorrect);
    el("resNegPenalty").textContent = `−${fmtNum(res.negPenalty)} penalty`;
    el("resUnattempted").textContent = String(res.skipped);
    el("resTimeTaken").textContent = isLegacy ? "Untimed Google Form" : `${fmtMMSS(res.timeTakenSec)} / ${fmtMMSS(cbtTotalSec)}`;

    const cta = el("resLaunchErrorLabBtn");
    if (cta) {
      cta.style.display = lastMissedQuestions.length > 0 ? "inline-flex" : "none";
      cta.textContent = `Reattempt ${lastMissedQuestions.length} Missed (Untimed)`;
    }

    // Time & Pacing Breakdown KPIs vs Untimed Legacy Form note
    if (el("resPacingLegacyNote")) el("resPacingLegacyNote").style.display = isLegacy ? "block" : "none";
    if (el("resPacingGrid")) el("resPacingGrid").style.display = isLegacy ? "none" : "grid";

    if (!isLegacy) {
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
    }

    // Toggle filter chips between timed CBT and untimed Google Form
    document.querySelectorAll("[data-rev-filter]").forEach((b) => {
      const f = b.dataset.revFilter;
      if (f === "overtime" || f === "rushed" || f === "slowest") b.style.display = isLegacy ? "none" : "inline-flex";
      if (f === "correct" || f === "skipped") b.style.display = isLegacy ? "inline-flex" : "none";
      b.classList.toggle("active", f === "all");
    });

    lastScorecardPayload = res.qPayload;
    resReviewFilter = "all";
    resSortSlowest = false;
    renderScorecardReview();
  }

  function renderScorecardReview() {
    if (!activeQuiz || !Array.isArray(lastScorecardPayload)) return;
    const isLegacy = Boolean(currentAnalysisDetail && currentAnalysisDetail.isLegacyForm);
    let items = activeQuiz.questions.map((q, i) => ({ q, r: lastScorecardPayload[i], num: i + 1 }));
    if (resReviewFilter === "correct") items = items.filter(({ r }) => r.status === "CORRECT");
    else if (resReviewFilter === "incorrect") items = items.filter(({ r }) => r.status === "INCORRECT");
    else if (resReviewFilter === "skipped") items = items.filter(({ r }) => r.status === "SKIPPED");
    else if (resReviewFilter === "overtime") items = items.filter(({ r }) => r.timeSec > cbtPerQSec);
    else if (resReviewFilter === "rushed") items = items.filter(({ r }) => r.status !== "SKIPPED" && r.timeSec > 0 && r.timeSec < 15);
    if (resSortSlowest && !isLegacy) items.sort((a, b) => (b.r.timeSec || 0) - (a.r.timeSec || 0));

    el("resReviewList").innerHTML = items.map(({ q, r, num }) => {
      const pillCls = r.status === "CORRECT" ? "success" : (r.status === "INCORRECT" ? "error" : "");
      const pacePill = isLegacy || q.isUntimed
        ? `<span class="tonal-pill">Untimed Form</span>`
        : (() => { const pace = paceBadgeMeta(r.timeSec, r.status); return `<span class="tonal-pill ${pace.cls} tabular">${r.timeSec}s • ${pace.label}</span>`; })();
      const fixedLaterPill = q.wasFixedInErrorLab ? `<span class="tonal-pill success">Fixed Later</span>` : "";
      return `<article class="error-card">
        <div class="q-meta-row">
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <span class="tonal-pill ${pillCls}">Q.${num} • ${r.status}</span>
            ${pacePill}
            ${fixedLaterPill}
          </div>
          <span class="label-medium" style="color:var(--md-sys-color-on-surface-variant);">${esc(q.subject)}</span>
        </div>
        <div class="title-medium" style="margin-bottom:8px;">${esc(q.question)}</div>
        <div class="body-medium">Your answer: <strong>${esc(r.selectedLetter)}</strong> &nbsp;|&nbsp; Correct: <strong>${esc(r.correctLetter)}</strong></div>
        <div class="solution-box">${formatSolutionHtml(q.solution, r.correctLetter)}</div>
      </article>`;
    }).join("") || `<div class="empty-state">No questions match this filter.</div>`;
  }

  /* ---------- Odia-Only (Inline English Keywords) Solution Parser & Renderer ---------- */
  function isFormulaErrorText(raw) {
    const s = String(raw || "").trim().toUpperCase();
    return s === "#ERROR!" || s === "#NAME?" || s === "#VALUE!" || s === "#REF!" || s === "#N/A" || s === "#NUM!";
  }

  function hasStructuredOdiaSolution(raw) {
    const s = String(raw || "").trim();
    if (!s || isFormulaErrorText(s)) return false;
    return s.includes("## ମୂଳ ଧାରଣା") ||
           s.includes("=== ମୂଳ ଧାରଣା ===") ||
           (s.includes("=== CORE CONCEPT ===") && s.includes("=== CORE CONCEPT (ODIA) ===")) ||
           s.includes("=== ODIA EXPLANATION ===");
  }

  function parseStructuredSolution(raw) {
    const s = String(raw || "").trim();
    const allTags = [
      "## ମୂଳ ଧାରଣା",
      "## ସଠିକ୍ ଉତ୍ତର",
      "## ଅନ୍ୟ ବିକଳ୍ପ କାହିଁକି ଭୁଲ୍",
      "## ମନେରଖନ୍ତୁ",
      "=== ମୂଳ ଧାରଣା ===",
      "=== ସଠିକ୍ ଉତ୍ତର ===",
      "=== ଅନ୍ୟ ବିକଳ୍ପ କାହିଁକି ଭୁଲ୍ ===",
      "=== ମନେରଖନ୍ତୁ ===",
      "=== CORE CONCEPT ===",
      "=== CORE CONCEPT (ODIA) ===",
      "=== WHY CORRECT ===",
      "=== WHY CORRECT (ODIA) ===",
      "=== WHY OTHERS ARE WRONG ===",
      "=== ODIA EXPLANATION ===",
      "=== EXAM TAKEAWAY ==="
    ];
    const grab = (startTag) => {
      const i = s.indexOf(startTag);
      if (i === -1) return "";
      const from = i + startTag.length;
      let to = s.length;
      allTags.forEach((t) => {
        const j = s.indexOf(t, from);
        if (j !== -1 && j < to) to = j;
      });
      return s.slice(from, to).trim();
    };
    const core = grab("## ମୂଳ ଧାରଣା") || grab("=== ମୂଳ ଧାରଣା ===") || grab("=== CORE CONCEPT (ODIA) ===") || grab("=== ODIA EXPLANATION ===");
    const corr = grab("## ସଠିକ୍ ଉତ୍ତର") || grab("=== ସଠିକ୍ ଉତ୍ତର ===") || grab("=== WHY CORRECT (ODIA) ===");
    const wrongBlock = grab("## ଅନ୍ୟ ବିକଳ୍ପ କାହିଁକି ଭୁଲ୍") || grab("=== ଅନ୍ୟ ବିକଳ୍ପ କାହିଁକି ଭୁଲ୍ ===") || grab("=== WHY OTHERS ARE WRONG ===");
    const wrongLines = wrongBlock.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^none specified\.?$/i.test(l));
    const takeaway = grab("## ମନେରଖନ୍ତୁ") || grab("=== ମନେରଖନ୍ତୁ ===") || grab("=== EXAM TAKEAWAY ===");
    return { core, corr, wrongLines, takeaway };
  }

  function formatSolutionHtml(raw, correctLetter) {
    const txt = String(raw || "").trim();
    if (!txt || isFormulaErrorText(txt)) return `<div>No explanation added yet.</div>`;
    if (!hasStructuredOdiaSolution(txt)) {
      return `<div class="sol-odia-plain">${esc(txt)}</div>`;
    }
    const p = parseStructuredSolution(txt);
    const corrLbl = correctLetter ? `ସଠିକ୍ ଉତ୍ତର (Option ${esc(correctLetter)})` : "ସଠିକ୍ ଉତ୍ତର";
    const wrongItems = p.wrongLines.map((ln) => `<li>${esc(ln)}</li>`).join("");
    return `<div class="sol-card">
      ${p.core ? `<div class="sol-section core">
        <div class="sol-heading">ମୂଳ ଧାରଣା</div>
        <div class="sol-odia">${esc(p.core)}</div>
      </div>` : ""}
      ${p.corr ? `<div class="sol-section correct">
        <div class="sol-heading">${corrLbl}</div>
        <div class="sol-odia">${esc(p.corr)}</div>
      </div>` : ""}
      ${wrongItems ? `<div class="sol-section wrong">
        <div class="sol-heading">ଅନ୍ୟ ବିକଳ୍ପ କାହିଁକି ଭୁଲ୍</div>
        <ul class="sol-wrong-list sol-odia">${wrongItems}</ul>
      </div>` : ""}
      ${p.takeaway ? `<div class="sol-section takeaway">
        <div class="sol-heading">ମନେରଖନ୍ତୁ</div>
        <div class="sol-odia">${esc(p.takeaway)}</div>
      </div>` : ""}
    </div>`;
  }

  /* ---------- Two-Section Error Lab (Unsolved Errors / Solved Errors, Non-Merged Attempt History) ---------- */
  function getErrorBucketCounts() {
    let unsolved = 0, solved = 0;
    errAllItems.forEach((it) => {
      if ((it.bucket || (it.status === "ERROR_CORRECTED" ? "SOLVED" : "UNSOLVED")) === "SOLVED") solved++;
      else unsolved++;
    });
    return { unsolved, solved };
  }

  function updateErrorCountPill() {
    const { unsolved, solved } = getErrorBucketCounts();
    if (el("errUnsolvedCount")) el("errUnsolvedCount").textContent = `(${unsolved})`;
    if (el("errSolvedCount")) el("errSolvedCount").textContent = `(${solved})`;
    const pill = el("errCountPill");
    if (pill) {
      if (errActiveBucket === "SOLVED") {
        pill.className = "tonal-pill success tabular";
        pill.textContent = `Solved Errors (${solved})`;
      } else {
        pill.className = "tonal-pill error tabular";
        pill.textContent = `Unsolved Errors (${unsolved})`;
      }
    }
    const cta = el("openUntimedSessionBtn");
    if (cta) {
      cta.textContent = errActiveBucket === "SOLVED" ? "Reattempt All Solved" : "Reattempt All Unsolved";
    }
    errTotalCount = errActiveBucket === "SOLVED" ? solved : unsolved;
  }

  function populateErrorSubjectsFromAll() {
    const subjSel = el("errSubjectFilter");
    if (!subjSel) return;
    const cur = subjSel.value;
    const subjects = Array.from(new Set(errAllItems.map((it) => cleanMixedLabel(it.subject, "Mixed")).filter(Boolean))).sort();
    subjSel.innerHTML = `<option value="">All Subjects</option>` + subjects.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    if (cur && subjects.includes(cur)) subjSel.value = cur;
  }

  function filterErrorLabLocal() {
    const subj = String(el("errSubjectFilter")?.value || "").trim();
    const rawDiff = String(el("errDiffFilter")?.value || "mixed").trim().toLowerCase();
    const isAllDiff = !rawDiff || rawDiff === "all" || rawDiff === "mixed";
    const q = String(el("errSearchInput")?.value || "").trim().toLowerCase();

    errItems = errAllItems.filter((it) => {
      const bkt = it.bucket || (it.status === "ERROR_CORRECTED" ? "SOLVED" : "UNSOLVED");
      if (bkt !== errActiveBucket) return false;
      if (subj && cleanMixedLabel(it.subject, "Mixed") !== subj) return false;
      if (!isAllDiff && String(it.difficulty || "").trim().toLowerCase() !== rawDiff) return false;
      if (q) {
        const hay = `${it.question || ""} ${it.subject || ""} ${it.unit || ""} ${it.content || ""} ${it.qId || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    updateErrorCountPill();
    renderErrorLabList();
  }

  function saveErrorBatch() {
    writeJson(STORAGE.errorBatch, pendingErrorBatch);
  }

  function queueErrorReattempt(item) {
    const idx = pendingErrorBatch.findIndex((x) => x.sheetName === item.sheetName && x.qId === item.qId);
    if (idx >= 0) pendingErrorBatch[idx] = item;
    else pendingErrorBatch.push(item);
    saveErrorBatch();
    if (errorBatchTimer) clearTimeout(errorBatchTimer);
    errorBatchTimer = setTimeout(() => flushErrorBatch(false), 3000);
  }

  function flushErrorBatch(useKeepalive) {
    if (errorBatchTimer) { clearTimeout(errorBatchTimer); errorBatchTimer = null; }
    if (!pendingErrorBatch.length || !currentStudent || isFlushingErrorBatch) return Promise.resolve();
    const batch = pendingErrorBatch.slice();
    pendingErrorBatch = [];
    saveErrorBatch();
    const payload = {
      action: "recordErrorReattemptBatch",
      rollNo: currentStudent.rollNo,
      studentName: currentStudent.name,
      items: batch
    };
    const syncPill = el("untimedSyncPill");
    if (useKeepalive) {
      try {
        fetch(WEB_APP_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload),
          keepalive: true
        }).catch(() => {
          pendingErrorBatch = batch.concat(pendingErrorBatch);
          saveErrorBatch();
        });
      } catch (_) {
        pendingErrorBatch = batch.concat(pendingErrorBatch);
        saveErrorBatch();
      }
      return Promise.resolve();
    }
    isFlushingErrorBatch = true;
    if (syncPill && el("untimedDialog")?.classList.contains("show")) {
      syncPill.style.display = "inline-flex";
      syncPill.className = "tonal-pill";
      syncPill.innerHTML = `${spinnerSvg(12)}<span>Syncing ${batch.length}...</span>`;
    }
    return apiPost(payload)
      .then(() => {
        if (window.RevisionLab && typeof window.RevisionLab.invalidateCache === "function") window.RevisionLab.invalidateCache();
        if (syncPill) {
          syncPill.className = "tonal-pill success";
          syncPill.textContent = "Saved ✓";
        }
        perfLoadedAt = 0;
        lbLoadedAt = 0;
      })
      .catch(() => {
        pendingErrorBatch = batch.concat(pendingErrorBatch);
        saveErrorBatch();
        if (syncPill) {
          syncPill.className = "tonal-pill warning";
          syncPill.textContent = "Queued offline";
        }
      })
      .finally(() => {
        isFlushingErrorBatch = false;
      });
  }

  async function loadErrorLab(force) {
    const wrap = el("errorLabList");
    if (!currentStudent) {
      errAllItems = [];
      errItems = [];
      errTotalCount = 0;
      updateErrorCountPill();
      wrap.innerHTML = `<div class="empty-state">Sign in to review and fix your unsolved error questions.</div>`;
      return;
    }
    if (!force && errAllItems.length && (Date.now() - errLoadedAt) < ERR_CACHE_TTL_MS) {
      filterErrorLabLocal();
      return;
    }
    wrap.innerHTML = skeletonErrorCardsHtml(3);
    const pill = el("errCountPill");
    if (pill) pill.innerHTML = `<span class="pulse-dot"></span><span>${errActiveBucket === "SOLVED" ? "Solved Errors" : "Unsolved Errors"} (...)</span>`;
    let loadedOk = false;
    try {
      const data = await apiPost({
        action: "getErrorLab",
        rollNo: currentStudent.rollNo,
        status: "ALL",
        subject: "",
        difficulty: "all",
        search: "",
        page: 1,
        pageSize: 2000
      });
      errAllItems = Array.isArray(data.items) ? data.items : [];
      errLoadedAt = Date.now();
      populateErrorSubjectsFromAll();
      loadedOk = true;
      filterErrorLabLocal();
    } catch (e) {
      errAllItems = [];
      errItems = [];
      errTotalCount = 0;
      updateErrorCountPill();
      wrap.innerHTML = `<div class="empty-state">${esc(e.message || "Could not load Error Lab.")}</div>`;
    } finally {
      if (!loadedOk && wrap.textContent.includes("Loading Error Lab")) {
        wrap.innerHTML = `<div class="empty-state">No unsolved error questions right now.</div>`;
      }
    }
  }

  const LOCK_ICON_SVG = `<svg class="ut-lock-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  const UNLOCK_ICON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`;
  const ARROW_RIGHT_SVG = `<svg class="err-flow-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;

  function nudgeLockedBtn(btn) {
    if (!btn) return;
    btn.classList.remove("shake");
    void btn.offsetWidth;
    btn.classList.add("shake");
    showSnackbar("Reattempt this question first to unlock the solution");
  }

  const HISTORY_ICON_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`;

  function fmtAttemptTimestamp(rawTs) {
    if (!rawTs) return "Date not recorded";
    const d = new Date(rawTs);
    if (isNaN(d.getTime())) return String(rawTs);
    try {
      const dateStr = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
      const timeStr = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
      return `${dateStr} • ${timeStr}`;
    } catch (_) {
      return d.toISOString().slice(0, 16).replace("T", " ");
    }
  }

  function renderAttemptTrailHtml(it) {
    const origLtr = String(it.originalWrongLetter || it.studentSelected || "-").toUpperCase();
    const chips = [`<span class="attempt-chip wrong">Exam: ${esc(origLtr)} (Wrong)</span>`];
    const list = Array.isArray(it.reattempts) ? it.reattempts : [];
    const visible = list.slice(-2);
    const hiddenCount = Math.max(0, list.length - visible.length);
    if (hiddenCount > 0) {
      chips.push(`<span class="attempt-arrow" aria-hidden="true">&hellip;</span>`);
    }
    const startIdx = list.length - visible.length;
    visible.forEach((ra, vIdx) => {
      const cls = ra.isCorrect ? "right" : "wrong";
      const num = startIdx + vIdx + 1;
      const mark = ra.isCorrect ? "&#10003;" : "&#10007;";
      chips.push(`<span class="attempt-arrow" aria-hidden="true">&rarr;</span>`);
      chips.push(`<span class="attempt-chip ${cls}">#${num}: ${esc(ra.selectedLetter || "-")} ${mark}</span>`);
    });
    if (list.length > 0) {
      const btnLabel = hiddenCount > 0
        ? `Reattempt History (${list.length})`
        : `History (${list.length})`;
      chips.push(`<button type="button" class="attempt-history-btn" data-err-history-sheet="${esc(it.sheetName)}" data-err-history-qid="${esc(it.qId)}">${HISTORY_ICON_SVG}<span>${esc(btnLabel)}</span></button>`);
    }
    return `<div class="attempt-trail" aria-label="Attempt history">${chips.join("")}</div>`;
  }

  function closeErrorHistoryDialog() {
    el("errHistoryDialog")?.classList.remove("show");
    syncBodyModalLock();
  }

  function openErrorHistoryDialog(item) {
    if (!item) return;
    const dlg = el("errHistoryDialog");
    if (!dlg) return;
    const list = Array.isArray(item.reattempts) ? item.reattempts : [];
    const corrCnt = list.filter((r) => r.isCorrect).length;
    const wrongCnt = list.length - corrCnt;

    const qHost = el("errHistoryQuestion");
    if (qHost) {
      const subj = cleanMixedLabel(item.subject, "Mixed");
      const unit = cleanMixedLabel(item.unit, "Mixed");
      qHost.innerHTML = `<div class="label-small" style="color:var(--md-sys-color-on-surface-variant);margin-bottom:4px;">${esc(subj)} &bull; ${esc(unit)}</div><div class="title-small">${esc(item.question)}</div>`;
    }
    const sumHost = el("errHistorySummary");
    if (sumHost) {
      sumHost.innerHTML = `
        <div class="err-hist-kpi"><span class="label-small">Total</span><strong class="title-medium tabular">${list.length}</strong></div>
        <div class="err-hist-kpi is-ok"><span class="label-small">Correct</span><strong class="title-medium tabular">${corrCnt}</strong></div>
        <div class="err-hist-kpi is-bad"><span class="label-small">Wrong</span><strong class="title-medium tabular">${wrongCnt}</strong></div>`;
    }

    const optTextFor = (ltr) => {
      const idx = LETTERS.indexOf(String(ltr || "").toUpperCase());
      return (idx >= 0 && Array.isArray(item.options) && item.options[idx]) ? item.options[idx] : "";
    };

    const tlHost = el("errHistoryTimeline");
    if (tlHost) {
      const rowsHtml = [];
      for (let i = list.length - 1; i >= 0; i--) {
        const ra = list[i];
        const ltr = String(ra.selectedLetter || "-").toUpperCase();
        const oTxt = optTextFor(ltr);
        const cls = ra.isCorrect ? "is-correct" : "is-wrong";
        const modeLbl = String(ra.sourceSection || "").toUpperCase() === "SOLVED_REVISION" ? "Solved Revision" : "Unsolved Retry";
        const timePart = Number(ra.timeSec) > 0 ? `<span class="tabular">${fmtMMSS(ra.timeSec)}</span>` : "";
        rowsHtml.push(`<article class="err-hist-item ${cls}">
          <div class="err-hist-top">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <strong>Reattempt #${i + 1}</strong>
              <span class="tonal-pill ${ra.isCorrect ? "success" : "error"}">${ra.isCorrect ? "Correct" : "Wrong"}</span>
            </div>
            <span class="label-small tabular err-hist-date">${esc(fmtAttemptTimestamp(ra.timestamp))}</span>
          </div>
          <div class="err-hist-ans">Answered: <strong>Option ${esc(ltr)}</strong>${oTxt ? ` &mdash; <span class="err-hist-opt-txt">${esc(oTxt)}</span>` : ""}</div>
          <div class="err-hist-meta">
            ${timePart}
            <span class="tonal-pill">${esc(modeLbl)}</span>
          </div>
        </article>`);
      }

      const origLtr = String(item.originalWrongLetter || item.studentSelected || "-").toUpperCase();
      const origTxt = optTextFor(origLtr);
      const origTimePart = (item.origTimeSec !== null && item.origTimeSec !== undefined && Number(item.origTimeSec) > 0)
        ? `<span class="tabular">${fmtMMSS(item.origTimeSec)}</span>`
        : "";
      rowsHtml.push(`<article class="err-hist-item is-baseline">
        <div class="err-hist-top">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong>Original Exam</strong>
            <span class="tonal-pill error">Wrong</span>
          </div>
          <span class="label-small tabular err-hist-date">${esc(fmtAttemptTimestamp(item.originalTimestamp || item.date))}</span>
        </div>
        <div class="err-hist-ans">Answered: <strong>Option ${esc(origLtr)}</strong>${origTxt ? ` &mdash; <span class="err-hist-opt-txt">${esc(origTxt)}</span>` : ""}</div>
        ${origTimePart ? `<div class="err-hist-meta">${origTimePart}<span class="tonal-pill">Baseline</span></div>` : `<div class="err-hist-meta"><span class="tonal-pill">Baseline</span></div>`}
      </article>`);

      tlHost.innerHTML = rowsHtml.join("");
    }

    dlg.classList.add("show");
    syncBodyModalLock();
    window.PortalFX?.sfx?.tabSwitch?.();
    window.PortalFX?.dialogIn?.(dlg.querySelector(".dialog-card"));
  }

  function renderErrorLabList() {
    const wrap = el("errorLabList");
    updateErrorCountPill();
    if (!errItems.length) {
      const emptyMsg = errActiveBucket === "SOLVED"
        ? "No solved errors yet. Solve an unsolved error to add it to your Exam Revision Bank."
        : "No unsolved errors in this filter. Great work!";
      wrap.innerHTML = `<div class="empty-state">${emptyMsg}</div>`;
      return;
    }
    wrap.innerHTML = errItems.map((it) => {
      const isSolved = (it.bucket || (it.status === "ERROR_CORRECTED" ? "SOLVED" : "UNSOLVED")) === "SOLVED";
      let origTimeHtml = "";
      if (it.origTimeSec !== null && it.origTimeSec !== undefined && Number(it.origTimeSec) > 0) {
        const pace = paceBadgeMeta(it.origTimeSec, "INCORRECT");
        origTimeHtml = `<span class="tonal-pill ${pace.cls} tabular">Original: ${it.origTimeSec}s (${pace.label})</span>`;
      }
      const subj = cleanMixedLabel(it.subject, "Mixed");
      const unit = cleanMixedLabel(it.unit, "Mixed");
      return `<article class="error-card" data-err-key="${esc(it.sheetName + "::" + it.qId)}">
        <div class="q-meta-row">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${isSolved
              ? `<span class="tonal-pill success">Solved Error</span><span class="tonal-pill primary">Revision</span>`
              : `<span class="tonal-pill error">Unsolved Error</span><span class="tonal-pill untimed">No Limit</span>`}
            ${it.alreadyEarned ? `<span class="tonal-pill warning">Credit Earned (+1)</span>` : ""}
            ${origTimeHtml}
          </div>
          <span class="label-medium" style="color:var(--md-sys-color-on-surface-variant);">${esc(subj)} &bull; ${esc(unit)}</span>
        </div>
        <div class="title-medium" style="margin-bottom:4px;">${esc(it.question)}</div>
        ${renderAttemptTrailHtml(it)}
        <div class="err-action-flow" aria-label="Reattempt first to unlock solution">
          <button type="button" class="btn btn-tonal" data-sheet="${esc(it.sheetName)}" data-qid="${esc(it.qId)}">Reattempt (No Time Limit)</button>
          ${ARROW_RIGHT_SVG}
          <button type="button" class="btn btn-locked" data-locked-sol="1" aria-label="View Solution locked until reattempted">
            ${LOCK_ICON_SVG}<span>View Solution</span>
          </button>
        </div>
      </article>`;
    }).join("");
    wrap.querySelectorAll("[data-sheet][data-qid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const liveIdx = errItems.findIndex((x) => x.sheetName === btn.dataset.sheet && x.qId === btn.dataset.qid);
        if (liveIdx >= 0) openUntimedWorkspace(errItems, liveIdx);
      });
    });
    wrap.querySelectorAll("[data-locked-sol]").forEach((btn) => {
      btn.addEventListener("click", () => nudgeLockedBtn(btn));
    });
    wrap.querySelectorAll("[data-err-history-sheet][data-err-history-qid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.errHistorySheet + "::" + btn.dataset.errHistoryQid;
        const found = (Array.isArray(errAllItems) ? errAllItems : []).find((x) => (x.sheetName + "::" + x.qId) === key)
          || errItems.find((x) => (x.sheetName + "::" + x.qId) === key);
        if (found) openErrorHistoryDialog(found);
      });
    });
    if (!prefersReducedMotion()) {
      getMotion().then((m) => {
        const cards = wrap.querySelectorAll(".error-card");
        if (m && m.animate && m.stagger && cards.length) {
          m.animate(cards, { opacity: [0, 1], transform: ["translateY(8px)", "translateY(0px)"] }, { duration: 0.28, delay: m.stagger(0.03) })
            .finished.then(() => cards.forEach((c) => { c.style.transform = ""; })).catch(() => {});
        }
      });
    }
  }

  function recordLocalReattempt(item, chosenLetter, isCorrect, reattemptTimeSec, sourceSection) {
    if (!Array.isArray(item.reattempts)) item.reattempts = [];
    const nextNum = item.reattempts.length + 1;
    const tag = `reattempt-${String(nextNum).padStart(2, "0")}`;
    item.reattempts.push({
      tag,
      selectedLetter: chosenLetter,
      isCorrect,
      timeSec: reattemptTimeSec,
      sourceSection,
      timestamp: new Date().toISOString()
    });
    item.reattemptCount = nextNum;
    item.lastReattemptTag = tag;
    item.lastRetrySec = reattemptTimeSec;
    if (isCorrect) {
      // Move permanently into SOLVED bucket (never delete from history!)
      item.bucket = "SOLVED";
      item.status = "ERROR_CORRECTED";
      window.StudyCoach?.markTaskDone?.("error_lab");
    }
    return { tag, nextNum };
  }

  function removeSolvedErrorLive(sheetName, qId) {
    // Kept as a smooth UI transition when an UNSOLVED item moves into SOLVED bucket
    const key = sheetName + "::" + qId;
    errItems = errItems.filter((it) => (it.sheetName + "::" + it.qId) !== key);
    updateErrorCountPill();
    const card = el("errorLabList")?.querySelector(`[data-err-key="${CSS.escape ? CSS.escape(key) : key}"]`);
    if (card) {
      getMotion().then((m) => {
        if (m && m.animate) {
          m.animate(card, { opacity: [1, 0], height: [card.offsetHeight + "px", "0px"], marginBottom: ["12px", "0px"], paddingTop: ["16px", "0px"], paddingBottom: ["16px", "0px"] }, { duration: 0.25 })
            .finished.then(() => { card.remove(); if (!errItems.length) renderErrorLabList(); }).catch(() => card.remove());
        } else {
          card.remove();
          if (!errItems.length) renderErrorLabList();
        }
      });
    } else if (!errItems.length) {
      renderErrorLabList();
    }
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

  function syncBodyModalLock() {
    const anyOpen = ["untimedDialog", "signInDialog", "submitDialog", "errHistoryDialog"].some((id) => el(id)?.classList.contains("show"));
    document.body.classList.toggle("modal-open", anyOpen);
  }

  function openUntimedWorkspace(queue, startIdx) {
    if (!queue || !queue.length) {
      showSnackbar("No missed questions to reattempt.");
      return;
    }
    untimedQueue = queue.slice();
    untimedIdx = Math.max(0, Math.min(startIdx || 0, untimedQueue.length - 1));
    el("untimedDialog").classList.add("show");
    syncBodyModalLock();
    renderUntimedItem();
  }

  function setUntimedView(view) {
    const isSol = view === "solution";
    el("untimedViewReattempt")?.classList.toggle("active", !isSol);
    el("untimedViewSolution")?.classList.toggle("active", isSol);
    el("utStep1Pill")?.classList.toggle("active", !isSol);
    el("utStep2Pill")?.classList.toggle("active", isSol);
    const reScroll = el("untimedReattemptScroll");
    const solScroll = el("untimedSolutionScroll");
    if (reScroll) reScroll.scrollTop = 0;
    if (solScroll) solScroll.scrollTop = 0;
  }

  function resetUntimedSolutionLock() {
    untimedSessionAttempt = null;
    if (el("untimedSolContent")) el("untimedSolContent").innerHTML = "";
    if (el("untimedSolRecap")) el("untimedSolRecap").innerHTML = "";
    const banner = el("untimedResultBanner");
    if (banner) { banner.style.display = "none"; banner.className = "ut-result-banner"; banner.textContent = ""; }
    const vBtn = el("untimedViewSolBtn");
    if (vBtn) {
      vBtn.className = "btn btn-locked";
      vBtn.setAttribute("aria-disabled", "true");
      vBtn.innerHTML = `${LOCK_ICON_SVG}<span id="untimedViewSolLabel">View Solution</span>`;
    }
    setUntimedView("reattempt");
  }

  function openUntimedSolutionView() {
    if (!untimedSessionAttempt) {
      nudgeLockedBtn(el("untimedViewSolBtn"));
      return;
    }
    const { item, chosenLetter, corrLetter, isCorrect, reattemptTimeSec } = untimedSessionAttempt;
    const statusPill = isCorrect
      ? `<span class="tonal-pill success">Solved in ${reattemptTimeSec}s</span>`
      : `<span class="tonal-pill error">Still Unsolved &mdash; Retry Later</span>`;
    if (el("untimedSolRecap")) {
      el("untimedSolRecap").innerHTML = `
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          ${statusPill}
          <span class="tonal-pill tabular">Your Answer: <strong>${esc(chosenLetter)}</strong></span>
          <span class="tonal-pill success tabular">Correct: <strong>${esc(corrLetter)}</strong></span>
        </div>
        <div class="title-small">${esc(item.question)}</div>`;
    }
    if (el("untimedSolContent")) {
      el("untimedSolContent").innerHTML = formatSolutionHtml(item.solution, corrLetter);
    }
    el("untimedNextBtn").textContent = untimedIdx < untimedQueue.length - 1 ? "Next Question →" : "Finish";
    setUntimedView("solution");
  }

  function renderUntimedItem() {
    const item = untimedQueue[untimedIdx];
    if (!item) return;
    // Mandatory re-lock & clear zero-spoiler solution DOM on every question load
    resetUntimedSolutionLock();
    el("untimedProgress").textContent = `${untimedIdx + 1} / ${untimedQueue.length}`;
    el("untimedMeta").textContent = `${item.subject} • ${item.unit || "General"}${item.lastReattemptTag ? " • " + item.lastReattemptTag : ""}`;
    el("untimedTitle").textContent = item.question;
    el("untimedPrevBtn").disabled = untimedIdx <= 0;
    const rNext = el("untimedReattemptNextBtn");
    if (rNext) {
      const isLast = untimedIdx >= untimedQueue.length - 1;
      rNext.textContent = isLast ? "Finish" : "Next →";
      rNext.className = "btn btn-outlined";
      rNext.disabled = false;
    }
    startErrorStopwatch();

    const corrLetter = String(item.correctLetter || "").toUpperCase();
    const wrap = el("untimedOptions");
    wrap.innerHTML = (item.options || []).map((opt, idx) => `
      <button type="button" class="opt-card" data-uopt="${idx}">
        <span class="opt-badge">${LETTERS[idx]}</span>
        <span>${esc(opt)}</span>
      </button>`).join("");

    wrap.querySelectorAll("[data-uopt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const reattemptTimeSec = stopErrorStopwatch();
        const chosenLetter = LETTERS[Number(btn.dataset.uopt)];
        const isCorrect = chosenLetter === corrLetter;
        wrap.querySelectorAll("button").forEach((b) => { b.disabled = true; });

        const sourceSection = (item.bucket === "SOLVED") ? "SOLVED_REVISION" : "UNSOLVED";
        const wasUnsolved = sourceSection === "UNSOLVED";
        recordLocalReattempt(item, chosenLetter, isCorrect, reattemptTimeSec, sourceSection);

        if (isCorrect) {
          btn.classList.add("is-correct");
          if (wasUnsolved) removeSolvedErrorLive(item.sheetName, item.qId);
          else renderErrorLabList();
        } else {
          btn.classList.add("is-wrong");
          const corrIdx = LETTERS.indexOf(corrLetter);
          if (corrIdx >= 0) wrap.querySelector(`[data-uopt="${corrIdx}"]`)?.classList.add("is-correct");
          renderErrorLabList();
        }

        const syncPill = el("untimedSyncPill");
        if (currentStudent && item.sheetName && item.qId) {
          if (syncPill) {
            syncPill.style.display = "inline-flex";
            syncPill.className = "tonal-pill";
            syncPill.textContent = "Queued to sync...";
          }
          queueErrorReattempt({
            sheetName: item.sheetName,
            qId: item.qId,
            sourceSection,
            selectedLetter: chosenLetter,
            isCorrect,
            reattemptTimeSec,
            rowHint: item.rowNum || 0
          });
        }

        untimedSessionAttempt = { item, chosenLetter, corrLetter, isCorrect, reattemptTimeSec, sourceSection };

        // Compact status banner ONLY (no inline solution dump on View A)
        const banner = el("untimedResultBanner");
        if (banner) {
          banner.className = "ut-result-banner " + (isCorrect ? "is-correct" : "is-wrong");
          banner.textContent = isCorrect
            ? (wasUnsolved
                ? `Fixed! +0 exam marks • +11 XP (+1 + 10 fix bonus) • ${reattemptTimeSec}s`
                : `Correct! +0 exam marks • +1 XP • ${reattemptTimeSec}s`)
            : `Incorrect — +0 exam marks (no penalty) • −0.25 XP. Review the solution below.`;
          banner.style.display = "block";
        }

        // Unlock View Solution button smoothly & highlight Next/Finish
        const vBtn = el("untimedViewSolBtn");
        if (vBtn) {
          vBtn.className = "btn btn-filled ut-unlocked";
          vBtn.setAttribute("aria-disabled", "false");
          vBtn.innerHTML = `${UNLOCK_ICON_SVG}<span>View Solution &rarr;</span>`;
        }
        const rNext = el("untimedReattemptNextBtn");
        if (rNext) {
          const isLast = untimedIdx >= untimedQueue.length - 1;
          rNext.className = isLast ? "btn btn-filled" : "btn btn-tonal";
          rNext.textContent = isLast ? "Finish" : "Next →";
        }
      });
    });
  }

  function clampVal(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function formatXAxisLines(raw) {
    const s = String(raw || "").trim();
    const presets = {
      "Health Promotion": ["Health", "Promotion"],
      "Practical Skills": ["Practical", "Skills"],
      "Primary Health Care": ["Primary", "Health Care"],
      "Primary Health Care Nursing": ["Primary", "Health Care"],
      "Community Health": ["Community", "Health"],
      "Community Health Nursing": ["Community", "Health"],
      "Health Centre Mgmt": ["Health Centre", "Mgmt"],
      "Health Centre Management": ["Health Centre", "Mgmt"],
      "Child Health": ["Child", "Health"],
      "Child Health Nursing": ["Child", "Health"],
      "Arithmetic": ["Arithmetic"],
      "Midwifery": ["Midwifery"],
      "English": ["English"],
      "Mixed": ["Mixed"]
    };
    if (presets[s]) return presets[s];
    if (s.length <= 12) return [s];
    const words = s.split(/\s+/);
    if (words.length >= 2) {
      let line1 = "";
      let i = 0;
      while (i < words.length && (line1 + " " + words[i]).trim().length <= 13) {
        line1 = (line1 + " " + words[i]).trim();
        i++;
      }
      if (!line1) { line1 = words[0]; i = 1; }
      const line2 = words.slice(i).join(" ");
      return line2 ? [line1, line2.length > 15 ? line2.slice(0, 14) + "…" : line2] : [line1];
    }
    return [s.slice(0, 13), s.slice(13, 25)];
  }

  /* ---------- Horizontal Single-Metric M3 Linear Progress Bar Graph (Zero Tooltips, Dynamic Cutoff) ---------- */
  const CHECK_ICON_SVG = `<svg class="ms-check" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

  function getCutoffPct() {
    const raw = Number(runtimeCfg.TARGET_CUTOFF_PCT);
    return (isFinite(raw) && raw > 0) ? clampVal(raw, 1, 100) : 75;
  }

  function cutoffTierCls(val, cutoff) {
    if (val >= cutoff) return "is-pass";
    if (val >= Math.max(0, cutoff - 15)) return "is-warn";
    return "is-low";
  }

  function sortPerfPoints(points, metricKey) {
    const activeMetric = perfMetricModes[metricKey] === "acc" ? "acc" : "net";
    const sortMode = perfSortModes[metricKey] || (metricKey === "hist" ? "newest" : "low");
    const metricVal = (p) => Number(activeMetric === "acc" ? p.acc : p.net) || 0;
    return points.slice().sort((a, b) => {
      if (metricKey === "hist") {
        if (sortMode === "oldest") return (a.sortTs || 0) - (b.sortTs || 0);
        if (sortMode === "high") return metricVal(b) - metricVal(a);
        if (sortMode === "low") return metricVal(a) - metricVal(b);
        return (b.sortTs || 0) - (a.sortTs || 0);
      }
      if (sortMode === "high") return metricVal(b) - metricVal(a);
      if (sortMode === "att") return (Number(b.attempted) || 0) - (Number(a.attempted) || 0);
      if (sortMode === "name") return String(a.label || "").localeCompare(String(b.label || ""));
      return metricVal(a) - metricVal(b);
    });
  }

  function renderBarChart(host, points, opts) {
    if (!host) return;
    if (!points || !points.length) {
      host.innerHTML = `<div class="empty-state">${esc((opts && opts.emptyText) || "No data available yet.")}</div>`;
      return;
    }
    const metricKey = (opts && opts.metricKey) || "subj";
    const cutoff = getCutoffPct();
    // v37: Net Score % toggle retired — default cleanly to Accuracy %
    let activeMetric = "acc";
    perfMetricModes[metricKey] = "acc";

    const renderRowsHtml = (metric) => {
      const sorted = sortPerfPoints(points, metricKey);
      const limit = Number(opts && opts.displayLimit) || 0;
      const visible = limit > 0 ? sorted.slice(0, limit) : sorted;
      return visible.map((p) => {
        const val = clampVal(Number(metric === "acc" ? p.acc : p.net) || 0, 0, 100);
        const tier = cutoffTierCls(val, cutoff);
        const isFull = val >= 95;
        const isZero = val <= 0.1;
        const deskMeta = p.metaDesk || p.subLabel || "";
        const mobMeta = p.metaMob || deskMeta;
        const metaHtml = (deskMeta || mobMeta)
          ? `<div class="hb-sub"><span class="hb-inline-desk">${esc(deskMeta)}</span><span class="hb-inline-mob">${esc(mobMeta)}</span></div>`
          : "";
        const clickAttrs = p.attemptId ? ` role="button" tabindex="0" data-hb-attempt="${esc(p.attemptId)}"` : "";
        const titleCls = p.attemptId ? "hb-label hb-hist-title" : "hb-label";
        const chevHtml = p.attemptId ? `<span class="hb-chev" aria-hidden="true">&rsaquo;</span>` : "";
        return `<div class="hb-row${p.attemptId ? " is-clickable" : ""}"${clickAttrs}>
          <div class="hb-head">
            <div class="hb-label-col">
              <div class="${titleCls}">${esc(p.label)}</div>
              ${metaHtml}
            </div>
            <span class="hb-val-wrap"><span class="hb-val tabular ${tier}">${fmtNum(val)}%</span>${chevHtml}</span>
          </div>
          <div class="hb-track-wrap ${tier} ${isFull ? "is-full" : ""} ${isZero ? "is-zero" : ""}" role="progressbar" aria-label="${esc(p.label)} ${metric === "acc" ? "Accuracy" : "Net Score"}" aria-valuenow="${val.toFixed(1)}" aria-valuemin="0" aria-valuemax="100">
            <div class="hb-fill ${tier}" data-target-w="${val.toFixed(2)}%" style="width:0%;"></div>
            <div class="hb-inactive" aria-hidden="true"></div>
            <span class="hb-target-line" style="left:${cutoff}%;" aria-hidden="true"></span>
          </div>
        </div>`;
      }).join("");
    };

    host.innerHTML = `
      <div class="metric-seg-bar">
        <div class="hb-legend-inline">
          <span class="hb-target-chip"><span class="hb-target-swatch" aria-hidden="true"></span>${fmtNum(cutoff)}% Target</span>
          <span class="hb-target-chip"><span class="hb-pass-dot" aria-hidden="true"></span>&ge; ${fmtNum(cutoff)}%</span>
          <span class="hb-target-chip"><span class="hb-warn-dot" aria-hidden="true"></span>${fmtNum(Math.max(0, cutoff - 15))}&ndash;${fmtNum(Math.max(0, cutoff - 1))}%</span>
          <span class="hb-target-chip"><span class="hb-low-dot" aria-hidden="true"></span>&lt; ${fmtNum(Math.max(0, cutoff - 15))}%</span>
        </div>
      </div>
      <div class="hb-frame">
        <div class="hb-scroll">
          ${renderRowsHtml(activeMetric)}
        </div>
      </div>`;

    const wireClickRows = () => {
      if (typeof opts?.onRowClick !== "function") return;
      host.querySelectorAll("[data-hb-attempt]").forEach((row) => {
        const id = row.dataset.hbAttempt;
        row.addEventListener("click", () => opts.onRowClick(id));
        row.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); opts.onRowClick(id); }
        });
      });
    };

    const animateFills = () => {
      const fills = host.querySelectorAll(".hb-fill");
      if (prefersReducedMotion()) {
        fills.forEach((f) => { f.style.width = f.dataset.targetW; });
      } else {
        requestAnimationFrame(() => {
          fills.forEach((f) => { f.style.width = f.dataset.targetW; });
        });
      }
    };
    wireClickRows();
    animateFills();

    host.querySelectorAll(".metric-seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMetric = btn.dataset.metric === "acc" ? "acc" : "net";
        if (nextMetric === activeMetric) return;
        activeMetric = nextMetric;
        perfMetricModes[metricKey] = nextMetric;
        if (typeof opts?.onMetricChange === "function") opts.onMetricChange(nextMetric);
        host.querySelectorAll(".metric-seg-btn").forEach((b) => {
          const on = b.dataset.metric === activeMetric;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
        const scrollBox = host.querySelector(".hb-scroll");
        if (scrollBox) {
          scrollBox.innerHTML = renderRowsHtml(activeMetric);
          wireClickRows();
          animateFills();
        }
      });
    });
  }

  function applyPerfViewMode(target) {
    const mode = perfViewModes[target] || "graph";
    const map = {
      subj: ["perfSubjGraph", "perfSubjTableWrap"],
      unit: ["perfUnitGraph", "perfUnitTableWrap"],
      cont: ["perfContGraph", "perfContTableWrap"],
      hist: ["perfHistGraph", "perfHistTableWrap"]
    };
    const pair = map[target];
    if (!pair) return;
    if (el(pair[0])) el(pair[0]).style.display = mode === "graph" ? "block" : "none";
    if (el(pair[1])) el(pair[1]).style.display = mode === "table" ? "block" : "none";
  }

  function calcNetScorePct(obj) {
    if (obj && obj.netScorePct !== undefined && obj.netScorePct !== null && obj.netScorePct !== "") {
      return Number(obj.netScorePct) || 0;
    }
    return (obj && obj.maxMarks > 0) ? +((Number(obj.netMarks) / Number(obj.maxMarks)) * 100).toFixed(2) : 0;
  }

  function sortPerfObjects(arr, metricKey) {
    const activeMetric = perfMetricModes[metricKey] === "acc" ? "acc" : "net";
    const sortMode = perfSortModes[metricKey] || "low";
    const val = (x) => Number(activeMetric === "acc" ? x.accuracy : x.netScorePct) || 0;
    return arr.slice().sort((a, b) => {
      if (sortMode === "high") return val(b) - val(a);
      if (sortMode === "att") return (Number(b.attempted) || 0) - (Number(a.attempted) || 0);
      if (sortMode === "name") return String(a.sortName || a.name || "").localeCompare(String(b.sortName || b.name || ""));
      return val(a) - val(b);
    });
  }

  function renderPerfSubjects() {
    if (!perfCache) return;
    const s = perfCache.summary || {};
    const subjArr = sortPerfObjects(
      Object.entries(s.subjectBreakdown || {}).map(([name, v]) => {
        const nm = cleanMixedLabel(name, "Mixed");
        return Object.assign({ name: nm, sortName: nm }, v, { netScorePct: calcNetScorePct(v) });
      }),
      "subj"
    );

    const pts = subjArr.map((v) => ({
      label: v.name,
      metaDesk: `${v.attempted || 0} attempted • ${v.correct || 0} / ${v.incorrect || 0} • ${fmtNum(v.netMarks)} / ${fmtNum(v.maxMarks)} marks`,
      metaMob: `${v.attempted || 0} att • ${fmtNum(v.netMarks)} / ${fmtNum(v.maxMarks)}`,
      attempted: v.attempted || 0,
      acc: v.accuracy || 0,
      net: v.netScorePct || 0
    }));
    renderBarChart(el("perfSubjGraph"), pts, { metricKey: "subj", emptyText: "No subject attempts yet.", onMetricChange: renderPerfSubjects });

    const tb = el("perfSubjTbody");
    if (tb) {
      tb.innerHTML = subjArr.map((v) => `
        <tr>
          <td><strong>${esc(v.name)}</strong></td>
          <td class="tabular">${v.attempted || 0}</td>
          <td class="tabular">${v.correct || 0}</td>
          <td class="tabular">${v.incorrect || 0}</td>
          <td class="tabular">${fmtNum(v.netMarks)} / ${fmtNum(v.maxMarks)}</td>
          <td class="tabular">${fmtNum(v.netScorePct)}%</td>
          <td class="tabular"><strong>${fmtNum(v.accuracy)}%</strong></td>
          <td class="tabular">${v.timedQs > 0 ? fmtNum(v.avgSec) + "s/Q" : "Untimed"}</td>
        </tr>`).join("") || `<tr><td colspan="8" class="empty-state">No subject attempts yet.</td></tr>`;
    }
    applyPerfViewMode("subj");
  }

  function renderPerfUnits() {
    if (!perfCache) return;
    const allUnits = Array.isArray(perfCache.summary?.unitBreakdown) ? perfCache.summary.unitBreakdown : [];
    const subjFilter = el("perfUnitSubjFilter")?.value || "";
    const filtered = sortPerfObjects(
      allUnits
        .filter((u) => {
          const unitLbl = cleanMixedLabel(u.unit, "Mixed");
          if (unitLbl === "Mixed" && !subjFilter) return false;
          return !subjFilter || cleanMixedLabel(u.subject, "Mixed") === subjFilter;
        })
        .map((u) => Object.assign({}, u, { sortName: cleanMixedLabel(u.unit, "Mixed"), netScorePct: calcNetScorePct(u) })),
      "unit"
    );

    const pts = filtered.map((u) => {
      const sub = cleanMixedLabel(u.subject, "Mixed");
      return {
        label: u.sortName,
        metaDesk: `${sub} • ${u.attempted || 0} attempted • ${u.correct || 0} / ${u.incorrect || 0} • ${fmtNum(u.netMarks)} / ${fmtNum(u.maxMarks)} marks`,
        metaMob: `${sub} • ${u.attempted || 0} att • ${fmtNum(u.netMarks)} / ${fmtNum(u.maxMarks)}`,
        attempted: u.attempted || 0,
        acc: u.accuracy || 0,
        net: u.netScorePct || 0
      };
    });
    renderBarChart(el("perfUnitGraph"), pts, { metricKey: "unit", emptyText: "No unit-level attempts match this filter.", onMetricChange: renderPerfUnits });

    const tb = el("perfUnitTbody");
    if (tb) {
      tb.innerHTML = filtered.map((u) => `
        <tr>
          <td>${esc(cleanMixedLabel(u.subject, "Mixed"))}</td>
          <td><strong>${esc(u.sortName)}</strong></td>
          <td class="tabular">${u.attempted || 0}</td>
          <td class="tabular">${u.correct || 0}</td>
          <td class="tabular">${u.incorrect || 0}</td>
          <td class="tabular">${fmtNum(u.netMarks)} / ${fmtNum(u.maxMarks)}</td>
          <td class="tabular">${fmtNum(u.netScorePct)}%</td>
          <td class="tabular"><strong>${fmtNum(u.accuracy)}%</strong></td>
          <td class="tabular">${u.timedQs > 0 ? fmtNum(u.avgSec) + "s/Q" : "Untimed"}</td>
        </tr>`).join("") || `<tr><td colspan="9" class="empty-state">No unit attempts match this filter.</td></tr>`;
    }
    applyPerfViewMode("unit");
  }

  function renderPerfContents() {
    if (!perfCache) return;
    const allCont = Array.isArray(perfCache.contentBreakdown) ? perfCache.contentBreakdown : [];
    const subjFilter = el("perfContSubjFilter")?.value || "";
    const unitFilter = el("perfContUnitFilter")?.value || "";
    const filtered = sortPerfObjects(
      allCont
        .filter((c) => {
          if (subjFilter && cleanMixedLabel(c.subject, "Mixed") !== subjFilter) return false;
          if (unitFilter && cleanMixedLabel(c.unit, "Mixed") !== unitFilter) return false;
          return true;
        })
        .map((c) => Object.assign({}, c, { sortName: cleanMixedLabel(c.content, "Mixed"), netScorePct: calcNetScorePct(c) })),
      "cont"
    );

    const pts = filtered.map((c) => {
      const un = cleanMixedLabel(c.unit, "Mixed");
      return {
        label: c.sortName,
        metaDesk: `${un} • ${c.attempted || 0} attempted • ${c.correct || 0} / ${c.incorrect || 0} • ${fmtNum(c.netMarks)} / ${fmtNum(c.maxMarks)} marks`,
        metaMob: `${un} • ${c.attempted || 0} att • ${fmtNum(c.netMarks)} / ${fmtNum(c.maxMarks)}`,
        attempted: c.attempted || 0,
        acc: c.accuracy || 0,
        net: c.netScorePct || 0
      };
    });
    renderBarChart(el("perfContGraph"), pts, { metricKey: "cont", emptyText: "No topic-level attempts yet for this filter.", onMetricChange: renderPerfContents });

    const tb = el("perfContTbody");
    if (tb) {
      tb.innerHTML = filtered.map((c) => `
        <tr>
          <td>${esc(cleanMixedLabel(c.subject, "Mixed"))}</td>
          <td>${esc(cleanMixedLabel(c.unit, "Mixed"))}</td>
          <td><strong>${esc(c.sortName)}</strong></td>
          <td class="tabular">${c.attempted || 0}</td>
          <td class="tabular">${c.correct || 0}</td>
          <td class="tabular">${c.incorrect || 0}</td>
          <td class="tabular">${fmtNum(c.netMarks)} / ${fmtNum(c.maxMarks)}</td>
          <td class="tabular"><strong>${fmtNum(c.accuracy)}%</strong></td>
          <td><span class="tonal-pill ${c.priority?.includes("Strong") ? "success" : c.priority?.includes("Critical") ? "error" : c.priority?.includes("Needs") ? "warning" : ""}">${esc(c.priority || "Unpracticed")}</span></td>
        </tr>`).join("") || `<tr><td colspan="9" class="empty-state">No topic attempts match this filter.</td></tr>`;
    }
    applyPerfViewMode("cont");
  }

  /* ---------- Recent Test History (Tests Tab), Past Test Analysis & Direct Reattempt ---------- */
  function isAbandonedAttempt(h) {
    return Boolean(h && h.isAbandoned) || (h && h.source !== "Google Form" && ((Number(h.correct) || 0) + (Number(h.incorrect) || 0)) === 0);
  }

  function histCardHtml(h) {
    const isForm = h.source === "Google Form";
    const isAbandoned = isAbandonedAttempt(h);
    const dt = h.timestamp ? new Date(h.timestamp).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" }) : "—";
    const pace = (isForm || !h.timeTakenSec) ? "Untimed Form" : `${fmtMMSS(h.timeTakenSec)}${h.avgSecPerQ > 0 ? " (" + fmtNum(h.avgSecPerQ) + "s/Q)" : ""}`;
    const attId = esc(h.attemptId || "");
    const reattDisabled = isForm || !h.attemptId;
    const statusBadge = isAbandoned
      ? `<span class="tonal-pill warning">Abandoned (0 att)</span>`
      : `<span class="tonal-pill primary tabular">${fmtNum(h.netScorePct)}%</span>`;
    return `<article class="hist-card">
      <div class="hist-card-top">
        <div style="min-width:0;">
          <div class="title-small">${esc(h.title || h.mode || "Test")}</div>
          <div class="label-small" style="color:var(--md-sys-color-on-surface-variant);">${esc(dt)} &bull; ${esc(h.source || "CBT")} &bull; ${esc(pace)}</div>
        </div>
        ${statusBadge}
      </div>
      <div class="hist-card-metrics">
        <span>Marks: <strong>${fmtNum(h.netMarks)} / ${fmtNum(h.maxMarks)}</strong></span>
        <span>R/W: <strong>${h.correct} / ${h.incorrect}</strong></span>
        <span>Acc: <strong>${fmtNum(h.accuracy)}%</strong></span>
      </div>
      <div class="hist-actions">
        <button type="button" class="btn btn-tonal btn-compact" data-hist-analysis="${attId}" ${!h.attemptId ? "disabled" : ""}>Analysis</button>
        <button type="button" class="btn btn-outlined btn-compact" data-hist-reattempt="${attId}" ${reattDisabled ? 'disabled title="Untimed Form"' : ""}>Reattempt</button>
      </div>
    </article>`;
  }

  function wireHistoryActionButtons(root) {
    if (!root) return;
    root.querySelectorAll("[data-hist-analysis]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.histAnalysis;
        if (id) openAttemptAnalysis(id);
      });
    });
    root.querySelectorAll("[data-hist-reattempt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.histReattempt;
        if (id) reattemptPastTest(id);
      });
    });
  }

  function renderRecentTestHistory() {
    const wrap = el("recentHistoryList");
    if (!wrap) return;
    if (!currentStudent) {
      wrap.innerHTML = `<div class="empty-state">Sign in to view your recent tests, analysis, and reattempts.</div>`;
      return;
    }
    const rawHist = (perfCache && Array.isArray(perfCache.history)) ? perfCache.history : [];
    const maxRecent = window.innerWidth < 600 ? 3 : 5;
    const latest = rawHist.slice().sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return tb - ta;
    }).slice(0, maxRecent);
    if (!latest.length) {
      wrap.innerHTML = `<div class="empty-state">No tests taken yet. Start a Timed CBT above to build your history.</div>`;
      return;
    }
    wrap.className = "recent-history-list";
    wrap.innerHTML = latest.map(histCardHtml).join("");
    wireHistoryActionButtons(wrap);
  }

  async function openAttemptAnalysis(attemptId) {
    if (!currentStudent || !attemptId) return;
    lastPortalTab = activeTab;
    currentAnalysisDetail = null;
    showScreen("resultScreen");
    el("resTitle").textContent = "Loading analysis...";
    el("resMeta").textContent = "";
    const syncEl = el("resSyncStatus");
    if (window.RevisionLab && typeof window.RevisionLab.invalidateCache === "function") window.RevisionLab.invalidateCache();
    if (syncEl) {
      syncEl.className = "tonal-pill";
      syncEl.innerHTML = `${spinnerSvg(14)}<span>Loading...</span>`;
    }
    if (el("resReattemptTestBtn")) el("resReattemptTestBtn").style.display = "none";
    if (el("resLaunchErrorLabBtn")) el("resLaunchErrorLabBtn").style.display = "none";
    el("resReviewList").innerHTML = skeletonErrorCardsHtml(3);

    try {
      const data = await apiPost({ action: "getAttemptDetail", rollNo: currentStudent.rollNo, attemptId });
      const att = data.attempt || {};
      const qs = Array.isArray(data.questions) ? data.questions : [];
      currentAnalysisDetail = { attempt: att, questions: qs, canReattempt: Boolean(data.canReattempt), isLegacyForm: Boolean(data.isLegacyForm) };

      const dtStr = att.timestamp
        ? new Date(att.timestamp).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : "";
      if (syncEl) {
        syncEl.className = "tonal-pill primary";
        syncEl.textContent = dtStr ? `Taken ${dtStr}` : (att.source || "Past Attempt");
      }

      const reattBtn = el("resReattemptTestBtn");
      if (reattBtn) {
        reattBtn.style.display = data.canReattempt ? "inline-flex" : "none";
        reattBtn.dataset.attemptId = att.attemptId || attemptId;
      }

      // Reuse activeQuiz / lastScorecardPayload so existing filter chips & solution review work seamlessly
      cbtPerQSec = runtimeCfg.DEFAULT_TIME_PER_Q_SEC || 60;
      cbtTotalSec = Number(att.timeLimitSec) > 0 ? Number(att.timeLimitSec) : (qs.length * cbtPerQSec);
      activeQuiz = {
        mode: att.mode || "subject_wise",
        testTitle: att.testTitle || att.mode || "Past Test",
        subject: att.subject || "",
        unit: att.unit || "",
        content: att.content || "",
        questions: qs
      };
      lastMissedQuestions = qs.filter((q) => q.status === "INCORRECT");

      const qPayload = qs.map((q) => ({
        qId: q.qId,
        status: q.status,
        selectedLetter: q.selectedLetter || "—",
        correctLetter: q.correctLetter || "—",
        timeSec: Number(q.timeSec) || 0
      }));

      renderScorecard({
        totalQs: att.totalQuestions || qs.length,
        correct: att.correct || 0,
        incorrect: att.incorrect || 0,
        skipped: att.skipped || 0,
        negPenalty: att.negPenalty || 0,
        netMarks: att.netMarks || 0,
        maxMarks: att.maxMarks || 0,
        netScorePct: att.netScorePct || 0,
        accuracy: att.accuracy || 0,
        timeTakenSec: att.timeTakenSec || 0,
        isLegacyForm: Boolean(data.isLegacyForm),
        qPayload
      });

      if (!qs.length) {
        el("resReviewList").innerHTML = `<div class="empty-state">No individual questions were linked to this legacy Google Form record in the question bank.</div>`;
      }
    } catch (e) {
      if (syncEl) { syncEl.className = "tonal-pill error"; syncEl.textContent = "Error"; }
      el("resTitle").textContent = "Could not load test analysis";
      el("resReviewList").innerHTML = `<div class="empty-state">${esc(e.message || "Failed to load attempt details.")}</div>`;
    }
  }

  async function reattemptPastTest(attemptId) {
    if (!currentStudent) {
      openSignInDialog("Please sign in before reattempting a test.");
      return;
    }
    let detail = (currentAnalysisDetail && currentAnalysisDetail.attempt && currentAnalysisDetail.attempt.attemptId === attemptId && currentAnalysisDetail.questions.length)
      ? currentAnalysisDetail
      : null;

    if (!detail) {
      openTestPrepOverlay("Loading past test questions...");
      try {
        const data = await apiPost({ action: "getAttemptDetail", rollNo: currentStudent.rollNo, attemptId });
        if (!data.canReattempt || !Array.isArray(data.questions) || !data.questions.length) {
          throw new Error("This historical Form attempt has no CBT question set to reattempt.");
        }
        detail = { attempt: data.attempt || {}, questions: data.questions };
      } catch (e) {
        closeTestPrepOverlay();
        showSnackbar(e.message || "Could not load test for reattempt.");
        return;
      } finally {
        closeTestPrepOverlay();
      }
    }

    const att = detail.attempt || {};
    const perQ = runtimeCfg.DEFAULT_TIME_PER_Q_SEC || 60;
    const qs = detail.questions.map((q) => ({
      qId: q.qId,
      sheetName: q.sheetName,
      section: q.section,
      subject: q.subject,
      unit: q.unit,
      content: q.content,
      difficulty: q.difficulty,
      question: q.question,
      options: q.options,
      correctLetter: q.correctLetter,
      solution: q.solution
    }));
    startTimedSession({
      mode: att.mode || "subject_wise",
      testTitle: (att.testTitle || att.mode || "Test") + " (Reattempt)",
      subject: att.subject || "",
      unit: att.unit || "",
      content: att.content || "",
      timePerQuestionSec: perQ,
      durationSec: qs.length * perQ,
      questions: qs
    });
  }

  function renderPerfHistory() {
    if (!perfCache) return;
    renderRecentTestHistory();
    const rawHist = Array.isArray(perfCache.history) ? perfCache.history : [];
    const activeMetric = perfMetricModes.hist === "acc" ? "acc" : "net";
    const sortMode = perfSortModes.hist || "newest";
    const filtered = rawHist.filter((h) => {
      if (perfHistSource === "cbt") return h.source !== "Google Form";
      if (perfHistSource === "form") return h.source === "Google Form";
      return true;
    });
    const hist = filtered.slice().sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      const va = Number(activeMetric === "acc" ? a.accuracy : a.netScorePct) || 0;
      const vb = Number(activeMetric === "acc" ? b.accuracy : b.netScorePct) || 0;
      if (sortMode === "oldest") return ta - tb;
      if (sortMode === "high") return vb - va;
      if (sortMode === "low") return va - vb;
      return tb - ta;
    });

    const limit = perfHistExpanded ? 0 : 6;
    const histPts = hist.map((h) => {
      const ts = h.timestamp ? new Date(h.timestamp).getTime() : 0;
      const dt = ts ? new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "—";
      const rawTitle = cleanMixedLabel(h.title || h.mode, "Test")
        .replace(/^\s*\d{1,2}\s+[A-Za-z]{3,9}\s*[—–-]\s*/, "")
        .replace(/\s*\(\d+Q\)\s*/i, " ")
        .trim();
      const shortSrc = h.source === "Google Form" ? "Form" : "CBT";
      const att = (Number(h.correct) || 0) + (Number(h.incorrect) || 0);
      const isAbandoned = isAbandonedAttempt(h);
      const abTag = isAbandoned ? " • Abandoned (0 att)" : "";
      return {
        attemptId: h.attemptId || "",
        label: rawTitle || "Test",
        metaDesk: `${dt} • ${shortSrc}${abTag} • ${att} attempted • ${h.correct}/${h.incorrect} • ${fmtNum(h.netMarks)}/${fmtNum(h.maxMarks)} marks${h.avgSecPerQ > 0 ? " • " + fmtNum(h.avgSecPerQ) + "s/Q" : ""}`,
        metaMob: `${dt} • ${shortSrc}${isAbandoned ? " • Abandoned" : ""} • ${att} att • ${fmtNum(h.netMarks)}/${fmtNum(h.maxMarks)}`,
        sortTs: ts,
        attempted: att,
        acc: h.accuracy || 0,
        net: h.netScorePct || 0
      };
    });
    const graphHost = el("perfHistGraph");
    renderBarChart(graphHost, histPts, {
      metricKey: "hist",
      emptyText: "No test history matches this filter.",
      displayLimit: limit,
      onMetricChange: renderPerfHistory,
      onRowClick: (id) => openAttemptAnalysis(id)
    });
    if (graphHost && hist.length > 6) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "btn btn-outlined hb-show-more-btn";
      moreBtn.textContent = perfHistExpanded ? "Show Less" : `Show More Tests (${hist.length - 6} more)`;
      moreBtn.addEventListener("click", () => { perfHistExpanded = !perfHistExpanded; renderPerfHistory(); });
      graphHost.appendChild(moreBtn);
    }
    applyPerfViewMode("hist");
    const tbody = el("perfHistoryTbody");
    if (tbody) {
      tbody.innerHTML = hist.map((h) => {
        const isForm = h.source === "Google Form";
        const dt = h.timestamp ? new Date(h.timestamp).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" }) : "—";
        const timePace = (isForm || !h.timeTakenSec)
          ? "— (Untimed Form)"
          : `${fmtMMSS(h.timeTakenSec)}${h.avgSecPerQ > 0 ? ` (${fmtNum(h.avgSecPerQ)}s/Q)` : ""}`;
        const attId = esc(h.attemptId || "");
        const reattDisabled = isForm || !h.attemptId;
        const abBadge = isAbandonedAttempt(h) ? ` <span class="tonal-pill warning" style="margin-left:6px;font-size:11px;padding:2px 8px;">Abandoned (0 att)</span>` : "";
        return `<tr>
          <td class="tabular">${esc(dt)}</td>
          <td><strong>${esc(h.title || h.mode)}</strong>${abBadge}</td>
          <td>${esc(h.source)}</td>
          <td class="tabular">${h.correct} / ${h.incorrect}</td>
          <td class="tabular"><strong>${fmtNum(h.netMarks)}</strong> / ${fmtNum(h.maxMarks)}</td>
          <td class="tabular">${fmtNum(h.netScorePct)}%</td>
          <td class="tabular">${fmtNum(h.accuracy)}%</td>
          <td class="tabular">${esc(timePace)}</td>
          <td>
            <div class="hist-actions-desk">
              <button type="button" class="btn btn-tonal btn-compact" data-hist-analysis="${attId}" ${!h.attemptId ? "disabled" : ""}>Analysis</button>
              <button type="button" class="btn btn-outlined btn-compact" data-hist-reattempt="${attId}" ${reattDisabled ? 'disabled title="Untimed Form"' : ""}>Reattempt</button>
            </div>
          </td>
        </tr>`;
      }).join("") || `<tr><td colspan="9" class="empty-state">No test history yet.</td></tr>`;
      wireHistoryActionButtons(tbody);
    }
    const mList = el("perfHistMobileList");
    if (mList) {
      const mShown = perfHistExpanded ? hist : hist.slice(0, 6);
      mList.innerHTML = mShown.map(histCardHtml).join("") || `<div class="empty-state">No test history yet.</div>`;
      if (hist.length > 6) {
        const moreMob = document.createElement("button");
        moreMob.type = "button";
        moreMob.className = "btn btn-outlined hb-show-more-btn";
        moreMob.textContent = perfHistExpanded ? "Show Less" : `Show More Tests (${hist.length - 6} more)`;
        moreMob.addEventListener("click", () => { perfHistExpanded = !perfHistExpanded; renderPerfHistory(); });
        mList.appendChild(moreMob);
      }
      wireHistoryActionButtons(mList);
    }
  }

  /* ---------- Performance Analytics (Simplified v32: Fresh-Only Marks + XP) ---------- */
  function renderPerformanceFromData(data) {
    if (!data) return;
    const s = data.summary || {};
    const bankTot = Number(s.totalBankQs || s.bankTotalQs) || Number(catalog.totals?.total || 0);
    const b26 = Number(s.bank2026Total || catalog.totals?.bank2026Total || 0);
    const b27 = Number(s.bank2027Total || catalog.totals?.bank2027Total || 0);
    const bCorr = Number(s.bankCorrect) || 0;
    const bInc = Number(s.bankIncorrect) || 0;
    const bSkip = s.bankSkipped !== undefined ? Number(s.bankSkipped) : Math.max(0, bankTot - bCorr - bInc);
    const mGain = Number(s.marksGained !== undefined ? s.marksGained : bCorr) || 0;
    const mLost = Number(s.marksLost !== undefined ? s.marksLost : (bInc * 0.25)) || 0;
    const netNum = Number(s.netMarks) || 0;
    const totAtt = Number(s.totalAttempts !== undefined ? s.totalAttempts : s.attempted) || 0;
    const attCorr = Number(s.attemptsCorrect !== undefined ? s.attemptsCorrect : s.correct) || 0;
    const attInc = Number(s.attemptsIncorrect !== undefined ? s.attemptsIncorrect : s.incorrect) || 0;
    const avgAcc = Number(s.avgAccuracy !== undefined ? s.avgAccuracy : s.accuracy) || 0;
    const errFixed = Number(s.errorsCorrected !== undefined ? s.errorsCorrected : s.errorsFixed) || 0;
    const totalXp = Number(s.totalXp) || 0;
    const bankXp = Number(s.bankXp) || 0;
    const skillXp = Number(s.skillXp) || 0;

    if (el("perfNetMarks")) {
      el("perfNetMarks").textContent = netNum < 0 ? `−${fmtNum(Math.abs(netNum))}` : fmtNum(netNum);
      el("perfNetMarks").classList.toggle("is-neg", netNum < 0);
    }
    if (el("perfMaxMarksSub")) el("perfMaxMarksSub").textContent = `+${fmtNum(mGain)} gained / −${fmtNum(mLost)} lost`;
    if (el("perfBankTotalQs")) el("perfBankTotalQs").textContent = fmtNum(bankTot);
    if (el("perfBankSplitSub")) el("perfBankSplitSub").textContent = `2026: ${fmtNum(b26)} • 2027: ${fmtNum(b27)}`;
    if (el("perfCorrect")) el("perfCorrect").textContent = fmtNum(bCorr);
    if (el("perfMarksGainedSub")) el("perfMarksGainedSub").textContent = `+${fmtNum(mGain)} marks gained • fresh`;
    if (el("perfIncorrect")) el("perfIncorrect").textContent = fmtNum(bInc);
    if (el("perfNegLostSub")) el("perfNegLostSub").textContent = `−${fmtNum(mLost)} marks lost • fresh`;
    if (el("perfSkipped")) el("perfSkipped").textContent = fmtNum(bSkip);
    if (el("perfAttempted")) el("perfAttempted").textContent = fmtNum(totAtt);
    if (el("perfAttemptedSub")) el("perfAttemptedSub").textContent = `${fmtNum(attCorr)} correct / ${fmtNum(attInc)} incorrect`;
    if (el("perfAccuracyPct")) el("perfAccuracyPct").textContent = `${fmtNum(avgAcc)}%`;
    if (el("perfErrorsFixed")) el("perfErrorsFixed").textContent = fmtNum(errFixed);
    if (el("perfTotalXp")) el("perfTotalXp").textContent = `${fmtNum(totalXp)} XP`;
    if (el("perfXpSplitSub")) el("perfXpSplitSub").textContent = `Bank: ${fmtNum(bankXp)} • Skill: ${fmtNum(skillXp)}`;
    if (el("skillXpBadge")) el("skillXpBadge").textContent = `${fmtNum(skillXp)} Skill XP`;

    // Solving Speed & Time Efficiency (defensive guard against stale Date coercion)
    const timedQs = (Number.isFinite(Number(s.timedQs)) && Number(s.timedQs) >= 0 && Number(s.timedQs) < 1e7) ? Math.round(Number(s.timedQs)) : 0;
    const hasTimed = timedQs > 0;
    if (el("perfTimedCountPill")) el("perfTimedCountPill").textContent = `${timedQs} Timed Qs`;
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

    // Populate Subject/Unit dropdowns (natural numeric order, Mixed last)
    const subjNames = Array.from(new Set(Object.keys(s.subjectBreakdown || {}).map((x) => cleanMixedLabel(x, "Mixed")).filter((x) => x !== "Mixed"))).sort(naturalSortMixedLast);
    ["perfUnitSubjFilter", "perfContSubjFilter"].forEach((id) => {
      const node = el(id);
      if (!node) return;
      const cur = node.value;
      node.innerHTML = `<option value="">All Subjects</option>` + subjNames.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
      if (cur && subjNames.includes(cur)) node.value = cur;
      window.M3Select?.sync(node);
    });
    const contUnits = Array.from(new Set((data.contentBreakdown || []).map((c) => cleanMixedLabel(c.unit, "Mixed")).filter((x) => x !== "Mixed"))).sort(naturalSortMixedLast);
    if (el("perfContUnitFilter")) {
      const curU = el("perfContUnitFilter").value;
      el("perfContUnitFilter").innerHTML = `<option value="">All Units</option>` + contUnits.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
      if (curU && contUnits.includes(curU)) el("perfContUnitFilter").value = curU;
    }

    renderPerfSubjects();
    renderPerfUnits();
    renderPerfContents();
    renderPerfHistory();

    // Slowest Questions Radar (Top 10 Time Traps — Clean M3 Mobile Cards)
    const slowWrap = el("perfSlowestList");
    if (slowWrap) {
      const slow = Array.isArray(data.slowestQuestions) ? data.slowestQuestions : [];
      const renderSlowList = () => {
        if (!slow.length) {
          slowWrap.innerHTML = `<div class="empty-state">No timed questions recorded yet.</div>`;
          return;
        }
        const shown = perfSlowExpanded ? slow : slow.slice(0, 5);
        slowWrap.innerHTML = shown.map((sq, idx) => {
          const pace = paceBadgeMeta(sq.timeSec, sq.status);
          const cleanPace = String(sq.paceBand || pace.label).replace(/\s*\([^)]*\)\s*/g, "").trim();
          const stRaw = String(sq.status || "").toUpperCase();
          const stCls = stRaw === "CORRECT" ? "success" : (stRaw === "INCORRECT" ? "error" : "primary");
          const stLabel = stRaw === "CORRECT" ? "Correct" : (stRaw === "INCORRECT" ? "Incorrect" : (stRaw === "SKIPPED" ? "Skipped" : stRaw));
          return `<article class="slow-card">
            <div class="slow-top-row">
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                <span class="slow-rank">#${idx + 1}</span>
                <span class="tonal-pill ${pace.cls} tabular">${sq.timeSec}s &bull; ${esc(cleanPace)}</span>
              </div>
              <span class="tonal-pill ${stCls}">${esc(stLabel)}</span>
            </div>
            <div class="title-small">${esc(sq.subject)}</div>
            <div class="slow-foot-row">
              <span class="label-small" style="color:var(--md-sys-color-on-surface-variant); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(sq.unit || "General")} &bull; ID: ${esc(sq.qId)}</span>
              <button type="button" class="btn btn-tonal slow-review-btn" data-jump-slow-subj="${esc(sq.subject)}" data-jump-slow-qid="${esc(sq.qId)}" data-jump-slow-status="${esc(stRaw)}">Review &rarr;</button>
            </div>
          </article>`;
        }).join("") + (slow.length > 5
          ? `<button type="button" class="btn btn-outlined hb-show-more-btn" id="slowToggleBtn">${perfSlowExpanded ? "Show Top 5" : `Show all ${slow.length} time traps`}</button>`
          : "");
        el("slowToggleBtn")?.addEventListener("click", () => { perfSlowExpanded = !perfSlowExpanded; renderSlowList(); });
        slowWrap.querySelectorAll("[data-jump-slow-subj]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const targetBucket = btn.dataset.jumpSlowStatus === "INCORRECT" ? "UNSOLVED" : errActiveBucket;
            errActiveBucket = targetBucket;
            document.querySelectorAll("[data-err-bucket]").forEach((b) => {
              const active = b.dataset.errBucket === errActiveBucket;
              b.classList.toggle("active", active);
              b.setAttribute("aria-selected", String(active));
            });
            switchTab("errors");
            setTimeout(() => {
              const sel = el("errSubjectFilter");
              const srch = el("errSearchInput");
              if (sel) sel.value = btn.dataset.jumpSlowSubj;
              if (srch) srch.value = btn.dataset.jumpSlowQid || "";
              filterErrorLabLocal();
              // Fallback to subject-only if specific Q_ID yields 0 matches in active bucket
              if (!errItems.length && srch && srch.value) {
                srch.value = "";
                filterErrorLabLocal();
              }
            }, 120);
          });
        });
      };
      renderSlowList();
    }
  }

  async function loadPerformance(force) {
    if (!currentStudent) {
      renderBarChart(el("perfSubjGraph"), [], { emptyText: "Sign in to view your personal performance analytics." });
      return;
    }
    if (!force && perfCache && (Date.now() - perfLoadedAt) < TAB_CACHE_TTL_MS) {
      renderPerformanceFromData(perfCache);
      return;
    }
    const perfPane = el("tab-performance");
    if (!perfCache) {
      perfPane?.querySelectorAll(".kpi-tile").forEach((t) => t.classList.add("is-loading"));
      ["perfSubjGraph", "perfUnitGraph", "perfContGraph", "perfHistGraph"].forEach((id) => {
        if (el(id)) el(id).innerHTML = skeletonChartHtml();
      });
      if (el("perfSubjTbody")) el("perfSubjTbody").innerHTML = skeletonTableRowsHtml(8, 4);
      if (el("perfUnitTbody")) el("perfUnitTbody").innerHTML = skeletonTableRowsHtml(9, 4);
      if (el("perfContTbody")) el("perfContTbody").innerHTML = skeletonTableRowsHtml(9, 4);
      if (el("perfHistoryTbody")) el("perfHistoryTbody").innerHTML = skeletonTableRowsHtml(8, 4);
      if (el("perfSlowestList")) {
        el("perfSlowestList").innerHTML = Array.from({ length: 3 }, () =>
          `<div class="slow-row" aria-hidden="true"><div style="flex:1;"><div class="m3-skel skel-pill" style="margin-bottom:6px;"></div><div class="m3-skel skel-line" style="width:60%;"></div></div><span class="m3-skel skel-pill" style="width:76px; height:36px;"></span></div>`
        ).join("");
      }
    }
    try {
      const data = await apiPost({ action: "getStudentPerformance", rollNo: currentStudent.rollNo });
      perfCache = data;
      perfLoadedAt = Date.now();
      renderPerformanceFromData(data);
    } catch (e) {
      showSnackbar(e.message || "Could not load performance.");
    } finally {
      perfPane?.querySelectorAll(".kpi-tile").forEach((t) => t.classList.remove("is-loading"));
    }
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    applyPalette(getActivePalette(), false);
    el("themeToggleBtn")?.addEventListener("click", () => applyTheme(document.documentElement.getAttribute("data-theme") !== "dark", true));
    el("paletteThemeBtn")?.addEventListener("click", openThemeDialog);
    el("themeDialogCloseBtn")?.addEventListener("click", closeThemeDialog);
    el("themeDialog")?.addEventListener("click", (e) => { if (e.target === el("themeDialog")) closeThemeDialog(); });
    el("modeLightBtn")?.addEventListener("click", () => applyTheme(false, true));
    el("modeDarkBtn")?.addEventListener("click", () => applyTheme(true, true));
    document.querySelectorAll("[data-palette-pick]").forEach((btn) => {
      btn.addEventListener("click", () => applyPalette(btn.dataset.palettePick, true));
    });
    document.querySelectorAll(".m3-nav-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    el("retrySyncBtn").addEventListener("click", flushPendingQueue);

    // Sign In Dialog
    el("studentProfileChip").addEventListener("click", () => openSignInDialog(""));
    el("signInCancelBtn").addEventListener("click", () => el("signInDialog").classList.remove("show"));
    el("signOutBtn").addEventListener("click", () => {
      currentStudent = null;
      perfCache = null;
      perfLoadedAt = 0;
      errAllItems = [];
      errItems = [];
      errLoadedAt = 0;
      errTotalCount = 0;
      lbLoadedAt = 0;
      removeKey(STORAGE.student);
      updateProfileUI();
      renderHomeStatsEmpty();
      el("signInDialog").classList.remove("show");
      refreshCatalogMeta();
      showSnackbar("Signed out.");
    });
    el("signInSubmitBtn").addEventListener("click", async () => {
      const id = el("signInIdentifier").value.trim();
      const err = el("signInError");
      if (!id) { err.textContent = "Enter your Roll No, Name, or Linked Email."; err.classList.add("show"); return; }
      err.classList.remove("show");
      const btn = el("signInSubmitBtn");
      const lin = el("signInLinearLoader");
      const hint = el("signInStatusHint");
      setButtonLoading(btn, true, "Verifying...", "Sign In");
      lin?.classList.add("active");
      if (hint) { hint.textContent = "Checking your Roll No & loading profile..."; hint.style.display = "block"; }
      try {
        const res = await apiPost({ action: "verifyStudent", identifier: id, email: id.includes("@") ? id : "" });
        currentStudent = res.student;
        writeJson(STORAGE.student, currentStudent);
        updateProfileUI();
        el("signInDialog").classList.remove("show");
        showSnackbar(`Welcome, ${currentStudent.name}!`);
        perfLoadedAt = 0;
        errLoadedAt = 0;
        lbLoadedAt = 0;
        loadInitPortal();
        if (activeTab === "errors") loadErrorLab(true);
      } catch (e) {
        err.textContent = e.message || "Sign in failed.";
        err.classList.add("show");
      } finally {
        lin?.classList.remove("active");
        if (hint) hint.style.display = "none";
        setButtonLoading(btn, false, "", "Sign In");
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
      if (document.hidden) {
        flushErrorBatch(true);
      } else if (activeQuiz && !cbtSubmitted) {
        syncTimersFromWallClock();
      }
    });
    window.addEventListener("pagehide", () => flushErrorBatch(true));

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
    el("resBackBtn").addEventListener("click", () => { showScreen("homeScreen"); switchTab(lastPortalTab || "performance"); });
    el("resNewTestBtn").addEventListener("click", () => { showScreen("homeScreen"); switchTab("tests"); });
    el("resLaunchErrorLabBtn").addEventListener("click", () => openUntimedWorkspace(lastMissedQuestions, 0));
    el("resReattemptTestBtn")?.addEventListener("click", () => {
      const id = el("resReattemptTestBtn").dataset.attemptId || (currentAnalysisDetail && currentAnalysisDetail.attempt && currentAnalysisDetail.attempt.attemptId);
      if (id) reattemptPastTest(id);
    });
    el("viewAllHistoryBtn")?.addEventListener("click", () => {
      switchTab("performance");
      setTimeout(() => {
        el("perfHistGraph")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 160);
    });

    // Error Lab Two-Section Switcher (Unsolved Errors / Solved Errors)
    document.querySelectorAll("[data-err-bucket]").forEach((btn) => {
      btn.addEventListener("click", () => {
        errActiveBucket = btn.dataset.errBucket === "SOLVED" ? "SOLVED" : "UNSOLVED";
        document.querySelectorAll("[data-err-bucket]").forEach((b) => {
          const active = b.dataset.errBucket === errActiveBucket;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        filterErrorLabLocal();
      });
    });

    // Error Lab Controls (0ms in-memory filtering; zero network calls per change/keystroke)
    el("errSubjectFilter").addEventListener("change", filterErrorLabLocal);
    el("errDiffFilter").addEventListener("change", filterErrorLabLocal);
    el("errSearchInput").addEventListener("input", () => {
      if (errSearchTimer) clearTimeout(errSearchTimer);
      errSearchTimer = setTimeout(filterErrorLabLocal, 120);
    });

    // Performance View Toggles (Line Graph | Table) & Filters
    document.querySelectorAll(".view-toggle").forEach((grp) => {
      const target = grp.dataset.viewTarget;
      grp.querySelectorAll(".vt-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          perfViewModes[target] = btn.dataset.vt;
          grp.querySelectorAll(".vt-btn").forEach((x) => x.classList.toggle("active", x === btn));
          applyPerfViewMode(target);
        });
      });
    });
    el("perfSubjSort")?.addEventListener("change", (e) => { perfSortModes.subj = e.target.value; renderPerfSubjects(); });
    el("perfUnitSubjFilter")?.addEventListener("change", renderPerfUnits);
    el("perfUnitSort")?.addEventListener("change", (e) => { perfSortModes.unit = e.target.value; renderPerfUnits(); });
    el("perfContSubjFilter")?.addEventListener("change", renderPerfContents);
    el("perfContUnitFilter")?.addEventListener("change", renderPerfContents);
    el("perfContSort")?.addEventListener("change", (e) => { perfSortModes.cont = e.target.value; renderPerfContents(); });
    el("perfHistSourceFilter")?.addEventListener("change", (e) => { perfHistSource = e.target.value; perfHistExpanded = false; renderPerfHistory(); });
    el("perfHistSort")?.addEventListener("change", (e) => { perfSortModes.hist = e.target.value; renderPerfHistory(); });
    el("openUntimedSessionBtn").addEventListener("click", () => openUntimedWorkspace(errItems, 0));
    el("untimedCloseBtn").addEventListener("click", () => {
      stopErrorStopwatch();
      resetUntimedSolutionLock();
      el("untimedDialog").classList.remove("show");
      syncBodyModalLock();
      flushErrorBatch(false);
    });
    el("untimedViewSolBtn")?.addEventListener("click", openUntimedSolutionView);
    el("untimedBackToQBtn")?.addEventListener("click", () => setUntimedView("reattempt"));
    el("untimedPrevBtn").addEventListener("click", () => {
      stopErrorStopwatch();
      if (untimedIdx > 0) { untimedIdx--; renderUntimedItem(); }
    });
    function advanceUntimedQuestion() {
      stopErrorStopwatch();
      if (untimedIdx < untimedQueue.length - 1) { untimedIdx++; renderUntimedItem(); }
      else { resetUntimedSolutionLock(); el("untimedDialog").classList.remove("show"); syncBodyModalLock(); flushErrorBatch(false); }
    }
    el("untimedNextBtn").addEventListener("click", advanceUntimedQuestion);
    el("untimedReattemptNextBtn")?.addEventListener("click", advanceUntimedQuestion);
    el("errHistoryCloseBtn")?.addEventListener("click", closeErrorHistoryDialog);
    el("errHistoryDialog")?.addEventListener("click", (e) => { if (e.target === el("errHistoryDialog")) closeErrorHistoryDialog(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && el("errHistoryDialog")?.classList.contains("show")) closeErrorHistoryDialog();
    });

    document.querySelectorAll("[data-lb-sort]").forEach((btn) => btn.addEventListener("click", () => {
      lbSortKey = btn.dataset.lbSort;
      document.querySelectorAll("[data-lb-sort]").forEach((x) => {
        const active = x === btn;
        x.classList.toggle("active", active);
        x.setAttribute("aria-selected", String(active));
      });
      moveLbSegmentIndicator();
      renderLeaderboard();
    }));

    window.addEventListener("online", flushPendingQueue);
    window.addEventListener("scroll", () => {
      const scrolled = window.scrollY > 4;
      document.querySelectorAll(".top-app-bar").forEach((bar) => bar.classList.toggle("is-scrolled", scrolled));
    }, { passive: true });
  }

  function moveLbSegmentIndicator() {
    const ind = el("lbSegIndicator");
    if (!ind) return;
    const xPct = lbSortKey === "speed" ? "300%" : (lbSortKey === "accuracy" ? "200%" : (lbSortKey === "xp" ? "100%" : "0%"));
    getMotion().then((m) => {
      if (m && m.animate && m.spring) {
        m.animate(ind, { transform: `translateX(${xPct})` }, { type: "spring", stiffness: 460, damping: 32 });
      } else {
        ind.style.transform = `translateX(${xPct})`;
      }
    });
  }

  /* ---------- Expressive M3 & Motion.dev Class Leaderboard (Ranks Tab) ---------- */
  async function loadLeaderboard(force) {
    if (!force && lbRows.length && (Date.now() - lbLoadedAt) < TAB_CACHE_TTL_MS) {
      moveLbSegmentIndicator();
      renderLeaderboard();
      return;
    }
    const standing = el("lbStandingCard");
    const pod = el("lbPodiumGrid");
    const tbody = el("lbTableBody");
    const mList = el("lbMobileList");
    if (standing && !lbRows.length) {
      standing.className = "lb-standing-card show";
      standing.innerHTML = `<div class="lb-standing-top"><div class="lb-standing-left"><span class="m3-skel skel-circle"></span><div style="width:160px;"><div class="m3-skel skel-line" style="margin-bottom:6px;"></div><div class="m3-skel skel-line sm" style="width:70%;"></div></div></div><span class="m3-skel skel-bar" style="width:90px;"></span></div>`;
    }
    if (pod && !lbRows.length) {
      pod.innerHTML = [2, 1, 3].map((rk) =>
        `<div class="lb-pod-card rank-${rk}" aria-hidden="true"><span class="m3-skel skel-pill" style="width:48px;"></span><span class="m3-skel skel-circle"></span><div class="m3-skel skel-line" style="width:70%;"></div><div class="m3-skel skel-bar"></div></div>`
      ).join("");
    }
    if (tbody) tbody.innerHTML = skeletonTableRowsHtml(8, 4);
    if (mList) {
      mList.innerHTML = Array.from({ length: 4 }, () =>
        `<div class="lb-m-card" aria-hidden="true"><div class="lb-m-top"><div class="lb-student-cell"><span class="m3-skel skel-circle"></span><div style="width:140px;"><div class="m3-skel skel-line" style="margin-bottom:6px;"></div><div class="m3-skel skel-line sm" style="width:65%;"></div></div></div><span class="m3-skel skel-pill" style="width:62px;"></span></div><div class="lb-m-grid"><div class="m3-skel skel-line"></div><div class="m3-skel skel-line"></div></div></div>`
      ).join("");
    }
    try {
      const data = await apiPost({
        action: "getLeaderboard",
        rollNo: currentStudent ? currentStudent.rollNo : ""
      });
      lbRows = Array.isArray(data.rows) ? data.rows : [];
      if (data.minTimedQsForSpeedRank) lbMinTimedQs = Number(data.minTimedQsForSpeedRank) || 1;
      lbLoadedAt = Date.now();
      moveLbSegmentIndicator();
      renderLeaderboard();
    } catch (e) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="empty-state">${esc(e.message || "Could not load leaderboard.")}</td></tr>`;
      if (mList) mList.innerHTML = `<div class="empty-state">${esc(e.message || "Could not load leaderboard.")}</div>`;
    }
  }

  function barToneCls(pct) {
    return pct >= 75 ? "success" : (pct >= 60 ? "warning" : "error");
  }

  function fmtSignedMarks(v) {
    const n = Number(v) || 0;
    return n < 0 ? `−${fmtNum(Math.abs(n))}` : fmtNum(n);
  }

  function renderLeaderboard() {
    const mode = (lbSortKey === "xp" || lbSortKey === "accuracy" || lbSortKey === "speed") ? lbSortKey : "marks";
    const speedHint = el("lbSpeedHint");
    if (speedHint) {
      if (mode === "speed") {
        speedHint.style.display = "block";
        speedHint.textContent = `Timed CBT only (min ${lbMinTimedQs} timed Q${lbMinTimedQs === 1 ? "" : "s"} to qualify). Untimed students appear unranked below.`;
      } else {
        speedHint.style.display = "none";
      }
    }

    // Capture FLIP vertical offsets before re-rendering (desktop rows + mobile cards)
    const prevTops = {};
    document.querySelectorAll("#lbTableBody [data-student-id], #lbMobileList [data-student-id]").forEach((node) => {
      const key = `${node.tagName}:${node.dataset.studentId}`;
      prevTops[key] = node.getBoundingClientRect().top;
    });

    const withFlags = lbRows.map((r) => {
      const timedN = Number(r.timedQsCount) || 0;
      const avgS = Number(r.avgSecPerQ) || 0;
      const totAtt = Number(r.totalAttempts !== undefined ? r.totalAttempts : r.totalAttempted) || 0;
      const attCorr = Number(r.attemptsCorrect !== undefined ? r.attemptsCorrect : r.correct) || 0;
      const attInc = Number(r.attemptsIncorrect !== undefined ? r.attemptsIncorrect : r.incorrect) || 0;
      const avgAcc = Number(r.avgAccuracy !== undefined ? r.avgAccuracy : r.accuracy) || 0;
      const bCorr = Number(r.bankCorrect) || 0;
      const bInc = Number(r.bankIncorrect) || 0;
      const bTot = Number(r.totalBankQs || r.maxMarks) || 0;
      const errFix = Number(r.errorsCorrected) || 0;
      const totalXp = Number(r.totalXp) || 0;
      return Object.assign({}, r, {
        timedQsCount: timedN,
        avgSecPerQ: avgS,
        totalAttempts: totAtt,
        attemptsCorrect: attCorr,
        attemptsIncorrect: attInc,
        avgAccuracy: avgAcc,
        bankCorrect: bCorr,
        bankIncorrect: bInc,
        totalBankQs: bTot,
        errorsCorrected: errFix,
        totalXp,
        isSpeedEligible: r.isSpeedEligible !== undefined ? Boolean(r.isSpeedEligible) : (timedN >= lbMinTimedQs && avgS > 0),
        isAccuracyEligible: r.isAccuracyEligible !== undefined ? Boolean(r.isAccuracyEligible) : (totAtt > 0)
      });
    });

    let rankCounter = 0;
    const sorted = withFlags.slice().sort((a, b) => {
      if (mode === "xp") return (b.totalXp - a.totalXp) || (b.totalAttempts - a.totalAttempts) || (b.netMarks - a.netMarks);
      if (mode === "accuracy") {
        if (a.isAccuracyEligible !== b.isAccuracyEligible) return a.isAccuracyEligible ? -1 : 1;
        return (b.avgAccuracy - a.avgAccuracy) || (b.totalAttempts - a.totalAttempts) || (b.netMarks - a.netMarks);
      }
      if (mode === "speed") {
        if (a.isSpeedEligible !== b.isSpeedEligible) return a.isSpeedEligible ? -1 : 1;
        if (a.isSpeedEligible) return (a.avgSecPerQ - b.avgSecPerQ) || (b.avgAccuracy - a.avgAccuracy) || (b.timedQsCount - a.timedQsCount);
        return (b.netMarks - a.netMarks);
      }
      return (b.netMarks - a.netMarks) || (b.bankCorrect - a.bankCorrect) || (b.avgAccuracy - a.avgAccuracy) || (b.totalXp - a.totalXp);
    }).map((r) => {
      const eligible = mode === "speed" ? r.isSpeedEligible : (mode === "accuracy" ? r.isAccuracyEligible : true);
      const displayRank = eligible ? ++rankCounter : 0;
      return Object.assign({}, r, { displayRank, isRanked: eligible });
    });

    // 1. Personal Standing Hero Card
    const standing = el("lbStandingCard");
    if (standing) {
      const meIdx = sorted.findIndex((r) => r.isCurrentUser);
      if (meIdx >= 0) {
        const me = sorted[meIdx];
        const isUnranked = !me.isRanked;
        const isLeader = !isUnranked && me.displayRank === 1;
        const above = (!isLeader && !isUnranked) ? sorted[meIdx - 1] : me;
        const myVal = mode === "speed" ? me.avgSecPerQ : (mode === "accuracy" ? me.avgAccuracy : (mode === "xp" ? me.totalXp : me.netMarks));
        const aboveVal = mode === "speed" ? above.avgSecPerQ : (mode === "accuracy" ? above.avgAccuracy : (mode === "xp" ? above.totalXp : above.netMarks));
        const progressPct = isUnranked ? 0 : (isLeader ? 100 : (
          mode === "speed"
            ? (myVal > 0 ? Math.max(0, Math.min(100, (aboveVal / myVal) * 100)) : 0)
            : (aboveVal > 0 ? Math.max(0, Math.min(100, (myVal / aboveVal) * 100)) : 0)
        ));
        const gapText = isUnranked
          ? (mode === "speed" ? "Take a timed CBT to qualify" : "Attempt a question to rank")
          : isLeader
            ? (mode === "speed" ? "Fastest timed pace!" : (mode === "accuracy" ? "Highest accuracy!" : (mode === "xp" ? "Top XP earner!" : "Leading by marks!")))
            : (mode === "speed"
                ? `${fmtNum(Math.max(0, me.avgSecPerQ - above.avgSecPerQ))}s/Q behind #${above.displayRank}`
                : (mode === "accuracy"
                    ? `${fmtNum(Math.max(0, above.avgAccuracy - me.avgAccuracy))}% behind #${above.displayRank}`
                    : (mode === "xp"
                        ? `${fmtNum(Math.max(0, above.totalXp - me.totalXp))} XP behind #${above.displayRank}`
                        : `${fmtNum(Math.max(0, above.netMarks - me.netMarks))} marks behind #${above.displayRank}`)));
        const scoreDisp = isUnranked ? "Untimed" : (mode === "speed" ? `${fmtNum(myVal)}s/Q` : (mode === "accuracy" ? `${fmtNum(myVal)}%` : (mode === "xp" ? `${fmtNum(myVal)} XP` : fmtSignedMarks(myVal))));
        const scoreSub = mode === "speed"
          ? `${me.timedQsCount} timed Q${me.timedQsCount === 1 ? "" : "s"}`
          : (mode === "accuracy" ? `${me.attemptsCorrect}/${me.totalAttempts} right` : (mode === "xp" ? `Bank ${me.bankXp || 0} • Skill ${me.skillXp || 0}` : `${me.bankCorrect}/${me.totalBankQs} right`));

        standing.className = "lb-standing-card show" + (isLeader ? " is-leader" : "");
        standing.innerHTML = `
          <div class="lb-standing-top">
            <div class="lb-standing-left">
              <div class="lb-avatar md ${isLeader ? "gold" : ""}">${esc(getInitials(me.studentName))}</div>
              <div class="lb-standing-info">
                <div class="lb-standing-name-row">
                  <span class="lb-rank-pill">${isUnranked ? "Unranked" : "Rank #" + me.displayRank}</span>
                  <strong class="lb-standing-name">${esc(me.studentName)}</strong>
                </div>
                <div class="lb-standing-gap">${esc(gapText)}</div>
              </div>
            </div>
            <div class="lb-standing-score">
              <div class="headline-small tabular ${mode === "marks" && myVal < 0 ? "is-neg" : ""}" id="lbStandingVal">${esc(scoreDisp)}</div>
              <div class="label-small" style="opacity:0.82;">${esc(scoreSub)}</div>
            </div>
          </div>
          <div class="lb-standing-track" role="progressbar" aria-label="Progress toward next rank" aria-valuenow="${progressPct.toFixed(1)}" aria-valuemin="0" aria-valuemax="100">
            <div class="lb-standing-fill" data-bar-pct="${progressPct.toFixed(1)}"></div>
            <div class="lb-standing-inactive" aria-hidden="true"></div>
          </div>`;
      } else {
        standing.className = "lb-standing-card";
      }
    }

    // 2. Stepped Olympic M3 Podium (ONLY eligible ranked students)
    const CROWN_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/></svg>`;
    const pod = el("lbPodiumGrid");
    if (pod) {
      const top3 = sorted.filter((r) => r.isRanked).slice(0, 3);
      pod.innerHTML = top3.map((r) => {
        const avCls = r.displayRank === 1 ? "lg gold" : (r.displayRank === 2 ? "md silver" : "sm bronze");
        const badgeInner = r.displayRank === 1 ? `${CROWN_SVG}<span>#1</span>` : `#${r.displayRank}`;
        const valText = mode === "speed"
          ? `${fmtNum(r.avgSecPerQ)}s/Q`
          : (mode === "accuracy" ? `${fmtNum(r.avgAccuracy)}%` : (mode === "xp" ? `${fmtNum(r.totalXp)} XP` : fmtSignedMarks(r.netMarks)));
        const chip1 = mode === "xp" ? `${r.totalAttempts} att` : (mode === "accuracy" ? `${r.totalAttempts} att` : (mode === "speed" ? `${r.timedQsCount} Q${r.timedQsCount === 1 ? "" : "s"}` : `${fmtNum(r.totalXp)} XP`));
        const chip2 = mode === "accuracy" ? `${fmtSignedMarks(r.netMarks)} Marks` : `${fmtNum(r.avgAccuracy)}% Acc`;
        return `<div class="lb-pod-card rank-${r.displayRank}" data-pod-rank="${r.displayRank}" role="button" tabindex="0">
          ${r.isCurrentUser ? `<span class="lb-pod-you-badge">You</span>` : ""}
          <span class="lb-pod-badge">${badgeInner}</span>
          <div class="lb-avatar ${avCls}">${esc(getInitials(r.studentName))}</div>
          <div class="title-small lb-pod-name">${esc(r.studentName)}</div>
          <div class="label-small" style="opacity:0.75;">${esc(r.maskedId)}</div>
          <div class="lb-pod-score tabular ${mode === "marks" && r.netMarks < 0 ? "is-neg" : ""}">${esc(valText)}</div>
          <div class="lb-pod-metrics">
            <span class="lb-pod-chip">${esc(chip1)}</span>
            <span class="lb-pod-chip">${esc(chip2)}</span>
          </div>
        </div>`;
      }).join("");
      pod.querySelectorAll(".lb-pod-card").forEach((card) => {
        card.addEventListener("click", () => {
          window.PortalFX?.sfx?.podiumTap?.();
          window.PortalFX?.pop?.(card);
          if (card.dataset.podRank === "1") {
            const rc = card.getBoundingClientRect();
            window.PortalFX?.confetti?.({ count: 55, originX: rc.left + rc.width * 0.5, originY: rc.top + rc.height * 0.3 });
          }
        });
      });
    }

    // 3. Exact 8-Column Rankings Table (Rank, Student, Attempts, Errors Fixed, Net Marks, XP, Avg Accuracy, Avg Pace)
    const tbody = el("lbTableBody");
    if (tbody) {
      tbody.innerHTML = sorted.map((r) => {
        const paceText = r.timedQsCount > 0 && r.avgSecPerQ > 0
          ? `${fmtNum(r.avgSecPerQ)}s/Q (${r.timedQsCount}Q)`
          : "Untimed";
        const rankLbl = r.isRanked ? String(r.displayRank) : "—";
        const sid = esc(r.maskedId || r.studentName);
        return `<tr class="${r.isCurrentUser ? "lb-you-row" : ""}" data-lb-row data-student-id="${sid}">
          <td class="tabular"><strong>${rankLbl}</strong></td>
          <td>
            <strong>${esc(r.studentName)}</strong>${r.isCurrentUser ? `<span class="lb-you-tag">You</span>` : ""}
            <div class="label-small" style="opacity:0.75;">${esc(r.maskedId)}</div>
          </td>
          <td class="tabular">
            <strong>${fmtNum(r.totalAttempts)}</strong>
            <div class="label-small" style="opacity:0.75;"><span class="lb-rw-right">${r.attemptsCorrect}✓</span> / <span class="lb-rw-wrong">${r.attemptsIncorrect}✗</span></div>
          </td>
          <td class="tabular"><strong>${fmtNum(r.errorsCorrected)}</strong></td>
          <td class="tabular ${mode === "marks" ? "lb-col-active lb-pulse-cell" : ""}">
            <strong class="${r.netMarks < 0 ? "is-neg" : ""}">${fmtSignedMarks(r.netMarks)}</strong>
            <div class="label-small" style="opacity:0.78;">${r.bankCorrect} / ${r.totalBankQs} right &bull; ${r.bankIncorrect} wrong</div>
          </td>
          <td class="tabular ${mode === "xp" ? "lb-col-active lb-pulse-cell" : ""}"><strong>${fmtNum(r.totalXp)} XP</strong></td>
          <td class="tabular ${mode === "accuracy" ? "lb-col-active lb-pulse-cell" : ""}">${fmtNum(r.avgAccuracy)}%</td>
          <td class="tabular ${mode === "speed" ? "lb-col-active lb-pulse-cell" : ""}">${esc(paceText)}</td>
        </tr>`;
      }).join("") || `<tr><td colspan="8" class="empty-state">No active students ranked yet.</td></tr>`;
    }

    const mList = el("lbMobileList");
    if (mList) {
      mList.innerHTML = sorted.map((r) => {
        const paceText = r.timedQsCount > 0 && r.avgSecPerQ > 0
          ? `${fmtNum(r.avgSecPerQ)}s/Q (${r.timedQsCount}Q)`
          : "Untimed";
        const rankLbl = r.isRanked ? `#${r.displayRank}` : "— Unranked";
        const sid = esc(r.maskedId || r.studentName);
        return `<article class="lb-m-card ${r.isCurrentUser ? "is-you" : ""}" data-lb-row data-student-id="${sid}">
          <div class="lb-m-top">
            <div>
              <div class="title-small"><span class="tabular">${esc(rankLbl)}</span> &nbsp;${esc(r.studentName)}${r.isCurrentUser ? `<span class="lb-you-tag">You</span>` : ""}</div>
              <div class="label-small" style="opacity:0.75;">${esc(r.maskedId)} &bull; ${r.errorsCorrected} fixed</div>
            </div>
            <span class="tonal-pill primary tabular">${fmtNum(r.totalXp)} XP</span>
          </div>
          <div class="lb-m-grid">
            <div><span class="label-small" style="opacity:0.75;">Net Marks</span><div class="title-small tabular ${r.netMarks < 0 ? "is-neg" : ""}">${fmtSignedMarks(r.netMarks)}</div><div class="label-small" style="opacity:0.75;">${r.bankCorrect}/${r.totalBankQs} right &bull; ${r.bankIncorrect} wrong</div></div>
            <div><span class="label-small" style="opacity:0.75;">Attempts</span><div class="title-small tabular">${fmtNum(r.totalAttempts)}</div><div class="label-small" style="opacity:0.75;">${r.attemptsCorrect}✓ / ${r.attemptsIncorrect}✗</div></div>
            <div><span class="label-small" style="opacity:0.75;">Avg Accuracy</span><div class="title-small tabular">${fmtNum(r.avgAccuracy)}%</div></div>
            <div><span class="label-small" style="opacity:0.75;">Avg Pace</span><div class="title-small tabular">${esc(paceText)}</div></div>
          </div>
        </article>`;
      }).join("") || `<div class="empty-state">No active students ranked yet.</div>`;
    }

    // 4. FLIP Row/Card Reorder (Desktop Table + Mobile Cards) + Motion.dev Celebration
    const barNodes = document.querySelectorAll("#lbStandingCard [data-bar-pct]");
    if (prefersReducedMotion()) {
      barNodes.forEach((b) => { b.style.width = `${b.dataset.barPct}%`; });
      return;
    }

    if (standing && standing.classList.contains("show")) {
      window.PortalFX?.enter(standing, { y: 8, duration: 0.28 });
    }

    getMotion().then((m) => {
      if (m && m.animate) {
        document.querySelectorAll("#lbTableBody [data-student-id], #lbMobileList [data-student-id]").forEach((node) => {
          const key = `${node.tagName}:${node.dataset.studentId}`;
          if (prevTops[key] === undefined) return;
          const deltaY = prevTops[key] - node.getBoundingClientRect().top;
          if (Math.abs(deltaY) > 1) {
            m.animate(node, { transform: [`translateY(${deltaY}px)`, "translateY(0px)"] }, { type: "spring", stiffness: 380, damping: 30 })
              .finished.then(() => { node.style.transform = ""; }).catch(() => {});
          }
        });

        const p2 = pod?.querySelector(`[data-pod-rank="2"]`);
        const p3 = pod?.querySelector(`[data-pod-rank="3"]`);
        const p1 = pod?.querySelector(`[data-pod-rank="1"]`);
        if (p2) m.animate(p2, { opacity: [0, 1], transform: ["translateY(20px) scale(0.96)", "translateY(0px) scale(1)"] }, { duration: 0.4, delay: 0.06 }).finished.then(() => { p2.style.transform = ""; }).catch(() => {});
        if (p3) m.animate(p3, { opacity: [0, 1], transform: ["translateY(20px) scale(0.96)", "translateY(0px) scale(1)"] }, { duration: 0.4, delay: 0.13 }).finished.then(() => { p3.style.transform = ""; }).catch(() => {});
        if (p1) {
          m.animate(p1, { opacity: [0, 1], transform: ["translateY(24px) scale(0.93)", "translateY(0px) scale(1)"] }, { type: "spring", stiffness: 300, damping: 20, delay: 0.20 })
            .finished.then(() => { p1.style.transform = ""; }).catch(() => {});
          setTimeout(() => window.PortalFX?.burst?.(p1.querySelector(".lb-pod-badge") || p1, "correct"), 320);
        }

        const rows = document.querySelectorAll("#tab-ranks [data-lb-row]");
        if (rows.length && m.stagger) {
          m.animate(rows, { opacity: [0, 1], transform: ["translateY(10px)", "translateY(0px)"] }, { duration: 0.28, delay: m.stagger(0.035) })
            .finished.then(() => { rows.forEach((rNode) => { rNode.style.transform = ""; }); }).catch(() => {});
        }
        barNodes.forEach((b) => {
          m.animate(b, { width: ["0%", `${b.dataset.barPct}%`] }, { duration: 0.55 });
        });
      } else {
        barNodes.forEach((b) => {
          b.style.transition = "width 450ms cubic-bezier(0.2, 0, 0, 1)";
          requestAnimationFrame(() => { b.style.width = `${b.dataset.barPct}%`; });
        });
      }
    });
  }

  async function init() {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    currentStudent = readJson(STORAGE.student, null);
    pendingErrorBatch = readJson(STORAGE.errorBatch, []);
    if (!Array.isArray(pendingErrorBatch)) pendingErrorBatch = [];
    startHeroClock();
    updateProfileUI();
    bindEvents();
    renderPendingBanner();
    flushPendingQueue();
    if (pendingErrorBatch.length) flushErrorBatch(false);
    await loadInitPortal();
    window.StudyCoach?.load?.(false);
    window.PodcastLab?.refreshState?.();
  }

  // Expose clean integration bridge for modular labs (revision-lab.js & skill-lab.js)
  window.OSSSC_APP = {
    apiGet,
    apiPost,
    enqueue,
    getStudent: () => currentStudent,
    getCutoffPct: () => Number(runtimeCfg && runtimeCfg.TARGET_CUTOFF_PCT) || 75,
    switchTab,
    formatSolutionHtml,
    onSkillXpUpdated: (newSkillXp, earnedDelta) => {
      if (el("skillXpBadge") && newSkillXp !== undefined) el("skillXpBadge").textContent = `${fmtNum(newSkillXp)} Skill XP`;
      lbLoadedAt = 0; perfLoadedAt = 0;
      if (earnedDelta) showSnackbar(`+${fmtNum(earnedDelta)} Skill XP earned!`);
    },
    openSignIn: () => {
      const chip = el("studentProfileChip");
      if (chip) chip.click();
    }
  };

  window.addEventListener("scroll", () => {
    const scrolled = window.scrollY > 4;
    document.querySelectorAll(".screen.active .top-app-bar").forEach((bar) => {
      bar.classList.toggle("is-scrolled", scrolled);
    });
  }, { passive: true });
  init();
})();
