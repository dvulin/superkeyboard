/* Types with simulated keys inside the real index.html. Owned by the project manager; workers must not edit it.
   tools/pipeline.py adds this script to a copy of the page in reports/. */
window.addEventListener("load", async function () {
  "use strict";
  const results = [], $ = (id) => document.getElementById(id);
  const eq = (a, b, what) => (Object.is(a, b) ? "" : `${what}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
  const first = (...p) => p.find(Boolean) || "";
  async function check(name, fn) {
    let problem;
    try { problem = (await fn()) || ""; } catch (err) { problem = "threw " + err; }
    results.push([!problem, name, problem]);
  }

  // Records sounds instead of playing them: 1400 Hz = key, 220 Hz = error.
  const sounds = [];
  window.AudioContext = class {
    constructor() { this.currentTime = 0; this.state = "running"; this.destination = {}; }
    resume() { return Promise.resolve(); }
    createOscillator() { let f = 0; return { connect: (n) => n, start: () => sounds.push(f), stop() {}, frequency: { setValueAtTime: (v) => { f = v; }, exponentialRampToValueAtTime() {} } }; }
    createGain() { return { connect: (n) => n, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
  };
  const heard = () => sounds.splice(0).join();
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

  const panel = $("sk-text-panel"), display = $("sk-text-display"), kb = $("sk-keyboard"), mode = $("sk-select-typing-mode");
  const S = window.SK.registry.getLanguage("hr").strings, text = [...S["text.sample"]], N = text.length, LENGTH = 154;
  const index = window.SK.keyboardMapper.buildCharIndex(window.SK.keyboardMapper.loadLayout("hr-qwertz-iso"));

  function press(key, code, init) {
    const e = new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true, ...init });
    panel.dispatchEvent(e);
    return e.defaultPrevented;
  }
  function type(chars) {
    for (const c of chars) {
      const t = index.get(c), alt = t.level === "altgr";
      press(c, t.code, { shiftKey: t.level === "shift", ctrlKey: alt, altKey: alt, modifierAltGraph: alt });
    }
  }
  const cell = (i) => display.children[i];
  const has = (i, name) => cell(i).classList.contains("sk-cell--" + name);
  const progress = () => $("sk-progress").textContent.trim();
  const errors = () => $("sk-errors").textContent.trim();
  const hint = () => $("sk-hint").textContent.trim();
  const keys = (cls) => [...kb.querySelectorAll(".sk-key--" + cls)].map((k) => k.dataset.code).sort().join("+");
  const next = () => [1, 2, 3].map((n) => keys("next-" + n)).join("/");
  const setMode = (value) => change(mode, value);
  const capFill = (code) => getComputedStyle(kb.querySelector(`[data-code="${code}"] .sk-key__cap`)).fill;

  const box = (id) => $(id).getBoundingClientRect();
  const change = (node, value) => { node.value = value; node.dispatchEvent(new Event("change", { bubbles: true })); };
  async function loadFolder(files) {
    let done = false;
    const h = () => { done = true; };
    document.addEventListener("sk:textsloaded", h);
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    $("sk-text-folder").files = dt.files;
    $("sk-text-folder").dispatchEvent(new Event("change", { bubbles: true }));
    for (let i = 0; i < 100 && !done; i++) await new Promise((ok) => setTimeout(ok, 10));
    document.removeEventListener("sk:textsloaded", h);
    await new Promise((ok) => setTimeout(ok, 20));
  }

  await check("start with a built-in text", () => {
    const shown = display.textContent, t = window.SK.registry.texts().find((x) => x.text === shown);
    if (!t) return "the text is not one of the built-in texts: " + shown.slice(0, 40);
    const n = window.SK.scoringStorage.countChars(shown);
    return first(eq(document.documentElement.dataset.skReady, "true", "ready"), eq($("sk-status").textContent.trim(), "", "status line"),
      eq($("sk-text-length").value, "100", "default length"), eq(n >= 80 && n <= 120, true, `length in range (${n})`), eq($("sk-text-info").textContent.trim(), `${t.name} (${n})`, "text info"),
      eq(display.children.length, [...shown].length, "cells"), eq(has(0, "current"), true, "cursor on the first character"), eq(progress(), `0 / ${[...shown].length}`, "progress"), eq(errors(), "0", "errors"),
      eq(document.activeElement === panel, true, "panel is focused"), eq(hint(), "", "hint"), eq(mode.value, "strict", "default mode"), eq($("sk-load-info").textContent.trim(), "", "load info"), eq($("sk-time").textContent.trim(), "0:00", "time"), eq($("sk-cps").textContent.trim(), "0,0", "CPS"), eq($("sk-wpm").textContent.trim(), "0", "WPM"), eq($("sk-tooltip").hidden, true, "no tooltip"), eq($("sk-volume").value, "50", "volume"),
      eq($("sk-mode-text").disabled, false, "mode button"), eq($("sk-mode-text").getAttribute("aria-pressed"), "true", "aria-pressed"),
      eq($("sk-mode-learning").disabled && $("sk-mode-computer").disabled, true, "other modes disabled"));
  });

  await check("page layout", () => {
    const p = box("sk-text-panel"), k = box("sk-keyboard"), h = window.innerHeight, w = window.innerWidth;
    const big = first(eq($("sk-keyboard-size").value, "75", "default size"), eq(Math.abs(k.width - 825) < 4, true, `keyboard width ${k.width}, expected 825`), eq(p.bottom <= k.top, true, "keyboard below the text"),
      eq(h - k.bottom >= 0 && h - k.bottom <= 60, true, `keyboard at the bottom of the window (${Math.round(h - k.bottom)} px left)`), eq(p.height >= 0.3 * h, true, `text field height ${Math.round(p.height)} of ${h}`),
      eq(Math.abs(p.width - 0.75 * w) < 30, true, `text field width ${Math.round(p.width)} of ${w}`));
    if (big) return big;
    change($("sk-keyboard-size"), "50");
    const small = box("sk-keyboard").width;
    change($("sk-keyboard-size"), "75");
    return eq(Math.abs(small - 550) < 4, true, `keyboard width at 50 %: ${small}, expected 550`);
  });

  await check("new text and length", () => {
    const before = display.textContent;
    $("sk-new-text").click();
    const p = first(eq(display.textContent !== before, true, "another text"), eq(document.activeElement === panel, true, "focus"));
    if (p) return p;
    change($("sk-text-length"), "2000");
    return first(eq($("sk-text-info").textContent.includes(S["texts.nearest"]), true, "note about the nearest text"), eq($("sk-text-info").textContent.includes("primjer-14.txt"), true, "longest text"));
  });

  await check("a long text scrolls with the cursor", () => {
    const long = display.textContent;
    for (let i = 0; i < 6; i++) $("sk-font-increase").click();
    $("sk-restart").click();
    type([...long].slice(0, Math.floor(long.length * 0.9)));
    const c = display.querySelector(".sk-cell--current").getBoundingClientRect(), p = box("sk-text-panel"), scrolled = panel.scrollTop;
    for (let i = 0; i < 6; i++) $("sk-font-decrease").click();
    return first(eq(scrolled > 0, true, "panel scrolled"), eq(c.top >= p.top && c.bottom <= p.bottom, true, "cursor visible"), eq(box("sk-text-panel").height <= window.innerHeight * 0.75, true, "panel does not grow with the text"));
  });

  await check("own texts from a folder", async () => {
    change($("sk-text-length"), String(LENGTH));
    await loadFolder([new File([text.join("") + "\r\n"], "moj.txt"), new File([" "], "prazno.txt"), new File(["αβ"], "grcki.txt"), new File(["x"], "slika.png")]);
    const info = $("sk-load-info").textContent;
    return first(eq(display.textContent, text.join(""), "text from the folder"), eq($("sk-text-info").textContent.trim(), `moj.txt (${LENGTH})`, "text info"),
      eq(info.includes(`${S["texts.loaded"]} 1`), true, "loaded: " + info), eq(info.includes("prazno.txt") && info.includes("grcki.txt") && info.includes("αβ") && !info.includes("slika"), true, "skipped: " + info),
      eq(document.activeElement === panel, true, "focus"), eq(next(), "KeyG+ShiftRight/KeyO/KeyJ", "lookahead"));
  });

  await check("lookahead strengths and wrong key are visible", () => {
    const fills = ["KeyG", "KeyO", "KeyJ", "KeyQ"].map(capFill);
    press("x", "KeyX");
    fills.push(capFill("KeyX"));
    const bg = getComputedStyle(cell(0)).backgroundColor;
    return first(eq(new Set(fills).size, 5, "different key fills " + fills.join(" ")), eq(capFill("ShiftRight"), fills[0], "Shift has the same fill"),
      eq(bg !== getComputedStyle(cell(1)).backgroundColor, true, "wrong character has its own background"));
  });

  await check("strict: a wrong key stops and warns", () => {
    const p = first(eq(has(0, "current") && has(0, "rejected"), true, "cell"), eq(cell(0).dataset.typed, "x", "data-typed"), eq(errors(), "1", "errors"),
      eq(progress(), `0 / ${N}`, "progress"), eq(keys("error"), "KeyX", "wrong key"), eq(next(), "KeyG+ShiftRight/KeyO/KeyJ", "lookahead stays"));
    if (p) return p;
    press("Backspace", "Backspace");
    type("G");
    return first(eq(has(0, "correct") && !has(0, "rejected"), true, "right key goes on"), eq(has(1, "current"), true, "cursor"), eq(keys("error"), "", "mark removed"),
      eq(errors(), "1", "error stays counted"), eq(next(), "KeyO/KeyJ/KeyA", "lookahead moves"));
  });

  await check("strict: AltGr and the end of the text", () => {
    const at = text.indexOf("@");
    type(text.slice(1, at));
    const p = first(eq(progress(), `${at} / ${N}`, "progress"), eq(keys("next-1"), "AltRight+KeyV", "keys for @"));
    if (p) return p;
    type(text.slice(at));
    const q = first(eq(progress(), `${N} / ${N}`, "progress at the end"), eq(hint(), S["hint.done"], "hint"), eq(next(), "//", "no lookahead"), eq(errors(), "1", "errors"));
    if (q) return q;
    press("x", "KeyX");
    return eq(errors(), "1", "keys after the end");
  });

  await check("restart", () => {
    $("sk-restart").click();
    return first(eq(progress(), `0 / ${N}`, "progress"), eq(errors(), "0", "errors"), eq(hint(), "", "hint"), eq(document.activeElement === panel, true, "focus"));
  });

  await check("free: type on, correct with Backspace", () => {
    type("Go");
    setMode("free");
    const p = first(eq(progress(), `0 / ${N}`, "mode change starts again"), eq(document.activeElement === panel, true, "focus"));
    if (p) return p;
    type("Gx");
    const q = first(eq(has(1, "wrong") && has(2, "current"), true, "wrong character is entered"), eq(cell(1).dataset.typed, "x", "data-typed"), eq(errors(), "1", "errors"), eq(keys("error"), "KeyX", "wrong key"));
    if (q) return q;
    press("Backspace", "Backspace");
    const r = first(eq(has(1, "current") && !has(1, "wrong"), true, "deleted"), eq(errors(), "0", "corrected error is not counted"), eq(keys("error"), "", "mark removed"));
    if (r) return r;
    type(text.slice(1));
    return first(eq(progress(), `${N} / ${N}`, "progress"), eq(errors(), "0", "errors at the end"), eq(hint(), S["hint.done"], "hint"));
  });

  await check("free: an error that stays", () => {
    $("sk-restart").click();
    type("x" + text.slice(1).join(""));
    const p = first(eq(hint(), S["hint.finish"], "hint"), eq(errors(), "1", "errors"));
    if (p) return p;
    press("Enter", "Enter");
    return first(eq(hint(), S["hint.done"], "Enter finishes"), eq(errors(), "1", "errors stay"));
  });

  await check("browser keys stay with the browser", () => {
    $("sk-restart").click();
    const r = first(eq(press("r", "KeyR", { ctrlKey: true }), false, "Ctrl+R"), eq(press("Tab", "Tab"), false, "Tab"), eq(press(" ", "Space", { repeat: true }), true, "Space does not scroll"));
    return r || eq(progress(), `0 / ${N}`, "progress");
  });

  await check("hint without focus", () => {
    panel.blur();
    const away = hint();
    panel.focus();
    return first(eq(away, S["hint.focus"], "after blur"), eq(hint(), "", "after focus"));
  });

  await check("sounds", () => {
    $("sk-restart").click();
    setMode("strict");
    heard();
    press("x", "KeyX"); const wrong = heard();
    type("Go"); const right = heard();
    press("Shift", "ShiftLeft"); press("r", "KeyR", { ctrlKey: true }); const none = heard();
    $("sk-restart").click(); $("sk-new-text").click(); const buttons = heard();
    setMode("free"); type("Gx"); press("Backspace", "Backspace"); const free = heard();
    change($("sk-volume"), "0"); heard(); type("o"); const off = heard();
    change($("sk-volume"), "80"); const sample = heard();
    change($("sk-select-theme"), "dark"); change($("sk-select-theme"), "light"); const theme = heard();
    return first(eq(wrong, "220", "wrong key"), eq(right, "1400,1400", "right keys"), eq(none, "", "Shift and Ctrl+R"), eq(buttons, "", "buttons"), eq(free, "1400,220,1400", "free mode with Backspace"),
      eq(off, "", "volume 0"), eq(sample, "1400", "sample after a volume change"), eq(theme, "", "theme change"), eq(JSON.parse(localStorage.getItem("superkeyboard.v1.ui")).volume, 80, "stored volume"));
  });

  await check("stopwatch", async () => {
    const time = () => $("sk-time").textContent.trim();
    $("sk-restart").click();
    const zero = time();
    await wait(400);
    const waiting = time();
    type("G"); await wait(1300);
    const running = time();
    type(text.slice(1));
    const end = time();
    await wait(500);
    const after = time();
    $("sk-restart").click();
    return first(eq(zero, "0:00", "restart"), eq(waiting, "0:00", "waits for the first key"), eq(running, "0:01", "runs"), eq(/^0:0\d,\d$/.test(end), true, "final time with tenths: " + end), eq(after, end, "stopped"), eq(time(), "0:00", "new attempt"));
  });

  await check("live CPS", async () => {
    const cps = () => $("sk-cps").textContent.trim(), num = (t) => Number(t.replace(",", "."));
    $("sk-restart").click();
    const zero = cps();
    type(text.slice(0, 12)); await wait(1300);
    const a = cps(); await wait(1500);
    const b = cps();
    type(text.slice(12));
    const end = cps(); await wait(500);
    const after = cps();
    $("sk-restart").click();
    return first(eq(zero, "0,0", "restart"), eq(/^\d+,\d$/.test(a), true, "format: " + a), eq(num(a) > 0 && num(b) > 0 && num(b) < num(a), true, `falls during a pause: ${a} then ${b}`), eq(num(end) > num(b), true, "rises with typing: " + end), eq(after, end, "fixed at the end"), eq(cps(), "0,0", "new attempt"));
  });

  await check("live WPM", async () => {
    const show = (id) => $(id).textContent.trim();
    $("sk-restart").click();
    type(text.slice(0, 40)); await wait(1300);
    const c = Number(show("sk-cps").replace(",", ".")), w = Number(show("sk-wpm"));
    const label = document.querySelector('label[for="sk-wpm"]');
    $("sk-restart").click();
    return first(eq(w > 0 && Math.abs(w - 12 * c) <= 1.2, true, `12 x CPS: ${c} and ${w}`), eq(show("sk-wpm"), "0", "new attempt"), eq(label && label.textContent, "WPM", "label"),
      eq(Math.abs(box("sk-wpm").height - box("sk-cps").height) < 1 && getComputedStyle($("sk-wpm")).fontSize === getComputedStyle($("sk-cps")).fontSize, true, "looks like CPS"));
  });

  await check("free: the time ends with the last letter, not with Enter", async () => {
    const time = () => $("sk-time").textContent.trim();
    setMode("free");
    type("x"); await wait(500); type(text.slice(1));
    const last = time(); await wait(1200);
    const waiting = time();
    press("Enter", "Enter");
    const end = time();
    $("sk-restart").click();
    return first(eq(/^0:0\d,\d$/.test(last), true, "tenths at the last letter: " + last), eq(waiting, last, "stands still"), eq(end, last, "after Enter"));
  });

  await check("no hint moves the buttons", () => {
    const place = () => ["sk-restart", "sk-new-text", "sk-typing-bar", "sk-text-panel", "sk-keyboard"].map((id) => { const b = box(id); return [b.left, b.top, b.width, b.height].map(Math.round).join(" "); }).join("|");
    const problems = [], seen = [];
    setMode("free"); $("sk-restart").click();
    const calm = place(), empty = $("sk-hint").getClientRects().length ? getComputedStyle($("sk-hint")) : null;
    if (empty && box("sk-hint").width > 1 && parseFloat(empty.borderTopWidth) > 0) problems.push("the empty hint is visible");
    const look = (want) => {
      const h = box("sk-hint"), p = box("sk-text-panel");
      seen.push(hint());
      if (hint() !== S[want]) problems.push(`hint is "${hint()}", expected ${want}`);
      if (place() !== calm) problems.push(`${want} moves the page: ${calm} -> ${place()}`);
      if (h.width < 20 || h.bottom > box("sk-typing-bar").top + 2 || h.left < p.left || h.right > p.right) problems.push(want + " is not directly above the bar");
    };
    panel.blur(); look("hint.focus"); panel.focus();
    type("x" + text.slice(1).join("").slice(0, -1) + text[N - 1]);
    const typed = place();
    look2("hint.finish", typed); press("Enter", "Enter"); look2("hint.done", typed);
    $("sk-restart").click();
    return problems.join("; ");
    function look2(want, before) {
      if (hint() !== S[want]) problems.push(`hint is "${hint()}", expected ${want}`);
      const now = place().split("|"), old = before.split("|");
      if (now.join("|") !== old.join("|")) problems.push(want + " moves the page");
      const base = calm.split("|");
      if (now.slice(2).join("|") !== base.slice(2).join("|")) problems.push(`${want} changes the bar, the text field or the keyboard: ${base.slice(2)} -> ${now.slice(2)}`);
    }
  });

  await check("every option has a tooltip text", () => {
    const direct = { "sk-mode-learning": "modeLearning", "sk-mode-text": "modeText", "sk-mode-computer": "modeComputer", "sk-font-size-group": "fontSize", "sk-font-decrease": "fontDecrease", "sk-font-increase": "fontIncrease", "sk-restart": "restart", "sk-new-text": "newText", "sk-text-info": "textInfo" };
    const field = { "sk-select-language": "language", "sk-select-keyboard": "keyboard", "sk-keyboard-size": "keyboardSize", "sk-select-typing-mode": "typingMode", "sk-text-length": "length", "sk-text-folder": "folder", "sk-select-theme": "theme", "sk-select-font": "font", "sk-volume": "volume", "sk-time": "time", "sk-progress": "progress", "sk-cps": "cps", "sk-wpm": "wpm", "sk-errors": "errors" };
    const problems = [];
    for (const [id, key] of Object.entries(direct)) if ($(id).dataset.tip !== S["tip." + key]) problems.push(`#${id}: ${$(id).dataset.tip}`);
    for (const [id, key] of Object.entries(field)) {
      const f = $(id).closest(".sk-field");
      if (!f || f.dataset.tip !== S["tip." + key] || !f.querySelector("label, span")) problems.push(`field of #${id}: ${f && f.dataset.tip}`);
    }
    for (const c of $("sk-settings").children) if (!c.dataset.tip) problems.push("no text: " + c.textContent.trim().slice(0, 20));
    return first(problems.slice(0, 4).join("; "), eq($("sk-font-increase").getAttribute("aria-label"), S["settings.fontIncrease"], "aria-label stays"), eq(document.querySelectorAll("[title]").length, 0, "elements with title"),
      eq(!!document.getElementById($("sk-time").getAttribute("aria-labelledby")), true, "#sk-time has a label"));
  });

  const tip = $("sk-tooltip");
  const over = (node) => node.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse", relatedTarget: document.body }));
  const shown = () => (tip.hidden || getComputedStyle(tip).display === "none" ? "" : tip.textContent);

  await check("tooltips appear next to their option", async () => {
    const problems = [];
    for (const [id, key] of [["sk-mode-learning", "modeLearning"], ["sk-mode-computer", "modeComputer"], ["sk-select-language", "language"], ["sk-text-folder", "folder"], ["sk-volume", "volume"], ["sk-font-increase", "fontIncrease"], ["sk-cps", "cps"], ["sk-wpm", "wpm"], ["sk-new-text", "newText"]]) {
      const anchor = $(id).closest("[data-tip]");
      if (!anchor) { problems.push(id + " has no data-tip"); continue; }
      over(document.body); over($(id));
      if (shown()) problems.push(id + ": shown without a delay");
      await wait(600);
      const t = tip.getBoundingClientRect(), a = anchor.getBoundingClientRect();
      if (shown() !== S["tip." + key]) problems.push(`${id}: "${shown()}"`);
      if (t.left < 0 || t.top < 0 || t.right > window.innerWidth || t.bottom > window.innerHeight) problems.push(id + ": outside the window");
      if (t.bottom > a.top && t.top < a.bottom) problems.push(id + ": covers its option");
      if (t.width > 330 || t.width < 40) problems.push(`${id}: width ${Math.round(t.width)}`);
    }
    const css = getComputedStyle(tip);
    if (css.position !== "fixed" || css.pointerEvents !== "none") problems.push("CSS of the tooltip");
    if (css.color === css.backgroundColor || css.backgroundColor === "rgba(0, 0, 0, 0)") problems.push("colours of the tooltip");
    over(document.body);
    return first(problems.slice(0, 4).join("; "), eq(shown(), "", "hidden after leaving"));
  });

  await check("tooltips give way to typing and clicks, and work from the keyboard", async () => {
    over($("sk-cps")); await wait(600);
    const before = shown();
    panel.focus(); type("G");
    const typing = shown();
    over(document.body); over($("sk-restart")); await wait(600);
    $("sk-restart").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    const clicked = shown();
    $("sk-restart").dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" }));
    $("sk-restart").click(); over(document.body);
    $("sk-text-length").focus(); await wait(600);
    const byKeyboard = shown();
    panel.focus();
    return first(eq(before, S["tip.cps"], "shown"), eq(typing, "", "typing hides it"), eq(clicked, "", "a click hides it"), eq(byKeyboard, S["tip.length"], "focus shows it"), eq(shown(), "", "leaving with the keyboard hides it"));
  });

  await check("logo", async () => {
    const img = $("sk-logo"), icon = document.querySelector('link[rel="icon"]');
    for (let i = 0; i < 50 && !img.complete; i++) await wait(10);
    const b = img.getBoundingClientRect(), h = box("sk-header");
    return first(eq(img.naturalWidth > 0, true, "image loaded"), eq(img.getAttribute("src"), "img/logo.svg", "src"), eq(icon && icon.getAttribute("href"), "img/logo.svg", "tab icon"), eq(Math.abs(b.height - 36) < 1, true, `height ${b.height}`),
      eq(b.right <= h.left + 1 && Math.abs(b.top + b.height / 2 - h.top - h.height / 2) < 6, true, "title right next to the logo"), eq($("sk-header").textContent, S["app.title"], "title"));
  });

  await check("settings bar: width and wrapping", () => {
    const bar = $("sk-settings"), wide = bar.getBoundingClientRect().width / window.innerWidth, problems = [];
    for (const c of bar.children) if (!c.classList.contains("sk-field") && c.id !== "sk-font-size-group") problems.push("not a field: " + (c.id || c.tagName));
    for (const w of [1440, 1000, 700, 500, 380]) {
      document.body.style.width = w + "px";
      const r = bar.getBoundingClientRect();
      for (const f of bar.children) {
        const parts = [...f.children].map((c) => c.getBoundingClientRect()).filter((b) => b.width > 4 && b.height > 4), mid = parts.map((b) => b.top + b.height / 2), name = f.textContent.trim().slice(0, 20);
        if (parts.length && Math.max(...mid) - Math.min(...mid) > 8) problems.push(`"${name}" breaks at ${w} px`);
        if (parts.some((b) => b.right > r.right + 1)) problems.push(`"${name}" overflows at ${w} px`);
      }
    }
    document.body.style.width = "";
    return first(eq(wide >= 0.95, true, `width ${Math.round(wide * 100)} % of the window`), eq(Math.abs(box("sk-top").width - box("sk-settings").width) < 2, true, "header as wide as the bar"), problems.slice(0, 4).join("; "));
  });

  await check("mode is stored", () => eq(JSON.parse(localStorage.getItem("superkeyboard.v1.typing")).typingMode, "free", "typingMode"));

  await check("layout: Enter gap, font size group, page width", () => {
    const cap = kb.querySelector('[data-code="Enter"] .sk-key__cap'), at = (x, y) => cap.isPointInFill(new DOMPoint(x, y));
    const tops = [...$("sk-font-size-group").children].map((c) => { const b = c.getBoundingClientRect(); return b.top + b.height / 2; });
    return first(eq(at(829, 150), true, "Enter lower part starts at 827"), eq(at(825.5, 150), false, "gap to the left neighbour"), eq(at(815, 116), true, "Enter upper part ends at 118"), eq(at(815, 119.5), false, "gap below the notch"),
      eq(Math.max(...tops) - Math.min(...tops) < 6, true, "font size controls on one line"), eq(document.documentElement.scrollWidth <= window.innerWidth, true, "no horizontal scrollbar"),
      eq($("sk-text-panel").contains($("sk-restart")), false, "restart is outside the text panel"));
  });

  // Leave a state worth a screenshot: free mode, one wrong character, cursor in the text.
  setMode("free");
  type(text.slice(0, 11)); press("k", "KeyK"); type(text.slice(12, 20));
  over(document.body);
  if ($("sk-wpm")) over($("sk-wpm"));
  const out = document.createElement("pre"), ok = results.filter((r) => r[0]).length;
  out.id = "sk-check-result";
  out.hidden = true;
  out.textContent = `${ok === results.length ? "PASS" : "FAIL"} ${ok}/${results.length}\n` + results.map((r) => `${r[0] ? "ok  " : "FAIL"} ${r[1]}${r[2] ? " -- " + r[2] : ""}`).join("\n");
  document.body.append(out);
});
