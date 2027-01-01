/* Shared Motion v15 (+ WAAPI fallback), Confetti, Float Tags, M3 Ripples & Harmonic Audio FX — v39 */
(function () {
  "use strict";

  const SOUND_KEY = "ossscSoundEnabled";
  const PACK_KEY = "ossscSoundPack";
  const REDUCED_MQ = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  function isReduced() {
    return !!(REDUCED_MQ && REDUCED_MQ.matches);
  }

  /* ==================== LAZY MOTION v15.0.3 LOADER (OFFLINE-SAFE) ==================== */
  let motionMod = null;
  let motionAttempted = false;
  function loadMotion() {
    if (motionAttempted || isReduced()) return;
    motionAttempted = true;
    try {
      import("https://cdn.jsdelivr.net/npm/motion@15.0.3/+esm")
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

  function safeAnimate(node, keyframes, opts) {
    if (!node || isReduced()) return null;
    const o = Object.assign({ duration: 0.24, easing: "cubic-bezier(0.2, 0, 0, 1)" }, opts || {});
    try {
      if (motionMod && typeof motionMod.animate === "function" && !o.forceWaapi) {
        const mOpts = o.type === "spring"
          ? { type: "spring", stiffness: o.stiffness || 420, damping: o.damping || 28, bounce: o.bounce, delay: o.delay || 0 }
          : { duration: o.duration, delay: o.delay || 0, ease: o.ease || [0.2, 0, 0, 1] };
        const ctrl = motionMod.animate(node, keyframes, mOpts);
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
          duration: Math.round((o.duration || 0.26) * 1000),
          delay: Math.round((o.delay || 0) * 1000),
          easing: o.type === "spring" ? "cubic-bezier(0.34, 1.56, 0.64, 1)" : (o.easing || "cubic-bezier(0.2, 0, 0, 1)"),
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

  /* ==================== MOTION HELPERS ==================== */
  function spring(el, keyframes, opts) {
    return safeAnimate(el, keyframes, Object.assign({ type: "spring", stiffness: 440, damping: 28, duration: 0.34 }, opts || {}));
  }

  function enter(el, opts) {
    if (!el || isReduced()) return;
    const o = opts || {};
    if (o.opacityOnly) {
      safeAnimate(el, { opacity: [0, 1] }, { duration: o.duration || 0.22 });
    } else {
      safeAnimate(el, { opacity: [0, 1], y: [o.y !== undefined ? o.y : 10, 0] }, { duration: o.duration || 0.24 });
    }
  }

  function slideQuestion(el, dir) {
    if (!el || isReduced()) return;
    const dx = dir === "prev" ? -14 : 14;
    safeAnimate(el, { opacity: [0.25, 1], x: [dx, 0] }, { duration: 0.22 });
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
      safeAnimate(node, { opacity: [0.01, 1], y: [y, 0] }, { duration: dur, delay: Math.min(maxDelay, idx * step) });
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
    spring(el, { scale: [1, 0.94, 1.04, 1] }, { stiffness: 520, damping: 24, duration: 0.26 });
  }

  function navBounce(btn) {
    if (!btn || isReduced()) return;
    const pill = btn.querySelector(".m3-nav-pill") || btn;
    spring(pill, { scale: [0.85, 1.1, 1] }, { stiffness: 460, damping: 22, duration: 0.3 });
  }

  function dialogIn(cardEl) {
    if (!cardEl || isReduced()) return;
    spring(cardEl, { opacity: [0, 1], scale: [0.92, 1], y: [12, 0] }, { stiffness: 420, damping: 28, duration: 0.28 });
  }

  function animateBars(root) {
    if (isReduced()) return;
    const scope = root || document;
    scope.querySelectorAll(".hb-fill, .rev-prog-fill, .lb-standing-fill").forEach((bar) => {
      const target = bar.style.width;
      if (!target || target === "0%") return;
      try {
        bar.animate([{ width: "0%" }, { width: target }], {
          duration: 440,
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
    safeAnimate(el, { scale: [1, 1.04, 1] }, { duration: 0.26, forceWaapi: true });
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
      setTimeout(() => layer.remove(), 620);
    } catch (_) {}
  }

  /* ==================== FLOATING +XP / STREAK COMBO TAGS ==================== */
  function floatTag(anchorEl, text, tone) {
    if (!anchorEl || isReduced() || !text) return;
    try {
      const rect = anchorEl.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const tag = document.createElement("div");
      tag.className = `fx-float-tag tone-${tone || "success"}`;
      tag.textContent = text;
      tag.style.left = `${Math.max(56, Math.min(window.innerWidth - 56, rect.left + rect.width * 0.5))}px`;
      tag.style.top = `${Math.max(24, rect.top + 8)}px`;
      document.body.appendChild(tag);
      const anim = tag.animate([
        { opacity: 0, transform: "translate(-50%, 6px) scale(0.84)" },
        { opacity: 1, transform: "translate(-50%, -14px) scale(1.06)", offset: 0.25 },
        { opacity: 0, transform: "translate(-50%, -44px) scale(0.96)" }
      ], { duration: 920, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" });
      anim.onfinish = () => tag.remove();
      setTimeout(() => { if (tag.parentNode) tag.remove(); }, 1050);
    } catch (_) {}
  }

  /* ==================== FULL-VIEWPORT PASTEL CANVAS CONFETTI ==================== */
  function getThemeConfettiColors() {
    const cs = getComputedStyle(document.documentElement);
    const pick = (v, fb) => (cs.getPropertyValue(v) || "").trim() || fb;
    return [
      pick("--md-sys-color-primary", "#365E9D"),
      pick("--md-sys-color-tertiary", "#6F5575"),
      pick("--chart-pass-fill", "#6BBF8E"),
      pick("--chart-warn-fill", "#E3A864"),
      pick("--medal-gold-badge", "#F4D078")
    ];
  }

  function confetti(opts) {
    if (isReduced()) return;
    try {
      const o = opts || {};
      const count = Math.min(80, Math.max(18, o.count || 62));
      const canvas = document.createElement("canvas");
      canvas.className = "fx-confetti-canvas";
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      canvas.width = vw * dpr;
      canvas.height = vh * dpr;
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      document.body.appendChild(canvas);

      const colors = getThemeConfettiColors();
      const originX = o.originX !== undefined ? o.originX : vw * 0.5;
      const originY = o.originY !== undefined ? o.originY : vh * 0.32;
      const parts = Array.from({ length: count }, (_, i) => {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const speed = 4 + Math.random() * 7.5;
        return {
          x: originX + (Math.random() - 0.5) * 40,
          y: originY + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2.2,
          w: 6 + Math.random() * 5,
          h: 4 + Math.random() * 5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.25,
          color: colors[i % colors.length],
          alpha: 1,
          shape: i % 3 === 0 ? "circle" : "rect"
        };
      });

      const start = performance.now();
      const dur = o.durationMs || 1650;
      function tick(now) {
        const t = now - start;
        ctx.clearRect(0, 0, vw, vh);
        const fade = t > dur * 0.65 ? Math.max(0, 1 - (t - dur * 0.65) / (dur * 0.35)) : 1;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          p.vy += 0.22;
          p.vx *= 0.988;
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vrot;
          ctx.save();
          ctx.globalAlpha = fade * p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.shape === "circle") {
            ctx.beginPath();
            ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          }
          ctx.restore();
        }
        if (t < dur) requestAnimationFrame(tick);
        else canvas.remove();
      }
      requestAnimationFrame(tick);
    } catch (_) {}
  }

  /* ==================== M3 RADIAL TOUCH RIPPLE ==================== */
  function initRipples() {
    document.addEventListener("pointerdown", (e) => {
      if (isReduced()) return;
      const target = e.target && e.target.closest ? e.target.closest(".btn, .opt-card, .rev-progress-card, .lb-pod-card, .rev-action-card, .theme-swatch-card") : null;
      if (!target || target.disabled) return;
      try {
        const rect = target.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 1.4;
        const rip = document.createElement("span");
        rip.className = "m3-ripple-ink";
        rip.style.width = `${size}px`;
        rip.style.height = `${size}px`;
        rip.style.left = `${e.clientX - rect.left - size * 0.5}px`;
        rip.style.top = `${e.clientY - rect.top - size * 0.5}px`;
        if (getComputedStyle(target).position === "static") target.style.position = "relative";
        target.appendChild(rip);
        setTimeout(() => rip.remove(), 520);
      } catch (_) {}
    }, { passive: true });
  }

  /* ==================== LUSH HARMONIC SOUND ENGINE (3 PACKS) ==================== */
  let audioCtx = null;
  let masterNode = null;
  const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];

  function getSoundPack() {
    try {
      const pack = localStorage.getItem(PACK_KEY);
      if (pack === "soft" || pack === "arcade" || pack === "off") return pack;
      const legacy = localStorage.getItem(SOUND_KEY);
      if (legacy === "0") return "off";
      return "soft";
    } catch (_) {
      return "soft";
    }
  }

  function isSoundOn() {
    return getSoundPack() !== "off";
  }

  function setSoundPack(pack, preview) {
    const p = (pack === "arcade" || pack === "off") ? pack : "soft";
    try {
      localStorage.setItem(PACK_KEY, p);
      localStorage.setItem(SOUND_KEY, p === "off" ? "0" : "1");
    } catch (_) {}
    syncSoundButton();
    if (preview && p !== "off") {
      pulseSoundIcon();
      sfx.correct(p === "arcade" ? 2 : 0);
    }
  }

  function setSoundOn(enabled) {
    setSoundPack(enabled ? (getSoundPack() === "off" ? "soft" : getSoundPack()) : "off", enabled);
  }

  function toggleSound() {
    if (isSoundOn()) {
      setSoundPack("off", false);
      return false;
    }
    setSoundPack("soft", true);
    return true;
  }

  function ensureAudio() {
    if (!isSoundOn()) return null;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
        const filter = audioCtx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 3400;
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 4;
        filter.connect(comp);
        comp.connect(audioCtx.destination);
        masterNode = filter;
      }
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function note(freq, dur, gainPeak, type, delaySec, bendToFreq) {
    const ctx = ensureAudio();
    if (!ctx || !masterNode) return;
    try {
      const now = ctx.currentTime + (delaySec || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      if (bendToFreq) {
        osc.frequency.exponentialRampToValueAtTime(bendToFreq, now + Math.max(0.03, dur * 0.7));
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak || 0.08, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.04, dur || 0.14));
      osc.connect(gain);
      gain.connect(masterNode);
      osc.start(now);
      osc.stop(now + Math.max(0.06, (dur || 0.14) + 0.03));
    } catch (_) {}
  }

  function jitter(f) {
    return f * (0.97 + Math.random() * 0.06);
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
    const pack = getSoundPack();
    const on = pack !== "off";
    const btn = document.getElementById("soundToggleBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? "Mute sound effects" : "Enable sound effects");
      btn.title = on ? `Sound: ${pack === "arcade" ? "Arcade Pop" : "Soft Chime"}` : "Sound Off";
      btn.classList.toggle("is-muted", !on);
      btn.innerHTML = on ? ICON_SOUND_ON : ICON_SOUND_OFF;
    }
    document.querySelectorAll("[data-sound-pack]").forEach((b) => {
      b.classList.toggle("active", b.dataset.soundPack === pack);
      b.setAttribute("aria-selected", String(b.dataset.soundPack === pack));
    });
  }

  const sfx = {
    tap() {
      const p = getSoundPack();
      if (p === "off") return;
      if (p === "arcade") note(jitter(520), 0.06, 0.06, "triangle", 0, 620);
      else note(jitter(420), 0.055, 0.05, "sine", 0);
    },
    tabSwitch() {
      const p = getSoundPack();
      if (p === "off") return;
      if (p === "arcade") {
        note(460, 0.06, 0.055, "triangle", 0, 620);
        note(690, 0.09, 0.05, "sine", 0.045);
      } else {
        note(392, 0.08, 0.045, "sine", 0);
        note(523.25, 0.11, 0.04, "triangle", 0.04);
      }
    },
    dropdown() {
      const p = getSoundPack();
      if (p === "off") return;
      note(p === "arcade" ? 480 : 360, 0.07, 0.05, "sine", 0, p === "arcade" ? 720 : 480);
    },
    select() {
      const p = getSoundPack();
      if (p === "off") return;
      note(jitter(p === "arcade" ? 640 : 500), 0.05, 0.045, "triangle", 0);
    },
    correct(streak) {
      const p = getSoundPack();
      if (p === "off") return;
      const idx = Math.max(0, Math.min(PENTATONIC.length - 1, Number(streak) || 0));
      const base = PENTATONIC[idx];
      if (p === "arcade") {
        note(base, 0.13, 0.085, "triangle", 0, base * 1.12);
        note(base * 1.25, 0.18, 0.08, "sine", 0.065);
        note(base * 1.5, 0.2, 0.06, "sine", 0.11);
      } else {
        note(base, 0.18, 0.075, "sine", 0);
        note(base * 2, 0.14, 0.025, "sine", 0.01);
        note(base * 1.25, 0.22, 0.07, "sine", 0.07);
      }
      pulseSoundIcon();
    },
    streakMilestone() {
      const p = getSoundPack();
      if (p === "off") return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        note(f, p === "arcade" ? 0.18 : 0.26, 0.075, p === "arcade" ? "triangle" : "sine", i * 0.055);
      });
      pulseSoundIcon();
    },
    wrong() {
      const p = getSoundPack();
      if (p === "off") return;
      note(p === "arcade" ? 210 : 175, 0.12, 0.075, "triangle", 0, 150);
      note(p === "arcade" ? 155 : 132, 0.19, 0.065, "sine", 0.075);
    },
    errorFixed() {
      const p = getSoundPack();
      if (p === "off") return;
      [523.25, 659.25, 783.99, 987.77].forEach((f, i) => note(f, 0.26, 0.075, "sine", i * 0.06));
      pulseSoundIcon();
    },
    unlock() {
      const p = getSoundPack();
      if (p === "off") return;
      [659.25, 880, 1174.66].forEach((f, i) => note(f, 0.19, 0.06, "sine", i * 0.055));
    },
    rankSwitch() {
      const p = getSoundPack();
      if (p === "off") return;
      note(p === "arcade" ? 560 : 440, 0.08, 0.05, "triangle", 0, p === "arcade" ? 780 : 587.33);
    },
    podiumTap() {
      const p = getSoundPack();
      if (p === "off") return;
      [587.33, 880, 1174.66].forEach((f, i) => note(f, 0.22, 0.065, "sine", i * 0.05));
      pulseSoundIcon();
    },
    start() {
      const p = getSoundPack();
      if (p === "off") return;
      [440, 554.37, 659.25].forEach((f, i) => note(f, 0.14, 0.07, p === "arcade" ? "triangle" : "sine", i * 0.06));
    },
    fanfare() {
      const p = getSoundPack();
      if (p === "off") return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, 0.22, 0.08, p === "arcade" ? "triangle" : "sine", i * 0.075));
      note(523.25, 0.55, 0.045, "sine", 0.30);
      note(659.25, 0.55, 0.045, "sine", 0.30);
      note(1046.5, 0.60, 0.05, "sine", 0.30);
      pulseSoundIcon();
    },
    theme() {
      const p = getSoundPack();
      if (p === "off") return;
      note(392, 0.18, 0.05, "sine", 0);
      note(523.25, 0.22, 0.045, "sine", 0.04);
      note(659.25, 0.26, 0.04, "sine", 0.08);
    },
    taskComplete() {
      const p = getSoundPack();
      if (p === "off") return;
      const notes = p === "arcade" ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];
      notes.forEach((f, i) => note(f, p === "arcade" ? 0.18 : 0.26, 0.075, p === "arcade" ? "triangle" : "sine", i * 0.06));
      pulseSoundIcon();
    },
    fireworkPop() {
      const p = getSoundPack();
      if (p === "off") return;
      const ctx = ensureAudio();
      if (!ctx || !masterNode) return;
      try {
        const now = ctx.currentTime;
        const len = Math.floor(ctx.sampleRate * 0.12);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = p === "arcade" ? 1300 : 950;
        bp.Q.value = 1.4;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(p === "arcade" ? 0.095 : 0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
        src.connect(bp); bp.connect(gain); gain.connect(masterNode);
        src.start(now);
        // Gentle high harmonic shimmer
        note(p === "arcade" ? 1567.98 : 1318.5, 0.22, 0.032, "sine", 0.02);
        note(p === "arcade" ? 2093.0 : 1760.0, 0.26, 0.022, "sine", 0.06);
      } catch (_) {}
    }
  };

  /* ==================== v46: PULSE BADGE, VANISH, FLAME LOOP & TASK REWARD ==================== */
  function pulseBadge(el) {
    if (!el || isReduced()) return { stop: () => {} };
    let anim = null;
    try {
      anim = el.animate(
        [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.09)", opacity: 0.92 }, { transform: "scale(1)", opacity: 1 }],
        { duration: 1500, iterations: Infinity, easing: "ease-in-out" }
      );
    } catch (_) {}
    return {
      stop: () => {
        try { if (anim) anim.cancel(); } catch (_) {}
        clearInlineTransform(el);
      }
    };
  }

  function vanishBadge(el, onDone) {
    if (!el) { if (typeof onDone === "function") onDone(); return; }
    if (isReduced()) { el.remove(); if (typeof onDone === "function") onDone(); return; }
    try {
      const anim = el.animate(
        [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.18)", opacity: 1, offset: 0.35 }, { transform: "scale(0)", opacity: 0 }],
        { duration: 360, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", fill: "forwards" }
      );
      anim.onfinish = () => { el.remove(); if (typeof onDone === "function") onDone(); };
    } catch (_) {
      el.remove();
      if (typeof onDone === "function") onDone();
    }
  }

  function flameLoop(el) {
    if (!el || isReduced()) return { stop: () => {} };
    let anim = null;
    const startAnim = () => {
      if (document.hidden || anim) return;
      try {
        anim = el.animate([
          { transform: "scaleY(1) rotate(-3deg)", opacity: 0.95 },
          { transform: "scaleY(1.14) rotate(3deg)", opacity: 1 },
          { transform: "scaleY(0.96) rotate(-2deg)", opacity: 0.9 },
          { transform: "scaleY(1.1) rotate(2deg)", opacity: 1 },
          { transform: "scaleY(1) rotate(-3deg)", opacity: 0.95 }
        ], { duration: 1400, iterations: Infinity, easing: "ease-in-out" });
      } catch (_) {}
    };
    const onVis = () => {
      if (document.hidden && anim) { try { anim.pause(); } catch (_) {} }
      else if (!document.hidden && anim) { try { anim.play(); } catch (_) {} }
      else startAnim();
    };
    startAnim();
    document.addEventListener("visibilitychange", onVis);
    return {
      stop: () => {
        document.removeEventListener("visibilitychange", onVis);
        try { if (anim) anim.cancel(); } catch (_) {}
        clearInlineTransform(el);
      }
    };
  }

  /* ==================== GOOGLE-STYLE TRANSPARENT CANVAS FIREWORKS ==================== */
  let fwCanvas = null;
  let fwCtx = null;
  let fwSparks = [];
  let fwRockets = [];
  let fwRaf = 0;
  let fwSafetyTimer = null;

  function stopFireworks() {
    if (fwRaf) { cancelAnimationFrame(fwRaf); fwRaf = 0; }
    if (fwSafetyTimer) { clearTimeout(fwSafetyTimer); fwSafetyTimer = null; }
    fwSparks = [];
    fwRockets = [];
    if (fwCanvas && fwCanvas.parentNode) fwCanvas.remove();
    fwCanvas = null;
    fwCtx = null;
  }

  function spawnFwBurst(x, y, count) {
    const palette = getThemeConfettiColors().concat(["#FFD166", "#FF6B6B", "#6EC6FF"]);
    const baseHue = palette[Math.floor(Math.random() * palette.length)];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.24;
      const speed = 1.6 + Math.random() * 4.6;
      const color = i % 3 === 0 ? palette[i % palette.length] : baseHue;
      fwSparks.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: 0.955 + Math.random() * 0.015,
        size: 2.0 + Math.random() * 1.8,
        color,
        trail: [{ x, y }]
      });
    }
  }

  function ensureFwCanvas() {
    if (fwCanvas && fwCtx) return true;
    try {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      fwCanvas = document.createElement("canvas");
      fwCanvas.className = "fx-confetti-canvas";
      fwCanvas.width = vw * dpr;
      fwCanvas.height = vh * dpr;
      fwCanvas.style.width = `${vw}px`;
      fwCanvas.style.height = `${vh}px`;
      fwCtx = fwCanvas.getContext("2d");
      if (!fwCtx) return false;
      fwCtx.scale(dpr, dpr);
      document.body.appendChild(fwCanvas);
      return true;
    } catch (_) {
      return false;
    }
  }

  function tickFireworks() {
    if (document.hidden) { stopFireworks(); return; }
    if (!fwCanvas || !fwCtx) { stopFireworks(); return; }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    fwCtx.clearRect(0, 0, vw, vh);
    fwCtx.globalCompositeOperation = isDark ? "lighter" : "source-over";
    fwCtx.shadowBlur = isDark ? 0 : 6;

    // Update rising rockets (grand preset)
    for (let i = fwRockets.length - 1; i >= 0; i--) {
      const rk = fwRockets[i];
      rk.y += rk.vy;
      rk.trail.push({ x: rk.x, y: rk.y });
      if (rk.trail.length > 6) rk.trail.shift();
      fwCtx.beginPath();
      fwCtx.strokeStyle = rk.color;
      fwCtx.shadowColor = rk.color;
      fwCtx.lineWidth = 2.2;
      fwCtx.globalAlpha = 0.85;
      fwCtx.moveTo(rk.trail[0].x, rk.trail[0].y);
      for (let t = 1; t < rk.trail.length; t++) fwCtx.lineTo(rk.trail[t].x, rk.trail[t].y);
      fwCtx.stroke();
      if (rk.y <= rk.targetY) {
        spawnFwBurst(rk.x, rk.y, rk.sparkCount);
        sfx.fireworkPop();
        fwRockets.splice(i, 1);
      }
    }

    // Update radial sparks with 5-6 point trail history
    for (let i = fwSparks.length - 1; i >= 0; i--) {
      const s = fwSparks[i];
      s.vx *= 0.985;
      s.vy = s.vy * 0.985 + 0.055;
      s.x += s.vx;
      s.y += s.vy;
      s.alpha *= s.decay;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 6) s.trail.shift();
      if (s.alpha < 0.03) { fwSparks.splice(i, 1); continue; }

      fwCtx.globalAlpha = Math.max(0, Math.min(1, s.alpha));
      fwCtx.strokeStyle = s.color;
      fwCtx.shadowColor = s.color;
      fwCtx.lineWidth = s.size;
      fwCtx.lineCap = "round";
      fwCtx.beginPath();
      fwCtx.moveTo(s.trail[0].x, s.trail[0].y);
      for (let t = 1; t < s.trail.length; t++) fwCtx.lineTo(s.trail[t].x, s.trail[t].y);
      fwCtx.stroke();
    }

    fwCtx.globalAlpha = 1;
    fwCtx.shadowBlur = 0;
    fwCtx.globalCompositeOperation = "source-over";

    if (fwSparks.length > 0 || fwRockets.length > 0) {
      fwRaf = requestAnimationFrame(tickFireworks);
    } else {
      stopFireworks();
    }
  }

  function fireworks(opts) {
    if (isReduced() || document.hidden) return;
    if (!ensureFwCanvas()) return;
    const o = opts || {};
    const isGrand = o.intensity === "grand";
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const palette = getThemeConfettiColors();

    if (isGrand) {
      const shots = 5;
      for (let i = 0; i < shots; i++) {
        const delay = i * (260 + Math.random() * 120);
        const tx = vw * (0.18 + Math.random() * 0.64);
        const ty = vh * (0.16 + Math.random() * 0.28);
        const sc = 50 + Math.floor(Math.random() * 18);
        setTimeout(() => {
          if (document.hidden || !ensureFwCanvas()) return;
          fwRockets.push({ x: tx, y: vh * 0.72, targetY: ty, vy: -(9 + Math.random() * 3), sparkCount: sc, color: palette[i % palette.length], trail: [{ x: tx, y: vh * 0.72 }] });
          if (!fwRaf) fwRaf = requestAnimationFrame(tickFireworks);
        }, delay);
      }
    } else {
      let ax = vw * 0.5, ay = vh * 0.24;
      if (o.anchorEl && o.anchorEl.getBoundingClientRect) {
        const r = o.anchorEl.getBoundingClientRect();
        ax = Math.max(80, Math.min(vw - 80, r.left + r.width * 0.5));
        ay = Math.max(70, Math.min(vh * 0.45, r.top + 10));
      }
      const sc1 = 36 + Math.floor(Math.random() * 10);
      const sc2 = 36 + Math.floor(Math.random() * 10);
      spawnFwBurst(ax - 54, ay, sc1);
      sfx.fireworkPop();
      setTimeout(() => {
        if (document.hidden || !ensureFwCanvas()) return;
        spawnFwBurst(ax + 54, Math.max(64, ay - 22), sc2);
        sfx.fireworkPop();
        if (!fwRaf) fwRaf = requestAnimationFrame(tickFireworks);
      }, 220);
    }

    if (!fwRaf) fwRaf = requestAnimationFrame(tickFireworks);
    if (fwSafetyTimer) clearTimeout(fwSafetyTimer);
    fwSafetyTimer = setTimeout(stopFireworks, isGrand ? 3600 : 2100);
  }

  function celebrateTaskReward(cardEl, messageText, opts) {
    const isCycleComplete = !!(opts && opts.isCycleComplete);
    if (isCycleComplete) {
      sfx.fanfare();
      fireworks({ intensity: "grand" });
      confetti({ count: 54 });
    } else {
      sfx.taskComplete();
      fireworks({ intensity: "step", anchorEl: cardEl });
    }
    if (cardEl) {
      spring(cardEl, { scale: [1, 1.025, 1] }, { stiffness: 360, damping: 22, duration: 0.42 });
      floatTag(cardEl, messageText || (isCycleComplete ? "Topic Mastered!" : "Step Complete!"), "success");
    }
  }

  /* ==================== GLOBAL BOOT & TACTILE DELEGATION ==================== */
  function initGlobalFx() {
    loadMotion();
    syncSoundButton();
    initRipples();
    const sBtn = document.getElementById("soundToggleBtn");
    if (sBtn) sBtn.addEventListener("click", () => { toggleSound(); });
    document.querySelectorAll("[data-sound-pack]").forEach((b) => {
      b.addEventListener("click", () => setSoundPack(b.dataset.soundPack, true));
    });
    document.addEventListener("pointerdown", (e) => {
      const target = e.target && e.target.closest ? e.target.closest(".btn, .filter-chip, .chip-btn, .seg-btn, .opt-card, .rev-progress-card, .theme-swatch-card") : null;
      if (target && !target.disabled && !isReduced()) {
        spring(target, { scale: [1, 0.96, 1] }, { stiffness: 520, damping: 28, duration: 0.18, forceWaapi: true });
      }
    }, { passive: true });
  }

  window.PortalFX = {
    spring,
    enter,
    slideQuestion,
    stagger,
    observeReveal,
    pop,
    navBounce,
    dialogIn,
    animateBars,
    burst,
    floatTag,
    confetti,
    initRipples,
    sfx,
    getSoundPack,
    setSoundPack,
    isSoundOn,
    setSoundOn,
    toggleSound,
    syncSoundButton,
    pulseSoundIcon,
    clearInlineTransform,
    pulseBadge,
    vanishBadge,
    flameLoop,
    fireworks,
    celebrateTaskReward
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGlobalFx);
  } else {
    initGlobalFx();
  }
})();
