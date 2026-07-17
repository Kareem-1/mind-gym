/**
 * trainers.js — The six cognitive drills, plus shared DOM/timer utilities.
 *
 * Trainer contract (see DEVELOPMENT.md § Adding a trainer):
 *   { id, name, tag, tagClass, desc, lowerIsBetter, unit, run(container, onDone) }
 * run() renders the whole drill into `container` and must eventually call
 * onDone(score, meta, summaryHtml) exactly once. `meta.nextLevel` (if set) is
 * read back on the next run for adaptive difficulty. All timers must go through
 * dTimeout/dInterval so navigation can cancel a drill mid-run via clearAllTimers().
 */

// --- tiny DOM helpers ---
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "html") node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  for (const ch of children) {
    if (ch == null) continue;
    node.appendChild(typeof ch === "string" ? document.createTextNode(ch) : ch);
  }
  return node;
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function randInt(n) { return Math.floor(Math.random() * n); }
function sample(arr, n) { return shuffle(arr).slice(0, n); }

/**
 * Trainer intro helper: full instructions on the first run, a one-line summary
 * with a "How it works" expander afterwards (UX_SPEC §F8). Marks the intro as
 * seen when the drill actually starts.
 */
function drillIntro(container, trainerId, title, fullHtml, shortLine, startLabel, onStart) {
  const seen = Store.state.profile.settings.trainerIntroSeen || {};
  const isRepeat = !!seen[trainerId];
  container.innerHTML = "";
  const instr = el("p", { class: "drill-instruction", html: isRepeat ? shortLine : fullHtml });
  container.append(el("div", { class: "arena-top" }, el("span", null, title)), instr);
  if (isRepeat) {
    container.append(el("button", { class: "btn link", onclick: (e) => {
      instr.innerHTML = fullHtml;
      e.target.remove();
    } }, "How it works?"));
  }
  container.append(el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: () => {
    if (!seen[trainerId]) {
      Store.state.profile.settings.trainerIntroSeen[trainerId] = true;
      Store.save();
    }
    onStart();
  } }, startLabel)));
}

// --- timer registry so navigation can cancel drills cleanly ---
const ActiveTimers = new Set();
function dTimeout(fn, ms) { const id = setTimeout(() => { ActiveTimers.delete(id); fn(); }, ms); ActiveTimers.add(id); return id; }
function dInterval(fn, ms) { const id = setInterval(fn, ms); ActiveTimers.add(id); return id; }
function clearAllTimers() {
  for (const id of ActiveTimers) { clearTimeout(id); clearInterval(id); }
  ActiveTimers.clear();
  // Echo Recall (and any future speech drills) must stop when the user navigates away
  if (window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) {}
}

// ============================================================
const TRAINERS = [
  {
    id: "digitspan",
    name: "Digit Span",
    tag: "Working memory",
    tagClass: "",
    desc: "Digits appear one by one — hold them in your head and type them back. Your span grows with practice.",
    lowerIsBetter: false,
    unit: "digits",
    run(container, onDone) {
      let level = 4;
      const last = Store.lastDrill("digitspan");
      if (last && last.meta.nextLevel) level = last.meta.nextLevel;
      let maxReached = 0, failsAtLevel = 0;

      const round = () => {
        const digits = Array.from({ length: level }, () => randInt(10));
        container.innerHTML = "";
        const top = el("div", { class: "arena-top" }, el("span", null, "Digit Span"), el("span", null, `Level: ${level} digits`));
        const display = el("div", { class: "big-display" }, "");
        container.append(top, display, el("p", { class: "drill-instruction" }, "Memorize the digits as they appear…"));

        let i = 0;
        const showNext = () => {
          if (i < digits.length) {
            display.textContent = digits[i];
            i++;
            dTimeout(() => { display.textContent = ""; dTimeout(showNext, 250); }, 750);
          } else {
            askRecall(digits);
          }
        };
        dTimeout(showNext, 700);
      };

      const askRecall = (digits) => {
        container.innerHTML = "";
        const input = el("input", { class: "drill-input", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "type the digits…" });
        const submit = () => {
          const guess = input.value.replace(/\D/g, "");
          const correct = guess === digits.join("");
          if (correct) {
            maxReached = Math.max(maxReached, level);
            level++; failsAtLevel = 0;
            feedback(true, digits.join(" "));
          } else {
            failsAtLevel++;
            if (failsAtLevel >= 2) return finish();
            feedback(false, digits.join(" "));
          }
        };
        const btn = el("button", { class: "btn primary", onclick: submit }, "Check");
        input.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Digit Span"), el("span", null, `Level: ${level}`)),
          el("p", { class: "drill-instruction" }, el("b", null, "Type the digits you saw, in order.")),
          input, el("div", { class: "btn-row" }, btn)
        );
        input.focus();
      };

      const feedback = (ok, answer) => {
        container.innerHTML = "";
        container.append(
          el("div", { class: `feedback-banner ${ok ? "good" : "bad"}` }, ok ? "Correct! Moving up." : "Not quite — one more try at this level."),
          el("p", { class: "drill-instruction" }, "The sequence was: ", el("b", null, answer)),
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: round }, "Next round"))
        );
      };

      const finish = () => {
        const score = maxReached || level - 1;
        onDone(score, { nextLevel: Math.max(3, score), }, `Your digit span today: <b>${score} digits</b>. (Average adult: 5–9. This grows with daily practice.)`);
      };

      round();
    }
  },

  // ============================================================
  {
    id: "nback",
    name: "Dual N-Back",
    tag: "Working memory",
    tagClass: "purple",
    desc: "Track positions AND letters simultaneously, N steps back. The most researched working-memory exercise.",
    lowerIsBetter: false,
    unit: "% accuracy",
    run(container, onDone) {
      let n = 2;
      const last = Store.lastDrill("nback");
      if (last && last.meta.nextLevel) n = last.meta.nextLevel;
      const LETTERS = ["C", "H", "K", "L", "Q", "R", "S", "T"];
      const TRIALS = 20 + n;

      // build sequence with planted matches (~30% each channel)
      const seq = [];
      for (let i = 0; i < TRIALS; i++) {
        let pos = randInt(9), letter = LETTERS[randInt(LETTERS.length)];
        if (i >= n) {
          if (Math.random() < 0.3) pos = seq[i - n].pos;
          if (Math.random() < 0.3) letter = seq[i - n].letter;
        }
        seq.push({ pos, letter });
      }

      let idx = -1, posHits = 0, posFalse = 0, letHits = 0, letFalse = 0, posTargets = 0, letTargets = 0;
      let clickedPos = false, clickedLet = false;

      const start = () => {
        container.innerHTML = "";
        const grid = el("div", { class: "nback-grid" });
        const cells = [];
        for (let i = 0; i < 9; i++) { const c = el("div", { class: "nback-cell" }); cells.push(c); grid.appendChild(c); }
        const letterBox = el("div", { class: "nback-letter" }, "");
        const status = el("span", null, `Trial 0/${TRIALS}`);
        const touch = UI.isTouch();
        const posBtn = el("button", { class: "btn" }, touch ? "Position match" : "Position match (A)");
        const letBtn = el("button", { class: "btn" }, touch ? "Letter match" : "Letter match (L)");

        const judge = (channel, btn) => {
          if (idx < n) return;
          const isMatch = channel === "pos" ? seq[idx].pos === seq[idx - n].pos : seq[idx].letter === seq[idx - n].letter;
          const already = channel === "pos" ? clickedPos : clickedLet;
          if (already) return;
          if (channel === "pos") clickedPos = true; else clickedLet = true;
          if (isMatch) { channel === "pos" ? posHits++ : letHits++; btn.classList.add("hit"); }
          else { channel === "pos" ? posFalse++ : letFalse++; btn.classList.add("miss"); }
          dTimeout(() => btn.classList.remove("hit", "miss"), 400);
        };
        posBtn.addEventListener("click", () => judge("pos", posBtn));
        letBtn.addEventListener("click", () => judge("let", letBtn));
        const keyHandler = e => {
          if (e.key === "a" || e.key === "A") judge("pos", posBtn);
          if (e.key === "l" || e.key === "L") judge("let", letBtn);
        };
        document.addEventListener("keydown", keyHandler);

        container.append(
          el("div", { class: "arena-top" }, el("span", null, `Dual ${n}-Back`), status),
          grid, letterBox,
          el("div", { class: "nback-controls" + (touch ? " pinned" : "") }, posBtn, letBtn),
          el("p", { class: "drill-instruction" }, `Press when the position or letter equals the one from ${n} steps ago.`)
        );

        const step = () => {
          idx++;
          if (idx >= TRIALS) {
            document.removeEventListener("keydown", keyHandler);
            return finish();
          }
          if (idx >= n) {
            if (seq[idx].pos === seq[idx - n].pos) posTargets++;
            if (seq[idx].letter === seq[idx - n].letter) letTargets++;
          }
          clickedPos = false; clickedLet = false;
          cells.forEach(c => c.classList.remove("lit"));
          status.textContent = `Trial ${idx + 1}/${TRIALS}`;
          cells[seq[idx].pos].classList.add("lit");
          letterBox.textContent = seq[idx].letter;
          if (window.speechSynthesis) {
            try {
              const u = new SpeechSynthesisUtterance(seq[idx].letter);
              u.rate = 1.1; u.volume = 0.9;
              speechSynthesis.speak(u);
            } catch (e) { /* audio optional */ }
          }
          dTimeout(() => { cells[seq[idx].pos] && cells[seq[idx].pos].classList.remove("lit"); }, 1600);
          dTimeout(step, 2400);
        };
        step();
      };

      const finish = () => {
        const targets = posTargets + letTargets;
        const hits = posHits + letHits, falses = posFalse + letFalse;
        const acc = targets === 0 ? 100 : Math.max(0, Math.round(100 * (hits - falses * 0.5) / targets));
        let nextLevel = n;
        let note = "";
        if (acc >= 80 && targets >= 4) { nextLevel = n + 1; note = `Excellent — next session starts at <b>${nextLevel}-back</b>.`; }
        else if (acc < 40 && n > 2) { nextLevel = n - 1; note = `Next session steps back to <b>${nextLevel}-back</b> to rebuild.`; }
        else note = `Staying at <b>${n}-back</b>. Push for 80%+ to level up.`;
        onDone(acc, { level: n, nextLevel },
          `Accuracy at ${n}-back: <b>${acc}%</b> (matches caught: ${hits}/${targets}, false alarms: ${falses}). ${note}`);
      };

      // intro screen (collapses after the first run)
      const keyHint = UI.isTouch() ? "" : " (or key <b>A</b>)";
      const keyHintL = UI.isTouch() ? "" : " (or key <b>L</b>)";
      drillIntro(container, "nback", `Dual ${n}-Back`,
        `A square lights up and a letter is spoken, every 2.4 seconds.<br><br>
         Press <b>Position match</b>${keyHint} when the square is in the same place as <b>${n} steps ago</b>.<br>
         Press <b>Letter match</b>${keyHintL} when the letter is the same as <b>${n} steps ago</b>.<br><br>
         Both can match at once. It feels hard — that's the point.`,
        `Match position or letter against <b>${n} steps ago</b>.`,
        "Start", start);
    }
  },

  // ============================================================
  {
    id: "schulte",
    name: "Focus Grid",
    tag: "Attention & speed",
    tagClass: "green",
    desc: "Find 1 to 25 in order as fast as you can. Trains sustained attention and peripheral vision. Keep your eyes on the center!",
    lowerIsBetter: true,
    unit: "seconds",
    run(container, onDone) {
      const numbers = shuffle(Array.from({ length: 25 }, (_, i) => i + 1));
      let next = 1, startTime = null, errors = 0;
      container.innerHTML = "";
      const status = el("span", null, "Find: 1");
      const timeLbl = el("span", null, "0.0s");
      const grid = el("div", { class: "schulte" });
      let timerId = null;

      numbers.forEach(num => {
        const b = el("button", null, String(num));
        b.addEventListener("click", () => {
          if (startTime === null) return;
          if (num === next) {
            b.classList.add("done");
            next++;
            status.textContent = next <= 25 ? `Find: ${next}` : "Done!";
            if (next > 25) {
              clearInterval(timerId); ActiveTimers.delete(timerId);
              const secs = Math.round((performance.now() - startTime) / 100) / 10;
              const best = Store.bestDrill ? null : null;
              onDone(secs, { errors },
                `Grid cleared in <b>${secs}s</b> with ${errors} wrong taps. (Under 40s is good; under 25s is excellent.)`);
            }
          } else {
            errors++;
            b.classList.add("wrong");
            dTimeout(() => b.classList.remove("wrong"), 300);
          }
        });
        grid.appendChild(b);
      });

      const begin = () => {
        startTime = performance.now();
        timerId = dInterval(() => { timeLbl.textContent = ((performance.now() - startTime) / 1000).toFixed(1) + "s"; }, 100);
        overlay.remove();
      };
      const overlay = el("div", { class: "btn-row" }, el("button", { class: "btn primary big", onclick: begin }, "Start timer"));

      container.append(
        el("div", { class: "arena-top" }, status, timeLbl),
        el("p", { class: "drill-instruction" }, "Tap the numbers ", el("b", null, "1 → 25 in order"), ", as fast as possible. Try to keep your gaze near the center and use peripheral vision."),
        grid, overlay
      );
    }
  },

  // ============================================================
  {
    id: "wordrecall",
    name: "Word Recall",
    tag: "Encoding & recall",
    tagClass: "amber",
    desc: "Study a list of words, then write back every one you remember. Trains deliberate encoding — the skill behind remembering what you read and hear.",
    lowerIsBetter: false,
    unit: "words",
    run(container, onDone) {
      const words = sample(WORD_POOL, 12);
      let secondsLeft = 45;
      container.innerHTML = "";
      const timeLbl = el("span", null, `${secondsLeft}s`);
      const list = el("div", { class: "big-display", style: "font-size:22px;letter-spacing:1px;line-height:1.9;max-width:560px;flex-wrap:wrap;justify-content:center;display:flex;gap:8px 22px;" },
        ...words.map(w => el("span", null, w)));

      const toRecall = () => {
        clearAllTimers();
        container.innerHTML = "";
        const input = el("textarea", { class: "drill-input", placeholder: "type every word you remember, separated by spaces or new lines…" });
        const submit = () => {
          const guessed = new Set(input.value.toLowerCase().split(/[\s,;]+/).filter(Boolean));
          const correct = words.filter(w => guessed.has(w)).length;
          onDone(correct, { total: words.length },
            `You recalled <b>${correct} / ${words.length}</b> words. ` +
            (correct >= 10 ? "Outstanding encoding!" : correct >= 7 ? "Solid — try linking words into a silly story next time; it works." : "Tip: don't re-read the list — build one absurd story connecting all the words. Recall will jump."));
        };
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Word Recall")),
          el("p", { class: "drill-instruction" }, el("b", null, "Write every word you remember."), " Order doesn't matter."),
          input,
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: submit }, "Check"))
        );
        input.focus();
      };

      dInterval(() => {
        secondsLeft--;
        timeLbl.textContent = `${secondsLeft}s`;
        if (secondsLeft <= 0) toRecall();
      }, 1000);

      container.append(
        el("div", { class: "arena-top" }, el("span", null, "Word Recall — memorize"), timeLbl),
        el("p", { class: "drill-instruction" }, "Memorize these ", el("b", null, "12 words"), ". Pro strategy: chain them into one vivid, ridiculous story."),
        list,
        el("div", { class: "btn-row" }, el("button", { class: "btn", onclick: toRecall }, "I'm ready — test me"))
      );
    }
  },

  // ============================================================
  {
    id: "echorecall",
    name: "Echo Recall",
    tag: "Listening memory",
    tagClass: "purple",
    desc: "Words are spoken aloud — nothing on screen. Hold them by ear alone, then write them back. Trains learning from what you HEAR.",
    lowerIsBetter: false,
    unit: "words",
    run(container, onDone) {
      const hasSpeech = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
      const words = sample(WORD_POOL, 8);

      const toRecall = () => {
        clearAllTimers();
        if (hasSpeech) try { speechSynthesis.cancel(); } catch (e) {}
        container.innerHTML = "";
        const input = el("textarea", { class: "drill-input", placeholder: "type every word you heard, in any order…" });
        const submit = () => {
          const guessed = new Set(input.value.toLowerCase().split(/[\s,;]+/).filter(Boolean));
          const correct = words.filter(w => guessed.has(w)).length;
          onDone(correct, { total: words.length },
            `You caught <b>${correct} / ${words.length}</b> spoken words. ` +
            (correct >= 6 ? "Excellent ear — this is the skill behind following lectures and meetings." :
              "Tip: echo each word silently right after hearing it, and picture it — hearing alone doesn't encode; attention does."));
        };
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Echo Recall")),
          el("p", { class: "drill-instruction" }, el("b", null, "Write every word you heard."), " Order doesn't matter."),
          input,
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: submit }, "Check"))
        );
        input.focus();
      };

      const play = () => {
        container.innerHTML = "";
        const status = el("span", null, `Word 0/${words.length}`);
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Echo Recall — listen"), status),
          el("div", { class: "big-display" }, "🔊"),
          el("p", { class: "drill-instruction" }, "Eyes off the screen if you can. Echo each word in your head as you hear it.")
        );
        let i = 0;
        const speakNext = () => {
          if (i >= words.length) return dTimeout(toRecall, 1200);
          status.textContent = `Word ${i + 1}/${words.length}`;
          const u = new SpeechSynthesisUtterance(words[i]);
          u.rate = 0.9; u.volume = 1;
          i++;
          let advanced = false;
          const advance = () => { if (!advanced) { advanced = true; dTimeout(speakNext, 900); } };
          u.onend = advance;
          dTimeout(advance, 4000); // safety net: some engines never fire onend
          speechSynthesis.speak(u);
        };
        speakNext();
      };

      // fallback for browsers without speech synthesis: brief visual flash per word
      const playVisual = () => {
        container.innerHTML = "";
        const display = el("div", { class: "big-display", style: "font-size:34px;letter-spacing:2px;" }, "");
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Echo Recall (visual fallback)")),
          display,
          el("p", { class: "drill-instruction" }, "Speech isn't available in this browser — words flash briefly instead.")
        );
        let i = 0;
        const next = () => {
          if (i >= words.length) return dTimeout(toRecall, 800);
          display.textContent = words[i];
          i++;
          dTimeout(() => { display.textContent = ""; dTimeout(next, 350); }, 1100);
        };
        next();
      };

      // sound check before playing: if no voices ever become available,
      // fall back to visual mode VISIBLY instead of silently playing nothing.
      const startWithSoundCheck = () => {
        if (!hasSpeech) return playVisual();
        const voices = speechSynthesis.getVoices();
        if (voices.length) return play();
        let started = false;
        const go = () => { if (!started) { started = true; play(); } };
        speechSynthesis.onvoiceschanged = go;
        dTimeout(() => {
          if (started) return;
          started = true;
          container.innerHTML = "";
          container.append(
            el("div", { class: "feedback-banner info" }, "No speech voice is available in this browser — switching to visual mode (words flash briefly instead)."),
            el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: playVisual }, "Continue in visual mode")));
        }, 700);
      };

      drillIntro(container, "echorecall", "Echo Recall",
        `<b>${words.length} words</b> will be spoken aloud, one by one. Nothing appears on screen — your ears do all the work.<br><br>
         Turn your sound on. Echo each word in your head and chain them into a story, exactly like Word Recall — just through a different door.`,
        `<b>${words.length} spoken words</b>, ears only — sound on.`,
        "Start listening", startWithSoundCheck);
    }
  },

  // ============================================================
  {
    id: "names",
    name: "Names & Details",
    tag: "Everyday memory",
    tagClass: "",
    desc: "Meet four people, then get quizzed on their names, jobs, and details — exactly like real life, minus the awkwardness.",
    lowerIsBetter: false,
    unit: "%",
    run(container, onDone) {
      const names = sample(PEOPLE_NAMES, 4);
      const jobs = sample(PEOPLE_JOBS, 4);
      const cities = sample(PEOPLE_CITIES, 4);
      const hobbies = sample(PEOPLE_HOBBIES, 4);
      const avatars = sample(PEOPLE_AVATARS, 4);
      const people = names.map((name, i) => ({ name, job: jobs[i], city: cities[i], hobby: hobbies[i], avatar: avatars[i] }));

      // build questions
      const qs = [];
      const p1 = people[randInt(4)];
      qs.push({ q: `Who is the ${p1.job}?`, correct: p1.name, options: names });
      const p2 = people[randInt(4)];
      qs.push({ q: `What is ${p2.name}'s job?`, correct: p2.job, options: jobs });
      const p3 = people[randInt(4)];
      qs.push({ q: `Where is ${p3.name} from?`, correct: p3.city, options: cities });
      const p4 = people[randInt(4)];
      qs.push({ q: `Who loves ${p4.hobby}?`, correct: p4.name, options: names });
      const p5 = people[randInt(4)];
      qs.push({ q: `What is ${p5.name}'s hobby?`, correct: p5.hobby, options: hobbies });

      let qi = 0, right = 0, secondsLeft = 50;

      const quiz = () => {
        clearAllTimers();
        if (qi >= qs.length) {
          const pct = Math.round(100 * right / qs.length);
          return onDone(pct, { right, total: qs.length },
            `You got <b>${right} / ${qs.length}</b> (${pct}%). ` +
            (pct >= 80 ? "You'd crush a networking event." : "Tip: when you meet someone, repeat their name out loud and link it to a vivid image — 'Sara the surgeon sewing'."));
        }
        const q = qs[qi];
        container.innerHTML = "";
        const choices = el("div", { class: "choices" });
        shuffle(q.options).forEach(opt => {
          const b = el("button", { class: "btn" }, opt);
          b.addEventListener("click", () => {
            if (opt === q.correct) { right++; b.classList.add("correct"); }
            else b.classList.add("incorrect");
            [...choices.children].forEach(c => c.disabled = true);
            [...choices.children].find(c => c.textContent === q.correct).classList.add("correct");
            dTimeout(() => { qi++; quiz(); }, 900);
          });
          choices.appendChild(b);
        });
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Names & Details"), el("span", null, `Question ${qi + 1}/${qs.length}`)),
          el("p", { class: "drill-instruction" }, el("b", null, q.q)),
          choices
        );
      };

      // study phase
      container.innerHTML = "";
      const timeLbl = el("span", null, `${secondsLeft}s`);
      dInterval(() => {
        secondsLeft--;
        timeLbl.textContent = `${secondsLeft}s`;
        if (secondsLeft <= 0) quiz();
      }, 1000);
      container.append(
        el("div", { class: "arena-top" }, el("span", null, "Names & Details — meet them"), timeLbl),
        el("p", { class: "drill-instruction" }, "You just met these four people. ", el("b", null, "Link each name to an image"), " (e.g. picture the job being done by the person)."),
        el("div", { class: "people-row" },
          ...people.map(p => el("div", { class: "person" },
            el("div", { class: "avatar" }, p.avatar),
            el("b", null, p.name),
            el("div", null, el("span", null, "Job: "), p.job),
            el("div", null, el("span", null, "From: "), p.city),
            el("div", null, el("span", null, "Loves: "), p.hobby)
          ))),
        el("div", { class: "btn-row" }, el("button", { class: "btn", onclick: quiz }, "I'm ready — quiz me"))
      );
    }
  },

  // ============================================================
  {
    id: "detailflash",
    name: "Detail Flash",
    tag: "Presence & detail",
    tagClass: "green",
    desc: "A scene flashes for a few seconds — then you're grilled on the details. Trains the habit of truly SEEING what's in front of you.",
    lowerIsBetter: false,
    unit: "%",
    run(container, onDone) {
      const items = sample(FLASH_EMOJI, 10);
      const cells = Array(16).fill(null);
      const positions = sample(Array.from({ length: 16 }, (_, i) => i), 10);
      positions.forEach((p, i) => cells[p] = items[i]);

      const absent = FLASH_EMOJI.filter(e => !items.includes(e));

      const qs = [];
      // presence question
      qs.push({ q: "Which of these WAS in the scene?", correct: items[randInt(items.length)], options: null, makeOpts: c => shuffle([c, ...sample(absent, 3)]) });
      // absence question
      qs.push({ q: "Which of these was NOT in the scene?", correct: absent[randInt(absent.length)], options: null, makeOpts: c => shuffle([c, ...sample(items, 3)]) });
      // position question
      const posIdx = positions[randInt(positions.length)];
      const row = Math.floor(posIdx / 4) + 1, col = (posIdx % 4) + 1;
      qs.push({ q: `What was in row ${row}, column ${col}?`, correct: cells[posIdx], options: null, makeOpts: c => shuffle([c, ...sample(items.filter(i => i !== c), 2), sample(absent, 1)[0]]) });
      // count question
      const count = items.length;
      qs.push({ q: "How many items were in the scene?", correct: String(count), options: null, makeOpts: c => shuffle([c, String(count - 1), String(count + 1), String(count + 2)]) });

      let qi = 0, right = 0, secondsLeft = 8;

      const quiz = () => {
        clearAllTimers();
        if (qi >= qs.length) {
          const pct = Math.round(100 * right / qs.length);
          return onDone(pct, { right, total: qs.length },
            `Observation score: <b>${right} / ${qs.length}</b> (${pct}%). ` +
            (pct >= 75 ? "Sherlock-level noticing." : "Next flash, scan systematically — left to right, row by row — instead of letting your eyes wander."));
        }
        const q = qs[qi];
        container.innerHTML = "";
        const choices = el("div", { class: "choices" });
        q.makeOpts(q.correct).forEach(opt => {
          const b = el("button", { class: "btn", style: "font-size:20px;" }, opt);
          b.addEventListener("click", () => {
            if (opt === q.correct) { right++; b.classList.add("correct"); }
            else b.classList.add("incorrect");
            [...choices.children].forEach(c => c.disabled = true);
            const correctBtn = [...choices.children].find(c => c.textContent === q.correct);
            if (correctBtn) correctBtn.classList.add("correct");
            dTimeout(() => { qi++; quiz(); }, 900);
          });
          choices.appendChild(b);
        });
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Detail Flash"), el("span", null, `Question ${qi + 1}/${qs.length}`)),
          el("p", { class: "drill-instruction" }, el("b", null, q.q)),
          choices
        );
      };

      const show = () => {
        container.innerHTML = "";
        const timeLbl = el("span", null, `${secondsLeft}s`);
        const grid = el("div", { class: "flash-grid" });
        cells.forEach(c => grid.appendChild(el("div", { class: "flash-cell" }, c || "")));
        dInterval(() => {
          secondsLeft--;
          timeLbl.textContent = `${secondsLeft}s`;
          if (secondsLeft <= 0) quiz();
        }, 1000);
        container.append(
          el("div", { class: "arena-top" }, el("span", null, "Detail Flash — LOOK"), timeLbl),
          el("p", { class: "drill-instruction" }, el("b", null, "Absorb everything."), " Positions, items, count."),
          grid
        );
      };

      drillIntro(container, "detailflash", "Detail Flash",
        "A scene of items will flash for <b>8 seconds</b>.<br>Then you'll be asked what was there, what wasn't, where things were, and how many.<br><br>This is presence training: total attention, right now.",
        "<b>8-second flash</b>, then questions on items, positions, and count.",
        "Flash it", show);
    }
  }
];

const TRAINER_BY_ID = Object.fromEntries(TRAINERS.map(t => [t.id, t]));
// Session composer categories (coach.js picks one drill per category)
const MEMORY_TRAINERS = ["digitspan", "nback", "wordrecall", "echorecall"];
const FOCUS_TRAINERS = ["schulte", "detailflash", "names"];
