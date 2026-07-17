/**
 * store.js — Local persistence layer.
 *
 * Single source of truth for all app data, persisted to localStorage under one key.
 * Every mutation goes through a Store method that ends with save(); nothing else
 * writes to localStorage. See ARCHITECTURE.md § Data model for the full schema.
 */
const Store = {
  KEY: "mindgym_v1",
  /** In-memory state object. Populated by load(); never reassigned elsewhere. */
  state: null,

  /**
   * Full schema of the persisted state. New fields MUST also be added to
   * migrate() so existing users' data is upgraded in place.
   */
  defaultState() {
    return {
      cards: [],        // flashcards: {id, deck, front, back, ef, interval, reps, lapses, due, created}
      concepts: [],     // Feynman concepts: {id, title, due, interval, history:[{date, text}]}
      sessions: {},     // per-day session record: {"YYYY-MM-DD": {completed, parts:{review,memory,focus,feynman}, drills:{memory:id, focus:id}}}
      drills: {},       // per-trainer run history: {trainerId: [{date, ts, score, meta}]}
      reviewLog: [],    // daily card-review counts: [{date, count}]
      reviewOutcomes: [],// individual grades for retention stats: [{date, deck, grade}]
      profile: {        // personalization data
        onboarded: false,      // finished the welcome flow
        baseline: null,        // first assessment scores: {trainerId: score}
        baselineDate: null,
        assessments: [],       // all assessments incl. baseline: [{date, scores:{trainerId: score}}]
        assessmentDraft: null, // partial assessment progress: {date, scores:{trainerId: score}}
        settings: {
          sessionLength: "standard",
          newPerDay: 20,
          geminiKey: null,
          geminiModel: "gemini-2.0-flash",
          remindEnabled: false,
          remindAt: "22:00",
          remindLastFired: null,
          weeklyGoal: 5,
          trainerIntroSeen: {},  // {trainerId: true} — collapse instructions on repeat runs
          captureCoachSeen: 0    // times the capture criteria banner was shown (collapses after 3)
        }
      },
      suspendedDecks: [], // deck names removed from scheduling (cards kept)
      recentMilestone: null, // {names: [..], date} — 24h hero chip
      milestones: [],   // earned achievements: [{id, date}]
      missions: {},     // real-life presence missions: {"YYYY-MM-DD": {idx, done}}
      inbox: [],        // captured-but-unprocessed thoughts/snippets: [{id, text, created}]
      captureStats: { captured: 0, processed: 0, discarded: 0 },
      dayRecalls: [],   // end-of-day episodic recall entries: [{date, text}]
      comprehensionLog: [], // connection/elaboration/feynman/curation acts: [{date, type, text}]
      curationLog: [],  // importance judgments: [{date, action, text, reason, rating}]
      freezes: { available: 0, earnedFor: 0 }, // streak insurance, earned 1 per 7 sessions (bank max 3)
      metricLog: [],    // daily cognitive-metric snapshots: [{date, avgInterval, retention30, medianLatency}]
      lastBackup: null, // date of last export (for backup nudges)
      seeded: false,
      nextId: 1
    };
  },

  /** Loads state from localStorage, creating or migrating it as needed. */
  load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      this.state = raw ? JSON.parse(raw) : this.defaultState();
    } catch (e) {
      this.state = this.defaultState();
    }
    this.migrate();
    if (!this.state.seeded) this.seed();
    this.applyStreakFreezes();
    return this.state;
  },

  /**
   * Upgrades a state object saved by an older version of the app by filling in
   * any missing top-level fields. Never deletes or rewrites existing user data.
   */
  migrate() {
    const def = this.defaultState();
    for (const key of Object.keys(def)) {
      if (this.state[key] === undefined) this.state[key] = def[key];
    }
    // nested profile fields
    for (const key of Object.keys(def.profile)) {
      if (this.state.profile[key] === undefined) this.state.profile[key] = def.profile[key];
    }
    if (this.state.profile.settings.sessionLength === undefined) {
      this.state.profile.settings.sessionLength = "standard";
    }
    if (this.state.profile.settings.newPerDay === undefined) {
      this.state.profile.settings.newPerDay = 20;
    }
    if (this.state.profile.settings.geminiModel === undefined) {
      this.state.profile.settings.geminiModel = "gemini-2.0-flash";
    }
    if (this.state.profile.settings.remindEnabled === undefined) {
      this.state.profile.settings.remindEnabled = false;
    }
    if (this.state.profile.settings.remindAt === undefined) {
      this.state.profile.settings.remindAt = "22:00";
    }
    if (this.state.profile.settings.remindLastFired === undefined) {
      this.state.profile.settings.remindLastFired = null;
    }
    if (this.state.profile.settings.weeklyGoal === undefined) {
      this.state.profile.settings.weeklyGoal = 5;
    }
    if (this.state.profile.settings.trainerIntroSeen === undefined) {
      this.state.profile.settings.trainerIntroSeen = {};
    }
    if (this.state.profile.settings.captureCoachSeen === undefined) {
      this.state.profile.settings.captureCoachSeen = 0;
    }
    if (this.state.profile.assessmentDraft === undefined) {
      this.state.profile.assessmentDraft = null;
    }
    if (!Array.isArray(this.state.suspendedDecks)) this.state.suspendedDecks = [];
    if (this.state.captureStats.discarded === undefined) {
      this.state.captureStats.discarded = 0;
    }
    if (!Array.isArray(this.state.curationLog)) this.state.curationLog = [];
    // v2.1: card.intro marks when a card first entered rotation (new-card pacing).
    // Cards that were already reviewed before this field existed count as introduced.
    for (const c of this.state.cards) {
      if (c.intro === undefined) c.intro = (c.reps > 0 || c.lapses > 0) ? c.created : null;
    }
    this.save();
  },

  save() {
    localStorage.setItem(this.KEY, JSON.stringify(this.state));
  },

  /** Monotonic id generator shared by cards and concepts. */
  uid() { return this.state.nextId++; },

  /** One-time load of the starter decks from data.js. */
  seed() {
    const today = todayStr();
    for (const [deck, cards] of Object.entries(SEED_DECKS)) {
      for (const [front, back] of cards) {
        this.state.cards.push({
          id: this.uid(), deck, front, back,
          ef: 2.5, interval: 0, reps: 0, lapses: 0,
          due: today, created: today
        });
      }
    }
    this.state.seeded = true;
    this.save();
  },

  // ================= flashcards =================

  addCard(deck, front, back) {
    const c = { id: this.uid(), deck, front, back, ef: 2.5, interval: 0, reps: 0, lapses: 0, due: todayStr(), created: todayStr(), intro: null };
    this.state.cards.push(c);
    this.save();
    return c;
  },

  updateCard(id, deck, front, back) {
    const c = this.state.cards.find(x => x.id === id);
    if (c) { c.deck = deck; c.front = front; c.back = back; this.save(); }
    return c;
  },

  deleteCard(id) {
    this.state.cards = this.state.cards.filter(c => c.id !== id);
    this.save();
  },

  /** Re-inserts previously removed card objects (undo for deletes). */
  restoreCards(cards) {
    this.state.cards.push(...cards);
    this.save();
  },

  /** Removes the most recent review outcome (undo-grade support). */
  popReviewOutcome() {
    this.state.reviewOutcomes.pop();
    this.save();
  },

  // ================= deck management =================

  isDeckSuspended(name) { return this.state.suspendedDecks.includes(name); },

  suspendDeck(name) {
    if (!this.isDeckSuspended(name)) { this.state.suspendedDecks.push(name); this.save(); }
  },

  resumeDeck(name) {
    this.state.suspendedDecks = this.state.suspendedDecks.filter(d => d !== name);
    this.save();
  },

  renameDeck(oldName, newName) {
    for (const c of this.state.cards) if (c.deck === oldName) c.deck = newName;
    const i = this.state.suspendedDecks.indexOf(oldName);
    if (i >= 0) this.state.suspendedDecks[i] = newName;
    this.save();
  },

  /** Deletes a whole deck; returns the removed cards so the caller can offer undo. */
  deleteDeck(name) {
    const removed = this.state.cards.filter(c => c.deck === name);
    this.state.cards = this.state.cards.filter(c => c.deck !== name);
    this.state.suspendedDecks = this.state.suspendedDecks.filter(d => d !== name);
    this.save();
    return removed;
  },

  /** Per-deck composition for the 3-segment bar: {newC, learning, mature}. */
  deckComposition(name) {
    let newC = 0, learning = 0, mature = 0;
    for (const c of this.state.cards) {
      if (c.deck !== name) continue;
      if (!c.intro || c.reps === 0) newC++;
      else if (c.interval >= 21) mature++;
      else learning++;
    }
    return { newC, learning, mature };
  },

  /** Marks a card as introduced (first time it's ever graded). Feeds the daily new-card quota. */
  markIntroduced(card) {
    if (!card.intro) { card.intro = todayStr(); this.save(); }
  },

  /** How many brand-new cards entered rotation today. */
  newIntroducedToday() {
    const t = todayStr();
    return this.state.cards.filter(c => c.intro === t).length;
  },

  /**
   * Cards due for review, with NEW-CARD PACING: all introduced cards whose due
   * date has arrived, plus at most `newPerDay` never-seen cards per day.
   * This prevents the day-one wall of 150+ seeded cards and spreads new
   * material at a rate long-term memory can actually absorb.
   */
  dueCards() {
    const t = todayStr();
    const susp = this.state.suspendedDecks;
    const reviews = this.state.cards.filter(c => c.intro && c.due <= t && !susp.includes(c.deck));
    const allowance = Math.max(0, (this.state.profile.settings.newPerDay || 20) - this.newIntroducedToday());
    // round-robin across decks so new material is interleaved, not one deck at a time
    const byDeck = {};
    for (const c of this.state.cards) {
      if (c.intro || susp.includes(c.deck)) continue;
      (byDeck[c.deck] = byDeck[c.deck] || []).push(c);
    }
    const queues = Object.values(byDeck);
    const fresh = [];
    let qi = 0;
    while (fresh.length < allowance && queues.some(q => q.length)) {
      const q = queues[qi % queues.length];
      if (q.length) fresh.push(q.shift());
      qi++;
    }
    return reviews.concat(fresh);
  },

  /** Never-introduced cards waiting in the queue (for "N waiting" labels). */
  backlogCount() {
    const susp = this.state.suspendedDecks;
    return this.state.cards.filter(c => !c.intro && !susp.includes(c.deck)).length;
  },

  /** Deck summaries: [{name, total, due, suspended}] — `due` respects new-card pacing. */
  decks() {
    const map = {};
    for (const c of this.state.cards) {
      if (!map[c.deck]) map[c.deck] = { name: c.deck, total: 0, due: 0, suspended: this.isDeckSuspended(c.deck) };
      map[c.deck].total++;
    }
    for (const c of this.dueCards()) {
      if (map[c.deck]) map[c.deck].due++;
    }
    return Object.values(map);
  },

  /** Increments today's review counter (aggregate, for stats). */
  logReviews(count) {
    const today = todayStr();
    const entry = this.state.reviewLog.find(r => r.date === today);
    if (entry) entry.count += count; else this.state.reviewLog.push({ date: today, count });
    this.save();
  },

  /**
   * Records a single review grade for retention statistics.
   * @param {string} deck  deck name
   * @param {number} grade 0=Again 1=Hard 2=Good 3=Easy
   * @param {number} [ms]  recall latency: question shown -> answer revealed
   */
  logReviewOutcome(deck, grade, ms) {
    this.state.reviewOutcomes.push({ date: todayStr(), deck, grade, ms: ms != null ? Math.round(ms) : null });
    // keep the log bounded (~1 year of heavy use)
    if (this.state.reviewOutcomes.length > 20000) this.state.reviewOutcomes.splice(0, 5000);
    this.save();
  },

  // ================= Feynman concepts =================

  addConcept(title, text) {
    const c = { id: this.uid(), title, due: addDays(todayStr(), 2), interval: 2, history: [{ date: todayStr(), text }] };
    this.state.concepts.push(c);
    this.save();
    return c;
  },

  deleteConcept(id) {
    this.state.concepts = this.state.concepts.filter(c => c.id !== id);
    this.save();
  },

  dueConcepts() {
    const t = todayStr();
    return this.state.concepts.filter(c => c.due <= t);
  },

  // ================= drills =================

  /**
   * Appends a trainer run. `ts` (epoch ms) enables time-of-day insights.
   */
  logDrill(trainerId, score, meta) {
    if (!this.state.drills[trainerId]) this.state.drills[trainerId] = [];
    this.state.drills[trainerId].push({ date: todayStr(), ts: Date.now(), score, meta: meta || {} });
    this.save();
  },

  bestDrill(trainerId) {
    const runs = this.state.drills[trainerId] || [];
    return runs.length ? Math.max(...runs.map(r => r.score)) : null;
  },

  lastDrill(trainerId) {
    const runs = this.state.drills[trainerId] || [];
    return runs.length ? runs[runs.length - 1] : null;
  },

  /** Average score of the most recent `n` runs, or null if never run. */
  recentAvg(trainerId, n) {
    const runs = this.state.drills[trainerId] || [];
    if (!runs.length) return null;
    const slice = runs.slice(-n);
    return slice.reduce((a, r) => a + r.score, 0) / slice.length;
  },

  // ================= sessions & streak =================

  /**
   * Marks a daily-session part complete. A day counts as COMPLETED once the
   * non-negotiable core is done: spaced review + day recall. Comprehension,
   * intake, and drills enrich the session but never gate the streak — this is
   * what makes the 5-minute minimal session a legitimate "keep the flame" day.
   */
  markSessionPart(part) {
    const today = todayStr();
    if (!this.state.sessions[today]) this.state.sessions[today] = { completed: false, parts: {} };
    this.state.sessions[today].parts[part] = true;
    const p = this.state.sessions[today].parts;
    if (p.review && p.dayrecall) this.state.sessions[today].completed = true;
    this.save();
  },

  /** Records which drills the session composer picked today (used for variety cooldown). */
  markSessionDrills(picks) {
    const today = todayStr();
    if (!this.state.sessions[today]) this.state.sessions[today] = { completed: false, parts: {} };
    this.state.sessions[today].drills = picks;
    this.save();
  },

  sessionToday() {
    return this.state.sessions[todayStr()] || { completed: false, parts: {} };
  },

  /** Most recent PREVIOUS session that recorded drill picks (for variety cooldown). */
  lastSessionDrills() {
    const dates = Object.keys(this.state.sessions).filter(d => d < todayStr()).sort().reverse();
    for (const d of dates) {
      if (this.state.sessions[d].drills) return this.state.sessions[d].drills;
    }
    return null;
  },

  /** Consecutive completed-session days ending today (or yesterday if today isn't done yet). */
  streak() {
    let n = 0;
    let d = todayStr();
    if (!(this.state.sessions[d] && this.state.sessions[d].completed)) d = addDays(d, -1);
    while (this.state.sessions[d] && this.state.sessions[d].completed) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  },

  /**
   * Sun–Sat week progress toward the optional weekly commitment.
   * @returns {{done:number, goal:number, days:Array, dayIndex:number, behind:boolean, sunday:string}}
   */
  weekProgress() {
    const goal = Math.max(1, Math.min(7, this.state.profile.settings.weeklyGoal || 5));
    const now = new Date();
    const dayIndex = now.getDay(); // 0 = Sunday
    const sunday = addDays(todayStr(), -dayIndex);
    const days = [];
    let done = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(sunday, i);
      const completed = !!(this.state.sessions[d] && this.state.sessions[d].completed);
      if (completed) done++;
      days.push({ date: d, completed, isToday: d === todayStr(), future: d > todayStr() });
    }
    // Mid-week accountability: Wed+ and behind proportional pace toward the goal
    const elapsed = dayIndex + 1;
    const pace = Math.ceil(goal * elapsed / 7);
    const behind = dayIndex >= 3 && done < pace;
    return { done, goal, days, dayIndex, behind, sunday };
  },

  // ================= inbox (capture pipeline) =================

  /** Saves a raw capture (thought, quote, fact) for later processing. */
  addInboxItem(text) {
    const item = { id: this.uid(), text: text.trim(), created: todayStr() };
    this.state.inbox.push(item);
    this.state.captureStats.captured++;
    this.save();
    return item;
  },

  /** Removes an inbox item; `processed=true` means it became a card (vs discarded). */
  resolveInboxItem(id, processed) {
    this.state.inbox = this.state.inbox.filter(i => i.id !== id);
    if (processed) this.state.captureStats.processed++;
    else this.state.captureStats.discarded = (this.state.captureStats.discarded || 0) + 1;
    this.save();
  },

  /**
   * Logs an importance judgment (keep / discard / practice rating).
   * This is the training signal for metacognitive curation — not vanity.
   * @param {"keep"|"discard"|"practice"} action
   * @param {string} text  the material judged
   * @param {string} [reason]  user's or coach's why
   * @param {number} [rating]  1–5 importance (practice mode)
   */
  logCuration(action, text, reason, rating) {
    this.state.curationLog.push({
      date: todayStr(), action, text: String(text).slice(0, 280),
      reason: reason || null, rating: rating != null ? rating : null
    });
    if (this.state.curationLog.length > 2000) this.state.curationLog.splice(0, 500);
    this.save();
  },

  curationCount() { return (this.state.curationLog || []).length; },

  // ================= day recall & comprehension log =================

  /** Saves tonight's episodic recall (one entry per day, overwriting). */
  saveDayRecall(text) {
    const t = todayStr();
    const existing = this.state.dayRecalls.find(r => r.date === t);
    if (existing) existing.text = text; else this.state.dayRecalls.push({ date: t, text });
    this.save();
  },

  logComprehension(type, text) {
    this.state.comprehensionLog.push({ date: todayStr(), type, text });
    this.save();
  },

  // ================= streak insurance & comeback =================

  /**
   * Earns streak freezes: 1 per 7 completed sessions, banked up to 3.
   * Called after each session finishes.
   */
  earnFreezes() {
    const done = Object.values(this.state.sessions).filter(s => s.completed && !s.frozen).length;
    const earned = Math.floor(done / 7);
    if (earned > this.state.freezes.earnedFor) {
      this.state.freezes.available = Math.min(3, this.state.freezes.available + (earned - this.state.freezes.earnedFor));
      this.state.freezes.earnedFor = earned;
      this.save();
    }
  },

  /**
   * Auto-covers a short gap of missed days with banked freezes (run on load).
   * Only bridges the gap if the bank can cover ALL of it — a partial bridge
   * wouldn't save the streak anyway. Gaps > 7 days are comeback territory.
   */
  applyStreakFreezes() {
    const anyCompleted = Object.values(this.state.sessions).some(s => s.completed);
    if (!anyCompleted) return;
    let d = addDays(todayStr(), -1);
    const gaps = [];
    while (!(this.state.sessions[d] && this.state.sessions[d].completed)) {
      gaps.push(d);
      d = addDays(d, -1);
      if (gaps.length > 7) return;
    }
    if (gaps.length > 0 && gaps.length <= this.state.freezes.available) {
      for (const g of gaps) this.state.sessions[g] = { completed: true, frozen: true, parts: {} };
      this.state.freezes.available -= gaps.length;
      this.save();
    }
  },

  /** Overdue introduced cards (due before today) — the comeback-mode trigger. */
  overdueCount() {
    const t = todayStr();
    const susp = this.state.suspendedDecks;
    return this.state.cards.filter(c => c.intro && c.due < t && !susp.includes(c.deck)).length;
  },

  /**
   * Comeback mode: spreads the overdue backlog evenly across the next `days`
   * days instead of presenting a demoralizing wall. Memory cost is minor;
   * abandonment cost is total.
   */
  spreadBacklog(days = 5) {
    const t = todayStr();
    const overdue = this.state.cards.filter(c => c.intro && c.due < t);
    overdue.forEach((c, i) => { c.due = addDays(t, i % days); });
    this.save();
    return overdue.length;
  },

  // ================= cognitive metric snapshots =================

  /**
   * Records one snapshot per day of the honest cognitive metrics:
   * - avgInterval: mean scheduling interval of learning cards — "how long
   *   your knowledge survives without needing a reminder"
   * - retention30: pass rate over the last 30 days of reviews
   * - medianLatency: median seconds from seeing a question to revealing the
   *   answer (recall speed), over the last 50 timed reviews
   */
  snapshotMetrics() {
    const t = todayStr();
    if (this.state.metricLog.some(m => m.date === t)) return;
    const learning = this.state.cards.filter(c => c.reps > 0);
    const avgInterval = learning.length
      ? Math.round(learning.reduce((a, c) => a + c.interval, 0) / learning.length * 10) / 10 : 0;
    const cutoff = addDays(t, -30);
    const recent = this.state.reviewOutcomes.filter(o => o.date >= cutoff);
    const retention30 = recent.length >= 5
      ? Math.round(100 * (1 - recent.filter(o => o.grade === 0).length / recent.length)) : null;
    const timed = this.state.reviewOutcomes.filter(o => o.ms != null).slice(-50).map(o => o.ms).sort((a, b) => a - b);
    const medianLatency = timed.length >= 5 ? Math.round(timed[Math.floor(timed.length / 2)] / 100) / 10 : null;
    this.state.metricLog.push({ date: t, avgInterval, retention30, medianLatency });
    this.save();
  },

  // ================= assessments & milestones =================

  /**
   * Stores a full assessment. The first one ever becomes the permanent baseline.
   * @param {Object} scores {trainerId: score}
   */
  saveAssessment(scores) {
    const entry = { date: todayStr(), scores };
    this.state.profile.assessments.push(entry);
    if (!this.state.profile.baseline) {
      this.state.profile.baseline = scores;
      this.state.profile.baselineDate = todayStr();
    }
    this.save();
    return entry;
  },

  lastAssessment() {
    const a = this.state.profile.assessments;
    return a.length ? a[a.length - 1] : null;
  },

  /** True if a (re-)assessment is due: never done, or 30+ days old. */
  assessmentDue() {
    const last = this.lastAssessment();
    if (!last) return true;
    return addDays(last.date, 30) <= todayStr();
  },

  // ================= presence missions =================

  /** Today's real-life mission: {text, done}. Rotates through MISSIONS daily. */
  missionToday() {
    const t = todayStr();
    if (!this.state.missions[t]) {
      const idx = Math.floor(new Date(t + "T00:00").getTime() / 86400000) % MISSIONS.length;
      this.state.missions[t] = { idx, done: false };
      this.save();
    }
    const m = this.state.missions[t];
    return { text: MISSIONS[m.idx % MISSIONS.length], done: m.done };
  },

  completeMission() {
    this.missionToday(); // ensure today's entry exists
    this.state.missions[todayStr()].done = true;
    this.save();
  },

  missionsCompleted() {
    return Object.values(this.state.missions).filter(m => m.done).length;
  },

  hasMilestone(id) { return this.state.milestones.some(m => m.id === id); },

  earnMilestone(id) {
    if (this.hasMilestone(id)) return false;
    this.state.milestones.push({ id, date: todayStr() });
    this.save();
    return true;
  },

  /** Persists the freshest milestone(s) so the hero chip survives re-renders for 24h. */
  noteRecentMilestone(names) {
    this.state.recentMilestone = { names, date: todayStr() };
    this.save();
  },

  /** Recent milestone if earned today or yesterday, else null. */
  recentMilestoneChip() {
    const rm = this.state.recentMilestone;
    if (!rm) return null;
    if (rm.date === todayStr() || rm.date === addDays(todayStr(), -1)) return rm;
    return null;
  },

  // ================= backup =================

  export() {
    this.state.lastBackup = todayStr();
    this.save();
    return JSON.stringify(this.state, null, 2);
  },

  /** Replaces all state with a backup file's contents. Throws on invalid input. */
  import(json) {
    const parsed = JSON.parse(json);
    if (!parsed.cards || !Array.isArray(parsed.cards)) throw new Error("Not a Mind Gym backup file");
    this.state = parsed;
    this.migrate(); // backups from older versions get upgraded too
    this.save();
  }
};

// ---- date helpers (local-time safe; used across all modules) ----

/** Today as "YYYY-MM-DD" in LOCAL time (never UTC — avoids off-by-one around midnight). */
function todayStr() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

/** Adds n days (may be negative) to a "YYYY-MM-DD" string. */
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
}
