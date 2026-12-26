/* OSSSC MPHW(F) Portal v2.1 — Motion.dev Animation Helper (with safe transform cleanup) */
window.MotionUtils = (() => {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let motionApi = null;
  let loadPromise = null;

  function loadMotion() {
    if (prefersReduced()) return Promise.resolve(null);
    if (motionApi) return Promise.resolve(motionApi);
    if (loadPromise) return loadPromise;

    loadPromise = import("https://cdn.jsdelivr.net/npm/motion@11.15.0/+esm")
      .then((mod) => {
        if (mod && typeof mod.animate === "function") {
          motionApi = mod;
          return mod;
        }
        return null;
      })
      .catch(() => null);

    return loadPromise;
  }

  function clearTransform(el) {
    if (!el) return;
    el.style.transform = "";
    el.style.willChange = "";
  }

  // Soft vertical fade-slide on view/tab switch.
  // For #examScreen (or elements with fixed descendants), animate opacity ONLY so
  // mobile browsers never break position:fixed positioning contexts.
  function animateViewEnter(el, opacityOnly = false) {
    if (!el || prefersReduced()) {
      clearTransform(el);
      return;
    }
    const isFixedHost = opacityOnly || el.id === "examScreen" || el.classList.contains("screen-fixed");

    if (motionApi && motionApi.animate) {
      const keyframes = isFixedHost
        ? { opacity: [0, 1] }
        : { opacity: [0, 1], transform: ["translateY(8px)", "translateY(0px)"] };
      const ctrl = motionApi.animate(el, keyframes, { duration: 0.24, easing: [0.2, 0, 0, 1] });
      const done = () => {
        el.style.opacity = "";
        clearTransform(el);
      };
      if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
        ctrl.finished.then(done).catch(done);
      } else {
        setTimeout(done, 280);
      }
      return;
    }

    if (isFixedHost) {
      clearTransform(el);
      return;
    }
    el.classList.remove("m3-anim-enter");
    void el.offsetWidth;
    el.classList.add("m3-anim-enter");
    el.addEventListener("animationend", () => {
      el.classList.remove("m3-anim-enter");
      clearTransform(el);
    }, { once: true });
  }

  // Staggered card / podium reveal (clears transform after completion)
  function animateStagger(elements, delayStep = 0.04) {
    const list = Array.from(elements || []).filter(Boolean);
    if (!list.length || prefersReduced()) return;

    if (motionApi && motionApi.animate) {
      list.forEach((item, idx) => {
        const ctrl = motionApi.animate(
          item,
          { opacity: [0, 1], transform: ["translateY(10px) scale(0.99)", "translateY(0px) scale(1)"] },
          { duration: 0.26, delay: Math.min(idx * delayStep, 0.36), easing: [0.2, 0, 0, 1] }
        );
        const done = () => {
          item.style.opacity = "";
          clearTransform(item);
        };
        if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
          ctrl.finished.then(done).catch(done);
        } else {
          setTimeout(done, 650);
        }
      });
      return;
    }

    list.forEach((item, idx) => {
      item.style.animationDelay = `${Math.min(idx * delayStep * 1000, 320)}ms`;
      item.classList.remove("m3-anim-card");
      void item.offsetWidth;
      item.classList.add("m3-anim-card");
      item.addEventListener("animationend", () => {
        item.classList.remove("m3-anim-card");
        item.style.animationDelay = "";
        clearTransform(item);
      }, { once: true });
    });
  }

  // Spring pop for checklist toggles / bookmark stars
  function animatePop(el) {
    if (!el || prefersReduced()) return;
    if (motionApi && motionApi.animate) {
      const ctrl = motionApi.animate(
        el,
        { transform: ["scale(1)", "scale(1.16)", "scale(1)"] },
        { duration: 0.24, easing: [0.34, 1.56, 0.64, 1] }
      );
      if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
        ctrl.finished.then(() => clearTransform(el)).catch(() => clearTransform(el));
      } else {
        setTimeout(() => clearTransform(el), 280);
      }
      return;
    }
    el.classList.remove("m3-anim-pop");
    void el.offsetWidth;
    el.classList.add("m3-anim-pop");
    el.addEventListener("animationend", () => {
      el.classList.remove("m3-anim-pop");
      clearTransform(el);
    }, { once: true });
  }

  // Animated progress bar fill
  function animateBarWidth(el, targetPct) {
    if (!el) return;
    const pct = Math.max(0, Math.min(100, Number(targetPct) || 0));
    if (prefersReduced()) {
      el.style.width = `${pct}%`;
      return;
    }
    if (motionApi && motionApi.animate) {
      const ctrl = motionApi.animate(
        el,
        { width: ["0%", `${pct}%`] },
        { duration: 0.5, easing: [0.2, 0, 0, 1] }
      );
      if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
        ctrl.finished.then(() => { el.style.width = `${pct}%`; }).catch(() => { el.style.width = `${pct}%`; });
      } else {
        setTimeout(() => { el.style.width = `${pct}%`; }, 540);
      }
      return;
    }
    el.style.width = `${pct}%`;
  }

  // Slide-in drawer animation
  function animateDrawerOpen(el) {
    if (!el || prefersReduced()) {
      clearTransform(el);
      return;
    }
    if (motionApi && motionApi.animate) {
      const ctrl = motionApi.animate(
        el,
        { transform: ["translateX(100%)", "translateX(0%)"] },
        { duration: 0.25, easing: [0.2, 0, 0, 1] }
      );
      if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
        ctrl.finished.then(() => clearTransform(el)).catch(() => clearTransform(el));
      } else {
        setTimeout(() => clearTransform(el), 280);
      }
    }
  }

  // Gentle horizontal shake for wrong Try 1
  function animateShake(el) {
    if (!el || prefersReduced()) return;
    if (motionApi && motionApi.animate) {
      const ctrl = motionApi.animate(
        el,
        { transform: ["translateX(0px)", "translateX(-7px)", "translateX(7px)", "translateX(-4px)", "translateX(4px)", "translateX(0px)"] },
        { duration: 0.34, easing: "ease-in-out" }
      );
      if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
        ctrl.finished.then(() => clearTransform(el)).catch(() => clearTransform(el));
      } else {
        setTimeout(() => clearTransform(el), 360);
      }
      return;
    }
    el.classList.remove("m3-anim-shake");
    void el.offsetWidth;
    el.classList.add("m3-anim-shake");
    el.addEventListener("animationend", () => {
      el.classList.remove("m3-anim-shake");
      clearTransform(el);
    }, { once: true });
  }

  // Celebration spring pop on Error Conquered
  function animateCelebrate(el) {
    if (!el || prefersReduced()) return;
    if (motionApi && motionApi.animate) {
      const ctrl = motionApi.animate(
        el,
        { transform: ["scale(0.96)", "scale(1.03)", "scale(1)"] },
        { duration: 0.36, easing: [0.34, 1.56, 0.64, 1] }
      );
      if (ctrl && ctrl.finished && typeof ctrl.finished.then === "function") {
        ctrl.finished.then(() => clearTransform(el)).catch(() => clearTransform(el));
      } else {
        setTimeout(() => clearTransform(el), 400);
      }
    }
  }

  // Zero-dependency pastel confetti burst (M3 mint/sky/gold/lavender)
  function burstConfetti() {
    if (prefersReduced()) return;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2000;";
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const w = canvas.width = window.innerWidth;
    const h = canvas.height = window.innerHeight;
    const colors = ["#49bd78", "#6c93f8", "#f2a350", "#a67ce8", "#7ce0a1", "#dce8ff"];
    const particles = Array.from({ length: 54 }, () => ({
      x: w * 0.5 + (Math.random() - 0.5) * 160,
      y: h * 0.42,
      vx: (Math.random() - 0.5) * 9,
      vy: -6 - Math.random() * 8,
      size: 6 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1
    }));
    let frame = 0;
    function tick() {
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.rot += p.vr;
        p.life -= 0.015;
        if (p.life > 0) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx.restore();
        }
      });
      frame++;
      if (alive && frame < 110) requestAnimationFrame(tick);
      else canvas.remove();
    }
    requestAnimationFrame(tick);
  }

  if (typeof window !== "undefined") {
    loadMotion();
  }

  return {
    loadMotion,
    clearTransform,
    animateViewEnter,
    animateStagger,
    animatePop,
    animateShake,
    animateCelebrate,
    burstConfetti,
    animateBarWidth,
    animateDrawerOpen
  };
})();
