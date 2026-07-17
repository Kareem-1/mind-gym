/**
 * srs.js — Spaced-repetition scheduling (SM-2 variant, Anki-style grades).
 *
 * Cards carry {ef, interval, reps, lapses, due}. Grades: 0=Again 1=Hard 2=Good
 * 3=Easy. "Again" resets reps and makes the card due today; otherwise the
 * interval grows by the ease factor (ef), which itself drifts up/down with Easy/
 * Hard answers. Concepts use a simpler 3-grade ladder (gradeConcept).
 * Full walkthrough with the interval table: ARCHITECTURE.md § Scheduling.
 */

const SRS = {
  grade(card, grade) {
    if (grade === 0) {
      card.reps = 0;
      card.lapses++;
      card.interval = 0;              // due again today
      card.ef = Math.max(1.3, card.ef - 0.2);
    } else {
      if (card.reps === 0) {
        card.interval = grade === 1 ? 1 : grade === 2 ? 1 : 3;
      } else if (card.reps === 1) {
        card.interval = grade === 1 ? 3 : grade === 2 ? 6 : 8;
      } else {
        const mult = grade === 1 ? 1.2 : grade === 2 ? card.ef : card.ef * 1.4;
        card.interval = Math.max(card.interval + 1, Math.round(card.interval * mult));
      }
      card.reps++;
      if (grade === 1) card.ef = Math.max(1.3, card.ef - 0.15);
      if (grade === 3) card.ef = Math.min(3.0, card.ef + 0.1);
    }
    card.due = addDays(todayStr(), card.interval);
    Store.save();
  },

  // interval preview labels for grade buttons
  preview(card) {
    const fmt = n => n === 0 ? "today" : n === 1 ? "1 day" : n < 30 ? n + " days" : Math.round(n / 30 * 10) / 10 + " mo";
    const sim = g => {
      const c = { ...card };
      if (g === 0) return "today";
      if (c.reps === 0) return fmt(g === 3 ? 3 : 1);
      if (c.reps === 1) return fmt(g === 1 ? 3 : g === 2 ? 6 : 8);
      const mult = g === 1 ? 1.2 : g === 2 ? c.ef : c.ef * 1.4;
      return fmt(Math.max(c.interval + 1, Math.round(c.interval * mult)));
    };
    return { again: "today", hard: sim(1), good: sim(2), easy: sim(3) };
  },

  // Concept scheduling (Feynman): grade 0 = shaky, 1 = okay, 2 = solid
  gradeConcept(concept, grade) {
    if (grade === 0) concept.interval = 2;
    else if (grade === 1) concept.interval = Math.max(3, Math.round(concept.interval * 1.5));
    else concept.interval = Math.max(5, Math.round(concept.interval * 2.2));
    concept.due = addDays(todayStr(), concept.interval);
    Store.save();
  }
};
