/* Native M3 Audio Podcast Player & Episode Library — OSSSC MPHW(F) Practice Portal v41 */
(function () {
  "use strict";

  const PROG_KEY = "ossscPodcastProgress_v1";
  const SPEEDS = [0.75, 1, 1.25, 1.5];
  const CATEGORIES = ["All", "Motivation & Support", "Communication Skills", "Presentation Skills", "Exam Mindset", "Nursing & Career", "General"];

  let episodes = [];
  let loaded = false;
  let loading = false;
  let activeCat = "All";
  let searchQ = "";
  let currentEp = null;
  let speedIdx = 1;
  let lastSavedSec = -1;
  const audioCache = {}; // fileId -> { mode: "blob"|"embed", url }
  const audioEl = new Audio();
  audioEl.preload = "metadata";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const bridge = () => window.OSSSC_APP || {};

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function readProgress() {
    try { return JSON.parse(localStorage.getItem(PROG_KEY) || "{}") || {}; } catch (_) { return {}; }
  }
  function saveProgress(podId, posSec, durSec) {
    if (!podId) return;
    const map = readProgress();
    const prev = map[podId] || {};
    const done = durSec > 0 && (posSec / durSec) >= 0.90;
    map[podId] = { pos: Math.floor(posSec), dur: Math.floor(durSec || prev.dur || 0), done: prev.done || done };
    try { localStorage.setItem(PROG_KEY, JSON.stringify(map)); } catch (_) {}
    if (done && !prev.done) {
      window.PortalFX?.sfx?.correct?.(2);
      renderEpisodes();
    }
  }

  function updateHeroBanner() {
    const b = $("latestPodcastBanner");
    if (!b) return;
    if (!episodes.length) { b.style.display = "none"; return; }
    const ep = episodes[0];
    b.style.display = "flex";
    const t = $("latestPodcastTitle");
    const m = $("latestPodcastMeta");
    if (t) t.textContent = ep.title;
    if (m) m.textContent = `${ep.category}${ep.duration ? " • " + ep.duration : ""}`;
  }

  async function load(force) {
    if (loading) return;
    if (loaded && !force) { renderAll(); return; }
    loading = true;
    const list = $("podEpisodeList");
    if (list) list.innerHTML = `<div class="m3-skel skel-card"></div><div class="m3-skel skel-card"></div>`;
    try {
      const res = await bridge().apiGet({ action: "getPodcasts" });
      if (!res || !res.ok) throw new Error((res && res.error) || "Could not load podcasts.");
      episodes = Array.isArray(res.podcasts) ? res.podcasts : [];
      loaded = true;
      updateHeroBanner();
      renderAll();
    } catch (err) {
      if (list) list.innerHTML = `<div class="empty-state">${esc(err.message || "Failed to load podcasts.")}</div>`;
    } finally {
      loading = false;
    }
  }

  function renderChips() {
    const host = $("podCatChips");
    if (!host) return;
    host.innerHTML = CATEGORIES.map((cat) =>
      `<button type="button" class="chip-btn no-check${activeCat === cat ? " active" : ""}" data-pod-cat="${esc(cat)}">${esc(cat)}</button>`
    ).join("");
    host.querySelectorAll("[data-pod-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCat = btn.dataset.podCat;
        renderChips();
        renderEpisodes();
        window.PortalFX?.sfx?.tap?.();
      });
    });
  }

  function renderEpisodes() {
    const pill = $("podCountPill");
    if (pill) pill.textContent = `${episodes.length} Episode${episodes.length === 1 ? "" : "s"}`;
    const list = $("podEpisodeList");
    if (!list) return;
    const q = searchQ.trim().toLowerCase();
    const prog = readProgress();
    const filtered = episodes.filter((ep) => {
      if (activeCat !== "All" && ep.category !== activeCat) return false;
      if (q && !(`${ep.title} ${ep.description} ${ep.category}`.toLowerCase().includes(q))) return false;
      return true;
    });
    if (!filtered.length) {
      list.innerHTML = `<div class="empty-state">${episodes.length ? "No episodes match your filter." : "No podcasts published yet. Upload your first episode from the Sheet Studio → Podcast tab!"}</div>`;
      return;
    }
    list.innerHTML = filtered.map((ep) => {
      const p = prog[ep.podcastId] || {};
      const isPlayingThis = currentEp && currentEp.podcastId === ep.podcastId && !audioEl.paused;
      const badge = p.done
        ? `<span class="tonal-pill success">Listened &#10003;</span>`
        : (p.pos > 5 ? `<span class="tonal-pill primary">Resume ${fmtTime(p.pos)}</span>` : "");
      return `<article class="pod-ep-card${currentEp && currentEp.podcastId === ep.podcastId ? " is-active" : ""}">
        <div class="pod-ep-body">
          <div class="pod-ep-meta">
            <span class="tonal-pill primary">${esc(ep.category)}</span>
            <span class="tonal-pill">${esc(ep.language)}</span>
            ${ep.duration ? `<span class="tonal-pill tabular">${esc(ep.duration)}</span>` : ""}
            ${badge}
          </div>
          <h3 class="title-medium pod-ep-title">${esc(ep.title)}</h3>
          ${ep.description ? `<p class="body-medium pod-ep-desc">${esc(ep.description)}</p>` : ""}
          <div class="label-small" style="color:var(--md-sys-color-on-surface-variant);">${esc(ep.dateAdded || "")}</div>
        </div>
        <button type="button" class="pod-play-fab" data-pod-play="${esc(ep.podcastId)}" aria-label="${isPlayingThis ? "Pause" : "Play"} ${esc(ep.title)}">
          ${isPlayingThis
            ? `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`
            : `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`}
        </button>
      </article>`;
    }).join("");
    list.querySelectorAll("[data-pod-play]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ep = episodes.find((x) => x.podcastId === btn.dataset.podPlay);
        if (ep) toggleEpisode(ep);
      });
    });
  }

  function renderAll() {
    renderChips();
    renderEpisodes();
  }

  function updatePlayerUi() {
    const card = $("podPlayerCard");
    if (!card || !currentEp) return;
    card.style.display = "block";
    const title = $("podNowTitle");
    const sub = $("podNowSub");
    const playBtn = $("podPlayPauseBtn");
    if (title) title.textContent = currentEp.title;
    if (sub) sub.textContent = `${currentEp.category} • ${currentEp.language}`;
    if (playBtn) playBtn.innerHTML = audioEl.paused
      ? `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>Play</span>`
      : `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg><span>Pause</span>`;
    renderEpisodes();
  }

  function setupMediaSession(ep) {
    try {
      if (!("mediaSession" in navigator)) return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ep.title,
        artist: "OSSSC MPHW(F) Portal",
        album: ep.category
      });
      navigator.mediaSession.setActionHandler("play", () => { audioEl.play().catch(() => {}); updatePlayerUi(); });
      navigator.mediaSession.setActionHandler("pause", () => { audioEl.pause(); updatePlayerUi(); });
      navigator.mediaSession.setActionHandler("seekbackward", () => { audioEl.currentTime = Math.max(0, audioEl.currentTime - 10); });
      navigator.mediaSession.setActionHandler("seekforward", () => { audioEl.currentTime = Math.min(audioEl.duration || 0, audioEl.currentTime + 10); });
    } catch (_) {}
  }

  async function toggleEpisode(ep) {
    if (currentEp && currentEp.podcastId === ep.podcastId && audioEl.src) {
      if (audioEl.paused) await audioEl.play().catch(() => {});
      else audioEl.pause();
      updatePlayerUi();
      return;
    }
    currentEp = ep;
    lastSavedSec = -1;
    const card = $("podPlayerCard");
    const status = $("podLoadStatus");
    const embedHost = $("podEmbedHost");
    const controlsHost = $("podNativeControls");
    if (card) card.style.display = "block";
    if (embedHost) { embedHost.innerHTML = ""; embedHost.style.display = "none"; }
    if (controlsHost) controlsHost.style.display = "block";
    if (status) { status.textContent = "Loading audio…"; status.style.display = "block"; }
    audioEl.pause();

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
          const blob = new Blob([bytes], { type: res.mimeType || "audio/mpeg" });
          srcInfo = { mode: "blob", url: URL.createObjectURL(blob) };
        } else {
          srcInfo = { mode: "embed", url: res.embedUrl || `https://drive.google.com/file/d/${ep.audioFileId}/preview` };
        }
        audioCache[ep.audioFileId] = srcInfo;
      } else if (ep.audioUrl) {
        srcInfo = { mode: "blob", url: ep.audioUrl };
      }

      if (status) status.style.display = "none";
      if (!srcInfo) throw new Error("No audio source available.");

      if (srcInfo.mode === "embed") {
        if (controlsHost) controlsHost.style.display = "none";
        if (embedHost) {
          embedHost.style.display = "block";
          embedHost.innerHTML = `<iframe src="${esc(srcInfo.url)}" class="pod-embed-frame" allow="autoplay" title="${esc(ep.title)}"></iframe>`;
        }
        updatePlayerUi();
        return;
      }

      audioEl.src = srcInfo.url;
      audioEl.playbackRate = SPEEDS[speedIdx];
      const saved = readProgress()[ep.podcastId];
      audioEl.onloadedmetadata = () => {
        if (saved && saved.pos > 5 && !saved.done && saved.pos < (audioEl.duration || 0) - 5) {
          audioEl.currentTime = saved.pos;
        }
        if ($("podDurTime")) $("podDurTime").textContent = fmtTime(audioEl.duration || 0);
      };
      await audioEl.play().catch(() => {});
      setupMediaSession(ep);
      updatePlayerUi();
    } catch (err) {
      if (status) { status.textContent = err.message || "Could not play audio."; status.style.display = "block"; }
    }
  }

  function wireEvents() {
    $("podRefreshBtn")?.addEventListener("click", () => load(true));
    $("podSearchInput")?.addEventListener("input", (e) => { searchQ = e.target.value || ""; renderEpisodes(); });
    $("podPlayPauseBtn")?.addEventListener("click", () => {
      if (!currentEp) return;
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
      updatePlayerUi();
    });
    $("podBack10Btn")?.addEventListener("click", () => { audioEl.currentTime = Math.max(0, (audioEl.currentTime || 0) - 10); });
    $("podFwd10Btn")?.addEventListener("click", () => { audioEl.currentTime = Math.min(audioEl.duration || 0, (audioEl.currentTime || 0) + 10); });
    $("podSpeedBtn")?.addEventListener("click", (e) => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      audioEl.playbackRate = SPEEDS[speedIdx];
      e.currentTarget.textContent = `${SPEEDS[speedIdx]}x`;
    });
    $("podSeekRange")?.addEventListener("input", (e) => {
      if (!audioEl.duration) return;
      audioEl.currentTime = (Number(e.target.value) / 100) * audioEl.duration;
    });
    $("latestPodcastBanner")?.addEventListener("click", () => {
      window.OSSSC_APP?.switchTab?.("skills");
      window.SkillLab?.switchSubTab?.("podcast");
    });

    audioEl.addEventListener("timeupdate", () => {
      const cur = audioEl.currentTime || 0;
      const dur = audioEl.duration || 0;
      if ($("podCurTime")) $("podCurTime").textContent = fmtTime(cur);
      if ($("podDurTime") && dur > 0) $("podDurTime").textContent = fmtTime(dur);
      if ($("podSeekRange") && dur > 0) $("podSeekRange").value = String((cur / dur) * 100);
      if (currentEp && Math.abs(cur - lastSavedSec) >= 3) {
        lastSavedSec = cur;
        saveProgress(currentEp.podcastId, cur, dur);
      }
    });
    audioEl.addEventListener("play", updatePlayerUi);
    audioEl.addEventListener("pause", updatePlayerUi);
    audioEl.addEventListener("ended", () => {
      if (currentEp) saveProgress(currentEp.podcastId, audioEl.duration || 1, audioEl.duration || 1);
      updatePlayerUi();
    });
  }

  window.PodcastLab = { load, toggleEpisode };
  document.addEventListener("DOMContentLoaded", () => {
    wireEvents();
    // Lightweight background check so Hero "Latest Podcast" pill appears automatically if episodes exist
    setTimeout(() => { if (!loaded) load(false); }, 1800);
  });
})();
