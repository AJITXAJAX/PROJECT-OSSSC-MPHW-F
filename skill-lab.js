/* OSSSC MPHW(F) Practice Portal — Native M3 Skill Lab Module (skill-lab.js)
 * Zero iframes. 100% portal M3 tokens (Light & Dark). Always-visible sticky Back button.
 *
 * Skill Math:
 *   - 1-Digit (1-9) / 2-Digit (10-99) / 3-Digit (100-999)
 *   - Add, Sub, Mul, Div, Square, Cube, Square Root, Cube Root, Tables (1-20), Mixed
 *   - Untimed forward-stopwatch practice + Math Notes & HSC Formulas + SVG Progress Line Graph
 * Skill English:
 *   - Strictly database-backed from VOCAB-BANK (zero hardcoded words!)
 *   - Today's 5 Words dashboard + searchable All Words browser + Audio pronunciation
 *   - 6 Practice Drills (Eng Meaning, Odia Meaning, Odia Pron -> Spelling, Syn, Ant, Mixed)
 *   - HSC English Grammar Notes (10 core exam sections)
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
  const fmtNum = (n) => {
    const x = Number(n) || 0;
    return Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/\.?0+$/, "");
  };
  const mmss = (s) => {
    const v = Math.max(0, Math.floor(Number(s) || 0));
    return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
  };

  function bridge() { return window.OSSSC_APP || {}; }

  function showSkillScreen(id) {
    ["homeScreen", "examScreen", "resultScreen", "notesScreen", "practiceScreen", "practiceResultScreen",
     "skillMathRunScreen", "skillMathNotesScreen", "skillEngRunScreen", "skillEngNotesScreen"].forEach((sid) => {
      const n = $(sid);
      if (n) n.classList.toggle("active", sid === id);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function backToSkillLab() {
    stopMathTimer();
    stopEngTimer();
    showSkillScreen("homeScreen");
    if (typeof bridge().switchTab === "function") bridge().switchTab("skills");
  }

  async function syncXpToServer(trainer, mode, solved, wrong, elapsedSec) {
    const b = bridge();
    const stu = typeof b.getStudent === "function" ? b.getStudent() : null;
    const tot = solved + wrong;
    const acc = tot > 0 ? Math.round((solved / tot) * 1000) / 10 : 0;
    const localRec = {
      sessionId: `sk-${Date.now()}-${rand(100, 999)}`,
      timestamp: new Date().toISOString(),
      trainer,
      mode,
      solved,
      wrong,
      accuracy: acc,
      xpEarned: solved,
      elapsedSec: Math.max(0, Math.round(Number(elapsedSec) || 0))
    };
    // Instant 0ms local graph mirror
    appendLocalSkillSession(localRec);
    renderBothGraphs();

    if (!stu) return { synced: false, xpEarned: solved, msg: "Sign in to save Skill XP to Class Leaderboard." };
    const payload = {
      action: "recordSkillXp",
      rollNo: stu.rollNo,
      studentName: stu.name,
      sessionId: localRec.sessionId,
      trainer,
      mode,
      solved,
      wrong,
      elapsedSec: localRec.elapsedSec
    };
    try {
      const res = await b.apiPost(payload);
      if (res && res.ok) {
        const xp = Number(res.xpEarned) || 0;
        if (typeof b.onSkillXpUpdated === "function") b.onSkillXpUpdated(res.skillXp, xp);
        loadSkillHistory(true);
        return { synced: true, xpEarned: xp, msg: `+${fmtNum(xp)} Skill XP Synced ✓` };
      }
      throw new Error("Sync failed");
    } catch (_) {
      if (typeof b.enqueue === "function") b.enqueue(payload);
      return { synced: false, xpEarned: solved, msg: "Saved offline — will sync automatically." };
    }
  }

  /* ==================== SKILL HISTORY & SVG LINE GRAPHS ==================== */
  let mathHistory = [];
  let engHistory = [];
  let histRollLoaded = "";
  let mathGraphFilter = "all";
  let mathGraphMetric = "solved"; // "solved" | "accuracy"
  let engGraphFilter = "all";
  let engGraphMetric = "solved";

  function histStorageKey() {
    const stu = typeof bridge().getStudent === "function" ? bridge().getStudent() : null;
    return "ossscSkillHist_v1_" + (stu ? String(stu.rollNo || "").toUpperCase() : "ANON");
  }

  function loadLocalSkillHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(histStorageKey()) || "null");
      if (raw && typeof raw === "object") {
        if (Array.isArray(raw.mathSessions)) mathHistory = raw.mathSessions;
        if (Array.isArray(raw.englishSessions)) engHistory = raw.englishSessions;
      }
    } catch (_) {}
  }

  function saveLocalSkillHistory() {
    try {
      localStorage.setItem(histStorageKey(), JSON.stringify({
        mathSessions: mathHistory.slice(-50),
        englishSessions: engHistory.slice(-50)
      }));
    } catch (_) {}
  }

  function appendLocalSkillSession(rec) {
    if (rec.trainer === "mental_math") mathHistory.push(rec);
    else engHistory.push(rec);
    saveLocalSkillHistory();
  }

  async function loadSkillHistory(force) {
    loadLocalSkillHistory();
    renderBothGraphs();
    const stu = typeof bridge().getStudent === "function" ? bridge().getStudent() : null;
    const rollNo = stu ? String(stu.rollNo || "").toUpperCase() : "";
    if (!rollNo) return;
    if (!force && histRollLoaded === rollNo) return;
    try {
      const res = await bridge().apiGet({ action: "getSkillHistory", rollNo, limit: 50 });
      if (res && res.ok) {
        mathHistory = Array.isArray(res.mathSessions) ? res.mathSessions : [];
        engHistory = Array.isArray(res.englishSessions) ? res.englishSessions : [];
        histRollLoaded = rollNo;
        saveLocalSkillHistory();
        renderBothGraphs();
      }
    } catch (_) {}
  }

  function fmtShortDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  }

  function filterMathSessions(arr) {
    if (mathGraphFilter === "all") return arr;
    return arr.filter((s) => String(s.mode || "").toLowerCase().startsWith(mathGraphFilter));
  }

  function filterEngSessions(arr) {
    if (engGraphFilter === "all") return arr;
    return arr.filter((s) => String(s.mode || "").toLowerCase() === engGraphFilter);
  }

  function renderSkillLineChart(hostEl, sessions, opts) {
    if (!hostEl) return;
    const metric = opts.metric === "accuracy" ? "accuracy" : "solved";
    const n = sessions.length;
    if (!n) {
      hostEl.innerHTML = `<div class="sk-empty-state">
        <span class="sk-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        </span>
        <div class="title-small">No practice sessions yet</div>
        <div class="body-medium">Complete a practice session to plot your score trend here.</div>
      </div>`;
      return;
    }

    const totalSolved = sessions.reduce((a, s) => a + (Number(s.solved) || 0), 0);
    const bestScore = Math.max(...sessions.map((s) => Number(s.solved) || 0));
    const avgAcc = Math.round((sessions.reduce((a, s) => a + (Number(s.accuracy) || 0), 0) / n) * 10) / 10;

    const W = 560, H = 220, padL = 40, padR = 16, padT = 18, padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const vals = sessions.map((s) => metric === "accuracy" ? (Number(s.accuracy) || 0) : (Number(s.solved) || 0));
    const maxY = metric === "accuracy" ? 100 : Math.max(5, Math.ceil(Math.max(...vals) * 1.15 / 5) * 5);

    const xAt = (i) => n === 1 ? (padL + plotW / 2) : (padL + (i / (n - 1)) * plotW);
    const yAt = (v) => padT + plotH - (Math.max(0, Math.min(maxY, v)) / maxY) * plotH;

    const coords = vals.map((v, i) => ({ x: xAt(i), y: yAt(v), v, s: sessions[i], i }));
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const val = Math.round(maxY * f);
      const y = yAt(val);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="sk-grid-line"/>` +
        `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" class="sk-axis-txt">${metric === "accuracy" ? val + "%" : val}</text>`;
    }).join("");

    const step = n > 8 ? Math.ceil(n / 6) : 1;
    const xLabels = coords.filter((c, i) => i % step === 0 || i === n - 1).map((c) =>
      `<text x="${c.x}" y="${H - 10}" text-anchor="middle" class="sk-axis-txt">${esc(fmtShortDate(c.s.timestamp))} #${c.i + 1}</text>`
    ).join("");

    let shapeHtml = "";
    if (n === 1) {
      const c = coords[0];
      shapeHtml = `<line x1="${padL}" y1="${c.y}" x2="${W - padR}" y2="${c.y}" class="sk-ref-line"/>`;
    } else {
      const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
      const areaD = `${lineD} L${coords[n - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
      shapeHtml = `<path d="${areaD}" class="sk-area"/><path d="${lineD}" class="sk-line"/>`;
    }

    const dots = coords.map((c) =>
      `<g class="sk-pt${c.i === n - 1 ? " is-active" : ""}" data-sk-pt="${c.i}">
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="14" class="sk-hit"/>
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="5" class="sk-dot"/>
      </g>`
    ).join("");

    const readoutText = (s) =>
      `${fmtShortDate(s.timestamp)} • ${s.mode || s.trainer} • Solved: ${s.solved} • Wrong: ${s.wrong} • Accuracy: ${fmtNum(s.accuracy)}% • Time: ${mmss(s.elapsedSec)} • +${fmtNum(s.xpEarned)} XP`;

    const recentRows = sessions.slice(-5).reverse().map((s) =>
      `<div class="sk-recent-row">
        <div><strong>${esc(s.mode || s.trainer)}</strong><div class="label-small" style="color:var(--md-sys-color-on-surface-variant);">${esc(fmtShortDate(s.timestamp))} &bull; ${mmss(s.elapsedSec)}</div></div>
        <div class="tabular" style="text-align:right;"><strong>${s.solved}/${s.solved + s.wrong}</strong><div class="label-small" style="color:var(--md-sys-color-on-surface-variant);">${fmtNum(s.accuracy)}% &bull; +${fmtNum(s.xpEarned)} XP</div></div>
      </div>`
    ).join("");

    hostEl.innerHTML = `
      <div class="kpi-grid" style="margin-bottom:12px;">
        <div class="kpi-tile"><span class="kpi-label">Sessions</span><span class="kpi-value tabular">${n}</span></div>
        <div class="kpi-tile"><span class="kpi-label">Total Solved</span><span class="kpi-value tabular">${totalSolved}</span></div>
        <div class="kpi-tile primary"><span class="kpi-label">Best Score</span><span class="kpi-value tabular">${bestScore}</span></div>
        <div class="kpi-tile success"><span class="kpi-label">Avg Acc</span><span class="kpi-value tabular">${fmtNum(avgAcc)}%</span></div>
      </div>
      <div class="sk-chart-frame">
        <div class="sk-readout tabular" id="${esc(opts.readoutId)}">${esc(readoutText(sessions[n - 1]))}</div>
        <div class="sk-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" class="sk-svg" role="img" aria-label="${esc(opts.label || "Progress graph")}">
            ${ticks}
            ${shapeHtml}
            ${dots}
            ${xLabels}
          </svg>
        </div>
      </div>
      <details class="sk-recent-details">
        <summary class="label-medium" style="cursor:pointer;padding:8px 0;">Recent Sessions (Latest ${Math.min(5, n)})</summary>
        <div class="sk-recent-list">${recentRows}</div>
      </details>`;

    const rd = $(opts.readoutId);
    const selectPt = (idx) => {
      const s = sessions[idx];
      if (!s || !rd) return;
      rd.textContent = readoutText(s);
      hostEl.querySelectorAll(".sk-pt").forEach((g) => g.classList.toggle("is-active", Number(g.dataset.skPt) === idx));
    };
    hostEl.querySelectorAll(".sk-pt").forEach((g) => {
      const idx = Number(g.dataset.skPt);
      g.addEventListener("click", () => selectPt(idx));
      g.addEventListener("mouseenter", () => selectPt(idx));
    });
  }

  function renderBothGraphs() {
    renderSkillLineChart($("smGraphHost"), filterMathSessions(mathHistory), {
      metric: mathGraphMetric, readoutId: "smGraphReadout", label: "Math Progress Graph"
    });
    renderSkillLineChart($("seGraphHost"), filterEngSessions(engHistory), {
      metric: engGraphMetric, readoutId: "seGraphReadout", label: "English Progress Graph"
    });
  }

  /* ==================== SKILL LAB HOME ==================== */
  let activeSubTab = "math";
  let mathDigits = 1;       // 1 | 2 | 3
  let mathOp = "mixed";     // add|sub|mul|div|sq|cb|sqrt|cbrt|tables|mixed
  let mathTablesSel = [];   // [] = 1-20, else specific numbers
  let mathTimer = null;
  let mathElapsedSec = 0;
  let mathSolved = 0;
  let mathWrong = 0;
  let mathStreak = 0;
  let mathExpected = 0;
  let mathActive = false;

  // Vocab state (strictly from VOCAB-BANK API)
  let vocabData = null; // { todayDate, totalCount, todayWords, words }
  let vocabLoading = false;
  let engPool = "all";  // "all" | "today"
  let engMode = "en_meaning"; // en_meaning|od_meaning|od_spelling|syn|ant|mixed
  let engTimer = null;
  let engElapsedSec = 0;
  let engSolved = 0;
  let engWrong = 0;
  let engIdx = 0;
  let engQueue = [];
  let engLocked = false;
  let engActive = false;
  let engTableShowAll = false;

  function switchSkillSubTab(tab) {
    const t = tab === "podcasts" ? "podcast" : (tab === "math" || tab === "english" || tab === "podcast" ? tab : activeSubTab);
    activeSubTab = t;
    document.querySelectorAll("[data-skill-sub]").forEach((b) => {
      const on = b.dataset.skillSub === t;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    const pm = $("skillMathPane"), pe = $("skillEngPane"), pp = $("skillPodcastPane");
    if (pm) pm.style.display = t === "math" ? "block" : "none";
    if (pe) pe.style.display = t === "english" ? "block" : "none";
    if (pp) pp.style.display = t === "podcast" ? "block" : "none";
    if (t === "math" || t === "english") loadSkillHistory(false);
    if (t === "english" && !vocabData) loadVocab(false);
    if (t === "podcast") window.PodcastLab?.load?.(false);
  }

  /* ==================== SKILL MATH ==================== */
  function renderTablePicker() {
    const row = $("smDigitRow"), tWrap = $("smTablePicker");
    const isTables = mathOp === "tables";
    if (row) row.style.display = isTables ? "none" : "flex";
    if (tWrap) tWrap.style.display = isTables ? "block" : "none";
    if (!isTables || !tWrap) return;
    const nums = Array.from({ length: 20 }, (_, i) => i + 1);
    const chipHtml = nums.map((n) => {
      const active = mathTablesSel.includes(n);
      return `<button type="button" class="chip-btn sm-tbl-num ${active ? "active" : ""}" data-tbl-n="${n}">${n}</button>`;
    }).join("");
    tWrap.innerHTML = `
      <div class="label-small" style="margin-bottom:6px;color:var(--md-sys-color-on-surface-variant);">Select tables (none selected = All 1–20):</div>
      <div class="chip-row" style="margin-bottom:8px;">
        <button type="button" class="chip-btn" data-tbl-preset="all">All 1–20</button>
        <button type="button" class="chip-btn" data-tbl-preset="2-10">2–10</button>
        <button type="button" class="chip-btn" data-tbl-preset="11-20">11–20</button>
      </div>
      <div class="sm-tbl-grid">${chipHtml}</div>`;
    tWrap.querySelectorAll("[data-tbl-preset]").forEach((b) => b.addEventListener("click", () => {
      const p = b.dataset.tblPreset;
      if (p === "all") mathTablesSel = [];
      else if (p === "2-10") mathTablesSel = [2,3,4,5,6,7,8,9,10];
      else mathTablesSel = [11,12,13,14,15,16,17,18,19,20];
      renderTablePicker();
      updateLaunchPreviews();
    }));
    tWrap.querySelectorAll("[data-tbl-n]").forEach((b) => b.addEventListener("click", () => {
      const n = Number(b.dataset.tblN);
      if (mathTablesSel.includes(n)) mathTablesSel = mathTablesSel.filter((x) => x !== n);
      else mathTablesSel.push(n);
      renderTablePicker();
      updateLaunchPreviews();
    }));
  }

  function genMathRange(d) {
    if (d === 1) return [1, 9];
    if (d === 2) return [10, 99];
    return [100, 999];
  }

  function generateMathPrompt() {
    let op = mathOp;
    if (op === "mixed") op = ["add", "sub", "mul", "div"][rand(0, 3)];
    const [lo, hi] = genMathRange(mathDigits);
    let a, b, text, ans;

    if (op === "tables") {
      const pool = mathTablesSel.length ? mathTablesSel : Array.from({ length: 20 }, (_, i) => i + 1);
      a = pool[rand(0, pool.length - 1)];
      b = rand(1, 10);
      text = `${a} × ${b}`;
      ans = a * b;
    } else if (op === "add") {
      a = rand(lo, hi); b = rand(lo, hi);
      text = `${a} + ${b}`; ans = a + b;
    } else if (op === "sub") {
      a = rand(lo, hi); b = rand(lo, hi);
      if (b > a) { const t = a; a = b; b = t; }
      text = `${a} − ${b}`; ans = a - b;
    } else if (op === "mul") {
      a = rand(lo, hi);
      b = mathDigits === 1 ? rand(2, 9) : (mathDigits === 2 ? rand(2, 19) : rand(2, 25));
      text = `${a} × ${b}`; ans = a * b;
    } else if (op === "div") {
      const divLo = mathDigits === 1 ? 2 : (mathDigits === 2 ? 2 : 5);
      const divHi = mathDigits === 1 ? 9 : (mathDigits === 2 ? 12 : 25);
      b = rand(divLo, divHi);
      ans = rand(lo, Math.max(lo, Math.floor(hi / (mathDigits === 3 ? 4 : 1))));
      a = b * ans;
      text = `${a} ÷ ${b}`;
    } else if (op === "sq") {
      const [slo, shi] = mathDigits === 1 ? [1, 9] : (mathDigits === 2 ? [10, 30] : [31, 99]);
      a = rand(slo, shi);
      text = `${a}²`; ans = a * a;
    } else if (op === "sqrt") {
      const [slo, shi] = mathDigits === 1 ? [1, 9] : (mathDigits === 2 ? [10, 30] : [31, 99]);
      ans = rand(slo, shi);
      text = `√${ans * ans}`;
    } else if (op === "cb") {
      const [clo, chi] = mathDigits === 1 ? [1, 9] : (mathDigits === 2 ? [10, 20] : [21, 30]);
      a = rand(clo, chi);
      text = `${a}³`; ans = a * a * a;
    } else {
      const [clo, chi] = mathDigits === 1 ? [1, 9] : (mathDigits === 2 ? [10, 20] : [21, 30]);
      ans = rand(clo, chi);
      text = `∛${ans * ans * ans}`;
    }
    return { text, ans };
  }

  function stopMathTimer() {
    if (mathTimer) { clearInterval(mathTimer); mathTimer = null; }
  }

  function nextMathQ() {
    const q = generateMathPrompt();
    mathExpected = q.ans;
    $("smQBox").textContent = q.text;
    const inp = $("smAnsIn");
    if (inp) { inp.value = ""; inp.focus(); }
  }

  function updateMathPills() {
    const tot = mathSolved + mathWrong;
    const acc = tot > 0 ? Math.round((mathSolved / tot) * 100) : 0;
    $("smSolvedPill").textContent = `Solved (+${mathSolved} XP)`;
    $("smWrongPill").textContent = `Wrong: ${mathWrong}`;
    $("smAccPill").textContent = `Acc: ${acc}%`;
  }

  function startMathSprint() {
    mathSolved = 0; mathWrong = 0; mathActive = true; mathElapsedSec = 0;
    $("smRunBody").style.display = "block";
    $("smSummaryCard").style.display = "none";
    const opLbl = { add: "Addition", sub: "Subtraction", mul: "Multiply", div: "Division", sq: "Squares", cb: "Cubes", sqrt: "Square Root", cbrt: "Cube Root", tables: "Tables 1–20", mixed: "Mixed" }[mathOp] || "Math";
    $("smRunTitle").textContent = `${opLbl} (${mathOp === "tables" ? "Tables" : mathDigits + "-Digit"})`;
    $("smTimerPill").textContent = "Elapsed 00:00";
    updateMathPills();
    showSkillScreen("skillMathRunScreen");
    window.PortalFX?.sfx?.start();
    mathStreak = 0;
    nextMathQ();
    stopMathTimer();
    mathTimer = setInterval(() => {
      mathElapsedSec++;
      $("smTimerPill").textContent = `Elapsed ${mmss(mathElapsedSec)}`;
    }, 1000);
  }

  function submitMathAnswer() {
    if (!mathActive) return;
    const inp = $("smAnsIn");
    const raw = String(inp ? inp.value : "").trim();
    if (raw === "") return;
    const card = $("smRunCard");
    if (Number(raw) === mathExpected) {
      mathSolved++;
      mathStreak = Math.min(20, mathStreak + 1);
      window.PortalFX?.sfx?.correct(mathStreak);
      window.PortalFX?.burst($("smQBox") || card, "correct");
      window.PortalFX?.floatTag?.($("smQBox") || card, mathStreak >= 3 ? `+1 XP • ${mathStreak}x!` : "+1 XP", "success");
      if (mathStreak > 0 && mathStreak % 5 === 0) window.PortalFX?.sfx?.streakMilestone?.();
      if (card) { card.classList.remove("flash-bad"); card.classList.add("flash-ok"); setTimeout(() => card.classList.remove("flash-ok"), 220); }
    } else {
      mathWrong++;
      mathStreak = 0;
      window.PortalFX?.sfx?.wrong();
      window.PortalFX?.burst($("smQBox") || card, "wrong");
      window.PortalFX?.floatTag?.($("smQBox") || card, "Wrong", "error");
      if (card) { card.classList.remove("flash-ok"); card.classList.add("flash-bad"); setTimeout(() => card.classList.remove("flash-bad"), 260); }
    }
    updateMathPills();
    nextMathQ();
  }

  async function finishMathSprint() {
    if (!mathActive) return;
    mathActive = false;
    stopMathTimer();
    const tot = mathSolved + mathWrong;
    if (tot === 0) { backToSkillLab(); return; }
    const acc = Math.round((mathSolved / tot) * 100);
    window.PortalFX?.sfx?.fanfare();
    if (mathSolved >= 10 || (mathSolved >= 5 && acc >= 90)) window.PortalFX?.confetti?.({ count: 65 });
    $("smRunBody").style.display = "none";
    $("smSummaryCard").style.display = "block";
    $("smSumSolved").textContent = String(mathSolved);
    $("smSumWrong").textContent = String(mathWrong);
    $("smSumAcc").textContent = `${acc}%`;
    if ($("smSumTime")) $("smSumTime").textContent = mmss(mathElapsedSec);
    $("smSumXp").textContent = `+${mathSolved} XP`;
    const syncNode = $("smSumSyncMsg");
    const modeLabel = mathOp === "tables"
      ? `tables | ${mathTablesSel.length ? mathTablesSel.join(",") : "1-20"}`
      : `${mathOp} | ${mathDigits}-digit`;
    syncNode.textContent = "Syncing Skill XP...";
    const res = await syncXpToServer("mental_math", modeLabel, mathSolved, mathWrong, mathElapsedSec);
    if (mathSolved >= 10 || mathSolved >= 1) window.StudyCoach?.markTaskDone?.("speed_math");
    syncNode.textContent = res.msg;
  }

  /* ==================== MATH NOTES & FORMULAS ==================== */
  let mathTblFilter = "all";
  function renderMathNotesTables() {
    const grid = $("smNotesTablesGrid");
    if (!grid) return;
    const start = mathTblFilter === "11-20" ? 11 : 1;
    const end = mathTblFilter === "1-10" ? 10 : 20;
    let html = "";
    for (let n = start; n <= end; n++) {
      const rows = Array.from({ length: 10 }, (_, k) => `<div>${n} × ${k + 1} = <strong>${n * (k + 1)}</strong></div>`).join("");
      html += `<div class="sm-table-card"><div class="sm-table-head">Table of ${n}</div><div class="sm-table-rows tabular">${rows}</div></div>`;
    }
    grid.innerHTML = html;
  }

  function renderMathNotes() {
    renderMathNotesTables();
    const sq = $("smNotesSquares"), cb = $("smNotesCubes");
    if (sq) sq.innerHTML = Array.from({ length: 20 }, (_, i) => `<div class="sm-mini-cell tabular"><span>${i + 1}²</span><strong>${(i + 1) ** 2}</strong></div>`).join("");
    if (cb) cb.innerHTML = Array.from({ length: 20 }, (_, i) => `<div class="sm-mini-cell tabular"><span>${i + 1}³</span><strong>${(i + 1) ** 3}</strong></div>`).join("");
    const frm = $("smNotesFormulas");
    if (frm && !frm.innerHTML.trim()) {
      const sections = [
        ["BODMAS, Indices & Surds", ["Order: Brackets → Orders → Division/Multiplication → Addition/Subtraction", "aᵐ × aⁿ = aᵐ⁺ⁿ | aᵐ ÷ aⁿ = aᵐ⁻ⁿ | (aᵐ)ⁿ = aᵐⁿ | a⁰ = 1", "√(ab) = √a × √b | √(a/b) = √a / √b"]],
        ["Fraction ↔ Percentage Table", ["1/2 = 50% | 1/3 = 33.33% | 1/4 = 25% | 1/5 = 20% | 1/6 = 16.67% | 1/7 = 14.28%", "1/8 = 12.5% | 1/9 = 11.11% | 1/10 = 10% | 1/11 = 9.09% | 1/12 = 8.33% | 1/16 = 6.25% | 1/20 = 5%", "Successive % change: A + B + (AB/100)"]],
        ["Profit, Loss, Discount & Faulty Weight", ["Profit% = (SP − CP)/CP × 100 | Loss% = (CP − SP)/CP × 100", "Discount% = (MP − SP)/MP × 100", "Faulty Weight Profit% = (True − False) / False × 100%"]],
        ["Simple & Compound Interest", ["SI = (P × R × T) / 100 (Leap year = 366 days exact!)", "CI Amount = P × (1 + R/100)ⁿ", "CI − SI for 2 years = P × (R/100)²"]],
        ["Ratio, Proportion & Partnership", ["Mean proportional of a, b = √(ab)", "Third proportional = b² / a | Fourth proportional = (b × c) / a", "Partnership profit share ∝ Capital × Time"]],
        ["Averages, Weighted Avg & Alligation", ["Average = Sum / Count | Weighted Avg = (n₁A₁ + n₂A₂)/(n₁ + n₂)", "Alligation ratio: (Dearer − Mean) : (Mean − Cheaper)"]],
        ["Time, Speed, Distance, Trains & Boats", ["km/h → m/s: × 5/18 | m/s → km/h: × 18/5", "Average speed (equal dist) = 2xy / (x + y)", "Boat downstream = B + S | Upstream = B − S", "Circular track meeting time = Track / Relative Speed"]],
        ["Time & Work, Pipes, HCF × LCM", ["1 day work = 1/n | Combined = (ab)/(a + b)", "M₁D₁H₁ / W₁ = M₂D₂H₂ / W₂", "HCF × LCM = Product of 2 numbers"]],
        ["Linear Equations & Ages", ["No solution: a₁/a₂ = b₁/b₂ ≠ c₁/c₂ | Unique: a₁/a₂ ≠ b₁/b₂", "Infinite solutions: a₁/a₂ = b₁/b₂ = c₁/c₂"]],
        ["2D & 3D Mensuration", ["Triangle Heron's: √[s(s−a)(s−b)(s−c)] where s=(a+b+c)/2", "Rectangle: Area=lb, Perim=2(l+b) | Square: a², 4a | Circle: πr², 2πr", "Cube: V=a³, TSA=6a² | Cuboid: V=lbh, TSA=2(lb+bh+hl)", "Cylinder: V=πr²h, CSA=2πrh | Cone: V=⅓πr²h, CSA=πrl", "Sphere: V=⁴⁄₃πr³, SA=4πr² | Hemisphere: V=⅔πr³, TSA=3πr²"]],
        ["Statistics", ["Mean = Σx / n | Median = middle value (ordered)", "Grouped Mode = L + [(f₁ − f₀) / (2f₁ − f₀ − f₂)] × h", "Empirical rule: Mode = 3 Median − 2 Mean"]]
      ];
      frm.innerHTML = sections.map(([title, lines]) =>
        `<article class="note-section-card accent-primary"><h3 class="note-sec-title">${esc(title)}</h3><ul class="note-list">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></article>`
      ).join("");
    }
  }

  /* ==================== SKILL ENGLISH (VOCAB-BANK + FEMALE/MALE VOICE) ==================== */
  const VOICE_KEY = "ossscVocabVoiceGender";
  let cachedVoices = [];
  let voiceGender = "female";
  try { voiceGender = localStorage.getItem(VOICE_KEY) === "male" ? "male" : "female"; } catch (_) {}

  function refreshVoices() {
    try {
      if ("speechSynthesis" in window) {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length) cachedVoices = list;
      }
    } catch (_) {}
  }
  refreshVoices();
  try {
    if ("speechSynthesis" in window && typeof window.speechSynthesis.onvoiceschanged !== "undefined") {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
  } catch (_) {}

  function pickBestSpeechVoice(gender) {
    refreshVoices();
    const enVoices = cachedVoices.filter((v) => /^en/i.test(v.lang || ""));
    if (!enVoices.length) return null;
    const langRank = (v) => {
      const l = String(v.lang || "").toLowerCase();
      if (l.startsWith("en-in")) return 0;
      if (l.startsWith("en-gb")) return 1;
      if (l.startsWith("en-us")) return 2;
      return 3;
    };
    const femRe = /female|neerja|heera|veena|samantha|zira|aria|jenny|hazel|karen|moira|tessa|serena|susan|eva|en-in-x-ena|en-in-x-enc|en-in-x-ahp/i;
    const maleRe = /male|prabhat|ravi|rishi|david|mark|george|daniel|guy|james|en-in-x-end|en-in-x-ene/i;
    const matches = enVoices.filter((v) => {
      const id = `${v.name || ""} ${v.voiceURI || ""}`;
      if (gender === "female") return femRe.test(id) && !/\bmale\b/i.test(id);
      return maleRe.test(id) && !/female/i.test(id);
    });
    const pool = matches.length ? matches : enVoices;
    pool.sort((a, b) => langRank(a) - langRank(b));
    return { voice: pool[0], exactMatch: matches.length > 0 };
  }

  function syncVoiceButtons() {
    document.querySelectorAll("[data-voice-gender]").forEach((b) => {
      const on = b.dataset.voiceGender === voiceGender;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function setVoiceGender(g) {
    voiceGender = g === "male" ? "male" : "female";
    try { localStorage.setItem(VOICE_KEY, voiceGender); } catch (_) {}
    syncVoiceButtons();
    const sample = (vocabData && vocabData.todayWords && vocabData.todayWords[0]) ? vocabData.todayWords[0].word : "Voice updated";
    speakWord(sample);
  }

  function speakWord(w) {
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(w || ""));
        const picked = pickBestSpeechVoice(voiceGender);
        u.lang = (picked && picked.voice && picked.voice.lang) || "en-IN";
        u.rate = 0.88;
        if (picked && picked.voice) u.voice = picked.voice;
        u.pitch = (picked && picked.exactMatch) ? 1.0 : (voiceGender === "female" ? 1.12 : 0.90);
        window.speechSynthesis.speak(u);
      }
    } catch (_) {}
  }

  async function loadVocab(force) {
    if (vocabLoading) return;
    if (vocabData && !force) { renderVocabDashboard(); return; }
    vocabLoading = true;
    const host = $("seTodayWords");
    if (host) host.innerHTML = `<div class="m3-skel skel-card"></div><div class="m3-skel skel-card"></div>`;
    try {
      const res = await bridge().apiGet({ action: "getVocabBank" });
      if (!res || !res.ok) throw new Error((res && res.error) || "Could not load VOCAB-BANK.");
      vocabData = res;
      renderVocabDashboard();
    } catch (err) {
      if (host) host.innerHTML = `<div class="empty-state">${esc(err.message || "Failed to load VOCAB-BANK.")}</div>`;
    } finally {
      vocabLoading = false;
    }
  }

  function wordCardHtml(w) {
    const syn = (w.synonyms || []).map((x) => `<span class="tonal-pill success">${esc(x)}</span>`).join("");
    const ant = (w.antonyms || []).map((x) => `<span class="tonal-pill error">${esc(x)}</span>`).join("");
    const sents = (w.sentences || []).map((s) => `<li>${esc(s)}</li>`).join("");
    return `<article class="voc-card">
      <div class="voc-top">
        <div>
          <div class="voc-word">${esc(w.word)}</div>
          <div class="voc-pron voc-odia">${esc(w.odiaPronunciation)}</div>
        </div>
        <button type="button" class="voc-audio-btn" data-speak="${esc(w.word)}" aria-label="Pronounce ${esc(w.word)}" title="Listen">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
        </button>
      </div>
      <div class="voc-mean"><strong>EN:</strong> ${esc(w.englishMeaning)}</div>
      <div class="voc-mean voc-odia"><strong>ଓଡ଼ିଆ:</strong> ${esc(w.odiaMeaning)}</div>
      ${syn || ant ? `<div class="voc-chips">${syn}${ant}</div>` : ""}
      ${sents ? `<ol class="voc-sents">${sents}</ol>` : ""}
    </article>`;
  }

  function renderVocabDashboard() {
    const meta = $("seVocabMeta"), todayHost = $("seTodayWords"), allHost = $("seAllWordsList"), allWrap = $("seAllWordsWrap");
    if (!vocabData) return;
    if (meta) meta.textContent = `${vocabData.todayDate || ""} • ${vocabData.todayWords.length} Words for Today • ${vocabData.totalCount} total in VOCAB-BANK`;
    if ($("seAllCount")) $("seAllCount").textContent = String(vocabData.totalCount || 0);

    if (!vocabData.totalCount) {
      if (todayHost) todayHost.innerHTML = `<div class="empty-state">No words in <strong>VOCAB-BANK</strong> yet.<br/>Upload vocab JSON via <em>OSSSC Portal Admin → Studio → Vocab</em>.</div>`;
      if (allWrap) allWrap.style.display = "none";
      return;
    }
    if (todayHost) {
      todayHost.innerHTML = (vocabData.todayWords || []).map(wordCardHtml).join("");
      todayHost.querySelectorAll("[data-speak]").forEach((b) => b.addEventListener("click", () => speakWord(b.dataset.speak)));
    }
    if (allWrap) allWrap.style.display = "block";
    renderAllVocabSearch();
  }

  function renderAllVocabSearch() {
    const host = $("seAllWordsList"), inp = $("seSearchInput");
    if (!host || !vocabData) return;
    const q = String(inp ? inp.value : "").trim().toLowerCase();
    const list = (vocabData.words || []).filter((w) =>
      !q || w.word.toLowerCase().includes(q) || w.englishMeaning.toLowerCase().includes(q) || w.odiaMeaning.toLowerCase().includes(q)
    );
    const shown = engTableShowAll ? list : list.slice(0, 12);
    host.innerHTML = shown.map(wordCardHtml).join("") || `<div class="empty-state">No matching words.</div>`;
    host.querySelectorAll("[data-speak]").forEach((b) => b.addEventListener("click", () => speakWord(b.dataset.speak)));
  }

  function stopEngTimer() { if (engTimer) { clearInterval(engTimer); engTimer = null; } }

  function pickDistractors(correctText, poolArr, count) {
    const clean = correctText.trim().toLowerCase();
    const cand = Array.from(new Set(poolArr.map((x) => String(x || "").trim()).filter((x) => x && x.toLowerCase() !== clean)));
    cand.sort(() => Math.random() - 0.5);
    return cand.slice(0, count);
  }

  function buildEngQuestion(w, allWords) {
    let kind = engMode;
    if (kind === "mixed") {
      const avail = ["en_meaning", "od_meaning", "od_spelling"];
      if ((w.synonyms || []).length) avail.push("syn");
      if ((w.antonyms || []).length) avail.push("ant");
      kind = avail[rand(0, avail.length - 1)];
    }
    if (kind === "od_spelling") return { kind, word: w, prompt: w.odiaPronunciation, sub: `${w.odiaMeaning} • ${w.englishMeaning}` };
    if (kind === "od_meaning") {
      const dist = pickDistractors(w.odiaMeaning, allWords.map((x) => x.odiaMeaning), 3);
      return { kind, word: w, prompt: w.word, answer: w.odiaMeaning, options: [w.odiaMeaning, ...dist].sort(() => Math.random() - 0.5) };
    }
    if (kind === "syn" && (w.synonyms || []).length) {
      const ans = w.synonyms[0];
      const pool = allWords.filter((x) => x.word !== w.word).flatMap((x) => [x.word, ...(x.synonyms || [])]);
      const dist = pickDistractors(ans, pool, 3);
      return { kind, word: w, prompt: w.word, answer: ans, options: [ans, ...dist].sort(() => Math.random() - 0.5) };
    }
    if (kind === "ant" && (w.antonyms || []).length) {
      const ans = w.antonyms[0];
      const pool = allWords.filter((x) => x.word !== w.word).flatMap((x) => [x.word, ...(x.antonyms || [])]);
      const dist = pickDistractors(ans, pool, 3);
      return { kind, word: w, prompt: w.word, answer: ans, options: [ans, ...dist].sort(() => Math.random() - 0.5) };
    }
    const dist = pickDistractors(w.englishMeaning, allWords.map((x) => x.englishMeaning), 3);
    return { kind: "en_meaning", word: w, prompt: w.word, answer: w.englishMeaning, options: [w.englishMeaning, ...dist].sort(() => Math.random() - 0.5) };
  }

  function startEngDrill() {
    if (!vocabData || !vocabData.totalCount) {
      alert("VOCAB-BANK is empty! Upload words via OSSSC Portal Admin → Studio → Vocab.");
      return;
    }
    const basePool = engPool === "today" && vocabData.todayWords.length ? vocabData.todayWords : vocabData.words;
    if (engMode !== "od_spelling" && vocabData.words.length < 4) {
      alert("Add at least 4 words to VOCAB-BANK for matching drills. Spelling drill works with 1+ words!");
      return;
    }
    engQueue = basePool.slice().sort(() => Math.random() - 0.5);
    engIdx = 0; engSolved = 0; engWrong = 0; engElapsedSec = 0; engActive = true;
    $("seRunBody").style.display = "block";
    $("seSummaryCard").style.display = "none";
    const labels = { en_meaning: "English Meaning", od_meaning: "Odia Meaning", od_spelling: "Odia → Spelling", syn: "Synonym Match", ant: "Antonym Match", mixed: "Mixed All 5" };
    $("seRunTitle").textContent = labels[engMode] || "Vocab Drill";
    $("seTimerPill").textContent = "Elapsed 00:00";
    showSkillScreen("skillEngRunScreen");
    renderEngQ();
    stopEngTimer();
    engTimer = setInterval(() => {
      engElapsedSec++;
      $("seTimerPill").textContent = `Elapsed ${mmss(engElapsedSec)}`;
    }, 1000);
  }

  function updateEngPills() {
    const tot = engSolved + engWrong;
    const acc = tot > 0 ? Math.round((engSolved / tot) * 100) : 0;
    $("seSolvedPill").textContent = `Solved (+${engSolved} XP)`;
    $("seWrongPill").textContent = `Wrong: ${engWrong}`;
    $("seAccPill").textContent = `Acc: ${acc}%`;
  }

  function renderEngQ() {
    engLocked = false;
    updateEngPills();
    const w = engQueue[engIdx % engQueue.length];
    const q = buildEngQuestion(w, vocabData.words);
    const body = $("seQBody");
    const kindLbl = { en_meaning: "Choose the English Meaning", od_meaning: "Choose the Odia Meaning", od_spelling: "Write the English Spelling", syn: "Choose a Synonym", ant: "Choose an Antonym" }[q.kind];
    $("seKindPill").textContent = kindLbl;
    $("seFeedback").style.display = "none";
    $("seNextBtn").style.display = "none";

    if (q.kind === "od_spelling") {
      body.innerHTML = `
        <div class="voc-drill-prompt voc-odia">${esc(q.prompt)}</div>
        <div class="label-medium" style="text-align:center;color:var(--md-sys-color-on-surface-variant);margin-bottom:10px;">${esc(q.sub)} • ${w.word.length} letters</div>
        <div style="display:flex;gap:8px;justify-content:center;margin-bottom:10px;">
          <button type="button" class="btn btn-tonal btn-compact" id="seSpeakBtn">Audio Hint</button>
        </div>
        <input type="text" id="seSpellIn" class="search-input" placeholder="Type exact English spelling..." autocomplete="off" autocapitalize="none" style="text-align:center;font-size:18px;font-weight:700;min-height:52px;" />
        <button type="button" class="btn btn-filled" id="seCheckSpellBtn" style="width:100%;margin-top:10px;">Check Spelling</button>`;
      $("seSpeakBtn").addEventListener("click", () => speakWord(w.word));
      const check = () => {
        if (engLocked) return;
        const val = String($("seSpellIn").value || "").trim().toLowerCase();
        if (!val) return;
        engLocked = true;
        const ok = val === w.word.toLowerCase();
        if (ok) { engSolved++; window.PortalFX?.sfx?.correct(1); window.PortalFX?.burst($("seCheckSpellBtn"), "correct"); }
        else { engWrong++; window.PortalFX?.sfx?.wrong(); window.PortalFX?.burst($("seSpellIn"), "wrong"); }
        showEngFeedback(ok, w);
      };
      $("seCheckSpellBtn").addEventListener("click", check);
      $("seSpellIn").addEventListener("keydown", (e) => { if (e.key === "Enter") check(); });
      $("seSpellIn").focus();
    } else {
      body.innerHTML = `
        <div class="voc-drill-prompt">${esc(q.prompt)}</div>
        <div style="text-align:center;margin-bottom:12px;">
          <button type="button" class="btn btn-tonal btn-compact" id="seSpeakBtn">Audio</button>
        </div>
        <div class="options-list" id="seOptsWrap">${q.options.map((opt, i) =>
          `<button type="button" class="opt-card" data-se-opt="${esc(opt)}"><span class="opt-badge">${String.fromCharCode(65 + i)}</span><span>${esc(opt)}</span></button>`
        ).join("")}</div>`;
      $("seSpeakBtn").addEventListener("click", () => speakWord(w.word));
      $("seOptsWrap").querySelectorAll("[data-se-opt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (engLocked) return;
          engLocked = true;
          const ok = btn.dataset.seOpt.trim().toLowerCase() === q.answer.trim().toLowerCase();
          if (ok) { engSolved++; btn.classList.add("is-correct"); window.PortalFX?.sfx?.correct(1); window.PortalFX?.burst(btn, "correct"); }
          else {
            engWrong++; btn.classList.add("is-wrong");
            window.PortalFX?.sfx?.wrong();
            window.PortalFX?.burst(btn, "wrong");
            $("seOptsWrap").querySelectorAll("[data-se-opt]").forEach((x) => {
              if (x.dataset.seOpt.trim().toLowerCase() === q.answer.trim().toLowerCase()) x.classList.add("is-correct");
            });
          }
          showEngFeedback(ok, w);
        });
      });
    }
  }

  function showEngFeedback(ok, w) {
    updateEngPills();
    const fb = $("seFeedback");
    fb.className = `ut-result-banner ${ok ? "is-correct" : "is-wrong"}`;
    fb.innerHTML = `<strong>${ok ? "Correct! (+1 XP)" : `Incorrect — Correct word: ${esc(w.word)}`}</strong><br/>` +
      `<span>${esc(w.odiaPronunciation)} • ${esc(w.odiaMeaning)}</span>` +
      (w.sentences && w.sentences[0] ? `<div style="margin-top:4px;font-size:12.5px;">"${esc(w.sentences[0])}"</div>` : "");
    fb.style.display = "block";
    $("seNextBtn").style.display = "inline-flex";
  }

  async function finishEngDrill() {
    if (!engActive) return;
    engActive = false;
    stopEngTimer();
    const tot = engSolved + engWrong;
    if (tot === 0) { backToSkillLab(); return; }
    const acc = Math.round((engSolved / tot) * 100);
    $("seRunBody").style.display = "none";
    $("seSummaryCard").style.display = "block";
    $("seSumSolved").textContent = String(engSolved);
    $("seSumWrong").textContent = String(engWrong);
    $("seSumAcc").textContent = `${acc}%`;
    if ($("seSumTime")) $("seSumTime").textContent = mmss(engElapsedSec);
    $("seSumXp").textContent = `+${engSolved} XP`;
    const modeMap = { en_meaning: "english_meaning", od_meaning: "odia_meaning", od_spelling: "odia_spelling", syn: "synonym", ant: "antonym", mixed: "mixed" };
    const syncNode = $("seSumSyncMsg");
    syncNode.textContent = "Syncing Skill XP...";
    const res = await syncXpToServer("english_vocab", modeMap[engMode] || engMode, engSolved, engWrong, engElapsedSec);
    if (tot >= 1) window.StudyCoach?.markTaskDone?.("english_vocab");
    syncNode.textContent = res.msg;
  }

  function renderEngGrammarNotes() {
    const host = $("seGrammarNotesBody");
    if (!host || host.innerHTML.trim()) return;
    const sections = [
      ["1. Parts of Speech", ["Noun, Pronoun, Verb, Adjective (describes noun), Adverb (describes verb/adj).", "Example: 'He is a <b>fast</b> runner' (Adjective) vs 'He runs <b>fast</b>' (Adverb). — ଓଡ଼ିଆ: କ୍ରିୟାକୁ ବର୍ଣ୍ଣନା କଲେ Adverb।"]],
      ["2. Articles (a / an / the)", ["Use <b>an</b> before vowel SOUNDS: an honest man, an hour, an MBA.", "Use <b>a</b> before consonant SOUNDS: a university, a European, a one-rupee coin.", "Use <b>the</b> for superlatives (the best), unique objects, rivers, and specific nouns."]],
      ["3. Tenses & Time Markers", ["Yesterday / last month / ago → Simple Past (V₂).", "Since (point of time: since 2020) vs For (duration: for 3 hours) → Perfect / Perfect Continuous.", "Sequence of tenses: past reporting verb shifts main clause to past."]],
      ["4. Subject-Verb Agreement", ["Each of / Neither of / Either of + plural noun → <b>singular verb</b>.", "With 'as well as / along with', verb agrees with the FIRST subject.", "With 'Either...or / Neither...nor', verb agrees with the NEARER subject."]],
      ["5. High-Yield Exam Prepositions", ["cured <b>of</b>, prefer <b>to</b>, senior/junior/superior <b>to</b>, fond <b>of</b>, good <b>at</b>, abstain <b>from</b>.", "die <b>of</b> (disease) vs die <b>from</b> (cause/hunger/wound).", "angry <b>with</b> (person) vs angry <b>at</b> (thing/action)."]],
      ["6. Conjunctions & Correlative Rules", ["No sooner <b>did</b> + V₁ ... <b>than</b> | Hardly/Scarcely <b>had</b> + V₃ ... <b>when</b>.", "Although/Though never takes 'but' (use 'yet' or comma).", "Unless/Until never takes 'not'. Lest always pairs with 'should'."]],
      ["7. Conditional Sentences", ["Type 0 (truth): If + Present, Present | Type 1: If + Present, will + V₁.", "Type 2 (imaginary): If I <b>were</b> you, I <b>would</b> + V₁.", "Type 3 (past unreal): If + had + V₃, <b>would have</b> + V₃."]],
      ["8. Active & Passive Voice", ["Simple Present: am/is/are + V₃ | Simple Past: was/were + V₃.", "Continuous: being + V₃ | Perfect: been + V₃ | Modals: modal + be + V₃."]],
      ["9. Direct & Indirect Speech", ["Tense backshifts (is→was, will→would, can→could, V₂→had+V₃).", "Yes/No questions use <b>if / whether</b>; Imperatives use ordered/requested + <b>to + V₁</b>.", "Time changes: now→then, today→that day, yesterday→the previous day, tomorrow→the next day."]],
      ["10. Rearrangement & Error-Spotting Checklist", ["Order: Subject + Verb + Object + Manner + Place + Time (MPT rule).", "Avoid double negatives ('didn't see nothing'), redundant words ('return back', 'repeat again')."]]
    ];
    host.innerHTML = sections.map(([t, items]) =>
      `<article class="note-section-card accent-primary"><h3 class="note-sec-title">${esc(t)}</h3><ul class="note-list">${items.map((x) => `<li>${x}</li>`).join("")}</ul></article>`
    ).join("");
  }

  /* ==================== BIND EVENTS ==================== */
  function updateLaunchPreviews() {
    const mp = $("smPreviewPill");
    if (mp) {
      const opLbl = { add: "Add (+)", sub: "Subtract (−)", mul: "Multiply (×)", div: "Divide (÷)", sq: "Square (x²)", cb: "Cube (x³)", sqrt: "Square Root (√)", cbrt: "Cube Root (∛)", tables: "Tables (1–20)", mixed: "Mixed" }[mathOp] || mathOp;
      const rLbl = mathOp === "tables" ? (mathTablesSel.length ? `Tables ${mathTablesSel.slice(0, 3).join(",")}${mathTablesSel.length > 3 ? "…" : ""}` : "Tables 1–20") : `${mathDigits}-Digit`;
      mp.textContent = `${rLbl} • ${opLbl} • Unlimited`;
    }
    const ep = $("sePreviewPill");
    if (ep) {
      const pLbl = engPool === "today" ? "Today's 5 Words" : "All DB Words";
      const mLbl = { en_meaning: "English Meaning", od_meaning: "Odia Meaning", od_spelling: "Odia → Spelling", syn: "Synonyms", ant: "Antonyms", mixed: "Mixed All 5" }[engMode] || engMode;
      ep.textContent = `${pLbl} • ${mLbl} • Unlimited`;
    }
  }

  function bindEvents() {
    document.querySelectorAll("[data-skill-sub]").forEach((b) => b.addEventListener("click", () => {
      switchSkillSubTab(b.dataset.skillSub);
      document.querySelectorAll("[data-skill-sub]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    }));
    document.querySelectorAll("[data-sm-digit]").forEach((b) => b.addEventListener("click", () => {
      mathDigits = Number(b.dataset.smDigit);
      document.querySelectorAll("[data-sm-digit]").forEach((x) => x.classList.toggle("active", x === b));
      updateLaunchPreviews();
    }));
    document.querySelectorAll("[data-sm-op]").forEach((b) => b.addEventListener("click", () => {
      mathOp = b.dataset.smOp;
      document.querySelectorAll("[data-sm-op]").forEach((x) => x.classList.toggle("active", x === b));
      renderTablePicker();
      updateLaunchPreviews();
    }));
    // Graph filters & metric toggles
    document.querySelectorAll("[data-sm-gfilter]").forEach((b) => b.addEventListener("click", () => {
      mathGraphFilter = b.dataset.smGfilter;
      document.querySelectorAll("[data-sm-gfilter]").forEach((x) => x.classList.toggle("active", x === b));
      renderBothGraphs();
    }));
    document.querySelectorAll("[data-sm-gmetric]").forEach((b) => b.addEventListener("click", () => {
      mathGraphMetric = b.dataset.smGmetric;
      document.querySelectorAll("[data-sm-gmetric]").forEach((x) => x.classList.toggle("active", x === b));
      renderBothGraphs();
    }));
    document.querySelectorAll("[data-se-gfilter]").forEach((b) => b.addEventListener("click", () => {
      engGraphFilter = b.dataset.seGfilter;
      document.querySelectorAll("[data-se-gfilter]").forEach((x) => x.classList.toggle("active", x === b));
      renderBothGraphs();
    }));
    document.querySelectorAll("[data-se-gmetric]").forEach((b) => b.addEventListener("click", () => {
      engGraphMetric = b.dataset.seGmetric;
      document.querySelectorAll("[data-se-gmetric]").forEach((x) => x.classList.toggle("active", x === b));
      renderBothGraphs();
    }));
    if ($("smStartBtn")) $("smStartBtn").addEventListener("click", startMathSprint);
    if ($("smNotesBtn")) $("smNotesBtn").addEventListener("click", () => { renderMathNotes(); showSkillScreen("skillMathNotesScreen"); });
    if ($("smRunBackBtn")) $("smRunBackBtn").addEventListener("click", backToSkillLab);
    if ($("smNotesBackBtn")) $("smNotesBackBtn").addEventListener("click", backToSkillLab);
    if ($("smFinishBtn")) $("smFinishBtn").addEventListener("click", finishMathSprint);
    if ($("smSubmitAnsBtn")) $("smSubmitAnsBtn").addEventListener("click", submitMathAnswer);
    if ($("smAgainBtn")) $("smAgainBtn").addEventListener("click", startMathSprint);
    if ($("smSumBackBtn")) $("smSumBackBtn").addEventListener("click", backToSkillLab);
    if ($("smAnsIn")) {
      $("smAnsIn").addEventListener("keydown", (e) => { if (e.key === "Enter") submitMathAnswer(); });
      $("smAnsIn").addEventListener("input", () => {
        if (mathActive && String($("smAnsIn").value).trim() !== "" && Number($("smAnsIn").value) === mathExpected) submitMathAnswer();
      });
    }
    document.querySelectorAll("[data-sm-tbl-filter]").forEach((b) => b.addEventListener("click", () => {
      mathTblFilter = b.dataset.smTblFilter;
      document.querySelectorAll("[data-sm-tbl-filter]").forEach((x) => x.classList.toggle("active", x === b));
      renderMathNotesTables();
    }));

    // English bindings
    if ($("seRefreshVocabBtn")) $("seRefreshVocabBtn").addEventListener("click", () => loadVocab(true));
    if ($("seGrammarBtn")) $("seGrammarBtn").addEventListener("click", () => { renderEngGrammarNotes(); showSkillScreen("skillEngNotesScreen"); });
    if ($("seNotesBackBtn")) $("seNotesBackBtn").addEventListener("click", backToSkillLab);
    if ($("seRunBackBtn")) $("seRunBackBtn").addEventListener("click", backToSkillLab);
    if ($("seSumBackBtn")) $("seSumBackBtn").addEventListener("click", backToSkillLab);
    if ($("seAgainBtn")) $("seAgainBtn").addEventListener("click", startEngDrill);
    if ($("seStartBtn")) $("seStartBtn").addEventListener("click", startEngDrill);
    if ($("seFinishBtn")) $("seFinishBtn").addEventListener("click", finishEngDrill);
    if ($("seNextBtn")) $("seNextBtn").addEventListener("click", () => { engIdx++; renderEngQ(); });
    if ($("seSearchInput")) $("seSearchInput").addEventListener("input", renderAllVocabSearch);
    if ($("seShowAllBtn")) $("seShowAllBtn").addEventListener("click", () => { engTableShowAll = true; $("seShowAllBtn").style.display = "none"; renderAllVocabSearch(); });
    document.querySelectorAll("[data-se-pool]").forEach((b) => b.addEventListener("click", () => {
      engPool = b.dataset.sePool;
      document.querySelectorAll("[data-se-pool]").forEach((x) => x.classList.toggle("active", x === b));
      updateLaunchPreviews();
    }));
    document.querySelectorAll("[data-se-mode]").forEach((b) => b.addEventListener("click", () => {
      engMode = b.dataset.seMode;
      document.querySelectorAll("[data-se-mode]").forEach((x) => x.classList.toggle("active", x === b));
      updateLaunchPreviews();
    }));
    renderTablePicker();
    updateLaunchPreviews();
    syncVoiceButtons();
    document.querySelectorAll("[data-voice-gender]").forEach((b) => {
      b.addEventListener("click", () => setVoiceGender(b.dataset.voiceGender));
    });
  }

  window.SkillLab = {
    open: (subTab) => {
      const valid = (subTab === "math" || subTab === "english" || subTab === "podcast" || subTab === "podcasts");
      switchSkillSubTab(valid ? subTab : activeSubTab);
    },
    switchSubTab: switchSkillSubTab,
    openPodcast: async (podcastId, opts) => {
      switchSkillSubTab("podcast");
      if (window.PodcastLab && typeof window.PodcastLab.openPodcast === "function") {
        await window.PodcastLab.openPodcast(podcastId, opts);
      }
    },
    refreshVocab: () => loadVocab(true)
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindEvents);
  else bindEvents();
})();
