/**
 * ui.js — Shared UI primitives (UX_SPEC.md §4, §6).
 *
 * Owns the pieces every module uses:
 *   - Icons: single inline-SVG set (Lucide outlines) replacing emoji glyphs
 *   - UI.toast: bottom toasts with optional action (the Undo pattern) — the
 *     app-wide replacement for alert()
 *   - UI.confirmSheet: in-app confirm dialog — the replacement for confirm()
 *   - UI.showError / UI.clearError: inline input validation (no silent no-ops)
 *   - UI.menu: small overflow popover (deck actions etc.)
 *
 * Must be loaded before modules that use it (after trainers.js for el()).
 */

/** 24x24 Lucide-style outline paths. Rendered via UI.icon(name). */
const ICON_PATHS = {
  flame: "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
  snowflake: "M12 2v20M17 7l-5 5-5-5M7 17l5-5 5 5M2 12h20",
  moon: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z",
  check: "M20 6 9 17l-5-5",
  plus: "M5 12h14M12 5v14",
  x: "M18 6 6 18M6 6l12 12",
  trash: "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
  edit: "M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z",
  chevronDown: "m6 9 6 6 6-6",
  chevronLeft: "m15 18-6-6 6-6",
  info: "M12 16v-4M12 8h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
  chart: "M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3",
  brain: "M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z M12 5v13",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
  play: "m6 3 14 9-14 9V3z",
  pause: "M14 4h4v16h-4zM6 4h4v16H6z",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42",
  award: "M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M8.21 13.89 7 23l5-3 5 3-1.21-9.12",
  book: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20",
  target: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  zap: "M13 2 3 14h9l-1 8 10-12h-9l1-8z",
  volume: "M11 5 6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14",
  undo: "M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13",
  more: "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  archive: "M21 8v13H3V8M1 3h22v5H1zM10 12h4",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35",
  home: "m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10",
  camera: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"
};

const UI = {

  /** Inline SVG icon. @param {string} name key of ICON_PATHS. @param {string} [cls] extra classes. */
  icon(name, cls) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("class", "icon" + (cls ? " " + cls : ""));
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", ICON_PATHS[name] || ICON_PATHS.info);
    svg.appendChild(path);
    return svg;
  },

  /** Animated check that draws itself in (SVG stroke). */
  checkDraw(size = 40) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size); svg.setAttribute("height", size);
    svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.5"); svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M20 6 9 17l-5-5");
    path.setAttribute("class", "check-draw");
    svg.appendChild(path);
    return svg;
  },

  // ================= toasts =================

  _toastQueue: [],
  _toastActive: false,

  /**
   * Bottom toast (one at a time, queued). Replaces alert().
   * @param {string} msg  plain text or html
   * @param {Object} [opts] {kind: "good"|"bad"|"info", action: {label, onclick}, duration}
   */
  toast(msg, opts = {}) {
    UI._toastQueue.push({ msg, opts });
    if (!UI._toastActive) UI._nextToast();
  },

  _nextToast() {
    const item = UI._toastQueue.shift();
    if (!item) { UI._toastActive = false; return; }
    UI._toastActive = true;
    let rootT = document.getElementById("toast-root");
    if (!rootT) {
      rootT = el("div", { id: "toast-root" });
      document.body.appendChild(rootT);
    }
    const { msg, opts } = item;
    const kind = opts.kind || "info";
    const iconName = kind === "good" ? "check" : kind === "bad" ? "x" : "info";
    const t = el("div", { class: `toast ${kind}` },
      UI.icon(iconName),
      el("span", { class: "toast-msg", html: msg }));
    let actionFired = false;
    if (opts.action) {
      t.append(el("button", { class: "toast-action", onclick: () => {
        actionFired = true;
        opts.action.onclick();
        dismiss();
      } }, opts.action.label));
    }
    rootT.appendChild(t);
    const duration = opts.duration || (opts.action ? 5000 : 4000);
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      t.classList.add("out");
      setTimeout(() => {
        t.remove();
        if (opts.onExpire && !actionFired) opts.onExpire();
        UI._nextToast();
      }, 180);
    };
    setTimeout(dismiss, duration);
  },

  /**
   * Undo pattern for destructive actions: applies optimistically, offers Undo,
   * commits when the toast expires. Replaces confirm() for deletes.
   * @param {string} msg
   * @param {function} onUndo   restores the optimistic change
   * @param {function} [onCommit] runs when undo was NOT used
   */
  undoToast(msg, onUndo, onCommit) {
    UI.toast(msg, {
      kind: "info",
      action: { label: "Undo", onclick: onUndo },
      onExpire: onCommit || (() => {}),
      duration: 5000
    });
  },

  // ================= confirm sheet =================

  /**
   * In-app confirmation (replaces confirm()). Used only where undo is
   * impossible (e.g. leaving an assessment) — deletes use undoToast instead.
   * @param {Object} o {title, body, confirmLabel, danger, onConfirm, cancelLabel}
   */
  confirmSheet(o) {
    const modal = el("div", { class: "modal" },
      el("div", { class: "sheet-handle" }),
      el("h3", null, o.title),
      el("p", { class: "subtitle", style: "margin-bottom:16px;" }, o.body || ""),
      el("div", { class: "btn-row" },
        el("button", { class: "btn " + (o.danger ? "danger" : "primary"), onclick: () => { App.closeModal(); o.onConfirm(); } }, o.confirmLabel || "Confirm"),
        el("button", { class: "btn", onclick: () => { App.closeModal(); if (o.onCancel) o.onCancel(); } }, o.cancelLabel || "Cancel"))
    );
    App.openModal(modal, { noX: true });
  },

  // ================= inline validation =================

  /**
   * Shows an inline error under an input and flashes its border.
   * The fix for "primary button does nothing" (UX_SPEC F2).
   */
  showError(input, message) {
    UI.clearError(input);
    input.classList.remove("input-error");
    void input.offsetWidth; // restart the flash animation
    input.classList.add("input-error");
    const err = el("p", { class: "field-error" }, message);
    err.dataset.errorFor = "1";
    input.insertAdjacentElement("afterend", err);
    input.focus();
  },

  clearError(input) {
    input.classList.remove("input-error");
    const next = input.nextElementSibling;
    if (next && next.dataset && next.dataset.errorFor) next.remove();
  },

  /** Validates min length; shows error + returns false if too short. */
  requireText(input, minLen, message) {
    if (input.value.trim().length >= minLen) { UI.clearError(input); return true; }
    UI.showError(input, message);
    return false;
  },

  // ================= overflow menu =================

  /**
   * Small popover anchored to a trigger element.
   * @param {HTMLElement} anchor
   * @param {Array<{label, icon, danger, onclick}>} items
   */
  menu(anchor, items) {
    document.querySelectorAll(".menu-pop").forEach(m => m.remove());
    const pop = el("div", { class: "menu-pop" });
    for (const it of items) {
      pop.append(el("button", { class: it.danger ? "danger" : "", onclick: (e) => {
        e.stopPropagation();
        pop.remove();
        it.onclick();
      } }, it.icon ? UI.icon(it.icon, "sm") : null, it.label));
    }
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 12, r.bottom + 6) + "px";
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + "px";
    const close = (e) => {
      if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener("click", close, true); }
    };
    setTimeout(() => document.addEventListener("click", close, true), 0);
  },

  /** True on coarse-pointer (touch) devices — used to hide keyboard hints etc. */
  isTouch() {
    return window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  },

  /** Skeleton placeholder rows for loading states. */
  skeletons(n = 3) {
    const wrap = el("div");
    for (let i = 0; i < n; i++) wrap.append(el("div", { class: "skeleton skeleton-card" }));
    return wrap;
  }
};
