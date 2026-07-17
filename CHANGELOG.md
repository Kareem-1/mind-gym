# Changelog

## v2.1 — 2026-07-17

Pacing, listening, and real-world transfer release.

### Added
- **New-card pacing**: at most `newPerDay` (default 20) never-seen cards join
  your reviews each day, interleaved round-robin across decks — no more day-one
  wall of 158 due cards. Cards get an `intro` date on their first grade; the
  review forecast now includes the expected new-card trickle.
- **Echo Recall trainer**: words spoken aloud via speech synthesis, nothing on
  screen — trains learning from what you hear. Visual-flash fallback for
  browsers without speech. Joins the memory category, skill targets, coach
  tips, and two milestones (All Ears, Perfect Pitch).
- **Real-life presence missions**: one rotating daily challenge on the
  dashboard (21 missions), deployed outside the app, with a done-tracker,
  a stats counter, and three milestones (Field Agent, Present & Accounted For,
  Wide Awake).
- **Card editing** (pencil icon in deck lists) and **card search** across all
  decks (Knowledge tab).
- **Backup nudges**: exporting records `lastBackup`; the insights engine
  reminds you every 14 days once you have meaningful data.

### Changed
- `Store.dueCards()` / `Store.decks()` respect the pacing quota; "NEW" label
  shown on first-ever reviews.
- Baseline assessment now covers all seven drills.
- Service worker cache bumped to v3.

## v2 — 2026-07-17

Personalization, guidance, and progress-measurement release.

### Added
- **Baseline assessment + monthly check-ins**: all six drills back-to-back;
  first run becomes the permanent baseline, later runs are compared against it.
- **Personalized session composer**: daily drills are chosen from your weakest
  skills (cross-trainer skill normalization), with a variety cooldown.
  Session lengths: Quick (10 min), Standard (20 min, default), Deep (30 min).
- **Coach layer**: rotating technique tips before every drill (in sessions and
  free practice), first-run welcome/onboarding flow.
- **Insights engine** ("Coach's notes" on the dashboard): assessment reminders,
  streak-risk warnings, review-backlog advice, per-deck retention observations,
  weakest-skill callouts, plateau detection, time-of-day performance patterns.
- **Milestones**: 23 achievements (streaks, spans, n-back levels, grid times,
  review counts…), with unlock banners and a progress grid in Stats.
- **Review forecast**: 7-day due-card outlook on the dashboard.
- **Deck retention stats**: pass-rate per deck over the last 30 days.
- **"You vs your baseline"** comparison section in Stats.
- **Documentation**: ARCHITECTURE.md, DEVELOPMENT.md, this changelog, JSDoc
  headers throughout, and a permanent regression suite (tests.html).

### Changed
- Drill runs now record a timestamp (`ts`) enabling time-of-day insights.
- Review grades are logged individually (`reviewOutcomes`) for retention stats.
- `Store.migrate()` upgrades existing installs and old backup files in place.
- Service worker cache bumped to v2; coach.js added to precache list.

## v1 — 2026-07-17

Initial release.

- Six trainers: Digit Span, Dual N-Back (adaptive), Focus Grid (Schulte),
  Word Recall, Names & Details, Detail Flash.
- Spaced-repetition flashcards (SM-2 variant) with four seeded decks:
  AWS SAA (50), World Geography (40), Famous Places & Food (36), Egypt (32).
- Feynman concept studio with write → resurface → compare → self-grade loop.
- Guided daily session (review → memory drill → focus drill → Feynman).
- Streaks, 28-day calendar, per-trainer trend charts.
- Export/Import backup, PWA manifest + offline service worker, responsive
  mobile layout.
