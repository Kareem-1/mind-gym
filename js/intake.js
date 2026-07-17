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
      el("p", { class: "subtitle" }, "Capture freely — then curate. Encoding everything is not memory; noticing what's worth keeping is the skill.")
    );

    // ---- criteria reminder ----
    root.append(el("div", { class: "feedback-banner info", style: "font-weight:500;", html:
      `<b>Worth keeping?</b> Useful in 6 months · principle/why (not trivia) · connects to something you know · would change how you think or act. ` +
      `Discarding noise is progress. This trains judgment — it does not raise IQ.` }));

    // ---- quick capture ----
    const qc = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;min-height:64px;font-size:15px;", placeholder: "A fact, a thought, something someone said, a sentence from an article…" });
    const saveBtn = el("button", { class: "btn primary", onclick: () => {
      if (!qc.value.trim()) return;
      Store.addInboxItem(qc.value);
      qc.value = "";
      Coach.checkMilestones();
      Intake.renderCaptureView(root);
    } }, "Capture it");
    root.append(el("div", { class: "card", style: "margin-bottom:20px;" },
      el("h3", null, "Quick capture"),
      el("p", { style: "font-size:13px;color:var(--text-dim);margin-bottom:8px;" }, "Capture first, judge later — low friction. Importance coaching happens when you process."),
      qc,
      el("div", { class: "btn-row" }, saveBtn)));

    // ---- importance practice ----
    root.append(el("h2", null, "Practice: what's worth keeping?"));
    const practiceBox = el("div", { class: "card", style: "margin-bottom:20px;" });
    practiceBox.append(
      el("p", { style: "font-size:14px;line-height:1.55;margin-bottom:10px;" },
        "A short keep/discard round with coach feedback. Builds the habit of asking why before you encode."),
      el("button", { class: "btn", onclick: () => {
        Coach.renderCurationPractice(practiceBox, () => Intake.renderCaptureView(root));
      } }, "Start a judgment round"));
    root.append(practiceBox);

    // ---- inbox ----
    const inbox = Store.state.inbox;
    root.append(el("h2", null, `Inbox (${inbox.length})`));
    if (!inbox.length) {
      root.append(el("div", { class: "empty-note" }, "Empty — good. Everything you capture lands here until you turn it into a card or consciously let it go."));
    } else {
      for (const item of inbox) root.append(Intake.inboxRow(item, () => Intake.renderCaptureView(root)));
    }

    // ---- paste & generate ----
    root.append(el("h2", null, "Paste & generate"));
    const src = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;min-height:140px;font-size:14px;", placeholder: "Paste an article, your notes, a chapter summary — anything you want to retain. Cards are generated FROM this text only, each backed by a quote, and nothing is saved until you approve it." });
    const deckSel = Intake.deckSelect("gen-deck");
    const genBtn = el("button", { class: "btn primary" }, Intake.hasKey() ? "Generate cards" : "Create cards manually");
    const out = el("div", { style: "margin-top:14px;" });
    genBtn.addEventListener("click", async () => {
      const text = src.value.trim();
      if (text.length < 40) { out.innerHTML = ""; out.append(el("div", { class: "feedback-banner bad" }, "Paste a bit more text first (a paragraph at least).")); return; }
      out.innerHTML = "";
      if (!Intake.hasKey()) return Intake.renderTemplateMode(out, text, deckSel.value);
      genBtn.disabled = true; genBtn.textContent = "Generating…";
      try {
        const cards = await Intake.generateCards(text);
        if (!cards.length) out.append(el("div", { class: "feedback-banner bad" }, "No cards could be generated from that text."));
        else Intake.renderApprovalList(out, cards, deckSel.value);
      } catch (e) {
        out.append(el("div", { class: "feedback-banner bad" }, e.message));
      }
      genBtn.disabled = false; genBtn.textContent = "Generate cards";
    });
    root.append(el("div", { class: "card" },
      src,
      el("div", { class: "btn-row", style: "align-items:center;" },
        el("span", { style: "font-size:13px;color:var(--text-dim);" }, "Into deck: "), deckSel, genBtn),
      out));

    // ---- AI settings ----
    root.append(el("h2", null, "AI settings"));
    const keyInput = el("input", { class: "drill-input", type: "password", style: "width:100%;text-align:left;font-size:13px;", placeholder: "Paste your Gemini API key…", value: Store.state.profile.settings.geminiKey || "" });
    const modelInput = el("input", { class: "drill-input", style: "width:100%;text-align:left;font-size:13px;margin-top:8px;", value: Store.state.profile.settings.geminiModel || "gemini-2.0-flash" });
    root.append(el("div", { class: "card" },
      el("p", { html: `Card generation uses Google's <b>Gemini free tier</b> — your own free key, stored only on this device, calls go straight from here to Google. Get one in ~2 minutes at <a href="https://aistudio.google.com/apikey" target="_blank" style="color:var(--accent)">aistudio.google.com/apikey</a> (sign in → Create API key). No key = manual template mode, everything still works.` }),
      keyInput,
      el("p", { style: "font-size:12px;margin-top:10px;" }, "Model (change if Google retires this one):"),
      modelInput,
      el("div", { class: "btn-row" }, el("button", { class: "btn", onclick: () => {
        Store.state.profile.settings.geminiKey = keyInput.value.trim() || null;
        Store.state.profile.settings.geminiModel = modelInput.value.trim() || "gemini-2.0-flash";
        Store.save();
        Intake.renderCaptureView(root);
      } }, "Save settings"))));
  },

  /**
   * Shared "why keep this?" step before a card enters the deck.
   * @param {HTMLElement} host  element to render into
   * @param {{front, back, deck, sourceText?}} draft
   * @param {function} onSaved  called after save
   * @param {function} onCancel
   */
  renderWhyKeep(host, draft, onSaved, onCancel) {
    const hint = Coach.importanceHint((draft.front || "") + " " + (draft.back || "") + " " + (draft.sourceText || ""));
    const prompt = Coach.whyKeepPrompt();
    const reason = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;min-height:56px;font-size:14px;", placeholder: "One sentence — why this deserves lifelong review (or leave blank and skip)…" });
    host.innerHTML = "";
    host.append(
      el("div", { class: `feedback-banner ${hint.level === "likely-noise" ? "bad" : hint.level === "likely-keep" ? "good" : "info"}`, style: "font-weight:500;", html: hint.html }),
      el("p", { style: "font-weight:600;margin:10px 0 6px;color:var(--text);" }, prompt),
      el("div", { class: "card", style: "text-align:left;margin-bottom:8px;" },
        el("p", { style: "font-weight:600;" }, draft.front),
        el("p", { style: "font-size:13px;color:var(--text-dim);" }, draft.back)),
      reason,
      el("div", { class: "btn-row" },
        el("button", { class: "btn primary", onclick: () => {
          Store.addCard(draft.deck, draft.front, draft.back);
          Store.logCuration("keep", draft.front, reason.value.trim() || prompt, null);
          Coach.checkMilestones();
          onSaved();
        } }, "Keep & schedule"),
        el("button", { class: "btn danger", onclick: () => {
          Store.logCuration("discard", draft.front || draft.sourceText || "", reason.value.trim() || "consciously discarded at why-keep step", null);
          Coach.checkMilestones();
          onCancel(true); // discarded
        } }, "Discard — not worth it"),
        el("button", { class: "btn", onclick: () => onCancel(false) }, "Back"))
    );
  },

  /** One inbox item with process/discard controls + importance coaching. */
  inboxRow(item, onChange) {
    const row = el("div", { class: "card-list-item" });
    const body = el("div", { style: "flex:1;" },
      el("div", { class: "q", style: "font-weight:500;" }, item.text),
      el("div", { class: "a" }, `captured ${item.created}`));

    const makeCard = () => {
      row.innerHTML = "";
      const hint = Coach.importanceHint(item.text);
      const front = el("input", { class: "drill-input", style: "width:100%;text-align:left;font-size:14px;", placeholder: "Turn it into a question…" });
      const back = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;font-size:14px;min-height:60px;margin-top:6px;" });
      back.value = item.text;
      const deckSel = Intake.deckSelect();
      const editor = el("div", { style: "flex:1;" });
      editor.append(
        el("div", { class: `feedback-banner ${hint.level === "likely-noise" ? "bad" : hint.level === "likely-keep" ? "good" : "info"}`, style: "font-weight:500;margin-bottom:8px;", html: hint.html }),
        front, back,
        el("div", { class: "btn-row", style: "align-items:center;" },
          el("span", { style: "font-size:12px;color:var(--text-dim);" }, "Deck: "), deckSel,
          el("button", { class: "btn small primary", onclick: () => {
            if (!front.value.trim() || !back.value.trim()) return;
            Intake.renderWhyKeep(editor, {
              front: front.value.trim(), back: back.value.trim(), deck: deckSel.value, sourceText: item.text
            }, () => {
              Store.resolveInboxItem(item.id, true);
              onChange();
            }, (discarded) => {
              if (discarded) { Store.resolveInboxItem(item.id, false); onChange(); }
              else makeCard();
            });
          } }, "Next: why keep?"),
          el("button", { class: "btn small", onclick: onChange }, "Cancel")));
      row.append(editor);
      front.focus();
    };

    row.append(body,
      el("div", { style: "display:flex;gap:4px;flex-shrink:0;" },
        el("button", { class: "btn small", onclick: makeCard }, "→ Card"),
        el("button", { class: "icon-btn", title: "Discard — not worth lifelong review", onclick: () => {
          Store.logCuration("discard", item.text, "discarded from inbox", null);
          Store.resolveInboxItem(item.id, false);
          Coach.checkMilestones();
          onChange();
        } }, "✕")));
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
      const q = el("input", { class: "drill-input", style: "width:100%;text-align:left;font-size:14px;font-weight:600;" });
      q.value = c.q;
      const a = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;font-size:13.5px;min-height:48px;margin-top:4px;" });
      a.value = c.a;
      const box = el("div", { class: "card-list-item", style: "align-items:flex-start;flex-direction:column;gap:6px;" },
        el("div", { style: "display:flex;gap:10px;width:100%;align-items:flex-start;" },
          el("div", { style: "padding-top:8px;" }, check),
          el("div", { style: "flex:1;" }, q, a,
            c.quote ? el("div", { class: "a", style: "margin-top:6px;font-style:italic;" }, `source: “${c.quote}”`) : null)),
        el("div", { class: `feedback-banner ${hint.level === "likely-noise" ? "bad" : hint.level === "likely-keep" ? "good" : "info"}`, style: "font-weight:500;width:100%;margin:0;", html: hint.html }));
      return { check, q, a, box, hint };
    });
    rows.forEach(r => container.append(r.box));

    const whyHost = el("div", { style: "margin-top:12px;" });
    container.append(whyHost);
    container.append(el("div", { class: "btn-row" },
      el("button", { class: "btn primary", onclick: () => {
        const selected = rows.filter(r => r.check.checked && r.q.value.trim() && r.a.value.trim());
        if (!selected.length) {
          whyHost.innerHTML = "";
          whyHost.append(el("div", { class: "feedback-banner info" }, "Nothing selected — that's fine if none were worth lifelong review."));
          return;
        }
        // Batch approve with one shared why-keep prompt
        const prompt = Coach.whyKeepPrompt();
        const reason = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;min-height:56px;", placeholder: "Optional: why these deserve review…" });
        whyHost.innerHTML = "";
        whyHost.append(
          el("p", { style: "font-weight:600;margin-bottom:6px;" }, prompt),
          el("p", { class: "subtitle" }, `Approving ${selected.length} card(s). Unchecked items stay out of your memory system.`),
          reason,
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
      const q = el("input", { class: "drill-input", style: "width:100%;text-align:left;font-size:14px;", placeholder: "Question…" });
      const a = el("textarea", { class: "drill-input", style: "width:100%;text-align:left;font-size:13.5px;min-height:44px;margin-top:4px;", placeholder: "Answer (copy from the text)…" });
      const host = el("div", { style: "flex:1;" });
      const row = el("div", { class: "card-list-item" }, host);
      host.append(q, a,
        el("div", { class: "btn-row" }, el("button", { class: "btn small primary", onclick: () => {
          if (!q.value.trim() || !a.value.trim()) return;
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
        } }, "Next: why keep?")));
      container.append(row);
    };
    addRow();
    container.append(el("div", { class: "btn-row" }, el("button", { class: "btn small", onclick: addRow }, "+ Another question")));
  },

  /** Deck dropdown used across the capture flows. */
  deckSelect(id) {
    const s = el("select", { style: "background:var(--bg);border:1px solid var(--border);border-radius:8px;color:var(--text);padding:8px 10px;font-size:13px;" });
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
