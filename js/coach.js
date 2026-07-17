/**
 * coach.js — The personalization brain.
 *
 * Four responsibilities:
 *   1. Technique tips shown before drills (Coach.tipFor)
 *   2. The session composer — picks each day's drills based on your weakest
 *      skills, with a variety cooldown (Coach.composeSession)
 *   3. The insights engine — data-driven observations and suggestions for the
 *      dashboard (Coach.insights)
 *   4. Milestones and the baseline/monthly assessment flow
 *
 * Skill normalization: every trainer's raw score is converted to a "skill ratio"
 * where 1.0 ≈ a solid performance (see SKILL_TARGETS). This lets the composer
 * and insights compare across completely different drills.
 */

/** Technique tips per trainer, rotated by number of runs. */
const COACH_TIPS = {
  digitspan: [
    "Chunk the digits: hear '4 7 1 9 2 6' as '471 – 926', like a phone number. Chunks of 3 beat single digits every time.",
    "Say the digits in your head with rhythm — your auditory loop holds rhythmic groups far better than flat sequences.",
    "Don't rehearse frantically. Read each digit once, calmly, and trust the chunk you built."
  ],
  nback: [
    "Don't try to 'remember the list'. Let the stream flow and feel the match — tension kills performance here.",
    "If you're stuck, focus on ONE channel (say, positions) for a few trials, then re-add the other. Accuracy first, then load.",
    "This drill should always feel slightly too hard. If it feels comfortable, you're about to level up."
  ],
  schulte: [
    "Keep your eyes anchored on the CENTER cell and find numbers with peripheral vision. That's the actual exercise.",
    "Don't dart your eyes — soften your gaze so the whole grid is visible at once. Speed follows calm.",
    "Breathe out slowly while scanning. Tension narrows your visual field; relaxation widens it."
  ],
  wordrecall: [
    "Chain the words into ONE absurd story — the weirder and more vivid, the better. Absurdity is memorable; sensible is forgettable.",
    "Place the words along a route you know (your home, your commute) — the memory-palace technique. Retrieval becomes a walk.",
    "Make each word an image you can SEE, hear, or touch. 'Anchor' isn't a word — it's cold, heavy iron in your hands."
  ],
  names: [
    "Repeat the name immediately and link it to an image: 'Sara the surgeon — sewing'. Sound-alike images work best.",
    "Connect the person's detail to someone you already know with that name. Old memory is glue for new memory.",
    "The #1 reason we forget names: we never encoded them. Give the name 3 full seconds of attention — that alone fixes most of it."
  ],
  echorecall: [
    "Echo each word silently in your own inner voice right after hearing it — that one repetition doubles encoding.",
    "Chain the spoken words into a story just like visual recall. The ear delivers; the imagination stores.",
    "Close your eyes while listening. Removing visual input frees attention for the auditory channel."
  ],
  detailflash: [
    "Scan systematically: left to right, row by row — like reading. Wandering eyes miss whole regions.",
    "Count the items first, THEN absorb identities and positions. A count is fast and anchors everything else.",
    "Afterwards, in real life: when you enter a room, do one deliberate 3-second scan. That's this drill, deployed."
  ]
};

/** Raw score that counts as "solid" per trainer — the 1.0 point of the skill ratio. */
const SKILL_TARGETS = {
  digitspan: 7,     // digits
  nback: 80,        // % accuracy (level factored in separately)
  schulte: 35,      // seconds (lower is better)
  wordrecall: 9,    // words out of 12
  echorecall: 6,    // words out of 8 (heard, not seen)
  names: 80,        // %
  detailflash: 75   // %
};

const Coach = {

  /** Rotating technique tip for a trainer, varying with how often it's been run. */
  tipFor(trainerId) {
    const tips = COACH_TIPS[trainerId] || [];
    if (!tips.length) return null;
    const runs = (Store.state.drills[trainerId] || []).length;
    return tips[runs % tips.length];
  },

  /**
   * Converts a raw score to a cross-trainer comparable ratio (1.0 = solid).
   * Returns null if the trainer has never been run.
   */
  skillRatio(trainerId) {
    const avg = Store.recentAvg(trainerId, 3);
    if (avg == null) return null;
    const target = SKILL_TARGETS[trainerId];
    if (trainerId === "schulte") return target / Math.max(avg, 1); // lower is better
    if (trainerId === "nback") {
      const last = Store.lastDrill("nback");
      const level = (last && last.meta.level) || 2;
      return (avg / target) * (1 + 0.35 * (level - 2)); // credit for higher n
    }
    return avg / target;
  },

  /**
   * Picks the drill the user most needs from a candidate list.
   * Priority: never-tried > weakest skill. A variety cooldown avoids picking
   * the same drill as the previous session unless it's clearly the weakest.
   * @returns {{id: string, reason: string}}
   */
  pickDrill(candidates, category) {
    const scored = candidates.map(id => ({ id, skill: this.skillRatio(id) }));
    const untried = scored.filter(s => s.skill == null);
    if (untried.length) return { id: untried[0].id, reason: "you haven't tried this one yet — establishing your level" };

    scored.sort((a, b) => a.skill - b.skill);
    let pick = scored[0];
    let reason = "your weakest skill in this category right now";

    const last = Store.lastSessionDrills();
    const lastPick = last && last[category];
    if (lastPick === pick.id && scored.length > 1 && scored[1].skill < pick.skill * 1.4) {
      pick = scored[1];
      reason = "rotated in for variety (your weakest is close behind)";
    }
    return { id: pick.id, reason };
  },

  /**
   * Builds today's personalized session plan.
   * @param {"quick"|"standard"|"deep"} length
   * @returns {{length, minutes, reviewCap, drills:[{id, category, reason}], feynman:boolean}}
   */
  composeSession(length) {
    const plan = { length, feynman: true, drills: [] };

    if (length === "quick") {
      plan.minutes = 10;
      plan.reviewCap = 8;
      // one drill only: the weakest across ALL trainers
      const all = this.pickDrill([...MEMORY_TRAINERS, ...FOCUS_TRAINERS], "memory");
      plan.drills.push({ ...all, category: MEMORY_TRAINERS.includes(all.id) ? "memory" : "focus", solo: true });
    } else if (length === "deep") {
      plan.minutes = 30;
      plan.reviewCap = 25;
      const mem = this.pickDrill(MEMORY_TRAINERS, "memory");
      const foc = this.pickDrill(FOCUS_TRAINERS, "focus");
      plan.drills.push({ ...mem, category: "memory" }, { ...foc, category: "focus" });
      // bonus: weakest remaining drill
      const remaining = [...MEMORY_TRAINERS, ...FOCUS_TRAINERS].filter(id => id !== mem.id && id !== foc.id);
      const bonus = this.pickDrill(remaining, "bonus");
      plan.drills.push({ ...bonus, category: "bonus", reason: "deep-session bonus — " + bonus.reason });
    } else {
      plan.minutes = 20;
      plan.reviewCap = 15;
      const mem = this.pickDrill(MEMORY_TRAINERS, "memory");
      const foc = this.pickDrill(FOCUS_TRAINERS, "focus");
      plan.drills.push({ ...mem, category: "memory" }, { ...foc, category: "focus" });
    }
    return plan;
  },

  // ================= insights engine =================

  /**
   * Computes up to `max` prioritized, data-driven observations for the dashboard.
   * Each insight: {kind: "action"|"warn"|"tip"|"praise", text: html string}
   */
  insights(max = 4) {
    const out = [];
    const t = todayStr();

    // 1. assessment due
    if (Store.state.profile.onboarded && Store.assessmentDue()) {
      out.push({ kind: "action", text: Store.state.profile.baseline
        ? "<b>Monthly check-in is due.</b> Run an assessment to measure your progress against your baseline objectively."
        : "<b>Your baseline is missing.</b> Run the assessment so the app can personalize your sessions and measure improvement." });
    }

    // 2. streak risk (evening, session unfinished)
    const streak = Store.streak();
    if (new Date().getHours() >= 19 && !Store.sessionToday().completed && streak >= 2) {
      out.push({ kind: "warn", text: `<b>Your ${streak}-day streak is on the line.</b> Even a quick 10-minute session tonight keeps it alive.` });
    }

    // 3. review backlog
    const due = Store.dueCards().length;
    if (due > 40) {
      out.push({ kind: "warn", text: `<b>${due} cards are stacked up.</b> Don't binge them — clear 15–20 per sitting, a couple of times today. Backlogs melt faster than you think.` });
    }

    // 4. deck retention (last 30 days, decks with enough data)
    const cutoff = addDays(t, -30);
    const byDeck = {};
    for (const o of Store.state.reviewOutcomes) {
      if (o.date < cutoff) continue;
      if (!byDeck[o.deck]) byDeck[o.deck] = { total: 0, again: 0 };
      byDeck[o.deck].total++;
      if (o.grade === 0) byDeck[o.deck].again++;
    }
    let worst = null, best = null;
    for (const [deck, d] of Object.entries(byDeck)) {
      if (d.total < 20) continue;
      const ret = Math.round(100 * (1 - d.again / d.total));
      if (!worst || ret < worst.ret) worst = { deck, ret };
      if (!best || ret > best.ret) best = { deck, ret };
    }
    if (worst && worst.ret < 80) {
      out.push({ kind: "tip", text: `<b>${worst.deck} retention is ${worst.ret}%.</b> That's below target — when a card lapses, don't just re-read it: say the answer out loud and invent a hook before grading.` });
    } else if (best && best.ret >= 90) {
      out.push({ kind: "praise", text: `<b>${best.deck} retention is ${best.ret}%.</b> That knowledge is consolidating — exactly what the schedule is designed to do.` });
    }

    // 5. weakest skill
    const rated = [...MEMORY_TRAINERS, ...FOCUS_TRAINERS]
      .map(id => ({ id, skill: this.skillRatio(id) }))
      .filter(s => s.skill != null && (Store.state.drills[s.id] || []).length >= 2)
      .sort((a, b) => a.skill - b.skill);
    if (rated.length >= 2) {
      const w = TRAINER_BY_ID[rated[0].id];
      out.push({ kind: "tip", text: `<b>${w.name} is your weakest area right now.</b> Today's session will target it. Tip: ${this.tipFor(w.id)}` });
    }

    // 6. plateau detection (5+ runs, last 5 didn't beat the earlier best)
    for (const trainer of TRAINERS) {
      const runs = Store.state.drills[trainer.id] || [];
      if (runs.length < 6) continue;
      const recent = runs.slice(-5).map(r => r.score);
      const earlier = runs.slice(0, -5).map(r => r.score);
      const better = trainer.lowerIsBetter
        ? Math.min(...recent) >= Math.min(...earlier)
        : Math.max(...recent) <= Math.max(...earlier);
      if (better) {
        out.push({ kind: "tip", text: `<b>${trainer.name} has plateaued</b> over your last 5 runs. Plateaus break with technique, not effort: ${this.tipFor(trainer.id)}` });
        break; // one plateau note is enough
      }
    }

    // 7. time-of-day pattern (needs timestamped runs on both sides)
    const stamped = [];
    for (const [id, runs] of Object.entries(Store.state.drills)) {
      for (const r of runs) {
        if (!r.ts || SKILL_TARGETS[id] == null) continue;
        let ratio = id === "schulte" ? SKILL_TARGETS[id] / Math.max(r.score, 1) : r.score / SKILL_TARGETS[id];
        stamped.push({ hour: new Date(r.ts).getHours(), ratio });
      }
    }
    const am = stamped.filter(s => s.hour < 12), pm = stamped.filter(s => s.hour >= 17);
    if (am.length >= 8 && pm.length >= 8) {
      const avg = a => a.reduce((x, y) => x + y.ratio, 0) / a.length;
      const amAvg = avg(am), pmAvg = avg(pm);
      if (amAvg > pmAvg * 1.15) out.push({ kind: "tip", text: `<b>You perform ~${Math.round(100 * (amAvg / pmAvg - 1))}% better in the morning.</b> Consider anchoring your session before the day starts.` });
      else if (pmAvg > amAvg * 1.15) out.push({ kind: "tip", text: `<b>You perform ~${Math.round(100 * (pmAvg / amAvg - 1))}% better in the evening.</b> Your current rhythm suits you — protect that slot.` });
    }

    // 8. backup nudge (data lives only in this browser — losing it must stay impossible)
    const totalReviews = Store.state.reviewLog.reduce((a, r) => a + r.count, 0);
    const lastBk = Store.state.lastBackup;
    if (totalReviews > 50 && (!lastBk || addDays(lastBk, 14) <= t)) {
      out.push({ kind: "action", text: `<b>Time for a backup.</b> Your data lives only in this browser — export it from the Knowledge tab (takes 5 seconds, ${lastBk ? "last backup " + lastBk : "you've never backed up"}).` });
    }

    // 9. default encouragement
    if (!out.length) {
      out.push({ kind: "praise", text: "<b>All systems steady.</b> Nothing needs fixing — just show up today. Consistency is the entire mechanism." });
    }
    return out.slice(0, max);
  },

  /**
   * Review load for the next 7 days: [{date, label, count}] (today = index 0).
   * Future days = scheduled reviews + the expected trickle of new cards
   * (respecting the newPerDay pacing and the remaining backlog).
   */
  forecast() {
    const days = [];
    const newPerDay = Store.state.profile.settings.newPerDay || 20;
    let backlog = Math.max(0, Store.backlogCount() - Math.max(0, newPerDay - Store.newIntroducedToday()));
    for (let i = 0; i < 7; i++) {
      const d = addDays(todayStr(), i);
      let count;
      if (i === 0) count = Store.dueCards().length;
      else {
        const expectedNew = Math.min(newPerDay, backlog);
        backlog -= expectedNew;
        count = Store.state.cards.filter(c => c.intro && c.due === d).length + expectedNew;
      }
      const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(d + "T00:00").toLocaleDateString(undefined, { weekday: "short" });
      days.push({ date: d, label, count });
    }
    return days;
  },

  // ================= milestones =================

  /**
   * All achievable milestones. `test` runs against current Store state.
   * Adding a new milestone = adding one entry here; persistence is automatic.
   */
  MILESTONES: [
    { id: "baseline", name: "Know Thyself", desc: "Complete your baseline assessment", test: () => !!Store.state.profile.baseline },
    { id: "streak3", name: "Ignition", desc: "3-day streak", test: () => Store.streak() >= 3 },
    { id: "streak7", name: "One Full Week", desc: "7-day streak", test: () => Store.streak() >= 7 },
    { id: "streak14", name: "Habit Formed", desc: "14-day streak", test: () => Store.streak() >= 14 },
    { id: "streak30", name: "Iron Mind", desc: "30-day streak", test: () => Store.streak() >= 30 },
    { id: "streak60", name: "Unstoppable", desc: "60-day streak", test: () => Store.streak() >= 60 },
    { id: "sessions10", name: "Regular", desc: "10 completed sessions", test: () => Object.values(Store.state.sessions).filter(s => s.completed).length >= 10 },
    { id: "sessions30", name: "Devoted", desc: "30 completed sessions", test: () => Object.values(Store.state.sessions).filter(s => s.completed).length >= 30 },
    { id: "reviews100", name: "Century", desc: "100 card reviews", test: () => Store.state.reviewLog.reduce((a, r) => a + r.count, 0) >= 100 },
    { id: "reviews500", name: "Librarian", desc: "500 card reviews", test: () => Store.state.reviewLog.reduce((a, r) => a + r.count, 0) >= 500 },
    { id: "reviews2000", name: "Archivist", desc: "2,000 card reviews", test: () => Store.state.reviewLog.reduce((a, r) => a + r.count, 0) >= 2000 },
    { id: "span6", name: "Six Digits", desc: "Digit span of 6", test: () => (Store.bestDrill("digitspan") || 0) >= 6 },
    { id: "span7", name: "Above Average", desc: "Digit span of 7", test: () => (Store.bestDrill("digitspan") || 0) >= 7 },
    { id: "span8", name: "Elite Span", desc: "Digit span of 8", test: () => (Store.bestDrill("digitspan") || 0) >= 8 },
    { id: "span10", name: "Memory Machine", desc: "Digit span of 10", test: () => (Store.bestDrill("digitspan") || 0) >= 10 },
    { id: "nback3", name: "Threefold", desc: "Reach 3-back", test: () => (Store.state.drills.nback || []).some(r => (r.meta.level || 0) >= 3) },
    { id: "nback4", name: "Juggler", desc: "Reach 4-back", test: () => (Store.state.drills.nback || []).some(r => (r.meta.level || 0) >= 4) },
    { id: "schulte40", name: "Sharp Eyes", desc: "Focus grid under 40s", test: () => { const r = Store.state.drills.schulte || []; return r.some(x => x.score < 40); } },
    { id: "schulte30", name: "Hawk", desc: "Focus grid under 30s", test: () => { const r = Store.state.drills.schulte || []; return r.some(x => x.score < 30); } },
    { id: "schulte25", name: "Laser", desc: "Focus grid under 25s", test: () => { const r = Store.state.drills.schulte || []; return r.some(x => x.score < 25); } },
    { id: "recall10", name: "Storyteller", desc: "Recall 10+ words", test: () => (Store.bestDrill("wordrecall") || 0) >= 10 },
    { id: "echo6", name: "All Ears", desc: "Catch 6+ spoken words", test: () => (Store.bestDrill("echorecall") || 0) >= 6 },
    { id: "echo8", name: "Perfect Pitch", desc: "Catch all 8 spoken words", test: () => (Store.bestDrill("echorecall") || 0) >= 8 },
    { id: "concept1", name: "Feynman's Apprentice", desc: "First concept explained", test: () => Store.state.concepts.length >= 1 },
    { id: "concept5", name: "Deep Thinker", desc: "5 concepts in rotation", test: () => Store.state.concepts.length >= 5 },
    { id: "mission1", name: "Field Agent", desc: "Complete your first real-life mission", test: () => Store.missionsCompleted() >= 1 },
    { id: "mission7", name: "Present & Accounted For", desc: "Complete 7 real-life missions", test: () => Store.missionsCompleted() >= 7 },
    { id: "mission30", name: "Wide Awake", desc: "Complete 30 real-life missions", test: () => Store.missionsCompleted() >= 30 }
  ],

  /**
   * Evaluates all milestone tests and persists newly earned ones.
   * @returns {Array} definitions of milestones earned by this call (for banners)
   */
  checkMilestones() {
    const fresh = [];
    for (const m of this.MILESTONES) {
      if (!Store.hasMilestone(m.id) && m.test()) {
        Store.earnMilestone(m.id);
        fresh.push(m);
      }
    }
    return fresh;
  },

  // ================= assessment flow =================

  /**
   * Runs all six trainers back-to-back and stores the result as an assessment
   * (the first one becomes the permanent baseline). Renders into `root`.
   */
  runAssessment(root, onFinish) {
    const order = TRAINERS.slice(); // fixed order: as defined in trainers.js
    const scores = {};
    let idx = 0;
    const isBaseline = !Store.state.profile.baseline;

    const intro = () => {
      root.innerHTML = "";
      root.append(
        el("h1", null, isBaseline ? "Baseline Assessment" : "Monthly Check-in"),
        el("p", { class: "subtitle" }, isBaseline
          ? `${order.length} drills, back to back, ~14 minutes. This becomes your permanent baseline — every future improvement is measured against it. Don't warm up, don't retry: we want the honest you.`
          : `${order.length} drills, back to back, ~14 minutes. Results are compared against your baseline and your last check-in.`),
        el("div", { class: "grid" },
          ...order.map((tr, i) => el("div", { class: "card" },
            el("h3", null, `${i + 1} · ${tr.name}`),
            el("p", null, tr.desc)))),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary big", onclick: next }, "Start assessment"),
          el("button", { class: "btn", onclick: () => onFinish(null) }, "Not now"))
      );
    };

    const next = () => {
      clearAllTimers();
      if (idx >= order.length) return summary();
      const trainer = order[idx];
      root.innerHTML = "";
      root.append(
        el("div", { class: "session-step-label" }, `Assessment — drill ${idx + 1} of ${order.length}`),
        el("div", { id: "arena" })
      );
      const arena = root.querySelector("#arena");
      trainer.run(arena, (score, meta) => {
        clearAllTimers();
        Store.logDrill(trainer.id, score, meta);
        scores[trainer.id] = score;
        idx++;
        next();
      });
    };

    const summary = () => {
      const prev = Store.lastAssessment(); // before saving the new one
      const baseline = Store.state.profile.baseline;
      Store.saveAssessment(scores);
      Store.state.profile.onboarded = true;
      Store.save();
      Coach.checkMilestones();

      root.innerHTML = "";
      root.append(
        el("h1", null, isBaseline ? "Baseline recorded" : "Check-in complete"),
        el("p", { class: "subtitle" }, isBaseline
          ? "This is your starting line. The Progress tab now measures everything against it."
          : "Here's how you moved.")
      );
      const grid = el("div", { class: "grid" });
      for (const tr of order) {
        const now = scores[tr.id];
        const ref = isBaseline ? null : (prev ? prev.scores[tr.id] : baseline && baseline[tr.id]);
        let deltaHtml = "";
        if (ref != null && now != null) {
          const improved = tr.lowerIsBetter ? now < ref : now > ref;
          const same = now === ref;
          const cls = same ? "" : improved ? "green" : "amber";
          const arrow = same ? "→" : improved ? "▲" : "▼";
          deltaHtml = ` <span class="tag ${cls}">${arrow} was ${ref}</span>`;
        }
        grid.append(el("div", { class: "card" },
          el("h3", null, tr.name),
          el("p", { html: `<b style="color:var(--text)">${now}</b> ${tr.unit}${deltaHtml}` })));
      }
      root.append(grid,
        el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: () => onFinish(scores) }, "Done")));
    };

    intro();
  }
};
