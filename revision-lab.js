/* OSSSC MPHW(F) Practice Portal — Revision Lab Module (revision-lab.js)
 * Features:
 *   - QBANK-2027 driven Section -> Subject -> Unit -> Content drill-down
 *   - Header-box progress bars (.rev-progress-card)
 *   - Dynamic Markdown/Odia Notes Reader (zero hardcoded headings)
 *   - Untimed Content Practice Problems runner (forward stopwatch + instant feedback)
 *   - Dedicated Practice Session Analysis page
 */
(() => {
  "use strict";

  const TREE_CACHE_KEY = "ossscRevTreeCache_v1";
  const NOTES_CACHE_PREFIX = "ossscRevNote_v1_";
  const TREE_TTL_MS = 5 * 60 * 1000;
  const LETTERS = ["A", "B", "C", "D"];

  let treeData = null;
  let treeLoadedAt = 0;
  let treeRollNo = "";

  // Drill-down navigation state
  let activeSectionFilter = ""; // "" = all sections
  let selSubject = "";
  let selUnit = "";
  let selContent = "";

  // Practice runner state
  let pracSession = null;
  let pracIdx = 0;
  let pracAnswers = [];     // { selected, isCorrect, status, timeSec } | null
  let pracVisited = [];
  let pracStartEpoch = 0;
  let pracQStartEpoch = 0;
  let pracSessionTimer = null;
  let pracLastResult = null;
  let pracReviewFilter = "all";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmtNum = (n) => {
    const x = Number(n) || 0;
    return Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, "");
  };
  const fmtMMSS = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  function bridge() {
    return window.OSSSC_APP || {};
  }

  function getCutoff() {
    const b = bridge();
    return Number(typeof b.getCutoffPct === "function" ? b.getCutoffPct() : 75) || 75;
  }

  function progressTier(pct) {
    const v = Number(pct) || 0;
    if (v >= getCutoff()) return "pass";
    if (v >= 40) return "warn";
    if (v > 0) return "low";
    return "empty";
  }

  function showRevOverlay(screenId) {
    ["homeScreen", "examScreen", "resultScreen", "notesScreen", "practiceScreen", "practiceResultScreen", "skillMathRunScreen", "skillMathNotesScreen", "skillEngRunScreen", "skillEngNotesScreen"].forEach((sid) => {
      const node = $(sid);
      if (node) node.classList.toggle("active", sid === screenId);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function progressCardHtml(opts) {
    const pct = Math.max(0, Math.min(100, Number(opts.pct) || 0));
    const tier = progressTier(pct);
    const attrs = opts.attrs || "";
    const tag = opts.staticCard ? "div" : "button";
    const typeAttr = opts.staticCard ? "" : ' type="button"';
    const parentCls = opts.parentLevel ? ` rev-parent-card rev-parent-${opts.parentLevel}` : "";
    const cls = `rev-progress-card ${tier}${opts.active ? " is-active" : ""}${opts.compact ? " is-compact" : ""}${opts.staticCard ? " is-static" : ""}${parentCls}`;
    const chev = opts.staticCard ? "" : `<span class="rev-prog-chev" aria-hidden="true">›</span>`;
    const badge = opts.badge ? `<span class="rev-code-badge">${esc(opts.badge)}</span>` : "";
    const pills = opts.pillsHtml ? `<div class="rev-prog-pills">${opts.pillsHtml}</div>` : "";
    return `<${tag}${typeAttr} class="${cls}" ${attrs}>
      <div class="rev-prog-fill" style="width:${pct}%;"></div>
      <div class="rev-prog-body">
        <div class="rev-prog-main">
          <div class="rev-prog-title-row">${badge}<span class="rev-prog-title">${esc(opts.title)}</span></div>
          ${opts.meta ? `<div class="rev-prog-meta tabular">${esc(opts.meta)}</div>` : ""}
          ${pills}
        </div>
        <div class="rev-prog-right">
          <span class="rev-prog-pct tabular">${fmtNum(pct)}%</span>
          ${chev}
        </div>
      </div>
    </${tag}>`;
  }

  /* ---------- Tree Loading & Caching ---------- */
  function readTreeCache(rollNo) {
    try {
      const raw = JSON.parse(localStorage.getItem(TREE_CACHE_KEY) || "null");
      if (raw && raw.rollNo === rollNo && (Date.now() - raw.ts) < TREE_TTL_MS && raw.data) return raw.data;
    } catch (_) {}
    return null;
  }

  function writeTreeCache(rollNo, data) {
    try {
      localStorage.setItem(TREE_CACHE_KEY, JSON.stringify({ rollNo, ts: Date.now(), data }));
    } catch (_) {}
  }

  function invalidateCache() {
    treeLoadedAt = 0;
    try { localStorage.removeItem(TREE_CACHE_KEY); } catch (_) {}
  }

  async function loadTree(force) {
    const b = bridge();
    const stu = typeof b.getStudent === "function" ? b.getStudent() : null;
    const rollNo = stu ? String(stu.rollNo || "").toUpperCase() : "";
    const host = $("revLabBody");
    if (!host) return;

    if (!force && treeData && treeRollNo === rollNo && (Date.now() - treeLoadedAt) < TREE_TTL_MS) {
      renderCurrentView();
      return;
    }
    if (!force) {
      const cached = readTreeCache(rollNo);
      if (cached) {
        treeData = cached;
        treeRollNo = rollNo;
        treeLoadedAt = Date.now();
        renderCurrentView();
        return;
      }
    }

    host.innerHTML = `<div class="rev-loading-skel"><div class="m3-skel skel-card"></div><div class="m3-skel skel-card"></div><div class="m3-skel skel-card"></div></div>`;
    try {
      const data = await b.apiGet({ action: "getRevisionLabTree", rollNo });
      if (!data || !data.ok) throw new Error((data && data.error) || "Could not load Revision Lab.");
      treeData = data;
      treeRollNo = rollNo;
      treeLoadedAt = Date.now();
      writeTreeCache(rollNo, data);
      renderCurrentView();
    } catch (err) {
      host.innerHTML = `<div class="empty-state">${esc(err.message || "Failed to load Revision Lab.")}<br/><button type="button" class="btn btn-tonal btn-compact" id="revRetryBtn" style="margin-top:10px;">Retry</button></div>`;
      const rb = $("revRetryBtn");
      if (rb) rb.addEventListener("click", () => loadTree(true));
    }
  }

  /* ---------- Drill-Down Rendering ---------- */
  function findSubjectObj(subName) {
    if (!treeData || !Array.isArray(treeData.sections)) return null;
    for (const sec of treeData.sections) {
      for (const s of (sec.subjects || [])) {
        if (s.subject === subName) return s;
      }
    }
    return null;
  }

  function findUnitObj(subName, uniName) {
    const s = findSubjectObj(subName);
    if (!s) return null;
    return (s.units || []).find((u) => u.unit === uniName) || null;
  }

  function findContentObj(subName, uniName, conName) {
    const u = findUnitObj(subName, uniName);
    if (!u) return null;
    return (u.contents || []).find((c) => c.content === conName) || null;
  }

  function renderSectionStrip() {
    const strip = $("revSectionStrip");
    if (!strip || !treeData) return;
    const secs = treeData.sections || [];
    const pill = $("revOverallPill");
    if (pill) {
      pill.textContent = `${fmtNum(treeData.overallPct || 0)}% Overall • ${treeData.bank2027Total || 0} Qs (2027)`;
    }
    strip.innerHTML = secs.map((sec) => {
      const active = activeSectionFilter === sec.section;
      return progressCardHtml({
        title: sec.section,
        pct: sec.progressPct,
        compact: true,
        active,
        meta: `${(sec.subjects || []).length} Subj • ${sec.solvedCorrect2027}/${sec.total2027} Qs • ${sec.notesCount || 0} Notes`,
        attrs: `data-rev-sec="${esc(sec.section)}"`
      });
    }).join("");
    strip.querySelectorAll("[data-rev-sec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sName = btn.dataset.revSec;
        activeSectionFilter = activeSectionFilter === sName ? "" : sName;
        selSubject = ""; selUnit = ""; selContent = "";
        renderCurrentView();
      });
    });
  }

  function renderBreadcrumb() {
    const bar = $("revBreadcrumb");
    if (!bar) return;
    const crumbs = [`<button type="button" class="rev-crumb" data-crumb="root">Revision Lab</button>`];
    if (selSubject) {
      crumbs.push(`<span class="rev-crumb-sep">›</span><button type="button" class="rev-crumb" data-crumb="subject">${esc(selSubject)}</button>`);
    }
    if (selUnit) {
      crumbs.push(`<span class="rev-crumb-sep">›</span><button type="button" class="rev-crumb" data-crumb="unit">${esc(selUnit)}</button>`);
    }
    if (selContent) {
      crumbs.push(`<span class="rev-crumb-sep">›</span><span class="rev-crumb is-current">${esc(selContent)}</span>`);
    }
    const showBack = Boolean(selSubject || selUnit || selContent);
    bar.innerHTML = (showBack ? `<button type="button" class="btn btn-outlined btn-compact rev-back-btn" id="revBackBtn">← Back</button>` : "") +
      `<div class="rev-crumb-trail">${crumbs.join("")}</div>`;

    const bb = $("revBackBtn");
    if (bb) {
      bb.addEventListener("click", () => {
        if (selContent) selContent = "";
        else if (selUnit) selUnit = "";
        else selSubject = "";
        renderCurrentView();
      });
    }
    bar.querySelectorAll("[data-crumb]").forEach((b) => {
      b.addEventListener("click", () => {
        const c = b.dataset.crumb;
        if (c === "root") { selSubject = ""; selUnit = ""; selContent = ""; }
        else if (c === "subject") { selUnit = ""; selContent = ""; }
        else if (c === "unit") { selContent = ""; }
        renderCurrentView();
      });
    });
  }

  function renderCurrentView() {
    if (!treeData) return;
    renderSectionStrip();
    renderBreadcrumb();
    const host = $("revLabBody");
    if (!host) return;

    const warnBanner = !treeData.hasBank2027Sheet
      ? `<div class="status-banner show" style="margin-bottom:12px;"><span><strong>QBANK-2027</strong> is not created yet. Run <em>OSSSC Portal Admin → 4. Split Bank (2026 / 2027) &amp; Setup Notes</em> in Google Sheets.</span></div>`
      : "";

    // Level 4: Selected Content Action View
    if (selSubject && selUnit && selContent) {
      const c = findContentObj(selSubject, selUnit, selContent);
      if (!c) { selContent = ""; renderCurrentView(); return; }
      const pracSub = c.total2027 === 0
        ? "No 2027 questions uploaded yet"
        : (c.unsolved2027 > 0 ? `${c.unsolved2027} unsolved Qs (2027)` : "All solved! Revise again");
      const notesSub = c.hasNotes ? "Read structured notes" : "Notes not uploaded yet";
      host.innerHTML = warnBanner +
        progressCardHtml({
          title: c.content,
          pct: c.progressPct,
          staticCard: true,
          parentLevel: "content",
          badge: "CONTENT",
          meta: `${c.solvedCorrect2027} / ${c.total2027} solved (QBANK-2027) • ${c.incorrect2027 || 0} wrong • ${fmtNum(c.progressPct)}% mastered`
        }) +
        `<div class="rev-action-grid">
          <button type="button" class="rev-action-card ${c.hasNotes ? "is-ready" : "is-muted"}" id="revOpenNotesBtn" ${c.hasNotes ? "" : "disabled"}>
            <span class="rev-action-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
            </span>
            <span class="title-medium">Notes</span>
            <span class="label-small">${esc(notesSub)}</span>
          </button>
          <button type="button" class="rev-action-card ${c.total2027 > 0 ? "is-primary" : "is-muted"}" id="revStartPracBtn" ${c.total2027 > 0 ? "" : "disabled"}>
            <span class="rev-action-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </span>
            <span class="title-medium">Practice Problems</span>
            <span class="label-small">${esc(pracSub)}</span>
          </button>
        </div>`;

      const nb = $("revOpenNotesBtn");
      if (nb && c.hasNotes) nb.addEventListener("click", () => openNotesReader(c));
      const pb = $("revStartPracBtn");
      if (pb && c.total2027 > 0) pb.addEventListener("click", () => startPractice(c, c.unsolved2027 === 0));
      return;
    }

    // Level 3: Contents List inside a Unit
    if (selSubject && selUnit) {
      const u = findUnitObj(selSubject, selUnit);
      if (!u) { selUnit = ""; renderCurrentView(); return; }
      host.innerHTML = warnBanner +
        progressCardHtml({
          title: u.unit,
          pct: u.progressPct,
          staticCard: true,
          parentLevel: "unit",
          badge: "UNIT",
          meta: `${(u.contents || []).length} Contents • ${u.solvedCorrect2027}/${u.total2027} Qs (2027) • ${u.notesCount || 0} Notes`
        }) +
        `<div class="rev-list-heading">Contents in ${esc(u.unit)} (${(u.contents || []).length})</div>` +
        `<div class="rev-list-stack">` +
        (u.contents || []).map((c, idx) => {
          const pills = [];
          if (c.hasNotes) pills.push(`<span class="tonal-pill success">Notes</span>`);
          if (c.total2027 > 0 && c.unsolved2027 > 0) pills.push(`<span class="tonal-pill warning">${c.unsolved2027} unsolved</span>`);
          else if (c.total2027 > 0 && c.unsolved2027 === 0) pills.push(`<span class="tonal-pill success">Mastered</span>`);
          return progressCardHtml({
            title: c.content,
            pct: c.progressPct,
            badge: `C${idx + 1}`,
            meta: `${c.solvedCorrect2027} / ${c.total2027} solved (2027)`,
            pillsHtml: pills.join(""),
            attrs: `data-rev-content="${esc(c.content)}"`
          });
        }).join("") +
        `</div>`;
      host.querySelectorAll("[data-rev-content]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selContent = btn.dataset.revContent;
          renderCurrentView();
        });
      });
      return;
    }

    // Level 2: Units List inside a Subject
    if (selSubject) {
      const s = findSubjectObj(selSubject);
      if (!s) { selSubject = ""; renderCurrentView(); return; }
      host.innerHTML = warnBanner +
        progressCardHtml({
          title: s.subject,
          pct: s.progressPct,
          staticCard: true,
          parentLevel: "subject",
          badge: "SUBJECT",
          meta: `${(s.units || []).length} Units • ${s.solvedCorrect2027}/${s.total2027} Qs (2027) • ${s.notesCount || 0} Notes`
        }) +
        `<div class="rev-list-heading">Units in ${esc(s.subject)} (${(s.units || []).length})</div>` +
        `<div class="rev-list-stack">` +
        (s.units || []).map((u, idx) => progressCardHtml({
          title: u.unit,
          pct: u.progressPct,
          badge: `U${idx + 1}`,
          meta: `${(u.contents || []).length} Contents • ${u.solvedCorrect2027}/${u.total2027} Qs (2027) • ${u.notesCount || 0} Notes`,
          attrs: `data-rev-unit="${esc(u.unit)}"`
        })).join("") +
        `</div>`;
      host.querySelectorAll("[data-rev-unit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selUnit = btn.dataset.revUnit;
          renderCurrentView();
        });
      });
      return;
    }

    // Level 1: Subjects List
    const filterChip = activeSectionFilter
      ? `<div class="rev-filter-row"><span class="tonal-pill primary">Showing: ${esc(activeSectionFilter)}</span><button type="button" class="btn btn-outlined btn-compact" id="revClearSecBtn">All Sections</button></div>`
      : "";
    const subjects = [];
    (treeData.sections || []).forEach((sec) => {
      if (activeSectionFilter && sec.section !== activeSectionFilter) return;
      (sec.subjects || []).forEach((s) => subjects.push(s));
    });
    host.innerHTML = warnBanner + filterChip +
      `<div class="rev-list-stack">` +
      subjects.map((s) => progressCardHtml({
        title: s.subject,
        pct: s.progressPct,
        badge: s.section.split(" ")[0],
        meta: `${(s.units || []).length} Units • ${s.solvedCorrect2027}/${s.total2027} Qs (2027) • ${s.notesCount || 0} Notes`,
        attrs: `data-rev-subject="${esc(s.subject)}"`
      })).join("") +
      `</div>`;
    const csb = $("revClearSecBtn");
    if (csb) csb.addEventListener("click", () => { activeSectionFilter = ""; renderCurrentView(); });
    host.querySelectorAll("[data-rev-subject]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selSubject = btn.dataset.revSubject;
        renderCurrentView();
      });
    });
  }

  /* ---------- Dynamic Structured Notes Reader ---------- */
  function detectNoteAccent(heading) {
    const h = String(heading || "").toLowerCase();
    if (/overview|objective|summary|intro|ମୂଳ ଧାରଣା/.test(h)) return "primary";
    if (/life|hook|opening|story/.test(h)) return "tertiary";
    if (/explanation|concept|theory|subtopic|detail/.test(h)) return "secondary";
    if (/application|clinical|practical|example|anm role|real-world/.test(h)) return "success";
    if (/glossary|keyword|key term|definition|vocab/.test(h)) return "glossary";
    if (/question|quiz|check|takeaway|remember|ମନେରଖନ୍ତୁ/.test(h)) return "warning";
    if (/cross-topic|connector|link|related/.test(h)) return "tertiary";
    if (/reference|source|bibliography/.test(h)) return "muted";
    return "primary";
  }

  function inlineMd(escapedLine) {
    return escapedLine
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, "$1<em>$2</em>");
  }

  function stripBoldStars(s) {
    return String(s || "")
      .trim()
      .replace(/^\*{1,3}([\s\S]*?)\*{1,3}$/, "$1")
      .replace(/\*+/g, "")
      .trim();
  }

  function splitGlossaryLine(rawLine) {
    const s = String(rawLine || "").trim();
    // Handles: "**Term:** Def", "**Term**: Def", "*Term*: Def", "**Term :** Def"
    const boldMatch = s.match(/^\*{1,3}([^*]+?)\*{1,3}\s*:?\s*([\s\S]*)$/);
    if (boldMatch) {
      const term = stripBoldStars(boldMatch[1].replace(/:\s*$/, ""));
      const def = boldMatch[2].replace(/^:\s*/, "").replace(/^\*{1,3}\s*/, "").trim();
      return { term, def };
    }
    const cIdx = s.indexOf(":");
    if (cIdx > 0 && cIdx < 80) {
      const term = stripBoldStars(s.slice(0, cIdx));
      const def = s.slice(cIdx + 1).replace(/^\*{1,3}\s*/, "").trim();
      return { term, def };
    }
    return null;
  }

  function renderNoteBlockHtml(blockText, accent) {
    const lines = blockText.split(/\r?\n/);
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const raw = lines[i];
      const tr = raw.trim();
      if (!tr) { i++; continue; }

      // Subheading ### (render Case Study subheadings as clean eyebrow pill + bold heading)
      if (tr.startsWith("### ")) {
        const shText = stripBoldStars(tr.slice(4).trim());
        if (accent === "success" && /^case\s*study/i.test(shText)) {
          const caseLines = [];
          i++;
          while (i < lines.length && !lines[i].trim().startsWith("### ")) {
            caseLines.push(lines[i]);
            i++;
          }
          const cm = shText.match(/^(case\s*study\s*\d*)\s*[:\-–—]\s*([\s\S]+)$/i);
          const headHtml = cm
            ? `<span class="note-case-pill">${esc(cm[1].trim())}</span><div class="note-case-heading">${esc(cm[2].trim())}</div>`
            : `<div class="note-case-heading is-fallback">${esc(shText)}</div>`;
          out.push(`<div class="note-case-card">${headHtml}<div class="note-case-body">${renderNoteBlockHtml(caseLines.join("\n"), "primary")}</div></div>`);
          continue;
        }
        out.push(`<h4 class="note-subheading">${inlineMd(esc(shText))}</h4>`);
        i++; continue;
      }

      // Level 4-6 headings (####, #####, ######)
      const hSub = tr.match(/^(#{4,6})\s+(.+)$/);
      if (hSub) {
        const subText = stripBoldStars(hSub[2].trim());
        out.push(`<h5 class="note-subheading-sm">${inlineMd(esc(subText))}</h5>`);
        i++; continue;
      }

      // Markdown table
      if (tr.startsWith("|") && i + 1 < lines.length && lines[i + 1].trim().match(/^\|[\s:-]+\|/)) {
        const tableLines = [];
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          tableLines.push(lines[i].trim());
          i++;
        }
        const parseRow = (l) => l.replace(/^\||\|$/g, "").split("|").map((c) => inlineMd(esc(c.trim())));
        const hdr = parseRow(tableLines[0]);
        const bodyRows = tableLines.slice(2).map(parseRow);
        out.push(`<div class="table-wrap"><table class="m3-table note-table"><thead><tr>${hdr.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }

      // Blockquote >
      if (tr.startsWith("> ")) {
        const bq = [];
        while (i < lines.length && lines[i].trim().startsWith("> ")) {
          bq.push(inlineMd(esc(lines[i].trim().slice(2))));
          i++;
        }
        out.push(`<blockquote class="note-quote">${bq.join("<br/>")}</blockquote>`);
        continue;
      }

      // Unordered list (- or *)
      if (/^[-*]\s+/.test(tr)) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          const itemTxt = lines[i].trim().replace(/^[-*]\s+/, "");
          if (accent === "glossary") {
            const parsed = splitGlossaryLine(itemTxt);
            if (parsed && parsed.term) {
              items.push(`<div class="glossary-item"><span class="glossary-term">${esc(parsed.term)}</span><span class="glossary-def">${inlineMd(esc(parsed.def))}</span></div>`);
              i++; continue;
            }
          }
          items.push(`<li>${inlineMd(esc(itemTxt))}</li>`);
          i++;
        }
        if (accent === "glossary" && items.length && items[0].startsWith("<div")) out.push(`<div class="glossary-grid">${items.join("")}</div>`);
        else out.push(`<ul class="note-list">${items.join("")}</ul>`);
        continue;
      }

      // Ordered list (1. )
      if (/^\d+\.\s+/.test(tr)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(`<li>${inlineMd(esc(lines[i].trim().replace(/^\d+\.\s+/, "")))}</li>`);
          i++;
        }
        out.push(`<ol class="note-list">${items.join("")}</ol>`);
        continue;
      }

      // Plain glossary Term: Definition line
      if (accent === "glossary") {
        const parsed = splitGlossaryLine(tr);
        if (parsed && parsed.term) {
          out.push(`<div class="glossary-item"><span class="glossary-term">${esc(parsed.term)}</span><span class="glossary-def">${inlineMd(esc(parsed.def))}</span></div>`);
          i++; continue;
        }
      }

      // Paragraph
      out.push(`<p class="note-para">${inlineMd(esc(tr))}</p>`);
      i++;
    }
    return out.join("");
  }

  function renderDynamicNotesHtml(rawText) {
    const normalized = String(rawText || "").replace(/^===+\s*(.+?)\s*===+\s*$/gm, "## $1");
    const lines = normalized.split(/\r?\n/);
    const sections = [];
    let cur = null;

    lines.forEach((line) => {
      const m = line.match(/^##\s+(.+)$/);
      if (m) {
        if (cur) sections.push(cur);
        cur = { heading: stripBoldStars(m[1].trim()), lines: [] };
      } else {
        if (!cur) cur = { heading: "Notes", lines: [] };
        cur.lines.push(line);
      }
    });
    if (cur) sections.push(cur);

    const validSections = sections.filter((s) => s.lines.join("").trim() || s.heading !== "Notes");
    if (!validSections.length) return { jumpHtml: "", bodyHtml: `<div class="empty-state">Notes body is empty.</div>` };

    const jumpHtml = validSections.length >= 3
      ? `<div class="note-jump-chips">` + validSections.map((s, idx) =>
          `<button type="button" class="chip-btn no-check${idx === 0 ? " active" : ""}" data-note-jump="note-sec-${idx}">${esc(s.heading)}</button>`
        ).join("") + `</div>`
      : "";

    const bodyHtml = validSections.map((s, idx) => {
      const accent = detectNoteAccent(s.heading);
      return `<article class="note-section-card accent-${accent}" id="note-sec-${idx}">
        <h3 class="note-sec-title"><span class="note-sec-dot" aria-hidden="true"></span><span>${esc(s.heading)}</span></h3>
        <div class="note-sec-body">${renderNoteBlockHtml(s.lines.join("\n"), accent)}</div>
      </article>`;
    }).join("");

    return { jumpHtml, bodyHtml };
  }

  async function openNotesReader(contentObj) {
    showRevOverlay("notesScreen");
    $("notesTitle").textContent = contentObj.notesTitle || contentObj.content;
    $("notesSub").textContent = `${contentObj.subject} • ${contentObj.unit}`;
    const body = $("notesReaderBody");
    const jump = $("notesJumpHost");
    if (jump) jump.innerHTML = "";
    const pracBtn = $("notesGoPracticeBtn");
    if (pracBtn) {
      const hasPrac = contentObj.total2027 > 0;
      pracBtn.disabled = !hasPrac;
      pracBtn.classList.toggle("is-empty-prac", !hasPrac);
      pracBtn.textContent = hasPrac ? "Practice" : "Practice (0)";
      pracBtn.onclick = hasPrac ? () => startPractice(contentObj, contentObj.unsolved2027 === 0) : null;
    }

    const cacheKey = `${NOTES_CACHE_PREFIX}${contentObj.subject}|${contentObj.unit}|${contentObj.content}|${contentObj.notesUpdatedAt || ""}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (cached && cached.notesBody) {
        const rendered = renderDynamicNotesHtml(cached.notesBody);
        if (jump) jump.innerHTML = rendered.jumpHtml;
        body.innerHTML = rendered.bodyHtml;
        wireNoteJumpChips();
        return;
      }
    } catch (_) {}

    body.innerHTML = `<div class="rev-loading-skel"><div class="m3-skel skel-card"></div><div class="m3-skel skel-card"></div></div>`;
    try {
      const res = await bridge().apiGet({
        action: "getContentNotes",
        subject: contentObj.subject,
        unit: contentObj.unit,
        content: contentObj.content
      });
      if (!res || !res.ok || !res.found) {
        body.innerHTML = `<div class="empty-state">Notes are not published yet for this topic.</div>`;
        return;
      }
      try { localStorage.setItem(cacheKey, JSON.stringify(res)); } catch (_) {}
      $("notesTitle").textContent = res.title || contentObj.content;
      const rendered = renderDynamicNotesHtml(res.notesBody);
      if (jump) jump.innerHTML = rendered.jumpHtml;
      body.innerHTML = rendered.bodyHtml;
      wireNoteJumpChips(contentObj);
    } catch (err) {
      body.innerHTML = `<div class="empty-state">${esc(err.message || "Could not load notes.")}</div>`;
    }
  }

  function noteCoachKey(c) {
    const n = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return `${n(c.subject)}::${n(c.unit)}::${n(c.content)}`;
  }

  function wireNoteJumpChips(contentObj) {
    const body = $("notesReaderBody");
    if (body) {
      if (contentObj) {
        const ck = noteCoachKey(contentObj);
        const alreadyDone = !!(window.StudyCoach?.isNoteCompleted?.(ck));
        const wrap = document.createElement("div");
        wrap.className = "note-complete-wrap";
        wrap.innerHTML = `<button type="button" class="btn ${alreadyDone ? "btn-tonal" : "btn-filled"}" id="markNotesDoneBtn">${alreadyDone ? "Notes Completed &#10003;" : "Mark Notes Completed &#10003;"}</button>`;
        body.appendChild(wrap);
        const btn = $("markNotesDoneBtn");
        if (btn) {
          btn.addEventListener("click", () => {
            window.StudyCoach?.markTaskDone?.("notes", { contentKey: ck });
            btn.className = "btn btn-tonal";
            btn.innerHTML = "Notes Completed &#10003;";
            window.PortalFX?.sfx?.taskComplete?.();
            window.PortalFX?.floatTag?.(btn, "Notes Done!", "success");
          });
        }
      }
      window.PortalFX?.observeReveal(body, ".note-section-card, .glossary-item");
    }
    document.querySelectorAll("[data-note-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-note-jump]").forEach((b) => b.classList.toggle("active", b === btn));
        window.PortalFX?.sfx?.tap();
        const t = $(btn.dataset.noteJump);
        if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  /* ---------- Untimed Content Practice Mode ---------- */
  function stopPracticeTimer() {
    if (pracSessionTimer) { clearInterval(pracSessionTimer); pracSessionTimer = null; }
  }

  function updatePracticeTimers() {
    if (!pracSession) return;
    const totalElapsed = Math.max(0, Math.floor((Date.now() - pracStartEpoch) / 1000));
    const elTop = $("pracElapsedPill");
    if (elTop) elTop.innerHTML = `<span class="prac-lbl-desk">Practice &bull; </span>${fmtMMSS(totalElapsed)}`;

    const elQ = $("pracQTimerPill");
    if (elQ) {
      const ans = pracAnswers[pracIdx];
      if (ans) {
        elQ.textContent = `Solved in ${fmtMMSS(ans.timeSec)}`;
      } else {
        const qSec = Math.max(0, Math.floor((Date.now() - pracQStartEpoch) / 1000));
        elQ.textContent = `Q Time ${fmtMMSS(qSec)}`;
      }
    }
  }

  async function startPractice(contentObj, includeSolved) {
    const b = bridge();
    const stu = typeof b.getStudent === "function" ? b.getStudent() : null;
    if (!stu) {
      if (typeof b.openSignIn === "function") b.openSignIn();
      else alert("Please sign in first to start Practice Problems.");
      return;
    }

    try {
      const res = await b.apiPost({
        action: "startRevisionPractice",
        rollNo: stu.rollNo,
        subject: contentObj.subject,
        unit: contentObj.unit,
        content: contentObj.content,
        includeSolved: Boolean(includeSolved)
      });
      if (!res || !res.ok) throw new Error((res && res.error) || "Could not start practice.");
      if (res.allSolved) {
        if (confirm(`All ${res.totalInContent} questions in this topic are solved! Re-revise them all?`)) {
          return startPractice(contentObj, true);
        }
        return;
      }
      if (!Array.isArray(res.questions) || !res.questions.length) {
        alert("No QBANK-2027 questions available for this topic yet.");
        return;
      }

      pracSession = {
        attemptId: `rev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        contentObj,
        includeSolved: Boolean(includeSolved),
        beforePct: Number(contentObj.progressPct) || 0,
        questions: res.questions
      };
      pracIdx = 0;
      pracAnswers = new Array(res.questions.length).fill(null);
      pracVisited = new Array(res.questions.length).fill(false);
      pracStartEpoch = Date.now();
      pracQStartEpoch = Date.now();

      $("pracHeaderTitle").textContent = contentObj.content;
      showRevOverlay("practiceScreen");
      renderPracticeQuestion();
      stopPracticeTimer();
      pracSessionTimer = setInterval(updatePracticeTimers, 500);
      updatePracticeTimers();
    } catch (err) {
      alert(err.message || "Could not launch Practice Problems.");
    }
  }

  function renderPracticeQuestion() {
    if (!pracSession) return;
    const qs = pracSession.questions;
    const q = qs[pracIdx];
    pracVisited[pracIdx] = true;
    const ans = pracAnswers[pracIdx];
    if (!ans) pracQStartEpoch = Date.now();

    $("pracProgressLabel").textContent = `${pracIdx + 1} / ${qs.length}`;
    if ($("pracQNumPill")) $("pracQNumPill").textContent = `Q.${pracIdx + 1} / ${qs.length}`;
    $("pracMetaSub").textContent = `${q.qId} • ${q.difficulty || "Medium"} • QBANK-2027`;
    $("pracQuestionText").textContent = q.question;

    const optsWrap = $("pracOptionsWrap");
    optsWrap.innerHTML = (q.options || []).map((opt, idx) => {
      const ltr = LETTERS[idx];
      let cls = "opt-card";
      if (ans) {
        if (ltr === q.correctLetter) cls += " is-correct";
        else if (ltr === ans.selected && !ans.isCorrect) cls += " is-wrong";
      }
      return `<button type="button" class="${cls}" data-prac-opt="${ltr}" ${ans ? "disabled" : ""}>
        <span class="opt-badge">${ltr}</span>
        <span>${esc(opt)}</span>
      </button>`;
    }).join("");

    optsWrap.querySelectorAll("[data-prac-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (pracAnswers[pracIdx]) return;
        const chosen = btn.dataset.pracOpt;
        const qSec = Math.max(1, Math.round((Date.now() - pracQStartEpoch) / 1000));
        const isCorrect = chosen === q.correctLetter;
        pracAnswers[pracIdx] = {
          selected: chosen,
          isCorrect,
          status: isCorrect ? "CORRECT" : "INCORRECT",
          timeSec: qSec
        };
        if (isCorrect) {
          window.PortalFX?.sfx?.correct?.(1);
          window.PortalFX?.burst?.(btn, "correct");
          window.PortalFX?.floatTag?.(btn, "+1 XP", "success");
        } else {
          window.PortalFX?.sfx?.wrong?.();
          window.PortalFX?.burst?.(btn, "wrong");
        }
        renderPracticeQuestion();
      });
    });

    const banner = $("pracFeedbackBanner");
    const solWrap = $("pracSolutionWrap");
    if (ans) {
      banner.className = `ut-result-banner ${ans.isCorrect ? "is-correct" : "is-wrong"}`;
      banner.style.display = "block";
      banner.textContent = ans.isCorrect
        ? `Correct! +0 marks • +1 XP • ${fmtMMSS(ans.timeSec)}`
        : `Incorrect — +0 marks • −0.25 XP (Correct: ${q.correctLetter})`;
      const fmtSol = typeof bridge().formatSolutionHtml === "function"
        ? bridge().formatSolutionHtml(q.solution, q.correctLetter)
        : `<div class="sol-text">${esc(q.solution || "No explanation attached yet.")}</div>`;
      solWrap.innerHTML = fmtSol;
      solWrap.style.display = "block";
    } else {
      banner.className = "ut-result-banner";
      banner.style.display = "none";
      banner.textContent = "";
      solWrap.innerHTML = "";
      solWrap.style.display = "none";
    }

    $("pracPrevBtn").disabled = pracIdx === 0;
    $("pracNextBtn").textContent = pracIdx === qs.length - 1 ? "Review & Submit" : "Next →";
    window.PortalFX?.slideQuestion?.($("pracQuestionText"), "next");
    updatePracticeTimers();
  }

  function openPracPalette() {
    if (!pracSession) return;
    const grid = $("pracPaletteGrid");
    const legendHtml = `<div class="palette-legend" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;font-size:12px;">
      <span class="tonal-pill success">Correct</span>
      <span class="tonal-pill error">Incorrect</span>
      <span class="tonal-pill">Visited / Skipped</span>
    </div>`;
    let legendHost = grid.previousElementSibling;
    if (!legendHost || !legendHost.classList.contains("palette-legend-wrap")) {
      legendHost = document.createElement("div");
      legendHost.className = "palette-legend-wrap";
      legendHost.innerHTML = legendHtml;
      grid.parentNode.insertBefore(legendHost, grid);
    }
    grid.innerHTML = pracSession.questions.map((_, i) => {
      const a = pracAnswers[i];
      let cls = "pal-tile";
      if (i === pracIdx) cls += " current";
      if (a) cls += a.isCorrect ? " answered" : " not-ans";
      else if (pracVisited[i]) cls += " visited";
      return `<button type="button" class="${cls}" data-pal-go="${i}">${i + 1}</button>`;
    }).join("");
    grid.querySelectorAll("[data-pal-go]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pracIdx = parseInt(btn.dataset.palGo, 10);
        $("pracPaletteDialog").classList.remove("open");
        renderPracticeQuestion();
      });
    });
    $("pracPaletteDialog").classList.add("open");
  }

  function openPracSubmitDialog() {
    if (!pracSession) return;
    let corr = 0, inc = 0, skip = 0;
    pracAnswers.forEach((a) => {
      if (!a) skip++;
      else if (a.isCorrect) corr++;
      else inc++;
    });
    const elapsed = Math.max(0, Math.floor((Date.now() - pracStartEpoch) / 1000));
    $("psCorrect").textContent = String(corr);
    $("psIncorrect").textContent = String(inc);
    $("psSkipped").textContent = String(skip);
    $("psTime").textContent = fmtMMSS(elapsed);
    $("pracSubmitDialog").classList.add("open");
  }

  async function finalizePractice() {
    if (!pracSession) return;
    stopPracticeTimer();
    $("pracSubmitDialog").classList.remove("open");

    const b = bridge();
    const stu = typeof b.getStudent === "function" ? b.getStudent() : null;
    const totalTimeSec = Math.max(0, Math.round((Date.now() - pracStartEpoch) / 1000));
    const qsPayload = pracSession.questions.map((q, i) => {
      const a = pracAnswers[i];
      return {
        qId: q.qId,
        sheetName: "QBANK-2027",
        selectedLetter: a ? a.selected : "-",
        correctLetter: q.correctLetter,
        status: a ? a.status : "SKIPPED",
        timeSec: a ? a.timeSec : 0
      };
    });

    const payload = {
      action: "submitRevisionPractice",
      attemptId: pracSession.attemptId,
      rollNo: stu ? stu.rollNo : "",
      studentName: stu ? stu.name : "",
      subject: pracSession.contentObj.subject,
      unit: pracSession.contentObj.unit,
      content: pracSession.contentObj.content,
      includeSolved: pracSession.includeSolved,
      totalQuestions: qsPayload.length,
      timeTakenSec: totalTimeSec,
      questions: qsPayload
    };

    let corr = 0, inc = 0, skip = 0, tSum = 0, tN = 0, cSum = 0, cN = 0, wSum = 0, wN = 0;
    qsPayload.forEach((p) => {
      if (p.status === "CORRECT") { corr++; if (p.timeSec > 0) { cN++; cSum += p.timeSec; tN++; tSum += p.timeSec; } }
      else if (p.status === "INCORRECT") { inc++; if (p.timeSec > 0) { wN++; wSum += p.timeSec; tN++; tSum += p.timeSec; } }
      else skip++;
    });
    const att = corr + inc;
    const localSummary = {
      total: qsPayload.length,
      attempted: att,
      correct: corr,
      incorrect: inc,
      skipped: skip,
      accuracy: att > 0 ? Math.round((corr / att) * 1000) / 10 : 0,
      timeTakenSec: totalTimeSec,
      avgSecPerQ: tN ? Math.round((tSum / tN) * 10) / 10 : 0,
      avgCorrectSec: cN ? Math.round((cSum / cN) * 10) / 10 : 0,
      avgWrongSec: wN ? Math.round((wSum / wN) * 10) / 10 : 0
    };

    let synced = false;
    let afterPct = pracSession.beforePct;
    let remainingUnsolved = Math.max(0, (pracSession.contentObj.unsolved2027 || 0) - corr);
    let sessionDelta = null;

    try {
      const res = await b.apiPost(payload);
      if (res && res.ok) {
        synced = true;
        if (res.sessionDelta) sessionDelta = res.sessionDelta;
        window.StudyCoach?.markTaskDone?.("practice", { contentKey: noteCoachKey(pracSession.contentObj) });
        if (res.updatedTree) {
          treeData = res.updatedTree;
          treeRollNo = stu ? String(stu.rollNo || "").toUpperCase() : "";
          treeLoadedAt = Date.now();
          writeTreeCache(treeRollNo, treeData);
          const updatedC = findContentObj(pracSession.contentObj.subject, pracSession.contentObj.unit, pracSession.contentObj.content);
          if (updatedC) {
            afterPct = updatedC.progressPct;
            remainingUnsolved = updatedC.unsolved2027;
            pracSession.contentObj = updatedC;
          }
        }
      } else {
        throw new Error("Sync failed");
      }
    } catch (_) {
      if (typeof b.enqueue === "function") b.enqueue(payload);
      invalidateCache();
    }

    pracLastResult = {
      contentObj: pracSession.contentObj,
      beforePct: pracSession.beforePct,
      afterPct,
      remainingUnsolved,
      summary: localSummary,
      sessionDelta,
      synced,
      questions: pracSession.questions,
      answers: pracAnswers
    };
    pracReviewFilter = "all";
    renderPracticeAnalysis();
    showRevOverlay("practiceResultScreen");
  }

  function renderPracticeAnalysis() {
    if (!pracLastResult) return;
    const r = pracLastResult;
    const s = r.summary;
    $("prTitle").textContent = `${r.contentObj.content} • Practice Session`;
    const sp = $("prSyncPill");
    sp.textContent = r.synced ? "Synced ✓" : "Saved offline";
    sp.className = `tonal-pill ${r.synced ? "success" : "warning"}`;

    $("prTotal").textContent = String(s.total);
    $("prAttempted").textContent = String(s.attempted);
    $("prCorrect").textContent = String(s.correct);
    $("prIncorrect").textContent = String(s.incorrect);
    $("prSkipped").textContent = String(s.skipped);
    $("prAccuracy").textContent = `${fmtNum(s.accuracy)}%`;

    $("prTotalTime").textContent = fmtMMSS(s.timeTakenSec);
    $("prAvgSec").textContent = s.avgSecPerQ > 0 ? `${fmtNum(s.avgSecPerQ)}s` : "—";
    $("prAvgCorr").textContent = s.avgCorrectSec > 0 ? `${fmtNum(s.avgCorrectSec)}s` : "—";
    $("prAvgWrong").textContent = s.avgWrongSec > 0 ? `${fmtNum(s.avgWrongSec)}s` : "—";

    const ldEl = $("prLedgerDelta");
    const ldSub = $("prLedgerDeltaSub");
    const ldTile = $("prLedgerTile");
    if (ldEl && ldSub) {
      let sd = r.sessionDelta;
      if (!sd) {
        let estNew = 0, estRep = 0;
        r.questions.forEach((q, i) => {
          const a = r.answers[i];
          if (a && a.isCorrect) {
            if (q.prevStatus === "CORRECT" || q.prevStatus === "FIXED") estRep++;
            else estNew++;
          }
        });
        const estNeg = Math.round(s.incorrect * 0.25 * 100) / 100;
        sd = { newlyEarnedCount: estNew, alreadyEarnedCorrectCount: estRep, wrongCount: s.incorrect, negPenaltyDeducted: estNeg, netDelta: Math.round((estNew - estNeg) * 100) / 100 };
      }
      const xpTotal = sd && sd.xpEarned !== undefined ? Number(sd.xpEarned) : Math.round(((s.correct * 1) + (s.incorrect * -0.25)) * 100) / 100;
      ldEl.textContent = `${xpTotal < 0 ? "−" : "+"}${fmtNum(Math.abs(xpTotal))} XP`;
      ldEl.classList.toggle("is-neg", xpTotal < 0);
      if (ldTile) ldTile.classList.toggle("is-neg-tile", xpTotal < 0);
      ldSub.textContent = `+0 exam marks • ${s.correct} right / ${s.incorrect} wrong`;
    }

    $("prProgressWrap").innerHTML = progressCardHtml({
      title: `Topic Progress: ${fmtNum(r.beforePct)}% → ${fmtNum(r.afterPct)}%`,
      pct: r.afterPct,
      staticCard: true,
      badge: "QBANK-2027",
      meta: `${r.remainingUnsolved} unsolved remaining in this topic`
    });

    const remBtn = $("prPracticeRemBtn");
    if (remBtn) {
      remBtn.style.display = r.remainingUnsolved > 0 ? "inline-flex" : "none";
      remBtn.onclick = () => startPractice(r.contentObj, false);
    }
    const notesBtn = $("prOpenNotesBtn");
    if (notesBtn) {
      notesBtn.disabled = !r.contentObj.hasNotes;
      notesBtn.onclick = () => openNotesReader(r.contentObj);
    }

    renderPracticeReview();
  }

  function renderPracticeReview() {
    if (!pracLastResult) return;
    const host = $("prReviewList");
    const fmtSol = typeof bridge().formatSolutionHtml === "function"
      ? bridge().formatSolutionHtml
      : (raw) => `<div class="sol-text">${esc(raw || "")}</div>`;

    const rows = pracLastResult.questions.map((q, i) => ({ q, a: pracLastResult.answers[i], i })).filter((x) => {
      if (pracReviewFilter === "correct") return x.a && x.a.isCorrect;
      if (pracReviewFilter === "incorrect") return x.a && !x.a.isCorrect;
      if (pracReviewFilter === "skipped") return !x.a;
      return true;
    });

    host.innerHTML = rows.map(({ q, a, i }) => {
      const st = !a ? "SKIPPED" : (a.isCorrect ? "CORRECT" : "INCORRECT");
      const pillCls = !a ? "" : (a.isCorrect ? "success" : "error");
      return `<article class="error-card">
        <div class="q-meta-row">
          <span class="tonal-pill ${pillCls}">Q${i + 1} • ${st}${a ? " • " + fmtMMSS(a.timeSec) : ""}</span>
          <span class="label-small">${esc(q.qId)}</span>
        </div>
        <div class="title-medium" style="margin:6px 0;">${esc(q.question)}</div>
        <div class="body-medium" style="opacity:0.86;margin-bottom:8px;">Your answer: <strong>${a ? esc(a.selected) : "Skipped"}</strong> • Correct: <strong>${esc(q.correctLetter)}</strong></div>
        <div class="solution-box">${fmtSol(q.solution, q.correctLetter)}</div>
      </article>`;
    }).join("") || `<div class="empty-state">No questions match this filter.</div>`;
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    const ref = $("revRefreshBtn");
    if (ref) ref.addEventListener("click", () => loadTree(true));

    const nb = $("notesBackBtn");
    if (nb) nb.addEventListener("click", () => {
      showRevOverlay("homeScreen");
      if (typeof bridge().switchTab === "function") bridge().switchTab("revision");
    });

    const pb = $("pracPrevBtn");
    if (pb) pb.addEventListener("click", () => { if (pracIdx > 0) { pracIdx--; renderPracticeQuestion(); } });
    const pn = $("pracNextBtn");
    if (pn) pn.addEventListener("click", () => {
      if (!pracSession) return;
      if (pracIdx < pracSession.questions.length - 1) { pracIdx++; renderPracticeQuestion(); }
      else openPracSubmitDialog();
    });
    const palBtn = $("pracPaletteBtn");
    if (palBtn) palBtn.addEventListener("click", openPracPalette);
    const palClose = $("pracPaletteCloseBtn");
    if (palClose) palClose.addEventListener("click", () => $("pracPaletteDialog").classList.remove("open"));
    const subBtn = $("pracSubmitBtn");
    if (subBtn) subBtn.addEventListener("click", openPracSubmitDialog);
    const subCancel = $("psCancelBtn");
    if (subCancel) subCancel.addEventListener("click", () => $("pracSubmitDialog").classList.remove("open"));
    const subConfirm = $("psConfirmBtn");
    if (subConfirm) subConfirm.addEventListener("click", finalizePractice);
    const exitBtn = $("pracExitBtn");
    if (exitBtn) exitBtn.addEventListener("click", openPracSubmitDialog);

    const backLabBtn = $("prBackLabBtn");
    if (backLabBtn) backLabBtn.addEventListener("click", () => {
      showRevOverlay("homeScreen");
      if (typeof bridge().switchTab === "function") bridge().switchTab("revision");
      renderCurrentView();
    });

    document.querySelectorAll("[data-pr-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pracReviewFilter = btn.dataset.prFilter;
        document.querySelectorAll("[data-pr-filter]").forEach((x) => x.classList.toggle("active", x === btn));
        renderPracticeReview();
      });
    });
  }

  // Expose public API for app.js & StudyCoach
  window.RevisionLab = {
    open: () => loadTree(false),
    refresh: () => loadTree(true),
    openContentNotes: (c) => { if (c) openNotesReader(c); },
    startContentPractice: (c) => { if (c) startPractice(c, false); },
    invalidateCache
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindEvents);
  else bindEvents();
})();
