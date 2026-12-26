/* OSSSC MPHW(F) Portal v2.0 — Motion.dev Animation Helper (with offline CSS fallback) */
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

  // Soft vertical fade-slide on view/tab switch
  function animateViewEnter(el) {
    if (!el || prefersReduced()) return;
    if (motionApi && motionApi.animate) {
      motionApi.animate(
        el,
        { opacity: [0, 1], transform: ["translateY(10px)", "translateY(0px)"] },
        { duration: 0.28, easing: [0.2, 0, 0, 1] }
      );
      return;
    }
    el.classList.remove("m3-anim-enter");
    void el.offsetWidth;
    el.classList.add("m3-anim-enter");
  }

  // Staggered card / podium reveal
  function animateStagger(elements, delayStep = 0.045) {
    const list = Array.from(elements || []).filter(Boolean);
    if (!list.length || prefersReduced()) return;

    if (motionApi && motionApi.animate) {
      list.forEach((item, idx) => {
        motionApi.animate(
          item,
          { opacity: [0, 1], transform: ["translateY(12px) scale(0.985)", "translateY(0px) scale(1)"] },
          { duration: 0.3, delay: Math.min(idx * delayStep, 0.45), easing: [0.2, 0, 0, 1] }
        );
      });
      return;
    }

    list.forEach((item, idx) => {
      item.style.animationDelay = `${Math.min(idx * delayStep * 1000, 400)}ms`;
      item.classList.remove("m3-anim-card");
      void item.offsetWidth;
      item.classList.add("m3-anim-card");
    });
  }

  // Spring pop for checklist toggles / bookmark stars
  function animatePop(el) {
    if (!el || prefersReduced()) return;
    if (motionApi && motionApi.animate) {
      motionApi.animate(
        el,
        { transform: ["scale(1)", "scale(1.18)", "scale(1)"] },
        { duration: 0.26, easing: [0.34, 1.56, 0.64, 1] }
      );
      return;
    }
    el.classList.remove("m3-anim-pop");
    void el.offsetWidth;
    el.classList.add("m3-anim-pop");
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
      motionApi.animate(
        el,
        { width: ["0%", `${pct}%`] },
        { duration: 0.55, easing: [0.2, 0, 0, 1] }
      );
      return;
    }
    el.style.width = `${pct}%`;
  }

  // Slide-in drawer animation
  function animateDrawerOpen(el) {
    if (!el || prefersReduced()) return;
    if (motionApi && motionApi.animate) {
      motionApi.animate(
        el,
        { transform: ["translateX(100%)", "translateX(0%)"] },
        { duration: 0.28, easing: [0.2, 0, 0, 1] }
      );
    }
  }

  // Begin eager non-blocking preload
  if (typeof window !== "undefined") {
    loadMotion();
  }

  return {
    loadMotion,
    animateViewEnter,
    animateStagger,
    animatePop,
    animateBarWidth,
    animateDrawerOpen
  };
})();
