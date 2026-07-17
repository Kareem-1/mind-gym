/**
 * app.js — Application shell.
 *
 * Owns navigation (Today / Session / Capture / Library / Progress / Settings),
 * the mobile top bar + capture FAB, the first-run onboarding flow, the daily
 * session state machine (with pause/resume), chart rendering, and backup
 * import/export. Rendering is plain DOM building via el() (trainers.js);
 * every view renders from scratch on navigation.
 *
 * UX contract (UX_SPEC.md): Today has exactly four zones; all validation is
 * inline (UI.showError) — a primary button never silently does nothing; all
 * confirmations are in-app (UI.confirmSheet / UI.undoToast), never native.
 */
const App = {
  activeView: "dashboard",
  _libTab: "knowledge",

  init() {
    Store.load();
    // nav icons + handlers
    document.querySelectorAll(".nav-btn").forEach(btn => {
      if (btn.dataset.icon) btn.prepend(UI.icon(btn.dataset.icon));
      btn.addEventListener("click", () => App.show(btn.dataset.view));
    });
    // mobile top bar
    const gear = document.getElementById("topbar-gear");
    gear.append(UI.icon("settings"));
    gear.addEventListener("click", () => App.show("settings"));
    document.querySelector("#topbar .tb-streak").prepend(UI.icon("flame", "sm"));
    // streak widget icon (desktop sidebar)
    document.getElementById("streak-widget").prepend(UI.icon("flame", "sm"));
    // capture FAB
    const fab = document.getElementById("fab");
    fab.append(UI.icon("plus"));
    fab.addEventListener("click", () => App.quickCaptureSheet());

    // PWA share target: text shared from other apps lands in the inbox
    const params = new URLSearchParams(location.search);
    const shared = [params.get("title"), params.get("text"), params.get("url")].filter(Boolean).join("\n");
    if (shared) {
      Store.addInboxItem(shared);
      history.replaceState(null, "", location.pathname);
      UI.toast("Captured from share — tonight's session will ask about it.", { kind: "good" });
      App.show("capture");
    } else {
      const requested = params.get("view");
      App.show(requested && document.getElementById("view-" + requested) ? requested : "dashboard");
    }
    App.refreshSidebar();
    App.initReminders();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    // esc closes modals
    document.addEventListener("keydown", e => { if (e.key === "Escape") App.closeModal(); });
  },

  // ---------- quick capture (FAB bottom sheet) ----------
  quickCaptureSheet() {
    const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:96px;",
      placeholder: "A fact, a thought, something someone said…" });
    const save = () => {
      if (!UI.requireText(input, 1, "Write something first — even three words.")) return;
      Store.addInboxItem(input.value);
      Coach.checkMilestones();
      App.closeModal();
      UI.toast("Captured — tonight's session will ask about it.", { kind: "good" });
      if (App.activeView === "capture" || App.activeView === "dashboard") App.rerenderActive();
    };
    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
    });
    const modal = el("div", { class: "modal" },
      el("div", { class: "sheet-handle" }),
      el("h3", null, "Quick capture"),
      el("p", { class: "subtitle mb-12" }, "Capture first, judge later. You'll process it tonight."),
      input,
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: save }, "Capture"),
        el("button", { class: "btn", onclick: App.closeModal }, "Cancel")));
    App.openModal(modal);
    input.focus();
  },

  // ---------- reminders ----------
  initReminders() {
    if (App._remindTimer) return;
    App.checkBedtimeReminder();
    App._remindTimer = setInterval(() => App.checkBedtimeReminder(), 60000);
    window.addEventListener("focus", () => App.checkBedtimeReminder());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") App.checkBedtimeReminder();
    });
  },

  checkBedtimeReminder() {
    const s = Store.state && Store.state.profile && Store.state.profile.settings;
    if (!s || !s.remindEnabled) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    if (Store.sessionToday().completed) return;
    const [hh, mm] = String(s.remindAt || "22:00").split(":").map(Number);
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const target = (hh || 0) * 60 + (mm || 0);
    if (mins < target) return;
    if (s.remindLastFired === todayStr()) return;
    try {
      new Notification("Mind Gym", {
        body: "Your day is still unprocessed.",
        icon: "icon.svg",
        tag: "mindgym-bedtime"
      });
    } catch (e) { return; }
    s.remindLastFired = todayStr();
    Store.save();
  },

  async enableNotifications() {
    if (typeof Notification === "undefined") return "unsupported";
    if (Notification.permission === "granted") return "granted";
    if (Notification.permission === "denied") return "denied";
    try { return await Notification.requestPermission(); }
    catch (e) { return "denied"; }
  },

  // ---------- navigation ----------
  show(view, opts) {
    clearAllTimers();
    if (opts && opts.tab) App._libTab = opts.tab;
    App.activeView = view;
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + view));
    document.body.classList.remove("has-pinned-bar");
    App.rerenderActive();
    window.scrollTo(0, 0);
  },

  rerenderActive() {
    const root = document.getElementById("view-" + App.activeView);
    if (!root) return;
    if (App.activeView === "dashboard") App.renderDashboard(root);
    if (App.activeView === "session") App.renderSessionIntro(root);
    if (App.activeView === "capture") Intake.renderCaptureView(root);
    if (App.activeView === "library") App.renderLibrary(root);
    if (App.activeView === "stats") App.renderStats(root);
    if (App.activeView === "settings") Settings.render(root);
    App.refreshSidebar();
  },

  refreshSidebar() {
    const s = String(Store.streak());
    document.getElementById("streak-count").textContent = s;
    const m = document.getElementById("streak-count-mobile");
    if (m) m.textContent = s;
  },

  // ---------- modal ----------
  openModal(node, opts) {
    const rootM = document.getElementById("modal-root");
    rootM.innerHTML = "";
    if (!node.querySelector(".sheet-handle")) node.prepend(el("div", { class: "sheet-handle" }));
    if (!(opts && opts.noX) && !node.querySelector(".modal-x")) {
      const x = el("button", { class: "icon-btn modal-x", "aria-label": "Close", onclick: App.closeModal }, UI.icon("x"));
      node.append(x);
    }
    rootM.appendChild(node);
    rootM.addEventListener("click", e => { if (e.target === rootM) App.closeModal(); }, { once: true });
  },
  closeModal() { document.getElementById("modal-root").innerHTML = ""; },

  // ================= TODAY (4 zones: hero / banner+coach / plan / mission) =================
  renderDashboard(root) {
    root.innerHTML = "";
    if (!Store.state.profile.onboarded) return App.renderWelcome(root);

    const due = Store.dueCards().length;
    const sess = Store.sessionToday();
    const streak = Store.streak();
    const hour = new Date().getHours();
    const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

    // freshly earned milestones -> toast + persistent chip
    const fresh = Coach.checkMilestones();
    if (fresh.length) {
      Store.noteRecentMilestone(fresh.map(m => m.name));
      UI.toast(`Milestone unlocked: <b>${fresh.map(m => m.name).join(" · ")}</b>`, { kind: "good" });
    }

    // ---------- zone 1: hero ----------
    const freezes = Store.state.freezes.available;
    const week = Store.weekProgress();
    const weekStrip = el("div", { class: "week-strip" });
    const labels = ["S", "M", "T", "W", "T", "F", "S"];
    week.days.forEach((d, i) => {
      weekStrip.append(el("div", { class: "dot" + (d.completed ? " done" : "") + (d.isToday ? " today" : ""), title: d.date },
        d.completed ? "✓" : labels[i]));
    });
    weekStrip.append(el("span", { class: "lbl num-font" }, `week ${week.done}/${week.goal}`));

    const rm = Store.recentMilestoneChip();

    const anyPartDone = Object.values(sess.parts || {}).some(Boolean);
    const ctaRow = el("div", { class: "btn-row" });
    if (sess.completed) {
      ctaRow.append(el("button", { class: "btn big", onclick: () => App.show("library", { tab: "trainers" }) }, "Extra training"));
    } else {
      ctaRow.append(el("button", { class: "btn primary big", onclick: () => App.show("session") },
        anyPartDone ? "Resume tonight's session" : "Start tonight's session"));
      if (hour >= 21) {
        ctaRow.append(el("button", { class: "btn big", onclick: () => {
          Store.state.profile.settings.sessionLength = "quick";
          Store.save();
          App.show("session");
        } }, "5-min minimal"));
      }
    }

    root.append(el("div", { class: "hero" },
      el("h1", null, `${greet}, Kareem`),
      el("p", { class: "subtitle", style: "margin-bottom:0;" },
        sess.completed
          ? "Tonight's session is done. Sleep well — that's when it consolidates."
          : "You're someone who processes their day. Tonight's session is how."),
      el("div", { class: "stat-row" },
        el("div", { class: "stat" },
          el("div", { class: "num amber num-font row", style: "gap:6px;" },
            String(streak),
            freezes ? el("span", { class: "freeze-badge row", title: `${freezes} streak freeze${freezes > 1 ? "s" : ""} banked` }, UI.icon("snowflake", "sm"), String(freezes)) : null),
          el("div", { class: "lbl" }, freezes ? `day streak · ${freezes} freeze${freezes > 1 ? "s" : ""}` : "day streak")),
        el("div", { class: "stat" }, el("div", { class: "num blue num-font" }, String(due)), el("div", { class: "lbl" }, "cards due")),
        el("div", { class: "stat" }, el("div", { class: "num green num-font" }, String(Store.state.inbox.length)), el("div", { class: "lbl" }, "in capture inbox"))),
      weekStrip,
      rm ? el("div", { class: "milestone-chip" }, UI.icon("award", "sm"), `Milestone: ${rm.names.join(" · ")}`) : null,
      ctaRow));

    const cols = el("div", { class: "today-cols" });
    const colMain = el("div");
    const colSide = el("div");
    cols.append(colMain, colSide);
    root.append(cols);

    // ---------- zone 2: ONE contextual banner + coach card ----------
    App.renderContextBanner(colSide);

    // baseline unlock card (persistent until done)
    if (!Store.state.profile.baseline) {
      const draft = Store.state.profile.assessmentDraft;
      const doneCount = draft ? Object.keys(draft.scores).length : 0;
      colSide.append(el("div", { class: "card mb-16" },
        el("h3", null, "Unlock your Progress charts"),
        el("p", { class: "mt-8" }, draft
          ? `Baseline paused at ${doneCount} of ${TRAINERS.length} drills — your finished drills are saved.`
          : "A 14-minute baseline of all 7 drills sets your starting line — every future \"am I improving?\" is measured against it."),
        el("p", { class: "t-cap t-dim mt-8", style: "font-style:italic;" }, "Don't practice first. An honest baseline makes your progress real."),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary", onclick: () => App.startAssessment(root) },
            draft ? `Resume baseline (${doneCount} of ${TRAINERS.length} done)` : "Run baseline (~14 min)"))));
    }

    const insights = Coach.insights();
    if (insights.length) {
      const coachCard = el("div", { class: "card mb-16" }, el("h3", null, "Coach's notes"));
      const kindCls = { action: "info", warn: "bad", tip: "info", praise: "good" };
      coachCard.append(el("div", { class: `feedback-banner ${kindCls[insights[0].kind] || "info"}`, html: insights[0].text }));
      if (insights.length > 1) {
        const rest = el("div", { style: "display:none;" });
        for (const ins of insights.slice(1)) {
          rest.append(el("div", { class: `feedback-banner ${kindCls[ins.kind] || "info"}`, html: ins.text }));
        }
        const toggle = el("button", { class: "btn link", onclick: () => {
          const open = rest.style.display !== "none";
          rest.style.display = open ? "none" : "block";
          toggle.textContent = open ? `View all (${insights.length})` : "Show less";
        } }, `View all (${insights.length})`);
        coachCard.append(rest, toggle);
      }
      colSide.append(coachCard);
    }

    // ---------- zone 3: tonight's plan (tappable) ----------
    const parts = [
      ["review", "Spaced review", `${due} cards waiting`, true],
      ["dayrecall", "Day recall", "replay today before sleep", true],
      ["comprehension", "Comprehension act", "Feynman / connections / elaboration", false],
      ["intake", "Inbox processing", `${Store.state.inbox.length} captures waiting`, false]
    ];
    colMain.append(el("h2", { style: "margin-top:0;" }, "Tonight's session"));
    const grid = el("div", { class: "grid" });
    parts.forEach(([key, title, sub, core]) => {
      const done = sess.parts[key];
      const c = el("div", { class: "card clickable", tabindex: "0", role: "button" },
        el("h3", { class: "row" }, done ? UI.icon("check", "sm") : null, title),
        el("p", null, done ? "Done" : sub),
        el("span", { class: `tag ${done ? "green" : core ? "" : "amber"}` }, done ? "complete" : core ? "core" : "if time allows"));
      const go = () => App.show("session");
      c.addEventListener("click", go);
      c.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
      grid.append(c);
    });
    colMain.append(grid);

    // ---------- zone 4: today's mission ----------
    const mission = Store.missionToday();
    colMain.append(el("h2", null, "Today's real-life mission"));
    const missionCard = el("div", { class: "card" });
    const missionMeta = el("p", { class: "t-cap t-dim mt-8 num-font" },
      `${Store.missionsCompleted()} missions completed. Drills sharpen the skill — missions use it.`);
    const missionAction = el("div", { class: "btn-row" });
    if (mission.done) {
      missionAction.append(el("span", { class: "tag green" }, "completed — this is where training becomes real"));
    } else {
      missionAction.append(el("button", { class: "btn small primary", onclick: (e) => {
        Store.completeMission();
        // reward moment in place — no page re-render
        const btn = e.currentTarget;
        const done = el("span", { class: "tag green mission-done-pop row" }, UI.checkDraw(16), " done — training deployed");
        btn.replaceWith(done);
        missionMeta.textContent = `${Store.missionsCompleted()} missions completed. Drills sharpen the skill — missions use it.`;
        Coach.checkMilestones();
      } }, "I did it"));
    }
    missionCard.append(el("p", { class: "t-body t-hi", style: "line-height:1.6;" }, mission.text), missionAction, missionMeta);
    colMain.append(missionCard);
  },

  /** Zone-2 single banner: highest-priority of comeback > streak risk > check-in > backup. */
  renderContextBanner(host) {
    const overdue = Store.overdueCount();
    if (overdue > 60) {
      const banner = el("div", { class: "feedback-banner info", html:
        `<b>Welcome back.</b> ${overdue} reviews piled up while you were away — that's normal, not failure. One tap spreads them over the next 5 days so tonight stays light. ` });
      banner.append(el("button", { class: "btn small primary mt-8", onclick: () => {
        const n = Store.spreadBacklog(5);
        banner.replaceWith(el("div", { class: "feedback-banner good" }, `${n} reviews rescheduled across the week. Tonight is a normal session again.`));
        App.refreshSidebar();
      } }, "Spread my backlog"));
      host.append(banner);
      return;
    }
    const streak = Store.streak();
    if (new Date().getHours() >= 19 && !Store.sessionToday().completed && streak >= 2) {
      host.append(el("div", { class: "feedback-banner bad", html:
        `<b>Your ${streak}-day streak is on the line.</b> Even the 5-minute minimal session keeps it alive.` }));
      return;
    }
    if (Store.state.profile.baseline && Store.assessmentDue()) {
      const b = el("div", { class: "feedback-banner info", html: `<b>Monthly check-in is due.</b> ~14 minutes to measure your progress against your baseline. ` });
      b.append(el("button", { class: "btn small primary mt-8", onclick: () => App.startAssessment(document.getElementById("view-dashboard")) }, "Run check-in"));
      host.append(b);
      return;
    }
    const totalReviews = Store.state.reviewLog.reduce((a, r) => a + r.count, 0);
    const lastBk = Store.state.lastBackup;
    if (totalReviews > 50 && (!lastBk || addDays(lastBk, 14) <= todayStr())) {
      const b = el("div", { class: "feedback-banner info", html: `<b>Time for a backup.</b> Your data lives only in this browser. ` });
      b.append(el("button", { class: "btn small mt-8", onclick: () => { App.exportData(); b.replaceWith(el("div", { class: "feedback-banner good" }, "Backup downloaded.")); } }, "Export now"));
      host.append(b);
    }
  },

  // ================= ONBOARDING (4 screens, 60-second value) =================
  renderWelcome(root) {
    let step = 0;
    const steps = [screenIdentity, screenHow, screenWin, screenSetup];
    const next = () => { step++; steps[Math.min(step, steps.length - 1)](); };

    function screenIdentity() {
      root.innerHTML = "";
      root.append(el("div", { class: "hero center", style: "padding:48px 28px;" },
        el("div", { class: "logo-mark", style: "margin:0 auto 20px;width:56px;height:56px;font-size:18px;" }, "MG"),
        el("h1", null, "Become someone who keeps what they learn."),
        el("p", { class: "subtitle", style: "max-width:440px;margin:8px auto 0;" },
          "Most of what you read, hear, and notice is gone in a week. Mind Gym is a nightly practice that stops the leak."),
        el("div", { class: "btn-row", style: "justify-content:center;margin-top:24px;" },
          el("button", { class: "btn primary big", onclick: next }, "Show me"))));
    }

    function screenHow() {
      root.innerHTML = "";
      const stepCard = (icon, title, body) => el("div", { class: "card center" },
        el("div", { style: "color:var(--accent);margin-bottom:12px;" }, UI.icon(icon, "lg")),
        el("h3", null, title), el("p", { class: "mt-8" }, body));
      root.append(
        el("h1", { class: "center", style: "margin-top:24px;" }, "Three moves, every night"),
        el("p", { class: "subtitle center" }, "About 20 minutes, right before sleep — when memory consolidates."),
        el("div", { class: "grid", style: "margin-top:20px;" },
          stepCard("inbox", "Capture", "Anything worth keeping from your day goes in with one tap. Judgment about what's worth keeping is part of the training."),
          stepCard("zap", "Review", "Spaced repetition resurfaces each thing at the exact edge of forgetting — that's what makes it permanent."),
          stepCard("brain", "Understand", "Explain, connect, elaborate. Understanding is built, not memorized.")),
        el("div", { class: "btn-row", style: "justify-content:center;margin-top:24px;" },
          el("button", { class: "btn primary big", onclick: next }, "Try it — 60 seconds")));
    }

    function screenWin() {
      root.innerHTML = "";
      root.append(el("p", { class: "session-step-label", style: "margin-top:16px;" }, "Your first review — 5 cards"));
      const arena = el("div");
      root.append(arena);
      Knowledge.startReview(arena, null, (count) => {
        arena.innerHTML = "";
        arena.append(el("div", { class: "review-card" },
          el("div", { style: "color:var(--green);" }, UI.checkDraw(48)),
          el("div", { class: "front" }, "That's the core."),
          el("p", { class: "drill-instruction" },
            `You just graded ${count} cards. Do this nightly and knowledge stops leaking — the app schedules every card at the moment you'd otherwise forget it.`),
          el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: next }, "Set up my nights"))));
      }, 5);
    }

    function screenSetup() {
      root.innerHTML = "";
      const timeInput = el("input", { class: "drill-input", type: "time", value: "22:00", style: "width:auto;text-align:left;" });
      const goalInput = el("input", { class: "drill-input", type: "number", min: "1", max: "7", value: "5", style: "width:64px;" });
      const permNote = el("p", { class: "t-cap t-dim mt-8" },
        "Heads-up: browser reminders only fire while the app is installed or open — pair with a phone alarm for certainty.");
      root.append(
        el("h1", { style: "margin-top:24px;" }, "Anchor the habit"),
        el("p", { class: "subtitle" }, "A cue beats willpower. Set yours now — you can change everything later in Settings."),
        el("div", { class: "card reading" },
          el("div", { class: "field" }, el("label", null, "Bedtime reminder"),
            el("div", { class: "row-wrap" }, timeInput,
              el("button", { class: "btn small", onclick: async (e) => {
                const p = await App.enableNotifications();
                e.target.textContent = p === "granted" ? "Notifications on" : "Enable notifications";
                if (p === "granted") { Store.state.profile.settings.remindEnabled = true; Store.save(); }
              } }, "Enable notifications")),
            permNote),
          el("div", { class: "field" }, el("label", null, "Nights per week you're committing to"), goalInput),
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary big", onclick: () => {
              Store.state.profile.settings.remindAt = timeInput.value || "22:00";
              Store.state.profile.settings.weeklyGoal = Math.max(1, Math.min(7, parseInt(goalInput.value, 10) || 5));
              Store.state.profile.onboarded = true;
              Store.save();
              App.renderDashboard(root);
              UI.toast("You're set. The baseline assessment waits on your dashboard when you're ready.", { kind: "good", duration: 6000 });
            } }, "Done — see my gym"))));
    }

    screenIdentity();
  },

  startAssessment(root) {
    Coach.runAssessment(root, () => {
      Store.state.profile.onboarded = true;
      Store.save();
      App.show("dashboard");
    });
  },

  // ================= LIBRARY (Knowledge + Trainers) =================
  renderLibrary(root) {
    root.innerHTML = "";
    const body = el("div");
    const seg = el("div", { class: "segmented" });
    const tabs = [["knowledge", "Knowledge"], ["trainers", "Trainers"]];
    for (const [id, label] of tabs) {
      const b = el("button", { class: App._libTab === id ? "active" : "", onclick: () => {
        App._libTab = id;
        seg.querySelectorAll("button").forEach(x => x.classList.toggle("active", x === b));
        renderTab();
      } }, label);
      seg.append(b);
    }
    const renderTab = () => {
      clearAllTimers();
      if (App._libTab === "knowledge") Knowledge.renderLearnView(body);
      else App.renderTrainers(body);
    };
    root.append(seg, body);
    renderTab();
  },

  // ================= TRAINERS =================
  renderTrainers(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "Trainers"),
      el("p", { class: "subtitle" }, "Free practice for extra reps. The nightly session keeps drills last as a short warm-down — spaced review and day recall are the core. Evidence for far transfer from brain-training drills is limited.")
    );
    const grid = el("div", { class: "grid" });
    for (const t of TRAINERS) {
      const best = Store.bestDrill(t.id);
      const runs = (Store.state.drills[t.id] || []).length;
      const bestLabel = best == null ? "not tried yet" :
        (t.lowerIsBetter ? `best: ${Math.min(...Store.state.drills[t.id].map(r => r.score))} ${t.unit}` : `best: ${best} ${t.unit}`);
      const card = el("div", { class: "card clickable", tabindex: "0", role: "button" },
        el("h3", null, t.name),
        el("p", null, t.desc),
        el("div", null,
          el("span", { class: `tag ${t.tagClass}` }, t.tag),
          el("span", { class: "tag green", style: "margin-left:6px;" }, `${bestLabel} · ${runs} runs`))
      );
      const go = () => App.runTrainer(root, t);
      card.addEventListener("click", go);
      card.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
      grid.append(card);
    }
    root.append(grid);
  },

  runTrainer(root, trainer, onDoneOverride) {
    clearAllTimers();
    root.innerHTML = "";
    if (!onDoneOverride) root.append(el("button", { class: "btn small mb-16", onclick: () => App.renderTrainers(root) }, UI.icon("chevronLeft", "sm"), "All trainers"));
    const tip = Coach.tipFor(trainer.id);
    if (tip) root.append(el("div", { class: "feedback-banner info reading", html: `<b>Coach:</b> ${tip}` }));
    const arena = el("div", { id: "arena" });
    root.append(arena);
    trainer.run(arena, (score, meta, summaryHtml) => {
      clearAllTimers();
      Store.logDrill(trainer.id, score, meta);
      if (onDoneOverride) return onDoneOverride(score, meta, summaryHtml);
      const fresh = Coach.checkMilestones();
      if (fresh.length) {
        Store.noteRecentMilestone(fresh.map(m => m.name));
        UI.toast(`Milestone unlocked: <b>${fresh.map(m => m.name).join(" · ")}</b>`, { kind: "good" });
      }
      arena.innerHTML = "";
      arena.append(
        el("div", { class: "arena-top" }, el("span", null, trainer.name)),
        el("div", { style: "color:var(--green);margin-bottom:8px;" }, UI.checkDraw(44)),
        el("p", { class: "drill-instruction", html: summaryHtml }),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary", onclick: () => App.runTrainer(root, trainer) }, "Go again"),
          el("button", { class: "btn", onclick: () => App.renderTrainers(root) }, "Back to trainers"))
      );
      App.refreshSidebar();
    });
  },

  // ================= DAILY SESSION =================

  renderSessionIntro(root) {
    root.innerHTML = "";
    const sess = Store.sessionToday();
    if (sess.completed) {
      root.append(
        el("h1", null, "Tonight's Session"),
        el("div", { class: "empty-note reading", html: `<b style="color:var(--green)">Tonight's session is complete.</b><br>Sleep is the second half of the workout — memories consolidate while you're out. Want more anyway? Library → Trainers.` })
      );
      return;
    }

    const saved = Store.state.profile.settings.sessionLength || "standard";
    const plan = Coach.composeSession(saved);
    const due = Store.dueCards().length;
    const doneParts = sess.parts || {};
    const anyDone = Object.values(doneParts).some(Boolean);

    const lengthBtn = (id, label, mins) =>
      el("button", { class: "btn" + (saved === id ? " primary" : ""), onclick: () => {
        Store.state.profile.settings.sessionLength = id;
        Store.save();
        App.renderSessionIntro(root);
      } }, `${label} · ${mins} min`);

    root.append(
      el("h1", null, "Tonight's Session"),
      el("p", { class: "subtitle reading" }, "Best done as the last thing before sleep — review right before rest measurably improves consolidation. Brutal day? Minimal keeps the flame in 5 minutes."),
      el("div", { class: "btn-row mb-20", style: "margin-top:0;" },
        lengthBtn("quick", "Minimal", 5),
        lengthBtn("standard", "Standard", 20),
        lengthBtn("deep", "Deep", 30))
    );

    const steps = App.composeSteps(plan);
    const remaining = steps.filter(s => !s.done);
    const grid = el("div", { class: "grid" });
    steps.forEach((s, i) => {
      grid.append(el("div", { class: "card" },
        el("h3", { class: "row" }, s.done ? UI.icon("check", "sm") : null, `${i + 1} · ${s.label}`),
        el("p", null, s.done ? "Done" : s.sub),
        el("span", { class: "tag " + (s.done ? "green" : s.tagClass || "") }, s.done ? "complete" : s.tag)));
    });
    root.append(grid,
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary big", onclick: () => App.runSession(root, plan) },
          anyDone ? `Resume — ${steps.length - remaining.length} of ${steps.length} steps done` : "Begin")));

    // context for the plan cards
    if (!anyDone) {
      root.append(el("p", { class: "t-cap t-dim mt-12 reading" },
        `${Math.min(due, plan.reviewCap)} due cards tonight, timed for the edge of forgetting. Review + day recall carry the streak; the rest enriches.`));
    }
  },

  /** Composes tonight's step list from a plan, marking already-finished parts. */
  composeSteps(plan) {
    const doneParts = Store.sessionToday().parts || {};
    const steps = [];
    if (plan.intake && (Store.state.inbox.length || doneParts.intake)) {
      steps.push({ kind: "intake", label: "Process your inbox", sub: `${Store.state.inbox.length} captures from your day, turned into memory`, tag: "your life, kept", done: !!doneParts.intake });
    }
    steps.push({ kind: "review", label: "Spaced review", sub: "due cards, timed for the edge of forgetting", tag: "memory that lasts", done: !!doneParts.review });
    if (plan.comprehension) {
      steps.push({ kind: "comprehension", label: "Comprehension act", sub: "Rotates nightly: re-explain, connect, elaborate, or curate.", tag: "understanding", tagClass: "amber", done: !!doneParts.comprehension });
    }
    for (const d of plan.drills) {
      const tr = TRAINER_BY_ID[d.id];
      steps.push({ kind: "drill", drill: d, label: `${tr.name} (warm-down)`, sub: `Why: ${d.reason}.`, tag: tr.tag, tagClass: tr.tagClass, done: !!doneParts[d.category] });
    }
    steps.push({ kind: "dayrecall", label: "Day recall", sub: "Replay today — what you learned, noticed, heard. The bedtime closer.", tag: "presence", tagClass: "green", done: !!doneParts.dayrecall });
    return steps;
  },

  /**
   * The nightly session state machine.
   *   [intake] -> review -> [comprehension] -> [drills] -> day recall -> finish
   * Already-completed parts are skipped (resume). Pause is always available.
   * Interstitials appear only after the heavy steps (review, comprehension);
   * light steps auto-advance after a 600ms check beat.
   */
  runSession(root, plan) {
    const allSteps = App.composeSteps(plan);
    const steps = allSteps.filter(s => !s.done);
    if (!steps.length) return App.renderSessionIntro(root);
    const preDone = allSteps.length - steps.length;

    let stepIdx = 0;
    if (plan.drills.length) Store.markSessionDrills(Object.fromEntries(plan.drills.map(d => [d.category, d.id])));

    const header = (label) => {
      clearAllTimers();
      root.innerHTML = "";
      root.append(
        el("div", { class: "session-progress" },
          ...allSteps.map((s, i) => el("div", { class: "seg" + ((i < preDone + stepIdx) ? " done" : "") }))),
        el("div", { class: "session-head" },
          el("div", { class: "session-step-label" }, `Step ${Math.min(preDone + stepIdx + 1, allSteps.length)} of ${allSteps.length} — ${label}`),
          el("button", { class: "icon-btn", title: "Pause session", "aria-label": "Pause session", onclick: pause }, UI.icon("pause")))
      );
      const arena = el("div", { id: "arena" });
      root.append(arena);
      return arena;
    };

    const pause = () => {
      UI.confirmSheet({
        title: "Pause tonight's session?",
        body: "Your finished steps are saved. Come back tonight to finish — the streak needs review + day recall.",
        confirmLabel: "Pause & leave",
        cancelLabel: "Keep going",
        onConfirm: () => App.show("dashboard")
      });
    };

    const next = () => {
      stepIdx++;
      if (stepIdx >= steps.length) return finish();
      render(steps[stepIdx]);
    };

    // full interstitial (breathing room) — used after review/comprehension only
    const interstitial = (summaryHtml) => {
      const upcoming = steps[stepIdx + 1];
      const arena = header(Coach.interstitialLine());
      arena.append(
        el("div", { style: "color:var(--green);margin-bottom:6px;" }, UI.checkDraw(40)),
        el("p", { class: "drill-instruction", html: summaryHtml }),
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: next }, upcoming ? `Next: ${upcoming.label}` : "Finish"))
      );
      App.refreshSidebar();
    };

    // 600ms check beat — used after light steps (intake, drills)
    const beat = (msg) => {
      const arena = header("done");
      arena.append(el("div", { class: "step-beat" }, UI.checkDraw(40), el("p", { class: "t-sub t-dim mt-8" }, msg || "")));
      dTimeout(next, 700);
    };

    const render = (step) => {
      if (step.kind === "intake") return stepIntake();
      if (step.kind === "review") return stepReview();
      if (step.kind === "comprehension") return stepComprehension();
      if (step.kind === "drill") return stepDrill(step.drill);
      if (step.kind === "dayrecall") return stepDayRecall();
    };

    // --- intake ---
    const stepIntake = () => {
      const arena = header("Process your inbox");
      const renderList = () => {
        arena.innerHTML = "";
        const items = Store.state.inbox.slice(0, 3);
        if (!items.length) {
          Store.markSessionPart("intake");
          return beat("Inbox clear — everything is either knowledge now or consciously let go.");
        }
        arena.append(
          el("p", { class: "drill-instruction mb-12" },
            el("b", null, `${Store.state.inbox.length} capture${Store.state.inbox.length === 1 ? "" : "s"} from your day. `),
            "Turn each into a question, or let it go — both are decisions, only one is forgetting."));
        for (const item of items) arena.append(Intake.inboxRow(item, renderList));
        arena.append(el("div", { class: "btn-row" },
          el("button", { class: "btn", onclick: () => { Store.markSessionPart("intake"); beat("Inbox parked — the rest waits in the Capture tab."); } }, "Continue to review")));
      };
      renderList();
    };

    // --- review: the core ---
    const stepReview = () => {
      const arena = header("Spaced review");
      if (Store.dueCards().length === 0) {
        Store.markSessionPart("review");
        return interstitial("No cards were due — your reviews are fully caught up.");
      }
      Knowledge.startReview(arena, null, (count) => {
        Store.markSessionPart("review");
        interstitial(`<b>${count} cards reviewed.</b> Each one just moved deeper into long-term memory — and sleep tonight will finish the job.`);
      }, plan.reviewCap);
    };

    // --- comprehension ---
    const stepComprehension = () => {
      const arena = header("Comprehension act");
      const act = Coach.comprehensionAct();

      if (act.type === "feynman") {
        Knowledge.reviewConcept(arena, act.concept, false, () => {
          Store.markSessionPart("comprehension");
          interstitial("<b>Concept re-explained.</b> Comparing your explanations across weeks is where understanding becomes visible.");
        });
        return;
      }

      if (act.type === "connection") {
        const cardBox = c => el("div", { class: "card left", style: "max-width:520px;" },
          el("p", { class: "t-cap", style: "color:var(--accent-2);font-weight:700;" }, c.deck),
          el("p", { class: "t-strong t-hi" }, c.front),
          el("p", { class: "t-sub" }, c.back));
        const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:90px;", placeholder: "What genuinely connects these two? A shared principle, a contrast, a causal link, an analogy…" });
        arena.append(
          el("p", { class: "drill-instruction" }, el("b", null, "Connection challenge."), " Two ideas from different corners of your knowledge. Find a real link — forcing connections is how knowledge becomes a web instead of a pile."),
          cardBox(act.a), cardBox(act.b), input,
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: () => {
            if (!UI.requireText(input, 10, "One concrete sentence — what actually links them?")) return;
            Store.logComprehension("connection", `${act.a.front} × ${act.b.front} → ${input.value.trim()}`);
            Store.markSessionPart("comprehension");
            Coach.checkMilestones();
            interstitial("<b>Connected.</b> Linked knowledge is retrieved from multiple directions — that link just made both ideas stronger.");
          } }, "Done")));
        return;
      }

      if (act.type === "elaboration") {
        const c = act.card;
        const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:90px;", placeholder: "Why is this true? What causes it? What would be different if it weren't?" });
        arena.append(
          el("p", { class: "drill-instruction" }, el("b", null, "Elaboration."), " Go beyond the card — explain the why behind it, in your own words."),
          el("div", { class: "card left", style: "max-width:520px;" },
            el("p", { class: "t-strong t-hi" }, c.front),
            el("p", { class: "t-sub" }, c.back)),
          input,
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: () => {
            if (!UI.requireText(input, 10, "One more sentence — the why is the exercise.")) return;
            Store.logComprehension("elaboration", `${c.front} → ${input.value.trim()}`);
            Store.markSessionPart("comprehension");
            Coach.checkMilestones();
            interstitial("<b>Elaborated.</b> Asking 'why' at study time is one of the most reliable comprehension boosters in the literature.");
          } }, "Done")));
        return;
      }

      if (act.type === "curation") {
        Coach.renderCurationPractice(arena, () => {
          Store.markSessionPart("comprehension");
          interstitial("<b>Judgment practiced.</b> Noticing what's worth keeping is a metacognitive skill — this trains the habit.");
        });
        return;
      }

      // newconcept
      arena.append(
        el("p", { class: "drill-instruction", html:
          `Tonight's act: <b>start a new concept</b> — something from your reading, your AWS course, or your day that you want to truly understand, explained in your own plain words.` }),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary", onclick: () => Knowledge.addConceptModal() }, "Add a concept"),
          el("button", { class: "btn", onclick: () => { Store.markSessionPart("comprehension"); beat("Skipped tonight — the rotation brings a different act tomorrow."); } }, "Skip tonight")));
      const check = dInterval(() => {
        if (!document.querySelector(".modal") && Store.state.concepts.some(c => c.history[0] && c.history[0].date === todayStr())) {
          clearInterval(check); ActiveTimers.delete(check);
          Store.markSessionPart("comprehension");
          interstitial("<b>Concept started.</b> It'll resurface in two days for your first re-explanation.");
        }
      }, 600);
    };

    // --- drill warm-down: auto-advances with a beat ---
    const stepDrill = (d) => {
      const trainer = TRAINER_BY_ID[d.id];
      const arena = header(trainer.name);
      const tip = Coach.tipFor(trainer.id);
      if (tip) arena.before(el("div", { class: "feedback-banner info reading", html: `<b>Coach:</b> ${tip}` }));
      trainer.run(arena, (score, meta, summaryHtml) => {
        clearAllTimers();
        Store.logDrill(trainer.id, score, meta);
        Store.markSessionPart(d.category);
        // show the drill's own summary briefly, then advance
        arena.innerHTML = "";
        arena.append(
          el("div", { style: "color:var(--green);margin-bottom:6px;" }, UI.checkDraw(36)),
          el("p", { class: "drill-instruction", html: summaryHtml }),
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: next }, steps[stepIdx + 1] ? `Next: ${steps[stepIdx + 1].label}` : "Finish")));
      });
    };

    // --- day recall: the bedtime closer ---
    const stepDayRecall = () => {
      const arena = header("Day recall");
      const existing = Store.state.dayRecalls.find(r => r.date === todayStr());
      const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:130px;", placeholder: "1. …\n2. …\n3. …" });
      if (existing) input.value = existing.text;
      arena.append(
        el("p", { class: "drill-instruction", html:
          `<b>Replay today.</b> Three specific moments — something you learned, something you noticed, something someone said. Specifics, not summaries ("Omar said the deploy broke at 3pm", not "work stuff").` }),
        input,
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: () => {
          if (!UI.requireText(input, 10, "One more concrete sentence — specifics are the exercise.")) return;
          Store.saveDayRecall(input.value.trim());
          Store.markSessionPart("dayrecall");
          Coach.checkMilestones();
          next();
        } }, "Save & finish session")));
      input.focus();
    };

    const finish = () => {
      clearAllTimers();
      Store.earnFreezes();
      Store.snapshotMetrics();
      const fresh = Coach.checkMilestones();
      if (fresh.length) Store.noteRecentMilestone(fresh.map(m => m.name));
      root.innerHTML = "";
      const streak = Store.streak();
      const week = Store.weekProgress();
      const streakNum = el("b", { class: "num-font" }, "0");
      root.append(
        el("div", { class: "review-card finish-scene" },
          el("div", { class: "finish-stars" }),
          el("div", { class: "finish-moon" }, UI.icon("moon", "xl")),
          el("div", { class: "front" }, "Session complete — now sleep"),
          el("p", { class: "finish-line" }, Coach.finishLine()),
          el("p", { class: "tomorrow-cue" }, Coach.tomorrowCue()),
          el("p", { class: "drill-instruction" },
            "Streak: ", streakNum, ` day${streak === 1 ? "" : "s"}`,
            Store.state.freezes.available ? ` · ${Store.state.freezes.available} freeze${Store.state.freezes.available > 1 ? "s" : ""} banked` : "",
            ` · week ${week.done}/${week.goal}. Sleep consolidates what you just reviewed — that's the second half of tonight's work.`),
          fresh.length ? el("div", { class: "feedback-banner good", html: `<b>Milestone unlocked:</b> ${fresh.map(m => `${m.name} — ${m.desc}`).join(" · ")}` }) : null,
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => App.show("stats") }, "See my progress"),
            el("button", { class: "btn", onclick: () => App.show("dashboard") }, "Done"))
        )
      );
      // streak count-up tick
      const dur = 600, t0 = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        streakNum.textContent = String(Math.round(streak * (p * (2 - p)))); // ease-out
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      App.refreshSidebar();
    };

    render(steps[0]);
  },

  // ================= PROGRESS =================
  renderStats(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "Progress"),
      el("p", { class: "subtitle" }, "Two different questions, kept honest: is your mind changing, and are you showing up?")
    );

    // headline chips (max 4)
    const daysDone = Object.values(Store.state.sessions).filter(s => s.completed).length;
    const ml = Store.state.metricLog;
    const latest = ml.length ? ml[ml.length - 1] : {};
    root.append(el("div", { class: "stat-row" },
      el("div", { class: "stat" }, el("div", { class: "num amber num-font" }, String(Store.streak())), el("div", { class: "lbl" }, "current streak")),
      el("div", { class: "stat" }, el("div", { class: "num green num-font" }, String(daysDone)), el("div", { class: "lbl" }, "sessions completed")),
      el("div", { class: "stat" }, el("div", { class: "num blue num-font" }, latest.retention30 != null ? latest.retention30 + "%" : "—"), el("div", { class: "lbl" }, "retention (30d)")),
      el("div", { class: "stat" }, el("div", { class: "num num-font" }, latest.avgInterval != null ? latest.avgInterval + "d" : "—"), el("div", { class: "lbl" }, "knowledge survival"))
    ));

    // ============ COGNITIVE CHANGE ============
    root.append(el("h2", { style: "color:var(--accent);" }, "Cognitive change"));

    const metricChart = (title, points, note) => {
      const clean = points.filter(p => p.v != null);
      if (clean.length < 2) return null;
      const box = el("div", { class: "chart-card" }, el("h3", null, title));
      const canvas = el("canvas");
      box.append(canvas, el("p", { class: "t-cap t-dim mt-8" }, note));
      requestAnimationFrame(() => App.drawLineChart(canvas, clean.map(p => p.v), false, { first: clean[0].d, last: clean[clean.length - 1].d }));
      return box;
    };
    const charts = [
      metricChart("Knowledge survival (avg days between reviews)", ml.map(m => ({ v: m.avgInterval, d: m.date })),
        "The intervals your cards sustain without being forgotten. Growth here = knowledge lasting longer. The single most honest memory metric in the app."),
      metricChart("Retention rate, trailing 30 days (%)", ml.map(m => ({ v: m.retention30, d: m.date })),
        "Share of reviews you pass. 85–95% is the sweet spot — higher means the scheduler could push harder, lower means grade honestly and let cards repeat."),
      metricChart("Recall speed (median seconds to answer)", ml.map(m => ({ v: m.medianLatency, d: m.date })),
        "How fast answers surface. Falling latency at stable retention = strengthening recall. Caveat: also varies with tiredness and time of day.")
    ].filter(Boolean);
    if (charts.length) {
      const cg = el("div", { class: "chart-grid" });
      charts.forEach(c => cg.append(c));
      root.append(cg);
    } else {
      root.append(el("div", { class: "empty-note" }, "Trend charts appear after a few completed sessions — each session records one daily snapshot of retention, interval growth, and recall speed."));
    }

    // ---- you vs your baseline ----
    const baseline = Store.state.profile.baseline;
    root.append(el("h2", null, "You vs your baseline"));
    if (!baseline) {
      const note = el("div", { class: "empty-note", html: `No baseline yet. Run the assessment to set your starting line — every future improvement gets measured against it.<br><br>` });
      note.append(el("button", { class: "btn primary", onclick: () => { App.show("dashboard"); App.startAssessment(document.getElementById("view-dashboard")); } }, "Run baseline assessment"));
      root.append(note);
    } else {
      const grid = el("div", { class: "grid" });
      for (const tr of TRAINERS) {
        const base = baseline[tr.id];
        const recent = Store.recentAvg(tr.id, 3);
        if (base == null) continue;
        let body;
        if (recent == null) body = `baseline <b>${base}</b> ${tr.unit} · no recent runs`;
        else {
          const delta = tr.lowerIsBetter ? base - recent : recent - base;
          const pct = base ? Math.round(100 * delta / base) : 0;
          const good = delta > 0;
          body = `baseline <b>${base}</b> → now <b>${Math.round(recent * 10) / 10}</b> ${tr.unit}
            <span class="tag ${good ? "green" : delta === 0 ? "" : "amber"}">${good ? "▲" : delta === 0 ? "→" : "▼"} ${Math.abs(pct)}%</span>`;
        }
        grid.append(el("div", { class: "card" }, el("h3", null, tr.name), el("p", { html: body })));
      }
      root.append(grid);
      const last = Store.lastAssessment();
      root.append(el("p", { class: "subtitle mt-12" },
        `Baseline set ${Store.state.profile.baselineDate} · ${Store.state.profile.assessments.length} assessment(s) · last check-in ${last.date}` +
        (Store.assessmentDue() ? " · monthly check-in due now" : "")));
    }

    // ---- deck retention ----
    root.append(el("h2", null, "Deck retention (last 30 days)"));
    const cutoff = addDays(todayStr(), -30);
    const byDeck = {};
    for (const o of Store.state.reviewOutcomes) {
      if (o.date < cutoff) continue;
      if (!byDeck[o.deck]) byDeck[o.deck] = { total: 0, again: 0 };
      byDeck[o.deck].total++;
      if (o.grade === 0) byDeck[o.deck].again++;
    }
    const deckEntries = Object.entries(byDeck).filter(([, d]) => d.total >= 5);
    if (!deckEntries.length) {
      root.append(el("div", { class: "empty-note" }, "Retention appears after you've graded enough reviews (5+ per deck). It shows the % of reviews you passed — 85–95% is the sweet spot."));
    } else {
      const grid = el("div", { class: "grid" });
      for (const [deck, d] of deckEntries) {
        const ret = Math.round(100 * (1 - d.again / d.total));
        grid.append(el("div", { class: "card" },
          el("h3", null, deck),
          el("p", { html: `<b class="t-hi">${ret}%</b> retention over ${d.total} reviews` }),
          el("span", { class: `tag ${ret >= 85 ? "green" : ret >= 75 ? "amber" : ""}` }, ret >= 85 ? "healthy" : ret >= 75 ? "watch" : "needs work")));
      }
      root.append(grid);
    }

    // ---- 7-day forecast (moved here from Today per UX_SPEC) ----
    root.append(el("h2", null, "Review forecast"));
    const fc = Coach.forecast();
    const fcRow = el("div", { class: "stat-row" });
    for (const d of fc) {
      fcRow.append(el("div", { class: "stat", style: "min-width:86px;text-align:center;" },
        el("div", { class: "num num-font " + (d.count > 30 ? "amber" : "blue"), style: "font-size:19px;" }, String(d.count)),
        el("div", { class: "lbl" }, d.label)));
    }
    root.append(fcRow);

    // ============ CONSISTENCY ============
    root.append(el("h2", { style: "color:var(--amber);" }, "Consistency"),
      el("p", { class: "subtitle" }, "Adherence machinery — it keeps you coming back, but showing up is the input, not the improvement. The section above measures the improvement."));
    const totalReviews = Store.state.reviewLog.reduce((a, r) => a + r.count, 0);
    const totalDrills = Object.values(Store.state.drills).reduce((a, arr) => a + arr.length, 0);
    root.append(el("div", { class: "stat-row" },
      el("div", { class: "stat" }, el("div", { class: "num blue num-font" }, String(Store.state.freezes.available)), el("div", { class: "lbl" }, "freezes banked")),
      el("div", { class: "stat" }, el("div", { class: "num amber num-font" }, `${Store.weekProgress().done}/${Store.weekProgress().goal}`), el("div", { class: "lbl" }, "this week")),
      el("div", { class: "stat" }, el("div", { class: "num num-font" }, String(totalReviews)), el("div", { class: "lbl" }, "card reviews")),
      el("div", { class: "stat" }, el("div", { class: "num num-font" }, String(totalDrills)), el("div", { class: "lbl" }, "drills run")),
      el("div", { class: "stat" }, el("div", { class: "num green num-font" }, String(Store.missionsCompleted())), el("div", { class: "lbl" }, "missions done")),
      el("div", { class: "stat" }, el("div", { class: "num num-font" }, String(Store.state.captureStats.processed)), el("div", { class: "lbl" }, "captures processed")),
      el("div", { class: "stat" }, el("div", { class: "num amber num-font" }, String(Store.curationCount())), el("div", { class: "lbl" }, "importance judgments"))
    ));

    // ---- milestones: earned + next 3, rest collapsed ----
    const earned = Coach.MILESTONES.filter(m => Store.hasMilestone(m.id));
    const unearned = Coach.MILESTONES.filter(m => !Store.hasMilestone(m.id));
    root.append(el("h2", null, `Milestones (${earned.length}/${Coach.MILESTONES.length})`));
    const mGrid = el("div", { class: "grid" });
    const mCard = (m, isEarned) => {
      const e = Store.state.milestones.find(x => x.id === m.id);
      return el("div", { class: "card", style: isEarned ? "" : "opacity:.55;" },
        el("h3", { class: "row" }, UI.icon(isEarned ? "award" : "target", "sm"), m.name),
        el("p", null, m.desc + (e ? ` — earned ${e.date}` : "")));
    };
    earned.forEach(m => mGrid.append(mCard(m, true)));
    unearned.slice(0, 3).forEach(m => mGrid.append(mCard(m, false)));
    root.append(mGrid);
    if (unearned.length > 3) {
      const moreGrid = el("div", { class: "grid mt-16", style: "display:none;" });
      unearned.slice(3).forEach(m => moreGrid.append(mCard(m, false)));
      const btn = el("button", { class: "btn link mt-8", onclick: () => {
        const open = moreGrid.style.display !== "none";
        moreGrid.style.display = open ? "none" : "grid";
        btn.textContent = open ? `Show all ${unearned.length - 3} locked milestones` : "Show fewer";
      } }, `Show all ${unearned.length - 3} locked milestones`);
      root.append(btn, moreGrid);
    }

    // ---- calendar ----
    root.append(el("h2", null, "Last 28 days"));
    const cal = el("div", { class: "calendar" });
    ["S", "M", "T", "W", "T", "F", "S"].forEach(d => cal.append(el("div", { class: "day header" }, d)));
    const today = new Date();
    const start = new Date(today);
    start.setDate(today.getDate() - 27);
    start.setDate(start.getDate() - start.getDay());
    for (let i = 0; i < 35; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (d > today) break;
      const ds = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      const s = Store.state.sessions[ds];
      const cls = "day" + (s && s.completed ? (s.frozen ? " frozen" : " done") : "") + (ds === todayStr() ? " today" : "");
      cal.append(el("div", { class: cls, title: s && s.frozen ? "covered by a streak freeze" : "" }, String(d.getDate())));
    }
    root.append(cal);

    // ---- per-trainer charts ----
    root.append(el("h2", null, "Drill skill curves"),
      el("p", { class: "subtitle" }, "Honest label: these show you getting better at the drills themselves. That's real skill, but it's not the same as general memory — the Cognitive change section above is where that lives."));
    let anyChart = false;
    const dGrid = el("div", { class: "chart-grid" });
    for (const t of TRAINERS) {
      const runs = Store.state.drills[t.id] || [];
      if (runs.length < 2) continue;
      anyChart = true;
      const cardBox = el("div", { class: "chart-card" }, el("h3", null, `${t.name} (${t.unit}${t.lowerIsBetter ? " — lower is better" : ""})`));
      const canvas = el("canvas");
      cardBox.append(canvas);
      dGrid.append(cardBox);
      requestAnimationFrame(() => App.drawLineChart(canvas, runs.map(r => r.score), t.lowerIsBetter,
        { first: runs[0].date, last: runs[runs.length - 1].date }));
    }
    if (anyChart) root.append(dGrid);
    else root.append(el("div", { class: "empty-note" }, "Charts appear once a trainer has 2+ runs. Do a couple of sessions and watch the lines move."));
  },

  /**
   * Minimal dependency-free line chart (HiDPI aware).
   * @param {Object} [axis] {first, last} date strings for the x-axis anchors
   */
  drawLineChart(canvas, data, lowerIsBetter, axis) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const pad = 28, padBottom = axis ? 38 : 28;
    const min = Math.min(...data), max = Math.max(...data);
    const range = max - min || 1;
    const x = i => pad + (w - pad * 2) * (data.length === 1 ? 0.5 : i / (data.length - 1));
    const y = v => (h - padBottom) - (h - pad - padBottom) * ((v - min) / range);

    ctx.strokeStyle = "#2a3342"; ctx.lineWidth = 1;
    ctx.fillStyle = "#8593a6"; ctx.font = "11px Inter, Segoe UI";
    for (let g = 0; g <= 2; g++) {
      const val = max - (range * g / 2);
      const gy = y(val);
      ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(w - pad, gy); ctx.stroke();
      ctx.fillText(String(Math.round(val * 10) / 10), 2, gy + 4);
    }
    if (axis) {
      const fmt = ds => { const p = String(ds).split("-"); return p.length === 3 ? `${p[1]}/${p[2]}` : ds; };
      ctx.fillText(fmt(axis.first), pad, h - 8);
      const lastLabel = fmt(axis.last);
      ctx.fillText(lastLabel, w - pad - ctx.measureText(lastLabel).width, h - 8);
    }

    ctx.strokeStyle = "#4f8ef7"; ctx.lineWidth = 2.5; ctx.lineJoin = "round";
    ctx.beginPath();
    data.forEach((v, i) => i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v)));
    ctx.stroke();
    ctx.fillStyle = "#edf2f7";
    data.forEach((v, i) => { ctx.beginPath(); ctx.arc(x(i), y(v), 3, 0, Math.PI * 2); ctx.fill(); });
  },

  // ================= backup =================
  exportData() {
    const blob = new Blob([Store.export()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mindgym-backup-${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    UI.toast("Backup downloaded.", { kind: "good" });
  },

  importData() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          Store.import(reader.result);
          UI.toast("Data imported successfully.", { kind: "good" });
          App.rerenderActive();
        } catch (e) {
          UI.toast("Import failed: " + e.message, { kind: "bad", duration: 6000 });
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }
};

document.addEventListener("DOMContentLoaded", () => App.init());
