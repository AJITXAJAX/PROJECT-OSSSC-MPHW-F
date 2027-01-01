/* Minimalist Color-Coded Podcast List & Inline M3 Player — OSSSC MPHW(F) Portal v42 */
(function () {
  "use strict";

  const SPEEDS = [1, 1.25, 1.5];
  let episodes = [];
  let loaded = false;
  let loading = false;
  let currentEp = null;
  let fetchingId = "";
  let currentMode = "blob"; // "blob" | "embed"
  let currentEmbedUrl = "";
  let loadError = "";
  let speedIdx = 0;
  let lastSavedSec = -1;
  const audioCache = {}; // fileId -> { mode: "blob"|"embed", url }
  const audioEl = new Audio();
  audioEl.preload = "metadata";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const bridge = () => window.OSSSC_APP || {};

  function stateKey() {
    const stu = typeof bridge().getStudent === "function" ? bridge().getStudent() : null;
    const roll = stu && stu.rollNo ? String(stu.rollNo).trim().toUpperCase() : "ANON";
    return `ossscPodcastState_v2_${roll}`;
  }

  function readState() {
    try { return JSON.parse(localStorage.getItem(stateKey()) || "{}") || {}; } catch (_) { return {}; }
  }

  function saveState(podId, patch) {
    if (!podId) return;
    const map = readState();
    const prev = map[podId] || {};
    map[podId] = Object.assign({}, prev, patch);
    try { localStorage.setItem(stateKey(), JSON.stringify(map)); } catch (_) {}
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function fmtDate(iso) {
    const s = String(iso || "").trim();
    if (!s) return "";
    const parts = s.split("-");
    if (parts.length !== 3) return s;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mIdx = parseInt(parts[1], 10) - 1;
    return `${parseInt(parts[2], 10)} ${months[mIdx] || parts[1]} ${parts[0]}`;
  }

  let heroPulseHandle = null;
  let listPulseHandle = null;

  function syncNavPodcastDot(hasNew) {
    const skillNav = document.querySelector('.m3-nav-btn[data-tab="skills"] .m3-nav-pill');
    if (skillNav) {
      let dot = skillNav.querySelector(".pod-nav-dot");
      if (hasNew && !dot) {
        dot = document.createElement("span");
        dot.className = "pod-nav-dot";
        dot.setAttribute("aria-hidden", "true");
        skillNav.appendChild(dot);
      } else if (!hasNew && dot) {
        window.PortalFX?.vanishBadge?.(dot);
      }
    }
    const podSeg = document.querySelector('.skill-seg-btn[data-skill-sub="podcast"]');
    if (podSeg) {
      let sdot = podSeg.querySelector(".pod-seg-dot");
      if (hasNew && !sdot) {
        sdot = document.createElement("span");
        sdot.className = "pod-seg-dot";
        sdot.setAttribute("aria-hidden", "true");
        podSeg.appendChild(sdot);
      } else if (!hasNew && sdot) {
        window.PortalFX?.vanishBadge?.(sdot);
      }
    }
  }

  function updateHeroBanner() {
    const b = $("latestPodcastBanner");
    if (!b) return;
    if (heroPulseHandle) { heroPulseHandle.stop(); heroPulseHandle = null; }
    const st = readState();
    const latestEp = episodes[0] || null;
    const latestUnplayed = !!(latestEp && !(st[latestEp.podcastId] && st[latestEp.podcastId].playedOnce));
    syncNavPodcastDot(latestUnplayed);

    const nextEp = episodes.find((ep) => !(st[ep.podcastId] && st[ep.podcastId].done));
    if (!nextEp) { b.style.display = "none"; return; }
    b.style.display = "flex";
    b.dataset.podcastId = nextEp.podcastId || "";
    const isThisLatestNew = !!(latestEp && nextEp.podcastId === latestEp.podcastId && latestUnplayed);
    b.classList.toggle("has-new-pod", isThisLatestNew);
    const t = $("latestPodcastTitle");
    const m = $("latestPodcastMeta");
    const badge = $("latestPodcastNewBadge");
    if (t) t.textContent = nextEp.title;
    if (m) m.textContent = fmtDate(nextEp.dateAdded);
    if (badge) {
      badge.style.display = isThisLatestNew ? "inline-flex" : "none";
      if (isThisLatestNew) heroPulseHandle = window.PortalFX?.pulseBadge?.(badge) || null;
    }
  }

  function markPlayedOnce(podId) {
    if (!podId) return;
    const st = readState();
    const prev = st[podId] || {};
    if (prev.playedOnce) return;
    saveState(podId, { playedOnce: true });
    const latestEp = episodes[0];
    if (latestEp && latestEp.podcastId === podId) {
      const heroBadge = $("latestPodcastNewBadge");
      if (heroBadge && heroBadge.style.display !== "none") {
        window.PortalFX?.vanishBadge?.(heroBadge, () => {
          $("latestPodcastBanner")?.classList.remove("has-new-pod");
        });
      }
      syncNavPodcastDot(false);
    }
    const cardBadge = document.querySelector(`[data-pod-new-badge="${podId}"]`);
    if (cardBadge) {
      window.PortalFX?.vanishBadge?.(cardBadge);
    }
  }

  async function load(force) {
    if (loading) return;
    if (loaded && !force) { renderList(); return; }
    loading = true;
    const list = $("podEpisodeList");
    if (list) list.innerHTML = `<div class="m3-skel skel-card"></div><div class="m3-skel skel-card"></div>`;
    try {
      const res = await bridge().apiGet({ action: "getPodcasts" });
      if (!res || !res.ok) throw new Error((res && res.error) || "Could not load podcasts.");
      episodes = Array.isArray(res.podcasts) ? res.podcasts : [];
      loaded = true;
      updateHeroBanner();
      renderList();
    } catch (err) {
      if (list) list.innerHTML = `<div class="empty-state">${esc(err.message || "Failed to load podcasts.")}</div>`;
    } finally {
      loading = false;
    }
  }

  function syncInlineProgress() {
    if (!currentEp || currentMode !== "blob") return;
    const cur = audioEl.currentTime || 0;
    const dur = audioEl.duration || 0;
    const curNode = $("podInlineCur");
    const durNode = $("podInlineDur");
    const rng = $("podInlineSeek");
    if (curNode) curNode.textContent = fmtTime(cur);
    if (durNode && dur > 0) durNode.textContent = fmtTime(dur);
    if (rng && dur > 0) rng.value = String((cur / dur) * 100);
  }

  function renderList() {
    const pill = $("podCountPill");
    const list = $("podEpisodeList");
    const st = readState();
    let listenedCnt = 0;
    episodes.forEach((ep) => { if (st[ep.podcastId] && st[ep.podcastId].done) listenedCnt++; });
    const pendingCnt = Math.max(0, episodes.length - listenedCnt);
    if (pill) {
      pill.textContent = episodes.length
        ? `${pendingCnt} Pending • ${listenedCnt} Listened`
        : "0 Episodes";
    }
    if (!list) return;
    if (!episodes.length) {
      list.innerHTML = `<div class="empty-state">No podcasts published yet. Add one from Sheet Studio → Podcast tab!</div>`;
      return;
    }

    const PLAY_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
    const PAUSE_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
    const SPIN_SVG = `<svg class="pod-spinner" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>`;

    list.innerHTML = episodes.map((ep, idx) => {
      const p = st[ep.podcastId] || {};
      const isDone = !!p.done;
      const isLatestUnplayed = idx === 0 && !p.playedOnce && !isDone;
      const isCurrent = !!(currentEp && currentEp.podcastId === ep.podcastId);
      const isFetching = fetchingId === ep.podcastId;
      const isPlaying = isCurrent && currentMode === "blob" && !audioEl.paused && !isFetching;

      const cardCls = `pod-min-card ${isDone ? "is-listened" : "is-pending"}${isCurrent ? " is-playing" : ""}${isLatestUnplayed ? " is-latest-new" : ""}`;
      const btnIcon = isFetching ? SPIN_SVG : (isPlaying ? PAUSE_SVG : PLAY_SVG);
      const statusBadge = isDone
        ? `<span class="pod-status-pill is-done">Listened &#10003;</span>`
        : (isLatestUnplayed
            ? `<span class="pod-status-pill is-new pod-new-animated" data-pod-new-badge="${esc(ep.podcastId)}">NEW</span>`
            : `<span class="pod-status-pill is-new">New</span>`);

      let inlinePlayer = "";
      if (isCurrent) {
        if (loadError) {
          inlinePlayer = `<div class="pod-inline-bar"><div class="label-small" style="color:var(--md-sys-color-error);">${esc(loadError)}</div></div>`;
        } else if (isFetching) {
          inlinePlayer = `<div class="pod-inline-bar"><div class="label-small" style="opacity:0.8;">Loading audio…</div></div>`;
        } else if (currentMode === "embed") {
          inlinePlayer = `<div class="pod-inline-bar">
            <iframe src="${esc(currentEmbedUrl)}" class="pod-embed-frame" allow="autoplay" title="${esc(ep.title)}"></iframe>
            <div style="display:flex;justify-content:flex-end;margin-top:6px;">
              <button type="button" class="btn btn-tonal btn-compact" data-pod-mark="${esc(ep.podcastId)}">${isDone ? "Mark as New" : "Mark Listened ✓"}</button>
            </div>
          </div>`;
        } else {
          const cur = audioEl.currentTime || 0;
          const dur = audioEl.duration || 0;
          const pct = dur > 0 ? (cur / dur) * 100 : 0;
          inlinePlayer = `<div class="pod-inline-bar">
            <div class="pod-scrub-row">
              <span class="label-small tabular" id="podInlineCur">${fmtTime(cur)}</span>
              <input type="range" id="podInlineSeek" min="0" max="100" value="${pct.toFixed(1)}" step="0.2" class="pod-seek-range" aria-label="Seek audio" />
              <span class="label-small tabular" id="podInlineDur">${fmtTime(dur)}</span>
            </div>
            <div class="pod-inline-ctrls">
              <button type="button" class="btn btn-outlined btn-compact" id="podInlineBack">&minus;10s</button>
              <button type="button" class="btn btn-filled btn-compact" id="podInlinePlay">${isPlaying ? "Pause" : "Play"}</button>
              <button type="button" class="btn btn-outlined btn-compact" id="podInlineFwd">+10s</button>
              <button type="button" class="btn btn-tonal btn-compact tabular" id="podInlineSpd">${SPEEDS[speedIdx]}x</button>
            </div>
          </div>`;
        }
      }

      return `<article class="${cardCls}">
        <div class="pod-min-row">
          <button type="button" class="pod-min-play" data-pod-play="${esc(ep.podcastId)}" aria-label="${isPlaying ? "Pause" : "Play"} ${esc(ep.title)}">${btnIcon}</button>
          <div class="pod-min-meta">
            <div class="pod-min-title">${esc(ep.title)}</div>
            <div class="pod-min-sub">
              <span>${esc(fmtDate(ep.dateAdded))}</span>
              ${statusBadge}
            </div>
          </div>
        </div>
        ${inlinePlayer}
      </article>`;
    }).join("");

    if (listPulseHandle) { listPulseHandle.stop(); listPulseHandle = null; }
    const animBadge = list.querySelector(".pod-new-animated");
    if (animBadge) listPulseHandle = window.PortalFX?.pulseBadge?.(animBadge) || null;

    list.querySelectorAll("[data-pod-play]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ep = episodes.find((x) => x.podcastId === btn.dataset.podPlay);
        if (ep) toggleEpisode(ep);
      });
    });
    list.querySelectorAll("[data-pod-mark]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.podMark;
        const curDone = !!(readState()[id] && readState()[id].done);
        saveState(id, { done: !curDone });
        updateHeroBanner();
        renderList();
      });
    });
    $("podInlinePlay")?.addEventListener("click", () => {
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
      renderList();
    });
    $("podInlineBack")?.addEventListener("click", () => {
      audioEl.currentTime = Math.max(0, (audioEl.currentTime || 0) - 10);
      syncInlineProgress();
    });
    $("podInlineFwd")?.addEventListener("click", () => {
      audioEl.currentTime = Math.min(audioEl.duration || 0, (audioEl.currentTime || 0) + 10);
      syncInlineProgress();
    });
    $("podInlineSpd")?.addEventListener("click", (e) => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      audioEl.playbackRate = SPEEDS[speedIdx];
      e.currentTarget.textContent = `${SPEEDS[speedIdx]}x`;
    });
    $("podInlineSeek")?.addEventListener("input", (e) => {
      if (!audioEl.duration) return;
      audioEl.currentTime = (Number(e.target.value) / 100) * audioEl.duration;
      syncInlineProgress();
    });
  }

  function setupMediaSession(ep) {
    try {
      if (!("mediaSession" in navigator)) return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ep.title,
        artist: "OSSSC MPHW(F) Portal"
      });
      navigator.mediaSession.setActionHandler("play", () => { audioEl.play().catch(() => {}); renderList(); });
      navigator.mediaSession.setActionHandler("pause", () => { audioEl.pause(); renderList(); });
      navigator.mediaSession.setActionHandler("seekbackward", () => { audioEl.currentTime = Math.max(0, audioEl.currentTime - 10); });
      navigator.mediaSession.setActionHandler("seekforward", () => { audioEl.currentTime = Math.min(audioEl.duration || 0, audioEl.currentTime + 10); });
    } catch (_) {}
  }

  async function toggleEpisode(ep) {
    if (currentEp && currentEp.podcastId === ep.podcastId && currentMode === "blob" && audioEl.src && !loadError && !fetchingId) {
      if (audioEl.paused) await audioEl.play().catch(() => {});
      else audioEl.pause();
      renderList();
      return;
    }

    currentEp = ep;
    loadError = "";
    fetchingId = ep.podcastId;
    lastSavedSec = -1;
    audioEl.pause();
    renderList();

    try {
      let srcInfo = null;
      if (ep.audioFileId && audioCache[ep.audioFileId]) {
        srcInfo = audioCache[ep.audioFileId];
      } else if (ep.audioFileId) {
        const res = await bridge().apiGet({ action: "getPodcastAudio", fileId: ep.audioFileId });
        if (!res || !res.ok) throw new Error((res && res.error) || "Audio failed to load.");
        if (res.mode === "blob" && res.base64) {
          const bin = atob(res.base64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          srcInfo = { mode: "blob", url: URL.createObjectURL(new Blob([bytes], { type: res.mimeType || "audio/mpeg" })) };
        } else {
          srcInfo = { mode: "embed", url: res.embedUrl || `https://drive.google.com/file/d/${ep.audioFileId}/preview` };
        }
        audioCache[ep.audioFileId] = srcInfo;
      } else if (ep.audioUrl) {
        srcInfo = { mode: "blob", url: ep.audioUrl };
      }

      if (!srcInfo) throw new Error("No audio source available.");
      fetchingId = "";

      if (srcInfo.mode === "embed") {
        currentMode = "embed";
        currentEmbedUrl = srcInfo.url;
        markPlayedOnce(ep.podcastId);
        renderList();
        return;
      }

      currentMode = "blob";
      audioEl.src = srcInfo.url;
      audioEl.playbackRate = SPEEDS[speedIdx];
      const saved = readState()[ep.podcastId];
      audioEl.onloadedmetadata = () => {
        if (saved && saved.pos > 5 && !saved.done && saved.pos < (audioEl.duration || 0) - 5) {
          audioEl.currentTime = saved.pos;
        }
        syncInlineProgress();
      };
      await audioEl.play().catch(() => {});
      markPlayedOnce(ep.podcastId);
      setupMediaSession(ep);
      renderList();
    } catch (err) {
      fetchingId = "";
      loadError = err.message || "Could not play audio.";
      renderList();
    }
  }

  async function openPodcast(podcastId, opts) {
    if (!loaded) await load(false);
    const st = readState();
    let target = podcastId ? episodes.find((ep) => ep.podcastId === podcastId) : null;
    if (!target) target = episodes.find((ep) => !(st[ep.podcastId] && st[ep.podcastId].done)) || episodes[0];
    if (!target) return;
    if (!opts || opts.autoPlay !== false) {
      await toggleEpisode(target);
    } else {
      currentEp = target;
      renderList();
    }
    setTimeout(() => {
      const btn = document.querySelector(`[data-pod-play="${CSS.escape ? CSS.escape(target.podcastId) : target.podcastId}"]`);
      const card = btn ? btn.closest(".pod-min-card") : null;
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  }

  function wireEvents() {
    $("podRefreshBtn")?.addEventListener("click", () => load(true));
    $("latestPodcastBanner")?.addEventListener("click", (e) => {
      const pid = e.currentTarget?.dataset?.podcastId || "";
      window.OSSSC_APP?.switchTab?.("skills", { subTab: "podcast" });
      window.SkillLab?.openPodcast?.(pid, { autoPlay: true });
    });
    audioEl.addEventListener("timeupdate", () => {
      syncInlineProgress();
      const cur = audioEl.currentTime || 0;
      const dur = audioEl.duration || 0;
      if (currentEp && Math.abs(cur - lastSavedSec) >= 3) {
        lastSavedSec = cur;
        const prev = readState()[currentEp.podcastId] || {};
        const done = prev.done || (dur > 0 && cur / dur >= 0.85);
        saveState(currentEp.podcastId, { pos: Math.floor(cur), dur: Math.floor(dur), done });
        if (done && !prev.done) {
          window.PortalFX?.sfx?.correct?.(2);
          updateHeroBanner();
          renderList();
        }
      }
    });
    audioEl.addEventListener("play", () => {
      if (currentEp) markPlayedOnce(currentEp.podcastId);
      renderList();
    });
    audioEl.addEventListener("pause", renderList);
    audioEl.addEventListener("ended", () => {
      if (currentEp) {
        saveState(currentEp.podcastId, { pos: 0, done: true, playedOnce: true });
        window.StudyCoach?.markTaskDone?.("podcast", { podcastId: currentEp.podcastId });
        updateHeroBanner();
        renderList();
      }
    });
  }

  window.PodcastLab = { load, toggleEpisode, openPodcast, refreshState: () => { updateHeroBanner(); renderList(); } };
  document.addEventListener("DOMContentLoaded", () => {
    wireEvents();
    setTimeout(() => { if (!loaded) load(false); }, 1800);
  });
})();
