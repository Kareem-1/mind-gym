# UX_SPEC Implementation Trail

Running log of what was implemented from `UX_SPEC.md`, why, and anything that
conflicted or was deferred. Ordered by the document's priority list.

---

## P0 — Must fix

### 1. iOS input zoom (§5.1)
**Done.** CSS `@media (max-width: 760px)` forces `input, textarea, select { font-size: 16px !important; }` so Safari never auto-zooms. Residual `font-size:14px` inline styles on Capture editors were removed so they can't fight the rule. Touch token `--type-input-touch: 16px` is set.

### 2. Silent validation failures (F2)
**Done.** `UI.requireText` / `UI.showError` flash the input border (`--red`) and show a caption under it. Wired into day recall, connection, elaboration, capture, card modals, FAB sheet. Primary buttons never silently no-op.

### 3. Replace alert()/confirm() with toasts + undo (F6)
**Done.** `UI.toast`, `UI.undoToast`, `UI.confirmSheet` in `js/ui.js`. Deletes (cards, concepts, decks, inbox discard) use optimistic remove + Undo toast. Import/export use toasts. Assessment quit and session pause use confirm sheets. No native dialogs remain in product code.

### 4. Session pause/resume (F2)
**Done.** Pause icon in session header → confirm sheet → dashboard. Lobby reads `sessions[today].parts` via `App.composeSteps` and shows `Resume — N of M steps done`. Completed steps are filtered out of the live run. Assessment drafts persist per-drill in `profile.assessmentDraft` with resume CTA on the dashboard.

### 5. Onboarding restructure (F1)
**Done.** Four screens: identity → how it works → 5-card mini-review win → bedtime/week setup. Baseline demoted to persistent "Unlock your Progress charts" card on Today (with resume if draft exists). Skip-gate removed.

### 6. Dashboard reduction + Settings (F18)
**Done.** Today = hero / one contextual banner + coach expander / tonight's plan / mission. Weekly goal, bedtime reminder, phone install, AI key moved to `js/settings.js` Settings view. Desktop ≥1000px uses `.today-cols` 60/40 split.

### 7. Mobile streak + 5-tab nav + FAB (§5.2–5.4)
**Done.** Top bar shows flame + streak on phone. Nav is Today / Session / Capture / Library / Progress (Knowledge+Trainers merged via segmented control). Settings via sidebar (desktop) or top-bar gear (mobile). FAB opens quick-capture sheet; share-target toasts "Captured from share".

### 8. Honest reminder copy (F13)
**Done.** Settings and onboarding both state that browser reminders only fire while the PWA/tab is open, and recommend pairing with a phone alarm.

---

## P1 — Should fix

### 9. Review flip + grade motion + undo (F2)
**Done.** Reveal uses `.reveal-in`; advance uses `.card-exit` / `.card-enter`. Grade buttons get `.chosen` fill. Mid-queue undo for 3s. **Gap closed during this pass:** last-card undo was missing (finish fired immediately); now `finishWithUndo` holds 3s with Undo / Continue before calling `onFinish`.

### 10. Why-keep progressive disclosure (F5)
**Done.** Default = Keep / Not worth it + optional "add a reason" link. Full required reflection stays in curation practice only.

### 11. Toast system + milestone persistence
**Done.** Toasts queue one-at-a-time. Fresh milestones toast and write `recentMilestone` for a 24h hero chip.

### 12. Full UI system (§6)
**Done.** Design tokens in `css/style.css`, Inter Variable self-hosted, SVG icon set in `ui.js`, component states (hover behind `@media (hover:hover)`, focus-visible, danger fill, input error, button loading). Type utilities replace most inline font sizes. Nav active left bar on desktop; tablet icon-rail 761–1000px; phone bottom sheets.

### 13. Skeleton loading for AI generation (F5)
**Done.** `UI.skeletons(3)` + staged status line while Gemini runs.

### 14. Deck composition bars + suspend/rename/delete (F6)
**Done.** `Store.deckComposition` + 3-segment bar; overflow menu for rename / suspend / delete with undo.

### 15. Session finish moment + interstitial rotation (F2)
**Done.** Moon rise animation (SVG moon, not emoji), streak count-up, stars backdrop. Interstitials only after review/comprehension; light steps use 600ms beat. `Coach.INTERSTITIAL_LINES` rotates without repeat in-session. Finish moon emoji → SVG icon in this pass.

### 16. Guest → account (F15/16)
**FLAGGED — not built.** Spec itself says "build when sync becomes real." No backend exists; inventing fake auth would be dishonest. Settings now has an **Account** section that explains local-only guest mode and points at Export/Import until sync ships. Design for signup/signin remains in UX_SPEC only.

---

## P2 — Nice to have

### 17. Drill instruction collapse + touch-aware key hints (F8)
**Done.** `drillIntro()` collapses after first run for N-Back, Echo Recall, Detail Flash. Touch devices hide A/L key hints. Digit Span / Schulte / Word Recall / Names jump straight into the drill (no separate intro paragraph long enough to collapse) — **flagged partial:** applying empty intros would add friction without benefit.

### 18. Chart axes + milestone "next up" (F10)
**Done.** `drawLineChart` takes `{first, last}` date anchors + min/max y labels. Milestones show earned + first 3 locked, rest behind "Show all". **Flagged approximation:** "closest to unlocking" would need per-milestone progress math that doesn't exist for most milestones (binary thresholds); showing next 3 unearned is the practical substitute.

### 19. Echo Recall sound check (F8)
**Done.** Voices probed; visible fallback to visual mode if none arrive within 700ms.

### 20. Mission completion micro-animation
**Done.** In-place check-draw + tag swap; no full dashboard re-render.

### 21. Insights expander
**Done.** Top note visible; `View all (N)` expands the rest.

---

## Conflicts / impractical items

| Spec item | Resolution |
|---|---|
| F15/F16 real signup/signin/sync | Deferred — requires a backend. Account placeholder in Settings documents this. |
| Milestone "closest to unlocking" | Approximate — next 3 unearned; true distance-to-goal isn't defined for binary milestones. |
| drillIntro on every trainer | Partial — only trainers with long intros; others start immediately. |
| Long-press split CTA for minimal session | Spec asked for long-press; implemented as a visible "5-min minimal" button after 21:00 instead (discoverable, no long-press training). |
| Native alert/confirm | Fully removed from app paths; tests never used them. |

---

## Files touched (this implementation wave)

| File | Role |
|---|---|
| `js/ui.js` | Toasts, icons, validation, menus, skeletons |
| `js/settings.js` | Consolidated Settings + Account placeholder |
| `js/app.js` | Shell, onboarding, Today 4 zones, session pause/resume, FAB, stats |
| `js/knowledge.js` | Review motion + last-card undo, decks, undo deletes |
| `js/intake.js` | Criteria collapse, why-keep disclosure, skeletons, no sub-16px fonts |
| `js/coach.js` | Interstitial rotation, assessment drafts, curation |
| `js/trainers.js` | drillIntro, Echo sound check, touch key hints, pinned N-Back |
| `js/store.js` | Suspended decks, composition, milestones chip, drafts |
| `css/style.css` | Full token system + breakpoints |
| `fonts/InterVariable.woff2` | Self-hosted type |
| `index.html` | 5-tab shell, topbar, FAB, toast root |
| `sw.js` | Cache `mindgym-v8` |
| `tests.html` | Updated shell + UX regression coverage |

---

## How to verify

1. Open `tests.html` in a browser — expect `ALL TESTS PASSED`.
2. Hard-refresh the PWA (or clear SW) so `v8` assets load.
3. Spot-check phone: type in Capture / Day recall (no zoom), streak in top bar, FAB capture.
4. Spot-check session: Pause mid-way, resume from lobby; grade a card and Undo.
