# Mind Gym

A personal nightly practice for **retention**, **understanding**, **focus/presence**,
and **curation** (noticing what's worth keeping). No accounts, no servers — data
stays on your device.

Honest limit: it builds memory habits and judgment; it does not magically raise IQ.

## How to start it

**Easiest:** double-click `Start Mind Gym.bat`.

Or:

```
cd mind-gym
python -m http.server 8642
```

then open http://localhost:8642

## What's inside (v3)

- **Capture** — quick inbox, paste-and-generate (optional Gemini free API key),
  importance coaching, "why keep this?" before encoding, keep/discard practice.
- **Tonight's session** — Minimal 5 / Standard 20 / Deep 30 min:
  process inbox → spaced review → comprehension act (Feynman / connect /
  elaborate / curation) → optional drill warm-down → day recall before sleep.
- **Knowledge** — SM-2 spaced repetition, new-card pacing (~20/day), search, edit.
  Starter decks: AWS SAA, World Geography, Famous Places & Food, Egypt.
- **Trainers** — Digit Span, Dual N-Back, Focus Grid, Word Recall, Echo Recall,
  Names & Details, Detail Flash (warm-down; limited far-transfer evidence).
- **Adherence** — streak freezes, comeback backlog spread, presence missions.
- **Progress** — split into Cognitive change vs Consistency (honest labels).

## Documentation

- `ARCHITECTURE.md` — modules, data model, curation pipeline, scheduling
- `DEVELOPMENT.md` — how to extend and test
- `CHANGELOG.md` — release history
- `tests.html` — regression suite (**wipes local data — export first**)

## Phone / PWA

Export/Import moves data between devices. For a permanent URL: push this folder
to GitHub Pages, then "Add to Home Screen". Same Wi‑Fi: `http://YOUR_LAN_IP:8642`.

## Gemini (optional, free)

Capture → AI settings → paste a key from
[aistudio.google.com/apikey](https://aistudio.google.com/apikey).
Without a key, paste mode is manual templates — everything still works.
