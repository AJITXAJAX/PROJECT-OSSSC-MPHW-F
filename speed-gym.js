/* OSSSC MPHW(F) Portal v3.0 — Unified Speed Gym (Speed Math + Speed English) */
window.SpeedGym = (() => {
  const STORAGE = {
    mathDaily: "ossscSkillMathDaily",
    engMastery: "ossscSkillEngMastery",
    engDaily: "ossscSkillEngDaily"
  };

  let mountEl = null;
  let opts = { getStudent: () => ({ id: "", name: "" }), onSyncLog: async () => ({ ok: false }) };

  let activeModule = "math"; // "math" | "english"
  let vocabWords = [];
  let vocabLoaded = false;

  // Math state
  const MATH_OPS = [
    { id: "add", label: "Addition", icon: "+" },
    { id: "sub", label: "Subtraction", icon: "−" },
    { id: "mul", label: "Multiplication", icon: "×" },
    { id: "div", label: "Division", icon: "÷" },
    { id: "sq", label: "Squares / Cubes", icon: "x²" },
    { id: "pct", label: "Percentages", icon: "%" },
    { id: "bodmas", label: "BODMAS Mixed", icon: "()" }
  ];
  let mathOp = "add";
  let mathDurationSec = 60;
  let mathTimer = null;
  let mathRemSec = 0;
  let mathRunning = false;
  let mathQ = null;
  let mathInput = "";
  let mathStats = { attempted: 0, correct: 0, wrong: 0 };

  // English state
  const ENG_MODES = [
    { id: "odia", label: "English ↔ Odia" },
    { id: "synant", label: "Synonym / Antonym" },
    { id: "usage", label: "Fill-in-the-Blank" },
    { id: "weak", label: "Weak Words Deck" }
  ];
  let engMode = "odia";
  let engDurationSec = 300;
  let engTimer = null;
  let engRemSec = 0;
  let engRunning = false;
  let engQ = null;
  let engStats = { attempted: 0, correct: 0, wrong: 0 };

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function readJson(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (_) { return fb; } }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  function randInt(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  function esc(s) { const d = document.createElement("div"); d.textContent = String(s ?? ""); return d.innerHTML; }

  function getMathTodayCount() {
    const data = readJson(STORAGE.mathDaily, {});
    return Number(data[todayKey()] || 0);
  }
  function incMathTodayCount() {
    const data = readJson(STORAGE.mathDaily, {});
    const k = todayKey();
    data[k] = Number(data[k] || 0) + 1;
    writeJson(STORAGE.mathDaily, data);
  }
  function getEngMastery() {
    return readJson(STORAGE.engMastery, {});
  }
  function updateWordMastery(wordId, isCorrect) {
    const m = getEngMastery();
    const cur = m[wordId] || { c: 0, w: 0 };
    if (isCorrect) cur.c++; else cur.w++;
    cur.status = cur.c >= 2 && cur.c > cur.w ? "mastered" : (cur.w > 0 ? "weak" : "learning");
    m[wordId] = cur;
    writeJson(STORAGE.engMastery, m);
  }
  function getMasteredWordsCount() {
    return Object.values(getEngMastery()).filter((x) => x.status === "mastered").length;
  }

  async function loadVocabDataset() {
    if (vocabLoaded) return vocabWords;
    try {
      const mRes = await fetch("./data/vocab-manifest.json?v=" + Date.now(), { cache: "no-store" });
      if (!mRes.ok) throw new Error("manifest missing");
      const manifest = await mRes.json();
      const batches = (manifest.batches || []).filter((b) => b.active !== false && b.file);
      const loaded = [];
      for (const b of batches) {
        try {
          const bRes = await fetch(b.file + "?v=" + Date.now(), { cache: "no-store" });
          if (bRes.ok) {
            const arr = await bRes.json();
            if (Array.isArray(arr)) loaded.push(...arr);
          }
        } catch (_) {}
      }
      vocabWords = loaded;
    } catch (_) {
      vocabWords = [];
    }
    vocabLoaded = true;
    return vocabWords;
  }

  // ==================== SPEED MATH GENERATOR ====================
  function genMathQuestion() {
    const op = mathOp === "bodmas" ? "bodmas" : mathOp;
    if (op === "add") {
      const a = randInt(12, 99), b = randInt(12, 99);
      return { text: `${a} + ${b} = ?`, ans: a + b };
    }
    if (op === "sub") {
      const a = randInt(30, 150), b = randInt(10, a - 1);
      return { text: `${a} − ${b} = ?`, ans: a - b };
    }
    if (op === "mul") {
      const a = randInt(6, 25), b = randInt(3, 15);
      return { text: `${a} × ${b} = ?`, ans: a * b };
    }
    if (op === "div") {
      const b = randInt(3, 16), ans = randInt(4, 24);
      return { text: `${b * ans} ÷ ${b} = ?`, ans };
    }
    if (op === "sq") {
      if (Math.random() < 0.7) {
        const a = randInt(4, 25);
        return { text: `${a}² = ?`, ans: a * a };
      }
      const a = randInt(2, 10);
      return { text: `${a}³ = ?`, ans: a * a * a };
    }
    if (op === "pct") {
      const pcts = [10, 20, 25, 50, 75, 5];
      const p = pick(pcts);
      const base = p === 5 ? randInt(1, 20) * 20 : randInt(2, 20) * (p === 75 || p === 25 ? 4 : 10);
      return { text: `${p}% of ${base} = ?`, ans: Math.round((p * base) / 100) };
    }
    // BODMAS mixed
    const a = randInt(4, 15), b = randInt(2, 12), c = randInt(2, 8);
    return { text: `${a} + ${b} × ${c} = ?`, ans: a + b * c };
  }

  // ==================== SPEED ENGLISH GENERATOR ====================
  function genEngQuestion() {
    if (!vocabWords.length) return null;
    const mastery = getEngMastery();
    let pool = vocabWords;
    if (engMode === "weak") {
      const weak = vocabWords.filter((w) => mastery[w.id] && mastery[w.id].status === "weak");
      if (weak.length >= 2) pool = weak;
    }
    const target = pick(pool);
    const others = shuffle(vocabWords.filter((w) => w.id !== target.id)).slice(0, 3);

    if (engMode === "synant") {
      const isSyn = Math.random() < 0.5;
      const prompt = isSyn ? `Synonym of "${target.word}"` : `Antonym of "${target.word}"`;
      const correctVal = isSyn ? target.synonym : target.antonym;
      const distractors = others.map((o) => isSyn ? o.synonym : o.antonym);
      return {
        word: target,
        prompt,
        sub: target.pos,
        options: shuffle([correctVal, ...distractors]),
        correct: correctVal
      };
    }

    if (engMode === "usage") {
      const blanked = (target.example || `The word _____ is important.`).replace(new RegExp(target.word, "ig"), "_____");
      return {
        word: target,
        prompt: blanked,
        sub: `Hint: ${target.meaning}`,
        options: shuffle([target.word, ...others.map((o) => o.word)]),
        correct: target.word
      };
    }

    // Default: English ↔ Odia Meaning Match
    const askOdia = Math.random() < 0.65;
    return {
      word: target,
      prompt: askOdia ? target.word : target.odia,
      sub: askOdia ? `Select the Odia meaning (${target.pos})` : `Select the English word (${target.pos})`,
      options: shuffle([askOdia ? target.odia : target.word, ...others.map((o) => askOdia ? o.odia : o.word)]),
      correct: askOdia ? target.odia : target.word
    };
  }

  // ==================== STOP / FINISH ====================
  function stopTimers() {
    if (mathTimer) { clearInterval(mathTimer); mathTimer = null; }
    if (engTimer) { clearInterval(engTimer); engTimer = null; }
  }

  async function finishMathSprint() {
    stopTimers();
    mathRunning = false;
    const acc = mathStats.attempted > 0 ? Math.round((mathStats.correct / mathStats.attempted) * 100) : 0;
    const scorePreview = Math.max(0, Math.round((mathStats.correct - mathStats.wrong * 0.25) * 10) / 100);
    let syncText = `Est. Skill Points: +${scorePreview}`;
    const res = await opts.onSyncLog({
      module: "SPEED_MATH",
      category: mathOp.toUpperCase(),
      attempted: mathStats.attempted,
      correct: mathStats.correct,
      wrong: mathStats.wrong,
      durationSec: mathDurationSec
    });
    if (res && res.ok) syncText = `Synced! +${res.xpEarned} Skill Points earned`;
    else if (res && res.queued) syncText = `Saved offline (will sync)`;

    render();
    const banner = mountEl.querySelector("#sgResultBanner");
    if (banner) {
      banner.style.display = "block";
      banner.innerHTML = `<strong>Sprint Complete!</strong> Attempted: ${mathStats.attempted} &bull; Correct: ${mathStats.correct} &bull; Accuracy: ${acc}% &bull; <strong>${esc(syncText)}</strong>`;
    }
  }

  async function finishEngSprint() {
    stopTimers();
    engRunning = false;
    const acc = engStats.attempted > 0 ? Math.round((engStats.correct / engStats.attempted) * 100) : 0;
    const scorePreview = Math.max(0, Math.round((engStats.correct - engStats.wrong * 0.25) * 10) / 100);
    let syncText = `Est. Skill Points: +${scorePreview}`;
    const res = await opts.onSyncLog({
      module: "SPEED_ENGLISH",
      category: engMode.toUpperCase(),
      attempted: engStats.attempted,
      correct: engStats.correct,
      wrong: engStats.wrong,
      durationSec: engDurationSec
    });
    if (res && res.ok) syncText = `Synced! +${res.xpEarned} Skill Points earned`;
    else if (res && res.queued) syncText = `Saved offline (will sync)`;

    render();
    const banner = mountEl.querySelector("#sgResultBanner");
    if (banner) {
      banner.style.display = "block";
      banner.innerHTML = `<strong>English Drill Complete!</strong> Attempted: ${engStats.attempted} &bull; Correct: ${engStats.correct} &bull; Accuracy: ${acc}% &bull; <strong>${esc(syncText)}</strong>`;
    }
  }

  function submitMathAnswer() {
    if (!mathRunning || !mathQ || !mathInput.trim()) return;
    const val = Number(mathInput.trim());
    mathStats.attempted++;
    incMathTodayCount();
    const ok = val === mathQ.ans;
    if (ok) mathStats.correct++; else mathStats.wrong++;
    mathInput = "";
    mathQ = genMathQuestion();
    renderMathSprintBody(ok ? "Correct!" : "Missed");
  }

  function renderMathSprintBody(flash) {
    const qEl = mountEl.querySelector("#sgMathQ");
    const inpEl = mountEl.querySelector("#sgMathInp");
    const statEl = mountEl.querySelector("#sgMathStats");
    const fEl = mountEl.querySelector("#sgMathFlash");
    if (qEl && mathQ) qEl.textContent = mathQ.text;
    if (inpEl) inpEl.textContent = mathInput || "—";
    if (statEl) statEl.textContent = `Attempted: ${mathStats.attempted} • Correct: ${mathStats.correct} • Wrong: ${mathStats.wrong}`;
    if (fEl && flash) {
      fEl.textContent = flash;
      fEl.style.color = flash === "Correct!" ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)";
    }
  }

  // ==================== RENDER ====================
  function render() {
    if (!mountEl) return;
    const mathDaily = getMathTodayCount();
    const mathPct = Math.min(100, Math.round((mathDaily / 100) * 100));
    const masteredCnt = getMasteredWordsCount();

    const switcher = `
      <div class="sg-switcher" role="tablist">
        <button type="button" class="sg-switch-btn ${activeModule === "math" ? "active" : ""}" data-sg-mod="math">Speed Math</button>
        <button type="button" class="sg-switch-btn ${activeModule === "english" ? "active" : ""}" data-sg-mod="english">Speed English</button>
      </div>
      <div id="sgResultBanner" class="sync-banner" style="display:none; margin-bottom:14px;"></div>
    `;

    if (activeModule === "math") {
      if (mathRunning) {
        mountEl.innerHTML = `${switcher}
          <div class="card-surface sg-arena">
            <div class="sg-arena-top">
              <span class="mode-badge mode-topic_wise">${esc(MATH_OPS.find((o) => o.id === mathOp)?.label || "Math")}</span>
              <span class="timer-pill ${mathRemSec <= 15 ? "warn" : ""}" id="sgMathTimer">${fmtTime(mathRemSec)}</span>
              <button type="button" class="btn btn-outline btn-sm" id="sgMathStopBtn">End Sprint</button>
            </div>
            <div class="sg-flash" id="sgMathFlash">Type your answer &amp; press Enter</div>
            <div class="sg-problem" id="sgMathQ">${esc(mathQ ? mathQ.text : "")}</div>
            <div class="sg-answer-display" id="sgMathInp">${esc(mathInput || "—")}</div>
            <div class="sg-numpad" aria-label="Number pad">
              ${["7","8","9","4","5","6","1","2","3","C","0","⌫"].map((k) => `<button type="button" class="sg-key" data-key="${k}">${k}</button>`).join("")}
            </div>
            <button type="button" class="btn btn-primary" id="sgMathSubmitBtn" style="width:100%; margin-top:10px;">Submit Answer</button>
            <div class="sg-live-stats" id="sgMathStats">Attempted: ${mathStats.attempted} • Correct: ${mathStats.correct} • Wrong: ${mathStats.wrong}</div>
          </div>`;
        mountEl.querySelector("#sgMathStopBtn").addEventListener("click", finishMathSprint);
        mountEl.querySelector("#sgMathSubmitBtn").addEventListener("click", submitMathAnswer);
        mountEl.querySelectorAll("[data-key]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const k = btn.dataset.key;
            if (k === "C") mathInput = "";
            else if (k === "⌫") mathInput = mathInput.slice(0, -1);
            else if (mathInput.length < 8) mathInput += k;
            renderMathSprintBody();
          });
        });
      } else {
        mountEl.innerHTML = `${switcher}
          <div class="card-surface">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
              <div>
                <h2 style="margin-bottom:2px;">HSC Arithmetic Speed Sprint</h2>
                <p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">Today's target: <strong>${mathDaily} / 100</strong> questions (${mathPct}%) &bull; +0.1 Skill Points per net correct (25 pts/day cap)</p>
              </div>
              <div class="progress-ring-pill">${mathPct}% Daily</div>
            </div>
            <div class="sg-progress-track"><div class="sg-progress-fill" style="width:${mathPct}%"></div></div>

            <div class="sg-label">1. Operation</div>
            <div class="sg-chip-grid">
              ${MATH_OPS.map((o) => `<button type="button" class="sg-op-card ${mathOp === o.id ? "active" : ""}" data-op="${o.id}"><span class="sg-op-icon">${o.icon}</span><span>${esc(o.label)}</span></button>`).join("")}
            </div>

            <div class="sg-label" style="margin-top:14px;">2. Sprint Timer</div>
            <div class="btn-row" style="margin-bottom:16px;">
              ${[60, 120, 300].map((s) => `<button type="button" class="filter-pill ${mathDurationSec === s ? "active" : ""}" data-mdur="${s}">${s / 60} min</button>`).join("")}
            </div>
            <button type="button" class="btn btn-primary" id="sgMathStartBtn">Start ${mathDurationSec / 60}-Min Sprint</button>
          </div>`;

        mountEl.querySelectorAll("[data-op]").forEach((b) => b.addEventListener("click", () => { mathOp = b.dataset.op; render(); }));
        mountEl.querySelectorAll("[data-mdur]").forEach((b) => b.addEventListener("click", () => { mathDurationSec = Number(b.dataset.mdur); render(); }));
        mountEl.querySelector("#sgMathStartBtn").addEventListener("click", () => {
          stopTimers();
          mathStats = { attempted: 0, correct: 0, wrong: 0 };
          mathInput = "";
          mathRemSec = mathDurationSec;
          mathRunning = true;
          mathQ = genMathQuestion();
          render();
          mathTimer = setInterval(() => {
            mathRemSec--;
            const t = mountEl.querySelector("#sgMathTimer");
            if (t) { t.textContent = fmtTime(mathRemSec); t.classList.toggle("warn", mathRemSec <= 15); }
            if (mathRemSec <= 0) finishMathSprint();
          }, 1000);
        });
      }
    } else {
      // SPEED ENGLISH
      if (engRunning && engQ) {
        mountEl.innerHTML = `${switcher}
          <div class="card-surface sg-arena">
            <div class="sg-arena-top">
              <span class="mode-badge mode-section_wise">${esc(ENG_MODES.find((m) => m.id === engMode)?.label || "English")}</span>
              <span class="timer-pill ${engRemSec <= 30 ? "warn" : ""}" id="sgEngTimer">${fmtTime(engRemSec)}</span>
              <button type="button" class="btn btn-outline btn-sm" id="sgEngStopBtn">End Drill</button>
            </div>
            <p style="font-size:12.5px; color:var(--md-sys-color-on-surface-variant); margin-bottom:6px;">${esc(engQ.sub)}</p>
            <div class="sg-problem" style="font-size:20px;">${esc(engQ.prompt)}</div>
            <div class="options-list" id="sgEngOpts">
              ${engQ.options.map((opt, idx) => `<button type="button" class="opt-card" data-eng-opt="${idx}"><span class="opt-badge">${["A","B","C","D"][idx]}</span><span class="opt-text">${esc(opt)}</span></button>`).join("")}
            </div>
            <div id="sgEngFeedback" class="sg-flash" style="min-height:22px; margin-top:10px;"></div>
            <div class="sg-live-stats">Attempted: ${engStats.attempted} • Correct: ${engStats.correct} • Wrong: ${engStats.wrong}</div>
          </div>`;

        mountEl.querySelector("#sgEngStopBtn").addEventListener("click", finishEngSprint);
        mountEl.querySelectorAll("[data-eng-opt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const chosen = engQ.options[Number(btn.dataset.engOpt)];
            const ok = chosen === engQ.correct;
            engStats.attempted++;
            if (ok) engStats.correct++; else engStats.wrong++;
            updateWordMastery(engQ.word.id, ok);
            btn.classList.add(ok ? "is-correct" : "is-wrong");
            const fb = mountEl.querySelector("#sgEngFeedback");
            if (fb) {
              fb.textContent = ok ? `Correct! ${engQ.word.word} = ${engQ.word.meaning}` : `Answer: ${engQ.correct}`;
              fb.style.color = ok ? "var(--md-sys-color-success)" : "var(--md-sys-color-error)";
            }
            mountEl.querySelectorAll("[data-eng-opt]").forEach((b) => { b.disabled = true; });
            setTimeout(() => {
              if (!engRunning) return;
              engQ = genEngQuestion();
              render();
            }, 650);
          });
        });
      } else {
        mountEl.innerHTML = `${switcher}
          <div class="card-surface">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
              <div>
                <h2 style="margin-bottom:2px;">Speed English Vocabulary Trainer</h2>
                <p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">Loaded: <strong>${vocabWords.length}</strong> words (modular 3,000-word ready) &bull; Mastered: <strong>${masteredCnt}</strong></p>
              </div>
              <span class="completion-badge">${masteredCnt} Mastered</span>
            </div>

            <div class="sg-label">1. Drill Mode</div>
            <div class="sg-chip-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));">
              ${ENG_MODES.map((m) => `<button type="button" class="sg-op-card ${engMode === m.id ? "active" : ""}" data-emode="${m.id}"><span>${esc(m.label)}</span></button>`).join("")}
            </div>

            <div class="sg-label" style="margin-top:14px;">2. Timer</div>
            <div class="btn-row" style="margin-bottom:16px;">
              ${[60, 180, 300].map((s) => `<button type="button" class="filter-pill ${engDurationSec === s ? "active" : ""}" data-edur="${s}">${s / 60} min</button>`).join("")}
            </div>

            <button type="button" class="btn btn-primary" id="sgEngStartBtn" ${vocabWords.length ? "" : "disabled"}>Start English Drill</button>
            ${vocabWords.length ? "" : `<p style="font-size:12.5px; color:var(--md-sys-color-error); margin-top:8px;">Vocabulary dataset not loaded yet.</p>`}
          </div>`;

        mountEl.querySelectorAll("[data-emode]").forEach((b) => b.addEventListener("click", () => { engMode = b.dataset.emode; render(); }));
        mountEl.querySelectorAll("[data-edur]").forEach((b) => b.addEventListener("click", () => { engDurationSec = Number(b.dataset.edur); render(); }));
        mountEl.querySelector("#sgEngStartBtn").addEventListener("click", () => {
          stopTimers();
          engStats = { attempted: 0, correct: 0, wrong: 0 };
          engRemSec = engDurationSec;
          engRunning = true;
          engQ = genEngQuestion();
          render();
          engTimer = setInterval(() => {
            engRemSec--;
            const t = mountEl.querySelector("#sgEngTimer");
            if (t) { t.textContent = fmtTime(engRemSec); t.classList.toggle("warn", engRemSec <= 30); }
            if (engRemSec <= 0) finishEngSprint();
          }, 1000);
        });
      }
    }

    mountEl.querySelectorAll("[data-sg-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopTimers();
        mathRunning = false;
        engRunning = false;
        activeModule = btn.dataset.sgMod;
        render();
      });
    });
  }

  // Physical keyboard support for Speed Math
  window.addEventListener("keydown", (e) => {
    if (!mathRunning || activeModule !== "math") return;
    if (e.key >= "0" && e.key <= "9" && mathInput.length < 8) {
      mathInput += e.key;
      renderMathSprintBody();
    } else if (e.key === "Backspace") {
      mathInput = mathInput.slice(0, -1);
      renderMathSprintBody();
    } else if (e.key === "Enter") {
      e.preventDefault();
      submitMathAnswer();
    }
  });

  async function mount(container, config) {
    mountEl = container;
    if (config) opts = Object.assign(opts, config);
    await loadVocabDataset();
    render();
  }

  function getQuickStats() {
    return {
      mathToday: getMathTodayCount(),
      engMastered: getMasteredWordsCount(),
      vocabTotal: vocabWords.length
    };
  }

  return { mount, loadVocabDataset, getQuickStats, stopTimers };
})();
