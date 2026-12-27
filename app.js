/* OSSSC MPHW(F) Unified Student Portal v3.0 — Zero chrome.* APIs */
(() => {
  const CFG = window.PORTAL_CONFIG || {};
  const WEB_APP_URL = String(CFG.WEB_APP_URL || "").trim();
  const DEFAULT_NEG = typeof CFG.DEFAULT_NEGATIVE_MARKING === "number" ? CFG.DEFAULT_NEGATIVE_MARKING : 0.25;
  const DEFAULT_MARKS = typeof CFG.DEFAULT_MARKS_PER_QUESTION === "number" ? CFG.DEFAULT_MARKS_PER_QUESTION : 1;
  const M = window.MotionUtils;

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

  // App State
  let portalSettings = {};
  let catalog = [];
  let activeHomeFilter = "all";
  let activeTab = "tests";
  let currentStudent = { name: "", id: "" };
  let qaBankItems = [];
  let vaultStatusFilter = "ALL";
  let studentDash = null;
  let lbMode = "xp";
  let lbRows = [];

  // CBT State
  let currentTestKey = "";
  let currentTestId = "";
  let currentCutoffMarks = null;
  let currentQuiz = null;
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

  // Error Lab Arena State
  let arenaQueue = [];
  let arenaIdx = 0;
  let arenaTries = 0;

  /* ---------- Helpers ---------- */
  function readJson(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (_) { return fb; } }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function removeKey(k) { try { localStorage.removeItem(k); } catch (_) {} }
  function esc(s) { const d = document.createElement("div"); d.textContent = String(s ?? ""); return d.innerHTML; }
  function cleanLine(s) { return String(s ?? "").replace(/\s+/g, " ").trim(); }
  function fmtNum(n) { const x = Number(n) || 0; return Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/\.?0+$/, ""); }
  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2,"0")}:${String(r).padStart(2,"0")}` : `${String(m).padStart(2,"0")}:${String(r).padStart(2,"0")}`;
  }
  function modeLabel(m) { return m === "full_mock" ? "Full Mock" : (m === "section_wise" ? "Section-Wise" : "Topic-Wise"); }
  function normalizeMode(raw, cnt) {
    const m = String(raw || "").toLowerCase();
    if (m.includes("full") || m === "mock") return "full_mock";
    if (m.includes("section")) return "section_wise";
    if (m.includes("topic")) return "topic_wise";
    return cnt >= 80 ? "full_mock" : "topic_wise";
  }
  function genUUID() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9));
  }

  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem(STORAGE.theme, isDark ? "1" : "0"); } catch (_) {}
    const html = isDark ? `${ICON_SUN}<span class="theme-label">Light</span>` : `${ICON_MOON}<span class="theme-label">Dark</span>`;
    ["homeThemeBtn", "preThemeBtn", "examThemeBtn", "resThemeBtn"].forEach((id) => { if (el(id)) el(id).innerHTML = html; });
  }
  function toggleTheme() { applyTheme(document.documentElement.getAttribute("data-theme") !== "dark"); }

  function showScreen(id) {
    document.body.classList.toggle("exam-active", id === "examScreen");
    ["homeScreen", "preExamScreen", "examScreen", "resultScreen"].forEach((sid) => {
      const node = el(sid);
      if (node) node.classList.toggle("active", sid === id);
    });
    if (M) M.animateViewEnter(el(id), id === "examScreen");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".v3-nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".v3-tab-pane").forEach((p) => p.classList.toggle("active", p.id === "tab-" + tab));
    if (M) M.animateViewEnter(el("tab-" + tab), false);
    if (tab === "vault") loadVault();
    if (tab === "analytics") loadAnalytics();
    if (tab === "gym") mountSkillGym();
    if (tab === "leaderboard") loadLeaderboard();
  }

  /* ---------- Offline Sync Queue (Preserved) ---------- */
  function getPendingQueue() { const q = readJson(STORAGE.pendingQueue, []); return Array.isArray(q) ? q : []; }
  function savePendingQueue(q) { writeJson(STORAGE.pendingQueue, q); renderPendingBanner(); }
  function enqueuePending(item) {
    const q = getPendingQueue();
    const id = item.attemptId || item.queueId;
    if (!q.some((x) => (x.attemptId || x.queueId) === id)) { q.push(item); savePendingQueue(q); }
  }
  function removePending(id) { savePendingQueue(getPendingQueue().filter((x) => (x.attemptId || x.queueId) !== id)); }

  function renderPendingBanner() {
    const q = getPendingQueue();
    const b = el("homePendingSyncBanner");
    if (q.length > 0 && WEB_APP_URL) {
      el("homePendingSyncText").textContent = `${q.length} offline item${q.length === 1 ? "" : "s"} waiting to sync.`;
      b.classList.add("show");
    } else {
      b.classList.remove("show");
    }
  }

  async function postToBackend(payload) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL not configured");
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

  async function retryPendingQueue() {
    if (!WEB_APP_URL || !navigator.onLine) return;
    const q = getPendingQueue();
    if (!q.length) return;
    for (const item of [...q]) {
      try {
        await postToBackend(item);
        removePending(item.attemptId || item.queueId);
      } catch (_) {}
    }
  }

  /* ---------- Profile & Greeting ---------- */
  function updateProfileUI() {
    const chip = el("studentProfileChip");
    if (currentStudent.id) {
      chip.textContent = `${currentStudent.id}`;
      el("heroPortalHeading").textContent = `Welcome, ${currentStudent.name || currentStudent.id}!`;
    } else {
      chip.textContent = "Sign In";
      el("heroPortalHeading").textContent = CFG.PORTAL_TITLE || "OSSSC MPHW(F) Portal";
    }
  }

  function updateGreetingExtras() {
    const now = new Date();
    el("liveDateTimeText").textContent = now.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
    const quotes = Array.isArray(window.DAILY_QUOTES) ? window.DAILY_QUOTES : [];
    if (quotes.length) el("dailyQuoteText").textContent = `"${quotes[now.getDate() % quotes.length]}"`;

    const notice = String(portalSettings.ANNOUNCEMENT || "").trim();
    const nBox = el("pinnedNoticeBox");
    if (notice) { nBox.textContent = "Notice: " + notice; nBox.style.display = "flex"; }
    else { nBox.style.display = "none"; }

    const exDate = portalSettings.EXAM_DATE ? new Date(portalSettings.EXAM_DATE) : null;
    const cd = el("examCountdownChip");
    if (exDate && !isNaN(exDate.getTime())) {
      const days = Math.ceil((exDate - now) / 86400000);
      cd.textContent = days > 0 ? `${days} days to Exam` : "Exam Day!";
      cd.style.display = "inline-flex";
    } else {
      cd.style.display = "none";
    }

    if (window.SpeedGym) {
      const qs = window.SpeedGym.getQuickStats();
      el("quickMathToday").textContent = String(qs.mathToday);
      el("quickWordsMastered").textContent = String(qs.engMastered);
    }
  }

  /* ---------- Bootstrap & V4 Test Studio ---------- */
  let studioCatalog = { totals: { total: 0, unattempted: 0, incorrect: 0 }, blueprint: { "ANM Syllabus Theory": 60, "Practical Skills": 25, "Arithmetic (HSC Standard)": 10, "English (HSC Standard)": 5 }, sections: [] };
  let studioMode = "content_wise";
  let studioSection = "ANM Syllabus Theory";
  let studioCount = 25;
  let studioPool = "unattempted_first";
  let studioDiff = "all";
  let activeRevDiff = "all";

  async function loadBootstrapAndCatalog() {
    if (WEB_APP_URL) {
      try {
        const res = await fetch(`${WEB_APP_URL}?action=bootstrap`, { redirect: "follow" });
        const data = await res.json();
        if (data && data.ok) {
          portalSettings = data.settings || {};
          if (data.blueprint) studioCatalog.blueprint = data.blueprint;
        }
      } catch (_) {}
    }
    updateGreetingExtras();
    await loadTestCatalogMeta();
  }

  async function loadTestCatalogMeta() {
    const badge = el("studioPoolBadge");
    if (!WEB_APP_URL) {
      if (badge) badge.textContent = "Backend URL missing";
      return;
    }
    if (badge) badge.textContent = "Syncing bank...";
    try {
      const u = `${WEB_APP_URL}?action=getTestCatalogMeta${currentStudent.id ? `&rollNo=${encodeURIComponent(currentStudent.id)}` : ""}`;
      const res = await fetch(u, { redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok) throw new Error((data && data.error) || "Load failed");
      studioCatalog = {
        totals: data.totals || { total: 0, unattempted: 0, incorrect: 0 },
        blueprint: data.blueprint || studioCatalog.blueprint,
        sections: Array.isArray(data.sections) ? data.sections : []
      };
      if (el("quickActiveTests")) el("quickActiveTests").textContent = String(studioCatalog.totals.total || 0);
      if (el("quickPendingErrors")) el("quickPendingErrors").textContent = String(studioCatalog.totals.incorrect || 0);
      if (badge) badge.textContent = `${studioCatalog.totals.total} Bank Qs • ${studioCatalog.totals.unattempted} Unattempted`;
      renderStudioSelectors();
      renderStudioSectionCards();
      renderStudioCountChips();
      updateStudioPreview();
    } catch (_) {
      if (badge) badge.textContent = "Could not load bank";
    }
  }

  function getAllStudioSubjects() {
    const list = [];
    (studioCatalog.sections || []).forEach((sec) => {
      (sec.subjects || []).forEach((sub) => list.push(Object.assign({ section: sec.section }, sub)));
    });
    return list;
  }

  function renderStudioSelectors() {
    const subs = getAllStudioSubjects();
    const optHtml = subs.map((s) => `<option value="${esc(s.subject)}">${esc(s.subject)} (${s.total} | ${s.unattempted} unseen)</option>`).join("");
    if (el("tsContentSubj")) {
      const prev = el("tsContentSubj").value;
      el("tsContentSubj").innerHTML = optHtml || `<option value="">No questions yet</option>`;
      if (prev && subs.some((s) => s.subject === prev)) el("tsContentSubj").value = prev;
      renderContentUnits();
    }
    if (el("tsSubjectSelect")) {
      const prev = el("tsSubjectSelect").value;
      el("tsSubjectSelect").innerHTML = optHtml || `<option value="">No questions yet</option>`;
      if (prev && subs.some((s) => s.subject === prev)) el("tsSubjectSelect").value = prev;
      renderSubjectUnits();
    }
  }

  function renderContentUnits() {
    const subjName = el("tsContentSubj")?.value || "";
    const sub = getAllStudioSubjects().find((s) => s.subject === subjName);
    const uSel = el("tsContentUnit");
    if (!uSel) return;
    const prev = uSel.value;
    const units = sub && Array.isArray(sub.units) ? sub.units : [];
    uSel.innerHTML = `<option value="">All Units (${sub ? sub.total : 0} | ${sub ? sub.unattempted : 0} unseen)</option>` +
      units.map((u) => `<option value="${esc(u.unit)}">${esc(u.unit)} (${u.total} | ${u.unattempted} unseen)</option>`).join("");
    if (prev && units.some((u) => u.unit === prev)) uSel.value = prev;
    renderContentTopics();
  }

  function renderContentTopics() {
    const subjName = el("tsContentSubj")?.value || "";
    const unitName = el("tsContentUnit")?.value || "";
    const sub = getAllStudioSubjects().find((s) => s.subject === subjName);
    const un = sub && unitName ? (sub.units || []).find((u) => u.unit === unitName) : null;
    const cSel = el("tsContentTopic");
    if (!cSel) return;
    const contents = un && Array.isArray(un.contents) ? un.contents : [];
    cSel.innerHTML = `<option value="">All Contents</option>` +
      contents.map((c) => `<option value="${esc(c.content)}">${esc(c.content)} (${c.total} | ${c.unattempted} unseen)</option>`).join("");
  }

  function renderSubjectUnits() {
    const subjName = el("tsSubjectSelect")?.value || "";
    const sub = getAllStudioSubjects().find((s) => s.subject === subjName);
    const uSel = el("tsSubjectUnit");
    if (!uSel) return;
    const units = sub && Array.isArray(sub.units) ? sub.units : [];
    uSel.innerHTML = `<option value="">All Units (${sub ? sub.total : 0} | ${sub ? sub.unattempted : 0} unseen)</option>` +
      units.map((u) => `<option value="${esc(u.unit)}">${esc(u.unit)} (${u.total} | ${u.unattempted} unseen)</option>`).join("");
  }

  function renderStudioSectionCards() {
    const wrap = el("tsSectionCards");
    if (!wrap) return;
    const bp = studioCatalog.blueprint || {};
    const ordered = ["ANM Syllabus Theory", "Practical Skills", "Arithmetic (HSC Standard)", "English (HSC Standard)"];
    wrap.innerHTML = ordered.map((secName) => {
      const found = (studioCatalog.sections || []).find((s) => s.section === secName) || { total: 0, unattempted: 0 };
      const defCnt = bp[secName] || 25;
      return `<button type="button" class="studio-sec-card ${studioSection === secName ? "active" : ""}" data-ts-sec="${esc(secName)}">
        <div class="studio-sec-title">${esc(secName)}</div>
        <div class="studio-sec-meta">Official: ${defCnt} Qs &bull; ${found.total} in bank &bull; ${found.unattempted} unseen</div>
      </button>`;
    }).join("");
    wrap.querySelectorAll("[data-ts-sec]").forEach((btn) => btn.addEventListener("click", () => {
      studioSection = btn.dataset.tsSec;
      studioCount = (studioCatalog.blueprint && studioCatalog.blueprint[studioSection]) || 25;
      renderStudioSectionCards();
      renderStudioCountChips();
      updateStudioPreview();
    }));
  }

  function renderStudioCountChips() {
    const wrap = el("tsCountChips");
    if (!wrap) return;
    const opts =
      studioMode === "content_wise" ? [["10", "10 Qs"], ["15", "15 Qs"], ["25", "25 Qs"], ["50", "50 Qs"], ["all", "All Available"]] :
      studioMode === "subject_wise" ? [["10", "10 Qs"], ["25", "25 Qs"], ["50", "50 Qs"], ["75", "75 Qs"], ["100", "100 Qs"]] :
      studioMode === "section_wise" ? [["10", "10 Qs"], ["25", "25 Qs"], ["50", "50 Qs"], ["60", "60 Qs"], ["100", "100 Qs"]] :
      [["100", "100 Qs (Full)"], ["50", "50 Qs (Half)"], ["25", "25 Qs (Mini)"]];
    wrap.innerHTML = opts.map(([val, lbl]) =>
      `<button type="button" class="filter-pill ${String(studioCount) === val ? "active" : ""}" data-ts-cnt="${val}">${lbl}</button>`
    ).join("");
    wrap.querySelectorAll("[data-ts-cnt]").forEach((btn) => btn.addEventListener("click", () => {
      studioCount = btn.dataset.tsCnt === "all" ? "all" : (parseInt(btn.dataset.tsCnt, 10) || 25);
      if (studioMode === "full_mock" && studioCount !== "all" && el("tsMockCustomCount")) {
        el("tsMockCustomCount").value = String(studioCount);
      }
      renderStudioCountChips();
      updateStudioPreview();
    }));
  }

  function updateStudioPreview() {
    const pill = el("tsLivePreviewPill");
    if (!pill) return;
    if (studioCount === "all") {
      pill.textContent = "All Available • 60s per Q";
    } else {
      const n = Number(studioCount) || 25;
      pill.textContent = `${n} Qs • ${n} min (60s/Q)`;
    }
    if (studioMode === "full_mock" && el("tsMockBlueprintPills")) {
      const total = Math.max(10, Math.min(100, Number(studioCount) || 100));
      const a = Math.round(total * 0.60);
      const p = Math.round(total * 0.25);
      const m = Math.round(total * 0.10);
      const e = Math.max(0, total - a - p - m);
      el("tsMockBlueprintPills").innerHTML = `
        <span class="bp-pill sky">${a} ANM Theory (60%)</span>
        <span class="bp-pill mint">${p} Practical (25%)</span>
        <span class="bp-pill peach">${m} Arithmetic (10%)</span>
        <span class="bp-pill lavender">${e} English (5%)</span>`;
    }
  }

  function switchStudioMode(mode) {
    studioMode = mode;
    document.querySelectorAll("[data-studio-mode]").forEach((b) => b.classList.toggle("active", b.dataset.studioMode === mode));
    if (el("studioPanelContent")) el("studioPanelContent").classList.toggle("active", mode === "content_wise");
    if (el("studioPanelSubject")) el("studioPanelSubject").classList.toggle("active", mode === "subject_wise");
    if (el("studioPanelSection")) el("studioPanelSection").classList.toggle("active", mode === "section_wise");
    if (el("studioPanelMock")) el("studioPanelMock").classList.toggle("active", mode === "full_mock");
    if (mode === "full_mock") studioCount = Math.max(10, Math.min(100, parseInt(el("tsMockCustomCount")?.value || "100", 10) || 100));
    else if (mode === "section_wise") studioCount = (studioCatalog.blueprint && studioCatalog.blueprint[studioSection]) || 60;
    else studioCount = 25;
    renderStudioCountChips();
    updateStudioPreview();
  }

  async function launchDynamicCBT() {
    const msg = el("tsStatusMsg");
    const showMsg = (txt, kind) => {
      if (!msg) return;
      msg.className = "status-msg show " + (kind || "info");
      msg.textContent = txt;
    };
    if (!currentStudent.id) {
      showMsg("Please sign in with your Roll No first to start a timed CBT.", "warn");
      el("studentProfileChip")?.click();
      return;
    }
    const btn = el("tsLaunchBtn");
    const oldHtml = btn ? btn.innerHTML : "Launch Timed CBT Test";
    const qs = new URLSearchParams({
      action: "generateDynamicTest",
      rollNo: currentStudent.id,
      mode: studioMode,
      pool: studioPool,
      difficulty: studioDiff,
      count: String(studioCount),
      shuffle: el("tsShuffleChk")?.checked ? "1" : "0"
    });
    if (studioMode === "content_wise") {
      if (el("tsContentSubj")?.value) qs.set("subject", el("tsContentSubj").value);
      if (el("tsContentUnit")?.value) qs.set("unit", el("tsContentUnit").value);
      if (el("tsContentTopic")?.value) qs.set("content", el("tsContentTopic").value);
    } else if (studioMode === "subject_wise") {
      if (el("tsSubjectSelect")?.value) qs.set("subject", el("tsSubjectSelect").value);
      if (el("tsSubjectUnit")?.value) qs.set("unit", el("tsSubjectUnit").value);
    } else if (studioMode === "section_wise") {
      qs.set("section", studioSection);
    }

    if (btn) { btn.disabled = true; btn.innerHTML = `<span class="btn-spinner"></span><span>Generating CBT...</span>`; }
    showMsg("Building your timed CBT test from V4 question bank...", "info");
    try {
      const res = await fetch(`${WEB_APP_URL}?${qs.toString()}`, { redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok || !data.quiz) {
        showMsg((data && data.error) || "No questions match this selection.", "warn");
        return;
      }
      if (msg) msg.className = "status-msg";
      currentTestKey = `dyn:${data.quiz.testId}`;
      currentTestId = data.quiz.testId;
      currentCutoffMarks = null;
      currentQuiz = normalizeQuiz(data.quiz);
      renderPreExam();
    } catch (_) {
      showMsg("Could not generate test right now. Check your connection.", "err");
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
    }
  }

  function renderTestsGrid() {
    renderStudioSelectors();
    renderStudioSectionCards();
    renderStudioCountChips();
    updateStudioPreview();
  }

  /* ---------- Q/A Vault & Error Lab (FAST Server-Side Pagination & Filtering) ---------- */
  let vaultTotalFiltered = 0;
  let vaultCounts = { all: 0, correct: 0, incorrect: 0, errorCorrected: 0 };
  let vaultSubjects = [];
  let vaultSearchDebounce = null;

  async function loadVault(pageOverride) {
    if (!currentStudent.id || !WEB_APP_URL) {
      el("vaultList").innerHTML = `<div class="empty-state">Sign in with your Roll No to view your synced Q/A Vault &amp; Error Lab.</div>`;
      return;
    }
    if (pageOverride) vaultPage = pageOverride;
    const subj = el("vaultSubjectFilter")?.value || "";
    const diff = el("vaultDiffFilter")?.value || "all";
    const q = el("vaultSearchInput")?.value.trim() || "";
    el("vaultList").innerHTML = `<div class="empty-state">Loading page ${vaultPage}...</div>`;
    try {
      const u = `${WEB_APP_URL}?action=getQABank&rollNo=${encodeURIComponent(currentStudent.id)}&status=${encodeURIComponent(vaultStatusFilter)}&subject=${encodeURIComponent(subj)}&difficulty=${encodeURIComponent(diff)}&search=${encodeURIComponent(q)}&page=${vaultPage}&pageSize=${VAULT_PAGE_SIZE}`;
      const res = await fetch(u, { redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok) throw new Error((data && data.error) || "Load failed");
      qaBankItems = Array.isArray(data.items) ? data.items : [];
      vaultTotalFiltered = Number(data.totalFiltered) || qaBankItems.length;
      if (data.counts) vaultCounts = data.counts;
      if (Array.isArray(data.subjects)) vaultSubjects = data.subjects;
      populateVaultFilters();
      renderVault();
    } catch (_) {
      el("vaultList").innerHTML = `<div class="empty-state">Could not load Q/A Vault. Check connection.</div>`;
    }
  }

  function populateVaultFilters() {
    const sel = el("vaultSubjectFilter");
    if (!sel) return;
    const cur = sel.value;
    const subjects = vaultSubjects.length ? vaultSubjects : Array.from(new Set(qaBankItems.map((i) => i.subject).filter(Boolean))).sort();
    sel.innerHTML = `<option value="">All Subjects</option>` + subjects.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    sel.value = cur;
  }

  function renderVault() {
    el("vCntAll").textContent = String(vaultCounts.all || 0);
    el("vCntCorrect").textContent = String(vaultCounts.correct || 0);
    el("vCntIncorrect").textContent = String(vaultCounts.incorrect || 0);
    el("vCntFixed").textContent = String(vaultCounts.errorCorrected || 0);
    el("quickPendingErrors").textContent = String(vaultCounts.incorrect || 0);

    const wrap = el("vaultList");
    const pagBar = el("vaultPaginationBar");
    if (!qaBankItems.length) {
      wrap.innerHTML = `<div class="empty-state">No questions match these filters.</div>`;
      if (pagBar) pagBar.style.display = "none";
      return;
    }

    const totalPages = Math.max(1, Math.ceil(vaultTotalFiltered / VAULT_PAGE_SIZE));
    const startIdx = (vaultPage - 1) * VAULT_PAGE_SIZE;
    const endIdx = Math.min(vaultTotalFiltered, startIdx + qaBankItems.length);

    wrap.innerHTML = qaBankItems.map((it) => {
      const cls = it.status === "CORRECT" ? "rs-correct" : (it.status === "ERROR_CORRECTED" ? "rs-correct" : (it.status === "INCORRECT" ? "rs-wrong" : "rs-skipped"));
      const solHtml = it.solution
        ? `<div class="solution-box"><h4>Solution</h4><p style="font-size:13.5px; white-space:pre-line;">${esc(it.solution)}</p></div>`
        : `<div class="solution-box" style="background:var(--pastel-peach-bg); border-color:var(--pastel-peach-border);"><span style="font-size:12.5px; font-weight:700; color:var(--md-sys-color-on-warning-container);">Solution updating soon</span></div>`;
      return `
        <article class="review-card">
          <div class="q-header">
            <div class="q-header-left">
              <span class="review-status-pill ${cls}">${esc(it.status.replace("_", " "))}</span>
              <span class="marks-tag">${esc(it.timeTaken || "Untimed")}</span>
            </div>
            <span style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant);">${esc(it.subject)} &bull; ${esc(it.chapter)}</span>
          </div>
          <div class="q-text" style="font-size:14.5px; margin-bottom:8px;">${esc(it.question)}</div>
          <p style="font-size:12.5px; color:var(--md-sys-color-on-surface-variant);">Your Answer: <strong>${esc(it.studentAnswer || "Skipped")}</strong> &nbsp;|&nbsp; Correct: <strong style="color:var(--md-sys-color-success);">${esc(it.correctAnswer)}</strong></p>
          ${solHtml}
        </article>`;
    }).join("");

    if (pagBar) {
      pagBar.style.display = "flex";
      pagBar.innerHTML = `
        <span>Showing ${startIdx + 1}–${endIdx} of ${vaultTotalFiltered}</span>
        <div class="btn-row" style="gap:6px;">
          <button type="button" class="btn btn-surface btn-sm" id="vPrevPageBtn" ${vaultPage <= 1 ? "disabled" : ""}>&larr; Prev</button>
          <span style="padding:0 6px;">Page ${vaultPage}/${totalPages}</span>
          <button type="button" class="btn btn-surface btn-sm" id="vNextPageBtn" ${vaultPage >= totalPages ? "disabled" : ""}>Next &rarr;</button>
          ${endIdx < vaultTotalFiltered ? `<button type="button" class="btn btn-tonal btn-sm" id="vLoadMoreBtn">Load More (+50)</button>` : ""}
        </div>`;
      el("vPrevPageBtn")?.addEventListener("click", () => { loadVault(Math.max(1, vaultPage - 1)); el("tab-vault").scrollIntoView({ behavior: "smooth" }); });
      el("vNextPageBtn")?.addEventListener("click", () => { loadVault(Math.min(totalPages, vaultPage + 1)); el("tab-vault").scrollIntoView({ behavior: "smooth" }); });
      el("vLoadMoreBtn")?.addEventListener("click", () => { loadVault(Math.min(totalPages, vaultPage + 1)); });
    }
  }

  function parseOptionsString(raw) {
    if (!raw && raw !== 0) return [];
    return String(raw)
      .split(/\s*\|\s*/)
      .map((s) => s.replace(/^[A-D]\)\s*/i, "").trim())
      .filter((s) => s !== "")
      .slice(0, 4);
  }

  async function openErrorArena() {
    if (!currentStudent.id || !WEB_APP_URL) { alert("Sign in with your Roll No first!"); return; }
    const subj = el("vaultSubjectFilter")?.value || "";
    const q = el("vaultSearchInput")?.value.trim() || "";
    const btn = el("launchErrorArenaBtn");
    const oldTxt = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Loading Errors..."; }
    try {
      const u = `${WEB_APP_URL}?action=getQABank&rollNo=${encodeURIComponent(currentStudent.id)}&mode=arena&subject=${encodeURIComponent(subj)}&search=${encodeURIComponent(q)}&page=1&pageSize=500`;
      const res = await fetch(u, { redirect: "follow" });
      const data = await res.json();
      const pool = (data && data.ok && Array.isArray(data.items)) ? data.items : [];
      if (!pool.length) { alert("No incorrect questions in the current filter to reattempt!"); return; }
      arenaQueue = pool;
      arenaIdx = 0;
      arenaStateMap = {};
      el("arenaModal").classList.add("show");
      renderArenaItem();
    } catch (_) {
      alert("Could not load Error Lab right now. Please check your connection.");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = oldTxt || "Reattempt Incorrect (Untimed)"; }
    }
  }

  function setArenaSyncChip(text, isOk) {
    const chip = el("arenaSyncChip");
    if (!chip) return;
    if (!text) { chip.style.display = "none"; return; }
    chip.style.display = "inline-flex";
    chip.className = "arena-sync-chip" + (isOk ? " ok" : "");
    chip.textContent = text;
  }

  function renderArenaItem() {
    const item = arenaQueue[arenaIdx];
    if (!item) return;
    const saved = arenaStateMap[item.rowKey] || { tries: 0, wrongIdxs: [], resolved: false, failed: false, chosenIdx: -1 };
    arenaTries = saved.tries;

    el("arenaProgressBadge").textContent = `Error Lab ${arenaIdx + 1} / ${arenaQueue.length}`;
    if (el("arenaJumpInput")) {
      el("arenaJumpInput").value = String(arenaIdx + 1);
      el("arenaJumpInput").max = String(arenaQueue.length);
    }
    if (el("arenaJumpTotal")) el("arenaJumpTotal").textContent = `/ ${arenaQueue.length}`;
    if (el("arenaPrevBtn")) el("arenaPrevBtn").disabled = arenaIdx <= 0;
    if (el("arenaNextBtn")) {
      el("arenaNextBtn").textContent = arenaIdx + 1 < arenaQueue.length ? "Skip / Next →" : "Finish Lab";
      el("arenaNextBtn").style.display = "inline-flex";
    }
    setArenaSyncChip("", false);

    el("arenaMetaLine").textContent = `${item.subject} • ${item.chapter}`;
    el("arenaQuestion").textContent = item.question;
    const fb = el("arenaFeedback");
    const sol = el("arenaSolutionBox");
    fb.className = "status-msg";
    sol.style.display = "none";

    const opts = parseOptionsString(item.options);
    const wrap = el("arenaOptions");
    wrap.innerHTML = opts.map((o, i) => `
      <button type="button" class="opt-card" data-aopt="${i}">
        <span class="opt-badge">${LETTERS[i]}</span>
        <span class="opt-text">${esc(o)}</span>
      </button>
    `).join("");

    // Restore prior session state when navigating Prev/Next
    if (saved.wrongIdxs.length) {
      saved.wrongIdxs.forEach((wi) => {
        const b = wrap.querySelector(`[data-aopt="${wi}"]`);
        if (b) { b.classList.add("is-wrong"); b.disabled = true; }
      });
    }
    if (saved.resolved) {
      const b = wrap.querySelector(`[data-aopt="${saved.chosenIdx}"]`);
      if (b) b.classList.add("is-correct");
      wrap.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      fb.className = "status-msg show ok";
      fb.textContent = "Error Conquered! Added to Errors Fixed.";
      revealArenaSolution(item);
      return;
    }
    if (saved.failed) {
      wrap.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      fb.className = "status-msg show err";
      fb.textContent = `Correct Answer: ${item.correctAnswer}`;
      revealArenaSolution(item);
      return;
    }

    const corrNorm = cleanLine(item.correctAnswer).replace(/^[A-D]\)\s*/i, "").toLowerCase();
    const corrLetter = (String(item.correctAnswer).match(/^([A-D])\)/i) || [])[1]?.toUpperCase();

    wrap.querySelectorAll("[data-aopt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.aopt);
        const isCorrect = (corrLetter && LETTERS[idx] === corrLetter) || (opts[idx] !== undefined && opts[idx].toLowerCase() === corrNorm);
        arenaTries++;
        saved.tries = arenaTries;
        arenaStateMap[item.rowKey] = saved;

        if (isCorrect) {
          saved.resolved = true;
          saved.chosenIdx = idx;
          btn.classList.add("is-correct");
          if (M) M.animateCelebrate(btn);
          wrap.querySelectorAll("button").forEach((b) => { b.disabled = true; });
          fb.className = "status-msg show ok";
          fb.textContent = "Error Conquered! +1 Error Fixed.";
          item.status = "ERROR_CORRECTED";
          item.reattempt = "Corrected";
          revealArenaSolution(item);
          // Optimistic background sync (0ms UI delay!)
          setArenaSyncChip("Saving...", false);
          postToBackend({ action: "recordQAReattempt", studentId: currentStudent.id, sheetName: item.sheetName, qId: item.qId, rowKey: item.rowKey, isCorrect: true })
            .then(() => setArenaSyncChip("Saved ✓", true))
            .catch(() => {
              enqueuePending({ queueId: "re_" + item.rowKey, action: "recordQAReattempt", studentId: currentStudent.id, sheetName: item.sheetName, qId: item.qId, rowKey: item.rowKey, isCorrect: true });
              setArenaSyncChip("Queued", false);
            });
        } else if (arenaTries < 2) {
          if (!saved.wrongIdxs.includes(idx)) saved.wrongIdxs.push(idx);
          btn.classList.add("is-wrong");
          btn.disabled = true;
          if (M) M.animateShake(btn);
          fb.className = "status-msg show warn";
          fb.textContent = "Not quite — try one more time!";
        } else {
          if (!saved.wrongIdxs.includes(idx)) saved.wrongIdxs.push(idx);
          saved.failed = true;
          btn.classList.add("is-wrong");
          wrap.querySelectorAll("button").forEach((b) => { b.disabled = true; });
          fb.className = "status-msg show err";
          fb.textContent = `Correct Answer: ${item.correctAnswer}`;
          revealArenaSolution(item);
          setArenaSyncChip("Saving...", false);
          postToBackend({ action: "recordQAReattempt", studentId: currentStudent.id, sheetName: item.sheetName, qId: item.qId, rowKey: item.rowKey, isCorrect: false })
            .then(() => setArenaSyncChip("Saved ✓", true))
            .catch(() => setArenaSyncChip("Queued", false));
        }
      });
    });
  }

  function revealArenaSolution(item) {
    const sol = el("arenaSolutionBox");
    sol.innerHTML = `<h4>Solution</h4><p style="font-size:13.5px; white-space:pre-line;">${esc(item.solution || "Solution updating soon.")}</p>`;
    sol.style.display = "block";
    if (el("arenaNextBtn")) {
      el("arenaNextBtn").textContent = arenaIdx + 1 < arenaQueue.length ? "Next Error →" : "Finish Lab";
      el("arenaNextBtn").style.display = "inline-flex";
    }
  }

  /* ---------- Analytics & Syllabus ---------- */
  async function loadAnalytics() {
    if (!currentStudent.id || !WEB_APP_URL) return;
    try {
      const res = await fetch(`${WEB_APP_URL}?action=getStudentDashboard&rollNo=${encodeURIComponent(currentStudent.id)}`, { redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok) return;
      studentDash = data;
      const s = data.summary;
      const totalScore = s.totalScore !== undefined ? s.totalScore : (s.totalXp || 0);
      if (el("xpLevelBadgeText")) el("xpLevelBadgeText").textContent = `Total Score: ${fmtNum(totalScore)} pts`;
      else if (el("xpLevelBadge")) el("xpLevelBadge").textContent = `Total Score: ${fmtNum(totalScore)} pts`;
      el("anTotalXp").textContent = fmtNum(totalScore);
      if (el("anAttempted")) el("anAttempted").textContent = String(s.totalAttempted || 0);
      el("anCorrect").textContent = String(s.correct);
      el("anIncorrect").textContent = String(s.incorrect);
      el("anFixed").textContent = String(s.errorCorrected);
      el("anAccuracy").textContent = `${fmtNum(s.accuracy)}%`;
      el("quickPendingErrors").textContent = String(s.incorrect);

      // Subject strength bars
      const subjMap = {};
      (data.syllabus || []).forEach((row) => {
        if (!subjMap[row.subject]) subjMap[row.subject] = { a: 0, c: 0 };
        subjMap[row.subject].a += row.attempted;
        subjMap[row.subject].c += (row.correct + row.errorCorrected);
      });
      const bWrap = el("subjectBarsWrap");
      const entries = Object.entries(subjMap);
      bWrap.innerHTML = entries.length ? entries.map(([subj, v]) => {
        const acc = v.a > 0 ? Math.round((v.c / v.a) * 100) : 0;
        const color = v.a === 0 ? "var(--pastel-mist-bar)" : (acc >= 75 ? "var(--pastel-mint-bar)" : (acc >= 50 ? "var(--pastel-peach-bar)" : "var(--pastel-rose-bar)"));
        return `<div class="v3-bar-row">
          <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:600;"><span>${esc(subj)}</span><span>${acc}% (${v.a} Qs)</span></div>
          <div class="sg-progress-track"><div class="sg-progress-fill" style="width:${acc}%; background:${color};"></div></div>
        </div>`;
      }).join("") : `<div class="empty-state">Complete tests to unlock your subject-wise strength chart.</div>`;

      // Syllabus table
      const tb = el("studentSyllabusTbody");
      tb.innerHTML = (data.syllabus || []).map((r) => `
        <tr>
          <td><strong>${esc(r.subject)}</strong></td>
          <td>${esc(r.chapter)}</td>
          <td>${esc(r.content)}</td>
          <td>${r.attempted}</td>
          <td style="font-weight:700;">${r.attempted ? r.accuracy + "%" : "—"}</td>
        </tr>`).join("") || `<tr><td colspan="5">No syllabus activity yet.</td></tr>`;
    } catch (_) {}
  }

  /* ---------- Skill Gym ---------- */
  function mountSkillGym() {
    if (!window.SpeedGym) return;
    window.SpeedGym.mount(el("speedGymMount"), {
      getStudent: () => currentStudent,
      onSyncLog: async (log) => {
        if (!currentStudent.id || !WEB_APP_URL) return { ok: false };
        const payload = Object.assign({ action: "syncSkillGymLog", studentId: currentStudent.id, studentName: currentStudent.name || currentStudent.id, queueId: "sg-" + Date.now() }, log);
        try {
          const res = await postToBackend(payload);
          updateGreetingExtras();
          return res;
        } catch (_) {
          enqueuePending(payload);
          return { ok: false, queued: true };
        }
      }
    });
  }

  /* ---------- Single Unified Leaderboard ---------- */
  function getInitials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  function animateCountUp(node, targetVal, dur = 650) {
    if (!node) return;
    const end = Number(targetVal) || 0;
    const startTime = performance.now();
    function step(now) {
      const p = Math.min(1, (now - startTime) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      node.textContent = fmtNum(end * eased);
      if (p < 1) requestAnimationFrame(step);
      else node.textContent = fmtNum(end);
    }
    requestAnimationFrame(step);
  }
  async function loadLeaderboard() {
    if (!WEB_APP_URL) return;
    try {
      const u = `${WEB_APP_URL}?action=getLeaderboard${currentStudent.id ? `&rollNo=${encodeURIComponent(currentStudent.id)}` : ""}`;
      const res = await fetch(u, { redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok) return;
      lbRows = (data.rows || []).map((r) => Object.assign({}, r, {
        totalScore: r.totalScore !== undefined ? r.totalScore : (r.totalXp || 0),
        maskedId: r.maskedId || "••••",
        isCurrentUser: Boolean(r.isCurrentUser)
      }));
      renderLeaderboard();
    } catch (_) {}
  }

  function renderLeaderboard() {
    const q = el("lbSearchInput").value.trim().toLowerCase();
    // Security: filter STRICTLY by studentName so Roll Numbers can never be brute-forced
    const filtered = lbRows.filter((r) => !q || String(r.studentName || "").toLowerCase().includes(q));

    // Your Standing Spotlight Banner
    const standing = el("lbStandingBanner");
    if (standing) {
      const myIdx = lbRows.findIndex((r) => r.isCurrentUser);
      if (myIdx >= 0) {
        const me = lbRows[myIdx];
        const diffNote = myIdx === 0
          ? "Leading the batch!"
          : `${fmtNum(Math.max(0, lbRows[myIdx - 1].totalScore - me.totalScore))} pts behind #${myIdx}`;
        standing.innerHTML = `
          <div><span class="lb-standing-rank">#${me.rank}</span> &nbsp;<strong>${esc(me.studentName)}</strong> &bull; ${esc(diffNote)}</div>
          <div style="font-size:13px; font-weight:700;">${fmtNum(me.totalScore)} pts &bull; ${fmtNum(me.accuracy)}% Acc</div>`;
        standing.classList.add("show");
      } else {
        standing.classList.remove("show");
      }
    }

    const CROWN_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/></svg>`;
    const MEDAL_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`;

    const top3 = filtered.slice(0, 3);
    const podWrap = el("lbPodium");
    podWrap.innerHTML = top3.map((r, i) => `
      <div class="lb-pod-card pod-${i + 1}">
        <span class="lb-crown-badge">${i === 0 ? CROWN_SVG : MEDAL_SVG}</span>
        <div class="lb-avatar">${esc(getInitials(r.studentName))}</div>
        <strong style="font-size:14.5px;">${esc(r.studentName)}</strong>
        <span class="source-tag">${esc(r.maskedId)}</span>
        <div class="lb-pod-score" data-countup="${r.totalScore}">0</div>
        <span style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant); font-weight:600;">${fmtNum(r.accuracy)}% Acc &bull; ${r.totalAttempted || 0} Qs</span>
      </div>`).join("");
    podWrap.querySelectorAll("[data-countup]").forEach((node) => animateCountUp(node, node.dataset.countup));
    if (M) M.animateStagger(podWrap.children, 0.06);

    el("lbTableBody").innerHTML = filtered.map((r) => {
      const isMe = Boolean(r.isCurrentUser);
      return `
        <tr class="${isMe ? "lb-you-row" : ""}">
          <td><strong>#${r.rank}</strong></td>
          <td>
            <div class="lb-student-cell">
              <span class="lb-avatar sm">${esc(getInitials(r.studentName))}</span>
              <div><strong>${esc(r.studentName)}</strong>${isMe ? ` <span class="you-badge">YOU</span>` : ""}<div style="font-size:11px; color:var(--md-sys-color-on-surface-variant);">${esc(r.maskedId)}</div></div>
            </div>
          </td>
          <td><span class="lb-score-pill">${fmtNum(r.totalScore)}</span></td>
          <td>${r.totalAttempted || 0}</td>
          <td><span style="color:var(--md-sys-color-success);font-weight:700;">${r.correct || 0}</span> / <span style="color:var(--md-sys-color-error);font-weight:700;">${r.incorrect || 0}</span></td>
          <td class="lb-acc-cell"><strong>${fmtNum(r.accuracy)}%</strong><div class="lb-acc-track"><div class="lb-acc-fill" style="width:${Math.min(100, r.accuracy || 0)}%;"></div></div></td>
          <td>${r.errorCorrected || 0}</td>
        </tr>`;
    }).join("") || `<tr><td colspan="7">No rankings yet.</td></tr>`;
  }

  /* ---------- CBT Quiz Engine (60s/Q Default) ---------- */
  function resolveCorrectIndex(q, len) {
    if (typeof q.correctOption === "number" && q.correctOption >= 1 && q.correctOption <= len) return q.correctOption - 1;
    if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < len) return q.correctIndex;
    const s = String(q.correctAnswer || q.correctOption || "").trim().toUpperCase();
    if ({ A: 0, B: 1, C: 2, D: 3 }[s] !== undefined) return { A: 0, B: 1, C: 2, D: 3 }[s];
    const n = parseInt(s, 10);
    return (!isNaN(n) && n >= 1 && n <= len) ? n - 1 : 0;
  }

  function normalizeQuiz(raw) {
    const qs = (raw.questions || []).map((q, i) => {
      const opts = (q.options || []).map((o) => String(o ?? "").trim()).slice(0, 4);
      while (opts.length < 4) opts.push("");
      const cIdx = resolveCorrectIndex(q, opts.length);
      return {
        qNo: q.qNo ?? i + 1,
        qId: q.qId || "",
        sheetName: q.sheetName || "",
        section: cleanLine(q.section || q.subject || "ANM Syllabus Theory"),
        subject: cleanLine(q.subject || raw.subject || "ANM Syllabus Theory"),
        unit: cleanLine(q.unit || q.chapter || raw.chapter || "General"),
        content: cleanLine(q.content || q.subContent || q.unit || ""),
        difficulty: cleanLine(q.difficulty || "Medium"),
        questionStyle: cleanLine(q.questionStyle || ""),
        question: String(q.question || "").trim(),
        options: opts,
        correctIndex: cIdx,
        correctOption: cIdx + 1,
        solution: String(q.solution || "").trim()
      };
    });
    const total = qs.length;
    const durMin = Number(raw.durationMinutes || raw.duration_minutes) > 0 ? Number(raw.durationMinutes || raw.duration_minutes) : Math.ceil(total);
    return {
      mode: normalizeMode(raw.mode, total),
      testTitle: cleanLine(raw.testTitle || raw.sourceName || raw.chapter || "OSSSC CBT Test"),
      totalQuestions: total,
      durationMinutes: durMin,
      marksPerQuestion: Number(raw.marksPerQuestion) > 0 ? Number(raw.marksPerQuestion) : DEFAULT_MARKS,
      negativeMarking: typeof raw.negativeMarking === "number" ? raw.negativeMarking : DEFAULT_NEG,
      maxMarks: Number(raw.maxMarks) > 0 ? Number(raw.maxMarks) : total,
      questions: qs
    };
  }

  async function openTestEntry(entry) {
    currentTestKey = entry.key;
    currentTestId = entry.testId || entry.slug || "";
    currentCutoffMarks = entry.cutoffMarks ?? null;
    try {
      let raw;
      if (entry.source === "sheet") {
        const res = await fetch(`${WEB_APP_URL}?action=getTest&testId=${encodeURIComponent(entry.testId)}`, { redirect: "follow" });
        const d = await res.json();
        if (!d || !d.ok || !d.quiz) throw new Error((d && d.error) || "Failed to load test");
        raw = d.quiz;
      } else {
        const res = await fetch(`./tests/${encodeURIComponent(entry.slug)}.json?v=` + Date.now(), { cache: "no-store" });
        raw = await res.json();
      }
      currentQuiz = normalizeQuiz(raw);
      renderPreExam();
    } catch (err) {
      alert("Could not load test: " + (err.message || err));
    }
  }

  function renderPreExam() {
    const map = new Map();
    currentQuiz.questions.forEach((q, idx) => {
      if (!map.has(q.section)) map.set(q.section, { name: q.section, firstIdx: idx, count: 1 });
      else map.get(q.section).count++;
    });
    sectionsMeta = Array.from(map.values());

    el("preModeBadge").className = `mode-badge mode-${currentQuiz.mode}`;
    el("preModeBadge").textContent = modeLabel(currentQuiz.mode);
    el("preTestTitle").textContent = currentQuiz.testTitle;
    el("preTotalQ").textContent = String(currentQuiz.totalQuestions);
    el("preDuration").textContent = `${currentQuiz.durationMinutes} min`;
    el("preMarking").textContent = `+${fmtNum(currentQuiz.marksPerQuestion)} / −${fmtNum(currentQuiz.negativeMarking)}`;
    el("preSectionTbody").innerHTML = sectionsMeta.map((s) => `<tr><td>${esc(s.name)}</td><td style="text-align:right; font-weight:700;">${s.count}</td></tr>`).join("");

    el("studentNameInput").value = currentStudent.name || "";
    el("studentIdInput").value = currentStudent.id || "";
    const saved = readJson(STORAGE.sessionPrefix + currentTestKey, null);
    if (saved && !saved.isSubmitted && Array.isArray(saved.responses) && saved.responses.length === currentQuiz.totalQuestions) {
      el("resumeSummaryText").textContent = `Unfinished attempt found (${saved.responses.filter((r) => r !== null).length}/${currentQuiz.totalQuestions} answered, ${fmtMMSS(saved.remainingSec)} left).`;
      el("resumeBox").classList.add("show");
      el("normalStartRow").style.display = "none";
    } else {
      el("resumeBox").classList.remove("show");
      el("normalStartRow").style.display = "flex";
    }
    showScreen("preExamScreen");
  }

  async function validatePreProfile() {
    const name = el("studentNameInput").value.trim();
    const id = el("studentIdInput").value.trim().toUpperCase();
    const err = el("preFormError");
    if (name.length < 2 || id.length < 3) {
      err.textContent = "Enter both your Full Name and Roll No to start.";
      err.classList.add("show");
      return false;
    }
    const requireRoster = String(portalSettings.REQUIRE_ROSTER_AUTH || "true").toLowerCase() !== "false";
    if (requireRoster) {
      const preCard = document.querySelector("#preExamScreen .preexam-card");
      const startBtn = el("startExamBtn");
      const oldHtml = startBtn ? startBtn.innerHTML : "Start Exam Now";
      if (preCard) preCard.classList.add("is-loading");
      if (startBtn) {
        startBtn.disabled = true;
        startBtn.innerHTML = `<span class="btn-spinner"></span><span>Verifying...</span>`;
      }
      let check;
      try {
        check = await verifyStudentAgainstRoster(name, id);
      } finally {
        if (preCard) preCard.classList.remove("is-loading");
        if (startBtn) {
          startBtn.disabled = false;
          startBtn.innerHTML = oldHtml;
        }
      }
      if (!check.ok && !check.offline) {
        err.textContent = check.error || "Roll No not found in class roster. Contact your teacher.";
        err.classList.add("show");
        if (preCard) { preCard.classList.remove("m3-anim-shake"); void preCard.offsetWidth; preCard.classList.add("m3-anim-shake"); }
        return false;
      }
      currentStudent = { name: check.name || name, id: check.id || id };
    } else {
      currentStudent = { name, id };
    }
    err.classList.remove("show");
    writeJson(STORAGE.profile, currentStudent);
    updateProfileUI();
    return true;
  }

  async function startExam(resumeObj) {
    if (!(await validatePreProfile())) return;
    const n = currentQuiz.totalQuestions;
    totalDurationSec = currentQuiz.durationMinutes * 60;
    if (resumeObj) {
      attemptId = resumeObj.attemptId || genUUID();
      responses = resumeObj.responses;
      marked = resumeObj.marked;
      visited = resumeObj.visited;
      timeSpentMs = resumeObj.timeSpentMs;
      currentIdx = Math.min(Math.max(0, resumeObj.currentIdx || 0), n - 1);
      remainingSec = Math.max(1, Number(resumeObj.remainingSec) || totalDurationSec);
    } else {
      attemptId = genUUID();
      responses = new Array(n).fill(null);
      marked = new Array(n).fill(false);
      visited = new Array(n).fill(false);
      timeSpentMs = new Array(n).fill(0);
      currentIdx = 0;
      remainingSec = totalDurationSec;
    }
    isSubmitted = false;
    activeQStartedAt = Date.now();
    el("examTitleCrumb").textContent = currentQuiz.testTitle;
    el("qMarksTag").textContent = `+${fmtNum(currentQuiz.marksPerQuestion)} / −${fmtNum(currentQuiz.negativeMarking)}`;
    showScreen("examScreen");
    renderSectionBar();
    renderQuestion();
    renderPalette();
    updateExamTimer();
    if (tickTimer) clearInterval(tickTimer);
    if (autoSaveTimer) clearInterval(autoSaveTimer);
    tickTimer = setInterval(() => {
      if (isSubmitted) return;
      remainingSec = Math.max(0, remainingSec - 1);
      updateExamTimer();
      if (remainingSec <= 0) finalizeSubmission();
    }, 1000);
    autoSaveTimer = setInterval(saveExamSession, 5000);
  }

  function flushQTime() {
    if (isSubmitted || activeQStartedAt <= 0) return;
    const now = Date.now();
    timeSpentMs[currentIdx] = (timeSpentMs[currentIdx] || 0) + Math.max(0, now - activeQStartedAt);
    activeQStartedAt = now;
  }

  function saveExamSession() {
    if (!currentQuiz || isSubmitted) return;
    flushQTime();
    writeJson(STORAGE.sessionPrefix + currentTestKey, { attemptId, responses, marked, visited, timeSpentMs, remainingSec, currentIdx, isSubmitted: false });
  }

  function updateExamTimer() {
    const p = el("examTimerPill");
    p.textContent = fmtMMSS(remainingSec);
    p.classList.toggle("warn", remainingSec <= 300);
  }

  function renderSectionBar() {
    const bar = el("sectionBar");
    if (sectionsMeta.length <= 1) { bar.classList.remove("show"); return; }
    const curSec = currentQuiz.questions[currentIdx].section;
    bar.innerHTML = sectionsMeta.map((s) => {
      let att = 0;
      currentQuiz.questions.forEach((q, i) => { if (q.section === s.name && responses[i] !== null) att++; });
      return `<button type="button" class="sec-pill ${s.name === curSec ? "active" : ""}" data-sidx="${s.firstIdx}"><span>${esc(s.name)}</span><span class="sec-cnt">${att}/${s.count}</span></button>`;
    }).join("");
    bar.querySelectorAll("[data-sidx]").forEach((b) => b.addEventListener("click", () => goToQuestion(Number(b.dataset.sidx))));
    bar.classList.add("show");
  }

  function renderQuestion() {
    const q = currentQuiz.questions[currentIdx];
    visited[currentIdx] = true;
    el("qNumBadge").textContent = `Q.${q.qNo}`;
    el("qSubTag").textContent = `${q.section} • ${q.subject}`;
    el("qText").textContent = q.question;
    const sel = responses[currentIdx];
    el("optionsList").innerHTML = q.options.map((o, i) => {
      if (!o && i >= 2) return "";
      return `<button type="button" class="opt-card ${sel === i ? "selected" : ""}" data-opt="${i}"><span class="opt-badge">${LETTERS[i]}</span><span class="opt-text">${esc(o)}</span><span class="opt-radio"></span></button>`;
    }).join("");
    el("optionsList").querySelectorAll("[data-opt]").forEach((b) => b.addEventListener("click", () => {
      responses[currentIdx] = Number(b.dataset.opt);
      renderQuestion(); renderPalette(); renderSectionBar(); saveExamSession();
    }));
    el("prevBtn").disabled = currentIdx === 0;
    el("saveNextBtn").textContent = currentIdx === currentQuiz.totalQuestions - 1 ? "Submit" : "Save & Next";
    el("markBtn").classList.toggle("active", Boolean(marked[currentIdx]));
    el("markBtn").textContent = marked[currentIdx] ? "Unmark" : "Mark";
  }

  function renderPalette() {
    const n = currentQuiz.totalQuestions;
    el("paletteProgressText").textContent = `${responses.filter((r) => r !== null).length}/${n}`;
    el("paletteGrid").innerHTML = Array.from({ length: n }, (_, i) => {
      const a = responses[i] !== null, m = Boolean(marked[i]);
      const cls = `pal-tile ${a && m ? "st-marked-answered" : m ? "st-marked" : a ? "st-answered" : visited[i] ? "st-not-answered" : ""} ${i === currentIdx ? "current" : ""}`;
      return `<button type="button" class="${cls}" data-pidx="${i}">${i + 1}</button>`;
    }).join("");
    el("paletteGrid").querySelectorAll("[data-pidx]").forEach((b) => b.addEventListener("click", () => {
      goToQuestion(Number(b.dataset.pidx));
      if (window.innerWidth <= 900) closePalette();
    }));
  }

  function goToQuestion(idx) {
    if (idx < 0 || idx >= currentQuiz.totalQuestions) return;
    flushQTime();
    currentIdx = idx;
    activeQStartedAt = Date.now();
    renderQuestion(); renderPalette(); renderSectionBar(); saveExamSession();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closePalette() { el("palettePanel").classList.remove("open"); el("paletteBackdrop").classList.remove("show"); }

  function finalizeSubmission() {
    if (isSubmitted) return;
    isSubmitted = true;
    el("submitModal").classList.remove("show");
    closePalette();
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (autoSaveTimer) { clearInterval(autoSaveTimer); autoSaveTimer = null; }
    flushQTime();
    removeKey(STORAGE.sessionPrefix + currentTestKey);

    let correct = 0, wrong = 0, skipped = 0;
    const secStats = {};
    const qRows = currentQuiz.questions.map((q, i) => {
      const sel = responses[i];
      const st = sel === null ? "Skipped" : (sel === q.correctIndex ? "Correct" : "Incorrect");
      if (st === "Correct") correct++; else if (st === "Incorrect") wrong++; else skipped++;
      if (!secStats[q.section]) secStats[q.section] = { section: q.section, c: 0, w: 0, s: 0 };
      if (st === "Correct") secStats[q.section].c++; else if (st === "Incorrect") secStats[q.section].w++; else secStats[q.section].s++;
      return {
        qNo: q.qNo, qId: q.qId || "", sheetName: q.sheetName || "",
        section: q.section, subject: q.subject, unit: q.unit, content: q.content,
        difficulty: q.difficulty, question: q.question,
        optionsText: q.options.map((o, idx) => `${LETTERS[idx]}) ${o}`).join(" | "),
        correctOption: q.correctOption,
        selected: sel === null ? 0 : sel + 1,
        selectedLetter: sel === null ? "-" : LETTERS[sel],
        correctAnswerText: `${LETTERS[q.correctIndex]}) ${q.options[q.correctIndex]}`,
        studentAnswerText: sel === null ? "Skipped" : `${LETTERS[sel]}) ${q.options[sel]}`,
        solution: q.solution, status: st,
        timeSec: Math.round((timeSpentMs[i] || 0) / 1000)
      };
    });

    const gross = +(correct * currentQuiz.marksPerQuestion).toFixed(2);
    const neg = +(wrong * currentQuiz.negativeMarking).toFixed(2);
    const net = +(gross - neg).toFixed(2);
    const xp = Math.max(0, net);
    const attempted = correct + wrong;
    const acc = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const timeSec = Math.max(0, totalDurationSec - remainingSec);

    lastResultPayload = {
      action: "submitTestResult", attemptId,
      studentId: currentStudent.id, studentName: currentStudent.name,
      testId: currentTestId, testTitle: currentQuiz.testTitle, scopeLabel: currentQuiz.testTitle, mode: currentQuiz.mode,
      totalQuestions: currentQuiz.totalQuestions, attempted, correct, wrong, skipped,
      grossMarks: gross, negativeMarks: neg, netScore: net, maxMarks: currentQuiz.maxMarks,
      accuracy: acc, timeTakenSec: timeSec, timeTakenFormatted: fmtMMSS(timeSec),
      totalDurationSec, cutoffMarks: currentCutoffMarks, questions: qRows,
      sectionBreakdown: Object.values(secStats).map((s) => ({
        section: s.section, correct: s.c, wrong: s.w, skipped: s.s,
        score: +(s.c * currentQuiz.marksPerQuestion - s.w * currentQuiz.negativeMarking).toFixed(2),
        accuracy: (s.c + s.w) > 0 ? Math.round((s.c / (s.c + s.w)) * 100) : 0
      }))
    };

    const doneMap = readJson(STORAGE.completed, {});
    doneMap[currentTestKey] = { netScore: net, maxMarks: currentQuiz.maxMarks, accuracy: acc };
    writeJson(STORAGE.completed, doneMap);

    renderResult(lastResultPayload, xp);
    showScreen("resultScreen");
    syncResultPayload();
  }

  async function syncResultPayload() {
    if (!lastResultPayload || !WEB_APP_URL) return;
    el("resSyncPill").textContent = "Syncing...";
    el("resRetrySyncBtn").style.display = "none";
    try {
      await postToBackend(lastResultPayload);
      removePending(lastResultPayload.attemptId);
      el("resSyncPill").className = "sync-pill ok";
      el("resSyncPill").textContent = "Synced to QA-BANK & Tracker";
    } catch (_) {
      enqueuePending(lastResultPayload);
      el("resSyncPill").className = "sync-pill err";
      el("resSyncPill").textContent = "Offline — Saved locally";
      el("resRetrySyncBtn").style.display = "inline-flex";
    }
  }

  function renderResult(p, xp) {
    const tot = Math.max(1, p.totalQuestions);
    const tier =
      p.accuracy >= 80 ? { label: "Exam Ready", cls: "tier-ready" } :
      p.accuracy >= 65 ? { label: "Strong Attempt", cls: "" } :
      p.accuracy >= 50 ? { label: "Developing", cls: "tier-dev" } :
      { label: "Needs Revision", cls: "tier-revise" };

    if (el("resHeroAccent")) el("resHeroAccent").className = "m3-res-hero-accent " + tier.cls;
    if (el("resTierPill")) { el("resTierPill").className = "m3-res-tier-pill " + tier.cls; el("resTierPill").textContent = tier.label; }
    if (el("resModeBadge")) { el("resModeBadge").className = `mode-badge mode-${p.mode}`; el("resModeBadge").textContent = modeLabel(p.mode); }
    el("resTestTitle").textContent = p.testTitle;
    el("resStudentLine").textContent = `${p.studentName} • ${p.totalQuestions} Questions`;
    if (el("resTimestampLine")) el("resTimestampLine").textContent = new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    if (el("resNetScoreHero")) animateCountUp(el("resNetScoreHero"), p.netScore, 600);
    if (el("resMaxScoreDenom")) el("resMaxScoreDenom").textContent = `/ ${fmtNum(p.maxMarks)}`;
    el("resXpPill").textContent = `Score Earned: +${fmtNum(xp)} pts`;
    if (el("resFixErrorsBtn")) el("resFixErrorsBtn").style.display = p.wrong > 0 ? "inline-flex" : "none";

    // 6 KPI Mini-Cards
    el("kpiGross").textContent = `+${fmtNum(p.grossMarks)}`;
    el("kpiNeg").textContent = p.negativeMarks > 0 ? `−${fmtNum(p.negativeMarks)}` : "0";
    el("kpiCorrect").textContent = String(p.correct);
    if (el("kpiCorrectSub")) el("kpiCorrectSub").textContent = `${Math.round((p.correct / tot) * 100)}% of Qs`;
    el("kpiWrong").textContent = String(p.wrong);
    if (el("kpiWrongSub")) el("kpiWrongSub").textContent = `${Math.round((p.wrong / tot) * 100)}% of Qs`;
    el("kpiSkipped").textContent = String(p.skipped);
    if (el("kpiSkippedSub")) el("kpiSkippedSub").textContent = `${fmtNum(p.skipped)} marks left`;
    el("kpiTime").textContent = `${p.timeTakenFormatted} / ${fmtMMSS(p.totalDurationSec || p.totalQuestions * 60)}`;
    const avgAll = Math.round((p.timeTakenSec || 0) / tot);
    if (el("kpiPaceSub")) el("kpiPaceSub").textContent = `Avg ${avgAll}s / Q${avgAll <= 60 ? " (On pace)" : " (Slow)"}`;

    // 168x168 Multi-Segment Donut
    const C = 2 * Math.PI * 68;
    const cLen = (p.correct / tot) * C;
    const wLen = (p.wrong / tot) * C;
    el("donutCorrectArc").setAttribute("stroke-dasharray", `${cLen} ${C}`);
    el("donutWrongArc").setAttribute("stroke-dasharray", `${wLen} ${C}`);
    el("donutWrongArc").setAttribute("stroke-dashoffset", String(-cLen));
    el("resAccuracyPct").textContent = `${p.accuracy}%`;
    if (el("legCorrectPill")) el("legCorrectPill").textContent = `Correct (${p.correct})`;
    if (el("legWrongPill")) el("legWrongPill").textContent = `Wrong (${p.wrong})`;
    if (el("legSkipPill")) el("legSkipPill").textContent = `Skipped (${p.skipped})`;

    // Difficulty Performance Bars
    const diffMap = { Easy: { t: 0, c: 0 }, Medium: { t: 0, c: 0 }, Hard: { t: 0, c: 0 } };
    let tCorrectSum = 0, tCorrectN = 0, tWrongSum = 0, tWrongN = 0;
    (p.questions || []).forEach((q) => {
      const dKey = /^easy$/i.test(q.difficulty) ? "Easy" : (/^hard$/i.test(q.difficulty) ? "Hard" : "Medium");
      diffMap[dKey].t++;
      if (q.status === "Correct") { diffMap[dKey].c++; tCorrectSum += q.timeSec || 0; tCorrectN++; }
      else if (q.status === "Incorrect") { tWrongSum += q.timeSec || 0; tWrongN++; }
    });
    if (el("resDiffBarsWrap")) {
      el("resDiffBarsWrap").innerHTML = ["Easy", "Medium", "Hard"].map((k) => {
        const d = diffMap[k];
        const acc = d.t > 0 ? Math.round((d.c / d.t) * 100) : 0;
        const barCol = k === "Easy" ? "var(--pastel-mint-bar)" : (k === "Hard" ? "var(--pastel-rose-bar)" : "var(--pastel-sky-bar)");
        return `<div>
          <div class="m3-diff-row-top"><span>${k}</span><span>${d.c} / ${d.t} (${acc}%)</span></div>
          <div class="m3-diff-track"><div class="m3-diff-fill" style="width:${acc}%; background:${barCol};"></div></div>
        </div>`;
      }).join("");
    }
    if (el("paceAvgCorrect")) el("paceAvgCorrect").textContent = `${tCorrectN ? Math.round(tCorrectSum / tCorrectN) : 0}s`;
    if (el("paceAvgWrong")) el("paceAvgWrong").textContent = `${tWrongN ? Math.round(tWrongSum / tWrongN) : 0}s`;
    const savedSec = Math.max(0, (p.totalDurationSec || p.totalQuestions * 60) - (p.timeTakenSec || 0));
    if (el("paceTimeSaved")) el("paceTimeSaved").textContent = fmtMMSS(savedSec);

    // Section / Unit Breakdown Cards
    const bdWrap = el("resBreakdownCards");
    if (bdWrap) {
      const bdMap = {};
      (p.questions || []).forEach((q) => {
        const k = q.section || q.subject || "General";
        if (!bdMap[k]) bdMap[k] = { title: k, c: 0, w: 0, s: 0, t: 0, n: 0 };
        bdMap[k].n++; bdMap[k].t += q.timeSec || 0;
        if (q.status === "Correct") bdMap[k].c++;
        else if (q.status === "Incorrect") bdMap[k].w++;
        else bdMap[k].s++;
      });
      bdWrap.innerHTML = Object.values(bdMap).map((b) => {
        const att = b.c + b.w;
        const acc = att > 0 ? Math.round((b.c / att) * 100) : 0;
        const score = +(b.c * currentQuiz.marksPerQuestion - b.w * currentQuiz.negativeMarking).toFixed(2);
        const col = acc >= 75 ? "var(--pastel-mint-bar)" : (acc >= 50 ? "var(--pastel-peach-bar)" : "var(--pastel-rose-bar)");
        return `<div class="m3-bd-card">
          <div class="m3-bd-top">
            <span class="m3-bd-title">${esc(b.title)}</span>
            <div style="display:flex; gap:6px; align-items:center;">
              <span class="bd-chip">Score: ${fmtNum(score)}</span>
              <span class="bd-chip" style="font-weight:800;">${acc}%</span>
            </div>
          </div>
          <div class="m3-diff-track"><div class="m3-diff-fill" style="width:${acc}%; background:${col};"></div></div>
          <div class="m3-bd-chips">
            <span class="bd-chip">Correct: ${b.c}</span>
            <span class="bd-chip">Wrong: ${b.w}</span>
            <span class="bd-chip">Skipped: ${b.s}</span>
            <span class="bd-chip">Avg: ${b.n ? Math.round(b.t / b.n) : 0}s/Q</span>
            ${acc < 60 && att > 0 ? `<span class="bd-chip weak">Weak Area</span>` : ""}
          </div>
        </div>`;
      }).join("");
    }

    el("revCntAll").textContent = String(p.totalQuestions);
    el("revCntCorrect").textContent = String(p.correct);
    el("revCntIncorrect").textContent = String(p.wrong);
    el("revCntSkipped").textContent = String(p.skipped);
    activeReviewFilter = "all";
    activeRevDiff = "all";

    // Question Jump Strip
    const jump = el("resJumpStrip");
    if (jump) {
      jump.innerHTML = currentQuiz.questions.map((q, i) => {
        const sel = responses[i];
        const cls = sel === null ? "" : (sel === q.correctIndex ? "jp-correct" : "jp-wrong");
        return `<button type="button" class="jump-pill ${cls}" data-jp-idx="${i}">${q.qNo}</button>`;
      }).join("");
      jump.querySelectorAll("[data-jp-idx]").forEach((b) => b.addEventListener("click", () => {
        const target = el(`revCard-${b.dataset.jpIdx}`);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
      }));
    }
    renderSolutionReview();
  }

  function renderSolutionReview() {
    const items = currentQuiz.questions.map((q, i) => ({ q, i, sel: responses[i], t: Math.round((timeSpentMs[i] || 0) / 1000) }))
      .filter(({ q, sel }) => {
        const okOut = activeReviewFilter === "all" ? true : activeReviewFilter === "correct" ? sel === q.correctIndex : activeReviewFilter === "incorrect" ? (sel !== null && sel !== q.correctIndex) : sel === null;
        const okDiff = activeRevDiff === "all" ? true : String(q.difficulty || "medium").toLowerCase() === activeRevDiff;
        return okOut && okDiff;
      });
    el("reviewList").innerHTML = items.map(({ q, i, sel, t }) => {
      const ok = sel === q.correctIndex, wr = sel !== null && !ok;
      return `<article class="review-card" id="revCard-${i}" style="border-radius:20px;">
        <div class="q-header">
          <div class="q-header-left">
            <span class="q-num-badge">Q.${q.qNo}</span>
            <span class="review-status-pill ${ok ? "rs-correct" : wr ? "rs-wrong" : "rs-skipped"}">${ok ? "Correct" : wr ? "Incorrect" : "Skipped"}</span>
            <span class="marks-tag">${esc(q.difficulty || "Medium")}</span>
            <span class="marks-tag">${t}s</span>
          </div>
          <span style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant);">${esc(q.subject)} &bull; ${esc(q.unit)}</span>
        </div>
        <div class="q-text" style="font-size:15px;">${esc(q.question)}</div>
        <div style="margin-bottom:8px;">${q.options.map((o, idx) => (!o && idx >= 2) ? "" : `<div class="m3-rev-opt ${idx === q.correctIndex ? "is-correct" : sel === idx ? "is-wrong" : ""}"><strong>${LETTERS[idx]})</strong> <span>${esc(o)}</span>${idx === q.correctIndex ? `<span style="margin-left:auto;">✓</span>` : (sel === idx ? `<span style="margin-left:auto;">✗</span>` : "")}</div>`).join("")}</div>
        <div class="m3-sol-callout"><strong>Solution (${LETTERS[q.correctIndex]}):</strong><div style="margin-top:4px; white-space:pre-line;">${esc(q.solution || "Solution updating soon.")}</div></div>
      </article>`;
    }).join("") || `<div class="empty-state">No questions match the active filters.</div>`;
  }

  /* ---------- Events ---------- */
  function bindEvents() {
    ["homeThemeBtn", "preThemeBtn", "examThemeBtn", "resThemeBtn"].forEach((id) => el(id)?.addEventListener("click", toggleTheme));
    document.querySelectorAll(".v3-nav-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    document.querySelectorAll("[data-jump-tab]").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.jumpTab)));
    document.querySelectorAll(".filter-pill[data-filter]").forEach((p) => p.addEventListener("click", () => {
      activeHomeFilter = p.dataset.filter;
      document.querySelectorAll(".filter-pill[data-filter]").forEach((x) => x.classList.toggle("active", x === p));
      renderTestsGrid();
    }));

    el("homeRetrySyncBtn").addEventListener("click", retryPendingQueue);
    el("studentProfileChip").addEventListener("click", () => {
      const err = el("profErr");
      if (err) { err.textContent = ""; err.classList.remove("show"); }
      el("profNameInput").value = currentStudent.name || "";
      el("profRollInput").value = currentStudent.id || "";
      const logoutBtn = el("profLogoutBtn");
      if (logoutBtn) logoutBtn.style.display = currentStudent.id ? "inline-flex" : "none";
      el("profileModal").classList.add("show");
    });
    el("profCancelBtn").addEventListener("click", () => el("profileModal").classList.remove("show"));
    el("profLogoutBtn")?.addEventListener("click", () => {
      signOutStudent();
      el("profileModal").classList.remove("show");
    });
    const ICON_CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

    ["profNameInput", "profRollInput"].forEach((id) => {
      el(id)?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); el("profSaveBtn").click(); }
      });
    });

    el("profSaveBtn").addEventListener("click", async () => {
      const nameInp = el("profNameInput");
      const rollInp = el("profRollInput");
      const cancelBtn = el("profCancelBtn");
      const saveBtn = el("profSaveBtn");
      const modalCard = document.querySelector("#profileModal .modal-card");
      const caption = el("profStatusCaption");
      const name = nameInp.value.trim();
      const id = rollInp.value.trim().toUpperCase();
      const err = el("profErr");
      if (err) { err.textContent = ""; err.classList.remove("show"); }

      if (!id || !name) {
        if (err) {
          err.textContent = "Please enter both your Full Name and Roll No.";
          err.classList.add("show");
        }
        if (modalCard) { modalCard.classList.remove("m3-anim-shake"); void modalCard.offsetWidth; modalCard.classList.add("m3-anim-shake"); }
        return;
      }

      if (modalCard) modalCard.classList.add("is-loading");
      nameInp.disabled = true;
      rollInp.disabled = true;
      cancelBtn.disabled = true;
      saveBtn.disabled = true;
      saveBtn.classList.remove("btn-auth-ok");
      saveBtn.innerHTML = `<span class="btn-spinner"></span><span>Verifying Roll No...</span>`;
      if (caption) caption.textContent = "Checking class roster...";

      try {
        const res = await verifyStudentAgainstRoster(name, id);
        if (!res.ok) {
          if (err) {
            err.textContent = res.error || "Roll No not found in class roster. Contact your teacher.";
            err.classList.add("show");
          }
          if (modalCard) { modalCard.classList.remove("m3-anim-shake"); void modalCard.offsetWidth; modalCard.classList.add("m3-anim-shake"); }
          return;
        }
        saveBtn.classList.add("btn-auth-ok");
        saveBtn.innerHTML = `${ICON_CHECK}<span>Verified! Syncing...</span>`;
        if (caption) caption.textContent = "";
        await new Promise((r) => setTimeout(r, 350));

        currentStudent = { name: res.name || name, id: res.id || id };
        writeJson(STORAGE.profile, currentStudent);
        updateProfileUI();
        el("profileModal").classList.remove("show");
        loadAnalytics();
        loadTestCatalogMeta();
        if (activeTab === "vault") loadVault();
      } finally {
        if (modalCard) modalCard.classList.remove("is-loading");
        nameInp.disabled = false;
        rollInp.disabled = false;
        cancelBtn.disabled = false;
        saveBtn.disabled = false;
        if (caption) caption.textContent = "";
        if (!saveBtn.classList.contains("btn-auth-ok")) {
          saveBtn.textContent = "Save & Sync";
        } else {
          setTimeout(() => {
            saveBtn.classList.remove("btn-auth-ok");
            saveBtn.textContent = "Save & Sync";
          }, 400);
        }
      }
    });

    // Vault (fast server-side filtering + 300ms debounced search)
    document.querySelectorAll("[data-vault-status]").forEach((t) => t.addEventListener("click", () => {
      vaultStatusFilter = t.dataset.vaultStatus;
      document.querySelectorAll("[data-vault-status]").forEach((x) => x.classList.toggle("active", x === t));
      loadVault(1);
    }));
    el("vaultSubjectFilter")?.addEventListener("change", () => loadVault(1));
    el("vaultDiffFilter")?.addEventListener("change", () => loadVault(1));
    el("vaultSearchInput")?.addEventListener("input", () => {
      if (vaultSearchDebounce) clearTimeout(vaultSearchDebounce);
      vaultSearchDebounce = setTimeout(() => loadVault(1), 300);
    });
    el("launchErrorArenaBtn").addEventListener("click", openErrorArena);
    el("arenaCloseBtn").addEventListener("click", () => { el("arenaModal").classList.remove("show"); renderVault(); });
    el("arenaPrevBtn")?.addEventListener("click", () => {
      if (arenaIdx > 0) { arenaIdx--; renderArenaItem(); }
    });
    el("arenaNextBtn").addEventListener("click", () => {
      if (arenaIdx + 1 < arenaQueue.length) { arenaIdx++; renderArenaItem(); }
      else { el("arenaModal").classList.remove("show"); if (M) M.burstConfetti(); renderVault(); }
    });
    const jumpArena = () => {
      const target = parseInt(el("arenaJumpInput").value, 10);
      if (!isNaN(target) && target >= 1 && target <= arenaQueue.length) {
        arenaIdx = target - 1;
        renderArenaItem();
      }
    };
    el("arenaJumpGoBtn")?.addEventListener("click", jumpArena);
    el("arenaJumpInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); jumpArena(); }
    });
    // Error Lab keyboard shortcuts (ArrowLeft, ArrowRight, 1-4 / A-D, Escape)
    window.addEventListener("keydown", (e) => {
      if (!el("arenaModal").classList.contains("show")) return;
      if (e.target && e.target.id === "arenaJumpInput") return;
      if (e.key === "Escape") { el("arenaModal").classList.remove("show"); renderVault(); }
      else if (e.key === "ArrowLeft" && arenaIdx > 0) { arenaIdx--; renderArenaItem(); }
      else if (e.key === "ArrowRight") {
        if (arenaIdx + 1 < arenaQueue.length) { arenaIdx++; renderArenaItem(); }
      } else if (/^[1-4]$/.test(e.key)) {
        const b = el("arenaOptions").querySelector(`[data-aopt="${Number(e.key) - 1}"]`);
        if (b && !b.disabled) b.click();
      } else if (/^[a-d]$/i.test(e.key)) {
        const map = { a: 0, b: 1, c: 2, d: 3 };
        const b = el("arenaOptions").querySelector(`[data-aopt="${map[e.key.toLowerCase()]}"]`);
        if (b && !b.disabled) b.click();
      }
    });

    // V4 Test Studio (4 Dynamic Timed CBT Modes)
    document.querySelectorAll("[data-studio-mode]").forEach((b) => b.addEventListener("click", () => switchStudioMode(b.dataset.studioMode)));
    el("tsContentSubj")?.addEventListener("change", renderContentUnits);
    el("tsContentUnit")?.addEventListener("change", renderContentTopics);
    el("tsSubjectSelect")?.addEventListener("change", renderSubjectUnits);
    el("tsMockCustomCount")?.addEventListener("input", () => {
      const v = Math.max(10, Math.min(100, parseInt(el("tsMockCustomCount").value || "100", 10) || 100));
      studioCount = v;
      renderStudioCountChips();
      updateStudioPreview();
    });
    document.querySelectorAll("[data-ts-pool]").forEach((b) => b.addEventListener("click", () => {
      studioPool = b.dataset.tsPool;
      document.querySelectorAll("[data-ts-pool]").forEach((x) => x.classList.toggle("active", x === b));
    }));
    document.querySelectorAll("[data-ts-diff]").forEach((b) => b.addEventListener("click", () => {
      studioDiff = b.dataset.tsDiff;
      document.querySelectorAll("[data-ts-diff]").forEach((x) => x.classList.toggle("active", x === b));
    }));
    el("tsLaunchBtn")?.addEventListener("click", launchDynamicCBT);
    el("vaultGoUnattBtn")?.addEventListener("click", () => {
      switchTab("tests");
      setTimeout(() => el("testStudioCard")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    });

    // Leaderboard
    el("lbSearchInput").addEventListener("input", renderLeaderboard);

    // CBT
    el("preBackBtn").addEventListener("click", () => showScreen("homeScreen"));
    el("preCancelBtn").addEventListener("click", () => showScreen("homeScreen"));
    el("startExamBtn").addEventListener("click", () => startExam(null));
    el("resumeAttemptBtn").addEventListener("click", () => startExam(readJson(STORAGE.sessionPrefix + currentTestKey, null)));
    el("startFreshBtn").addEventListener("click", () => { removeKey(STORAGE.sessionPrefix + currentTestKey); startExam(null); });
    el("paletteToggleBtn").addEventListener("click", () => {
      if (window.innerWidth > 900) {
        paletteCollapsedDesktop = !paletteCollapsedDesktop;
        el("palettePanel").classList.toggle("collapsed", paletteCollapsedDesktop);
        el("cbtLayout").classList.toggle("palette-collapsed", paletteCollapsedDesktop);
      } else {
        el("palettePanel").classList.add("open");
        el("paletteBackdrop").classList.add("show");
      }
    });
    el("paletteCloseBtn").addEventListener("click", closePalette);
    el("paletteBackdrop").addEventListener("click", closePalette);
    el("prevBtn").addEventListener("click", () => goToQuestion(currentIdx - 1));
    el("markBtn").addEventListener("click", () => { marked[currentIdx] = !marked[currentIdx]; renderQuestion(); renderPalette(); saveExamSession(); });
    el("clearBtn").addEventListener("click", () => { responses[currentIdx] = null; renderQuestion(); renderPalette(); renderSectionBar(); saveExamSession(); });
    el("saveNextBtn").addEventListener("click", () => {
      if (currentIdx === currentQuiz.totalQuestions - 1) openSubmitModal();
      else goToQuestion(currentIdx + 1);
    });
    el("topSubmitBtn").addEventListener("click", openSubmitModal);
    el("paletteSubmitBtn").addEventListener("click", () => { closePalette(); openSubmitModal(); });
    el("cancelSubmitBtn").addEventListener("click", () => el("submitModal").classList.remove("show"));
    el("confirmSubmitBtn").addEventListener("click", finalizeSubmission);

    el("resHomeBtn").addEventListener("click", () => { showScreen("homeScreen"); loadAnalytics(); loadTestCatalogMeta(); });
    el("resBackHubBtn")?.addEventListener("click", () => { showScreen("homeScreen"); loadAnalytics(); loadTestCatalogMeta(); });
    el("resFixErrorsBtn")?.addEventListener("click", () => { showScreen("homeScreen"); switchTab("vault"); setTimeout(openErrorArena, 250); });
    el("resRetrySyncBtn").addEventListener("click", syncResultPayload);
    el("reattemptBtn").addEventListener("click", () => { showScreen("homeScreen"); switchTab("tests"); setTimeout(() => el("testStudioCard")?.scrollIntoView({ behavior: "smooth" }), 100); });
    el("jumpToSolutionsBtn").addEventListener("click", () => el("solutionsAnchor").scrollIntoView({ behavior: "smooth" }));
    document.querySelectorAll("[data-review-filter]").forEach((t) => t.addEventListener("click", () => {
      activeReviewFilter = t.dataset.reviewFilter;
      document.querySelectorAll("[data-review-filter]").forEach((x) => x.classList.toggle("active", x === t));
      renderSolutionReview();
    }));
    document.querySelectorAll("[data-rev-diff]").forEach((t) => t.addEventListener("click", () => {
      activeRevDiff = t.dataset.revDiff;
      document.querySelectorAll("[data-rev-diff]").forEach((x) => x.classList.toggle("active", x === t));
      renderSolutionReview();
    }));

    window.addEventListener("online", retryPendingQueue);
  }

  function openSubmitModal() {
    flushQTime();
    const ans = responses.filter((r) => r !== null).length;
    el("modAnswered").textContent = String(ans);
    el("modMarked").textContent = String(marked.filter(Boolean).length);
    el("modUnanswered").textContent = String(currentQuiz.totalQuestions - ans);
    el("submitModal").classList.add("show");
  }

  async function verifyStudentAgainstRoster(name, rollNo) {
    const cleanName = String(name || "").trim();
    const cleanRoll = String(rollNo || "").trim().toUpperCase();
    if (!cleanRoll || !cleanName) {
      return { ok: false, error: "Please enter both your Full Name and Roll No." };
    }
    const requireRoster = String(portalSettings.REQUIRE_ROSTER_AUTH || "true").toLowerCase() !== "false";
    if (!WEB_APP_URL) {
      return { ok: true, id: cleanRoll, name: cleanName, verified: false };
    }
    try {
      const u = `${WEB_APP_URL}?action=verifyStudent&rollNo=${encodeURIComponent(cleanRoll)}&name=${encodeURIComponent(cleanName)}`;
      const res = await fetch(u, { method: "GET", redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok) {
        return {
          ok: false,
          error: (data && data.error) || "Roll No not found in class roster. Contact your teacher."
        };
      }
      if (requireRoster && !data.verified) {
        return { ok: false, error: "Roll No not found in class roster. Contact your teacher." };
      }
      return {
        ok: true,
        id: (data.student && data.student.rollNo) || cleanRoll,
        name: (data.student && data.student.name) || cleanName,
        verified: Boolean(data.verified)
      };
    } catch (_) {
      // If offline, avoid wiping an existing session on network failure
      return { ok: !requireRoster, offline: true, id: cleanRoll, name: cleanName, error: "Cannot verify Roll No while offline. Please check your connection." };
    }
  }

  function signOutStudent() {
    currentStudent = { name: "", id: "" };
    studentDash = null;
    qaBankItems = [];
    removeKey(STORAGE.profile);
    removeKey("ossscVerifiedStudentV2");
    removeKey(STORAGE.completed);
    updateProfileUI();
    if (el("quickPendingErrors")) el("quickPendingErrors").textContent = "0";
    if (el("xpLevelBadgeText")) el("xpLevelBadgeText").textContent = "Total Score: 0 pts";
    else if (el("xpLevelBadge")) el("xpLevelBadge").textContent = "Total Score: 0 pts";
    loadTestCatalogMeta();
  }

  async function init() {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    const savedProfile = readJson(STORAGE.profile, { name: "", id: "" });
    // Keep UI as Guest until saved profile is verified against the roster
    currentStudent = { name: "", id: "" };
    updateProfileUI();
    bindEvents();
    renderPendingBanner();
    retryPendingQueue();
    if (window.SpeedGym) await window.SpeedGym.loadVocabDataset();
    await loadBootstrapAndCatalog();

    // Auto-clear legacy/dummy unverified profiles (e.g., 101 / abc) BEFORE painting Welcome
    if (savedProfile && savedProfile.id) {
      const chip = el("studentProfileChip");
      if (chip) chip.innerHTML = `<span class="chip-spinner"></span><span>Verifying...</span>`;
      const check = await verifyStudentAgainstRoster(savedProfile.name, savedProfile.id);
      if (!check.ok && !check.offline) {
        signOutStudent();
        const err = el("profErr");
        if (err) {
          err.textContent = check.error || "Roll No not found in class roster. Contact your teacher.";
          err.classList.add("show");
        }
        el("profNameInput").value = "";
        el("profRollInput").value = "";
        const logoutBtn = el("profLogoutBtn");
        if (logoutBtn) logoutBtn.style.display = "none";
        el("profileModal").classList.add("show");
      } else {
        currentStudent = { name: check.name || savedProfile.name, id: check.id || savedProfile.id };
        writeJson(STORAGE.profile, currentStudent);
        updateProfileUI();
        loadAnalytics();
        loadTestCatalogMeta();
      }
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("sheetTest")) openTestEntry({ key: `sheet:${params.get("sheetTest")}`, source: "sheet", testId: params.get("sheetTest") });
    else if (params.get("test")) openTestEntry({ key: `static:${params.get("test")}`, source: "static", slug: params.get("test") });
  }

  init();
})();
