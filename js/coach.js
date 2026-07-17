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
   * Builds tonight's session plan. v3 structure (in run order):
   *   intake -> spaced review -> comprehension act -> drill warm-down(s) -> day recall
   * The review + day recall pair is the non-negotiable core (and all that
   * "minimal" contains); comprehension is where understanding is built; drills
   * are optional warm-down before the bedtime closer, reflecting limited
   * far-transfer evidence.
   * @param {"quick"|"standard"|"deep"} length  ("quick" = minimal 5-min mode)
   */
  composeSession(length) {
    const plan = { length, drills: [], intake: false, comprehension: false, dayrecall: true };

    if (length === "quick") {
      plan.minutes = 5;
      plan.reviewCap = 10;
    } else if (length === "deep") {
      plan.minutes = 30;
      plan.reviewCap = 25;
      plan.intake = true;
      plan.comprehension = true;
      const mem = this.pickDrill(MEMORY_TRAINERS, "memory");
      const foc = this.pickDrill(FOCUS_TRAINERS, "focus");
      plan.drills.push({ ...mem, category: "memory" }, { ...foc, category: "focus" });
    } else {
      plan.minutes = 20;
      plan.reviewCap = 15;
      plan.intake = true;
      plan.comprehension = true;
      const pick = this.pickDrill([...MEMORY_TRAINERS, ...FOCUS_TRAINERS], "memory");
      plan.drills.push({ ...pick, category: MEMORY_TRAINERS.includes(pick.id) ? "memory" : "focus" });
    }
    return plan;
  },

  /**
   * Chooses tonight's comprehension act — the anti-boredom rotation:
   *   - a due Feynman concept always wins (spacing matters)
   *   - otherwise rotates: connection / elaboration / curation / new concept
   * Falls back gracefully when there isn't enough material yet.
   * @returns {{type: "feynman"|"connection"|"elaboration"|"curation"|"newconcept", ...payload}}
   */
  comprehensionAct() {
    const due = Store.dueConcepts();
    if (due.length) return { type: "feynman", concept: due[0] };

    const mature = Store.state.cards.filter(c => c.reps >= 1);
    const dayIdx = Math.floor(Date.now() / 86400000);
    const rotation = ["connection", "elaboration", "curation", "newconcept"];
    let type = rotation[dayIdx % rotation.length];

    if (type === "curation") return { type: "curation" };

    if (type === "connection") {
      const decks = [...new Set(mature.map(c => c.deck))];
      if (decks.length >= 2) {
        const d1 = decks[Math.floor(Math.random() * decks.length)];
        let d2 = d1;
        while (d2 === d1) d2 = decks[Math.floor(Math.random() * decks.length)];
        const pick = arr => arr[Math.floor(Math.random() * arr.length)];
        return { type: "connection", a: pick(mature.filter(c => c.deck === d1)), b: pick(mature.filter(c => c.deck === d2)) };
      }
      type = "elaboration";
    }
    if (type === "elaboration") {
      if (mature.length) return { type: "elaboration", card: mature[Math.floor(Math.random() * mature.length)] };
      type = "newconcept";
    }
    return { type: "newconcept" };
  },

  // ================= metacognitive curation (what's worth keeping) =================

  /**
   * Criteria for durable knowledge vs disposable detail.
   * Honest framing: these train judgment habits — they do not raise IQ.
   */
  IMPORTANCE_CRITERIA: [
    { id: "sixmonths", label: "Useful in 6 months?",
      keep: "You'll still need this principle, model, or skill later — not just tonight.",
      drop: "It's only useful for a one-off task or a fleeting headline." },
    { id: "principle", label: "Principle or disposable detail?",
      keep: "It's a rule, mental model, or causal 'why' you can reuse elsewhere.",
      drop: "It's a bare number, name, or trivia with no reusable structure." },
    { id: "connects", label: "Connects to what you already know?",
      keep: "It links to a deck, concept, or skill you're already building.",
      drop: "It's an isolated fact with nowhere to hang in your knowledge web." },
    { id: "action", label: "Changes what you'd do or how you'd think?",
      keep: "Knowing it would alter a decision, explanation, or habit.",
      drop: "Knowing it wouldn't change anything you do or how you reason." },
    { id: "teach", label: "Could you teach it to someone else?",
      keep: "It's clear enough that explaining it would deepen your understanding.",
      drop: "It's fuzzy noise — if you can't state it cleanly, don't encode it yet." }
  ],

  WHY_KEEP_PROMPTS: [
    "Why keep this — would it still matter in six months?",
    "Why keep this — is it a reusable principle, or a one-time detail?",
    "Why keep this — what existing knowledge does it connect to?",
    "Why keep this — would it change a decision or how you explain something?",
    "Why keep this — can you state the idea in one clear sentence you'd teach?",
    "Why keep this — what's the cost if you forget it vs. the cost of reviewing it forever?"
  ],

  /** Lightweight practice scenarios: keep vs discard, with a preferred answer + why. */
  CURATION_SCENARIOS: [
    { text: "The Wi‑Fi password at a café you visited once.",
      prefer: "discard", why: "One-time access detail. No six-month value, no principle, no connection to lasting skills." },
    { text: "Why Multi-AZ RDS uses a synchronous standby for failover (not for read scaling).",
      prefer: "keep", why: "Reusable AWS mental model — changes how you'd design for availability vs performance." },
    { text: "A celebrity's birthday from a headline you scrolled past.",
      prefer: "discard", why: "Trivia without a personal project, decision, or knowledge web to attach to." },
    { text: "The difference between encoding (getting it in) and retrieval (getting it out) for memory.",
      prefer: "keep", why: "Core learning principle — useful across every subject you ever study." },
    { text: "Exact street number of a restaurant you might never return to.",
      prefer: "discard", why: "Disposable detail; maps already remember it. Prefer the neighborhood pattern if anything." },
    { text: "Someone said: 'Always ask what would falsify this belief.'",
      prefer: "keep", why: "A reusable thinking habit — changes how you evaluate claims in any domain." },
    { text: "Today's temporary promo code that expires tonight.",
      prefer: "discard", why: "Time-bound noise. Capture it in a notes app for today, not in lifelong spaced review." },
    { text: "How the Suez Canal shortens Europe–Asia shipping vs going around Africa.",
      prefer: "keep", why: "Geographic–economic principle that explains news, trade, and Egyptian history connections." }
  ],

  /** Rotating "why keep this?" prompt shown before saving a card. */
  whyKeepPrompt() {
    const n = (Store.state.curationLog || []).length + Store.state.cards.length;
    return this.WHY_KEEP_PROMPTS[n % this.WHY_KEEP_PROMPTS.length];
  },

  /**
   * Heuristic importance coach for a capture or card draft.
   * Not AI — pattern cues that teach criteria. Returns {level, html}.
   * level: "likely-keep" | "likely-noise" | "think"
   */
  importanceHint(text) {
    const t = (text || "").toLowerCase();
    const len = (text || "").trim().length;
    const principleCue = /\b(why|because|difference|vs\.?|versus|principle|means that|causes|leads to|trade-?off|model|framework|always|never|rule)\b/.test(t);
    const noiseCue = /\b(password|promo|coupon|today only|expires|wifi|wi-fi|phone number|license plate|gossip)\b/.test(t)
      || (len < 25 && !principleCue);
    const connectCue = Store.state.cards.some(c => {
      const words = t.split(/\W+/).filter(w => w.length > 4);
      return words.some(w => c.front.toLowerCase().includes(w) || c.back.toLowerCase().includes(w));
    });

    if (noiseCue && !principleCue) {
      return { level: "likely-noise", html:
        `<b>Coach — likely noise.</b> Ask: will this matter in 6 months? Is it a principle or a disposable detail? ` +
        `One-time passwords, promos, and bare trivia usually belong in a scratch note — not lifelong review. ` +
        `<i>Discarding is a skill too.</i>` };
    }
    if (principleCue || connectCue) {
      return { level: "likely-keep", html:
        `<b>Coach — promising keep.</b> ` +
        (principleCue ? "This looks like a reusable why/how/trade-off — the kind of knowledge that compounds. " : "") +
        (connectCue ? "It also overlaps words with cards you already have — that connection makes retrieval stronger. " : "") +
        `Still ask: would forgetting this change how you think or act?` };
    }
    return { level: "think", html:
      `<b>Coach — pause before encoding.</b> Use the criteria: useful in 6 months? Principle vs detail? Connects to something you already know? ` +
      `If you can't answer "yes" to at least one, let it go. This app trains judgment — it does not make every fact worth remembering.` };
  },

  /** One random curation practice item. */
  curationScenario() {
    return this.CURATION_SCENARIOS[Math.floor(Math.random() * this.CURATION_SCENARIOS.length)];
  },

  /**
   * Renders a keep/discard practice round into `container`, then calls onDone().
   * Used from Capture and from the session comprehension "curation" act.
   */
  renderCurationPractice(container, onDone) {
    const s = this.curationScenario();
    container.innerHTML = "";
    container.append(
      el("p", { class: "drill-instruction" },
        el("b", null, "Importance judgment."),
        " Keep only if it's durable knowledge. Discard is the correct answer often — this trains curation, not hoarding."),
      el("div", { class: "card", style: "text-align:left;max-width:520px;margin:12px auto;" },
        el("p", { style: "color:var(--text);font-weight:600;line-height:1.5;" }, s.text)),
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => judge("keep") }, "Keep — worth reviewing"),
        el("button", { class: "btn", onclick: () => judge("discard") }, "Discard — not worth lifelong review"))
    );
    const judge = (choice) => {
      const ok = choice === s.prefer;
      Store.logCuration("practice", s.text, s.why, ok ? 5 : 2);
      Store.logComprehension("curation", `${choice}: ${s.text}`);
      container.innerHTML = "";
      container.append(
        el("div", { class: `feedback-banner ${ok ? "good" : "info"}`, html:
          ok
            ? `<b>Aligned with the criteria.</b> ${s.why}`
            : `<b>Different call — here's the coach lens.</b> Preferred: <b>${s.prefer}</b>. ${s.why}<br><br>Experts disagree sometimes; the point is practicing the questions, not a perfect score.` }),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary", onclick: () => { if (onDone) onDone(ok); } }, "Continue"),
          el("button", { class: "btn", onclick: () => Coach.renderCurationPractice(container, onDone) }, "Another round"))
      );
      Coach.checkMilestones();
    };
  },

  // ================= insights engine =================

  /**
   * Computes up to `max` prioritized, data-driven observations for the dashboard.
   * Each insight: {kind: "action"|"warn"|"tip"|"praise", text: html string}
   */
  insights(max = 4) {
    const out = [];
    const t = todayStr();
    // NOTE: assessment-due, streak-risk, and backup nudges are NOT insights —
    // they live in the dashboard's single contextual banner slot (App.renderContextBanner)
    // so the same message never appears twice on one screen.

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

    // 7.4 weekly commitment — mid-week accountability (not guilt)
    const week = Store.weekProgress();
    if (week.behind) {
      const left = Math.max(0, week.goal - week.done);
      out.push({ kind: "tip", text:
        `<b>This week's commitment: ${week.done} of ${week.goal} nights.</b> ${left} left — not a lecture, just a clear account of the promise you made to yourself.` });
    }

    // 7.5 inbox pile-up — captures are only valuable once processed
    if (Store.state.inbox.length >= 5) {
      out.push({ kind: "action", text: `<b>${Store.state.inbox.length} captures are waiting in your inbox.</b> Tonight's session will offer them — knowledge you captured but never processed is knowledge you chose to forget.` });
    }

    // 7.6 curation skill — teach durable knowledge criteria; praise deliberate discard
    const curations = Store.state.curationLog || [];
    const discards = curations.filter(c => c.action === "discard").length;
    const practice = curations.filter(c => c.action === "practice").length;
    if (practice < 3 && Store.state.profile.onboarded) {
      out.push({ kind: "tip", text:
        `<b>What's worth keeping?</b> Durable knowledge usually: (1) still useful in 6 months, (2) is a principle/why not trivia, (3) connects to something you already know, or (4) would change how you think or act. Trivia with nowhere to hang is noise — discarding it is skill, not failure. Try a judgment round in Capture.` });
    } else if (discards >= 3 && Store.state.captureStats.processed > 0) {
      const rate = Math.round(100 * discards / Math.max(1, discards + Store.state.captureStats.processed));
      out.push({ kind: "praise", text:
        `<b>You're curating, not hoarding.</b> About ${rate}% of your judged captures were discarded. Exceptional memory is selective — encoding everything dilutes attention. Keep practicing the "why keep this?" question.` });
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

  // ================= session interstitials =================

  INTERSTITIAL_LINES: [
    "nice work", "step banked", "locked in", "good rep", "one deeper",
    "keep the rhythm", "clean step", "that one counts", "onward", "steady hands",
    "brick laid", "quietly compounding"
  ],
  _usedInterstitials: [],

  /** Rotating interstitial label — never repeats within one session. */
  interstitialLine() {
    if (this._usedInterstitials.length >= this.INTERSTITIAL_LINES.length) this._usedInterstitials = [];
    const avail = this.INTERSTITIAL_LINES.filter(l => !this._usedInterstitials.includes(l));
    const pick = avail[Math.floor(Math.random() * avail.length)];
    this._usedInterstitials.push(pick);
    return pick;
  },

  // ================= session-end micro-delight =================

  FINISH_LINES: [
    "You closed the day on purpose. Most people don't.",
    "Tonight you chose retention over scroll. That compounds.",
    "Sleep will finish what you started — the second half of the workout.",
    "Showing up is the mechanism. You showed up.",
    "One processed day beats a week of good intentions.",
    "You don't need to feel productive. You need to have processed.",
    "The streak is a side effect. The practice is the point.",
    "Tomorrow's mind inherits tonight's honesty."
  ],

  /** Rotating reflective line for the session finish screen. */
  finishLine() {
    const n = Object.values(Store.state.sessions).filter(s => s.completed).length;
    return this.FINISH_LINES[n % this.FINISH_LINES.length];
  },

  /** Concrete tomorrow cue: inbox leftover + forecasted review load. */
  tomorrowCue() {
    const tomorrow = (this.forecast()[1] || {}).count || 0;
    const inbox = Store.state.inbox.length;
    const parts = [];
    if (inbox > 0) parts.push(`process ${inbox} inbox item${inbox === 1 ? "" : "s"}`);
    parts.push(`review will be ~${tomorrow} card${tomorrow === 1 ? "" : "s"}`);
    return "Tomorrow: " + parts.join(" / ");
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
    { id: "mission30", name: "Wide Awake", desc: "Complete 30 real-life missions", test: () => Store.missionsCompleted() >= 30 },
    { id: "capture10", name: "Collector", desc: "Capture 10 things from your life", test: () => Store.state.captureStats.captured >= 10 },
    { id: "process25", name: "Curator", desc: "Turn 25 captures into knowledge", test: () => Store.state.captureStats.processed >= 25 },
    { id: "recall7", name: "Chronicler", desc: "7 day-recall entries", test: () => Store.state.dayRecalls.length >= 7 },
    { id: "connect5", name: "Synthesizer", desc: "5 connection/elaboration acts", test: () => Store.state.comprehensionLog.length >= 5 },
    { id: "curate5", name: "Editor", desc: "5 importance judgments (keep/discard/practice)", test: () => Store.curationCount() >= 5 },
    { id: "curate20", name: "Taste Maker", desc: "20 importance judgments", test: () => Store.curationCount() >= 20 },
    { id: "discard5", name: "Selective", desc: "Consciously discard 5 captures", test: () => (Store.state.captureStats.discarded || 0) >= 5 }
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
   * Runs all trainers back-to-back and stores the result as an assessment
   * (the first one becomes the permanent baseline). Renders into `root`.
   * Per-drill scores persist to profile.assessmentDraft as they complete, so
   * closing the tab mid-assessment loses at most the current drill. A same-day
   * draft is resumed; leaving mid-run gets an in-app confirmation, not silence.
   */
  runAssessment(root, onFinish) {
    const order = TRAINERS.slice(); // fixed order: as defined in trainers.js
    const isBaseline = !Store.state.profile.baseline;

    // resume a same-day draft; stale drafts are discarded (scores go stale fast)
    let draft = Store.state.profile.assessmentDraft;
    if (draft && draft.date !== todayStr()) { draft = null; Store.state.profile.assessmentDraft = null; Store.save(); }
    const scores = draft ? { ...draft.scores } : {};
    let idx = order.findIndex(tr => scores[tr.id] === undefined);
    if (idx < 0) idx = order.length;

    const saveDraft = () => {
      Store.state.profile.assessmentDraft = { date: todayStr(), scores: { ...scores } };
      Store.save();
    };

    const intro = () => {
      root.innerHTML = "";
      const doneCount = Object.keys(scores).length;
      root.append(
        el("h1", null, isBaseline ? "Baseline Assessment" : "Monthly Check-in"),
        el("p", { class: "subtitle reading" }, isBaseline
          ? `${order.length} drills, back to back, ~14 minutes. This becomes your permanent baseline — every future improvement is measured against it. Don't warm up, don't retry: we want the honest you.`
          : `${order.length} drills, back to back, ~14 minutes. Results are compared against your baseline and your last check-in.`),
        doneCount ? el("div", { class: "feedback-banner good reading" }, `${doneCount} of ${order.length} drills already done — resuming where you left off.`) : null,
        el("div", { class: "grid" },
          ...order.map((tr, i) => el("div", { class: "card" },
            el("h3", { class: "row" }, scores[tr.id] !== undefined ? UI.icon("check", "sm") : null, `${i + 1} · ${tr.name}`),
            el("p", null, scores[tr.id] !== undefined ? "Done" : tr.desc)))),
        el("div", { class: "btn-row" },
          el("button", { class: "btn primary big", onclick: next }, doneCount ? `Resume (${doneCount} of ${order.length} done)` : "Start assessment"),
          el("button", { class: "btn", onclick: () => onFinish(null) }, "Not now"))
      );
    };

    const quit = () => {
      UI.confirmSheet({
        title: "Leave the assessment?",
        body: `Your ${Object.keys(scores).length} completed drill${Object.keys(scores).length === 1 ? "" : "s"} are saved — you can resume today from the dashboard.`,
        confirmLabel: "Leave — progress saved",
        cancelLabel: "Keep going",
        onConfirm: () => { clearAllTimers(); onFinish(null); }
      });
    };

    const next = () => {
      clearAllTimers();
      if (idx >= order.length) return summary();
      const trainer = order[idx];
      root.innerHTML = "";
      root.append(
        el("div", { class: "session-head" },
          el("div", { class: "session-step-label" }, `Assessment — drill ${idx + 1} of ${order.length}`),
          el("button", { class: "icon-btn", title: "Pause assessment", "aria-label": "Pause assessment", onclick: quit }, UI.icon("pause"))),
        el("div", { id: "arena" })
      );
      const arena = root.querySelector("#arena");
      trainer.run(arena, (score, meta) => {
        clearAllTimers();
        Store.logDrill(trainer.id, score, meta);
        scores[trainer.id] = score;
        saveDraft();
        idx++;
        next();
      });
    };

    const summary = () => {
      const prev = Store.lastAssessment(); // before saving the new one
      const baseline = Store.state.profile.baseline;
      Store.saveAssessment(scores);
      Store.state.profile.assessmentDraft = null; // draft consumed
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
