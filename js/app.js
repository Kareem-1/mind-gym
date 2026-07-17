/**
 * app.js — Application shell.
 *
 * Owns navigation, the five views (dashboard / session / trainers / knowledge /
 * stats), the daily-session state machine, the assessment entry points, chart
 * rendering, and backup import/export. Rendering is plain DOM building via el()
 * (defined in trainers.js); every view renders from scratch on navigation —
 * there is no virtual DOM and no partial update logic to keep consistent.
 */
const App = {
  activeView: "dashboard",

  init() {
    Store.load();
    document.querySelectorAll(".nav-btn").forEach(btn => {
      btn.addEventListener("click", () => App.show(btn.dataset.view));
    });
    // PWA share target: text shared from other apps lands in the inbox
    const params = new URLSearchParams(location.search);
    const shared = [params.get("title"), params.get("text"), params.get("url")].filter(Boolean).join("\n");
    if (shared) {
      Store.addInboxItem(shared);
      history.replaceState(null, "", location.pathname);
      App.show("capture");
    } else {
      const requested = params.get("view");
      App.show(requested && document.getElementById("view-" + requested) ? requested : "dashboard");
    }
    App.refreshSidebar();
    App.initReminders();
    // PWA service worker (https/localhost only; silently skipped on file://)
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  },

  /**
   * Bedtime reminder: Notification API + preference in profile.settings.
   * Checks on load, focus, visibility, and once a minute. Fires at most once
   * per local day when remindEnabled, permission granted, time >= remindAt,
   * and tonight's session is still incomplete.
   */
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

  /** Request notification permission; returns a promise of the permission string. */
  async enableNotifications() {
    if (typeof Notification === "undefined") return "unsupported";
    if (Notification.permission === "granted") return "granted";
    if (Notification.permission === "denied") return "denied";
    try { return await Notification.requestPermission(); }
    catch (e) { return "denied"; }
  },

  /** Switches views. Always cancels running drill timers first. */
  show(view) {
    clearAllTimers();
    App.activeView = view;
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + view));
    App.rerenderActive();
  },

  rerenderActive() {
    const root = document.getElementById("view-" + App.activeView);
    if (App.activeView === "dashboard") App.renderDashboard(root);
    if (App.activeView === "session") App.renderSessionIntro(root);
    if (App.activeView === "capture") Intake.renderCaptureView(root);
    if (App.activeView === "train") App.renderTrainers(root);
    if (App.activeView === "learn") Knowledge.renderLearnView(root);
    if (App.activeView === "stats") App.renderStats(root);
    App.refreshSidebar();
  },

  refreshSidebar() {
    document.getElementById("streak-count").textContent = Store.streak();
  },

  // ---------- modal ----------
  openModal(node) {
    const rootM = document.getElementById("modal-root");
    rootM.innerHTML = "";
    rootM.appendChild(node);
    rootM.addEventListener("click", e => { if (e.target === rootM) App.closeModal(); }, { once: true });
  },
  closeModal() { document.getElementById("modal-root").innerHTML = ""; },

  // ================= DASHBOARD =================
  renderDashboard(root) {
    root.innerHTML = "";

    // first-run onboarding: welcome + baseline
    if (!Store.state.profile.onboarded) return App.renderWelcome(root);

    const due = Store.dueCards().length;
    const dueC = Store.dueConcepts().length;
    const sess = Store.sessionToday();
    const streak = Store.streak();
    const hour = new Date().getHours();
    const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

    // milestone banner (anything newly earned since last check)
    const fresh = Coach.checkMilestones();
    if (fresh.length) {
      root.append(el("div", { class: "feedback-banner good", html:
        `🏅 <b>Milestone unlocked:</b> ${fresh.map(m => `${m.name} — ${m.desc}`).join(" · ")}` }));
    }

    const freezes = Store.state.freezes.available;
    const hero = el("div", { class: "hero" },
      el("h1", null, `${greet}, Kareem`),
      el("p", { class: "subtitle", style: "margin-bottom:0;" },
        sess.completed
          ? "Tonight's session is done. Sleep well — that's when it consolidates."
          : "You're someone who processes their day. Tonight's session is how."),
      el("div", { class: "stat-row" },
        el("div", { class: "stat" }, el("div", { class: "num amber" }, String(streak) + (freezes ? " ❄" + freezes : "")), el("div", { class: "lbl" }, freezes ? `day streak · ${freezes} freeze${freezes > 1 ? "s" : ""} banked` : "day streak")),
        el("div", { class: "stat" }, el("div", { class: "num blue" }, String(due)), el("div", { class: "lbl" }, "cards due")),
        el("div", { class: "stat" }, el("div", { class: "num green" }, String(Store.state.inbox.length)), el("div", { class: "lbl" }, "in capture inbox")),
      ),
      el("div", { class: "btn-row" },
        sess.completed
          ? el("button", { class: "btn big", onclick: () => App.show("train") }, "Extra training")
          : el("button", { class: "btn primary big", onclick: () => App.show("session") }, "Start tonight's session"),
        el("button", { class: "btn big", onclick: () => App.show("capture") }, "Quick capture"),
        Store.assessmentDue() && Store.state.profile.baseline
          ? el("button", { class: "btn big", onclick: () => App.startAssessment(root) }, "Monthly check-in")
          : null
      )
    );
    root.append(hero);

    // comeback mode: a big overdue pile means life happened — spread it, don't fight it
    const overdue = Store.overdueCount();
    if (overdue > 60) {
      const banner = el("div", { class: "feedback-banner info", html:
        `<b>Welcome back.</b> ${overdue} reviews piled up while you were away — that's normal, not failure. One tap spreads them over the next 5 days so tonight stays light. ` });
      banner.append(el("button", { class: "btn small primary", style: "margin-left:8px;", onclick: () => {
        const n = Store.spreadBacklog(5);
        banner.replaceWith(el("div", { class: "feedback-banner good" }, `${n} reviews rescheduled across the week. Tonight is a normal session again.`));
        App.refreshSidebar();
      } }, "Spread my backlog"));
      root.append(banner);
    }

    // coach's notes (insights engine)
    root.append(el("h2", null, "Coach's notes"));
    const kindCls = { action: "info", warn: "bad", tip: "info", praise: "good" };
    for (const ins of Coach.insights()) {
      root.append(el("div", { class: `feedback-banner ${kindCls[ins.kind] || "info"}`, style: "font-weight:500;", html: ins.text }));
    }

    // real-life presence mission
    const mission = Store.missionToday();
    root.append(el("h2", null, "Today's real-life mission"));
    root.append(el("div", { class: "card" },
      el("p", { style: "font-size:15px;color:var(--text);line-height:1.6;" }, mission.text),
      el("div", { class: "btn-row", style: "margin-top:12px;" },
        mission.done
          ? el("span", { class: "tag green" }, "✓ completed — this is where the training becomes real")
          : el("button", { class: "btn small primary", onclick: () => { Store.completeMission(); App.renderDashboard(root); } }, "I did it")),
      el("p", { style: "margin-top:10px;font-size:12px;" },
        `${Store.missionsCompleted()} missions completed. Presence improves through deployed reps — drills sharpen the skill, missions use it.`)));

    // 7-day review forecast
    root.append(el("h2", null, "Review forecast"));
    const fc = Coach.forecast();
    const maxCount = Math.max(...fc.map(d => d.count), 1);
    const fcRow = el("div", { class: "stat-row" });
    for (const d of fc) {
      fcRow.append(el("div", { class: "stat", style: "min-width:86px;text-align:center;" },
        el("div", { class: "num " + (d.count > 30 ? "amber" : "blue"), style: "font-size:19px;" }, String(d.count)),
        el("div", { class: "lbl" }, d.label)));
    }
    root.append(fcRow);

    // tonight's parts checklist (review + day recall are the streak-carrying core)
    const parts = [
      ["review", "Spaced review", `${due} cards waiting`, true],
      ["dayrecall", "Day recall", "replay today before sleep", true],
      ["comprehension", "Comprehension act", "Feynman / connections / elaboration", false],
      ["intake", "Inbox processing", `${Store.state.inbox.length} captures waiting`, false]
    ];
    root.append(el("h2", null, "Tonight's session"));
    const grid = el("div", { class: "grid" });
    parts.forEach(([key, title, sub, core]) => {
      grid.append(el("div", { class: "card" },
        el("h3", null, (sess.parts[key] ? "✓ " : "") + title),
        el("p", null, sess.parts[key] ? "Done" : sub),
        el("span", { class: `tag ${sess.parts[key] ? "green" : core ? "" : "amber"}` }, sess.parts[key] ? "complete" : core ? "core" : "if time allows")
      ));
    });
    root.append(grid);

    // ---- weekly commitment (gentle external pressure) ----
    const week = Store.weekProgress();
    const weekBar = el("div", { class: "week-bar" });
    const labels = ["S", "M", "T", "W", "T", "F", "S"];
    week.days.forEach((d, i) => {
      weekBar.append(el("div", {
        class: "week-cell" + (d.completed ? " done" : "") + (d.isToday ? " today" : "") + (d.future ? " future" : ""),
        title: d.date
      }, labels[i]));
    });
    const goalInput = el("input", { class: "drill-input", type: "number", min: "1", max: "7", value: String(week.goal),
      style: "width:56px;text-align:center;font-size:14px;padding:6px;" });
    goalInput.addEventListener("change", () => {
      const n = Math.max(1, Math.min(7, parseInt(goalInput.value, 10) || 5));
      Store.state.profile.settings.weeklyGoal = n;
      Store.save();
      App.renderDashboard(root);
    });
    root.append(el("h2", null, "This week's commitment"),
      el("div", { class: "card" },
        el("p", { style: "font-size:14.5px;color:var(--text);margin-bottom:10px;" },
          `I commit to ${week.goal} night${week.goal === 1 ? "" : "s"} this week — ${week.done} done.`),
        weekBar,
        week.behind
          ? el("p", { class: "coach-note", style: "margin-top:10px;" },
              "You're behind the pace you set. Not a lecture — just a clear account. The remaining nights are still yours.")
          : el("p", { style: "margin-top:10px;font-size:12.5px;color:var(--text-dim);" },
              "Accountability to yourself, not a streak guilt machine."),
        el("div", { class: "btn-row", style: "margin-top:12px;align-items:center;" },
          el("span", { style: "font-size:13px;color:var(--text-dim);" }, "Nights per week:"),
          goalInput)));

    // ---- bedtime reminder settings ----
    const sett = Store.state.profile.settings;
    const remindToggle = el("input", { type: "checkbox" });
    remindToggle.checked = !!sett.remindEnabled;
    const timeInput = el("input", { class: "drill-input", type: "time", value: sett.remindAt || "22:00",
      style: "width:auto;font-size:14px;padding:6px 10px;" });
    const permLabel = () => {
      if (typeof Notification === "undefined") return "Notifications not supported in this browser.";
      if (Notification.permission === "granted") return "Permission granted — reminder will fire once per day if the session isn't done.";
      if (Notification.permission === "denied") return "Permission denied in browser settings — enable notifications for this site to use reminders.";
      return "Permission not granted yet — enable below.";
    };
    const permNote = el("p", { style: "font-size:12.5px;color:var(--text-dim);margin-top:8px;" }, permLabel());
    const saveRemind = () => {
      Store.state.profile.settings.remindEnabled = !!remindToggle.checked;
      Store.state.profile.settings.remindAt = timeInput.value || "22:00";
      Store.save();
      App.checkBedtimeReminder();
    };
    remindToggle.addEventListener("change", saveRemind);
    timeInput.addEventListener("change", saveRemind);
    root.append(el("h2", null, "Bedtime reminder"),
      el("div", { class: "card" },
        el("p", { style: "font-size:13.5px;color:var(--text-dim);margin-bottom:10px;" },
          "Identity cue, not a nag: \"Your day is still unprocessed.\""),
        el("div", { class: "btn-row", style: "align-items:center;flex-wrap:wrap;" },
          el("label", { style: "display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;" },
            remindToggle, "Remind me at"),
          timeInput,
          el("button", { class: "btn small", onclick: async () => {
            const p = await App.enableNotifications();
            if (p === "granted") {
              remindToggle.checked = true;
              saveRemind();
            }
            permNote.textContent = permLabel();
          } }, "Enable notifications")),
        permNote));

    // ---- phone / install cue ----
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const installSteps = isIOS
      ? "Safari → Share → Add to Home Screen. Keep the tab open on the same Wi‑Fi IP until then."
      : isAndroid
        ? "Chrome → menu (⋮) → Install app / Add to Home screen."
        : "On your phone: open this URL on the same Wi‑Fi, then use the browser's Add to Home Screen / Install.";
    root.append(el("h2", null, "Phone cue"),
      el("div", { class: "card" },
        el("h3", null, "Add to Home Screen"),
        el("p", null, installSteps),
        el("p", { style: "margin-top:8px;" },
          "Interim access: same Wi‑Fi as your PC → http://YOUR_LAN_IP:8642 (see README). Permanent URL via GitHub Pages comes after gh auth."),
        el("p", { style: "margin-top:8px;font-size:12.5px;color:var(--text-dim);" },
          "A home-screen icon is the cue that replaces willpower. Export/Import moves data between devices.")));
  },

  /** First-run welcome screen: explains the system, then routes into the baseline assessment. */
  renderWelcome(root) {
    root.innerHTML = "";
    root.append(
      el("div", { class: "hero" },
        el("h1", null, "Welcome to Mind Gym"),
        el("p", { class: "subtitle", style: "margin-bottom:0;", html:
          `This app trains <b>retention</b> (spaced review of what you choose to keep), <b>understanding</b> (explain, connect, elaborate),
           <b>focus & presence</b>, and <b>curation</b> — noticing what's worth keeping vs noise.<br><br>
           Honest limit: it builds judgment and memory habits; it does not magically raise IQ.
           One guided session before sleep. Your only job is showing up.` })),
      el("h2", null, "Step 1: your baseline"),
      el("div", { class: "card" },
        el("p", { html: `Before anything else, run the <b>baseline assessment</b> — every drill once, ~14 minutes.
          It gives the app your starting numbers so sessions are personalized from day one,
          and it's the reference point every future "am I improving?" answer is measured against.<br><br>
          <i>Don't practice first. An honest baseline makes your progress real.</i>` }),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary big", onclick: () => App.startAssessment(root) }, "Run baseline assessment"),
          el("button", { class: "btn", onclick: () => {
            Store.state.profile.onboarded = true; Store.save(); App.renderDashboard(root);
          } }, "Skip for now")))
    );
  },

  /** Entry point for baseline + monthly assessments (renders into the dashboard view). */
  startAssessment(root) {
    Coach.runAssessment(root, () => {
      Store.state.profile.onboarded = true;
      Store.save();
      App.show("dashboard");
    });
  },

  // ================= TRAINERS =================
  renderTrainers(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "Trainers"),
      el("p", { class: "subtitle" }, "Free practice for extra reps. Nightly session puts drills last as a short warm-down — spaced review and day recall are the core. Evidence for far transfer from brain-training drills is limited.")
    );
    const grid = el("div", { class: "grid" });
    for (const t of TRAINERS) {
      const best = Store.bestDrill(t.id);
      const runs = (Store.state.drills[t.id] || []).length;
      const bestLabel = best == null ? "not tried yet" :
        (t.lowerIsBetter ? `best: ${Math.min(...Store.state.drills[t.id].map(r => r.score))} ${t.unit}` : `best: ${best} ${t.unit}`);
      const card = el("div", { class: "card clickable" },
        el("h3", null, t.name),
        el("p", null, t.desc),
        el("div", null,
          el("span", { class: `tag ${t.tagClass}` }, t.tag),
          el("span", { class: "tag green", style: "margin-left:6px;" }, `${bestLabel} · ${runs} runs`))
      );
      card.addEventListener("click", () => App.runTrainer(root, t));
      grid.append(card);
    }
    root.append(grid);
  },

  /**
   * Runs one trainer in free-practice mode, with a coach tip above the arena.
   * `onDoneOverride` is used by the session flow to intercept completion.
   */
  runTrainer(root, trainer, onDoneOverride) {
    clearAllTimers();
    root.innerHTML = "";
    if (!onDoneOverride) root.append(el("button", { class: "btn small", style: "margin-bottom:14px;", onclick: () => App.renderTrainers(root) }, "← All trainers"));
    const tip = Coach.tipFor(trainer.id);
    if (tip) root.append(el("div", { class: "feedback-banner info", style: "font-weight:500;", html: `<b>Coach:</b> ${tip}` }));
    const arena = el("div", { id: "arena" });
    root.append(arena);
    trainer.run(arena, (score, meta, summaryHtml) => {
      clearAllTimers();
      Store.logDrill(trainer.id, score, meta);
      if (onDoneOverride) return onDoneOverride(score, meta, summaryHtml);
      const fresh = Coach.checkMilestones();
      arena.innerHTML = "";
      arena.append(
        el("div", { class: "arena-top" }, el("span", null, trainer.name)),
        el("div", { style: "font-size:44px;margin-bottom:8px;" }, "🏁"),
        el("p", { class: "drill-instruction", html: summaryHtml }),
        fresh.length ? el("div", { class: "feedback-banner good", html: `🏅 <b>Milestone:</b> ${fresh.map(m => m.name).join(" · ")}` }) : null,
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary", onclick: () => App.runTrainer(root, trainer) }, "Go again"),
          el("button", { class: "btn", onclick: () => App.renderTrainers(root) }, "Done"))
      );
      App.refreshSidebar();
    });
  },

  // ================= DAILY SESSION =================

  /** Session lobby: pick a length, see tonight's composed plan, begin. */
  renderSessionIntro(root) {
    root.innerHTML = "";
    const sess = Store.sessionToday();
    if (sess.completed) {
      root.append(
        el("h1", null, "Tonight's Session"),
        el("div", { class: "empty-note", html: `<b style="color:var(--green)">✓ Tonight's session is complete.</b><br>Sleep is the second half of the workout — memories consolidate while you're out. Want more anyway? Trainers tab.` })
      );
      return;
    }

    const saved = Store.state.profile.settings.sessionLength || "standard";
    const plan = Coach.composeSession(saved);
    const due = Store.dueCards().length;

    const lengthBtn = (id, label, mins) =>
      el("button", { class: "btn" + (saved === id ? " primary" : ""), onclick: () => {
        Store.state.profile.settings.sessionLength = id;
        Store.save();
        App.renderSessionIntro(root);
      } }, `${label} · ${mins} min`);

    root.append(
      el("h1", null, "Tonight's Session"),
      el("p", { class: "subtitle" }, "Best done as the last thing before sleep — review right before rest measurably improves consolidation. Brutal day? Minimal mode keeps the flame in 5 minutes."),
      el("div", { class: "btn-row", style: "margin-bottom:20px;" },
        lengthBtn("quick", "Minimal", 5),
        lengthBtn("standard", "Standard", 20),
        lengthBtn("deep", "Deep", 30))
    );

    const grid = el("div", { class: "grid" });
    let n = 1;
    if (plan.intake && Store.state.inbox.length) {
      grid.append(el("div", { class: "card" },
        el("h3", null, `${n++} · Process your inbox`),
        el("p", null, `${Store.state.inbox.length} capture(s) from your day, turned into memory`),
        el("span", { class: "tag" }, "your life, kept")));
    }
    grid.append(el("div", { class: "card" },
      el("h3", null, `${n++} · Spaced review`),
      el("p", null, `${Math.min(due, plan.reviewCap)} due cards, timed for the edge of forgetting`),
      el("span", { class: "tag" }, "memory that lasts")));
    if (plan.comprehension) {
      grid.append(el("div", { class: "card" },
        el("h3", null, `${n++} · Comprehension act`),
        el("p", null, "Rotates nightly: re-explain, connect ideas, elaborate, or practice what's worth keeping."),
        el("span", { class: "tag amber" }, "understanding")));
    }
    plan.drills.forEach(d => {
      const tr = TRAINER_BY_ID[d.id];
      grid.append(el("div", { class: "card" },
        el("h3", null, `${n++} · ${tr.name} (warm-down)`),
        el("p", null, `Why: ${d.reason}.`),
        el("span", { class: `tag ${tr.tagClass}` }, tr.tag)));
    });
    grid.append(el("div", { class: "card" },
      el("h3", null, `${n++} · Day recall`),
      el("p", null, "Replay today — what you learned, noticed, heard. The bedtime closer."),
      el("span", { class: "tag green" }, "presence")));
    root.append(grid,
      el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: () => App.runSession(root, plan) }, "Begin")));
  },

  /**
   * The nightly session state machine (v3). Steps are composed from the plan:
   *   [intake] -> review -> [comprehension] -> [drills] -> day recall -> finish
   * Review + day recall carry the streak; everything else enriches.
   */
  runSession(root, plan) {
    const steps = [];
    if (plan.intake && Store.state.inbox.length) steps.push({ kind: "intake", label: "Process your inbox" });
    steps.push({ kind: "review", label: "Spaced review" });
    if (plan.comprehension) steps.push({ kind: "comprehension", label: "Comprehension act" });
    for (const d of plan.drills) steps.push({ kind: "drill", drill: d, label: TRAINER_BY_ID[d.id].name + " (warm-down)" });
    steps.push({ kind: "dayrecall", label: "Day recall" });

    let stepIdx = 0;
    if (plan.drills.length) Store.markSessionDrills(Object.fromEntries(plan.drills.map(d => [d.category, d.id])));

    const header = (label) => {
      clearAllTimers();
      root.innerHTML = "";
      root.append(
        el("div", { class: "session-progress" },
          ...steps.map((_, i) => el("div", { class: "seg" + (i < stepIdx ? " done" : "") }))),
        el("div", { class: "session-step-label" }, `Step ${Math.min(stepIdx + 1, steps.length)} of ${steps.length} — ${label}`)
      );
      const arena = el("div", { id: "arena" });
      root.append(arena);
      return arena;
    };

    const next = () => {
      stepIdx++;
      if (stepIdx >= steps.length) return finish();
      render(steps[stepIdx]);
    };

    const interstitial = (summaryHtml) => {
      const upcoming = steps[stepIdx + 1];
      const arena = header("nice work");
      arena.append(
        el("div", { style: "font-size:40px;margin-bottom:6px;" }, "✓"),
        el("p", { class: "drill-instruction", html: summaryHtml }),
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: next }, upcoming ? `Next: ${upcoming.label}` : "Finish"))
      );
      App.refreshSidebar();
    };

    const render = (step) => {
      if (step.kind === "intake") return stepIntake();
      if (step.kind === "review") return stepReview();
      if (step.kind === "comprehension") return stepComprehension();
      if (step.kind === "drill") return stepDrill(step.drill);
      if (step.kind === "dayrecall") return stepDayRecall();
    };

    // --- intake: turn today's captures into knowledge ---
    const stepIntake = () => {
      const arena = header("Process your inbox");
      const renderList = () => {
        arena.innerHTML = "";
        const items = Store.state.inbox.slice(0, 3);
        if (!items.length) {
          Store.markSessionPart("intake");
          return interstitial("<b>Inbox clear.</b> Everything you captured today is either knowledge now or consciously let go.");
        }
        arena.append(
          el("div", { class: "feedback-banner info", style: "font-weight:500;margin-bottom:12px;", html:
            `<b>Curate before you encode.</b> Useful in 6 months? Principle vs trivia? Connects to something you know? Discarding noise is skill.` }),
          el("p", { class: "drill-instruction", style: "margin-bottom:14px;" },
          el("b", null, `${Store.state.inbox.length} capture(s) from your day. `),
          "Turn each into a question, or let it go — both are decisions, only one is forgetting."));
        for (const item of items) arena.append(Intake.inboxRow(item, renderList));
        arena.append(el("div", { class: "btn-row" },
          el("button", { class: "btn", onclick: () => { Store.markSessionPart("intake"); interstitial("Inbox parked — the rest waits for you in the Capture tab."); } }, "Continue to review →")));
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

    // --- comprehension: rotating act ---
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
        const cardBox = c => el("div", { class: "card", style: "text-align:left;max-width:520px;" },
          el("p", { style: "font-size:12px;color:var(--accent2);font-weight:700;" }, c.deck),
          el("p", { style: "font-weight:600;color:var(--text);" }, c.front),
          el("p", { style: "font-size:13px;" }, c.back));
        const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:90px;", placeholder: "What genuinely connects these two? A shared principle, a contrast, a causal link, an analogy…" });
        arena.append(
          el("p", { class: "drill-instruction" }, el("b", null, "Connection challenge."), " Two ideas from different corners of your knowledge. Find a real link — forcing connections is how knowledge becomes a web instead of a pile."),
          cardBox(act.a), cardBox(act.b), input,
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: () => {
            if (input.value.trim().length < 10) { input.focus(); return; }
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
          el("div", { class: "card", style: "text-align:left;max-width:520px;" },
            el("p", { style: "font-weight:600;color:var(--text);" }, c.front),
            el("p", { style: "font-size:13px;" }, c.back)),
          input,
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: () => {
            if (input.value.trim().length < 10) { input.focus(); return; }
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
          interstitial("<b>Judgment practiced.</b> Noticing what's worth keeping is a metacognitive skill — this trains the habit, not a magical IQ boost.");
        });
        return;
      }

      // newconcept
      arena.append(
        el("p", { class: "drill-instruction", html:
          `Tonight's act: <b>start a new concept</b> — something from your reading, your AWS course, or your day that you want to truly understand, explained in your own plain words.` }),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary", onclick: () => Knowledge.addConceptModal() }, "Add a concept"),
          el("button", { class: "btn", onclick: () => { Store.markSessionPart("comprehension"); interstitial("Skipped tonight — the rotation brings a different act tomorrow."); } }, "Skip tonight")));
      const check = dInterval(() => {
        if (!document.querySelector(".modal") && Store.state.concepts.some(c => c.history[0] && c.history[0].date === todayStr())) {
          clearInterval(check); ActiveTimers.delete(check);
          Store.markSessionPart("comprehension");
          interstitial("<b>Concept started.</b> It'll resurface in two days for your first re-explanation.");
        }
      }, 600);
    };

    // --- drill warm-down ---
    const stepDrill = (d) => {
      const trainer = TRAINER_BY_ID[d.id];
      const arena = header(trainer.name);
      const tip = Coach.tipFor(trainer.id);
      if (tip) arena.before(el("div", { class: "feedback-banner info", style: "font-weight:500;", html: `<b>Coach:</b> ${tip}` }));
      trainer.run(arena, (score, meta, summaryHtml) => {
        clearAllTimers();
        Store.logDrill(trainer.id, score, meta);
        Store.markSessionPart(d.category);
        interstitial(summaryHtml);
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
          `<b>Replay today.</b> Three specific moments — something you learned, something you noticed, something someone said. Specifics, not summaries ("Omar said the deploy broke at 3pm", not "work stuff").<br><br>This trains episodic memory directly, and doing it nightly changes what you notice during the day — you start living like someone who will be asked about it.` }),
        input,
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: () => {
          if (input.value.trim().length < 10) { input.focus(); return; }
          Store.saveDayRecall(input.value.trim());
          Store.markSessionPart("dayrecall");
          Coach.checkMilestones();
          next();
        } }, "Saved — end session")));
      input.focus();
    };

    const finish = () => {
      clearAllTimers();
      Store.earnFreezes();
      Store.snapshotMetrics();
      const fresh = Coach.checkMilestones();
      root.innerHTML = "";
      const streak = Store.streak();
      const week = Store.weekProgress();
      root.append(
        el("div", { class: "review-card" },
          el("div", { style: "font-size:52px;" }, "🌙"),
          el("div", { class: "front" }, "Session complete — now sleep"),
          el("p", { class: "finish-line" }, Coach.finishLine()),
          el("p", { class: "tomorrow-cue" }, Coach.tomorrowCue()),
          el("p", { class: "drill-instruction", html:
            `Streak: <b>${streak} day${streak === 1 ? "" : "s"}</b>` +
            `${Store.state.freezes.available ? ` · ${Store.state.freezes.available} freeze${Store.state.freezes.available > 1 ? "s" : ""} banked` : ""}` +
            ` · week ${week.done}/${week.goal}. Sleep consolidates what you just reviewed — that's the second half of tonight's work.` }),
          fresh.length ? el("div", { class: "feedback-banner good", html: `🏅 <b>Milestone unlocked:</b> ${fresh.map(m => `${m.name} — ${m.desc}`).join(" · ")}` }) : null,
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => App.show("stats") }, "See my progress"),
            el("button", { class: "btn", onclick: () => App.show("dashboard") }, "Done"))
        )
      );
      App.refreshSidebar();
    };

    render(steps[0]);
  },

  // ================= STATS =================
  /**
   * Two deliberately separated sections:
   *   "Cognitive change" — metrics that plausibly track real improvement
   *     (retention, interval growth, recall latency, baseline deltas)
   *   "Consistency" — adherence machinery (streaks, calendar, milestones),
   *     valuable for behavior, but never presented as cognitive progress.
   */
  renderStats(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "Progress"),
      el("p", { class: "subtitle" }, "Two different questions, kept honest: is your mind changing, and are you showing up?")
    );

    // ============ COGNITIVE CHANGE ============
    root.append(el("h2", { style: "color:var(--accent);" }, "Cognitive change"));

    // metric trend charts from daily snapshots
    const ml = Store.state.metricLog;
    const metricChart = (title, values, note) => {
      const clean = values.filter(v => v != null);
      if (clean.length < 2) return null;
      const box = el("div", { class: "chart-card" }, el("h3", null, title));
      const canvas = el("canvas");
      box.append(canvas, el("p", { style: "font-size:11.5px;color:var(--text-dim);margin-top:6px;" }, note));
      requestAnimationFrame(() => App.drawLineChart(canvas, clean, false));
      return box;
    };
    const charts = [
      metricChart("Knowledge survival (avg days between reviews)", ml.map(m => m.avgInterval),
        "The intervals your cards sustain without being forgotten. Growth here = knowledge lasting longer. This is the single most honest memory metric in the app."),
      metricChart("Retention rate, trailing 30 days (%)", ml.map(m => m.retention30),
        "Share of reviews you pass. 85–95% is the sweet spot — higher means the scheduler could push you harder, lower means grade honestly and let cards repeat."),
      metricChart("Recall speed (median seconds to answer)", ml.map(m => m.medianLatency),
        "How fast answers surface. Falling latency at stable retention = strengthening recall. Caveat: also varies with tiredness and time of day.")
    ].filter(Boolean);
    if (charts.length) charts.forEach(c => root.append(c));
    else root.append(el("div", { class: "empty-note" }, "Trend charts appear after a few completed sessions — each session records one daily snapshot of retention, interval growth, and recall speed."));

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
      root.append(el("p", { class: "subtitle", style: "margin-top:10px;" },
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
          el("p", { html: `<b style="color:var(--text)">${ret}%</b> retention over ${d.total} reviews` }),
          el("span", { class: `tag ${ret >= 85 ? "green" : ret >= 75 ? "amber" : ""}` }, ret >= 85 ? "healthy" : ret >= 75 ? "watch" : "needs work")));
      }
      root.append(grid);
    }

    // ============ CONSISTENCY ============
    root.append(el("h2", { style: "color:var(--amber);" }, "Consistency"),
      el("p", { class: "subtitle" }, "Adherence machinery — it keeps you coming back, but showing up is the input, not the improvement. The section above measures the improvement."));
    const totalReviews = Store.state.reviewLog.reduce((a, r) => a + r.count, 0);
    const totalDrills = Object.values(Store.state.drills).reduce((a, arr) => a + arr.length, 0);
    const daysDone = Object.values(Store.state.sessions).filter(s => s.completed).length;
    root.append(el("div", { class: "stat-row" },
      el("div", { class: "stat" }, el("div", { class: "num amber" }, String(Store.streak())), el("div", { class: "lbl" }, "current streak")),
      el("div", { class: "stat" }, el("div", { class: "num blue" }, String(Store.state.freezes.available)), el("div", { class: "lbl" }, "freezes banked")),
      el("div", { class: "stat" }, el("div", { class: "num green" }, String(daysDone)), el("div", { class: "lbl" }, "sessions completed")),
      el("div", { class: "stat" }, el("div", { class: "num amber" }, `${Store.weekProgress().done}/${Store.weekProgress().goal}`), el("div", { class: "lbl" }, "this week")),
      el("div", { class: "stat" }, el("div", { class: "num blue" }, String(totalReviews)), el("div", { class: "lbl" }, "card reviews")),
      el("div", { class: "stat" }, el("div", { class: "num" }, String(totalDrills)), el("div", { class: "lbl" }, "drills run")),
      el("div", { class: "stat" }, el("div", { class: "num green" }, String(Store.missionsCompleted())), el("div", { class: "lbl" }, "missions done")),
      el("div", { class: "stat" }, el("div", { class: "num" }, String(Store.state.captureStats.processed)), el("div", { class: "lbl" }, "captures processed")),
      el("div", { class: "stat" }, el("div", { class: "num amber" }, String(Store.curationCount())), el("div", { class: "lbl" }, "importance judgments")),
      el("div", { class: "stat" }, el("div", { class: "num" }, String(Store.state.captureStats.discarded || 0)), el("div", { class: "lbl" }, "conscious discards"))
    ));

    // ---- milestones ----
    root.append(el("h2", null, `Milestones (${Store.state.milestones.length}/${Coach.MILESTONES.length})`));
    const mGrid = el("div", { class: "grid" });
    for (const m of Coach.MILESTONES) {
      const earned = Store.state.milestones.find(x => x.id === m.id);
      mGrid.append(el("div", { class: "card", style: earned ? "" : "opacity:.45;" },
        el("h3", null, (earned ? "🏅 " : "🔒 ") + m.name),
        el("p", null, m.desc + (earned ? ` — earned ${earned.date}` : ""))));
    }
    root.append(mGrid);

    // ---- calendar (last 4 weeks) ----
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
    for (const t of TRAINERS) {
      const runs = Store.state.drills[t.id] || [];
      if (runs.length < 2) continue;
      anyChart = true;
      const cardBox = el("div", { class: "chart-card" }, el("h3", null, `${t.name} (${t.unit}${t.lowerIsBetter ? " — lower is better" : ""})`));
      const canvas = el("canvas");
      cardBox.append(canvas);
      root.append(cardBox);
      requestAnimationFrame(() => App.drawLineChart(canvas, runs.map(r => r.score), t.lowerIsBetter));
    }
    if (!anyChart) {
      root.append(el("div", { class: "empty-note" }, "Charts appear once a trainer has 2+ runs. Do a couple of sessions and watch the lines move."));
    }
  },

  /** Minimal dependency-free line chart on a canvas (HiDPI aware). */
  drawLineChart(canvas, data, lowerIsBetter) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const pad = 28;
    const min = Math.min(...data), max = Math.max(...data);
    const range = max - min || 1;
    const x = i => pad + (w - pad * 2) * (data.length === 1 ? 0.5 : i / (data.length - 1));
    const y = v => h - pad - (h - pad * 2) * ((v - min) / range);

    ctx.strokeStyle = "#2d3644"; ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = pad + (h - pad * 2) * g / 3;
      ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(w - pad, gy); ctx.stroke();
    }
    ctx.fillStyle = "#8b98a9"; ctx.font = "11px Segoe UI";
    ctx.fillText(String(max), 4, y(max) + 4);
    ctx.fillText(String(min), 4, y(min) + 4);

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#4f8ef7"); grad.addColorStop(1, "#9d6ff7");
    ctx.strokeStyle = grad; ctx.lineWidth = 2.5; ctx.lineJoin = "round";
    ctx.beginPath();
    data.forEach((v, i) => i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v)));
    ctx.stroke();
    ctx.fillStyle = "#e6edf3";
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
          alert("Data imported successfully.");
          App.rerenderActive();
        } catch (e) {
          alert("Import failed: " + e.message);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }
};

document.addEventListener("DOMContentLoaded", () => App.init());
