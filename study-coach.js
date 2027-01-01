/* Smart Daily Guided Study Coach (1-Step-At-A-Time) & Competitive Fire Rival Alerts — v46 */
(function () {
  "use strict";

  const STEPS = ["error_lab", "podcast", "notes", "practice", "cbt_test", "speed_math", "english_vocab"];
  const STEP_META = {
    error_lab: { label: "Error Correction", btn: "Fix Errors Now" },
    podcast: { label: "Content Podcast", btn: "Listen Now" },
    notes: { label: "Revision Notes", btn: "Read Notes" },
    practice: { label: "Practice Problems", btn: "Start Practice" },
    cbt_test: { label: "Timed CBT Test", btn: "Take Timed Test" },
    speed_math: { label: "Speed Math Drill", btn: "Start Speed Math" },
    english_vocab: { label: "English Vocab Drill", btn: "Practice Vocab" }
  };
  const PRAISE_LINES = [
    "Every completed step brings your OSSSC MPHW(F) dream closer!",
    "That focus is how toppers are built — ready for your next step?",
    "Great consistency! Small daily wins create huge exam confidence.",
    "Awesome work! Keep this momentum rolling straight into the next step."
  ];
  const FLAME_SVG = `<svg class="sc-flame-svg" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path fill="#EA580C" d="M12.5 2C11 6 7 8 7 13a5 5 0 0 0 10 0c0-2.5-1.2-4.8-2.8-6.4-.2 1.8-.9 2.9-1.7 3.4.5-2.5 0-5.2 0-8z"/>
    <path fill="#FACC15" d="M12.2 11.5c-.8 1.5-2.2 2.4-2.2 4.3a2.4 2.4 0 0 0 4.8 0c0-1.6-1.1-2.8-2.6-4.3z"/>
  </svg>`;

  let serverState = null;
  let localProg = null;
  let pendingReward = null; // { step, message }
  let flameHandle = null;
  let loading = false;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const bridge = () => window.OSSSC_APP || {};

  function getRoll() {
    const s = typeof bridge().getStudent === "function" ? bridge().getStudent() : null;
    return s && s.rollNo ? String(s.rollNo).trim().toUpperCase() : "";
  }
  function getFirstName() {
    const s = typeof bridge().getStudent === "function" ? bridge().getStudent() : null;
    const n = s && (s.studentName || s.name) ? String(s.studentName || s.name).trim() : "";
    return n ? n.split(/\s+/)[0] : "Aspirant";
  }
  function storageKey(roll) {
    return `ossscStudyCoach_v1_${roll || "ANON"}`;
  }
  function readLocal(roll) {
    try {
      const d = JSON.parse(localStorage.getItem(storageKey(roll)) || "null");
      if (d && typeof d === "object") return d;
    } catch (_) {}
    return { activeContentKey: "", activeStepIndex: 0, cycleCompletedSteps: [], notesDone: {}, podcastState: {}, cycleStartedAt: new Date().toISOString() };
  }
  function writeLocal(roll, obj) {
    try { localStorage.setItem(storageKey(roll), JSON.stringify(obj)); } catch (_) {}
  }

  function syncRemote() {
    const roll = getRoll();
    if (!roll || !localProg) return;
    const payload = {
      action: "saveStudyCoachProgress",
      rollNo: roll,
      activeContentKey: localProg.activeContentKey || "",
      activeStepIndex: localProg.activeStepIndex || 0,
      cycleCompletedSteps: localProg.cycleCompletedSteps || [],
      notesDone: localProg.notesDone || {},
      podcastState: localProg.podcastState || {}
    };
    if (typeof bridge().apiPost === "function") {
      bridge().apiPost(payload).catch(() => {
        if (typeof bridge().enqueue === "function") bridge().enqueue(payload);
      });
    }
  }

  function mergeProgress(roll, remote) {
    const loc = readLocal(roll);
    if (!remote) return loc;
    const notesDone = Object.assign({}, remote.notesDone || {}, loc.notesDone || {});
    const podcastState = Object.assign({}, remote.podcastState || {}, loc.podcastState || {});
    // Prefer whichever progress has an active key and more completed steps if same content
    let activeContentKey = loc.activeContentKey || remote.activeContentKey || "";
    let cycleCompletedSteps = Array.isArray(loc.cycleCompletedSteps) ? loc.cycleCompletedSteps.slice() : [];
    if (remote.activeContentKey && remote.activeContentKey === activeContentKey) {
      const set = new Set([...(remote.cycleCompletedSteps || []), ...cycleCompletedSteps]);
      cycleCompletedSteps = Array.from(set);
    } else if (!loc.activeContentKey && remote.activeContentKey) {
      activeContentKey = remote.activeContentKey;
      cycleCompletedSteps = Array.isArray(remote.cycleCompletedSteps) ? remote.cycleCompletedSteps.slice() : [];
    }
    return {
      activeContentKey,
      activeStepIndex: loc.activeStepIndex || remote.activeStepIndex || 0,
      cycleCompletedSteps,
      notesDone,
      podcastState,
      cycleStartedAt: loc.cycleStartedAt || remote.updatedAt || new Date().toISOString()
    };
  }

  function getActiveContentObj() {
    const list = (serverState && Array.isArray(serverState.orderedContents)) ? serverState.orderedContents : [];
    if (!list.length) return null;
    if (localProg && localProg.activeContentKey) {
      const found = list.find((c) => c.contentKey === localProg.activeContentKey);
      if (found) return found;
    }
    return list[0];
  }

  function isStepNeeded(step, contentObj) {
    const done = new Set((localProg && localProg.cycleCompletedSteps) || []);
    if (done.has(step)) return false;
    if (step === "error_lab") return (serverState?.unsolvedErrorCount || 0) > 0;
    if (step === "podcast") {
      if (!contentObj || !contentObj.podcastId) return false;
      const ps = (localProg && localProg.podcastState) || {};
      return !(ps[contentObj.podcastId] && ps[contentObj.podcastId].done);
    }
    if (step === "notes") {
      if (!contentObj || !contentObj.hasNotes) return false;
      const nd = (localProg && localProg.notesDone) || {};
      return !nd[contentObj.contentKey];
    }
    if (step === "practice") return Boolean(contentObj && contentObj.studentPendingQs > 0);
    if (step === "cbt_test") return true;
    if (step === "speed_math") return true;
    if (step === "english_vocab") return true;
    return false;
  }

  function computeActiveStep(contentObj) {
    for (let i = 0; i < STEPS.length; i++) {
      if (isStepNeeded(STEPS[i], contentObj)) return { step: STEPS[i], idx: i };
    }
    return null; // All 7 steps finished for this content!
  }

  function advanceToNextContent() {
    const list = (serverState && Array.isArray(serverState.orderedContents)) ? serverState.orderedContents : [];
    if (!list.length) return;
    const curIdx = list.findIndex((c) => c.contentKey === localProg.activeContentKey);
    const nextIdx = (curIdx >= 0 && curIdx < list.length - 1) ? (curIdx + 1) : 0;
    localProg.activeContentKey = list[nextIdx].contentKey;
    localProg.activeStepIndex = 0;
    localProg.cycleCompletedSteps = [];
    localProg.cycleStartedAt = new Date().toISOString();
    writeLocal(getRoll(), localProg);
    syncRemote();
  }

  function buildStepCopy(step, c) {
    if (step === "error_lab") {
      const n = serverState?.unsolvedErrorCount || 0;
      const target = Math.min(10, n);
      return { title: "Clear Pending Errors", sub: `Fix ${target} unsolved error${target === 1 ? "" : "s"} (${n} remaining in Error Lab).` };
    }
    if (step === "podcast") return { title: "Listen to Content Podcast", sub: `Play "${c?.podcastTitle || c?.content}" to build core clarity.` };
    if (step === "notes") return { title: "Finish Revision Notes", sub: `Read "${c?.content}" notes & tap Mark Notes Completed.` };
    if (step === "practice") return { title: "Solve Practice Problems", sub: `${c?.studentPendingQs || 0} pending QBANK-2027 question${c?.studentPendingQs === 1 ? "" : "s"} in "${c?.content}".` };
    if (step === "cbt_test") return { title: "Take Timed CBT Test", sub: `Complete one timed test on "${c?.unit || c?.content}" (60s/Q).` };
    if (step === "speed_math") return { title: "Speed Math Sprint", sub: "Complete 1 Skill Math drill (10+ solved) and Finish & Save." };
    return { title: "English Vocab Drill", sub: "Complete 1 Skill English vocab drill (Today's 5 Words) & Save." };
  }

  function buildRivalAlert(contentObj) {
    const ri = serverState?.rivalIntel;
    if (!ri) return null;
    if (ri.isTopper && ri.chasingRivalAlert) {
      const ch = ri.chasingRivalAlert;
      return `You're #1 — don't slow down! ${ch.name} is catching up (${ch.markGap} marks / ${ch.xpGap} XP behind). Protect your top spot!`;
    }
    if (contentObj && contentObj.studentPendingQs > 0 && Array.isArray(contentObj.peersCompleted) && contentObj.peersCompleted.length) {
      const ahead = contentObj.peersCompleted.find((p) => p.doneQs > contentObj.studentDoneQs);
      if (ahead) {
        return `${ahead.label} has already finished ${ahead.doneQs}/${ahead.totalQs} Qs in "${contentObj.content}" — ${contentObj.studentPendingQs} still pending on your side. Catch up now!`;
      }
    }
    if (ri.rankRivalAlert) {
      const rv = ri.rankRivalAlert;
      return `${rv.name} is ahead at Rank #${rv.rank} — just ${rv.markGap} marks ahead of you. Push through this step to close the gap!`;
    }
    return null;
  }

  function launchStep(step, contentObj) {
    if (step === "error_lab") {
      bridge().switchTab?.("errors");
      return;
    }
    if (step === "podcast") {
      bridge().switchTab?.("skills", { subTab: "podcast" });
      window.SkillLab?.openPodcast?.(contentObj?.podcastId || "", { autoPlay: true });
      return;
    }
    if (step === "notes") {
      if (window.RevisionLab?.openContentNotes && contentObj) {
        window.RevisionLab.openContentNotes(contentObj);
      } else {
        bridge().switchTab?.("revision");
      }
      return;
    }
    if (step === "practice") {
      if (window.RevisionLab?.startContentPractice && contentObj) {
        window.RevisionLab.startContentPractice(contentObj);
      } else {
        bridge().switchTab?.("revision");
      }
      return;
    }
    if (step === "cbt_test") {
      const launcher = document.querySelector("#tab-tests .surface-card");
      if (launcher) launcher.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (step === "speed_math") {
      bridge().switchTab?.("skills", { subTab: "math" });
      return;
    }
    if (step === "english_vocab") {
      bridge().switchTab?.("skills", { subTab: "english" });
      const todayBtn = document.querySelector('[data-se-pool="today"]');
      if (todayBtn) todayBtn.click();
    }
  }

  function render() {
    const host = $("studyCoachCard");
    if (!host) return;
    if (flameHandle) { flameHandle.stop(); flameHandle = null; }

    const roll = getRoll();
    if (!roll) {
      host.style.display = "none";
      return;
    }
    host.style.display = "block";
    if (!serverState || !localProg) {
      host.innerHTML = `<div class="m3-skel skel-line" style="width:45%;height:14px;margin-bottom:10px;"></div><div class="m3-skel skel-line" style="width:80%;height:20px;margin-bottom:8px;"></div><div class="m3-skel skel-pill" style="width:150px;height:40px;"></div>`;
      return;
    }

    let contentObj = getActiveContentObj();
    if (contentObj && !localProg.activeContentKey) {
      localProg.activeContentKey = contentObj.contentKey;
      writeLocal(roll, localProg);
    }

    let active = computeActiveStep(contentObj);
    if (!active && contentObj) {
      advanceToNextContent();
      contentObj = getActiveContentObj();
      active = computeActiveStep(contentObj);
    }
    if (!active || !contentObj) {
      host.style.display = "none";
      return;
    }

    localProg.activeStepIndex = active.idx;
    const copy = buildStepCopy(active.step, contentObj);
    const meta = STEP_META[active.step];
    const doneSet = new Set(localProg.cycleCompletedSteps || []);
    const dotsHtml = STEPS.map((st, idx) => {
      const cls = doneSet.has(st) ? "is-done" : (idx === active.idx ? "is-current" : "");
      return `<span class="sc-dot ${cls}" aria-hidden="true"></span>`;
    }).join("");

    const rivalText = buildRivalAlert(contentObj);
    const rivalHtml = rivalText
      ? `<div class="sc-rival-strip" role="status">
          <span class="sc-flame-wrap">${FLAME_SVG}</span>
          <span class="sc-rival-text">${esc(rivalText)}</span>
        </div>`
      : "";

    host.innerHTML = `
      <div class="sc-top-meta">
        <div class="sc-dots" aria-label="Step ${active.idx + 1} of ${STEPS.length}">${dotsHtml}</div>
        <span class="tonal-pill sc-topic-pill">${esc(contentObj.unit || contentObj.subject)} &bull; ${esc(contentObj.content)}</span>
      </div>
      <div class="sc-main-row">
        <div class="sc-copy">
          <div class="label-small sc-step-eyebrow">STEP ${active.idx + 1} OF ${STEPS.length} &bull; ${esc(meta.label.toUpperCase())}</div>
          <h2 class="title-large sc-title">${esc(copy.title)}</h2>
          <p class="body-medium sc-sub">${esc(copy.sub)}</p>
        </div>
        <button type="button" class="btn btn-filled sc-action-btn" id="scLaunchStepBtn">${esc(meta.btn)} &rarr;</button>
      </div>
      <div class="sc-praise-banner" id="scPraiseBanner" style="display:none;"></div>
      ${rivalHtml}`;

    $("scLaunchStepBtn")?.addEventListener("click", () => launchStep(active.step, contentObj));

    const flameNode = host.querySelector(".sc-flame-svg");
    if (flameNode) flameHandle = window.PortalFX?.flameLoop?.(flameNode) || null;

    if (pendingReward) {
      const pr = pendingReward;
      pendingReward = null;
      const praise = $("scPraiseBanner");
      if (praise) {
        praise.textContent = pr.message;
        praise.style.display = "block";
        setTimeout(() => { if (praise) praise.style.display = "none"; }, 4600);
      }
      window.PortalFX?.celebrateTaskReward?.(
        host,
        pr.isCycleComplete ? "Topic Mastered!" : "Step Complete!",
        { isCycleComplete: !!pr.isCycleComplete }
      );
    }
  }

  function markTaskDone(step, opts) {
    const roll = getRoll();
    if (!roll) return;
    if (!localProg) localProg = readLocal(roll);
    const o = opts || {};

    if (step === "notes" && o.contentKey) {
      if (!localProg.notesDone) localProg.notesDone = {};
      localProg.notesDone[o.contentKey] = true;
    }
    if (step === "podcast" && o.podcastId) {
      if (!localProg.podcastState) localProg.podcastState = {};
      localProg.podcastState[o.podcastId] = { done: true, at: new Date().toISOString() };
    }

    const contentObj = getActiveContentObj();
    const active = computeActiveStep(contentObj);
    if (active && active.step === step) {
      if (!Array.isArray(localProg.cycleCompletedSteps)) localProg.cycleCompletedSteps = [];
      if (!localProg.cycleCompletedSteps.includes(step)) {
        localProg.cycleCompletedSteps.push(step);
      }
      const isCycleComplete = computeActiveStep(contentObj) === null;
      const line = PRAISE_LINES[Math.floor(Math.random() * PRAISE_LINES.length)];
      pendingReward = {
        step,
        isCycleComplete,
        message: isCycleComplete
          ? `Topic Mastered, ${getFirstName()}! Moving on to the next syllabus topic — keep shining!`
          : `Fantastic effort, ${getFirstName()}! ${line}`
      };
    }
    writeLocal(roll, localProg);
    syncRemote();
  }

  function isNoteCompleted(contentKey) {
    const roll = getRoll();
    if (!roll) return false;
    if (!localProg) localProg = readLocal(roll);
    return !!(localProg.notesDone && localProg.notesDone[contentKey]);
  }

  async function load(force) {
    const roll = getRoll();
    if (!roll) { render(); return; }
    if (loading) return;
    if (serverState && !force) { render(); return; }
    loading = true;
    localProg = readLocal(roll);
    render();
    try {
      const res = await bridge().apiGet({ action: "getStudyCoachState", rollNo: roll });
      if (res && res.ok) {
        serverState = res;
        localProg = mergeProgress(roll, res.savedProgress);
        writeLocal(roll, localProg);
      }
    } catch (_) {}
    finally {
      loading = false;
      render();
    }
  }

  window.StudyCoach = {
    load,
    render,
    markTaskDone,
    isNoteCompleted,
    onReturnToDashboard: () => {
      if (pendingReward) render();
      else load(false);
    }
  };
})();
