/* OSSSC MPHW(F) CBT Practice Portal v2.0 — Teacher Command Center (Zero chrome.* APIs) */
(() => {
  const CFG = window.PORTAL_CONFIG || {};
  const RAW_WEB_APP_URL = String(CFG.WEB_APP_URL || "").trim();
  const IS_WEB_APP_CONFIGURED =
    RAW_WEB_APP_URL.length > 0 &&
    !RAW_WEB_APP_URL.includes("PASTE_YOUR_GOOGLE_APPS_SCRIPT") &&
    !RAW_WEB_APP_URL.includes("YOUR_DEPLOYMENT_ID") &&
    /^https:\/\/script\.google\.com\//i.test(RAW_WEB_APP_URL);
  const WEB_APP_URL = IS_WEB_APP_CONFIGURED ? RAW_WEB_APP_URL : "";
  const DEFAULT_NEG = typeof CFG.DEFAULT_NEGATIVE_MARKING === "number" ? CFG.DEFAULT_NEGATIVE_MARKING : 0.25;
  const PIN_SESSION_KEY = "ossscAdminPinSession";

  const ICON_MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  const ICON_SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';

  const el = (id) => document.getElementById(id);
  const M = () => window.MotionUtils || { animateViewEnter() {}, animateStagger() {}, animateBarWidth(n, p) { if (n) n.style.width = p + "%"; } };

  let sessionPin = "";
  let overview = { tests: [], students: [], results: [], settings: {}, weakUnits: [] };
  let validatedQuiz = null;
  let pendingDeleteTestId = "";
  let pendingCutoffTest = null;

  function renderCutoffBadge(netScore, cutoffMarks) {
    const c = Number(cutoffMarks) || 0;
    if (c <= 0) return `<span class="cutoff-badge none">No Cutoff</span>`;
    const cleared = Number(netScore) >= c;
    return `<span class="cutoff-badge ${cleared ? "cleared" : "below"}">${cleared ? "Cleared" : "Below"}</span>`;
  }
  function updateCutoffHint(inputId, hintId, maxMarks) {
    const hint = el(hintId);
    if (!hint) return;
    const raw = el(inputId).value.trim();
    const val = Number(raw);
    if (!raw || isNaN(val) || val <= 0 || !maxMarks) { hint.textContent = ""; return; }
    hint.textContent = `= ${Math.round((val / maxMarks) * 100)}%`;
  }

  /* ---------- Theme & Helpers ---------- */
  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem("ossscDarkMode", isDark ? "1" : "0"); } catch (_) {}
    el("adminThemeBtn").innerHTML = isDark
      ? `${ICON_SUN}<span class="theme-label">Light</span>`
      : `${ICON_MOON}<span class="theme-label">Dark</span>`;
  }
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }
  function normText(s) {
    return String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function formatNum(num) {
    const n = Number(num) || 0;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
  }
  function formatDateShort(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" });
  }
  function formatDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + " • " +
      d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  }
  function slugify(str) {
    return String(str || "osssc-test").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "osssc-test";
  }
  function generateClientRollNo() {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const existing = new Set(overview.students.map((s) => normText(s.rollNo)));
    let code = "";
    for (let g = 0; g < 100; g++) {
      let suffix = "";
      for (let i = 0; i < 5; i++) suffix += chars.charAt(Math.floor(Math.random() * chars.length));
      code = "MPHW-" + suffix;
      if (!existing.has(normText(code))) return code;
    }
    return code;
  }
  function buildPortalHomeUrl() {
    return new URL("./index.html", window.location.href).toString();
  }
  function buildStudentDirectUrl(testId) {
    const target = new URL("./index.html", window.location.href);
    target.searchParams.set("sheetTest", testId);
    return target.toString();
  }
  function showStatus(type, msg, targetId = "adminGlobalStatus") {
    const box = el(targetId);
    if (!box) return;
    if (!msg) { box.className = "status-msg"; box.textContent = ""; return; }
    box.className = `status-msg show ${type}`;
    box.textContent = msg;
  }

  async function gasPost(payload) {
    if (!WEB_APP_URL) throw new Error("WEB_APP_URL is not configured in config.js.");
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

  /* ---------- PIN Session Gate ---------- */
  async function unlockWithPin(pin) {
    const cleanPin = String(pin || "").trim();
    if (!cleanPin) {
      showStatus("err", "Please enter your Teacher PIN.", "loginStatusMsg");
      return;
    }
    if (!WEB_APP_URL) {
      showStatus("err", "Setup required: paste your Google Apps Script /exec URL in config.js.", "loginStatusMsg");
      return;
    }
    el("loginUnlockBtn").disabled = true;
    el("loginUnlockBtn").textContent = "Verifying...";
    showStatus("info", "Connecting to Google Sheet...", "loginStatusMsg");
    try {
      const data = await gasPost({ action: "adminOverview", pin: cleanPin });
      if (!data || !data.ok) {
        throw new Error((data && data.error) || "Invalid Teacher PIN");
      }
      sessionPin = cleanPin;
      try { sessionStorage.setItem(PIN_SESSION_KEY, cleanPin); } catch (_) {}
      overview = {
        tests: data.tests || [],
        students: data.students || [],
        results: data.results || [],
        settings: data.settings || {},
        weakUnits: data.weakUnits || []
      };
      el("adminLoginGate").style.display = "none";
      el("adminAppWrap").style.display = "block";
      el("adminLockBtn").style.display = "inline-flex";
      el("adminRefreshAllBtn").style.display = "inline-flex";
      renderAllTabs();
      M().animateViewEnter(el("adminAppWrap"));
    } catch (err) {
      sessionPin = "";
      try { sessionStorage.removeItem(PIN_SESSION_KEY); } catch (_) {}
      showStatus("err", err.message || String(err), "loginStatusMsg");
    } finally {
      el("loginUnlockBtn").disabled = false;
      el("loginUnlockBtn").textContent = "Unlock Dashboard";
    }
  }

  async function refreshOverview(silent) {
    if (!sessionPin) return;
    if (!silent) showStatus("info", "Refreshing dashboard data...");
    try {
      const data = await gasPost({ action: "adminOverview", pin: sessionPin });
      if (!data || !data.ok) throw new Error((data && data.error) || "Refresh failed.");
      overview = {
        tests: data.tests || [],
        students: data.students || [],
        results: data.results || [],
        settings: data.settings || {},
        weakUnits: data.weakUnits || []
      };
      renderAllTabs();
      if (!silent) showStatus("ok", "Dashboard updated.");
    } catch (err) {
      showStatus("err", err.message || String(err));
    }
  }

  function renderAllTabs() {
    renderOverviewTab();
    renderPublishedTestsList();
    populateParticipationSelect();
    renderParticipation();
    renderStudentsTable();
    renderSettingsTab();
    renderWeakUnitsTable();
  }

  /* ---------- Tab Switching ---------- */
  function switchAdminTab(tab) {
    document.querySelectorAll(".admin-tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.adminTab === tab));
    const map = {
      overview: "atabOverview",
      tests: "atabTests",
      participation: "atabParticipation",
      students: "atabStudents",
      settings: "atabSettings"
    };
    Object.entries(map).forEach(([k, id]) => {
      const panel = el(id);
      const isAct = k === tab;
      panel.classList.toggle("active", isAct);
      if (isAct) M().animateViewEnter(panel);
    });
  }

  /* ---------- Tab 1: Overview & Score Matrix ---------- */
  function renderOverviewTab() {
    const activeTests = overview.tests.filter((t) => t.status === "ACTIVE").length;
    const totalRes = overview.results.length;
    const avgScore = totalRes ? overview.results.reduce((s, r) => s + r.netScore, 0) / totalRes : 0;
    const avgAcc = totalRes ? Math.round(overview.results.reduce((s, r) => s + r.accuracy, 0) / totalRes) : 0;
    const topTest = [...overview.tests].sort((a, b) => (b.submissionCount || 0) - (a.submissionCount || 0))[0];

    el("akTests").textContent = `${activeTests}/${overview.tests.length}`;
    el("akStudents").textContent = String(overview.students.length);
    el("akSubmissions").textContent = String(totalRes);
    el("akAvgScore").textContent = formatNum(avgScore);
    el("akAvgAcc").textContent = `${avgAcc}%`;
    el("akMostActive").textContent = topTest && topTest.submissionCount > 0 ? `${topTest.testTitle} (${topTest.submissionCount})` : "—";

    const filterSel = el("matrixTestFilter");
    const prevVal = filterSel.value || "ALL";
    filterSel.innerHTML = `<option value="ALL">All Tests Summary</option>`;
    overview.tests.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t.testId;
      opt.textContent = t.testTitle;
      filterSel.appendChild(opt);
    });
    if (Array.from(filterSel.options).some((o) => o.value === prevVal)) filterSel.value = prevVal;
    renderScoreMatrix();
  }

  function renderScoreMatrix() {
    const q = normText(el("matrixSearchInput").value);
    const tFilter = el("matrixTestFilter").value || "ALL";
    const thead = el("matrixTableHead");
    const tbody = el("matrixTableBody");
    tbody.innerHTML = "";

    if (tFilter === "ALL") {
      thead.innerHTML = `<tr><th>Roll No</th><th>Student Name</th><th>Batch</th><th>Tests Taken</th><th>Avg Score</th><th>Best Score</th><th>Avg Acc</th><th>Errors Solved</th><th>Pending Err</th></tr>`;
      const rows = overview.students
        .filter((s) => !q || normText(`${s.rollNo} ${s.name} ${s.batch}`).includes(q))
        .map((s) => {
          const mine = overview.results.filter((r) => normText(r.studentId) === normText(s.rollNo));
          const uniqueTests = new Set(mine.map((r) => r.resolvedTestId || normText(r.testTitle))).size;
          const avg = mine.length ? mine.reduce((a, b) => a + b.netScore, 0) / mine.length : 0;
          const best = mine.length ? Math.max(...mine.map((r) => r.netScore)) : 0;
          const acc = mine.length ? Math.round(mine.reduce((a, b) => a + b.accuracy, 0) / mine.length) : 0;
          return { s, uniqueTests, avg, best, acc };
        });

      if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:18px; color:var(--md-sys-color-on-surface-variant);">No matching students.</td></tr>`;
        return;
      }
      rows.forEach(({ s, uniqueTests, avg, best, acc }) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td><strong>${escapeHtml(s.rollNo)}</strong></td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.batch || "—")}</td><td>${uniqueTests}</td><td>${formatNum(avg)}</td><td><strong>${formatNum(best)}</strong></td><td>${acc}%</td><td><strong style="color:var(--md-sys-color-success);">${Number(s.resolvedErrors) || 0}</strong></td><td><strong style="color:${(Number(s.pendingErrors) || 0) > 0 ? "var(--md-sys-color-error)" : "var(--md-sys-color-on-surface-variant)"};">${Number(s.pendingErrors) || 0}</strong></td>`;
        tbody.appendChild(tr);
      });
      return;
    }

    thead.innerHTML = `<tr><th>Roll No</th><th>Student Name</th><th>Net Score</th><th>Cutoff</th><th>C / W / S</th><th>Accuracy</th><th>Time</th><th>Submitted</th></tr>`;
    const filtered = overview.results.filter((r) =>
      r.resolvedTestId === tFilter &&
      (!q || normText(`${r.studentId} ${r.studentName}`).includes(q))
    );
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:18px; color:var(--md-sys-color-on-surface-variant);">No submissions for this test yet.</td></tr>`;
      return;
    }
    const testMeta = overview.tests.find((t) => t.testId === tFilter);
    const liveCutoff = testMeta ? (Number(testMeta.cutoffMarks) || 0) : 0;
    filtered.sort((a, b) => b.netScore - a.netScore).forEach((r) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><strong>${escapeHtml(r.studentId)}</strong></td><td>${escapeHtml(r.studentName)}</td><td><strong>${formatNum(r.netScore)}</strong></td><td>${renderCutoffBadge(r.netScore, liveCutoff)}</td><td>${r.correct}/${r.wrong}/${r.skipped}</td><td>${r.accuracy}%</td><td>${escapeHtml(r.timeTakenFormatted)}</td><td>${escapeHtml(formatDateTime(r.submittedAt))}</td>`;
      tbody.appendChild(tr);
    });
  }

  function exportMatrixCsv() {
    const tFilter = el("matrixTestFilter").value || "ALL";
    const lines = [];
    if (tFilter === "ALL") {
      lines.push(["Roll No", "Student Name", "Batch", "Status", "Tests Taken", "Avg Score", "Best Score", "Avg Accuracy %"].join(","));
      overview.students.forEach((s) => {
        const mine = overview.results.filter((r) => normText(r.studentId) === normText(s.rollNo));
        const uniqueTests = new Set(mine.map((r) => r.resolvedTestId || normText(r.testTitle))).size;
        const avg = mine.length ? (mine.reduce((a, b) => a + b.netScore, 0) / mine.length).toFixed(2) : "0";
        const best = mine.length ? Math.max(...mine.map((r) => r.netScore)) : 0;
        const acc = mine.length ? Math.round(mine.reduce((a, b) => a + b.accuracy, 0) / mine.length) : 0;
        lines.push([s.rollNo, `"${s.name.replace(/"/g, '""')}"`, `"${(s.batch || "").replace(/"/g, '""')}"`, s.status, uniqueTests, avg, best, acc].join(","));
      });
    } else {
      lines.push(["Roll No", "Student Name", "Test Title", "Net Score", "Correct", "Wrong", "Skipped", "Accuracy %", "Time", "Submitted At"].join(","));
      overview.results.filter((r) => r.resolvedTestId === tFilter).forEach((r) => {
        lines.push([r.studentId, `"${r.studentName.replace(/"/g, '""')}"`, `"${r.testTitle.replace(/"/g, '""')}"`, r.netScore, r.correct, r.wrong, r.skipped, r.accuracy, r.timeTakenFormatted, r.submittedAt].join(","));
      });
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `osssc-results-${slugify(tFilter)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ---------- Tab 2: Publish & Manage Tests ---------- */
  function extractJson(rawText) {
    let text = String(rawText || "").trim();
    if (!text) throw new Error("Paste quiz JSON or upload a .json file first.");
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) text = fence[1].trim();
    try { return JSON.parse(text); } catch (e) {
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start !== -1 && end > start) return JSON.parse(text.slice(start, end + 1));
      throw new Error("Invalid JSON syntax: " + e.message);
    }
  }
  function normalizeAndValidate(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.questions) || raw.questions.length === 0) {
      throw new Error("Quiz JSON must contain a non-empty 'questions' array.");
    }
    const isLegacy = raw.format === "PRACTICESYNC_QUIZ_V1";
    const warnings = [];
    const sectionDistribution = {};
    const questions = raw.questions.map((q, idx) => {
      const opts = Array.isArray(q.options) ? q.options.map((o) => String(o ?? "").trim()) : [];
      if (opts.length !== 4) warnings.push(`Q${idx + 1}: expected 4 options.`);
      let correctOpt = Number(q.correctOption);
      if (!(correctOpt >= 1 && correctOpt <= Math.max(4, opts.length))) {
        if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < opts.length) correctOpt = q.correctIndex + 1;
        else { warnings.push(`Q${idx + 1}: invalid correctOption (defaulted to 1).`); correctOpt = 1; }
      }
      const section = String(q.section || q.subject || "ANM Syllabus Theory").trim();
      sectionDistribution[section] = (sectionDistribution[section] || 0) + 1;
      return {
        qNo: q.qNo !== undefined && q.qNo !== null ? q.qNo : idx + 1,
        section, subject: String(q.subject || raw.subject || "General").trim(),
        unit: String(q.unit || q.chapter || raw.chapter || "").trim(),
        difficulty: String(q.difficulty || "Medium").trim(),
        questionStyle: String(q.questionStyle || "").trim(),
        question: String(q.question || "").trim(),
        options: opts.slice(0, 4), correctOption: correctOpt,
        solution: String(q.solution || "").trim()
      };
    });
    const totalQuestions = questions.length;
    const rawMode = String(raw.mode || "").trim().toLowerCase();
    const mode = ["topic_wise", "section_wise", "full_mock"].includes(rawMode) ? rawMode : (totalQuestions >= 80 ? "full_mock" : "topic_wise");
    return {
      normalized: {
        format: "OSSSC_MPHWF_QUIZ_V1",
        exam: String(raw.exam || "OSSSC Multipurpose Health Worker (Female)").trim(),
        mode, testTitle: String(raw.testTitle || raw.sourceName || raw.chapter || "OSSSC Practice Test").trim(),
        totalQuestions, maxMarks: Number(raw.maxMarks) > 0 ? Number(raw.maxMarks) : totalQuestions,
        durationMinutes: Number(raw.durationMinutes) > 0 ? Number(raw.durationMinutes) : (isLegacy ? totalQuestions : Math.max(10, Math.round(totalQuestions * 1.2))),
        negativeMarking: typeof raw.negativeMarking === "number" && raw.negativeMarking >= 0 ? raw.negativeMarking : DEFAULT_NEG,
        sectionDistribution, questions
      },
      warnings
    };
  }
  function runValidate() {
    el("shareBox").classList.remove("show");
    el("staticSnippetWrap").style.display = "none";
    try {
      const { normalized, warnings } = normalizeAndValidate(extractJson(el("quizJsonInput").value));
      validatedQuiz = normalized;
      el("previewEmpty").style.display = "none";
      el("previewContent").style.display = "block";
      el("prevModeBadge").className = `mode-badge mode-${normalized.mode}`;
      el("prevModeBadge").textContent = normalized.mode.replace("_", " ").toUpperCase();
      el("prevTitle").textContent = normalized.testTitle;
      el("prevTotalQ").textContent = String(normalized.totalQuestions);
      el("prevDuration").textContent = `${normalized.durationMinutes} min`;
      el("prevMaxMarks").textContent = String(normalized.maxMarks);
      el("prevNeg").textContent = `−${normalized.negativeMarking}`;
      const tbody = el("prevSectionsTbody"); tbody.innerHTML = "";
      Object.entries(normalized.sectionDistribution).forEach(([sec, cnt]) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${escapeHtml(sec)}</td><td style="text-align:right; font-weight:700;">${cnt}</td>`;
        tbody.appendChild(tr);
      });
      const warnBox = el("prevWarningsBox");
      warnBox.className = warnings.length ? "status-msg show warn" : "status-msg show ok";
      warnBox.textContent = warnings.length ? `Warnings (${warnings.length}): ${warnings.slice(0, 4).join(" | ")}` : "All questions validated cleanly.";
      el("publishBtn").disabled = false;
      el("downloadBtn").disabled = false;
      updateCutoffHint("publishCutoffInput", "publishCutoffPctHint", normalized.maxMarks);
      showStatus("ok", `Ready to publish "${normalized.testTitle}".`, "adminStatusMsg");
    } catch (err) {
      validatedQuiz = null;
      el("publishBtn").disabled = true;
      el("downloadBtn").disabled = true;
      showStatus("err", err.message || String(err), "adminStatusMsg");
    }
  }
  async function publishToSheet() {
    if (!validatedQuiz) return runValidate();
    const rawCut = el("publishCutoffInput").value.trim();
    const cutoffMarks = rawCut === "" ? 0 : Number(rawCut);
    if (isNaN(cutoffMarks) || cutoffMarks < 0 || cutoffMarks > validatedQuiz.maxMarks) {
      showStatus("err", `Cutoff Marks must be between 0 and ${validatedQuiz.maxMarks}.`, "adminStatusMsg");
      return;
    }
    el("publishBtn").disabled = true;
    el("publishBtn").textContent = "Publishing...";
    try {
      const allowReattempt = el("allowReattemptToggle").value === "true";
      const data = await gasPost({ action: "publishTest", pin: sessionPin, quiz: validatedQuiz, allowReattempt, cutoffMarks });
      if (!data || !data.ok) throw new Error((data && data.error) || "Publish failed.");
      const link = buildStudentDirectUrl(data.testId);
      el("shareLinkInput").value = link;
      const waText = encodeURIComponent(`OSSSC MPHW(F) CBT Practice Test\n\n*${validatedQuiz.testTitle}*\nQuestions: ${validatedQuiz.totalQuestions} | Time: ${validatedQuiz.durationMinutes} min${cutoffMarks > 0 ? ` | Cutoff: ${cutoffMarks}` : ""}\n\nStart Exam: ${link}`);
      el("whatsappShareLink").href = `https://wa.me/?text=${waText}`;
      el("shareBox").classList.add("show");
      showStatus("ok", `Published! Test ID: ${data.testId}`, "adminStatusMsg");
      await refreshOverview(true);
    } catch (err) {
      showStatus("err", err.message || String(err), "adminStatusMsg");
    } finally {
      el("publishBtn").disabled = false;
      el("publishBtn").textContent = "Publish to Portal";
    }
  }
  function downloadCleanJson() {
    if (!validatedQuiz) return;
    const slug = slugify(validatedQuiz.testTitle);
    const blob = new Blob([JSON.stringify(validatedQuiz, null, 2)], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `${slug}.json`; a.click(); URL.revokeObjectURL(a.href);
    el("staticSnippetPre").textContent = JSON.stringify({ slug, testTitle: validatedQuiz.testTitle, mode: validatedQuiz.mode, totalQuestions: validatedQuiz.totalQuestions, durationMinutes: validatedQuiz.durationMinutes, negativeMarking: validatedQuiz.negativeMarking });
    el("staticSnippetWrap").style.display = "block";
  }

  function renderPublishedTestsList() {
    const wrap = el("publishedTestsList");
    if (!overview.tests.length) {
      wrap.innerHTML = `<p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">No tests published yet.</p>`;
      return;
    }
    const activeStuCount = overview.students.filter((s) => s.status === "ACTIVE").length;
    wrap.innerHTML = "";
    overview.tests.forEach((t) => {
      const isActive = t.status === "ACTIVE";
      const cm = Number(t.cutoffMarks) || 0;
      const cutBadge = cm > 0
        ? `<span class="cutoff-badge cleared">Cutoff: ${formatNum(cm)} / ${t.totalQuestions} (${Math.round((cm / Math.max(1, t.totalQuestions)) * 100)}%)</span>`
        : `<span class="cutoff-badge none">No Cutoff Set</span>`;
      const row = document.createElement("div");
      row.className = "sheet-test-row";
      row.innerHTML = `
        <div style="min-width:0; flex:1;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span style="font-size:14px; font-weight:700;">${escapeHtml(t.testTitle)}</span>
            ${cutBadge}
          </div>
          <div style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant); margin-top:2px;">
            ${escapeHtml(formatDateTime(t.publishedAt))} &bull; ${t.totalQuestions}Q &bull; ${t.durationMinutes}m &bull;
            ${t.submissionCount || 0} / ${activeStuCount} submitted &bull;
            <strong style="color:${isActive ? "var(--md-sys-color-success)" : "var(--md-sys-color-warning)"};">${t.status}</strong>
          </div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-tonal btn-sm cutoff-btn">Edit Cutoff</button>
          <button type="button" class="btn btn-surface btn-sm copy-btn">Copy Link</button>
          <a class="btn btn-success btn-sm" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent(`OSSSC CBT Test: *${t.testTitle}*\nStart here: ${buildStudentDirectUrl(t.testId)}`)}">WhatsApp</a>
          <button type="button" class="btn ${isActive ? "btn-outline" : "btn-tonal"} btn-sm toggle-btn">${isActive ? "Pause" : "Activate"}</button>
          <button type="button" class="btn btn-danger btn-sm del-btn">Delete</button>
        </div>
      `;
      row.querySelector(".cutoff-btn").addEventListener("click", () => {
        pendingCutoffTest = t;
        el("editCutoffSub").textContent = `${t.testTitle} (Max: ${t.totalQuestions} marks)`;
        el("editCutoffInput").value = cm > 0 ? String(cm) : "";
        updateCutoffHint("editCutoffInput", "editCutoffPctHint", t.totalQuestions);
        el("editCutoffModal").classList.add("show");
      });
      row.querySelector(".copy-btn").addEventListener("click", async () => {
        const link = buildStudentDirectUrl(t.testId);
        try { await navigator.clipboard.writeText(link); showStatus("ok", `Copied link for "${t.testTitle}".`); }
        catch (_) { prompt("Copy link:", link); }
      });
      row.querySelector(".toggle-btn").addEventListener("click", async () => {
        try {
          const r = await gasPost({ action: "toggleTestStatus", pin: sessionPin, testId: t.testId, status: isActive ? "ARCHIVED" : "ACTIVE" });
          if (!r || !r.ok) throw new Error((r && r.error) || "Toggle failed.");
          showStatus("ok", `Updated "${t.testTitle}".`);
          await refreshOverview(true);
        } catch (err) { showStatus("err", err.message || String(err)); }
      });
      row.querySelector(".del-btn").addEventListener("click", () => {
        pendingDeleteTestId = t.testId;
        el("deleteModalText").textContent = `Permanently delete "${t.testTitle}" (${t.testId}) from TEST-BANK?`;
        el("deleteResultsCheckbox").checked = false;
        el("deleteTestModal").classList.add("show");
      });
      wrap.appendChild(row);
    });
  }

  /* ---------- Tab 3: Participation Tracker ---------- */
  function populateParticipationSelect() {
    const sel = el("partTestSelect");
    const prev = sel.value;
    sel.innerHTML = "";
    overview.tests.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t.testId;
      opt.textContent = t.testTitle;
      sel.appendChild(opt);
    });
    if (prev && Array.from(sel.options).some((o) => o.value === prev)) sel.value = prev;
  }
  function renderParticipation() {
    const testId = el("partTestSelect").value;
    const doneBody = el("partDoneBody");
    const missBody = el("partMissingBody");
    doneBody.innerHTML = ""; missBody.innerHTML = "";
    if (!testId) {
      el("partProgressLabel").textContent = "No tests published yet";
      return;
    }
    const activeStudents = overview.students.filter((s) => s.status === "ACTIVE");
    const bestByRoll = {};
    overview.results.filter((r) => r.resolvedTestId === testId).forEach((r) => {
      const key = normText(r.studentId);
      if (!bestByRoll[key] || r.netScore > bestByRoll[key].netScore) bestByRoll[key] = r;
    });
    const doneList = Object.values(bestByRoll).sort((a, b) => b.netScore - a.netScore);
    const missingList = activeStudents.filter((s) => !bestByRoll[normText(s.rollNo)]);
    const pct = activeStudents.length > 0 ? Math.round((activeStudents.filter((s) => bestByRoll[normText(s.rollNo)]).length / activeStudents.length) * 100) : 0;

    el("partProgressLabel").textContent = `${activeStudents.length - missingList.length} / ${activeStudents.length} Registered Students Participated • ${missingList.length} Pending`;
    el("partPctLabel").textContent = `${pct}%`;
    M().animateBarWidth(el("partProgressBar"), pct);

    const tMeta = overview.tests.find((t) => t.testId === testId);
    const liveCutoff = tMeta ? (Number(tMeta.cutoffMarks) || 0) : 0;
    if (!doneList.length) doneBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:16px; color:var(--md-sys-color-on-surface-variant);">No submissions yet.</td></tr>`;
    else doneList.forEach((r) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><strong>${escapeHtml(r.studentId)}</strong></td><td>${escapeHtml(r.studentName)}</td><td><strong>${formatNum(r.netScore)}</strong></td><td>${renderCutoffBadge(r.netScore, liveCutoff)}</td><td>${r.accuracy}%</td><td>${escapeHtml(r.timeTakenFormatted)}</td><td>${escapeHtml(formatDateShort(r.submittedAt))}</td>`;
      doneBody.appendChild(tr);
    });

    if (!missingList.length) missBody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:16px; color:var(--md-sys-color-success);">Everyone has participated!</td></tr>`;
    else missingList.forEach((s) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><strong>${escapeHtml(s.rollNo)}</strong></td><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.batch || "—")}</td>`;
      missBody.appendChild(tr);
    });
  }
  async function copyWhatsappReminder() {
    const testId = el("partTestSelect").value;
    const testMeta = overview.tests.find((t) => t.testId === testId);
    if (!testMeta) return;
    const attemptedRolls = new Set(overview.results.filter((r) => r.resolvedTestId === testId).map((r) => normText(r.studentId)));
    const missing = overview.students.filter((s) => s.status === "ACTIVE" && !attemptedRolls.has(normText(s.rollNo)));
    const names = missing.map((s, i) => `${i + 1}. ${s.name} (${s.rollNo})`).join("\n");
    const msg = `Friendly Reminder — OSSSC MPHW(F) CBT Test\n\n*${testMeta.testTitle}*\n\nPending Students (${missing.length}):\n${names || "None"}\n\nStart Test: ${buildStudentDirectUrl(testId)}`;
    try {
      await navigator.clipboard.writeText(msg);
      showStatus("ok", "Copied WhatsApp reminder list to clipboard!");
    } catch (_) {
      prompt("Copy reminder:", msg);
    }
  }

  /* ---------- Tab 4: Student Roster ---------- */
  function renderStudentsTable() {
    const q = normText(el("stuSearchInput").value);
    const tbody = el("studentsTableBody");
    tbody.innerHTML = "";
    const filtered = overview.students.filter((s) => !q || normText(`${s.rollNo} ${s.name} ${s.batch}`).includes(q));
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:18px; color:var(--md-sys-color-on-surface-variant);">No students found.</td></tr>`;
      return;
    }
    filtered.forEach((s) => {
      const mine = overview.results.filter((r) => normText(r.studentId) === normText(s.rollNo));
      const avg = mine.length ? formatNum(mine.reduce((a, b) => a + b.netScore, 0) / mine.length) : "—";
      const isActive = s.status === "ACTIVE";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHtml(s.rollNo)}</strong></td>
        <td>${escapeHtml(s.name)}</td>
        <td>${escapeHtml(s.batch || "—")}</td>
        <td><strong style="color:${isActive ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)"};">${s.status}</strong></td>
        <td>${mine.length}</td>
        <td>${avg}</td>
        <td><strong style="color:var(--md-sys-color-success);">${Number(s.resolvedErrors) || 0}</strong></td>
        <td><strong style="color:${(Number(s.pendingErrors) || 0) > 0 ? "var(--md-sys-color-error)" : "var(--md-sys-color-on-surface-variant)"};">${Number(s.pendingErrors) || 0}</strong></td>
        <td>
          <div class="btn-row" style="gap:6px;">
            <button type="button" class="btn btn-tonal btn-sm copy-login-btn">Copy Login</button>
            <button type="button" class="btn btn-surface btn-sm edit-stu-btn">Edit</button>
            <button type="button" class="btn ${isActive ? "btn-outline" : "btn-tonal"} btn-sm toggle-stu-btn">${isActive ? "Block" : "Unblock"}</button>
            <button type="button" class="btn btn-danger btn-sm del-stu-btn">Del</button>
          </div>
        </td>
      `;
      tr.querySelector(".copy-login-btn").addEventListener("click", async () => {
        const msg = `OSSSC MPHW(F) Portal Login\nName: ${s.name}\nRoll No: ${s.rollNo}\nLink: ${buildPortalHomeUrl()}`;
        try {
          await navigator.clipboard.writeText(msg);
          showStatus("ok", `Copied login details for ${s.name}.`);
        } catch (_) {
          prompt("Copy login details:", msg);
        }
      });
      tr.querySelector(".edit-stu-btn").addEventListener("click", async () => {
        const newName = prompt("Edit Full Name:", s.name);
        if (newName === null || !newName.trim()) return;
        const newBatch = prompt("Edit Batch / Group:", s.batch || "");
        if (newBatch === null) return;
        try {
          const r = await gasPost({ action: "manageStudents", pin: sessionPin, op: "update", oldRollNo: s.rollNo, rollNo: s.rollNo, name: newName.trim(), batch: newBatch.trim() });
          if (!r || !r.ok) throw new Error((r && r.error) || "Update failed.");
          showStatus("ok", `Updated student ${s.rollNo}.`);
          await refreshOverview(true);
        } catch (err) { showStatus("err", err.message || String(err)); }
      });
      tr.querySelector(".toggle-stu-btn").addEventListener("click", async () => {
        try {
          const r = await gasPost({ action: "manageStudents", pin: sessionPin, op: "toggleStatus", rollNo: s.rollNo, status: isActive ? "BLOCKED" : "ACTIVE" });
          if (!r || !r.ok) throw new Error((r && r.error) || "Status change failed.");
          await refreshOverview(true);
        } catch (err) { showStatus("err", err.message || String(err)); }
      });
      tr.querySelector(".del-stu-btn").addEventListener("click", async () => {
        if (!confirm(`Delete ${s.name} (${s.rollNo}) from roster?`)) return;
        try {
          const r = await gasPost({ action: "manageStudents", pin: sessionPin, op: "delete", rollNo: s.rollNo });
          if (!r || !r.ok) throw new Error((r && r.error) || "Delete failed.");
          await refreshOverview(true);
        } catch (err) { showStatus("err", err.message || String(err)); }
      });
      tbody.appendChild(tr);
    });
  }

  /* ---------- Tab 5: Settings & Weak Units ---------- */
  function renderSettingsTab() {
    const s = overview.settings || {};
    el("setRosterAuth").value = s.requireRosterAuth === false ? "false" : "true";
    el("setInstituteName").value = s.instituteName || "ANM / MPHW(F) Exam Prep";
    el("setExamDate").value = s.examDate || "";
    el("setAnnouncement").value = s.announcement || "";
  }
  function renderWeakUnitsTable() {
    const tbody = el("weakUnitsBody");
    tbody.innerHTML = "";
    const list = overview.weakUnits || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:16px; color:var(--md-sys-color-on-surface-variant);">Click "Rebuild Weak Units" to calculate batch accuracy.</td></tr>`;
      return;
    }
    list.slice(0, 20).forEach((u) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><strong>${escapeHtml(u.unit)}</strong></td><td>${escapeHtml(u.subject)}</td><td>${u.totalAttempts}</td><td><strong style="color:${u.accuracy < 50 ? "var(--md-sys-color-error)" : "var(--md-sys-color-on-surface)"};">${u.accuracy}%</strong></td>`;
      tbody.appendChild(tr);
    });
  }

  /* ---------- Init & Bind ---------- */
  function init() {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    el("adminThemeBtn").addEventListener("click", () => applyTheme(document.documentElement.getAttribute("data-theme") !== "dark"));
    el("loginUnlockBtn").addEventListener("click", () => unlockWithPin(el("loginPinInput").value));
    el("loginPinInput").addEventListener("keydown", (e) => { if (e.key === "Enter") unlockWithPin(el("loginPinInput").value); });
    el("adminLockBtn").addEventListener("click", () => {
      sessionPin = "";
      try { sessionStorage.removeItem(PIN_SESSION_KEY); } catch (_) {}
      el("adminAppWrap").style.display = "none";
      el("adminLockBtn").style.display = "none";
      el("adminRefreshAllBtn").style.display = "none";
      el("adminLoginGate").style.display = "block";
      el("loginPinInput").value = "";
      showStatus("", "", "loginStatusMsg");
    });
    el("adminRefreshAllBtn").addEventListener("click", () => refreshOverview(false));

    document.querySelectorAll(".admin-tab-btn").forEach((b) => b.addEventListener("click", () => switchAdminTab(b.dataset.adminTab)));

    el("matrixSearchInput").addEventListener("input", renderScoreMatrix);
    el("matrixTestFilter").addEventListener("change", renderScoreMatrix);
    el("exportCsvBtn").addEventListener("click", exportMatrixCsv);

    el("jsonFileInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { el("quizJsonInput").value = String(reader.result || ""); runValidate(); };
      reader.readAsText(file);
    });
    el("validateBtn").addEventListener("click", runValidate);
    el("publishBtn").addEventListener("click", publishToSheet);
    el("downloadBtn").addEventListener("click", downloadCleanJson);
    el("copyShareLinkBtn").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(el("shareLinkInput").value); } catch (_) {}
    });

    el("publishCutoffInput").addEventListener("input", () => {
      updateCutoffHint("publishCutoffInput", "publishCutoffPctHint", validatedQuiz ? validatedQuiz.maxMarks : 0);
    });
    el("editCutoffInput").addEventListener("input", () => {
      updateCutoffHint("editCutoffInput", "editCutoffPctHint", pendingCutoffTest ? pendingCutoffTest.totalQuestions : 0);
    });
    el("cancelCutoffBtn").addEventListener("click", () => {
      el("editCutoffModal").classList.remove("show");
      pendingCutoffTest = null;
    });
    el("saveCutoffBtn").addEventListener("click", async () => {
      if (!pendingCutoffTest) return;
      const raw = el("editCutoffInput").value.trim();
      const val = raw === "" ? 0 : Number(raw);
      if (isNaN(val) || val < 0 || val > pendingCutoffTest.totalQuestions) {
        showStatus("err", `Cutoff must be between 0 and ${pendingCutoffTest.totalQuestions}.`);
        return;
      }
      el("saveCutoffBtn").disabled = true;
      try {
        const r = await gasPost({ action: "updateTestCutoff", pin: sessionPin, testId: pendingCutoffTest.testId, cutoffMarks: val });
        if (!r || !r.ok) throw new Error((r && r.error) || "Update failed.");
        el("editCutoffModal").classList.remove("show");
        showStatus("ok", `Updated cutoff for "${pendingCutoffTest.testTitle}" to ${val}.`);
        pendingCutoffTest = null;
        await refreshOverview(true);
      } catch (err) { showStatus("err", err.message || String(err)); }
      finally { el("saveCutoffBtn").disabled = false; }
    });

    el("cancelDeleteBtn").addEventListener("click", () => el("deleteTestModal").classList.remove("show"));
    el("confirmDeleteBtn").addEventListener("click", async () => {
      if (!pendingDeleteTestId) return;
      const deleteResults = el("deleteResultsCheckbox").checked;
      el("confirmDeleteBtn").disabled = true;
      try {
        const r = await gasPost({ action: "deleteTest", pin: sessionPin, testId: pendingDeleteTestId, deleteResults });
        if (!r || !r.ok) throw new Error((r && r.error) || "Delete failed.");
        el("deleteTestModal").classList.remove("show");
        showStatus("ok", `Deleted test ${pendingDeleteTestId}.`);
        await refreshOverview(true);
      } catch (err) { showStatus("err", err.message || String(err)); }
      finally { el("confirmDeleteBtn").disabled = false; pendingDeleteTestId = ""; }
    });

    el("partTestSelect").addEventListener("change", renderParticipation);
    el("copyReminderBtn").addEventListener("click", copyWhatsappReminder);

    el("genRollBtn").addEventListener("click", () => {
      el("stuRollInput").value = generateClientRollNo();
    });
    el("addStudentBtn").addEventListener("click", async () => {
      const rollNo = el("stuRollInput").value.trim().toUpperCase();
      const name = el("stuNameInput").value.trim();
      const batch = el("stuBatchInput").value.trim();
      if (!name) { showStatus("err", "Enter the student's Full Name."); return; }
      try {
        const r = await gasPost({ action: "manageStudents", pin: sessionPin, op: "add", rollNo, name, batch });
        if (!r || !r.ok) throw new Error((r && r.error) || "Add failed.");
        el("stuRollInput").value = ""; el("stuNameInput").value = ""; el("stuBatchInput").value = "";
        showStatus("ok", `Added ${name} with Roll No: ${r.rollNo}`);
        await refreshOverview(true);
      } catch (err) { showStatus("err", err.message || String(err)); }
    });
    el("bulkImportBtn").addEventListener("click", async () => {
      const lines = el("bulkStudentsInput").value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const students = lines.map((line) => {
        if (line.includes(",") || line.includes("|")) {
          const parts = line.split(/[|,]/).map((p) => p.trim());
          return { rollNo: parts[0] || "", name: parts[1] || "", batch: parts[2] || "" };
        }
        // Name-only line -> backend auto-generates unique unpredictable MPHW-XXXXX
        return { rollNo: "", name: line, batch: "" };
      }).filter((s) => s.name);
      if (!students.length) { showStatus("err", "No valid student lines found."); return; }
      try {
        const r = await gasPost({ action: "manageStudents", pin: sessionPin, op: "bulkAdd", students });
        if (!r || !r.ok) throw new Error((r && r.error) || "Bulk import failed.");
        el("bulkStudentsInput").value = "";
        showStatus("ok", `Imported ${r.added} students with unique Roll Nos (${r.skipped} skipped).`);
        await refreshOverview(true);
      } catch (err) { showStatus("err", err.message || String(err)); }
    });
    el("stuSearchInput").addEventListener("input", renderStudentsTable);

    el("saveSettingsBtn").addEventListener("click", async () => {
      try {
        const r = await gasPost({
          action: "updatePortalSettings",
          pin: sessionPin,
          requireRosterAuth: el("setRosterAuth").value === "true",
          instituteName: el("setInstituteName").value.trim(),
          examDate: el("setExamDate").value.trim(),
          announcement: el("setAnnouncement").value.trim()
        });
        if (!r || !r.ok) throw new Error((r && r.error) || "Save failed.");
        showStatus("ok", "Portal settings saved.");
        await refreshOverview(true);
      } catch (err) { showStatus("err", err.message || String(err)); }
    });
    el("rebuildWeakBtn").addEventListener("click", async () => {
      try {
        const r = await gasPost({ action: "rebuildWeakUnits", pin: sessionPin });
        if (!r || !r.ok) throw new Error((r && r.error) || "Rebuild failed.");
        overview.weakUnits = r.weakUnits || [];
        renderWeakUnitsTable();
        showStatus("ok", `Rebuilt ${overview.weakUnits.length} weak unit rows.`);
      } catch (err) { showStatus("err", err.message || String(err)); }
    });

    // Restore PIN session if saved in sessionStorage
    try {
      const saved = sessionStorage.getItem(PIN_SESSION_KEY);
      if (saved) unlockWithPin(saved);
    } catch (_) {}
  }

  init();
})();
