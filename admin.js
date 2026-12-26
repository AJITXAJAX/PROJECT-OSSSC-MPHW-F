/* OSSSC MPHW(F) CBT Practice Portal — Teacher Publishing Dashboard (Zero chrome.* APIs) */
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

  const ICON_MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  const ICON_SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';

  const el = (id) => document.getElementById(id);
  let validatedQuiz = null;

  /* ---------- Theme ---------- */
  function applyTheme(isDark) {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem("ossscDarkMode", isDark ? "1" : "0"); } catch (_) {}
    el("adminThemeBtn").innerHTML = isDark
      ? `${ICON_SUN}<span class="theme-label">Light</span>`
      : `${ICON_MOON}<span class="theme-label">Dark</span>`;
  }

  /* ---------- Helpers ---------- */
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }

  function showStatus(type, msg) {
    const box = el("adminStatusMsg");
    if (!msg) {
      box.className = "status-msg";
      box.textContent = "";
      return;
    }
    box.className = `status-msg show ${type}`;
    box.textContent = msg;
  }

  function slugify(str) {
    return String(str || "osssc-test")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "osssc-test";
  }

  function buildStudentDirectUrl(testId) {
    const target = new URL("./index.html", window.location.href);
    target.searchParams.set("sheetTest", testId);
    return target.toString();
  }

  function extractJson(rawText) {
    let text = String(rawText || "").trim();
    if (!text) throw new Error("Paste quiz JSON or upload a .json file first.");
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) text = fence[1].trim();
    try {
      return JSON.parse(text);
    } catch (e) {
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start !== -1 && end > start) {
        return JSON.parse(text.slice(start, end + 1));
      }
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
      if (opts.length !== 4) {
        warnings.push(`Q${idx + 1}: expected 4 options, found ${opts.length}.`);
      }
      if (!q.question || !String(q.question).trim()) {
        warnings.push(`Q${idx + 1}: question text is empty.`);
      }
      let correctOpt = Number(q.correctOption);
      if (!(correctOpt >= 1 && correctOpt <= Math.max(4, opts.length))) {
        if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < opts.length) {
          correctOpt = q.correctIndex + 1;
        } else {
          warnings.push(`Q${idx + 1}: missing/invalid correctOption (defaulted to 1).`);
          correctOpt = 1;
        }
      }
      if (!q.solution || !String(q.solution).trim()) {
        warnings.push(`Q${idx + 1}: solution explanation is empty.`);
      }

      const section = String(q.section || q.subject || "ANM Syllabus Theory").trim();
      sectionDistribution[section] = (sectionDistribution[section] || 0) + 1;

      return {
        qNo: q.qNo !== undefined && q.qNo !== null ? q.qNo : idx + 1,
        section,
        subject: String(q.subject || raw.subject || "General").trim(),
        unit: String(q.unit || q.chapter || raw.chapter || "").trim(),
        difficulty: String(q.difficulty || "Medium").trim(),
        questionStyle: String(q.questionStyle || "").trim(),
        question: String(q.question || "").trim(),
        options: opts.slice(0, 4),
        correctOption: correctOpt,
        solution: String(q.solution || "").trim()
      };
    });

    const totalQuestions = questions.length;
    const rawMode = String(raw.mode || "").trim().toLowerCase();
    const mode = ["topic_wise", "section_wise", "full_mock"].includes(rawMode)
      ? rawMode
      : (totalQuestions >= 80 ? "full_mock" : "topic_wise");
    const durationMinutes = Number(raw.durationMinutes) > 0
      ? Number(raw.durationMinutes)
      : (isLegacy ? totalQuestions : Math.max(10, Math.round(totalQuestions * 1.2)));
    const negativeMarking = typeof raw.negativeMarking === "number" && raw.negativeMarking >= 0
      ? raw.negativeMarking
      : DEFAULT_NEG;
    const maxMarks = Number(raw.maxMarks) > 0 ? Number(raw.maxMarks) : totalQuestions;
    const testTitle = String(raw.testTitle || raw.sourceName || raw.chapter || "OSSSC Practice Test").trim();

    const normalized = {
      format: "OSSSC_MPHWF_QUIZ_V1",
      exam: String(raw.exam || "OSSSC Multipurpose Health Worker (Female)").trim(),
      mode,
      testTitle,
      totalQuestions,
      maxMarks,
      durationMinutes,
      negativeMarking,
      sectionDistribution,
      questions
    };

    return { normalized, warnings };
  }

  /* ---------- Validate & Render Preview ---------- */
  function runValidate() {
    el("shareBox").classList.remove("show");
    el("staticSnippetWrap").style.display = "none";
    try {
      const parsed = extractJson(el("quizJsonInput").value);
      const { normalized, warnings } = normalizeAndValidate(parsed);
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

      const tbody = el("prevSectionsTbody");
      tbody.innerHTML = "";
      Object.entries(normalized.sectionDistribution).forEach(([sec, cnt]) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${escapeHtml(sec)}</td><td style="text-align:right; font-weight:700;">${cnt}</td>`;
        tbody.appendChild(tr);
      });

      const warnBox = el("prevWarningsBox");
      if (warnings.length > 0) {
        warnBox.className = "status-msg show warn";
        warnBox.textContent = `Warnings (${warnings.length}): ` + warnings.slice(0, 5).join(" | ") + (warnings.length > 5 ? " ..." : "");
      } else {
        warnBox.className = "status-msg show ok";
        warnBox.textContent = "All questions validated cleanly with zero warnings.";
      }

      el("publishBtn").disabled = !WEB_APP_URL;
      el("downloadBtn").disabled = false;
      showStatus(
        WEB_APP_URL ? "ok" : "warn",
        WEB_APP_URL
          ? `Ready to publish "${normalized.testTitle}" (${normalized.totalQuestions} Qs).`
          : "Validated! Paste your Google Apps Script /exec URL in config.js to publish to Google Sheets, or download the clean .json file."
      );
    } catch (err) {
      validatedQuiz = null;
      el("publishBtn").disabled = true;
      el("downloadBtn").disabled = true;
      showStatus("err", err.message || String(err));
    }
  }

  /* ---------- Publish to Google Sheet TEST-BANK ---------- */
  async function publishToSheet() {
    if (!validatedQuiz) return runValidate();
    if (!WEB_APP_URL) {
      showStatus("err", "Setup required: paste your Google Apps Script /exec URL in config.js.");
      return;
    }
    const pin = el("teacherPinInput").value.trim();
    if (!pin) {
      showStatus("err", "Enter your Teacher PIN before publishing.");
      el("teacherPinInput").focus();
      return;
    }

    el("publishBtn").disabled = true;
    el("publishBtn").textContent = "Publishing...";
    showStatus("info", "Sending quiz to Google Sheet TEST-BANK...");

    try {
      const res = await fetch(WEB_APP_URL, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "publishTest", pin, quiz: validatedQuiz })
      });
      const data = await res.json();
      if (!data || !data.ok) {
        throw new Error((data && data.error) || "Publish failed.");
      }

      const link = buildStudentDirectUrl(data.testId);
      el("shareLinkInput").value = link;
      const waText = encodeURIComponent(
        `OSSSC MPHW(F) CBT Practice Test\n\n*${validatedQuiz.testTitle}*\nQuestions: ${validatedQuiz.totalQuestions} | Time: ${validatedQuiz.durationMinutes} min | Marking: +1 / -${validatedQuiz.negativeMarking}\n\nStart Exam: ${link}`
      );
      el("whatsappShareLink").href = `https://wa.me/?text=${waText}`;
      el("shareBox").classList.add("show");
      showStatus("ok", `Published! Test ID: ${data.testId}`);
      loadPublishedTests();
    } catch (err) {
      showStatus("err", "Publish error: " + (err.message || err));
    } finally {
      el("publishBtn").disabled = false;
      el("publishBtn").textContent = "Publish to Portal";
    }
  }

  /* ---------- Download Clean JSON ---------- */
  function downloadCleanJson() {
    if (!validatedQuiz) return;
    const slug = slugify(validatedQuiz.testTitle);
    const blob = new Blob([JSON.stringify(validatedQuiz, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.json`;
    a.click();
    URL.revokeObjectURL(url);

    const entry = {
      slug,
      testTitle: validatedQuiz.testTitle,
      mode: validatedQuiz.mode,
      totalQuestions: validatedQuiz.totalQuestions,
      durationMinutes: validatedQuiz.durationMinutes,
      negativeMarking: validatedQuiz.negativeMarking
    };
    el("staticSnippetPre").textContent = JSON.stringify(entry);
    el("staticSnippetWrap").style.display = "block";
    showStatus("ok", `Downloaded ${slug}.json and generated tests/index.json entry below.`);
  }

  /* ---------- List & Toggle Published Sheet Tests ---------- */
  async function loadPublishedTests() {
    const wrap = el("publishedTestsList");
    if (!WEB_APP_URL) {
      wrap.innerHTML = `<p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">Setup needed: paste your Google Apps Script <code>/exec</code> URL in <code>config.js</code> to manage live Google Sheet tests.</p>`;
      return;
    }
    wrap.innerHTML = `<p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">Loading...</p>`;
    try {
      const res = await fetch(`${WEB_APP_URL}?action=listTests&includeArchived=1`, { method: "GET", redirect: "follow" });
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.tests) || data.tests.length === 0) {
        wrap.innerHTML = `<p style="font-size:13px; color:var(--md-sys-color-on-surface-variant);">No tests published to Google Sheet yet.</p>`;
        return;
      }
      wrap.innerHTML = "";
      data.tests.forEach((t) => {
        const isActive = (t.status || "ACTIVE").toUpperCase() === "ACTIVE";
        const row = document.createElement("div");
        row.className = "sheet-test-row";
        row.innerHTML = `
          <div style="min-width:0; flex:1;">
            <div style="font-size:13.5px; font-weight:700;">${escapeHtml(t.testTitle)}</div>
            <div style="font-size:11.5px; color:var(--md-sys-color-on-surface-variant);">
              ${escapeHtml(t.testId)} &bull; ${t.totalQuestions}Q &bull; ${t.durationMinutes}m &bull;
              <strong style="color:${isActive ? "var(--md-sys-color-success)" : "var(--md-sys-color-warning)"};">${isActive ? "ACTIVE" : "ARCHIVED"}</strong>
            </div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-surface btn-sm copy-btn">Copy Link</button>
            <button type="button" class="btn ${isActive ? "btn-outline" : "btn-tonal"} btn-sm toggle-btn">${isActive ? "Archive" : "Activate"}</button>
          </div>
        `;
        row.querySelector(".copy-btn").addEventListener("click", async () => {
          const link = buildStudentDirectUrl(t.testId);
          try {
            await navigator.clipboard.writeText(link);
            showStatus("ok", `Copied link for "${t.testTitle}".`);
          } catch (_) {
            prompt("Copy student link:", link);
          }
        });
        row.querySelector(".toggle-btn").addEventListener("click", async () => {
          const pin = el("teacherPinInput").value.trim();
          if (!pin) {
            showStatus("err", "Enter your Teacher PIN above to Archive/Activate tests.");
            el("teacherPinInput").focus();
            return;
          }
          const nextStatus = isActive ? "ARCHIVED" : "ACTIVE";
          try {
            const resp = await fetch(WEB_APP_URL, {
              method: "POST",
              redirect: "follow",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({ action: "toggleTestStatus", pin, testId: t.testId, status: nextStatus })
            });
            const rJson = await resp.json();
            if (!rJson || !rJson.ok) throw new Error((rJson && rJson.error) || "Toggle failed.");
            showStatus("ok", `Updated "${t.testTitle}" to ${nextStatus}.`);
            loadPublishedTests();
          } catch (err) {
            showStatus("err", err.message || String(err));
          }
        });
        wrap.appendChild(row);
      });
    } catch (err) {
      wrap.innerHTML = `<p style="font-size:13px; color:var(--md-sys-color-error);">Failed to load tests: ${escapeHtml(err.message || err)}</p>`;
    }
  }

  async function checkBackend() {
    const chip = el("adminBackendStatus");
    if (!WEB_APP_URL) {
      chip.textContent = "Backend: Setup Needed";
      showStatus("warn", "Paste your Google Apps Script /exec URL into config.js to connect live Sheet sync.");
      return;
    }
    try {
      const res = await fetch(`${WEB_APP_URL}?action=listTests&includeArchived=1`, { method: "GET", redirect: "follow" });
      const data = await res.json();
      if (data && data.ok) {
        const count = Array.isArray(data.tests) ? data.tests.length : (data.testsCount || 0);
        chip.textContent = `Connected (${count} Tests)`;
      } else {
        chip.textContent = "Backend: Warning";
      }
    } catch (_) {
      chip.textContent = "Backend: Unreachable";
    }
  }

  function init() {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark");
    el("adminThemeBtn").addEventListener("click", () => {
      applyTheme(document.documentElement.getAttribute("data-theme") !== "dark");
    });

    el("jsonFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        el("quizJsonInput").value = String(reader.result || "");
        runValidate();
      };
      reader.readAsText(file);
    });

    el("validateBtn").addEventListener("click", runValidate);
    el("publishBtn").addEventListener("click", publishToSheet);
    el("downloadBtn").addEventListener("click", downloadCleanJson);
    el("refreshTestsBtn").addEventListener("click", loadPublishedTests);
    el("copyShareLinkBtn").addEventListener("click", async () => {
      const link = el("shareLinkInput").value;
      try {
        await navigator.clipboard.writeText(link);
        el("copyShareLinkBtn").textContent = "Copied!";
        setTimeout(() => { el("copyShareLinkBtn").textContent = "Copy Student Link"; }, 1800);
      } catch (_) {
        el("shareLinkInput").select();
      }
    });

    checkBackend();
    loadPublishedTests();
  }

  init();
})();
