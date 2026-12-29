/* Shared Motion (motion.dev + WAAPI fallback) & Synthesized Web Audio FX — OSSSC MPHW(F) Portal v36 */
(function () {
  "use strict";

  const SOUND_KEY = "ossscSoundEnabled";
  const REDUCED_MQ = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  function isReduced() {
    return !!(REDUCED_MQ && REDUCED_MQ.matches);
  }

  /* ==================== LAZY MOTION.DEV LOADER (OFFLINE-SAFE) ==================== */
  let motionMod = null;
  let motionAttempted = false;
  function loadMotion() {
    if (motionAttempted || isReduced()) return;
    motionAttempted = true;
    try {
      import("https://cdn.jsdelivr.net/npm/motion@12/+esm")
        .then((m) => { if (m && typeof m.animate === "function") motionMod = m; })
        .catch(() => { /* Offline or blocked CDN — WAAPI fallback stays active */ });
    } catch (_) {}
  }

  function clearInlineTransform(node) {
    if (!node || !node.style) return;
    node.style.transform = "";
    node.style.willChange = "";
    node.style.opacity = "";
  }

  function safeAnimate(node, keyframes, opts) {
    if (!node || isReduced()) return null;
    const o = Object.assign({ duration: 0.24, easing: "cubic-bezier(0.2, 0, 0, 1)" }, opts || {});
    try {
      if (motionMod && typeof motionMod.animate === "function" && !o.forceWaapi) {
        const ctrl = motionMod.animate(node, keyframes, {
          duration: o.duration,
          delay: o.delay || 0,
          ease: o.ease || [0.2, 0, 0, 1]
        });
        if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
          ctrl.finished.then(() => { if (!o.keepTransform) clearInlineTransform(node); }).catch(() => {});
        }
        return ctrl;
      }
    } catch (_) {}

    if (typeof node.animate === "function") {
      try {
        const waKeyframes = Array.isArray(keyframes) ? keyframes : toWaapiKeyframes(keyframes);
        const anim = node.animate(waKeyframes, {
          duration: Math.round((o.duration || 0.24) * 1000),
          delay: Math.round((o.delay || 0) * 1000),
          easing: o.easing || "cubic-bezier(0.2, 0, 0, 1)",
          fill: "both"
        });
        anim.onfinish = () => {
          try { anim.cancel(); } catch (_) {}
          if (!o.keepTransform) clearInlineTransform(node);
        };
        return anim;
      } catch (_) {}
    }
    return null;
  }

  function toWaapiKeyframes(obj) {
    const len = Object.values(obj).reduce((m, v) => Math.max(m, Array.isArray(v) ? v.length : 1), 1);
    const frames = [];
    for (let i = 0; i < len; i++) {
      const f = {};
      if (obj.opacity !== undefined) f.opacity = Array.isArray(obj.opacity) ? obj.opacity[i] : obj.opacity;
      const transforms = [];
      if (obj.x !== undefined) transforms.push(`translateX(${Array.isArray(obj.x) ? obj.x[i] : obj.x}px)`);
      if (obj.y !== undefined) transforms.push(`translateY(${Array.isArray(obj.y) ? obj.y[i] : obj.y}px)`);
      if (obj.scale !== undefined) transforms.push(`scale(${Array.isArray(obj.scale) ? obj.scale[i] : obj.scale})`);
      if (transforms.length) f.transform = transforms.join(" ");
      frames.push(f);
    }
    return frames;
  }

  /* ==================== MOTION HELPERS ==================== */
  function enter(el, opts) {
    if (!el || isReduced()) return;
    const o = opts || {};
    if (o.opacityOnly) {
      safeAnimate(el, { opacity: [0, 1] }, { duration: o.duration || 0.22 });
    } else {
      safeAnimate(el, { opacity: [0, 1], y: [o.y !== undefined ? o.y : 10, 0] }, { duration: o.duration || 0.24 });
    }
  }

  function stagger(target, opts) {
    if (isReduced()) return;
    const nodes = typeof target === "string" ? Array.from(document.querySelectorAll(target)) : Array.from(target || []);
    if (!nodes.length) return;
    const o = opts || {};
    const step = o.step !== undefined ? o.step : 0.035;
    const maxDelay = o.maxDelay !== undefined ? o.maxDelay : 0.32;
    const y = o.y !== undefined ? o.y : 12;
    const dur = o.duration || 0.26;
    nodes.forEach((node, idx) => {
      if (!node || node.offsetParent === null) return;
      const d = Math.min(maxDelay, idx * step);
      safeAnimate(node, { opacity: [0.01, 1], y: [y, 0] }, { duration: dur, delay: d });
    });
  }

  function observeReveal(root, selector) {
    if (!root || isReduced()) return;
    const nodes = Array.from(root.querySelectorAll(selector));
    if (!nodes.length) return;
    if (typeof IntersectionObserver !== "function") {
      stagger(nodes.slice(0, 8), { y: 10, duration: 0.24 });
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        safeAnimate(en.target, { opacity: [0.01, 1], y: [10, 0] }, { duration: 0.26 });
        io.unobserve(en.target);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -16px 0px" });
    nodes.forEach((n, idx) => {
      if (idx < 3) safeAnimate(n, { opacity: [0.01, 1], y: [10, 0] }, { duration: 0.24, delay: idx * 0.04 });
      else io.observe(n);
    });
  }

  function pop(el) {
    if (!el || isReduced()) return;
    safeAnimate(el, { scale: [1, 0.96, 1.015, 1] }, { duration: 0.22 });
  }

  function navBounce(btn) {
    if (!btn || isReduced()) return;
    const pill = btn.querySelector(".m3-nav-pill") || btn;
    safeAnimate(pill, { scale: [0.88, 1.08, 1] }, { duration: 0.28 });
  }

  function dialogIn(cardEl) {
    if (!cardEl || isReduced()) return;
    safeAnimate(cardEl, { opacity: [0, 1], scale: [0.94, 1], y: [10, 0] }, { duration: 0.22 });
  }

  function animateBars(root) {
    if (isReduced()) return;
    const scope = root || document;
    scope.querySelectorAll(".hb-fill, .rev-prog-fill, .lb-standing-fill").forEach((bar) => {
      const target = bar.style.width;
      if (!target || target === "0%") return;
      try {
        bar.animate([{ width: "0%" }, { width: target }], {
          duration: 420,
          easing: "cubic-bezier(0.05, 0.7, 0.1, 1)",
          fill: "none"
        });
      } catch (_) {}
    });
  }

  function burst(el, kind) {
    if (!el || isReduced()) return;
    if (kind === "wrong") {
      safeAnimate(el, { x: [0, -6, 6, -4, 4, 0] }, { duration: 0.28, forceWaapi: true });
      return;
    }
    // Correct: subtle pop + pastel confetti dot burst (pointer-events: none, zero layout shift)
    safeAnimate(el, { scale: [1, 1.03, 1] }, { duration: 0.26, forceWaapi: true });
    try {
      const rect = el.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const layer = document.createElement("div");
      layer.className = "fx-burst-layer";
      layer.style.left = `${cx}px`;
      layer.style.top = `${cy}px`;
      const colors = [
        "var(--chart-pass-fill, #6BBF8E)",
        "var(--md-sys-color-primary, #365E9D)",
        "var(--md-sys-color-tertiary, #6F5575)",
        "var(--chart-warn-fill, #E3A864)"
      ];
      for (let i = 0; i < 8; i++) {
        const dot = document.createElement("span");
        dot.className = "fx-burst-dot";
        const angle = (Math.PI * 2 * i) / 8 + (Math.random() * 0.3 - 0.15);
        const dist = 28 + Math.random() * 26;
        dot.style.background = colors[i % colors.length];
        dot.style.setProperty("--fx-dx", `${Math.cos(angle) * dist}px`);
        dot.style.setProperty("--fx-dy", `${Math.sin(angle) * dist}px`);
        layer.appendChild(dot);
      }
      document.body.appendChild(layer);
      setTimeout(() => { layer.remove(); }, 620);
    } catch (_) {}
  }

  /* ==================== WEB AUDIO SYNTHESIZER (ZERO EXTERNAL FILES) ==================== */
  let audioCtx = null;

  function isSoundOn() {
    try {
      const v = localStorage.getItem(SOUND_KEY);
      return v === null ? true : v === "1";
    } catch (_) {
      return true;
    }
  }

  function setSoundOn(enabled) {
    try { localStorage.setItem(SOUND_KEY, enabled ? "1" : "0"); } catch (_) {}
    syncSoundButton();
    if (enabled) {
      pulseSoundIcon();
      playTone(523.25, 0.08, 0.07, "sine", 0);
      playTone(659.25, 0.12, 0.06, "sine", 0.05);
    }
  }

  function toggleSound() {
    const next = !isSoundOn();
    setSoundOn(next);
    return next;
  }

  function ensureAudio() {
    if (!isSoundOn()) return null;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playTone(freq, dur, gainPeak, type, delaySec) {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + (delaySec || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak || 0.08, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.04, dur || 0.14));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + Math.max(0.06, (dur || 0.14) + 0.02));
    } catch (_) {}
  }

  function pulseSoundIcon() {
    const btn = document.getElementById("soundToggleBtn");
    if (!btn || isReduced()) return;
    btn.classList.remove("fx-sound-pulse");
    void btn.offsetWidth;
    btn.classList.add("fx-sound-pulse");
    setTimeout(() => btn.classList.remove("fx-sound-pulse"), 480);
  }

  const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path class="fx-wave fx-wave-1" d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path class="fx-wave fx-wave-2" d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

  function syncSoundButton() {
    const btn = document.getElementById("soundToggleBtn");
    if (!btn) return;
    const on = isSoundOn();
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("aria-label", on ? "Mute sound effects" : "Enable sound effects");
    btn.title = on ? "Sound On (tap to mute)" : "Sound Off (tap to enable)";
    btn.classList.toggle("is-muted", !on);
    btn.innerHTML = on ? ICON_SOUND_ON : ICON_SOUND_OFF;
  }

  const sfx = {
    tap() {
      playTone(440, 0.055, 0.055, "triangle", 0);
    },
    correct(streak) {
      const s = Math.max(0, Math.min(5, Number(streak) || 0));
      const mult = Math.pow(2, s / 12);
      playTone(523.25 * mult, 0.14, 0.085, "sine", 0);
      playTone(659.25 * mult, 0.18, 0.08, "sine", 0.075);
      pulseSoundIcon();
    },
    wrong() {
      playTone(164.81, 0.12, 0.08, "triangle", 0);
      playTone(130.81, 0.18, 0.07, "sine", 0.075);
    },
    fanfare() {
      playTone(523.25, 0.14, 0.08, "sine", 0);
      playTone(659.25, 0.14, 0.08, "sine", 0.08);
      playTone(783.99, 0.16, 0.085, "sine", 0.16);
      playTone(1046.5, 0.34, 0.095, "sine", 0.25);
      pulseSoundIcon();
    },
    unlock() {
      playTone(659.25, 0.09, 0.065, "sine", 0);
      playTone(880.0, 0.11, 0.07, "sine", 0.055);
      playTone(1174.66, 0.18, 0.065, "sine", 0.11);
    },
    theme() {
      playTone(392.0, 0.11, 0.055, "sine", 0);
      playTone(587.33, 0.16, 0.05, "sine", 0.045);
    },
    start() {
      playTone(440.0, 0.09, 0.07, "triangle", 0);
      playTone(587.33, 0.16, 0.08, "sine", 0.07);
    }
  };

  /* ==================== GLOBAL BOOT & TACTILE DELEGATION ==================== */
  function initGlobalFx() {
    loadMotion();
    syncSoundButton();
    const sBtn = document.getElementById("soundToggleBtn");
    if (sBtn) {
      sBtn.addEventListener("click", () => { toggleSound(); });
    }
    // Tactile press feedback on interactive controls
    document.addEventListener("pointerdown", (e) => {
      const target = e.target && e.target.closest ? e.target.closest(".btn, .filter-chip, .chip-btn, .seg-btn, .opt-card, .rev-progress-card, .theme-swatch-card") : null;
      if (target && !target.disabled && !isReduced()) {
        safeAnimate(target, { scale: [1, 0.97, 1] }, { duration: 0.16, forceWaapi: true });
      }
    }, { passive: true });
  }

  window.PortalFX = {
    enter,
    stagger,
    observeReveal,
    pop,
    navBounce,
    dialogIn,
    animateBars,
    burst,
    sfx,
    isSoundOn,
    setSoundOn,
    toggleSound,
    syncSoundButton,
    pulseSoundIcon,
    clearInlineTransform
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGlobalFx);
  } else {
    initGlobalFx();
  }
})();
