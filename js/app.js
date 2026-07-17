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
    const requested = new URLSearchParams(location.search).get("view");
    App.show(requested && document.getElementById("view-" + requested) ? requested : "dashboard");
    App.refreshSidebar();
    // PWA service worker (https/localhost only; silently skipped on file://)
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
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

    const hero = el("div", { class: "hero" },
      el("h1", null, `${greet}, Kareem`),
      el("p", { class: "subtitle", style: "margin-bottom:0;" },
        sess.completed
          ? "Today's session is done. Your brain is compounding."
          : "Show up. The app handles the rest."),
      el("div", { class: "stat-row" },
        el("div", { class: "stat" }, el("div", { class: "num amber" }, String(streak)), el("div", { class: "lbl" }, "day streak")),
        el("div", { class: "stat" }, el("div", { class: "num blue" }, String(due)), el("div", { class: "lbl" }, "cards due")),
        el("div", { class: "stat" }, el("div", { class: "num green" }, String(dueC)), el("div", { class: "lbl" }, "concepts due")),
      ),
      el("div", { class: "btn-row" },
        sess.completed
          ? el("button", { class: "btn big", onclick: () => App.show("train") }, "Extra training")
          : el("button", { class: "btn primary big", onclick: () => App.show("session") }, "Start today's session"),
        Store.assessmentDue() && Store.state.profile.baseline
          ? el("button", { class: "btn big", onclick: () => App.startAssessment(root) }, "Monthly check-in")
          : null
      )
    );
    root.append(hero);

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

    // today's parts checklist
    const parts = [
      ["review", "Spaced review", `${due} cards waiting`],
      ["memory", "Working-memory drill", "picked for your weakest skill"],
      ["focus", "Focus & presence drill", "picked for your weakest skill"],
      ["feynman", "Feynman explanation", dueC ? `${dueC} concept(s) due` : "write or revisit a concept"]
    ];
    root.append(el("h2", null, "Today's session"));
    const grid = el("div", { class: "grid" });
    parts.forEach(([key, title, sub]) => {
      grid.append(el("div", { class: "card" },
        el("h3", null, (sess.parts[key] ? "✓ " : "") + title),
        el("p", null, sess.parts[key] ? "Done" : sub),
        el("span", { class: `tag ${sess.parts[key] ? "green" : ""}` }, sess.parts[key] ? "complete" : "pending")
      ));
    });
    root.append(grid);
  },

  /** First-run welcome screen: explains the system, then routes into the baseline assessment. */
  renderWelcome(root) {
    root.innerHTML = "";
    root.append(
      el("div", { class: "hero" },
        el("h1", null, "Welcome to Mind Gym"),
        el("p", { class: "subtitle", style: "margin-bottom:0;", html:
          `This app trains four things: <b>retention</b> (spaced-repetition flashcards), <b>working memory</b> (adaptive drills),
           <b>focus & presence</b> (observation drills), and <b>deep understanding</b> (Feynman re-explanations).<br><br>
           One guided session a day. The app picks your exercises based on your data. Your only job is showing up.` })),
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
      el("p", { class: "subtitle" }, "Free practice, any time. The daily session picks these for you automatically — this is for extra reps.")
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

  /** Session lobby: pick a length, see the personalized plan, begin. */
  renderSessionIntro(root) {
    root.innerHTML = "";
    const sess = Store.sessionToday();
    if (sess.completed) {
      root.append(
        el("h1", null, "Daily Session"),
        el("div", { class: "empty-note", html: `<b style="color:var(--green)">✓ Today's session is complete.</b><br>Come back tomorrow — the streak is the product. Want more? Hit the Trainers tab.` })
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
      el("h1", null, "Daily Session"),
      el("p", { class: "subtitle" }, "Composed for you from your data — weakest skills first."),
      el("div", { class: "btn-row", style: "margin-bottom:20px;" },
        lengthBtn("quick", "Quick", 10),
        lengthBtn("standard", "Standard", 20),
        lengthBtn("deep", "Deep", 30))
    );

    const grid = el("div", { class: "grid" });
    grid.append(el("div", { class: "card" },
      el("h3", null, "1 · Spaced review"),
      el("p", null, `${Math.min(due, plan.reviewCap)} of your due cards`),
      el("span", { class: "tag" }, "memory that lasts")));
    plan.drills.forEach((d, i) => {
      const tr = TRAINER_BY_ID[d.id];
      grid.append(el("div", { class: "card" },
        el("h3", null, `${i + 2} · ${tr.name}`),
        el("p", null, `Why: ${d.reason}.`),
        el("span", { class: `tag ${tr.tagClass}` }, tr.tag)));
    });
    grid.append(el("div", { class: "card" },
      el("h3", null, `${plan.drills.length + 2} · Feynman`),
      el("p", null, "Explain a concept from scratch in plain words."),
      el("span", { class: "tag amber" }, "understanding")));
    root.append(grid,
      el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: () => App.runSession(root, plan) }, "Begin")));
  },

  /**
   * The daily-session state machine: review → plan.drills (1–3) → Feynman → finish.
   * Quick sessions have one drill which satisfies both the memory and focus parts.
   */
  runSession(root, plan) {
    const totalSteps = 2 + plan.drills.length; // review + drills + feynman
    let stepIdx = 0;
    Store.markSessionDrills(Object.fromEntries(plan.drills.map(d => [d.category, d.id])));

    const header = (label) => {
      root.innerHTML = "";
      root.append(
        el("div", { class: "session-progress" },
          ...Array.from({ length: totalSteps }, (_, i) => el("div", { class: "seg" + (i < stepIdx ? " done" : "") }))),
        el("div", { class: "session-step-label" }, `Step ${Math.min(stepIdx + 1, totalSteps)} of ${totalSteps} — ${label}`)
      );
      const arena = el("div", { id: "arena" });
      root.append(arena);
      return arena;
    };

    const interstitial = (summaryHtml, nextLabel, next) => {
      const arena = header("nice work");
      arena.append(
        el("div", { style: "font-size:40px;margin-bottom:6px;" }, "✓"),
        el("p", { class: "drill-instruction", html: summaryHtml }),
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: next }, nextLabel))
      );
      App.refreshSidebar();
    };

    // --- step 1: review ---
    const stepReview = () => {
      const arena = header("Spaced review");
      if (Store.dueCards().length === 0) {
        Store.markSessionPart("review");
        stepIdx++;
        return interstitial("No cards were due — your reviews are fully caught up.", nextDrillLabel(0), () => stepDrill(0));
      }
      Knowledge.startReview(arena, null, (count) => {
        Store.markSessionPart("review");
        stepIdx++;
        interstitial(`<b>${count} cards reviewed.</b> Each one just moved deeper into long-term memory.`, nextDrillLabel(0), () => stepDrill(0));
      }, plan.reviewCap);
    };

    const nextDrillLabel = i => i < plan.drills.length ? `Next: ${TRAINER_BY_ID[plan.drills[i].id].name}` : "Next: Feynman";

    // --- steps 2..n: drills from the plan ---
    const stepDrill = (i) => {
      if (i >= plan.drills.length) return stepFeynman();
      const d = plan.drills[i];
      const trainer = TRAINER_BY_ID[d.id];
      const arena = header(trainer.name);
      const tip = Coach.tipFor(trainer.id);
      if (tip) arena.before(el("div", { class: "feedback-banner info", style: "font-weight:500;", html: `<b>Coach:</b> ${tip}` }));
      trainer.run(arena, (score, meta, summaryHtml) => {
        clearAllTimers();
        Store.logDrill(trainer.id, score, meta);
        if (d.solo) { Store.markSessionPart("memory"); Store.markSessionPart("focus"); }
        else if (d.category === "memory") Store.markSessionPart("memory");
        else if (d.category === "focus") Store.markSessionPart("focus");
        stepIdx++;
        interstitial(summaryHtml, nextDrillLabel(i + 1), () => stepDrill(i + 1));
      });
    };

    // --- final step: feynman ---
    const stepFeynman = () => {
      const arena = header("Feynman — explain it");
      const dueC = Store.dueConcepts();
      if (dueC.length > 0) {
        Knowledge.reviewConcept(arena, dueC[0], false, () => {
          Store.markSessionPart("feynman");
          stepIdx++;
          finish();
        });
      } else if (Store.state.concepts.length === 0) {
        arena.append(
          el("p", { class: "drill-instruction", html:
            `You have no concepts yet. Add your first — something from your AWS studying works perfectly (e.g. <i>"Why does a NAT Gateway exist?"</i>), or anything you want to truly understand.` }),
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => { Knowledge.addConceptModal(); } }, "Add a concept"),
            el("button", { class: "btn", onclick: () => { Store.markSessionPart("feynman"); stepIdx++; finish(); } }, "Skip today"))
        );
        const check = dInterval(() => {
          if (Store.state.concepts.length > 0 && !document.querySelector(".modal")) {
            clearInterval(check); ActiveTimers.delete(check);
            Store.markSessionPart("feynman");
            stepIdx++;
            finish();
          }
        }, 600);
      } else {
        arena.append(
          el("p", { class: "drill-instruction", html: `No concepts are due for re-explanation today. You can add a new one, or you're done.` }),
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => { Knowledge.addConceptModal(); Store.markSessionPart("feynman"); } }, "Add a new concept"),
            el("button", { class: "btn", onclick: () => { Store.markSessionPart("feynman"); stepIdx++; finish(); } }, "Finish session"))
        );
      }
    };

    const finish = () => {
      clearAllTimers();
      const fresh = Coach.checkMilestones();
      root.innerHTML = "";
      const streak = Store.streak();
      root.append(
        el("div", { class: "review-card" },
          el("div", { style: "font-size:52px;" }, "🏆"),
          el("div", { class: "front" }, "Session complete"),
          el("p", { class: "drill-instruction", html: `Streak: <b>${streak} day${streak === 1 ? "" : "s"}</b>. Same time tomorrow — consistency is the entire mechanism.` }),
          fresh.length ? el("div", { class: "feedback-banner good", html: `🏅 <b>Milestone unlocked:</b> ${fresh.map(m => `${m.name} — ${m.desc}`).join(" · ")}` }) : null,
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => App.show("stats") }, "See my progress"),
            el("button", { class: "btn", onclick: () => App.show("dashboard") }, "Done"))
        )
      );
      App.refreshSidebar();
    };

    stepReview();
  },

  // ================= STATS =================
  renderStats(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "Progress"),
      el("p", { class: "subtitle" }, "Cognitive improvement, made visible.")
    );

    // headline stats
    const totalReviews = Store.state.reviewLog.reduce((a, r) => a + r.count, 0);
    const totalDrills = Object.values(Store.state.drills).reduce((a, arr) => a + arr.length, 0);
    const daysDone = Object.values(Store.state.sessions).filter(s => s.completed).length;
    root.append(el("div", { class: "stat-row" },
      el("div", { class: "stat" }, el("div", { class: "num amber" }, String(Store.streak())), el("div", { class: "lbl" }, "current streak")),
      el("div", { class: "stat" }, el("div", { class: "num green" }, String(daysDone)), el("div", { class: "lbl" }, "sessions completed")),
      el("div", { class: "stat" }, el("div", { class: "num blue" }, String(totalReviews)), el("div", { class: "lbl" }, "total card reviews")),
      el("div", { class: "stat" }, el("div", { class: "num" }, String(totalDrills)), el("div", { class: "lbl" }, "drills run")),
      el("div", { class: "stat" }, el("div", { class: "num green" }, String(Store.missionsCompleted())), el("div", { class: "lbl" }, "missions done"))
    ));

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
      const done = Store.state.sessions[ds] && Store.state.sessions[ds].completed;
      cal.append(el("div", { class: "day" + (done ? " done" : "") + (ds === todayStr() ? " today" : "") }, String(d.getDate())));
    }
    root.append(cal);

    // ---- per-trainer charts ----
    root.append(el("h2", null, "Trainer trends"));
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
