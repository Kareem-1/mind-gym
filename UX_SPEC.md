# Mind Gym — UX Review & Design Specification

**Role:** Senior product design review of the current app, plus the spec for bringing it to
sellable-product quality. Written to be implementable directly from this document.

**Verdict up front:** The information architecture and learning design are strong. The surface is a
functional prototype: settings scattered across screens, silent failures on the most-used inputs,
native `alert()`/`confirm()` dialogs, emoji as icons, an onboarding that demands 14 minutes before
delivering any value, and a mobile experience with a broken text-input experience on iOS. None of
this is fatal; all of it is fixable with precision. Priorities are at the end.

---

## 1. Flow inventory & walkthroughs

### Flows that exist today

| # | Flow | Entry point |
|---|------|-------------|
| F1 | First-run onboarding (welcome → baseline / skip) | First visit |
| F2 | Nightly session (intake → review → comprehension → drill → day recall → finish) | Today / Session tab |
| F3 | Quick capture | Capture tab |
| F4 | Inbox processing (→ card via why-keep, or discard) | Capture tab or session step |
| F5 | Paste & generate (AI cards → approval → batch why-keep) | Capture tab |
| F6 | Flashcard review & grading | Session, Knowledge tab, deck view |
| F7 | Feynman concept lifecycle (write → resurface → compare → grade) | Session, Knowledge tab |
| F8 | Free drill practice (7 trainers) | Trainers tab |
| F9 | Baseline / monthly assessment (7 drills back-to-back) | Onboarding, dashboard, Progress |
| F10 | Progress review (cognitive vs consistency) | Progress tab |
| F11 | Curation practice ("judgment round") | Capture tab, comprehension rotation |
| F12 | Daily real-life mission | Dashboard |
| F13 | Settings (scattered: reminder + weekly goal on dashboard, AI key in Capture, session length in Session lobby) | Various |
| F14 | Backup export/import | Knowledge tab |

### Flows a sellable product needs that don't exist

| # | Flow | Why |
|---|------|-----|
| F15 | Sign up / sign in / guest mode | Multi-device sync, data safety, account identity |
| F16 | Account management (profile, change email/password, sign out, delete account + data) | Table stakes, legally required (GDPR-style deletion) |
| F17 | Cross-device sync & conflict handling | The bedtime-phone / desktop-capture split demands it |
| F18 | A real Settings screen | Consolidate F13 |
| F19 | Help / "how this works" reference | The science rationale is currently only in onboarding copy, unfindable later |
| F20 | In-session pause & resume | 20–30 min sessions will be interrupted; today interruption = silent loss |
| F21 | Notification management with honest capability messaging | See F13 critique |

### Walkthrough of the two most important flows, as a user experiences them

**F1 — First run (today):**
1. User opens app → dark screen, "Welcome to Mind Gym" hero, a paragraph of four bolded concepts, an honesty disclaimer, then "Step 1: your baseline."
2. Card asks for a **~14-minute, 7-drill assessment**, with italic warning "Don't practice first."
3. Two buttons: `Run baseline assessment` (primary) / `Skip for now`.
4. If they run it: 7 consecutive drills, no pause, no per-drill progress saved. Closing the tab at drill 6 of 7 = everything lost, no warning.
5. If they skip: dropped onto a dashboard with 8 sections, ~158 seeded cards they didn't ask for, and no tour of what anything means.

**F2 — Nightly session (today):**
1. Today tab → hero button `Start tonight's session` → session lobby.
2. Lobby: 3 length pills (Minimal/Standard/Deep), plan cards with "why" per drill, `Begin`.
3. Steps render one at a time with a segmented progress bar; each step ends in an interstitial ("✓ … Next: X").
4. Review: card front → `Show answer` → 4 grade buttons with interval sublabels.
5. Day recall: textarea, `Saved — end session`.
6. Finish screen: 🌙, reflective line, tomorrow cue, streak/week counts, milestone banner if earned.
7. There is **no back, no pause, no exit-with-progress**; navigating away kills the step silently.

---

## 2 & 3. Critique + concrete fixes, flow by flow

Format: **Issue** → **Fix** (specific enough to implement directly).

### F1 Onboarding — the weakest flow in the app

- **Issue: The first ask is 14 minutes of hard drills before any value is delivered.** This is
  backwards for adherence (the user's #1 stated risk). Most consumer products deliver a "win" in
  under 60 seconds.
  **Fix:** Restructure to a 4-screen flow, each one tap:
  1. *Identity screen:* one sentence — "Become someone who keeps what they learn." Single button `Show me`.
  2. *How it works:* 3 icons + 3 lines (Capture → Review → Understand). Button `Try it`.
  3. *Instant win:* a 5-card mini-review from one seed deck, with real grading. Ends with "That's the
     core. Do this nightly and knowledge stops leaking." This is the value moment.
  4. *Setup:* bedtime picker (pre-filled 22:00) + notification permission request in context +
     week commitment default 5. Button `Done — see my gym`.
  Baseline becomes a **card on the dashboard** labeled "Unlock your Progress charts — 14-min
  baseline" (curiosity + data motivation), not a gate. Keep "don't practice first" copy there.
- **Issue: Skip is permanent-feeling; nothing re-invites clearly.**
  **Fix:** covered above — persistent dashboard card until done, with a "why this matters" expander.
- **Issue: Assessment has no progress persistence.**
  **Fix:** save per-drill scores as they complete (`profile.assessmentDraft = {date, scores}`);
  on return, offer `Resume assessment (4 of 7 done)`. Add a quit confirmation inside assessment:
  "Leave? Your 4 completed drills are saved."

### F15/F16 Sign up / sign in (new — design spec)

- **Model:** local-first, account-optional. Guest mode is the default path (no wall). The account
  exists for sync + data safety, and the UI sells it that way, never as a gate.
- **Screens:**
  1. *Welcome* (only when no local data): `Continue without account` (primary) / `Sign in` (text link).
  2. *Sign up:* email + passkey-first (WebAuthn), password fallback. One field visible at a time.
     Third-party: Google only (this audience). Copy: "Your memory system, on every device."
  3. *Sign in:* email → passkey prompt or password. `Forgot password` standard email flow.
  4. *Guest → account upgrade:* triggered from Settings and from a dismissible one-time banner after
     the 3rd completed session ("3 nights of data live only on this device — back them up with an
     account"). Loss-aversion framing at the moment they have something to lose, not before.
  5. *Account screen (in Settings):* email, devices synced, `Sign out`, `Export data`,
     `Delete account and all data` (destructive style, typed confirmation "DELETE").
- **Sync UX:** background, with a subtle status line in Settings ("Synced 2 min ago"). Conflicts:
  last-writer-wins per record, never per whole store; surface nothing unless data was actually
  discarded, then show one banner with `Restore`.
- **Implementation note (not this doc's scope):** a managed auth+storage service (e.g. Supabase)
  fits the static-PWA architecture without a custom server.

### Dashboard (Today) — currently a junk drawer

- **Issue: Eight stacked sections of equal visual weight** (hero, comeback, up to 4 coach banners,
  mission, forecast, checklist, weekly bar, reminder settings, phone-install card). The screen has
  no hierarchy of intent; the one thing that matters (start the session) competes with a settings
  form.
  **Fix:** Today = exactly four zones, in order:
  1. **Hero** (greeting, streak+freezes, primary CTA). Keep.
  2. **One contextual banner slot** — the single highest-priority item from: comeback > streak-risk >
     assessment due > backup nudge. One, not four. Remaining insights collapse into a "Coach" card
     showing the top note + `View all (3)` expander.
  3. **Tonight's plan** (the 4-part checklist, tappable → goes to session).
  4. **Today's mission** (one compact card).
  Weekly commitment bar shrinks to a 7-dot strip inside the hero under the streak. Reminder
  settings, phone install card, goal input → **move to Settings (F18)**. Forecast → move to Progress.
- **Issue: Milestone banner vanishes on next render** — earn feedback is lossy.
  **Fix:** milestones become a **toast + a persistent "Recent milestone" chip** on the hero for 24h.
  (Toast spec in §4.)
- **Issue: Mission completion has no reward moment;** the button just re-renders the page.
  **Fix:** on `I did it`, animate the card: checkmark draw-in (300ms), counter increments visibly,
  then settle. No page re-render.

### F2 Nightly session

- **Issue: Silent validation failures.** Day recall, connection, elaboration all do
  `if (len < 10) { focus(); return; }` — user clicks the primary button and *nothing happens*.
  This is the worst interaction bug in the app.
  **Fix:** inline helper text under the textarea, appearing on failed submit: "One more concrete
  sentence — specifics are the exercise." Textarea border flashes `--amber` (200ms). Never a silent no-op.
- **Issue: No pause/exit affordance.** Bedtime sessions get interrupted; navigating away loses the
  in-progress step with zero acknowledgment.
  **Fix:** add `✕ Pause` in the session header. Tapping → small sheet: "Your finished steps are saved.
  Come back tonight to finish." Session lobby then shows `Resume — 2 of 5 steps done` as the primary
  button (parts are already persisted in `sessions[today].parts`; the lobby just needs to read them
  and skip completed steps when composing).
- **Issue: The review card reveal — the single most-repeated interaction in the product — has zero
  motion.** Answer text just appears; grading just swaps content. Functional, dead.
  **Fix:** card flip: front fades/slides up 8px out (120ms), back fades in (160ms, ease-out).
  On grade: chosen button fills its color, card slides left 24px + fades (180ms), next card slides
  in from right. Total added time ≈ 300ms — rhythm, not delay.
- **Issue: No misgrade undo.**
  **Fix:** small `Undo` text button in the review header for 3 seconds after each grade (restores
  card state from a snapshot; snapshot is cheap: keep previous `{ef, interval, reps, due, lapses}`).
- **Issue: Interstitial after every step adds a tap.** Defensible (breathing room) but the copy
  repeats the same "✓ nice work" pattern 5×/night, which will wear.
  **Fix:** keep interstitials only between *kinds* of work (after review, after comprehension). After
  intake and drills, auto-advance with a 600ms inline "✓" beat. Rotate interstitial copy from a pool
  of ≥10 lines; never show the same line twice in one session.
- **Issue: Minimal mode is hidden behind the lobby.** On a brutal day, even the lobby is friction.
  **Fix:** the dashboard CTA gets a long-press/secondary affordance: split button —
  `Start tonight's session` + smaller `5-min minimal` beside it when the hour ≥ 21.

### F3/F4/F5 Capture & curation

- **Issue: Quick capture requires navigating to a tab and scrolling past a criteria banner.**
  "Under 30 seconds" was the requirement; the current path is ~4 interactions before typing.
  **Fix:** global **capture FAB** (＋), bottom-right on every screen (56px, accent gradient).
  Tap → bottom sheet with a single autofocused textarea + `Capture` button. Enter-to-save.
  Confirmation toast: "Captured — tonight's session will ask about it." The Capture *tab* remains
  the processing workspace; the FAB is the capture path.
- **Issue: The criteria banner + honesty disclaimer show on every Capture visit** — permanent
  lecture fatigue. "This does not raise IQ" repeated forever reads as self-flagellation.
  **Fix:** show criteria banner on first 3 visits, then collapse to a `ⓘ Worth keeping?` chip that
  expands on tap. Honesty disclaimers live once in onboarding + Help, not on working screens.
- **Issue: Why-keep is mandatory friction at the exact point we know friction kills.** Good feature,
  wrong default weight: 3 buttons + optional textarea for every card.
  **Fix:** progressive disclosure — default UI is two buttons: `Keep` / `Not worth it`, with the
  reason textarea collapsed behind `add a reason` (small text link). The coach hint stays. Full
  why-keep prompt (with required reflection) appears only in the deliberate "judgment round"
  practice, where it *is* the exercise.
- **Issue: AI settings (API key) live on the Capture screen permanently.**
  **Fix:** move to Settings. In Capture, if no key: the generate button reads `Generate with AI —
  set up (2 min)` and deep-links to Settings › AI.
- **Issue: Generation is a long await with a button label change as the only feedback;** 5–10s of
  apparent freeze.
  **Fix:** skeleton card list (3 shimmering placeholders) + status line "Reading your text…" →
  "Writing questions…" (time-based, 2.5s apart). Failure states already have good copy — render them
  in the same slot.

### F6 Review & Knowledge

- **Issue: `confirm()` and `alert()` for deletes and import results.** Native dialogs shatter the
  product feel more than anything else in the app.
  **Fix:** delete = immediate removal + toast with `Undo` (5s, then commit). Import result = toast.
  Never use native dialogs anywhere (assessment quit uses the in-app sheet from F2 fix).
- **Issue: Deck list gives no sense of composition** (how much is new vs learning vs mature).
  **Fix:** thin 3-segment bar under each deck name (new = accent, learning = amber, mature = green),
  with counts on hover/tap. Data is already derivable from `reps`/`interval`.
- **Issue: No deck rename/delete; seeded decks can't be retired even though captures are the center.**
  **Fix:** deck row overflow menu (⋯): Rename, Suspend deck (cards stop being scheduled; row moves
  to a collapsed "Suspended" group), Delete (undo-toast pattern). "Suspend" directly serves the
  "seed decks are optional" product stance.

### F8/F9 Trainers & assessment

- **Issue: Drill instructions are paragraphs;** users don't read paragraphs before a timed task twice.
  **Fix:** first run keeps full instructions; runs ≥2 collapse to one line + `?` to re-expand.
  Store per-trainer `seenIntro` flag.
- **Issue: Echo Recall assumes sound without checking.**
  **Fix:** intro screen plays a chime on `Start listening`; if `speechSynthesis` reports no voices,
  fall back visibly ("No voice available — visual mode") rather than silently.
- **Issue: Keyboard hints (A/L) shown on touch devices.**
  **Fix:** feature-detect (`matchMedia('(pointer: coarse)')`) and hide key hints on touch.

### F10 Progress

- **Issue: Charts have no time axis labels and no dates;** a line without anchors.
  **Fix:** x-axis: first/last date labels minimum; y-axis: 3 gridline values. Add to `drawLineChart`.
- **Issue: Milestones grid = 30 cards of equal weight, mostly locked; long scroll of grey.**
  **Fix:** show earned + next 3 closest to unlocking ("2 more nights"); rest behind `Show all`.
- **Issue: The page mixes measurement with settings-like actions** (baseline CTA) and repeats stat
  chips (10 chips in a row).
  **Fix:** cap headline chips at 4 (streak, sessions, retention %, knowledge survival); the rest
  live in their sections.

### F13/F18 Settings (new screen)

Consolidate into a `Settings` view (gear icon top-right of Today on mobile, sidebar bottom on desktop):
Session (length default, new cards/day), Reminder (time, toggle, permission state with **honest
copy**: "Reminders fire when the app is installed or open — pair with a phone alarm for certainty"),
AI (key, model, test button), Week commitment, Account (F16), Data (export/import/danger zone),
About/Help (the science rationale, honesty notes, credits).
*The current reminder copy overpromises — browser notifications don't fire with the site closed.
Fixing the copy is a trust issue, not a nicety.*

---

## 4. Feel — visual design, motion, consistency

*(This section is the audit — what's wrong and why. §6 below is the full UI specification:
tokens, component states, placements, and responsive rules to build against.)*

**Current state, honestly:** a competent dark theme that reads as "internal tool." Nothing is ugly;
nothing is crafted. Specific gaps:

- **Typography:** ad-hoc sizes (11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15…) sprinkled via inline
  styles. **Fix:** a scale — 12 / 13.5 / 15 / 17 / 20 / 26px with defined roles (caption / body-dim /
  body / h3 / h2 / h1); replace every inline `font-size` with a class. Segoe UI is fine on Windows
  but generic elsewhere; ship **Inter** (variable, self-hosted, ~100KB) for a product feel.
- **Inline styles everywhere** guarantee drift (buttons, banners, and inputs already vary).
  **Fix:** move all repeated inline styles into classes; forbid new inline styles except dynamic values.
- **Iconography is emoji** (🏅🌙❄✕✎⋯) — renders differently per OS, unaligned baselines, prototype
  smell. **Fix:** single inline-SVG icon set (Lucide, tree-shaken, ~15 icons: flame, snowflake,
  moon, check, plus, trash, edit, chevron, info, chart, brain, inbox, play, pause, settings).
- **Color roles are overloaded:** `.tag.green` means both "completion" and "personal best"; amber
  means both "warning" and "optional." **Fix:** document roles — green = done/healthy only,
  amber = attention, red = destructive/failure, accent = interactive/identity — and audit every tag.
- **Motion is nearly absent:** one view fade. The product should feel alive at exactly three moments:
  1. *Review flip + grade advance* (spec in F2 above) — this is 80% of felt quality;
  2. *Session finish* — moon icon rises 12px with a slow ease + stars fade in behind (pure CSS,
     600ms, once); streak number ticks up with a count animation;
  3. *Streak/mission feedback* — checkmark draw-ins (SVG stroke-dashoffset, 300ms).
  Everything else stays fast and quiet (150ms ease-out standard; respect `prefers-reduced-motion`).
- **Toasts (new primitive):** bottom-center, 320px max, `--bg3` + border, slide-up 200ms, auto-dismiss
  4s, optional action button (`Undo`). One at a time, queue further.
- **Consistency bugs:** buttons `Next: why keep?` vs `→ Card` vs `Keep & schedule` mix arrow
  conventions; interstitial button sometimes `Finish`, sometimes `Saved — end session`. **Fix:** verbs
  first, no arrows in labels, primary action always describes the outcome (`Save card`, `Finish session`).

---

## 5. Mobile — where it actually degrades

1. **iOS input zoom (breaks the whole capture/recall experience):** every input styled below 16px
   triggers Safari's auto-zoom on focus, and the page is left zoomed. Day recall, capture, why-keep,
   search — all affected. **Fix:** all `input`/`textarea` font-size ≥16px on touch (media query),
   period. This is the single most important mobile fix.
2. **The streak is invisible on mobile** — `.sidebar-footer` is `display:none`, and the bottom nav
   replaced the sidebar. The core motivational number doesn't exist on the device it matters most.
   **Fix:** compact top bar on mobile: greeting left, `🔥 12` (SVG flame + count) right. Sticky.
3. **Six bottom tabs at 12px** are below comfortable tap size and will shrink further with a
   Settings tab. **Fix:** restructure to 5: Today · Capture (or the FAB replaces it) · Session ·
   Library (Knowledge + Trainers merged, segmented control inside) · Progress. Settings via top-bar
   gear. Minimum touch target 44×44.
4. **Capture FAB matters most on mobile** (the capture-in-the-moment device). Bottom-right, above
   the nav bar, safe-area-inset aware.
5. **Session on phone:** grade buttons should be a fixed bottom bar (thumb zone) rather than
   mid-card; textarea steps need `scroll-into-view` on keyboard open; interstitial primary button
   also bottom-fixed.
6. **Dual N-Back / Schulte:** fine on mobile, but ensure the N-Back match buttons sit in the bottom
   third; currently they're under the grid mid-screen. Move controls to a fixed bottom row in arena
   views on touch.
7. **PWA share-target already lands in inbox — good —** but there's no visible confirmation on the
   phone. Route through the toast ("Captured from share").

---

## 6. UI specification — tokens, components, placement, responsiveness

This section is the concrete visual system. Where it conflicts with current CSS, this wins.
Everything here is expressed as design tokens (CSS custom properties) so the implementation has a
single source of truth instead of today's inline-style sprawl.

### 7.1 Color system

The current palette (GitHub-dark derived) is serviceable but flat: `--bg` #0d1117, `--bg2` #161b22,
`--bg3` #1f2733 are all cool greys with near-identical hue, so elevation reads as "slightly
different grey" rather than depth, and the two accents (#4f8ef7 blue, #9d6ff7 purple) are used
interchangeably, which dilutes both.

**Revised palette (keep the dark identity, add intent):**

```
--bg-0:      #0b0e14   /* app background — slightly warmer/deeper than current */
--bg-1:      #12161f   /* cards, sidebar */
--bg-2:      #1a2029   /* nested surfaces, hover fills, inputs */
--bg-3:      #232b37   /* pressed states, active nav */
--border:    #2a3342   /* default border */
--border-strong: #3a4557  /* focused/hovered card border (replaces accent-border-on-hover for non-interactive-primary rows) */

--text-hi:   #edf2f7   /* headings, card fronts, key numbers */
--text:      #c9d4e0   /* body — NEW: current app has no mid tone; everything is hi or dim */
--text-dim:  #8593a6   /* captions, metadata */

--accent:    #4f8ef7   /* interactive: buttons, links, active nav, focus rings. ONLY interactive. */
--accent-2:  #9d6ff7   /* identity: logo, gradients, session progress. Never a text color for meaning. */
--green:     #3fb950   /* success/completion ONLY */
--amber:     #d29922   /* attention/optional ONLY */
--red:       #f85149   /* destructive/failure ONLY */

/* translucent fills, one recipe: color at 12% for bg, 40% for border */
--fill-accent: rgba(79,142,247,.12)   --fill-green: rgba(63,185,80,.12)
--fill-amber:  rgba(210,153,34,.12)   --fill-red:   rgba(248,81,73,.12)
```

Rules:
- **The blue→purple gradient appears in exactly three places:** logo mark, `.btn.primary`, session
  progress fill. Nowhere else (currently it's also on N-back cells and chart lines — charts move to
  solid `--accent`, N-back lit cells to `--fill-accent` bg + `--accent` border).
- Text on colored fills always uses the full-strength color, never white (matches current tags — keep).
- Every `rgba(...)` literal in the stylesheet is replaced by a `--fill-*` token. There are ~14 today.
- Contrast floor: all text ≥ 4.5:1 against its surface (`--text-dim` on `--bg-2` passes at 5.1:1;
  the current 11px dim-on-bg3 calendar labels are borderline — the new scale fixes size, tokens fix color).

### 7.2 Typography scale

Font: **Inter** (self-hosted woff2, weights 400/600/800), fallback `system-ui, "Segoe UI", sans-serif`.
`font-feature-settings: "tnum"` on all stat numbers so counters don't jitter when ticking.

| Token | Size/line | Weight | Use |
|---|---|---|---|
| `--type-h1` | 26/32 | 800 | Page title (one per view) |
| `--type-h2` | 19/26 | 700 | Section heads |
| `--type-h3` | 16/22 | 600 | Card titles |
| `--type-body` | 15/24 | 400 | Primary reading text, instructions, card fronts use 600 |
| `--type-sub` | 13.5/20 | 400 | Secondary text in cards, metadata rows |
| `--type-cap` | 12/16 | 600 | Captions, tags (tags uppercase +0.4px tracking), chart notes |
| `--type-num` | 24/28 | 800 | Stat numbers |
| `--type-display` | clamp(40–72px) | 800 | Drill big-display (keep current clamp) |

Kill list: 10.5, 11, 11.5, 12.5, 13, 14, 14.5, 16.5, 17, 18, 21px — every one maps to the nearest
token above. The review-card front (currently 21px) becomes `--type-h2` sized but weight 700 with
line-height 1.5; the review back becomes `--type-body`.

### 7.3 Spacing & layout grid

4px base unit. Allowed values: 4, 8, 12, 16, 20, 24, 32, 48. (Current CSS uses 3, 6, 7, 9, 10, 11,
13, 14, 18, 22, 26, 28, 36 — all snap to the nearest allowed value.)

- Card padding: 20px (compact lists: 16px). Card internal rhythm: title → 8px → body → 12px → tag/actions.
- Section spacing: `h2` gets 32px top / 12px bottom.
- `#main` max-width stays 1100px, but content columns cap at **720px for reading surfaces**
  (session arena, review card, capture forms) — currently text stretches to 1100px on desktop,
  which hurts the reading-heavy screens. Grids (deck cards, stats) keep full width.
- Border radius: 14px surfaces (`--radius`), 10px controls, 20px pills/tags/FAB. (Matches current;
  codify it.)

### 7.4 Component states (currently mostly missing)

Every interactive element gets all five states. Specs:

- **`.btn` (secondary):** default `--bg-2` + `--border`; hover `--bg-3` + `--border-strong`
  (replace the current `filter: brightness(1.15)` — it washes out text); active `scale(.98)` +
  `--bg-3`; focus-visible 2px `--accent` ring at 2px offset; disabled opacity .45 (keep).
- **`.btn.primary`:** gradient; hover lifts `translateY(-1px)` + `box-shadow 0 4px 16px rgba(79,142,247,.35)`;
  active removes lift. **Loading state (new):** label swaps to a 16px spinner + verb ("Generating…"),
  width locked to pre-load width so the button doesn't reflow.
- **`.btn.danger`:** currently red-text-only on grey — too quiet for destructive. Becomes
  `--fill-red` bg + `--red` text + `--fill-red`-at-40% border.
- **Inputs:** default `--bg-0` + `--border`; focus `--accent` border + 3px `--fill-accent` outer
  glow; **error state (new):** `--red` border + caption below in `--red` (this is the mechanism for
  the F2 silent-validation fix); disabled `--bg-2` + `--text-dim`.
- **Nav (desktop):** active gets `--fill-accent` bg + `--accent` text + a 3px accent bar on the left
  edge (currently just grey bg + blue text; the bar makes location scannable).
- **Cards (clickable):** keep hover lift; add focus-visible ring (they're keyboard-unreachable today —
  make them `<button>` or add tabindex + Enter handling).
- **Toasts (§4):** `--bg-3`, `--border-strong`, radius 12px, shadow `0 8px 24px rgba(0,0,0,.5)`.

### 7.5 Placement specs (desktop ≥1000px)

- **Sidebar 240px** (keep): logo top; nav; **Settings entry pinned above the streak widget** (new);
  streak widget bottom.
- **Today:** hero full-width; below it a **2-column split at ≥1000px — left 60% (Tonight's plan
  checklist), right 40% (contextual banner slot + coach card + mission)**. Today everything stacks
  full-width even on a 27" monitor; the split is what makes desktop feel designed. Under 1000px it
  stacks in the §2 order.
- **Session arena:** centered 720px column; progress bar and step label above; **grade buttons /
  primary step action always in a consistent position** — directly under the card content with
  24px gap, never varying per step (today the button block floats at inconsistent heights).
- **Capture:** single 720px column. Order: quick capture, inbox, paste & generate, practice.
  (AI settings gone → Settings.)
- **Knowledge:** deck list left-aligned 720px; search field top-right of the section header row.
- **Progress:** stat chips in one row (4 max, §F10 fix); charts in a 2-up grid ≥1000px
  (currently full-width stacked = excessive scrolling); calendar and milestones below.
- **Modal:** keep centered 560px; add `esc`-to-close and a visible ✕ top-right (currently
  click-outside only — undiscoverable).

### 7.6 Responsive behavior (explicit breakpoints)

Two breakpoints, mobile-first:

- **<760px (phone):** bottom nav (5 tabs, §5.3), top bar with greeting + streak (§5.2), FAB
  bottom-right 16px + `env(safe-area-inset-bottom)`, all columns stack, grade bar fixed to bottom,
  `.grid` collapses to 1 column, modals become **full-height bottom sheets** (slide up 240ms,
  drag-handle bar at top) — centered modals feel desktop-transplanted on phones.
- **760–1000px (tablet/narrow):** sidebar collapses to a 64px icon rail (icons from the SVG set,
  labels on hover/long-press); single column content; no FAB (capture stays in nav).
- **≥1000px (desktop):** full sidebar, Today two-column split, charts 2-up.

Also codify: hover effects wrapped in `@media (hover: hover)` (today, card hover-lift sticks after
tap on touch); all touch targets ≥44×44 (current bottom-nav 12px buttons and `.icon-btn` at ~23px
both fail); inputs ≥16px on `pointer: coarse` (the §5.1 zoom fix, expressed as a token:
`--type-input-touch: 16px`).

---

## 7. Priorities

### P0 — Must fix (broken experiences, trust, or the daily loop)
1. iOS input zoom (§5.1) — breaks typing on phone nightly.
2. Silent validation failures in session inputs (F2) — primary button that does nothing.
3. Replace `alert()`/`confirm()` with toasts + undo pattern (F6) — feel + data-safety.
4. Session pause/resume + lobby resume state (F2) — interruption is nightly reality at bedtime.
5. Onboarding restructure with 60-second value + baseline demoted to dashboard card (F1) —
   first-session abandonment is the single biggest product risk.
6. Dashboard reduction to 4 zones + Settings screen consolidation (F18) — the daily screen must be
   calm; settings-on-dashboard is prototype behavior.
7. Mobile streak visibility + 5-tab nav + capture FAB (§5.2–5.4) — the phone is the bedtime device.
8. Honest reminder copy (F13) — current copy overpromises; trust is this product's currency.

### P1 — Should fix (felt quality and adherence compounding)
9. Review flip + grade motion + undo (F2) — the most-repeated interaction deserves the most craft.
10. Why-keep progressive disclosure (F5) — keep the discernment, cut the toll-booth.
11. Toast system + milestone persistence (dashboard) — feedback that doesn't evaporate.
12. Full UI system: tokens, typography scale + Inter, component states, inline-style purge, SVG
    icons (§6) — prototype → product, visually. The error-state input spec inside it is what P0
    item 2 builds on, so tokens + input states land with P0.
13. Skeleton loading for AI generation (F5).
14. Deck composition bars + suspend/rename/delete (F6).
15. Session finish moment + interstitial copy rotation (F2, §4).
16. Guest→account design (F15/16) — build when sync becomes real; design is ready above.

### P2 — Nice to have
17. Drill instruction collapse on repeat runs; touch-aware key hints (F8).
18. Chart axes and milestone "next up" treatment (F10).
19. Sound check for Echo Recall (F8).
20. Mission completion micro-animation (dashboard).
21. Insights expander ("View all coach notes").

**Why this order:** P0 items either break the nightly loop on the device it happens on (1, 2, 4, 7),
poison trust (3, 8), or lose the user before the product proves itself (5, 6). P1 is where the app
starts *feeling* loved rather than tolerated — motion, type, and feedback compound daily because the
same three screens are touched every night. P2 polishes edges that are visited weekly, not nightly.
