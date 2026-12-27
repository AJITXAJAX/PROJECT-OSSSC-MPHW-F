/* OSSSC MPHW(F) Teacher Command Center v3.0 — Zero chrome.* APIs */
(() => {
  const CFG = window.PORTAL_CONFIG || {};
  const WEB_APP_URL = String(CFG.WEB_APP_URL || "").trim();
  const M = window.MotionUtils;
  const el = (id) => document.getElementById(id);

  let teacherPin = "";
  let overview = null;
  let validatedQuiz = null;

  const ICON_MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  const ICON_SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';

  function esc(s) { const d = document.createElement("div"); d.textContent = String(s ?? ""); return d.innerHTML; }
  function fmtNum(n) { const x = Number(n) || 0; return Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/\.?0+$/, ""); }
  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem("ossscDarkMode", isDark ? "1" : "0"); } catch (_) {}
    el("adminThemeBtn").innerHTML = isDark ? `${ICON_SUN}<span class="theme-label">Light</span>` : `${ICON_MOON}<span class="theme-label">Dark</span>`;
  }
  function globalMsg(type, msg) {
    const b = el("adminGlobalMsg");
    if (!msg) { b.className = "status-msg"; return; }
    b.className = `status-msg show ${type}`;
    b.textContent = msg;
  }

  async function apiPost(payload) {
    const res = await fetch(WEB_APP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow",
      body: JSON.stringify(Object.assign({ pin: teacherPin }, payload))
    });
    const data = await res.json();
    if (!data || !data.ok) throw new Error((data && data.error) || "Request failed");
    return data;
  }

  async function loadOverview() {
    const data = await apiPost({ action: "adminOverview" });
    overview = data;
    renderMasterTracker();
    renderRadar();
    renderTestsList();
    renderQaHealth();
    renderRosterAndSettings();
  }

  /* ---------- TAB 1: MASTER TRACKER & STUDENT INSPECTOR ---------- */
  function renderMasterTracker() {
    const master = overview.masterTracker || [];
    const activeTests = (overview.tests || []).filter((t) => t.status === "ACTIVE").length;
    el("admActiveTests").textContent = String(activeTests);
    el("admStudents").textContent = String((overview.students || []).length);
    el("admQaRows").textContent = String((overview.qaHealth && overview.qaHealth.totalRows) || 0);
    const avgAcc = master.length ? Math.round(master.reduce((s, m) => s + (m.accuracy || 0), 0) / master.length) : 0;
    const totalFixed = master.reduce((s, m) => s + (m.errorCorrected || 0), 0);
    const avgXp = master.length ? fmtNum(master.reduce((s, m) => s + (m.totalXp || 0), 0) / master.length) : "0";
    el("admAvgAcc").textContent = `${avgAcc}%`;
    el("admTotalFixed").textContent = String(totalFixed);
    el("admAvgXp").textContent = avgXp;

    const tb = el("masterTrackerTbody");
    tb.innerHTML = master.map((m) => `
      <tr class="clickable-row" data-roll="${esc(m.studentId)}">
        <td><strong>${esc(m.studentId)}</strong></td>
        <td>${esc(m.studentName)}</td>
        <td>${m.totalAttempted}</td>
        <td style="color:var(--md-sys-color-success);font-weight:700;">${m.correct}</td>
        <td style="color:var(--md-sys-color-error);font-weight:700;">${m.incorrect}</td>
        <td>${m.errorCorrected}</td>
        <td><strong>${fmtNum(m.accuracy)}%</strong></td>
        <td>${fmtNum(m.cbtXp)}</td>
        <td>${fmtNum((m.speedMathXp || 0) + (m.speedEnglishXp || 0))}</td>
        <td><strong>${fmtNum(m.totalXp)}</strong></td>
      </tr>`).join("") || `<tr><td colspan="10">No tracker data yet.</td></tr>`;

    tb.querySelectorAll("[data-roll]").forEach((tr) => tr.addEventListener("click", () => openStudentInspector(tr.dataset.roll)));
  }

  function openStudentInspector(roll) {
    const m = (overview.masterTracker || []).find((x) => x.studentId === roll);
    if (!m) return;
    el("inspTitle").textContent = `${m.studentName} (${m.studentId})`;

    const weakUnits = (overview.syllabusTracker || []).map((s) => {
      const st = (s.byStudent && s.byStudent[roll]) || { a: 0, c: 0, w: 0, ec: 0 };
      const acc = st.a > 0 ? Math.round(((st.c + st.ec) / st.a) * 100) : 0;
      return { subject: s.subject, chapter: s.chapter, content: s.content, attempted: st.a, acc };
    }).filter((x) => x.attempted > 0).sort((a, b) => a.acc - b.acc).slice(0, 10);

    const recentSubs = (overview.submissions || []).filter((s) => s.studentId === roll).slice(-6).reverse();

    el("inspBody").innerHTML = `
      <div class="kpi-grid" style="grid-template-columns:repeat(2,1fr); margin-bottom:14px;">
        <div class="kpi-card sky"><div class="kpi-label">Total Score</div><div class="kpi-value">${fmtNum(m.totalScore !== undefined ? m.totalScore : m.totalXp)}</div></div>
        <div class="kpi-card mint"><div class="kpi-label">Accuracy</div><div class="kpi-value">${fmtNum(m.accuracy)}%</div></div>
        <div class="kpi-card peach"><div class="kpi-label">Speed Math Score</div><div class="kpi-value">${fmtNum(m.speedMathScore !== undefined ? m.speedMathScore : m.speedMathXp)}</div></div>
        <div class="kpi-card lavender"><div class="kpi-label">Speed Eng Score</div><div class="kpi-value">${fmtNum(m.speedEnglishScore !== undefined ? m.speedEnglishScore : m.speedEnglishXp)}</div></div>
      </div>
      <h4 style="font-size:13px; margin-bottom:6px;">Top Weakest Sub-Contents</h4>
      <div style="margin-bottom:14px;">
        ${weakUnits.map((w) => `<div style="font-size:12.5px; padding:6px 0; border-bottom:1px solid var(--md-sys-color-outline-variant);"><strong>${esc(w.subject)}</strong> &rarr; ${esc(w.content)} <span style="float:right; font-weight:700;">${w.acc}%</span></div>`).join("") || `<p style="font-size:12.5px; color:var(--md-sys-color-on-surface-variant);">No sub-content attempts yet.</p>`}
      </div>
      <h4 style="font-size:13px; margin-bottom:6px;">Recent Submissions</h4>
      ${recentSubs.map((s) => `<div style="font-size:12.5px; padding:6px 0; border-bottom:1px solid var(--md-sys-color-outline-variant);"><strong>${esc(s.testTitle)}</strong><br/>Score: ${fmtNum(s.netScore)} | Acc: ${fmtNum(s.accuracy)}% | ${esc(s.sourceType)}</div>`).join("") || `<p style="font-size:12.5px; color:var(--md-sys-color-on-surface-variant);">No submissions yet.</p>`}
    `;
    el("inspectorDrawer").classList.add("open");
    el("inspectorBackdrop").classList.add("show");
    if (M) M.animateDrawerOpen(el("inspectorDrawer"));
  }

  function exportMasterCsv() {
    const rows = overview.masterTracker || [];
    const headers = ["Roll No","Name","Batch","Attempted","Correct","Incorrect","Error Corrected","Accuracy %","Quiz Score","Speed Math Score","Speed English Score","Total Score"];
    const csv = [headers.join(",")].concat(rows.map((m) => [m.studentId, `"${m.studentName}"`, `"${m.batch}"`, m.totalAttempted, m.correct, m.incorrect, m.errorCorrected, m.accuracy, m.quizScore ?? m.cbtXp, m.speedMathScore ?? m.speedMathXp, m.speedEnglishScore ?? m.speedEnglishXp, m.totalScore ?? m.totalXp].join(","))).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "osssc-master-tracker.csv";
    a.click();
  }

  /* ---------- TAB 2: SYLLABUS GAP RADAR ---------- */
  function renderRadar() {
    const sel = el("radarStudentSelect");
    const curRoll = sel.value;
    if (sel.options.length <= 1) {
      (overview.students || []).forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s.rollNo;
        opt.textContent = `${s.name} (${s.rollNo})`;
        sel.appendChild(opt);
      });
    }
    const rows = (overview.syllabusTracker || []).map((s) => {
      if (!curRoll) return s;
      const st = (s.byStudent && s.byStudent[curRoll]) || { a: 0, c: 0, w: 0, ec: 0 };
      const acc = st.a > 0 ? Math.round(((st.c + st.ec) / st.a) * 100) : 0;
      return { subject: s.subject, chapter: s.chapter, content: s.content, attempted: st.a, accuracy: acc, priority: st.a === 0 ? "UNPRACTICED" : acc < 50 ? "HIGH" : acc < 75 ? "MEDIUM" : "STRONG" };
    });

    el("radarTbody").innerHTML = rows.slice(0, 120).map((r) => `
      <tr>
        <td><strong>${esc(r.subject)}</strong></td>
        <td>${esc(r.chapter)}</td>
        <td>${esc(r.content)}</td>
        <td>${r.attempted}</td>
        <td><strong>${r.attempted ? fmtNum(r.accuracy) + "%" : "—"}</strong></td>
        <td><span class="review-status-pill ${r.priority === "HIGH" ? "rs-wrong" : r.priority === "STRONG" ? "rs-correct" : "rs-skipped"}">${esc(r.priority)}</span></td>
        <td><button type="button" class="btn btn-tonal btn-sm copy-prompt-btn" data-subj="${esc(r.subject)}" data-unit="${esc(r.chapter)}" data-cont="${esc(r.content)}">Copy Prompt</button></td>
      </tr>`).join("") || `<tr><td colspan="7">No syllabus data yet.</td></tr>`;

    el("radarTbody").querySelectorAll(".copy-prompt-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prompt = `Using the osssc-mphwf skill, generate a focused 25-question Topic-Wise CBT JSON test (OSSSC_MPHWF_QUIZ_V1, durationMinutes: 25, negativeMarking: 0.25) targeting Subject: "${btn.dataset.subj}", Unit: "${btn.dataset.unit}", Sub-Content: "${btn.dataset.cont}". Include clear step-by-step solutions.`;
        try { await navigator.clipboard.writeText(prompt); globalMsg("ok", "Copied osssc-mphwf skill prompt!"); }
        catch (_) { window.prompt("Copy prompt:", prompt); }
      });
    });
  }

  /* ---------- TAB 3: TEST MANAGER ---------- */
  function extractJson(raw) {
    let text = String(raw || "").trim();
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) text = fence[1].trim();
    return JSON.parse(text);
  }

  function validatePublishJson() {
    try {
      const raw = extractJson(el("pubJsonInput").value);
      if (!raw || !Array.isArray(raw.questions) || !raw.questions.length) throw new Error("Missing non-empty questions array.");
      const total = raw.questions.length;
      const dur = Number(raw.durationMinutes || raw.duration_minutes) > 0 ? Number(raw.durationMinutes || raw.duration_minutes) : Math.ceil(total);
      const secDist = {};
      raw.questions.forEach((q) => { const s = q.section || q.subject || "ANM Syllabus Theory"; secDist[s] = (secDist[s] || 0) + 1; });
      validatedQuiz = Object.assign({}, raw, {
        format: "OSSSC_MPHWF_QUIZ_V1",
        testTitle: raw.testTitle || raw.sourceName || "OSSSC CBT Test",
        mode: raw.mode || (total >= 80 ? "full_mock" : "topic_wise"),
        totalQuestions: total,
        durationMinutes: dur,
        negativeMarking: typeof raw.negativeMarking === "number" ? raw.negativeMarking : 0.25,
        sectionDistribution: secDist
      });
      el("pubPreviewBox").className = "status-msg show ok";
      el("pubPreviewBox").textContent = `Valid: "${validatedQuiz.testTitle}" • ${total} Qs • ${dur} min (60s/Q) • +1 / −${validatedQuiz.negativeMarking}`;
      el("pubPublishBtn").disabled = false;
    } catch (e) {
      validatedQuiz = null;
      el("pubPreviewBox").className = "status-msg show err";
      el("pubPreviewBox").textContent = e.message;
      el("pubPublishBtn").disabled = true;
    }
  }

  function renderTestsList() {
    const tests = overview.tests || [];
    const totalStudents = Math.max(1, (overview.students || []).length);
    const subs = overview.submissions || [];
    el("admTestsList").innerHTML = tests.map((t) => {
      const doneSet = new Set(subs.filter((s) => s.testId === t.testId).map((s) => s.studentId));
      const pct = Math.min(100, Math.round((doneSet.size / totalStudents) * 100));
      const isAct = t.status === "ACTIVE";
      return `<div class="sheet-test-row" style="flex-direction:column; align-items:stretch;">
        <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <div><strong>${esc(t.testTitle)}</strong> <span class="source-tag">${t.status}</span><div style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant);">${t.totalQuestions}Q &bull; ${t.durationMinutes}m &bull; Completed: ${doneSet.size}/${totalStudents} (${pct}%)</div></div>
          <div class="btn-row">
            <button type="button" class="btn btn-surface btn-sm t-copy" data-tid="${esc(t.testId)}">Copy Link</button>
            <button type="button" class="btn ${isAct ? "btn-outline" : "btn-tonal"} btn-sm t-toggle" data-tid="${esc(t.testId)}" data-next="${isAct ? "RETIRED" : "ACTIVE"}">${isAct ? "Retire" : "Activate"}</button>
            <button type="button" class="btn btn-danger btn-sm t-del" data-tid="${esc(t.testId)}">Delete</button>
          </div>
        </div>
        <div class="sg-progress-track" style="margin-top:6px;"><div class="sg-progress-fill" style="width:${pct}%;"></div></div>
      </div>`;
    }).join("") || `<p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">No tests published yet.</p>`;

    el("admTestsList").querySelectorAll(".t-copy").forEach((b) => b.addEventListener("click", async () => {
      const link = window.location.href.split("?")[0].replace(/admin\.html$/i, "index.html") + "?sheetTest=" + encodeURIComponent(b.dataset.tid);
      try { await navigator.clipboard.writeText(link); globalMsg("ok", "Student test link copied!"); } catch (_) { prompt("Copy link:", link); }
    }));
    el("admTestsList").querySelectorAll(".t-toggle").forEach((b) => b.addEventListener("click", async () => {
      await apiPost({ action: "toggleTestStatus", testId: b.dataset.tid, status: b.dataset.next });
      globalMsg("ok", `Test marked ${b.dataset.next} (all Q/A & Tracker data preserved).`);
      loadOverview();
    }));
    el("admTestsList").querySelectorAll(".t-del").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Hard delete this test? Choose Cancel and use Retire if you want to preserve tracker data.")) return;
      await apiPost({ action: "deleteTest", testId: b.dataset.tid, deleteSubmissions: confirm("Also delete its submissions?") });
      globalMsg("ok", "Test deleted.");
      loadOverview();
    }));
  }

  /* ---------- TAB 4: QA ENRICHMENT ---------- */
  function renderQaHealth() {
    const h = overview.qaHealth || {};
    el("qaUniqueCnt").textContent = String(h.uniqueQuestions || 0);
    el("qaSolPct").textContent = `${h.solutionsReadyPct || 0}%`;
    el("qaMapPct").textContent = `${h.mappedPct || 0}%`;
  }

  /* ---------- TAB 5: ROSTER & SETTINGS ---------- */
  function renderRosterAndSettings() {
    const s = overview.settings || {};
    el("setInstInput").value = s.INSTITUTE_NAME || "";
    el("setExamDateInput").value = s.EXAM_DATE || "";
    el("setNoticeInput").value = s.ANNOUNCEMENT || "";
    el("setErrXpInput").value = s.ERROR_RECOVERY_XP || "0.5";
    el("setStrictAuthChk").checked = String(s.REQUIRE_ROSTER_AUTH).toLowerCase() === "true";

    el("admRosterList").innerHTML = (overview.students || []).map((st) => `
      <div class="sheet-test-row">
        <div><strong>${esc(st.name)}</strong> (${esc(st.rollNo)})<div style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant);">${esc(st.batch)} &bull; ${esc(st.linkedEmails || "no linked emails")}</div></div>
        <button type="button" class="btn btn-outline btn-sm st-del" data-roll="${esc(st.rollNo)}">Remove</button>
      </div>`).join("") || `<p style="font-size:13px;">No students in roster.</p>`;
    el("admRosterList").querySelectorAll(".st-del").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(`Remove ${b.dataset.roll} from roster?`)) return;
      await apiPost({ action: "manageStudents", subAction: "delete", rollNo: b.dataset.roll });
      loadOverview();
    }));
  }

  /* ---------- Init & Bind ---------- */
  function bindEvents() {
    el("adminThemeBtn").addEventListener("click", () => applyTheme(document.documentElement.getAttribute("data-theme") !== "dark"));
    const ICON_CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

    // Show / Hide PIN Toggle
    el("togglePinBtn")?.addEventListener("click", () => {
      const inp = el("gatePinInput");
      const btn = el("togglePinBtn");
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", show ? "true" : "false");
      btn.setAttribute("aria-label", show ? "Hide PIN" : "Show PIN");
      btn.title = show ? "Hide PIN" : "Show PIN";
      if (el("pinEyeOpen")) el("pinEyeOpen").style.display = show ? "none" : "block";
      if (el("pinEyeClosed")) el("pinEyeClosed").style.display = show ? "block" : "none";
      inp.focus();
    });

    // Enter key triggers Unlock
    el("gatePinInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        el("gateUnlockBtn").click();
      }
    });

    el("gateUnlockBtn").addEventListener("click", async () => {
      const pinInput = el("gatePinInput");
      const btn = el("gateUnlockBtn");
      const card = el("pinGateCard");
      const caption = el("gateStatusCaption");
      const errBox = el("gateErr");
      const pin = pinInput.value.trim();
      if (!pin) {
        errBox.textContent = "Please enter your Teacher PIN.";
        errBox.classList.add("show");
        card.classList.remove("m3-anim-shake"); void card.offsetWidth; card.classList.add("m3-anim-shake");
        pinInput.focus();
        return;
      }

      errBox.textContent = "";
      errBox.classList.remove("show");
      card.classList.add("is-loading");
      pinInput.disabled = true;
      btn.disabled = true;
      btn.classList.remove("btn-auth-ok");
      btn.innerHTML = `<span class="btn-spinner"></span><span>Verifying PIN &amp; Loading...</span>`;
      if (caption) caption.textContent = "Connecting to backend...";
      const wakeTimer = setTimeout(() => {
        if (caption && card.classList.contains("is-loading")) {
          caption.textContent = "Waking up Apps Script server...";
        }
      }, 1800);

      teacherPin = pin;
      try {
        await loadOverview();
        clearTimeout(wakeTimer);
        btn.classList.add("btn-auth-ok");
        btn.innerHTML = `${ICON_CHECK}<span>Unlocked!</span>`;
        if (caption) caption.textContent = "";
        await new Promise((r) => setTimeout(r, 300));

        // Reset PIN field & mask state
        pinInput.value = "";
        pinInput.type = "password";
        if (el("pinEyeOpen")) el("pinEyeOpen").style.display = "block";
        if (el("pinEyeClosed")) el("pinEyeClosed").style.display = "none";
        el("togglePinBtn")?.setAttribute("aria-pressed", "false");
        el("togglePinBtn")?.setAttribute("aria-label", "Show PIN");

        card.classList.remove("is-loading");
        el("pinGateCard").style.display = "none";
        el("adminWorkspace").style.display = "block";
        el("adminLockBtn").style.display = "inline-flex";
        if (M) M.animateViewEnter(el("adminWorkspace"), false);
      } catch (err) {
        clearTimeout(wakeTimer);
        teacherPin = "";
        card.classList.remove("is-loading");
        if (caption) caption.textContent = "";
        errBox.textContent = err.message || "Invalid PIN";
        errBox.classList.add("show");
        card.classList.remove("m3-anim-shake"); void card.offsetWidth; card.classList.add("m3-anim-shake");
        pinInput.focus();
      } finally {
        pinInput.disabled = false;
        btn.disabled = false;
        if (!btn.classList.contains("btn-auth-ok")) {
          btn.textContent = "Unlock Command Center";
        } else {
          setTimeout(() => {
            btn.classList.remove("btn-auth-ok");
            btn.textContent = "Unlock Command Center";
          }, 400);
        }
      }
    });
    el("adminLockBtn").addEventListener("click", () => {
      teacherPin = "";
      el("adminWorkspace").style.display = "none";
      el("pinGateCard").style.display = "block";
      el("adminLockBtn").style.display = "none";
    });

    document.querySelectorAll("[data-atab]").forEach((btn) => btn.addEventListener("click", () => {
      document.querySelectorAll("[data-atab]").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".v3-tab-pane").forEach((p) => p.classList.toggle("active", p.id === "atab-" + btn.dataset.atab));
      if (M) M.animateViewEnter(el("atab-" + btn.dataset.atab), false);
    }));

    el("inspCloseBtn").addEventListener("click", () => { el("inspectorDrawer").classList.remove("open"); el("inspectorBackdrop").classList.remove("show"); });
    el("inspectorBackdrop").addEventListener("click", () => { el("inspectorDrawer").classList.remove("open"); el("inspectorBackdrop").classList.remove("show"); });
    el("rebuildTrackersBtn").addEventListener("click", async () => {
      const r = await apiPost({ action: "rebuildTrackers" });
      globalMsg("ok", `Trackers rebuilt (${r.rebuilt.studentsCount} students, ${r.rebuilt.syllabusRows} sub-contents).`);
      loadOverview();
    });
    el("exportMasterCsvBtn").addEventListener("click", exportMasterCsv);
    el("radarStudentSelect").addEventListener("change", renderRadar);

    el("pubFileInput").addEventListener("change", (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => { el("pubJsonInput").value = String(r.result || ""); validatePublishJson(); }; r.readAsText(f);
    });
    el("pubValidateBtn").addEventListener("click", validatePublishJson);
    el("pubPublishBtn").addEventListener("click", async () => {
      if (!validatedQuiz) return;
      try {
        const res = await apiPost({ action: "publishTest", quiz: validatedQuiz, cutoffMarks: el("pubCutoffInput").value });
        const link = window.location.href.split("?")[0].replace(/admin\.html$/i, "index.html") + "?sheetTest=" + encodeURIComponent(res.testId);
        el("pubShareInput").value = link;
        el("pubWaLink").href = `https://wa.me/?text=${encodeURIComponent(`OSSSC CBT Test: ${validatedQuiz.testTitle}\n${link}`)}`;
        el("pubShareBox").classList.add("show");
        globalMsg("ok", `Published ${res.testId}!`);
        loadOverview();
      } catch (e) { globalMsg("err", e.message); }
    });
    el("pubCopyBtn").addEventListener("click", () => navigator.clipboard?.writeText(el("pubShareInput").value));

    function updateJsonPill(textareaId, pillId, emptyLabel) {
      const pill = el(pillId);
      if (!pill) return;
      const raw = String(el(textareaId).value || "").trim();
      if (!raw) {
        pill.className = "json-status-pill";
        pill.textContent = emptyLabel || "Ready";
        return;
      }
      try {
        const parsed = extractJson(raw);
        const count = Array.isArray(parsed)
          ? parsed.length
          : (parsed && Array.isArray(parsed.questions) ? parsed.questions.length : 1);
        pill.className = "json-status-pill ok";
        pill.textContent = `Valid JSON (${count} ${count === 1 ? "item" : "items"})`;
      } catch (_) {
        pill.className = "json-status-pill err";
        pill.textContent = "Invalid JSON";
      }
    }

    el("pubJsonInput").addEventListener("input", () => updateJsonPill("pubJsonInput", "pubJsonStatus", "Ready"));
    el("pubFormatBtn")?.addEventListener("click", () => {
      try {
        const parsed = extractJson(el("pubJsonInput").value);
        el("pubJsonInput").value = JSON.stringify(parsed, null, 2);
        updateJsonPill("pubJsonInput", "pubJsonStatus", "Ready");
      } catch (e) { globalMsg("err", "Cannot format invalid JSON: " + e.message); }
    });
    el("pubClearBtn")?.addEventListener("click", () => {
      el("pubJsonInput").value = "";
      validatedQuiz = null;
      el("pubPublishBtn").disabled = true;
      updateJsonPill("pubJsonInput", "pubJsonStatus", "Ready");
    });

    el("enrExportBtn").addEventListener("click", async () => {
      const res = await apiPost({ action: "adminExportPendingEnrichment", target: el("enrTargetSelect").value, batchSize: Number(el("enrSizeInput").value) || 50 });
      el("enrExportOut").value = JSON.stringify(res.items, null, 2);
      const pill = el("enrExportStatus");
      if (pill) { pill.className = "json-status-pill ok"; pill.textContent = `${res.count} items`; }
      globalMsg("ok", `Exported ${res.count} unique pending question(s).`);
    });
    el("enrCopyBtn")?.addEventListener("click", async () => {
      const val = el("enrExportOut").value;
      if (!val) return;
      try { await navigator.clipboard.writeText(val); globalMsg("ok", "Exported JSON copied!"); }
      catch (_) { el("enrExportOut").select(); }
    });
    el("enrDownloadBtn")?.addEventListener("click", () => {
      const val = el("enrExportOut").value;
      if (!val) return;
      const blob = new Blob([val], { type: "application/json;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `qa-enrichment-${el("enrTargetSelect").value}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });

    el("enrImportInput").addEventListener("input", () => updateJsonPill("enrImportInput", "enrImportStatus", "Ready"));
    el("enrPasteBtn")?.addEventListener("click", async () => {
      try {
        const text = await navigator.clipboard.readText();
        el("enrImportInput").value = text;
        updateJsonPill("enrImportInput", "enrImportStatus", "Ready");
      } catch (_) {
        globalMsg("warn", "Clipboard access blocked — please press Ctrl+V inside the box.");
      }
    });
    el("enrUploadBtn")?.addEventListener("click", () => el("enrImportFile")?.click());
    el("enrImportFile")?.addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        el("enrImportInput").value = String(r.result || "");
        updateJsonPill("enrImportInput", "enrImportStatus", "Ready");
      };
      r.readAsText(f);
    });
    el("enrClearBtn")?.addEventListener("click", () => {
      el("enrImportInput").value = "";
      updateJsonPill("enrImportInput", "enrImportStatus", "Ready");
    });
    el("enrImportBtn").addEventListener("click", async () => {
      try {
        const items = extractJson(el("enrImportInput").value);
        const res = await apiPost({ action: "adminImportEnrichedQA", items });
        globalMsg("ok", `Updated ${res.updatedRows} QA-BANK row(s) and rebuilt trackers!`);
        loadOverview();
      } catch (e) { globalMsg("err", e.message); }
    });

    el("stSaveBtn").addEventListener("click", async () => {
      await apiPost({ action: "manageStudents", subAction: "upsert", rollNo: el("stRollInput").value, name: el("stNameInput").value, batch: el("stBatchInput").value, linkedEmails: el("stEmailsInput").value });
      globalMsg("ok", "Student saved.");
      loadOverview();
    });
    el("saveSettingsBtn").addEventListener("click", async () => {
      await apiPost({
        action: "updatePortalSettings",
        settings: {
          INSTITUTE_NAME: el("setInstInput").value,
          EXAM_DATE: el("setExamDateInput").value,
          ANNOUNCEMENT: el("setNoticeInput").value,
          ERROR_RECOVERY_XP: el("setErrXpInput").value,
          REQUIRE_ROSTER_AUTH: String(el("setStrictAuthChk").checked)
        }
      });
      globalMsg("ok", "Portal settings saved.");
    });
  }

  applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
  bindEvents();
})();
