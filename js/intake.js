/**
 * intake.js — The capture pipeline: quick capture, inbox, and paste-and-generate.
 *
 * This is the make-or-break module for the app's real goal (retaining what the
 * user encounters day to day). Three capture paths, by descending speed:
 *   1. Quick capture: one text box, saved to the inbox in seconds, processed later.
 *   2. Inbox processing: each raw capture becomes a flashcard (or is discarded),
 *      with importance coaching (signal vs noise) before encoding.
 *   3. Paste & generate: paste source text; Gemini generates grounded Q&A cards
 *      that QUOTE the source and require explicit user approval — the model can
 *      never silently insert invented facts into the review rotation.
 *
 * Metacognitive curation: before a card is saved, the user sees criteria-based
 * coach hints and an optional "why keep this?" prompt. Discarding is celebrated
 * as skill. This trains judgment habits — it does not raise IQ.
 *
 * AI notes: uses the Google Gemini API free tier with a user-supplied key stored
 * locally (profile.settings.geminiKey). Calls go directly from the browser to
 * Google; no middleman server. With no key configured, the paste flow falls back
 * to a manual template mode. See ARCHITECTURE.md § Content pipeline.
 */

const Intake = {

  // ================= Gemini =================

  hasKey() { return !!Store.state.profile.settings.geminiKey; },

  /**
   * Generates grounded Q&A cards from source text via Gemini.
   * Returns [{q, a, quote}] — `quote` is the supporting snippet from the source.
   * Throws with a readable message on network/API/parse errors.
   */
  async generateCards(sourceText, count = 6) {
    const key = Store.state.profile.settings.geminiKey;
    const model = Store.state.profile.settings.geminiModel || "gemini-2.0-flash";
    const prompt =
`You are a learning engineer creating flashcards for spaced repetition.
From the SOURCE TEXT below, create up to ${count} question-answer flashcards.

Strict rules:
- Use ONLY facts stated in the source text. Do not add outside knowledge.
- Each answer must be supported by a short verbatim quote from the source.
- Prefer questions that test understanding (why/how/what-follows) over pure recall where the text allows it.
- Prefer reusable principles over disposable details (names of one-off numbers without context).
- Questions must be self-contained (understandable without seeing the source).
- If the text is too thin for ${count} good cards, return fewer. Never pad.

Return ONLY a JSON array, no other text: [{"q": "...", "a": "...", "quote": "..."}]

SOURCE TEXT:
${sourceText.slice(0, 12000)}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, responseMimeType: "application/json" }
        })
      });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (res.status === 400 && body.includes("API key")) throw new Error("The API key was rejected — check it in AI settings.");
      if (res.status === 404) throw new Error(`Model "${model}" not found — try updating the model name in AI settings.`);
      if (res.status === 429) throw new Error("Rate limit hit — the free tier allows a limited number of requests per minute. Wait a moment and retry.");
      throw new Error(`Gemini API error (${res.status}).`);
    }
    const data = await res.json();
    const text = data.candidates && data.candidates[0] && data.candidates[0].content
      && data.candidates[0].content.parts && data.candidates[0].content.parts[0].text;
    if (!text) throw new Error("Gemini returned an empty response — try again.");
    let cards;
    try {
      cards = JSON.parse(text.replace(/^```json\s*/i, "").replace(/```\s*$/, ""));
    } catch (e) {
      throw new Error("Couldn't parse the generated cards — try again.");
    }
    if (!Array.isArray(cards)) throw new Error("Unexpected response shape — try again.");
    return cards.filter(c => c && c.q && c.a).map(c => ({ q: String(c.q), a: String(c.a), quote: c.quote ? String(c.quote) : "" }));
  },

  // ================= Capture view =================

  renderCaptureView(root) {
    root.innerHTML = "";
    root.append(
      el("h1", null, "Capture"),
      el("p", { class: "subtitle reading" }, "Capture freely — then curate. Encoding everything is not memory; noticing what's worth keeping is the skill.")
    );

    // ---- criteria: full banner for the first 3 visits, then a collapsed chip ----
    const seen = Store.state.profile.settings.captureCoachSeen || 0;
    const criteriaHtml =
      `<b>Worth keeping?</b> Useful in 6 months · principle/why (not trivia) · connects to something you know · would change how you think or act. Discarding noise is progress.`;
    if (seen < 3) {
      root.append(el("div", { class: "feedback-banner info reading", html: criteriaHtml }));
      Store.state.profile.settings.captureCoachSeen = seen + 1;
      Store.save();
    } else {
      const expanded = el("div", { class: "feedback-banner info reading", style: "display:none;", html: criteriaHtml });
      const chip = el("button", { class: "info-chip", onclick: () => {
        expanded.style.display = expanded.style.display === "none" ? "block" : "none";
      } }, UI.icon("info", "sm"), "Worth keeping?");
      root.append(chip, expanded);
    }

    // ---- quick capture ----
    const qc = el("textarea", { class: "drill-input", style: "width:100%;min-height:64px;", placeholder: "A fact, a thought, something someone said, a sentence from an article…" });
    const saveBtn = el("button", { class: "btn primary", onclick: () => {
      if (!UI.requireText(qc, 1, "Write something first — even three words.")) return;
      Store.addInboxItem(qc.value);
      qc.value = "";
      Coach.checkMilestones();
      UI.toast("Captured — process it tonight or below.", { kind: "good" });
      Intake.renderCaptureView(root);
    } }, "Capture it");
    root.append(el("div", { class: "card reading mb-20" },
      el("h3", null, "Quick capture"),
      el("p", { class: "t-sub mb-8" }, "Capture first, judge later — low friction. Importance coaching happens when you process."),
      qc,
      el("div", { class: "btn-row" }, saveBtn)));

    // ---- inbox ----
    const inbox = Store.state.inbox;
    root.append(el("h2", null, `Inbox (${inbox.length})`));
    if (!inbox.length) {
      root.append(el("div", { class: "empty-note reading" }, "Empty — good. Everything you capture lands here until you turn it into a card or consciously let it go."));
    } else {
      for (const item of inbox) root.append(Intake.inboxRow(item, () => Intake.renderCaptureView(root)));
    }

    // ---- paste & generate ----
    root.append(el("h2", null, "Paste & generate"));
    const src = el("textarea", { class: "drill-input", style: "width:100%;min-height:140px;", placeholder: "Paste an article, your notes, a chapter summary — anything you want to retain. Cards are generated FROM this text only, each backed by a quote, and nothing is saved until you approve it." });
    const deckSel = Intake.deckSelect("gen-deck");
    const genBtn = el("button", { class: "btn primary" },
      Intake.hasKey() ? "Generate cards" : "Create cards manually");
    const setupLink = Intake.hasKey() ? null :
      el("button", { class: "btn link", onclick: () => App.show("settings") }, "Generate with AI instead — set up (2 min)");
    const out = el("div", { class: "mt-16" });
    genBtn.addEventListener("click", async () => {
      out.innerHTML = "";
      if (!UI.requireText(src, 40, "Paste a bit more text first — at least a paragraph.")) return;
      const text = src.value.trim();
      if (!Intake.hasKey()) return Intake.renderTemplateMode(out, text, deckSel.value);
      // skeleton loading: shimmer placeholders + staged status line
      genBtn.classList.add("loading");
      const status = el("p", { class: "t-sub t-dim mb-8" }, "Reading your text…");
      out.append(status, UI.skeletons(3));
      const stage = dTimeout(() => { status.textContent = "Writing questions…"; }, 2500);
      try {
        const cards = await Intake.generateCards(text);
        out.innerHTML = "";
        if (!cards.length) out.append(el("div", { class: "feedback-banner bad" }, "No cards could be generated from that text."));
        else Intake.renderApprovalList(out, cards, deckSel.value);
      } catch (e) {
        out.innerHTML = "";
        out.append(el("div", { class: "feedback-banner bad" }, e.message));
      }
      clearTimeout(stage); ActiveTimers.delete(stage);
      genBtn.classList.remove("loading");
    });
    root.append(el("div", { class: "card reading" },
      src,
      el("div", { class: "btn-row" },
        el("span", { class: "t-sub t-dim" }, "Into deck: "), deckSel, genBtn, setupLink),
      out));

    // ---- importance practice (last: it's practice, not pipeline) ----
    root.append(el("h2", null, "Practice: what's worth keeping?"));
    const practiceBox = el("div", { class: "card reading mb-20" });
    practiceBox.append(
      el("p", { class: "t-sub mb-8", style: "line-height:1.55;" },
        "A short keep/discard round with coach feedback. Builds the habit of asking why before you encode."),
      el("button", { class: "btn", onclick: () => {
        Coach.renderCurationPractice(practiceBox, () => Intake.renderCaptureView(root));
      } }, "Start a judgment round"));
    root.append(practiceBox);
  },

  /**
   * Shared "why keep this?" step before a card enters the deck.
   * Progressive disclosure (UX_SPEC F5): default is two buttons + coach hint;
   * the reason textarea is collapsed behind an "add a reason" link. The full
   * required-reflection version lives only in curation practice.
   * @param {HTMLElement} host  element to render into
   * @param {{front, back, deck, sourceText?}} draft
   * @param {function} onSaved  called after save
   * @param {function} onCancel
   */
  renderWhyKeep(host, draft, onSaved, onCancel) {
    const hint = Coach.importanceHint((draft.front || "") + " " + (draft.back || "") + " " + (draft.sourceText || ""));
    const prompt = Coach.whyKeepPrompt();
    const reason = el("textarea", { class: "drill-input", style: "width:100%;min-height:56px;display:none;", placeholder: "One sentence — why this deserves lifelong review…" });
    const reasonLink = el("button", { class: "btn link", onclick: () => {
      reason.style.display = "block";
      reasonLink.remove();
      reason.focus();
    } }, "add a reason (optional)");
    host.innerHTML = "";
    host.append(
      el("div", { class: `feedback-banner ${hint.level === "likely-noise" ? "bad" : hint.level === "likely-keep" ? "good" : "info"}`, html: hint.html }),
      el("p", { class: "t-strong t-hi", style: "margin:10px 0 6px;" }, prompt),
      el("div", { class: "card compact left mb-8" },
        el("p", { class: "t-strong t-hi" }, draft.front),
        el("p", { class: "t-sub" }, draft.back)),
      reason, reasonLink,
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => {
          Store.addCard(draft.deck, draft.front, draft.back);
          Store.logCuration("keep", draft.front, reason.value.trim() || prompt, null);
          Coach.checkMilestones();
          onSaved();
        } }, "Keep"),
        el("button", { class: "btn", onclick: () => {
          Store.logCuration("discard", draft.front || draft.sourceText || "", reason.value.trim() || "consciously discarded at why-keep step", null);
          Coach.checkMilestones();
          onCancel(true); // discarded
        } }, "Not worth it"),
        el("button", { class: "btn link", onclick: () => onCancel(false) }, "Back"))
    );
  },

  /** One inbox item with process/discard controls + importance coaching. */
  inboxRow(item, onChange) {
    const row = el("div", { class: "card-list-item" });
    const body = el("div", { class: "flex1" },
      el("div", { class: "q", style: "font-weight:500;" }, item.text),
      el("div", { class: "a" }, `captured ${item.created}`));

    const makeCard = () => {
      row.innerHTML = "";
      const hint = Coach.importanceHint(item.text);
      const front = el("input", { class: "drill-input left", style: "width:100%;", placeholder: "Turn it into a question…" });
      const back = el("textarea", { class: "drill-input", style: "width:100%;min-height:60px;margin-top:8px;" });
      back.value = item.text;
      const deckSel = Intake.deckSelect();
      const editor = el("div", { class: "flex1" });
      editor.append(
        el("div", { class: `feedback-banner ${hint.level === "likely-noise" ? "bad" : hint.level === "likely-keep" ? "good" : "info"}`, style: "margin-bottom:8px;", html: hint.html }),
        front, back,
        el("div", { class: "btn-row" },
          el("span", { class: "t-cap t-dim" }, "Deck: "), deckSel,
          el("button", { class: "btn small primary", onclick: () => {
            if (!UI.requireText(front, 1, "Phrase it as a question — questions are what get reviewed.")) return;
            if (!UI.requireText(back, 1, "The answer can't be empty.")) return;
            Intake.renderWhyKeep(editor, {
              front: front.value.trim(), back: back.value.trim(), deck: deckSel.value, sourceText: item.text
            }, () => {
              Store.resolveInboxItem(item.id, true);
              UI.toast("Card saved and scheduled.", { kind: "good" });
              onChange();
            }, (discarded) => {
              if (discarded) { Store.resolveInboxItem(item.id, false); onChange(); }
              else makeCard();
            });
          } }, "Make the card"),
          el("button", { class: "btn small", onclick: onChange }, "Cancel")));
      row.append(editor);
      front.focus();
    };

    row.append(body,
      el("div", { class: "row", style: "gap:4px;flex-shrink:0;" },
        el("button", { class: "btn small", onclick: makeCard }, "Make card"),
        el("button", { class: "icon-btn danger-hover", title: "Discard — not worth lifelong review", onclick: () => {
          Store.logCuration("discard", item.text, "discarded from inbox", null);
          Store.resolveInboxItem(item.id, false);
          Coach.checkMilestones();
          onChange();
          UI.undoToast("Discarded — judgment practiced.", () => {
            Store.state.inbox.push(item);
            Store.state.captureStats.discarded = Math.max(0, (Store.state.captureStats.discarded || 0) - 1);
            Store.save();
            onChange();
          });
        } }, UI.icon("x", "sm"))));
    return row;
  },

  /** Approval list for generated cards — importance hints + why-keep on approve. */
  renderApprovalList(container, cards, deck) {
    container.innerHTML = "";
    container.append(el("div", { class: "feedback-banner info", html:
      `<b>${cards.length} cards generated.</b> Verify quotes, then uncheck anything that's trivia or wrong. Prefer principles over disposable details.` }));

    const rows = cards.map(c => {
      const check = el("input", { type: "checkbox" });
      check.checked = true;
      const hint = Coach.importanceHint(c.q + " " + c.a);
      if (hint.level === "likely-noise") check.checked = false;
      const q = el("input", { class: "drill-input left t-strong", style: "width:100%;" });
      q.value = c.q;
      const a = el("textarea", { class: "drill-input", style: "width:100%;min-height:48px;margin-top:4px;" });
      a.value = c.a;
      const box = el("div", { class: "card-list-item", style: "align-items:flex-start;flex-direction:column;gap:6px;" },
        el("div", { style: "display:flex;gap:10px;width:100%;align-items:flex-start;" },
          el("div", { style: "padding-top:8px;" }, check),
          el("div", { class: "flex1" }, q, a,
            c.quote ? el("div", { class: "a", style: "margin-top:6px;font-style:italic;" }, `source: “${c.quote}”`) : null)),
        el("div", { class: `feedback-banner ${hint.level === "likely-noise" ? "bad" : hint.level === "likely-keep" ? "good" : "info"}`, style: "width:100%;margin:0;", html: hint.html }));
      return { check, q, a, box, hint };
    });
    rows.forEach(r => container.append(r.box));

    // batch approve: reason optional behind a link (progressive disclosure)
    const whyHost = el("div", { class: "mt-12" });
    container.append(whyHost);
    container.append(el("div", { class: "btn-row" },
      el("button", { class: "btn primary", onclick: () => {
        const selected = rows.filter(r => r.check.checked && r.q.value.trim() && r.a.value.trim());
        if (!selected.length) {
          whyHost.innerHTML = "";
          whyHost.append(el("div", { class: "feedback-banner info" }, "Nothing selected — that's fine if none were worth lifelong review."));
          return;
        }
        const prompt = Coach.whyKeepPrompt();
        const reason = el("textarea", { class: "drill-input", style: "width:100%;min-height:56px;display:none;", placeholder: "Why these deserve review…" });
        const reasonLink = el("button", { class: "btn link", onclick: () => { reason.style.display = "block"; reasonLink.remove(); reason.focus(); } }, "add a reason (optional)");
        whyHost.innerHTML = "";
        whyHost.append(
          el("p", { class: "t-strong t-hi mb-4" }, prompt),
          el("p", { class: "subtitle" }, `Approving ${selected.length} card(s). Unchecked items stay out of your memory system.`),
          reason, reasonLink,
          el("div", { class: "btn-row" },
            el("button", { class: "btn primary", onclick: () => {
              let added = 0;
              for (const r of selected) {
                Store.addCard(deck, r.q.value.trim(), r.a.value.trim());
                Store.logCuration("keep", r.q.value.trim(), reason.value.trim() || prompt, null);
                added++;
              }
              for (const r of rows) {
                if (!r.check.checked) Store.logCuration("discard", r.q.value.trim(), "unchecked at approval", null);
              }
              Store.state.captureStats.processed += added;
              Store.save();
              Coach.checkMilestones();
              container.innerHTML = "";
              container.append(el("div", { class: "feedback-banner good" },
                `${added} cards approved and scheduled. ${rows.length - added} left out — curation is the point.`));
              UI.toast(`${added} cards scheduled.`, { kind: "good" });
            } }, "Approve selected"),
            el("button", { class: "btn", onclick: () => { whyHost.innerHTML = ""; } }, "Cancel"))
        );
      } }, "Review & approve")));
  },

  /** Offline fallback: guided manual card creation with the source visible. */
  renderTemplateMode(container, text, deck) {
    container.innerHTML = "";
    container.append(
      el("div", { class: "feedback-banner info", html: `<b>Manual mode</b> (no AI key set). Your text is below — write 3–5 questions against it. Prefer why/how over trivia. Good template: <i>"Why does X happen?"</i>, <i>"What is the difference between X and Y?"</i>, <i>"What follows from X?"</i>` }),
      el("div", { class: "concept-history", style: "max-height:180px;overflow-y:auto;margin-bottom:10px;" }, text));
    const addRow = () => {
      const q = el("input", { class: "drill-input left", style: "width:100%;", placeholder: "Question…" });
      const a = el("textarea", { class: "drill-input", style: "width:100%;min-height:44px;margin-top:4px;", placeholder: "Answer (copy from the text)…" });
      const host = el("div", { class: "flex1" });
      const row = el("div", { class: "card-list-item" }, host);
      host.append(q, a,
        el("div", { class: "btn-row" }, el("button", { class: "btn small primary", onclick: () => {
          if (!UI.requireText(q, 1, "Write the question first.")) return;
          if (!UI.requireText(a, 1, "Copy the answer from the text.")) return;
          Intake.renderWhyKeep(host, {
            front: q.value.trim(), back: a.value.trim(), deck, sourceText: text
          }, () => {
            Store.state.captureStats.processed++;
            Store.save();
            row.replaceWith(el("div", { class: "feedback-banner good" }, "Card saved."));
          }, (discarded) => {
            if (discarded) row.replaceWith(el("div", { class: "feedback-banner info" }, "Discarded — judgment practiced."));
            else addRow();
          });
        } }, "Save this card")));
      container.append(row);
    };
    addRow();
    container.append(el("div", { class: "btn-row" }, el("button", { class: "btn small", onclick: addRow }, "+ Another question")));
  },

  /** Deck dropdown used across the capture flows. */
  deckSelect(id) {
    const s = el("select", { class: "select" });
    if (id) s.id = id;
    const names = Store.decks().map(d => d.name);
    if (!names.includes("My Cards")) names.push("My Cards");
    for (const n of names) {
      const o = el("option", null, n);
      if (n === "My Cards") o.selected = true;
      s.append(o);
    }
    return s;
  }
};
