/**
 * knowledge.js — The knowledge half of the app.
 *
 * Renders the deck list / deck browser, the flashcard review flow (grading via
 * SRS.grade), and the Feynman concept studio. The review flow is reused by the
 * daily session and the onboarding mini-review through startReview()'s
 * optional onFinish/cap parameters.
 *
 * UX contract: destructive actions use UI.undoToast (optimistic + undo), never
 * confirm(). Review grading supports a 3-second undo. Card reveal and advance
 * are animated (reveal-in / card-exit / card-enter classes).
 */

const Knowledge = {
  // ---------- deck list view ----------
  renderLearnView(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "My Knowledge"),
      el("p", { class: "subtitle reading", html:
        `Your <b>captures and processing</b> are the center — cards you chose to keep from your actual life.
         Seeded decks (AWS, geography, places, Egypt) are optional warm-up material; suspend them from the ⋯ menu if they aren't your goals.` })
    );

    const dueAll = Store.dueCards().length;
    const backlog = Store.backlogCount();
    const btnRow = el("div", { class: "btn-row mb-12", style: "margin-top:0;" },
      el("button", { class: "btn primary", onclick: () => dueAll ? Knowledge.startReview(root, null) : null, ...(dueAll ? {} : { disabled: "true" }) },
        dueAll ? `Review due cards (${dueAll})` : "No cards due right now"),
      el("button", { class: "btn", onclick: () => Knowledge.addCardModal() }, "Add card"),
      el("button", { class: "btn", onclick: () => Knowledge.addConceptModal() }, "Add concept")
    );
    root.append(btnRow);
    if (backlog > 0) {
      root.append(el("p", { class: "subtitle mb-16" },
        `${backlog} new cards are queued — up to ${Store.state.profile.settings.newPerDay} join your reviews each day, so new material arrives at a pace memory can absorb.`));
    }

    // search across all cards
    const searchWrap = el("div", { class: "mb-24 reading" });
    const searchInput = el("input", { class: "drill-input", style: "text-align:left;width:100%;", placeholder: "Search all cards…" });
    const searchResults = el("div", { class: "mt-12" });
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      searchResults.innerHTML = "";
      if (q.length < 2) return;
      const hits = Store.state.cards.filter(c =>
        c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)).slice(0, 30);
      if (!hits.length) { searchResults.append(el("p", { class: "subtitle" }, "No matches.")); return; }
      for (const c of hits) searchResults.append(Knowledge.cardRow(c, () => Knowledge.renderLearnView(root)));
    });
    searchWrap.append(searchInput, searchResults);
    root.append(searchWrap);

    // ---- decks (active first, suspended collapsed below) ----
    root.append(el("h2", null, "Decks"));
    const decks = Store.decks();
    const active = decks.filter(d => !d.suspended);
    const suspended = decks.filter(d => d.suspended);
    for (const d of active) root.append(Knowledge.deckRow(root, d));
    if (suspended.length) {
      const wrap = el("div", { style: "display:none;" });
      for (const d of suspended) wrap.append(Knowledge.deckRow(root, d));
      const toggle = el("button", { class: "btn link", onclick: () => {
        const open = wrap.style.display !== "none";
        wrap.style.display = open ? "none" : "block";
        toggle.textContent = open ? `Suspended decks (${suspended.length})` : "Hide suspended";
      } }, `Suspended decks (${suspended.length})`);
      root.append(toggle, wrap);
    }

    // ---- Feynman concepts ----
    root.append(el("h2", null, "Feynman concepts"));
    if (Store.state.concepts.length === 0) {
      root.append(el("div", { class: "empty-note reading", html:
        `No concepts yet. A <b>concept</b> is something you want to deeply understand, not just memorize —
        e.g. "How VPC routing works" or "Why the Suez Canal matters economically".<br><br>
        You write an explanation in your own words; days later the app asks you to explain it again from scratch, then shows you your old version. Gaps become impossible to hide.<br><br>
        <i>Need inspiration? Try: "${FEYNMAN_STARTERS[randInt(FEYNMAN_STARTERS.length)]}"</i>` }));
    } else {
      for (const c of Store.state.concepts) {
        const isDue = c.due <= todayStr();
        const row = el("div", { class: "deck-row" },
          el("div", null,
            el("div", { class: "t-strong t-hi" }, c.title),
            el("div", { class: "meta" }, `${c.history.length} explanation${c.history.length > 1 ? "s" : ""} · next: ${isDue ? "now" : c.due}`)
          ),
          el("div", { class: "row" },
            isDue ? el("button", { class: "btn small primary", onclick: e => { e.stopPropagation(); Knowledge.reviewConcept(root, c); } }, "Explain again") : el("span", { class: "due-badge zero" }, "scheduled"),
            el("button", { class: "icon-btn danger-hover", title: "Delete concept", onclick: e => {
              e.stopPropagation();
              const idx = Store.state.concepts.indexOf(c);
              Store.deleteConcept(c.id);
              Knowledge.renderLearnView(root);
              UI.undoToast(`Concept "${c.title}" deleted.`, () => {
                Store.state.concepts.splice(Math.min(idx, Store.state.concepts.length), 0, c);
                Store.save();
                Knowledge.renderLearnView(root);
              });
            } }, UI.icon("trash", "sm"))
          )
        );
        row.addEventListener("click", () => Knowledge.reviewConcept(root, c, true));
        root.append(row);
      }
    }
  },

  /** One deck row with composition bar and overflow menu. */
  deckRow(root, d) {
    const comp = Store.deckComposition(d.name);
    const total = Math.max(1, comp.newC + comp.learning + comp.mature);
    const bar = el("div", { class: "deck-bar", title: `${comp.newC} new · ${comp.learning} learning · ${comp.mature} mature` },
      el("div", { class: "seg-new", style: `width:${100 * comp.newC / total}%;` }),
      el("div", { class: "seg-learning", style: `width:${100 * comp.learning / total}%;` }),
      el("div", { class: "seg-mature", style: `width:${100 * comp.mature / total}%;` }));

    const moreBtn = el("button", { class: "icon-btn", title: "Deck options", "aria-label": "Deck options" }, UI.icon("more", "sm"));
    moreBtn.addEventListener("click", e => {
      e.stopPropagation();
      UI.menu(moreBtn, [
        { label: "Rename", icon: "edit", onclick: () => Knowledge.renameDeckModal(root, d.name) },
        d.suspended
          ? { label: "Resume scheduling", icon: "play", onclick: () => { Store.resumeDeck(d.name); Knowledge.renderLearnView(root); UI.toast(`${d.name} is back in rotation.`, { kind: "good" }); } }
          : { label: "Suspend deck", icon: "archive", onclick: () => {
              Store.suspendDeck(d.name);
              Knowledge.renderLearnView(root);
              UI.undoToast(`${d.name} suspended — cards kept, scheduling paused.`, () => {
                Store.resumeDeck(d.name);
                Knowledge.renderLearnView(root);
              });
            } },
        { label: "Delete deck", icon: "trash", danger: true, onclick: () => {
            const removed = Store.deleteDeck(d.name);
            Knowledge.renderLearnView(root);
            UI.undoToast(`Deck "${d.name}" deleted (${removed.length} cards).`, () => {
              Store.restoreCards(removed);
              Knowledge.renderLearnView(root);
            });
          } }
      ]);
    });

    const row = el("div", { class: "deck-row" + (d.suspended ? " suspended" : "") },
      el("div", { class: "flex1" },
        el("div", { class: "t-strong t-hi" }, d.name),
        el("div", { class: "meta" }, `${d.total} cards${d.suspended ? " · suspended" : ""}`),
        bar
      ),
      el("div", { class: "row" },
        d.suspended ? null : el("span", { class: `due-badge ${d.due ? "" : "zero"}` }, d.due ? `${d.due} due` : "done for today"),
        moreBtn)
    );
    row.addEventListener("click", () => Knowledge.renderDeckView(root, d.name));
    return row;
  },

  renameDeckModal(root, oldName) {
    const input = el("input", { class: "drill-input", style: "width:100%;text-align:left;", value: oldName });
    const modal = el("div", { class: "modal" },
      el("h3", null, "Rename deck"),
      el("div", { class: "field" }, el("label", null, "Deck name"), input),
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => {
          if (!UI.requireText(input, 1, "Deck needs a name.")) return;
          Store.renameDeck(oldName, input.value.trim());
          App.closeModal();
          Knowledge.renderLearnView(root);
          UI.toast("Deck renamed.", { kind: "good" });
        } }, "Rename"),
        el("button", { class: "btn", onclick: App.closeModal }, "Cancel")));
    App.openModal(modal);
    input.focus();
    input.select();
  },

  // ---------- single deck browser ----------
  renderDeckView(root, deckName) {
    root.innerHTML = "";
    const cards = Store.state.cards.filter(c => c.deck === deckName);
    const due = cards.filter(c => c.due <= todayStr()).length;
    root.append(
      el("button", { class: "btn small", onclick: () => Knowledge.renderLearnView(root) }, UI.icon("chevronLeft", "sm"), "Back"),
      el("h1", { class: "mt-16" }, deckName),
      el("p", { class: "subtitle" }, `${cards.length} cards · ${due} due today${Store.isDeckSuspended(deckName) ? " · suspended" : ""}`),
      el("div", { class: "btn-row mb-20", style: "margin-top:0;" },
        el("button", { class: "btn primary", onclick: () => due ? Knowledge.startReview(root, deckName) : null, ...(due ? {} : { disabled: "true" }) }, due ? `Review ${due} due` : "Nothing due"),
        el("button", { class: "btn", onclick: () => Knowledge.addCardModal(deckName) }, "Add card")
      )
    );
    for (const c of cards) {
      root.append(Knowledge.cardRow(c, () => Knowledge.renderDeckView(root, deckName)));
    }
  },

  /** One card in a list, with edit and delete controls. `onChange` re-renders the parent. */
  cardRow(c, onChange) {
    return el("div", { class: "card-list-item" },
      el("div", { class: "flex1" },
        el("div", { class: "q" }, c.front),
        el("div", { class: "a" }, c.back),
        el("div", { class: "a t-cap mt-4" },
          `${c.deck} · ${c.intro ? `next review ${c.due} · interval ${c.interval}d` : "new — not introduced yet"}`)
      ),
      el("div", { class: "row", style: "gap:0;flex-shrink:0;" },
        el("button", { class: "icon-btn", title: "Edit card", onclick: () => Knowledge.addCardModal(c.deck, c, onChange) }, UI.icon("edit", "sm")),
        el("button", { class: "icon-btn danger-hover", title: "Delete card", onclick: () => {
          Store.deleteCard(c.id);
          onChange();
          UI.undoToast("Card deleted.", () => {
            Store.restoreCards([c]);
            onChange();
          });
        } }, UI.icon("trash", "sm")))
    );
  },

  // ---------- review flow ----------
  /**
   * Reviews due cards with animated reveal/advance and a 3-second grade undo.
   * deckName null = all decks. onFinish optional (session / onboarding).
   */
  startReview(root, deckName, onFinish, cap) {
    let queue = Store.dueCards();
    if (deckName) queue = queue.filter(c => c.deck === deckName);
    queue = shuffle(queue);
    if (cap) queue = queue.slice(0, cap);
    let i = 0, done = 0;
    let lastAction = null; // {card, prev, grade, undoTimer}
    document.body.classList.add("has-pinned-bar");

    const finish = () => {
      document.body.classList.remove("has-pinned-bar");
      Store.logReviews(done);
      if (onFinish) return onFinish(done);
      root.innerHTML = "";
      root.append(
        el("div", { class: "review-card" },
          el("div", { style: "color:var(--green);" }, UI.checkDraw(44)),
          el("div", { class: "front" }, `Review complete — ${done} cards`),
          el("p", { class: "drill-instruction" }, "Each of those just moved further into long-term memory."),
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: () => Knowledge.renderLearnView(root) }, "Back to Knowledge"))
        )
      );
      App.refreshSidebar();
    };

    /** Restore the previous grade's card state (shared by mid-queue + last-card undo). */
    const undoLast = () => {
      const a = lastAction;
      if (!a) return;
      clearTimeout(a.undoTimer);
      Object.assign(a.card, a.prev);
      Store.popReviewOutcome();
      if (a.grade === 0 && queue[queue.length - 1] === a.card) queue.pop();
      Store.save();
      done--; i--;
      lastAction = null;
      show();
    };

    /** After the last grade: hold 3s with Undo before finishing (UX_SPEC F2). */
    const finishWithUndo = () => {
      root.innerHTML = "";
      const undoSlot = el("div");
      const undoBtn = el("button", { class: "btn link row" }, UI.icon("undo", "sm"), "Undo last grade");
      undoBtn.addEventListener("click", () => {
        clearTimeout(hold);
        undoLast();
      });
      undoSlot.append(undoBtn);
      lastAction.undoTimer = setTimeout(() => {
        lastAction = null;
        if (undoSlot.isConnected) undoSlot.innerHTML = "";
      }, 3000);
      root.append(
        el("div", { class: "review-topline" },
          el("span", { class: "t-cap t-dim num-font" }, `${done} / ${queue.length}`),
          undoSlot),
        el("div", { class: "review-card" },
          el("div", { style: "color:var(--green);" }, UI.checkDraw(40)),
          el("div", { class: "front" }, `${done} cards reviewed`),
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => { clearTimeout(hold); lastAction = null; finish(); } }, "Continue")))
      );
      const hold = setTimeout(() => { lastAction = null; finish(); }, 3000);
    };

    const show = (entering) => {
      if (i >= queue.length) return lastAction ? finishWithUndo() : finish();
      const card = queue[i];
      root.innerHTML = "";

      // topline: counter + undo slot
      const undoSlot = el("div");
      if (lastAction) {
        const undoBtn = el("button", { class: "btn link row" }, UI.icon("undo", "sm"), "Undo grade");
        undoBtn.addEventListener("click", undoLast);
        undoSlot.append(undoBtn);
        lastAction.undoTimer = setTimeout(() => {
          lastAction = null;
          if (undoSlot.isConnected) undoSlot.innerHTML = "";
        }, 3000);
      }
      root.append(el("div", { class: "review-topline" },
        el("span", { class: "t-cap t-dim num-font" }, `${i + 1} / ${queue.length}`),
        undoSlot));

      const reviewBox = el("div", { class: "review-card" + (entering ? " card-enter" : "") },
        el("div", { class: "deck-label" }, card.deck + (card.intro ? "" : " · NEW")),
        el("div", { class: "front" }, card.front)
      );
      const revealBtn = el("button", { class: "btn primary big", onclick: reveal }, "Show answer");
      const shownAt = performance.now();
      let latencyMs = null;

      function reveal() {
        latencyMs = performance.now() - shownAt;
        revealBtn.remove();
        const p = SRS.preview(card);
        const back = el("div", { class: "back reveal-in" }, card.back);
        const grades = el("div", { class: "grade-row pinned reveal-in" },
          gradeBtn("again", "Again", p.again, 0),
          gradeBtn("hard", "Hard", p.hard, 1),
          gradeBtn("good", "Good", p.good, 2),
          gradeBtn("easy", "Easy", p.easy, 3));
        reviewBox.append(back, grades);
      }

      function gradeBtn(cls, label, sub, g) {
        const b = el("button", { class: `btn ${cls}` }, label, el("span", { class: "sub" }, sub));
        b.addEventListener("click", () => {
          if (reviewBox.classList.contains("card-exit")) return; // ignore double taps mid-animation
          b.classList.add("chosen");
          const prev = { ef: card.ef, interval: card.interval, reps: card.reps, lapses: card.lapses, due: card.due, intro: card.intro };
          Store.markIntroduced(card);
          SRS.grade(card, g);
          Store.logReviewOutcome(card.deck, g, latencyMs);
          done++;
          if (g === 0) queue.push(card);
          lastAction = { card, prev, grade: g };
          reviewBox.classList.add("card-exit");
          dTimeout(() => { i++; show(true); }, 180);
        });
        return b;
      }

      reviewBox.append(revealBtn);
      root.append(reviewBox);
    };
    show();
  },

  // ---------- Feynman concept review ----------
  reviewConcept(root, concept, viewOnly, onFinish) {
    root.innerHTML = "";
    const last = concept.history[concept.history.length - 1];

    if (viewOnly && concept.due > todayStr()) {
      root.append(
        el("button", { class: "btn small", onclick: () => Knowledge.renderLearnView(root) }, UI.icon("chevronLeft", "sm"), "Back"),
        el("h1", { class: "mt-16" }, concept.title),
        el("p", { class: "subtitle" }, `Next re-explanation: ${concept.due}`),
        ...concept.history.slice().reverse().map(h =>
          el("div", { class: "mb-16" },
            el("p", { class: "subtitle mb-8" }, h.date),
            el("div", { class: "concept-history" }, h.text)))
      );
      return;
    }

    const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:160px;", placeholder: "Explain it from scratch, in plain words, as if teaching a smart 12-year-old. No peeking." });
    const submit = () => {
      if (!UI.requireText(input, 1, "Write the explanation first — that's the exercise.")) return;
      const text = input.value.trim();
      concept.history.push({ date: todayStr(), text });
      Store.save();
      root.innerHTML = "";
      root.append(
        el("h1", null, concept.title),
        el("p", { class: "subtitle" }, "Compare — did anything get lost or fuzzy since last time?"),
        el("h2", null, "Today"),
        el("div", { class: "concept-history", style: "color:var(--text);" }, text),
        el("h2", null, `Previous (${last.date})`),
        el("div", { class: "concept-history" }, last.text),
        el("h2", null, "How solid was it?"),
        el("div", { class: "btn-row" },
          el("button", { class: "btn danger", onclick: () => graded(0) }, "Shaky — resurface soon"),
          el("button", { class: "btn", onclick: () => graded(1) }, "Okay"),
          el("button", { class: "btn primary", onclick: () => graded(2) }, "Solid — space it out")
        )
      );
      const graded = g => {
        SRS.gradeConcept(concept, g);
        if (onFinish) return onFinish();
        Knowledge.renderLearnView(root);
        App.refreshSidebar();
      };
    };

    root.append(
      el("h1", null, concept.title),
      el("p", { class: "subtitle reading" }, `The Feynman test: explain it again, from memory. Your last explanation (${last.date}) stays hidden until you finish.`),
      input,
      el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: submit }, "Done — compare"))
    );
    input.focus();
  },

  // ---------- modals ----------
  /**
   * Add OR edit a card. Pass `editCard` to prefill and update instead of create;
   * `onSaved` (optional) re-renders the caller's list after saving.
   */
  addCardModal(presetDeck, editCard, onSaved) {
    const decks = Store.decks().map(d => d.name);
    if (!decks.includes("My Cards")) decks.push("My Cards");
    const modal = el("div", { class: "modal" },
      el("h3", null, editCard ? "Edit card" : "Add a card"),
      el("div", { class: "field" }, el("label", null, "Deck"),
        (() => {
          const s = el("select", { id: "nc-deck" });
          decks.forEach(d => { const o = el("option", null, d); if (d === (presetDeck || "My Cards")) o.selected = true; s.appendChild(o); });
          s.appendChild(el("option", { value: "__new__" }, "New deck…"));
          return s;
        })()),
      el("div", { class: "field", id: "nc-newdeck-wrap", style: "display:none;" }, el("label", null, "New deck name"), el("input", { id: "nc-newdeck", placeholder: "e.g. Spanish, Networking, People I met" })),
      el("div", { class: "field" }, el("label", null, "Front (question)"), el("textarea", { id: "nc-front", placeholder: "What is a VPC endpoint?" })),
      el("div", { class: "field" }, el("label", null, "Back (answer)"), el("textarea", { id: "nc-back", placeholder: "Private access to AWS services without touching the internet…" })),
      editCard ? null : el("div", { class: "field" },
        el("label", null, Coach.whyKeepPrompt()),
        el("input", { id: "nc-why", placeholder: "Optional — one sentence (trains curation; skip if in a hurry)" })),
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => {
          const sel = document.getElementById("nc-deck").value;
          const deckInput = document.getElementById("nc-newdeck");
          const frontInput = document.getElementById("nc-front");
          const backInput = document.getElementById("nc-back");
          const deck = sel === "__new__" ? deckInput.value.trim() : sel;
          if (sel === "__new__" && !deck) return UI.showError(deckInput, "Name the new deck.");
          if (!UI.requireText(frontInput, 1, "The card needs a question.")) return;
          if (!UI.requireText(backInput, 1, "The card needs an answer.")) return;
          const front = frontInput.value.trim();
          const back = backInput.value.trim();
          if (editCard) Store.updateCard(editCard.id, deck, front, back);
          else {
            Store.addCard(deck, front, back);
            const why = (document.getElementById("nc-why") || {}).value;
            Store.logCuration("keep", front, (why && why.trim()) || Coach.whyKeepPrompt(), null);
          }
          App.closeModal();
          UI.toast(editCard ? "Card updated." : "Card saved and scheduled.", { kind: "good" });
          if (onSaved) onSaved(); else App.rerenderActive();
        } }, editCard ? "Save changes" : "Save card"),
        el("button", { class: "btn", onclick: App.closeModal }, "Cancel"))
    );
    if (editCard) {
      modal.querySelector("#nc-front").value = editCard.front;
      modal.querySelector("#nc-back").value = editCard.back;
    }
    modal.querySelector("#nc-deck").addEventListener("change", e => {
      document.getElementById("nc-newdeck-wrap").style.display = e.target.value === "__new__" ? "block" : "none";
    });
    App.openModal(modal);
  },

  addConceptModal() {
    const modal = el("div", { class: "modal" },
      el("h3", null, "Add a concept (Feynman)"),
      el("p", { class: "subtitle mb-16" }, "Pick something you're studying that you want to UNDERSTAND deeply — then explain it in your own plain words."),
      el("div", { class: "field" }, el("label", null, "Concept"), el("input", { id: "ncc-title", placeholder: `e.g. "${FEYNMAN_STARTERS[randInt(FEYNMAN_STARTERS.length)]}"` })),
      el("div", { class: "field" }, el("label", null, "Your explanation — plain words, as if teaching a beginner"), el("textarea", { id: "ncc-text", style: "min-height:140px;" })),
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => {
          const titleInput = document.getElementById("ncc-title");
          const textInput = document.getElementById("ncc-text");
          if (!UI.requireText(titleInput, 1, "Name the concept.")) return;
          if (!UI.requireText(textInput, 1, "The first explanation is the starting line — write it now.")) return;
          Store.addConcept(titleInput.value.trim(), textInput.value.trim());
          App.closeModal();
          UI.toast("Concept saved — it resurfaces in 2 days.", { kind: "good" });
          App.rerenderActive();
        } }, "Save concept"),
        el("button", { class: "btn", onclick: App.closeModal }, "Cancel"))
    );
    App.openModal(modal);
  }
};
