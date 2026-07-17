/**
 * settings.js — The consolidated Settings screen (UX_SPEC §F18).
 *
 * Gathers everything that used to live scattered across the dashboard and
 * Capture view: session preferences, bedtime reminder (with honest copy about
 * what browser notifications can and can't do), weekly commitment, AI key,
 * data management, install instructions, and the About/help rationale.
 *
 * Account/sync is intentionally absent: the app is local-first with no backend.
 * When sync ships, the Account section slots in above Data (see UX_SPEC §F15/16).
 */
const Settings = {

  render(root) {
    root.innerHTML = "";
    root.append(el("h1", null, "Settings"), el("p", { class: "subtitle" }, "Everything configurable lives here."));
    const s = Store.state.profile.settings;

    // ---------- session ----------
    root.append(el("h2", null, "Session"));
    const lengthSel = el("select", { class: "select" });
    [["quick", "Minimal · 5 min"], ["standard", "Standard · 20 min"], ["deep", "Deep · 30 min"]].forEach(([v, l]) => {
      const o = el("option", { value: v }, l);
      if (v === (s.sessionLength || "standard")) o.selected = true;
      lengthSel.append(o);
    });
    lengthSel.addEventListener("change", () => { s.sessionLength = lengthSel.value; Store.save(); });
    const newPerDay = el("input", { class: "drill-input", type: "number", min: "0", max: "100", value: String(s.newPerDay || 20), style: "width:80px;text-align:left;" });
    newPerDay.addEventListener("change", () => {
      s.newPerDay = Math.max(0, Math.min(100, parseInt(newPerDay.value, 10) || 20));
      newPerDay.value = String(s.newPerDay);
      Store.save();
    });
    root.append(el("div", { class: "card reading" },
      el("div", { class: "field" }, el("label", null, "Default session length"), lengthSel),
      el("div", { class: "field", style: "margin-bottom:0;" }, el("label", null, "New cards introduced per day"),
        el("div", { class: "row" }, newPerDay,
          el("span", { class: "t-cap t-dim" }, "20 is sustainable; raise it only if reviews feel light.")))));

    // ---------- weekly commitment ----------
    root.append(el("h2", null, "Weekly commitment"));
    const week = Store.weekProgress();
    const goalInput = el("input", { class: "drill-input", type: "number", min: "1", max: "7", value: String(week.goal), style: "width:64px;text-align:left;" });
    goalInput.addEventListener("change", () => {
      s.weeklyGoal = Math.max(1, Math.min(7, parseInt(goalInput.value, 10) || 5));
      goalInput.value = String(s.weeklyGoal);
      Store.save();
    });
    root.append(el("div", { class: "card reading" },
      el("div", { class: "field", style: "margin-bottom:0;" },
        el("label", null, "Nights per week"),
        el("div", { class: "row" }, goalInput,
          el("span", { class: "t-cap t-dim" }, `Currently ${week.done} of ${week.goal} this week. Accountability, not a guilt machine.`)))));

    // ---------- reminder (honest copy) ----------
    root.append(el("h2", null, "Bedtime reminder"));
    const remindToggle = el("input", { type: "checkbox" });
    remindToggle.checked = !!s.remindEnabled;
    const timeInput = el("input", { class: "drill-input", type: "time", value: s.remindAt || "22:00", style: "width:auto;text-align:left;" });
    const permLabel = () => {
      if (typeof Notification === "undefined") return "Notifications aren't supported in this browser.";
      if (Notification.permission === "granted") return "Permission granted.";
      if (Notification.permission === "denied") return "Permission denied in browser settings — enable notifications for this site to use reminders.";
      return "Permission not granted yet — enable below.";
    };
    const permNote = el("p", { class: "t-cap t-dim mt-8" }, permLabel());
    const saveRemind = () => {
      s.remindEnabled = !!remindToggle.checked;
      s.remindAt = timeInput.value || "22:00";
      Store.save();
      App.checkBedtimeReminder();
    };
    remindToggle.addEventListener("change", saveRemind);
    timeInput.addEventListener("change", saveRemind);
    root.append(el("div", { class: "card reading" },
      el("div", { class: "row-wrap" },
        el("label", { class: "row", style: "cursor:pointer;" }, remindToggle, "Remind me at"),
        timeInput,
        el("button", { class: "btn small", onclick: async () => {
          const p = await App.enableNotifications();
          if (p === "granted") { remindToggle.checked = true; saveRemind(); }
          permNote.textContent = permLabel();
        } }, "Enable notifications")),
      permNote,
      el("p", { class: "t-cap t-dim mt-8" },
        "Honest limits: browser reminders fire only while the app is installed as a PWA or open in a tab — they can't wake a closed browser. For certainty, pair this with a phone alarm at the same time.")));

    // ---------- AI ----------
    root.append(el("h2", null, "AI card generation"));
    const keyInput = el("input", { class: "drill-input", type: "password", style: "width:100%;text-align:left;", placeholder: "Paste your Gemini API key…", value: s.geminiKey || "" });
    const modelInput = el("input", { class: "drill-input", style: "width:100%;text-align:left;margin-top:8px;", value: s.geminiModel || "gemini-2.0-flash" });
    const testNote = el("p", { class: "t-cap t-dim mt-8" }, "");
    const testBtn = el("button", { class: "btn small", onclick: async () => {
      const prevKey = s.geminiKey, prevModel = s.geminiModel;
      s.geminiKey = keyInput.value.trim() || null;
      s.geminiModel = modelInput.value.trim() || "gemini-2.0-flash";
      if (!s.geminiKey) { testNote.textContent = "No key entered."; s.geminiKey = prevKey; s.geminiModel = prevModel; return; }
      testBtn.classList.add("loading");
      try {
        await Intake.generateCards("Spaced repetition schedules reviews at increasing intervals because memory decays predictably; reviewing at the edge of forgetting strengthens retention more than massed practice.", 1);
        testNote.textContent = "Key works — cards will generate.";
        Store.save();
        UI.toast("Gemini key verified.", { kind: "good" });
      } catch (e) {
        testNote.textContent = "Test failed: " + e.message;
        s.geminiKey = prevKey; s.geminiModel = prevModel;
      }
      testBtn.classList.remove("loading");
    } }, "Save & test");
    root.append(el("div", { class: "card reading" },
      el("p", { class: "t-sub", html: `Uses Google's <b>Gemini free tier</b> — your own free key, stored only on this device; calls go straight from here to Google. Get one in ~2 minutes at <a href="https://aistudio.google.com/apikey" target="_blank" style="color:var(--accent)">aistudio.google.com/apikey</a>. No key = manual template mode, everything still works.` }),
      el("div", { class: "mt-12" }, keyInput),
      el("p", { class: "t-cap t-dim mt-8" }, "Model (change if Google retires this one):"),
      modelInput,
      el("div", { class: "btn-row" }, testBtn,
        el("button", { class: "btn small", onclick: () => {
          s.geminiKey = keyInput.value.trim() || null;
          s.geminiModel = modelInput.value.trim() || "gemini-2.0-flash";
          Store.save();
          UI.toast("AI settings saved.", { kind: "good" });
        } }, "Save without testing")),
      testNote));

    // ---------- phone install ----------
    root.append(el("h2", null, "Phone install"));
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const installSteps = isIOS
      ? "Safari → Share → Add to Home Screen."
      : isAndroid
        ? "Chrome → menu (⋮) → Install app / Add to Home screen."
        : "On your phone: open this URL, then use the browser's Add to Home Screen / Install.";
    root.append(el("div", { class: "card reading" },
      el("p", { class: "t-sub t-hi" }, installSteps),
      el("p", { class: "t-cap t-dim mt-8" }, "A home-screen icon is the cue that replaces willpower. Use Export/Import below to move data between devices.")));

    // ---------- account (placeholder until sync ships) ----------
    root.append(el("h2", null, "Account"));
    root.append(el("div", { class: "card reading" },
      el("p", { class: "t-sub" }, "You're using Mind Gym in local-only guest mode. Everything lives in this browser."),
      el("p", { class: "t-cap t-dim mt-8" }, "Sign-in and cross-device sync are designed (see UX_SPEC F15/16) but need a backend before they can ship. Until then: Export regularly, and Import on any other device.")
    ));

    // ---------- data ----------
    root.append(el("h2", null, "Data"));
    root.append(el("div", { class: "card reading" },
      el("p", { class: "t-sub" }, `Your data lives only in this browser. ${Store.state.lastBackup ? "Last backup: " + Store.state.lastBackup + "." : "You've never backed up."}`),
      el("div", { class: "btn-row" },
        el("button", { class: "btn", onclick: App.exportData }, "Export my data"),
        el("button", { class: "btn", onclick: App.importData }, "Import data")),
      el("div", { class: "mt-16", style: "border-top:1px solid var(--border);padding-top:16px;" },
        el("p", { class: "t-cap t-dim mb-8" }, "Danger zone"),
        el("button", { class: "btn danger small", onclick: () => {
          UI.confirmSheet({
            title: "Erase everything?",
            body: "All cards, history, streaks, and settings on this device will be deleted. Export a backup first if you're not sure. This cannot be undone.",
            confirmLabel: "Erase all data",
            danger: true,
            onConfirm: () => {
              localStorage.removeItem(Store.KEY);
              location.reload();
            }
          });
        } }, "Erase all data"))));

    // ---------- about ----------
    root.append(el("h2", null, "About & the science"));
    root.append(el("div", { class: "card reading" },
      el("p", { class: "t-sub", html:
        `<b class="t-hi">What this trains:</b> retention (spaced repetition at the edge of forgetting), understanding (explain / connect / elaborate), presence (day recall + real-life missions), and curation — judging what's worth keeping.<br><br>
         <b class="t-hi">Honest limits:</b> it builds memory habits and judgment; it does not raise IQ. Evidence for far transfer from brain-training drills is limited — that's why drills are warm-downs, not the core.<br><br>
         <b class="t-hi">Why nightly:</b> sleep consolidates memory. Reviewing right before sleep is the cheapest boost the literature offers.` })));
  }
};
