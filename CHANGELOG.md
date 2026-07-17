# Changelog

## UX redesign — 2026-07-17

Full implementation of `UX_SPEC.md` (P0 → P1 → P2). See `IMPLEMENTATION_TRAIL.md`
for per-item notes and deferred flags.

### Added
- Design system: Inter Variable, color/type/spacing tokens, SVG icons, toasts,
  confirm sheets, input error states, capture FAB, mobile top bar.
- Settings screen (session, reminder with honest limits, AI, data, account
  placeholder, about). Account sync deliberately not built (no backend).
- 4-screen onboarding with 60s mini-review; baseline demoted to dashboard card.
- Session pause/resume; assessment draft persistence; last-card grade undo.
- Deck composition bars, suspend/rename/delete with undo.
- Skeleton AI generation; interstitial copy rotation; finish moon animation.

### Changed
- Nav: Today / Session / Capture / Library / Progress (5 tabs). Knowledge +
  Trainers merged under Library.
- Today reduced to four zones; settings forms removed from the dashboard.
- Service worker cache bumped to **v8**.

## Validation pass — 2026-07-17

Full inventory + fix pass after v3 assembly.

### Added / completed
- **Bedtime reminder**: Notification API + "Remind me at" (default 22:00) in
  dashboard settings; identity copy ("Your day is still unprocessed."); once per
  day if session incomplete. Preference in `profile.settings`.
- **Weekly commitment**: `weeklyGoal` (default 5), Sun–Sat progress bar,
  mid-week coach note when behind pace — accountability, not guilt.
- **Phone cue card**: Add to Home Screen steps (iOS/Android) + same-Wi‑Fi interim.
- **Session-end micro-delight**: rotating reflective line + concrete tomorrow cue.
- **Knowledge framing**: captures are the center; seed decks optional warm-up.

### Fixed
- Echo Recall speech cancelled on navigation (`clearAllTimers`).
- SW cache bumped to v6.
- Migrate fills reminder / weeklyGoal settings for older installs.
- Regression coverage for week progress, finish helpers, reminder defaults.

## v3 — 2026-07-17

Life-processing redesign + metacognitive curation.

### Added
- **Capture pipeline**: quick capture inbox, paste-and-generate (Gemini free-tier
  key, grounded quotes + user approval), manual template fallback.
- **Nightly session v3**: intake → spaced review → rotating comprehension act →
  optional drill warm-down → day recall (before sleep). Minimal (5 min) /
  Standard / Deep lengths. Review + day recall carry the streak.
- **Metacognitive curation** ("what's worth keeping?"): criteria-based coach
  hints (6-month usefulness, principle vs trivia, connections, actionability),
  rotating "why keep this?" prompts before saving cards, keep/discard practice
  with feedback, discard celebrated as skill, curation log + milestones.
  Honest framing: trains judgment habits — does not raise IQ.
- **Adherence**: streak freezes (1 per 7 sessions, bank max 3), comeback backlog
  spread, identity copy, share-target into inbox.
- **Honest progress split**: Cognitive change (retention, interval growth, recall
  latency, baseline) vs Consistency (streaks, freezes, milestones, calendar).

### Changed
- Drills demoted to warm-down (evidence: limited far transfer).
- Session completion = review + day recall (not all four old parts).
- Service worker cache bumped to v5; `intake.js` in precache.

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

- Six trainers: Digit Span, Dual N-Back (Focus Grid / Schulte),
  Word Recall, Names & Details, Detail Flash.
- Spaced-repetition flashcards (SM-2 variant) with four seeded decks:
  AWS SAA (50), World Geography (40), Famous Places & Food (36), Egypt (32).
- Feynman concept studio with write → resurface → compare → self-grade loop.
- Guided daily session (review → memory drill → focus drill → Feynman).
- Streaks, 28-day calendar, per-trainer trend charts.
- Export/Import backup, PWA manifest + offline service worker, responsive
  mobile layout.
