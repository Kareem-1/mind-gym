/**
 * knowledge.js — The knowledge half of the app.
 *
 * Renders the deck list / deck browser, the flashcard review flow (grading via
 * SRS.grade), and the Feynman concept studio (write → resurface → compare →
 * self-grade via SRS.gradeConcept). The review flow is reused by the daily
 * session through the optional onFinish/cap parameters of startReview().
 */

const Knowledge = {
  // ---------- deck list view ----------
  renderLearnView(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "My Knowledge"),
      el("p", { class: "subtitle", html:
        `Your <b>captures and processing</b> are the center — cards you chose to keep from your actual life.
         Seeded decks (AWS, geography, places, Egypt) are optional warm-up material; archive or ignore them if they aren't your goals.` })
    );

    const dueAll = Store.dueCards().length;
    const backlog = Store.backlogCount();
    const btnRow = el("div", { class: "btn-row", style: "margin-bottom:10px;" },
      el("button", { class: "btn primary", onclick: () => dueAll ? Knowledge.startReview(root, null) : null, ...(dueAll ? {} : { disabled: "true" }) },
        dueAll ? `Review due cards (${dueAll})` : "No cards due right now"),
      el("button", { class: "btn", onclick: () => Knowledge.addCardModal() }, "+ Add card"),
      el("button", { class: "btn", onclick: () => Knowledge.addConceptModal() }, "+ Add concept")
    );
    root.append(btnRow);
    if (backlog > 0) {
      root.append(el("p", { class: "subtitle", style: "margin-bottom:16px;" },
        `${backlog} new cards are queued — up to ${Store.state.profile.settings.newPerDay} join your reviews each day, so new material arrives at a pace memory can absorb.`));
    }

    // search across all cards
    const searchWrap = el("div", { style: "margin-bottom:22px;" });
    const searchInput = el("input", { class: "drill-input", style: "text-align:left;width:100%;font-size:14.5px;", placeholder: "Search all cards…" });
    const searchResults = el("div", { style: "margin-top:10px;" });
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

    root.append(el("h2", null, "Decks"));
    for (const d of Store.decks()) {
      const row = el("div", { class: "deck-row" },
        el("div", null,
          el("div", { style: "font-weight:700;" }, d.name),
          el("div", { class: "meta" }, `${d.total} cards`)
        ),
        el("span", { class: `due-badge ${d.due ? "" : "zero"}` }, d.due ? `${d.due} due` : "done for today")
      );
      row.addEventListener("click", () => Knowledge.renderDeckView(root, d.name));
      root.append(row);
    }

    // Feynman concepts
    root.append(el("h2", null, "Feynman concepts"));
    const dueC = Store.dueConcepts();
    if (Store.state.concepts.length === 0) {
      root.append(el("div", { class: "empty-note", html:
        `No concepts yet. A <b>concept</b> is something you want to deeply understand, not just memorize —
        e.g. "How VPC routing works" or "Why the Suez Canal matters economically".<br><br>
        You write an explanation in your own words; days later the app asks you to explain it again from scratch, then shows you your old version. Gaps become impossible to hide.<br><br>
        <i>Need inspiration? Try: "${FEYNMAN_STARTERS[randInt(FEYNMAN_STARTERS.length)]}"</i>` }));
    } else {
      for (const c of Store.state.concepts) {
        const isDue = c.due <= todayStr();
        const row = el("div", { class: "deck-row" },
          el("div", null,
            el("div", { style: "font-weight:700;" }, c.title),
            el("div", { class: "meta" }, `${c.history.length} explanation${c.history.length > 1 ? "s" : ""} · next: ${isDue ? "now" : c.due}`)
          ),
          el("div", { style: "display:flex;gap:8px;align-items:center;" },
            isDue ? el("button", { class: "btn small primary", onclick: e => { e.stopPropagation(); Knowledge.reviewConcept(root, c); } }, "Explain again") : el("span", { class: "due-badge zero" }, "scheduled"),
            el("button", { class: "icon-btn", title: "Delete", onclick: e => { e.stopPropagation(); if (confirm(`Delete concept "${c.title}"?`)) { Store.deleteConcept(c.id); Knowledge.renderLearnView(root); } } }, "✕")
          )
        );
        row.addEventListener("click", () => Knowledge.reviewConcept(root, c, true));
        root.append(row);
      }
    }

    // backup
    root.append(el("h2", null, "Backup & sync"));
    root.append(el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: App.exportData }, "Export my data"),
      el("button", { class: "btn", onclick: App.importData }, "Import data")
    ));
  },

  // ---------- single deck browser ----------
  renderDeckView(root, deckName) {
    root.innerHTML = "";
    const cards = Store.state.cards.filter(c => c.deck === deckName);
    const due = cards.filter(c => c.due <= todayStr()).length;
    root.append(
      el("button", { class: "btn small", onclick: () => Knowledge.renderLearnView(root) }, "← Back"),
      el("h1", { style: "margin-top:14px;" }, deckName),
      el("p", { class: "subtitle" }, `${cards.length} cards · ${due} due today`),
      el("div", { class: "btn-row", style: "margin-bottom:20px;" },
        el("button", { class: "btn primary", onclick: () => due ? Knowledge.startReview(root, deckName) : null, ...(due ? {} : { disabled: "true" }) }, due ? `Review ${due} due` : "Nothing due"),
        el("button", { class: "btn", onclick: () => Knowledge.addCardModal(deckName) }, "+ Add card")
      )
    );
    for (const c of cards) {
      root.append(Knowledge.cardRow(c, () => Knowledge.renderDeckView(root, deckName)));
    }
  },

  /** One card in a list, with edit and delete controls. `onChange` re-renders the parent. */
  cardRow(c, onChange) {
    return el("div", { class: "card-list-item" },
      el("div", null,
        el("div", { class: "q" }, c.front),
        el("div", { class: "a" }, c.back),
        el("div", { class: "a", style: "margin-top:5px;font-size:11.5px;" },
          `${c.deck} · ${c.intro ? `next review ${c.due} · interval ${c.interval}d` : "new — not introduced yet"}`)
      ),
      el("div", { style: "display:flex;gap:4px;flex-shrink:0;" },
        el("button", { class: "icon-btn", title: "Edit card", style: "color:var(--text-dim);", onclick: () => Knowledge.addCardModal(c.deck, c, onChange) }, "✎"),
        el("button", { class: "icon-btn", title: "Delete card", onclick: () => { if (confirm("Delete this card?")) { Store.deleteCard(c.id); onChange(); } } }, "✕"))
    );
  },

  // ---------- review flow ----------
  // deckName null = all decks. onFinish optional (used by daily session).
  startReview(root, deckName, onFinish, cap) {
    let queue = Store.dueCards();
    if (deckName) queue = queue.filter(c => c.deck === deckName);
    queue = shuffle(queue);
    if (cap) queue = queue.slice(0, cap);
    let i = 0, done = 0;

    const finish = () => {
      Store.logReviews(done);
      if (onFinish) return onFinish(done);
      root.innerHTML = "";
      root.append(
        el("div", { class: "review-card" },
          el("div", { style: "font-size:44px;" }, "✓"),
          el("div", { class: "front" }, `Review complete — ${done} cards`),
          el("p", { class: "drill-instruction" }, "Each of those just moved further into long-term memory."),
          el("div", { class: "btn-row" }, el("button", { class: "btn primary", onclick: () => Knowledge.renderLearnView(root) }, "Back to Knowledge"))
        )
      );
      App.refreshSidebar();
    };

    const show = () => {
      if (i >= queue.length) return finish();
      const card = queue[i];
      root.innerHTML = "";
      const reviewBox = el("div", { class: "review-card" },
        el("div", { class: "deck-label" }, card.deck + (card.intro ? "" : " · NEW")),
        el("div", { class: "front" }, card.front)
      );
      const revealBtn = el("button", { class: "btn primary big", onclick: reveal }, "Show answer");
      const counter = el("p", { class: "subtitle", style: "margin:14px 0 0;text-align:center;" }, `${i + 1} / ${queue.length}`);
      const shownAt = performance.now();
      let latencyMs = null;

      function reveal() {
        latencyMs = performance.now() - shownAt; // recall latency: question -> reveal
        revealBtn.remove();
        const p = SRS.preview(card);
        reviewBox.append(
          el("div", { class: "back" }, card.back),
          el("div", { class: "grade-row" },
            gradeBtn("again", "Again", p.again, 0),
            gradeBtn("hard", "Hard", p.hard, 1),
            gradeBtn("good", "Good", p.good, 2),
            gradeBtn("easy", "Easy", p.easy, 3)
          )
        );
      }
      function gradeBtn(cls, label, sub, g) {
        return el("button", { class: `btn ${cls}`, onclick: () => {
          Store.markIntroduced(card); // burns one slot of today's new-card quota
          SRS.grade(card, g);
          Store.logReviewOutcome(card.deck, g, latencyMs); // feeds retention + latency stats
          done++;
          if (g === 0) queue.push(card); // failed cards come back at end of queue
          i++;
          show();
        } }, label, el("span", { class: "sub" }, sub));
      }

      reviewBox.append(revealBtn);
      root.append(reviewBox, counter);
    };
    show();
  },

  // ---------- Feynman concept review ----------
  reviewConcept(root, concept, viewOnly, onFinish) {
    root.innerHTML = "";
    const last = concept.history[concept.history.length - 1];

    if (viewOnly && concept.due > todayStr()) {
      root.append(
        el("button", { class: "btn small", onclick: () => Knowledge.renderLearnView(root) }, "← Back"),
        el("h1", { style: "margin-top:14px;" }, concept.title),
        el("p", { class: "subtitle" }, `Next re-explanation: ${concept.due}`),
        ...concept.history.slice().reverse().map(h =>
          el("div", { style: "margin-bottom:14px;" },
            el("p", { class: "subtitle", style: "margin-bottom:6px;" }, h.date),
            el("div", { class: "concept-history" }, h.text)))
      );
      return;
    }

    const input = el("textarea", { class: "drill-input", style: "width:100%;min-height:160px;", placeholder: "Explain it from scratch, in plain words, as if teaching a smart 12-year-old. No peeking." });
    const submit = () => {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      concept.history.push({ date: todayStr(), text });
      Store.save();
      // compare screen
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
      el("p", { class: "subtitle" }, `The Feynman test: explain it again, from memory. Your last explanation (${last.date}) stays hidden until you finish.`),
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
          s.appendChild(el("option", { value: "__new__" }, "➕ New deck…"));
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
          const deck = sel === "__new__" ? document.getElementById("nc-newdeck").value.trim() : sel;
          const front = document.getElementById("nc-front").value.trim();
          const back = document.getElementById("nc-back").value.trim();
          if (!deck || !front || !back) return;
          if (editCard) Store.updateCard(editCard.id, deck, front, back);
          else {
            Store.addCard(deck, front, back);
            const why = (document.getElementById("nc-why") || {}).value;
            Store.logCuration("keep", front, (why && why.trim()) || Coach.whyKeepPrompt(), null);
          }
          App.closeModal();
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
      el("p", { class: "subtitle", style: "margin-bottom:14px;" }, "Pick something you're studying that you want to UNDERSTAND deeply — then explain it in your own plain words."),
      el("div", { class: "field" }, el("label", null, "Concept"), el("input", { id: "ncc-title", placeholder: `e.g. "${FEYNMAN_STARTERS[randInt(FEYNMAN_STARTERS.length)]}"` })),
      el("div", { class: "field" }, el("label", null, "Your explanation — plain words, as if teaching a beginner"), el("textarea", { id: "ncc-text", style: "min-height:140px;" })),
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => {
          const title = document.getElementById("ncc-title").value.trim();
          const text = document.getElementById("ncc-text").value.trim();
          if (!title || !text) return;
          Store.addConcept(title, text);
          App.closeModal();
          App.rerenderActive();
        } }, "Save concept"),
        el("button", { class: "btn", onclick: App.closeModal }, "Cancel"))
    );
    App.openModal(modal);
  }
};
