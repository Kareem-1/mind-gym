# Mind Gym — Development Guide

How to extend and maintain the app. Read ARCHITECTURE.md first for the big
picture; this file is the "how do I…" cookbook.

## Running locally

```
python -m http.server 8642     # from the mind-gym folder
```

Open http://localhost:8642. Or double-click `Start Mind Gym.bat`.
Plain `file://index.html` also works, minus the service worker.

There is no build step and no dependencies. Edit a file, refresh the browser.
If the service worker serves stale files while developing, either hard-reload
(Ctrl+Shift+R), use DevTools → Application → Service Workers → "Update on
reload", or bump `CACHE` in `sw.js`.

## Running the tests

Open http://localhost:8642/tests.html — results render as PASS/FAIL lines.

Headless (used for CI-style checks):

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu `
  --virtual-time-budget=6000 --dump-dom "http://localhost:8642/tests.html" |
  Select-String "PASS|FAIL|FATAL"
```

**Warning:** the test suite wipes and reseeds the `mindgym_v1` localStorage key.
Export your data first (Knowledge → Backup) if you've been using the app in the
same browser profile, and import it back afterwards.

## How do I…

### Add a flashcard deck

Add an entry to `SEED_DECKS` in `js/data.js`:

```js
"My New Deck": [
  ["Question text?", "Answer text."],
  ...
]
```

Seeding runs **once per install** (guarded by `state.seeded`), so existing
installs won't pick it up automatically. For your own install, either add the
cards through the UI, or in the browser console:

```js
SEED_DECKS["My New Deck"].forEach(([f, b]) => Store.addCard("My New Deck", f, b));
```

### Add a trainer (drill)

1. Append an object to `TRAINERS` in `js/trainers.js` implementing the contract
   (see the file header, or copy `wordrecall` as the simplest template):
   - render everything into `container`, call `onDone(score, meta, summaryHtml)` once
   - use `dTimeout`/`dInterval` for ALL timers, never raw setTimeout
   - set `lowerIsBetter` and `unit` correctly — stats and milestones rely on them
2. Add its id to `MEMORY_TRAINERS` or `FOCUS_TRAINERS` (bottom of trainers.js)
   so the session composer can pick it.
3. Add a "solid score" to `SKILL_TARGETS` in `js/coach.js` (what score ≈ 1.0
   skill) and 2–3 technique tips to `COACH_TIPS`.
4. Optionally add milestones for it in `Coach.MILESTONES`.
5. Add a boot-smoke assertion for it in `tests.html` (the generic trainer loop
   picks it up automatically) and run the suite.

### Add a milestone

Add one entry to `Coach.MILESTONES` in `js/coach.js`:

```js
{ id: "unique_id", name: "Display Name", desc: "What you did",
  test: () => /* boolean, computed from Store.state */ }
```

Persistence, banners, and the stats grid all pick it up automatically.

### Add an insight rule

Add a block to `Coach.insights()` in priority order (earlier = shown first,
list is truncated to `max`). Insights must be pure reads of `Store.state` —
they run on every dashboard render. Shape: `{kind, text}` where `kind` is
`action | warn | tip | praise` (controls banner color).

### Extend curation (importance judgment)

Criteria live in `Coach.IMPORTANCE_CRITERIA` / `WHY_KEEP_PROMPTS` /
`CURATION_SCENARIOS`. Heuristic coaching is `Coach.importanceHint(text)`.
UI entry points: `Intake.renderWhyKeep`, `Intake.inboxRow`, approval list,
`Coach.renderCurationPractice`, and the session comprehension act type
`"curation"`. Log every judgment via `Store.logCuration`. Keep copy honest:
trains judgment habits, does not claim to raise IQ.

### Change the spaced-repetition behavior

All scheduling lives in `js/srs.js` (`grade` for cards, `gradeConcept` for
concepts) and nowhere else. `SRS.preview` must be kept consistent with `grade`
— it simulates the same math to label the grade buttons. The interval table is
documented in ARCHITECTURE.md § Scheduling.

### Add a field to the data model

1. Add it to `Store.defaultState()` with its default value.
2. `Store.migrate()` handles top-level and `profile.*` fields automatically on
   next load. Deeper nesting needs an explicit line in `migrate()`.
3. Never rename or repurpose existing fields — backups in the wild must keep
   importing (`Store.import` runs `migrate()` on imported data).

### Change session composition

`Coach.composeSession(length)` in `js/coach.js` is the only place that decides
review caps and drill counts per length ("quick" / "standard" / "deep"), and
`Coach.pickDrill` is the only place that decides *which* drill. The session
state machine in `app.js` (`App.runSession`) just executes whatever plan it
receives.

## Conventions

- **No dependencies, no build step.** Anything added must run as-is in a
  browser from a static file server.
- **All persistence through Store methods** ending in `save()`. Never touch
  localStorage directly elsewhere.
- **All drill timers through `dTimeout`/`dInterval`** so navigation cancels
  cleanly (`clearAllTimers()` in `App.show`).
- **Dates are local `"YYYY-MM-DD"` strings** from `todayStr()`/`addDays()`.
  Never use `toISOString()` for dates (it's UTC and causes off-by-one bugs).
- **Views re-render from scratch** — don't patch DOM incrementally; rebuild
  the root. State belongs in the Store, not in DOM.
- After any shipped-file change, **bump `CACHE` in `sw.js`**.
- Update `CHANGELOG.md` with every meaningful change.

## Deploying to a phone

Push the folder to a GitHub repository → Settings → Pages → deploy from branch.
The app is 100% static, so it works as-is; the service worker then enables
offline use and "Add to Home Screen" installs it like a native app. Move data
between devices with Export/Import (Knowledge tab).

## File inventory

```
index.html          shell markup, script load order
css/style.css       all styling incl. mobile breakpoint (max-width: 760px)
js/data.js          seed decks + drill content pools
js/store.js         persistence, schema, migrations, date helpers
js/srs.js           SM-2 scheduling for cards and concepts
js/trainers.js      the six drills + el()/timer utilities
js/coach.js         tips, session composer, insights, milestones, assessments
js/knowledge.js     deck UI, review flow, Feynman studio
js/app.js           navigation, views, session state machine, charts, backup
manifest.json       PWA manifest
sw.js               cache-first service worker (bump CACHE on release)
icon.svg            app icon
tests.html          regression suite (wipes local data — export first!)
Start Mind Gym.bat  one-click launcher (server + browser)
```
