/* Custom Android Material Design 3 Adaptive Dropdown (Desktop Popover / Mobile Bottom Sheet) — v37 */
(function () {
  "use strict";

  const CHEV_SVG = `<svg class="m3-select-chev" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
  const CHECK_SVG = `<svg class="m3-select-check" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
  const CLOSE_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

  const registry = new Map();
  let activeOverlay = null;
  let activeSelect = null;
  let activeTrigger = null;

  function getLabelText(sel) {
    if (sel.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape ? CSS.escape(sel.id) : sel.id}"]`);
      if (lbl && lbl.textContent.trim()) return lbl.textContent.trim();
    }
    return sel.getAttribute("aria-label") || "Select option";
  }

  function closeMenu() {
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
    if (activeTrigger) {
      activeTrigger.classList.remove("is-open");
      activeTrigger.setAttribute("aria-expanded", "false");
    }
    activeSelect = null;
    activeTrigger = null;
  }

  function syncSelect(sel) {
    const entry = registry.get(sel);
    if (!entry) return;
    const opt = sel.options[sel.selectedIndex] || sel.options[0];
    entry.label.textContent = opt ? opt.textContent.trim() : "Select…";
    entry.trigger.disabled = !!sel.disabled;
    entry.trigger.classList.toggle("is-disabled", !!sel.disabled);
  }

  function openMenu(sel, trigger) {
    if (sel.disabled) return;
    const wasSame = activeSelect === sel;
    closeMenu();
    if (wasSame) return;

    window.PortalFX?.sfx?.dropdown?.();
    activeSelect = sel;
    activeTrigger = trigger;
    trigger.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");

    const isMobile = window.innerWidth < 600;
    const opts = Array.from(sel.options);
    const title = getLabelText(sel);
    const showSearch = opts.length > 8;

    const overlay = document.createElement("div");
    overlay.className = isMobile ? "m3-select-overlay is-sheet" : "m3-select-overlay is-popover";

    const panel = document.createElement("div");
    panel.className = isMobile ? "m3-select-sheet" : "m3-select-popover";
    panel.setAttribute("role", "listbox");
    panel.setAttribute("aria-label", title);

    if (isMobile) {
      panel.innerHTML = `
        <div class="m3-select-handle" aria-hidden="true"></div>
        <div class="m3-select-sheet-head">
          <span class="m3-select-sheet-title">${escapeHtml(title)}</span>
          <button type="button" class="btn-icon btn-icon-plain m3-select-close" aria-label="Close">${CLOSE_SVG}</button>
        </div>`;
      panel.querySelector(".m3-select-close").addEventListener("click", closeMenu);
    }

    let searchInput = null;
    if (showSearch) {
      const sWrap = document.createElement("div");
      sWrap.className = "m3-select-search-wrap";
      sWrap.innerHTML = `<input type="search" class="m3-select-search" placeholder="Search options…" autocomplete="off" />`;
      searchInput = sWrap.querySelector("input");
      panel.appendChild(sWrap);
    }

    const listEl = document.createElement("div");
    listEl.className = "m3-select-list";
    panel.appendChild(listEl);

    function renderOptions(filterText) {
      const q = String(filterText || "").trim().toLowerCase();
      listEl.innerHTML = "";
      let shown = 0;
      opts.forEach((opt) => {
        const text = opt.textContent.trim();
        if (q && !text.toLowerCase().includes(q)) return;
        shown++;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "m3-select-opt" + (opt.value === sel.value ? " is-selected" : "");
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", opt.value === sel.value ? "true" : "false");
        btn.disabled = !!opt.disabled;
        btn.dataset.value = opt.value;
        btn.innerHTML = `<span class="m3-select-opt-check">${opt.value === sel.value ? CHECK_SVG : ""}</span><span class="m3-select-opt-text">${escapeHtml(text)}</span>`;
        btn.addEventListener("click", () => {
          if (opt.disabled) return;
          const changed = sel.value !== opt.value;
          sel.value = opt.value;
          syncSelect(sel);
          window.PortalFX?.sfx?.tap?.();
          closeMenu();
          trigger.focus();
          if (changed) {
            sel.dispatchEvent(new Event("change", { bubbles: true }));
          }
        });
        listEl.appendChild(btn);
      });
      if (!shown) {
        const empty = document.createElement("div");
        empty.className = "m3-select-empty";
        empty.textContent = "No matching options";
        listEl.appendChild(empty);
      }
    }

    renderOptions("");
    if (searchInput) {
      searchInput.addEventListener("input", () => renderOptions(searchInput.value));
    }

    overlay.appendChild(panel);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeMenu();
    });

    // Keyboard navigation
    panel.addEventListener("keydown", (e) => {
      const items = Array.from(listEl.querySelectorAll(".m3-select-opt:not(:disabled)"));
      const curIdx = items.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); closeMenu(); trigger.focus(); }
      else if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = items[(curIdx + 1) % items.length];
        if (next) next.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = items[(curIdx - 1 + items.length) % items.length];
        if (prev) prev.focus();
      } else if (e.key === "Enter" && curIdx >= 0) {
        e.preventDefault();
        items[curIdx].click();
      }
    });

    document.body.appendChild(overlay);
    activeOverlay = overlay;

    if (!isMobile) {
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minW = Math.max(rect.width, 200);
      const maxW = Math.min(vw - 24, Math.max(minW, 360));
      panel.style.width = `${maxW}px`;
      let left = rect.left;
      if (left + maxW > vw - 12) left = Math.max(12, vw - maxW - 12);
      panel.style.left = `${left}px`;

      const estH = Math.min(340, panel.scrollHeight || 260);
      const spaceBelow = vh - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      if (spaceBelow < estH && spaceAbove > spaceBelow) {
        panel.style.top = "auto";
        panel.style.bottom = `${vh - rect.top + 6}px`;
        panel.style.maxHeight = `${Math.min(320, spaceAbove - 6)}px`;
      } else {
        panel.style.bottom = "auto";
        panel.style.top = `${rect.bottom + 6}px`;
        panel.style.maxHeight = `${Math.min(320, Math.max(160, spaceBelow - 6))}px`;
      }
    }

    if (window.PortalFX?.dialogIn && isMobile) {
      window.PortalFX.enter(panel, { y: 24, duration: 0.24 });
    } else if (window.PortalFX?.enter) {
      window.PortalFX.enter(panel, { y: 6, duration: 0.16 });
    }

    const selectedBtn = listEl.querySelector(".m3-select-opt.is-selected");
    if (selectedBtn && !isMobile) selectedBtn.scrollIntoView({ block: "nearest" });
    if (searchInput && !isMobile) setTimeout(() => searchInput.focus(), 40);
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function enhanceOne(sel) {
    if (!sel || registry.has(sel) || sel.multiple) return;
    sel.classList.add("m3-select-native");
    sel.setAttribute("tabindex", "-1");
    sel.setAttribute("aria-hidden", "true");

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "m3-select-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", getLabelText(sel));
    trigger.innerHTML = `<span class="m3-select-label"></span>${CHEV_SVG}`;

    const label = trigger.querySelector(".m3-select-label");
    sel.insertAdjacentElement("afterend", trigger);

    const observer = new MutationObserver(() => syncSelect(sel));
    observer.observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["disabled", "selected", "value"] });

    sel.addEventListener("change", () => syncSelect(sel));
    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openMenu(sel, trigger);
    });
    trigger.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu(sel, trigger);
      }
    });

    registry.set(sel, { trigger, label, observer });
    syncSelect(sel);
  }

  function enhanceM3Selects(root) {
    const scope = root || document;
    scope.querySelectorAll("select").forEach(enhanceOne);
  }

  function sync(selOrId) {
    const sel = typeof selOrId === "string" ? document.getElementById(selOrId) : selOrId;
    if (sel) syncSelect(sel);
  }

  window.addEventListener("resize", () => { if (activeOverlay) closeMenu(); });
  window.addEventListener("scroll", (e) => {
    if (activeOverlay && activeOverlay.classList.contains("is-popover") && !activeOverlay.contains(e.target)) {
      closeMenu();
    }
  }, true);

  window.M3Select = {
    enhance: enhanceM3Selects,
    sync,
    close: closeMenu
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => enhanceM3Selects(document));
  } else {
    enhanceM3Selects(document);
  }
})();
