# Mind Gym — Architecture

A zero-dependency, offline-first web app. No framework, no build step, no server
component: seven plain JavaScript files loaded by one HTML page, with all state
in `localStorage`. This document explains how the pieces fit together.

## Module map and load order

Scripts are loaded in dependency order by `index.html`:

```
data.js       static seed content (decks, pools, missions)     — no dependencies
store.js      persistence + date helpers (todayStr, addDays)   — no dependencies
srs.js        spaced-repetition scheduling                     — uses Store
trainers.js   drills + DOM helpers (el) + timer registry       — uses Store
coach.js      tips, composer, insights, milestones, curation   — uses Store, TRAINERS
intake.js     capture inbox, Gemini generate, why-keep UI      — uses Store, Coach, el
knowledge.js  decks / review flow / Feynman studio UI          — uses Store, SRS, el
app.js        shell: navigation, views, session state machine  — uses everything above
```

Everything is attached to a handful of globals (`Store`, `SRS`, `Coach`,
`Intake`, `Knowledge`, `App`, `TRAINERS`, plus helpers `el`, `todayStr`,
`addDays`, `shuffle`, `dTimeout`, `dInterval`, `clearAllTimers`). There are no
modules or imports by design — the app must run from a `file://` URL or any
static host.

## Data model

One localStorage key: `mindgym_v1`. The full schema is defined in
`Store.defaultState()` (store.js) — that function is the authoritative schema
documentation. Summary:

| Field            | What it holds |
|------------------|---------------|
| `cards`          | flashcards with SM-2 state: `{id, deck, front, back, ef, interval, reps, lapses, due, created, intro}` — `intro` is the date the card was first graded (null = still queued behind new-card pacing) |
| `concepts`       | Feynman concepts: `{id, title, due, interval, history:[{date, text}]}` |
| `sessions`       | per-day record: `{completed, parts:{review,dayrecall,intake?,comprehension?,memory?,focus?}, drills?, frozen?}` — streak completes when `review` + `dayrecall` are both marked |
| `drills`         | per-trainer run history: `{trainerId: [{date, ts, score, meta}]}` |
| `reviewLog`      | daily aggregate review counts (for totals) |
| `reviewOutcomes` | every individual grade `{date, deck, grade}` (for retention stats; capped at 20k entries) |
| `profile`        | `onboarded`, `baseline` scores, `assessments[]`, `settings.{sessionLength, newPerDay, geminiKey, geminiModel, remindEnabled, remindAt, remindLastFired, weeklyGoal}` |
| `milestones`     | earned achievements `[{id, date}]` |
| `missions`       | daily real-life missions `{"YYYY-MM-DD": {idx, done}}` (texts live in data.js MISSIONS) |
| `inbox`          | unprocessed captures `[{id, text, created}]` |
| `captureStats`   | `{captured, processed, discarded}` |
| `dayRecalls`     | nightly episodic recall `[{date, text}]` |
| `comprehensionLog` | connection/elaboration/curation acts |
| `curationLog`    | importance judgments `[{date, action, text, reason, rating}]` |
| `freezes`        | streak insurance `{available, earnedFor}` |
| `metricLog`      | daily cognitive snapshots |
| `lastBackup`     | date of last export, drives backup-nudge insights |

### Content pipeline & curation

Captures land in `inbox` (quick) or become draft cards via paste+Gemini /
manual templates. **Nothing enters spaced review until the user approves it.**
Gemini is instructed to quote the source; the UI shows the quote and requires
checkbox approval. Before save, `Intake.renderWhyKeep` shows a criteria-based
`Coach.importanceHint` and a rotating "why keep this?" prompt. Discarding logs
to `curationLog` and increments `captureStats.discarded`.

`Coach` also runs keep/discard practice scenarios (`renderCurationPractice`)
from Capture and as a rotating comprehension act. Honest product claim: this
trains *metacognitive curation habits* (noticing signal vs noise); it does not
raise IQ.

**Dates are local-time strings** (`"YYYY-MM-DD"` via `todayStr()`), never UTC —
this avoids "due tomorrow" bugs around midnight. Comparisons are plain string
comparisons, which work because the format is lexicographically ordered.

**Migrations:** `Store.migrate()` fills in missing top-level and profile fields
on every load. To add a field to the schema: add it to `defaultState()` — done.
Never rename or repurpose existing fields; add new ones.

## Scheduling (srs.js)

SM-2 variant with Anki-style grades (0=Again, 1=Hard, 2=Good, 3=Easy):

- New card: Good → 1 day, Easy → 3 days. Second review: 3/6/8 days.
- Mature card: interval × 1.2 (Hard) / × ef (Good) / × ef·1.4 (Easy).
- `ef` (ease factor) starts at 2.5, drifts −0.15 on Hard, +0.1 on Easy,
  −0.2 on Again, clamped to [1.3, 3.0].
- Again resets `reps`, increments `lapses`, and re-queues the card today
  (the review UI pushes failed cards to the end of the current queue).

Concepts use a coarser ladder in `SRS.gradeConcept`: shaky → 2 days,
okay → ×1.5, solid → ×2.2.

**New-card pacing:** `Store.dueCards()` returns all *introduced* cards whose due
date has arrived, plus at most `settings.newPerDay` never-introduced cards,
picked round-robin across decks so material interleaves. A card becomes
introduced (`card.intro = today`) the first time it's graded
(`Store.markIntroduced` in the review flow). This prevents the day-one wall of
150+ seeded cards.

## The trainer contract (trainers.js)

Each drill is an object in the `TRAINERS` array:

```js
{ id, name, tag, tagClass, desc, lowerIsBetter, unit, run(container, onDone) }
```

`run()` owns the whole lifecycle: renders instructions, runs the drill,
computes a score, and calls `onDone(score, meta, summaryHtml)` **exactly once**.
Conventions:

- All timers must use `dTimeout` / `dInterval` (registered in `ActiveTimers`)
  so `clearAllTimers()` can cancel a drill when the user navigates away.
- Adaptive drills persist their difficulty by writing `meta.nextLevel` and
  reading it back via `Store.lastDrill(id).meta.nextLevel` on the next run.
- `MEMORY_TRAINERS` and `FOCUS_TRAINERS` at the bottom of the file define which
  category each drill belongs to for session composition.

## Personalization (coach.js)

- **Skill normalization:** `Coach.skillRatio(trainerId)` maps every trainer's
  recent average (last 3 runs) onto a common scale where 1.0 ≈ "solid",
  using the `SKILL_TARGETS` table (and factoring in N-back level). This is what
  makes drills comparable.
- **Session composer:** `Coach.composeSession(length)` returns a plan
  `{reviewCap, drills:[{id, category, reason}], feynman}`. Selection: untried
  drills first, then lowest skill ratio, with a variety cooldown that avoids
  repeating the previous session's pick unless it's clearly the weakest
  (the 1.4× threshold in `pickDrill`).
- **Insights:** `Coach.insights()` is a prioritized list of rules evaluated
  against Store data (assessment due → streak risk → backlog → retention →
  weakest skill → plateau → time-of-day). Pure function of state; safe to call
  on every dashboard render.
- **Milestones:** declarative list in `Coach.MILESTONES`, each with a `test()`
  against current state. `checkMilestones()` persists and returns newly earned
  ones; callers show them as banners.
- **Assessments:** `Coach.runAssessment()` runs all seven trainers back-to-back.
  The first completed assessment is stored permanently as `profile.baseline`;
  later ones append to `profile.assessments`. `Store.assessmentDue()` flags a
  monthly re-run.

## The daily session state machine (app.js → runSession)

```
[intake if inbox] → review → [comprehension] → [drill warm-down(s)] → day recall → finish
```

Each step marks its part via `Store.markSessionPart`. The day's session flips
to `completed` when **review + dayrecall** are both marked (v3 rule). Intake,
comprehension, and drills enrich the session but never gate the streak — that
is what makes Minimal (5 min) a legitimate day. Streak = consecutive completed
days (`Store.streak()`), with banked freezes able to bridge short gaps.

Adherence helpers on the dashboard: bedtime Notification reminder, weekly
commitment bar (`Store.weekProgress`), and Add-to-Home-Screen phone cue.

## Rendering model

No framework: views are functions that empty their root element and rebuild it
with `el(tag, attrs, ...children)`. Navigation (`App.show`) cancels drill timers
and re-renders the target view from scratch. State lives only in the Store;
DOM is always disposable. Charts are hand-drawn on `<canvas>` in
`App.drawLineChart` (HiDPI-aware, no dependencies).

## PWA / offline

`manifest.json` + `sw.js` (cache-first service worker, registered only on
http/https). Bump the `CACHE` constant in `sw.js` whenever any shipped file
changes, or clients may keep serving stale assets. Data is per-device;
Export/Import (Knowledge tab) moves it between devices as a JSON file, and
`Store.import` runs `migrate()` so old backups load into newer versions.

## Testing

`tests.html` is a self-contained regression suite (open it via the local
server, or headlessly — see DEVELOPMENT.md). It uses a throwaway localStorage
key workflow: it clears and reseeds state, so **never open tests.html in the
same browser profile where your real data lives without exporting first** —
it wipes the `mindgym_v1` key.
