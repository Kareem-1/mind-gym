# Mind Gym

A personal daily training app for memory, focus, and deep understanding.
No accounts, no servers, no tracking — everything lives on your device.

## How to start it

**Easiest:** double-click `Start Mind Gym.bat`. It starts a tiny local server and opens the app in your browser.

Or manually:

```
cd mind-gym
python -m http.server 8642
```

then open http://localhost:8642

(Opening `index.html` directly also works in most browsers, but the server way enables the PWA/offline features.)

## What's inside

- **Baseline assessment & monthly check-ins** — all six drills back-to-back;
  your first run becomes the baseline every future improvement is measured against.
- **Personalized Daily Session** — Quick (10 min) / Standard (20 min) / Deep (30 min).
  The app composes each session from your data, targeting your weakest skills:
  spaced review → drill(s) picked for you → Feynman explanation.
- **Coach layer** — technique tips before every drill, and "Coach's notes" on the
  dashboard: data-driven insights (retention dips, plateaus, streak risk,
  time-of-day patterns, review backlog advice).
- **Trainers** — seven drills: Digit Span, Dual N-Back, Focus Grid (Schulte),
  Word Recall, Echo Recall (spoken words — listening memory), Names & Details,
  Detail Flash. All adaptive and procedurally generated.
- **Real-life presence missions** — one daily challenge deployed outside the app
  (notice, recall, listen), because presence transfers through real-world reps.
- **Knowledge** — spaced-repetition flashcards (SM-2 scheduling) with new-card
  pacing (~20/day so you're never buried), search, and editing. Ships with
  starter decks: AWS SAA, World Geography, Famous Places & Food, Egypt.
  Add your own cards — that's where the real value is.
- **Feynman concepts** — write plain-word explanations of things you're studying;
  the app makes you re-explain them from scratch days later and shows you the diff.
- **Progress** — streak, session calendar, baseline comparison, per-deck retention,
  23 milestones, 7-day review forecast, per-trainer trend charts.

## Documentation

- `ARCHITECTURE.md` — modules, data model, scheduling math, rendering model
- `DEVELOPMENT.md` — how to run tests, add trainers/decks/milestones/insights, conventions
- `CHANGELOG.md` — release history
- `tests.html` — regression suite (**warning: wipes local app data — export first**)

## Using it on your phone

Your data is stored per-device (localStorage), with Export/Import in the
Knowledge tab to move it between devices.

Two options:

1. **Same Wi-Fi:** start the server on your laptop, find your laptop's IP
   (`ipconfig` → IPv4), then open `http://YOUR_IP:8642` on your phone and use
   "Add to Home Screen".
2. **Anywhere (recommended):** push this folder to a GitHub repository and enable
   GitHub Pages — you get a free URL that works on any device, installable as a PWA
   with offline support.

## A note on the AWS deck

The AWS SAA cards were written as study reinforcement. They're accurate to the
best of current knowledge, but always defer to official AWS docs and your course
material — and add your own cards for anything you get wrong in practice exams.
