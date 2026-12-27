/* Unit tests of all modules, up to task v0.2. Owned by the project manager; workers must not edit it. */
(async function () {
  "use strict";
  const KB_KEY = "superkeyboard.v1.keyboard", UI_KEY = "superkeyboard.v1.ui", TYPING_KEY = "superkeyboard.v1.typing",
    LENGTH_KEY = "superkeyboard.v1.textlength", TEXTS_KEY = "superkeyboard.v1.texts", ALL_KEYS = [KB_KEY, UI_KEY, TYPING_KEY, LENGTH_KEY, TEXTS_KEY];
  const results = [];
  const errors = [];
  document.addEventListener("sk:error", (e) => errors.push(e.detail));

  function check(name, fn) {
    errors.length = 0;
    try {
      const problem = fn();
      results.push([!problem, name, problem || ""]);
    } catch (err) {
      results.push([false, name, "threw " + err]);
    }
  }
  async function checkAsync(name, fn) {
    errors.length = 0;
    try {
      const problem = await fn();
      results.push([!problem, name, problem || ""]);
    } catch (err) {
      results.push([false, name, "threw " + err]);
    }
  }
  const eq = (a, b, what) => (Object.is(a, b) ? "" : `${what}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
  const first = (...p) => p.find(Boolean) || "";
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const el = (tag) => document.getElementById("sandbox").appendChild(document.createElement(tag));
  const codes = () => errors.map((e) => e.code).join(",");
  const change = (node, value) => { node.value = value; node.dispatchEvent(new Event("change", { bubbles: true })); };
  const newControls = () => ({
    language: el("select"), theme: el("select"), font: el("select"),
    fontDecrease: el("button"), fontIncrease: el("button"), fontSize: el("output"),
  });
  const once = (type, fn) => {
    let detail = null;
    const h = (e) => { detail = e.detail; };
    document.addEventListener(type, h); fn(); document.removeEventListener(type, h);
    return detail;
  };

  const saved = ALL_KEYS.map((k) => localStorage.getItem(k));
  const reset = () => ALL_KEYS.forEach((k) => localStorage.removeItem(k));
  const SK = window.SK || {};
  const KM = SK.keyboardMapper || {}, I18 = SK.i18nThemes || {}, IV = SK.inputValidator || {}, LA = SK.lookaheadEngine || {}, TV = SK.textView || {}, TL = SK.scoringStorage || {}, SND = SK.sound || {}, TIP = SK.tooltip || {};

  check("all scripts load without errors", () => window.__loadErrors.join("; "));

  check("SK has exactly the contract properties", () =>
    eq(Object.keys(SK).sort().join(), "errors,i18nThemes,inputValidator,keyboardMapper,lookaheadEngine,registry,scoringStorage,sound,storage,textView,tooltip", "keys of SK"));

  check("canonical layout is valid", () => {
    const L = KM.loadLayout("hr-qwertz-iso");
    const n = (r) => L.keys.filter((k) => k.role === r).length;
    const v = KM.validateLayout(clone(L));
    return first(v.ok ? "" : v.errors.join("; "), eq(L.keys.length, 62, "keys"), eq(n("char"), 49, "char"),
      eq(n("modifier"), 8, "modifier"), eq(n("control"), 5, "control"),
      Object.isFrozen(L) && Object.isFrozen(L.keys) && Object.isFrozen(L.keys[1].levels) ? "" : "layout is not deeply frozen");
  });

  const by = (L, code) => L.keys.find((k) => k.code === code);
  const breakers = {
    V1: [(L) => { L.schemaVersion = 2; }],
    V2: [(L) => { L.lang = "HR"; }, (L) => { L.id = "Bad Id"; }, (L) => { L.standard = "JIS"; }, (L) => { L.grid.cols = 0; }],
    V3: [(L) => { by(L, "KeyW").code = "KeyQ"; }, (L) => { by(L, "KeyW").code = ""; }],
    V4: [(L) => { by(L, "Backspace").w = 3; }, (L) => { by(L, "KeyA").w = 0; }, (L) => { by(L, "Backquote").x = -1; }],
    V5: [(L) => { by(L, "KeyQ").x = 2; }, (L) => { by(L, "Enter").shape = "rect"; }],
    V6: [(L) => { by(L, "KeyQ").role = "letter"; }, (L) => { by(L, "KeyQ").finger = "L1"; }, (L) => { by(L, "KeyQ").shape = "circle"; }],
    V7: [(L) => { delete by(L, "KeyQ").levels.base; }, (L) => { delete by(L, "KeyQ").levels; }],
    V8: [(L) => { by(L, "KeyQ").levels.base = "qq"; }, (L) => { by(L, "Semicolon").levels.base = "c\u030C"; }, (L) => { by(L, "KeyQ").levels.ctrl = "q"; }],
    V9: [(L) => { by(L, "KeyR").dead = ["altgr"]; }],
  };
  Object.keys(breakers).forEach((rule) => check(`validateLayout reports ${rule}`, () => {
    for (let i = 0; i < breakers[rule].length; i++) {
      const L = clone(KM.loadLayout("hr-qwertz-iso"));
      breakers[rule][i](L);
      const v = KM.validateLayout(L);
      if (v.ok || !v.errors.some((e) => e.startsWith(rule))) return `case ${i + 1}: got ok=${v.ok} ${v.errors.join("; ")}`;
    }
    return "";
  }));
  check("validateLayout never throws", () => {
    for (const bad of [null, undefined, 1, "x", [], {}, { keys: null }, { keys: [null, 5, {}] }]) if (KM.validateLayout(bad).ok) return `accepted ${JSON.stringify(bad)}`;
    return "";
  });

  check("character index", () => {
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso"));
    if (idx.size !== 114) return eq(idx.size, 114, "index size");
    const abc = "abcčćdđefghijklmnoprsštuvzž";
    for (const c of abc + abc.toLocaleUpperCase("hr")) if (!KM.findChar(idx, c)) return `missing ${c}`;
    const want = {
      z: "KeyY/base/", y: "KeyZ/base/", "Đ": "BracketRight/shift/Shift", "@": "KeyV/altgr/AltGr",
      "<": "IntlBackslash/base/", ">": "IntlBackslash/shift/Shift", "c\u030C": "Semicolon/base/", "\n": "Enter/base/", " ": "Space/base/",
    };
    for (const c of Object.keys(want)) {
      const t = KM.findChar(idx, c);
      const p = eq(t && `${t.code}/${t.level}/${t.modifiers.join("+")}`, want[c], JSON.stringify(c));
      if (p) return p;
    }
    return first(eq(KM.findChar(idx, "„"), null, "„"), eq(KM.findChar(idx, "ˇ"), null, "dead key ˇ"));
  });

  check("rendering", () => {
    const host = el("div");
    const L = KM.loadLayout("hr-qwertz-iso");
    host.textContent = "old";
    const svg = KM.renderKeyboard(L, host);
    const n = (s) => host.querySelectorAll(s).length;
    const q = KM.getKeyElement(host, "KeyQ");
    return first(
      eq(svg.namespaceURI, "http://www.w3.org/2000/svg", "namespace"), eq(host.childNodes.length, 1, "host children"),
      eq(svg.getAttribute("viewBox"), "0 0 900 300", "viewBox"), eq(svg.getAttribute("aria-hidden"), "true", "aria-hidden"),
      eq(svg.hasAttribute("width") || svg.hasAttribute("height"), false, "width/height attribute"),
      eq(svg.classList.contains("sk-keyboard__svg"), true, "svg class"),
      eq(n("g.sk-key"), 62, ".sk-key"), eq(n(".sk-key__cap"), 62, ".sk-key__cap"), eq(n("path.sk-key__cap"), 1, "path caps"),
      eq(n(".sk-key--char"), 49, "char"), eq(n(".sk-key--homing"), 2, "homing"),
      eq(n("text.sk-key__label--main"), 44, "main"), eq(n("text.sk-key__label--base"), 17, "base"),
      eq(n("text.sk-key__label--shift"), 17, "shift"), eq(n("text.sk-key__label--altgr"), 29, "altgr"),
      eq(n("text.sk-key__label"), 107, "all labels"),
      eq(q && q.dataset.code, "KeyQ", "getKeyElement"), eq(q && q.dataset.finger, "L5", "data-finger"),
      eq(KM.getKeyElement(host, "KeyY").querySelector(".sk-key__label--main").textContent, "Z", "legend of KeyY"),
      eq(KM.getKeyElement(host, "Nope"), null, "unknown code"));
  });

  check("unknown layout is SK-KB-001", () => {
    try { KM.loadLayout("nope"); } catch (e) { return first(eq(e.code, "SK-KB-001", "code"), eq(e instanceof SK.errors.SkError, true, "SkError")); }
    return "did not throw";
  });

  check("keyboard init, change and persistence", () => {
    reset();
    const host = el("div"), select = el("select");
    const r = KM.init({ host, select });
    const p = first(eq(r.layout.id, "hr-qwertz-iso", "layout"), eq(r.charIndex.size, 114, "charIndex"), eq(select.options.length, 1, "options"),
      eq(select.value, "hr-qwertz-iso", "value"), eq(host.querySelectorAll(".sk-key").length, 62, "keys"),
      eq(localStorage.getItem(KB_KEY), null, "write without a user change"), eq(codes(), "", "errors"));
    if (p) return p;
    const d = once("sk:layoutchange", () => change(select, "hr-qwertz-iso"));
    return first(eq(d && d.layoutId, "hr-qwertz-iso", "sk:layoutchange"),
      eq(JSON.stringify(JSON.parse(localStorage.getItem(KB_KEY)), ["layoutId", "schemaVersion"]), '{"layoutId":"hr-qwertz-iso","schemaVersion":1}', "stored"));
  });

  check("stored unknown layout falls back with SK-LS-002", () => {
    const bad = '{"schemaVersion":1,"layoutId":"nope"}';
    localStorage.setItem(KB_KEY, bad);
    const r = KM.init({ host: el("div"), select: el("select") });
    return first(eq(r.layout.id, "hr-qwertz-iso", "layout"), eq(codes(), "SK-LS-002", "errors"),
      eq(/layoutId/.test(errors[0].detail), true, "detail names the field"), eq(localStorage.getItem(KB_KEY), bad, "stored value untouched"));
  });

  check("i18n init with defaults", () => {
    reset();
    const root = el("div"), a = root.appendChild(document.createElement("p")), c = newControls();
    a.dataset.i18n = "mode.learning";
    a.dataset.i18nAttr = "aria-label:modes.region;title:settings.theme";
    I18.init({ root, controls: c });
    const s = I18.getUiState(), h = document.documentElement;
    return first(eq([s.lang, s.themeId, s.fontId, s.fontSizePx].join(), "hr,light,mono,28", "state"), eq(a.textContent, "Učenje", "data-i18n"),
      eq(a.getAttribute("aria-label"), "Način rada", "data-i18n-attr 1"), eq(a.title, "Tema", "data-i18n-attr 2"),
      eq([...c.theme.options].map((o) => o.value + "=" + o.textContent).join(), "light=Svijetla,dark=Tamna", "themes"),
      eq([...c.font.options].map((o) => o.value).join(), "sans,serif,mono", "fonts"), eq(c.language.options[0].textContent, "Hrvatski", "language"),
      eq(h.lang, "hr", "html lang"), eq(h.dataset.theme, "light", "theme"), eq(h.style.getPropertyValue("--sk-text-size").trim(), "28px", "size"),
      eq(/Consolas/.test(h.style.getPropertyValue("--sk-text-font")), true, "font"), eq(c.fontSize.textContent, "28 px", "output"),
      eq(localStorage.getItem(UI_KEY), null, "write without a user change"), eq(codes(), "", "errors"));
  });

  check("UI changes apply, persist and are restored", () => {
    reset();
    const c = newControls();
    I18.init({ root: el("div"), controls: c });
    const d = once("sk:uichange", () => change(c.theme, "dark"));
    change(c.font, "serif");
    c.fontIncrease.click(); c.fontIncrease.click(); c.fontDecrease.click();
    const st = JSON.parse(localStorage.getItem(UI_KEY));
    const p = first(eq(d && d.themeId, "dark", "sk:uichange"), eq(document.documentElement.dataset.theme, "dark", "theme"),
      eq([st.schemaVersion, st.lang, st.themeId, st.fontId, st.fontSizePx].join(), "1,hr,dark,serif,32", "stored"));
    if (p) return p;
    const c2 = newControls();
    I18.init({ root: el("div"), controls: c2 });
    const s = I18.getUiState();
    return first(eq([s.themeId, s.fontId, s.fontSizePx].join(), "dark,serif,32", "restored"),
      eq([c2.theme.value, c2.font.value, c2.fontSize.textContent].join(), "dark,serif,32 px", "controls"));
  });

  check("font size limits", () => {
    reset();
    I18.init({ root: el("div"), controls: newControls() });
    const p = first(eq(I18.applyFontSize(10), 16, "10"), eq(I18.applyFontSize(99), 64, "99"));
    if (p) return p;
    const c = newControls();
    I18.init({ root: el("div"), controls: c });
    for (let i = 0; i < 20; i++) c.fontIncrease.click();
    const q = first(eq(c.fontIncrease.disabled, true, "increase disabled"), eq(I18.getUiState().fontSizePx, 64, "max"));
    if (q) return q;
    for (let i = 0; i < 20; i++) c.fontDecrease.click();
    return first(eq(c.fontDecrease.disabled, true, "decrease disabled"), eq(I18.getUiState().fontSizePx, 16, "min"));
  });

  check("damaged storage uses defaults with SK-LS-002", () => {
    const cases = [["{", "hr,light,mono,28"], ['{"schemaVersion":2,"lang":"hr","themeId":"dark","fontId":"sans","fontSizePx":20}', "hr,light,mono,28"],
      ['{"schemaVersion":1,"lang":"hr","themeId":"dark","fontId":"sans","fontSizePx":"big"}', "hr,dark,sans,28"]];
    for (const [raw, want] of cases) {
      errors.length = 0;
      localStorage.setItem(UI_KEY, raw);
      I18.init({ root: el("div"), controls: newControls() });
      const s = I18.getUiState();
      const p = first(eq([s.lang, s.themeId, s.fontId, s.fontSizePx].join(), want, raw), eq(codes(), "SK-LS-002", raw), eq(localStorage.getItem(UI_KEY), raw, "stored value untouched"));
      if (p) return p;
    }
    return "";
  });

  const enter = (session, text) => [...text].reduce((s, c) => IV.applyChar(s, c), session);
  const show = (s) => `${s.typed.join("")}|${s.rejected}|${s.errors}|${s.done}`;

  check("createSession", () => {
    const s = IV.createSession("c\u030Ca", "strict"), bad = IV.createSession("a", "nope"), empty = IV.createSession("", "free");
    return first(eq(s.chars.join("|"), "č|a", "chars are NFC code points"), eq(show(s), "|null|0|false", "start"), eq(s.typingMode, "strict", "mode"),
      eq(bad.typingMode, "strict", "unknown mode"), eq(empty.done, true, "empty text is done"),
      eq(Object.isFrozen(s) && Object.isFrozen(s.chars) && Object.isFrozen(s.typed), true, "frozen"));
  });

  check("strict mode", () => {
    const a = IV.createSession("ab", "strict"), wrong = enter(a, "xy"), right = enter(wrong, "a"), end = enter(right, "b");
    return first(eq(show(wrong), "|y|2|false", "two wrong keys"), eq(show(a), "|null|0|false", "input session unchanged"),
      eq(show(right), "a|null|2|false", "right key"), eq(IV.applyBackspace(right) === right, true, "Backspace returns the same object"),
      eq(show(end), "ab|null|2|true", "done"), eq(IV.applyChar(end, "c") === end, true, "after done the same object"),
      eq(IV.applyChar(IV.createSession("č", "strict"), "c\u030C").done, true, "char is NFC-normalised"));
  });

  check("free mode", () => {
    const a = IV.createSession("abc", "free"), wrong = enter(a, "ax"), fixed = IV.applyBackspace(wrong), end = enter(fixed, "bc");
    const full = enter(a, "axc"), more = IV.applyChar(full, "d"), closed = IV.applyChar(full, "\n"), late = enter(IV.applyBackspace(IV.applyBackspace(full)), "bc");
    return first(eq(show(wrong), "ax|null|1|false", "wrong char is entered"), eq(show(fixed), "a|null|0|false", "corrected error disappears"),
      eq(show(end), "abc|null|0|true", "done without errors"), eq(show(full), "axc|null|1|false", "full with an error is not done"),
      eq(more === full, true, "extra char returns the same object"), eq(show(closed), "axc|null|1|true", "Enter finishes"),
      eq(IV.applyBackspace(closed) === closed, true, "Backspace after done"), eq(IV.applyBackspace(a) === a, true, "Backspace at the start"),
      eq(show(late), "abc|null|0|true", "correction at the end"));
  });

  check("readKey", () => {
    const k = (key, init) => { const r = IV.readKey(new KeyboardEvent("keydown", { key, ...init })); return r === null ? "null" : r.type + (r.type === "char" ? ":" + r.char : ""); };
    const cases = [["a", {}, "char:a"], ["Đ", { shiftKey: true }, "char:Đ"], [" ", {}, "char: "], ["Enter", {}, "char:\n"], ["Backspace", {}, "backspace"],
      ["Backspace", { repeat: true }, "backspace"], ["a", { repeat: true }, "ignore"], [" ", { repeat: true }, "ignore"], ["Enter", { repeat: true }, "ignore"],
      ["r", { ctrlKey: true }, "null"], ["a", { altKey: true }, "null"], ["a", { metaKey: true }, "null"], ["Backspace", { ctrlKey: true }, "null"],
      ["@", { ctrlKey: true, altKey: true, modifierAltGraph: true }, "char:@"], ["Dead", {}, "null"], ["a", { isComposing: true }, "null"],
      ["Tab", {}, "null"], ["Shift", {}, "null"], ["AltGraph", { modifierAltGraph: true }, "null"], ["ArrowLeft", {}, "null"], ["F5", {}, "null"], ["Escape", {}, "null"]];
    return first(...cases.map(([key, init, want]) => eq(k(key, init), want, `${key} ${JSON.stringify(init)}`)));
  });

  const newTyping = (text) => {
    const panel = el("section"), modeSelect = el("select"), restart = el("button"), seen = [];
    panel.tabIndex = 0;
    ["strict", "free"].forEach((v) => modeSelect.append(new Option(v, v)));
    const h = (e) => seen.push(e.detail);
    document.addEventListener("sk:typingchange", h);
    const ctl = IV.init({ panel, modeSelect, restart, text });
    const press = (key, code, init) => { const e = new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true, ...init }); panel.dispatchEvent(e); return e.defaultPrevented; };
    return { panel, modeSelect, restart, seen, ctl, press, last: () => seen[seen.length - 1], end: () => document.removeEventListener("sk:typingchange", h) };
  };

  check("input-validator init, keys and events", () => {
    reset();
    const t = newTyping("ab");
    try {
      const p = first(eq(t.seen.length, 1, "events after init"), eq(t.last().key, null, "key after init"), eq(t.modeSelect.value, "strict", "default mode"),
        eq(localStorage.getItem(TYPING_KEY), null, "write without a user change"), eq(t.ctl.getSession() === t.last().session, true, "getSession"));
      if (p) return p;
      const wrong = t.press("x", "KeyX"), d1 = t.last(), right = t.press("a", "KeyA"), d2 = t.last(), n = t.seen.length;
      const back = t.press("Backspace", "Backspace"), rep = t.press(" ", "Space", { repeat: true }), ctrl = t.press("r", "KeyR", { ctrlKey: true }), tab = t.press("Tab", "Tab");
      return first(eq(wrong && right, true, "typing keys call preventDefault"), eq(JSON.stringify(d1.key), '{"code":"KeyX","correct":false}', "wrong key"),
        eq(show(d1.session), "|x|1|false", "after x"), eq(JSON.stringify(d2.key), '{"code":"KeyA","correct":true}', "right key"),
        eq(back, true, "Backspace calls preventDefault"), eq(rep, true, "repeated Space calls preventDefault"), eq(ctrl || tab, false, "Ctrl+R and Tab stay with the browser"),
        eq(t.seen.length, n, "no event without a change"));
    } finally { t.end(); }
  });

  check("typing mode change, restart, setText and persistence", () => {
    reset();
    const t = newTyping("ab");
    try {
      t.press("a", "KeyA");
      change(t.modeSelect, "free");
      const p = first(eq(show(t.ctl.getSession()), "|null|0|false", "mode change starts again"), eq(t.ctl.getSession().typingMode, "free", "mode"),
        eq(JSON.stringify(JSON.parse(localStorage.getItem(TYPING_KEY)), ["schemaVersion", "typingMode"]), '{"schemaVersion":1,"typingMode":"free"}', "stored"));
      if (p) return p;
      t.press("a", "KeyA"); t.press("x", "KeyX");
      const d = t.last();
      t.press("Backspace", "Backspace");
      const e = t.last();
      t.restart.click();
      const f = t.last();
      t.ctl.setText("č");
      const q = first(eq(show(d.session), "ax|null|1|false", "free typing"), eq(d.key.correct, false, "correct flag"), eq(show(e.session), "a|null|0|false", "Backspace"),
        eq(e.key, null, "key after Backspace"), eq(show(f.session), "|null|0|false", "restart"), eq(t.last().session.chars.join(""), "č", "setText"), eq(t.last().session.typingMode, "free", "mode after setText"));
      if (q) return q;
    } finally { t.end(); }
    const t2 = newTyping("ab");
    t2.end();
    const r1 = first(eq(t2.modeSelect.value, "free", "restored select"), eq(t2.ctl.getSession().typingMode, "free", "restored mode"));
    if (r1) return r1;
    errors.length = 0;
    localStorage.setItem(TYPING_KEY, '{"schemaVersion":1,"typingMode":"x"}');
    const t3 = newTyping("ab");
    t3.end();
    return first(eq(t3.ctl.getSession().typingMode, "strict", "invalid stored mode"), eq(codes(), "SK-LS-002", "errors"));
  });

  check("textView", () => {
    const host = el("p");
    const cells = () => [...host.children].map((c) => [c.textContent, ...["correct", "wrong", "current", "rejected"].filter((n) => c.classList.contains("sk-cell--" + n)), c.dataset.typed || ""].join(","));
    host.textContent = "old";
    TV.render(enter(IV.createSession("a bc", "free"), "ax "), host);
    const free = cells().join(";");
    TV.render(enter(IV.createSession("ab", "strict"), "a "), host);
    const strict = cells().join(";");
    TV.render(enter(IV.createSession("ab", "strict"), "ab"), host);
    return first(eq(free, "a,correct,; ,wrong,x;b,wrong,␣;c,current,", "free"), eq(strict, "a,correct,;b,current,rejected,␣", "strict"), eq(cells().join(";"), "a,correct,;b,correct,", "done"),
      eq(host.childNodes.length, 2, "only cells"), eq([...host.children].every((c) => c.tagName === "SPAN" && c.classList.contains("sk-cell")), true, "span.sk-cell"),
      eq(host.getAttribute("role") + host.getAttribute("aria-label"), "imgab", "role and aria-label"));
  });

  check("lookahead compute", () => {
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso"));
    const s = (t) => t.map((x) => [x.rank, x.char, x.code, x.modifiers.join("+")].join(",")).join(";");
    return first(eq(s(LA.compute([..."aĐ@z"], 0, idx)), "1,a,KeyA,;2,Đ,BracketRight,Shift;3,@,KeyV,AltGr", "three"), eq(s(LA.compute([..."aĐ@z"], 3, idx)), "1,z,KeyY,", "end of text"),
      eq(LA.compute([..."ab"], 2, idx).length, 0, "after the end"), eq(s(LA.compute([..."„a"], 0, idx)), "1,„,,;2,a,KeyA,", "unknown char"), eq(LA.compute([..."abcd"], 0, idx, 2).length, 2, "count"));
  });

  check("lookahead apply and markKey", () => {
    const host = el("div"), L = KM.loadLayout("hr-qwertz-iso"), idx = KM.buildCharIndex(L);
    KM.renderKeyboard(L, host);
    const marks = () => [1, 2, 3].map((n) => [...host.querySelectorAll(".sk-key--next-" + n)].map((k) => k.dataset.code).sort().join("+")).join("/");
    const go = (t) => { LA.apply(host, LA.compute([...t], 0, idx)); return marks(); };
    const bad = () => [...host.querySelectorAll(".sk-key--error")].map((k) => k.dataset.code).join("+");
    const p = first(eq(go("abc"), "KeyA/KeyB/KeyC", "abc"), eq(go("ssa"), "KeyS//KeyA", "lowest rank wins"), eq(go("Goj"), "KeyG+ShiftRight/KeyO/KeyJ", "left hand key"),
      eq(go("Đur"), "BracketRight+ShiftLeft/KeyU/KeyR", "right hand key"), eq(go("@AB"), "AltRight+KeyV/KeyA/KeyB", "AltGr; no Shift for later ranks"), eq(go("„ab"), "/KeyA/KeyB", "unknown char"));
    if (p) return p;
    LA.apply(host, []);
    const cleared = marks();
    LA.markKey(host, "KeyX"); const one = bad(); LA.markKey(host, "KeyY"); const two = bad(); LA.markKey(host, "Nope"); const none = bad(); LA.markKey(host, "KeyX"); LA.markKey(host, null);
    return first(eq(cleared, "//", "cleared"), eq(one, "KeyX", "markKey"), eq(two, "KeyY", "only one"), eq(none, "", "unknown code"), eq(bad(), "", "null"));
  });

  check("storage: a missing field is not an error", () => {
    reset();
    localStorage.setItem(KB_KEY, '{"schemaVersion":1,"layoutId":"x"}');
    const s = SK.storage.readState(KB_KEY, { layoutId: { default: "d", isValid: (v) => v === "x" }, scalePercent: { default: 75, isValid: Number.isInteger } });
    const p = first(eq(JSON.stringify([s.layoutId, s.scalePercent]), '["x",75]', "missing field"), eq(codes(), "", "errors"));
    if (p) return p;
    localStorage.setItem(KB_KEY, '{"schemaVersion":1,"layoutId":"x","scalePercent":"big"}');
    const t = SK.storage.readState(KB_KEY, { layoutId: { default: "d", isValid: (v) => v === "x" }, scalePercent: { default: 75, isValid: Number.isInteger } });
    return first(eq(JSON.stringify([t.layoutId, t.scalePercent]), '["x",75]', "invalid field"), eq(codes(), "SK-LS-002", "errors"));
  });

  check("keyboard size", () => {
    reset();
    const host = el("div"), select = el("select"), sizeSelect = el("select");
    const scale = (h) => h.style.getPropertyValue("--sk-keyboard-scale").trim();
    KM.init({ host, select, sizeSelect });
    const p = first(eq([...sizeSelect.options].map((o) => o.value).join(), "50,75,100,125", "options"), eq(sizeSelect.value, "75", "default"), eq(Number(scale(host)), 0.75, "scale"), eq(localStorage.getItem(KB_KEY), null, "write without a user change"));
    if (p) return p;
    change(sizeSelect, "100");
    const st = JSON.parse(localStorage.getItem(KB_KEY));
    const q = first(eq(Number(scale(host)), 1, "scale after change"), eq([st.layoutId, st.scalePercent].join(), "hr-qwertz-iso,100", "stored"));
    if (q) return q;
    const h2 = el("div"), s2 = el("select"), sel2 = el("select");
    KM.init({ host: h2, select: sel2, sizeSelect: s2 });
    const r = first(eq(s2.value, "100", "restored"), eq(Number(scale(h2)), 1, "restored scale"));
    if (r) return r;
    change(sel2, "hr-qwertz-iso");
    return eq(JSON.parse(localStorage.getItem(KB_KEY)).scalePercent, 100, "layout change keeps the size");
  });

  check("built-in texts", () => {
    const L = SK.registry.texts(), idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso"));
    return first(eq(L.length, 14, "count"), eq(L.filter((t) => [...t.text].some((c) => !idx.has(c))).map((t) => t.name).join(), "", "not typable"));
  });

  check("textView follow", () => {
    const box = document.body.appendChild(document.createElement("div")), p = box.appendChild(document.createElement("p"));
    box.style.cssText = "position:absolute;left:0;top:0;width:200px;height:120px;overflow-y:auto;font:16px/30px monospace";
    p.style.margin = "0";
    const inside = () => { const c = p.querySelector(".sk-cell--current").getBoundingClientRect(), b = box.getBoundingClientRect(); return c.top >= b.top - 1 && c.bottom <= b.bottom + 1; };
    const s = IV.createSession("abcd efgh ".repeat(40), "strict");
    TV.render(s, p); TV.follow(p, box);
    const atStart = box.scrollTop;
    TV.render(enter(s, "abcd efgh ".repeat(25)), p); TV.follow(p, box);
    const moved = box.scrollTop, seen = inside();
    TV.render(s, p); TV.follow(p, box);
    const back = inside();
    box.remove();
    return first(eq(atStart, 0, "start"), eq(moved > 0 && seen, true, "current cell visible in a long text"), eq(back, true, "back to the start"));
  });

  check("countChars, cleanText, decodeText", () => {
    const bytes = (...b) => new Uint8Array(b).buffer;
    return first(eq(TL.countChars("Čaša 12, đak! dž"), 16, "everything counts"), eq(TL.countChars("c\u030C"), 1, "decomposed letter"), eq(TL.countChars(""), 0, "empty"),
      eq(TL.cleanText("\uFEFF  „Šuma“ – ‘a’…\r\n\tc\u030C\u00A0b\u00AD "), '"Šuma" - \'a\'... č b', "cleanText"),
      eq(TL.decodeText(new TextEncoder().encode("čćđšž").buffer), "čćđšž", "UTF-8"), eq(TL.decodeText(bytes(0xe8, 0xe6, 0xf0, 0x9a, 0x9e)), "čćđšž", "Windows-1250"),
      eq(TL.decodeText(bytes(0xff, 0xfe, 0x0d, 0x01, 0x61, 0x00)), "ča", "UTF-16"));
  });

  check("pickText", () => {
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso")), T = [["a", 79], ["b", 80], ["c", 100], ["d", 120], ["e", 121]].map(([name, n]) => ({ name, text: name.repeat(n - 2) + " ." }));
    const bad = [{ name: "x", text: "αβγ".repeat(33) }, { name: "y", text: "" }];
    const got = (random, last) => { const p = TL.pickText([...T, ...bad], 100, idx, last, () => random); return `${p.name},${p.length},${p.inRange}`; };
    const far = TL.pickText(T, 1000, idx, null);
    return first(eq([0, 0.34, 0.99].map((x) => got(x, null)).join(";"), "b,80,true;c,100,true;d,120,true", "range of 20%"), eq(got(0, "b"), "c,100,true", "not the last text again"),
      eq(TL.pickText([T[2]], 100, idx, "c").name, "c", "the only text"), eq((TL.pickText([T[2], { name: "c", text: "b".repeat(90) }], 100, idx, "c", () => 0) || {}).name, "c", "two texts with the same name"), eq(`${far.name},${far.inRange}`, "e,false", "nearest"), eq(TL.pickText(bad, 100, idx, null), null, "none"));
  });

  await checkAsync("readFolder", async () => {
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso"));
    const files = [new File(["  Druga\r\npriča. "], "b.TXT"), new File([new Uint8Array([0xe8, 0x61, 0x9a, 0x61])], "a.txt"), new File([" \r\n "], "d.txt"), new File(["αβα a"], "c.txt"), new File(["ne"], "e.md")];
    const r = await TL.readFolder(files, idx);
    return first(eq(r.texts.map((t) => `${t.name}=${t.text}`).join(";"), "a.txt=čaša;b.TXT=Druga priča.", "texts"),
      eq(r.skipped.map((s) => `${s.name},${s.reason},${s.chars}`).join(";"), "c.txt,chars,αβ;d.txt,empty,", "skipped"), eq(localStorage.getItem(TEXTS_KEY), null, "stores nothing"));
  });

  await checkAsync("text library init, length, new text and folder", async () => {
    reset();
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso")), seen = [], loads = [];
    const lengthInput = el("input"), folderInput = el("input"), newText = el("button");
    lengthInput.type = "number"; folderInput.type = "file"; folderInput.multiple = true;
    const h1 = (e) => seen.push(e.detail), h2 = (e) => loads.push(e.detail);
    document.addEventListener("sk:textchange", h1); document.addEventListener("sk:textsloaded", h2);
    const last = () => seen[seen.length - 1];
    try {
      TL.init({ lengthInput, folderInput, newText, getIndex: () => idx });
      const p = first(eq(lengthInput.value, "100", "default length"), eq(seen.length, 1, "first text"), eq(last().length >= 80 && last().length <= 120 && last().inRange, true, "in range"),
        eq(TL.library().length, 14, "built-in library"), eq(ALL_KEYS.every((k) => localStorage.getItem(k) === null), true, "write without a user change"));
      if (p) return p;
      const before = last().name;
      newText.click();
      const q = first(eq(seen.length, 2, "new text"), eq(last().name !== before, true, "a different text"));
      if (q) return q;
      change(lengthInput, "200");
      const r = first(eq(last().length >= 160 && last().length <= 240, true, "longer text"), eq(JSON.parse(localStorage.getItem(LENGTH_KEY)).length, 200, "stored length"));
      if (r) return r;
      change(lengthInput, "5"); const low = lengthInput.value; change(lengthInput, ""); const kept = lengthInput.value;
      const u = first(eq(low, "20", "clamped"), eq(kept, "20", "empty input restores the last value"));
      if (u) return u;
      const load = async (files) => {
        const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f)); folderInput.files = dt.files;
        const n = loads.length; folderInput.dispatchEvent(new Event("change", { bubbles: true }));
        for (let i = 0; i < 100 && loads.length === n; i++) await new Promise((ok) => setTimeout(ok, 10));
        await new Promise((ok) => setTimeout(ok, 0));
        return loads[loads.length - 1];
      };
      const a = await load([new File(["Moj prvi tekst."], "moj.txt"), new File([" "], "prazno.txt")]);
      const v = first(eq(`${a.loaded},${a.skipped.map((s) => s.name).join()}`, "1,prazno.txt", "sk:textsloaded"), eq(last().name, "moj.txt", "text from the folder"),
        eq(TL.library().map((t) => t.name).join(), "moj.txt", "folder replaces the built-in texts"), eq(JSON.parse(localStorage.getItem(TEXTS_KEY)).texts[0].text, "Moj prvi tekst.", "stored"), eq(folderInput.files.length, 0, "input is cleared"));
      if (v) return v;
      const b = await load([new File([" "], "prazno.txt")]);
      return first(eq(b.loaded, 0, "nothing usable"), eq(TL.library().map((t) => t.name).join(), "moj.txt", "library stays"));
    } finally { document.removeEventListener("sk:textchange", h1); document.removeEventListener("sk:textsloaded", h2); }
  });

  check("stored texts and length are restored", () => {
    localStorage.setItem(LENGTH_KEY, '{"schemaVersion":1,"length":300}');
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso")), lengthInput = el("input"), seen = [];
    const h = (e) => seen.push(e.detail);
    document.addEventListener("sk:textchange", h);
    TL.init({ lengthInput, folderInput: el("input"), newText: el("button"), getIndex: () => idx });
    document.removeEventListener("sk:textchange", h);
    return first(eq(lengthInput.value, "300", "length"), eq(`${seen[0].name},${seen[0].inRange}`, "moj.txt,false", "nearest stored text"));
  });

  check("sk:typingchange kind", () => {
    reset();
    const t = newTyping("ab"), kinds = () => t.seen.splice(0).map((d) => d.kind).join();
    try {
      const a = kinds();
      t.press("x", "KeyX"); t.press("a", "KeyA"); const b = kinds();
      t.restart.click(); t.ctl.setText("abc"); change(t.modeSelect, "free"); const c = kinds();
      t.press("x", "KeyX"); t.press("Backspace", "Backspace"); t.press("x", "KeyX"); t.press("b", "KeyB"); t.press("c", "KeyC"); t.press("Enter", "Enter"); const d = kinds();
      return first(eq(a, "new", "init"), eq(b, "char,char", "strict keys"), eq(c, "new,new,new", "restart, setText, mode"), eq(d, "char,backspace,char,char,char,end", "free keys"));
    } finally { t.end(); }
  });

  check("follow moves only when the cursor leaves the middle half", () => {
    const boxEl = document.body.appendChild(document.createElement("div")), p = boxEl.appendChild(document.createElement("p"));
    boxEl.style.cssText = "position:absolute;left:0;top:0;width:200px;height:400px;overflow-y:auto;font:16px/30px monospace";
    p.style.margin = "0";
    const text = "abcd efgh ".repeat(80).trim();
    let s = IV.createSession(text, "strict"), moves = 0, lines = 0, hidden = 0, top = null, scroll = 0;
    for (const c of text) {
      s = IV.applyChar(s, c);
      TV.render(s, p); TV.follow(p, boxEl);
      const cur = p.querySelector(".sk-cell--current");
      if (!cur) break;
      const y = cur.offsetTop, r = cur.getBoundingClientRect(), b = boxEl.getBoundingClientRect();
      if (y !== top) { lines++; top = y; }
      if (boxEl.scrollTop !== scroll) { moves++; scroll = boxEl.scrollTop; }
      if (r.top < b.top - 1 || r.bottom > b.bottom + 1) hidden++;
    }
    boxEl.remove();
    return first(eq(hidden, 0, "cursor always visible"), eq(moves > 0, true, "scrolls"), eq(moves <= lines / 2, true, `${moves} moves for ${lines} lines`));
  });

  check("sound", () => {
    const made = [], amps = [], Real = window.AudioContext;
    const param = (log) => ({ setValueAtTime: (v, t) => log.push(["set", v, t]), exponentialRampToValueAtTime: (v, t) => log.push(["ramp", v, t]) });
    let contexts = 0;
    window.AudioContext = class {
      constructor() { contexts++; this.currentTime = 10; this.state = "running"; this.destination = {}; }
      resume() { return Promise.resolve(); }
      createOscillator() { const o = { f: [], connect: (n) => n, start: (t) => { o.on = t; }, stop: (t) => { o.off = t; } }; o.frequency = param(o.f); made.push(o); return o; }
      createGain() { const g = { g: [], connect: (n) => n }; g.gain = param(g.g); amps.push(g.g); return g; }
    };
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    try {
      SND.setVolume(0); SND.play("key");
      const p = first(eq(contexts, 0, "no context at volume 0"), eq(made.length, 0, "silent at volume 0"));
      if (p) return p;
      SND.setVolume(100); SND.play("key"); SND.play("nope"); SND.play("error"); SND.setVolume(50); SND.setVolume("x"); SND.play("error");
      const [k, e] = made, peaks = amps.map((a) => Math.max(...a.map((x) => x[1])));
      return first(eq(contexts, 1, "contexts"), eq(made.length, 3, "sounds"), eq(k.type + e.type, "triangletriangle", "type"), eq([k.f[0][1], k.f[1][1], e.f[0][1], e.f[1][1]].join(), "1400,700,220,150", "frequencies"),
        eq(peaks.length === 3 && near(peaks[0], 0.25) && near(peaks[1], 0.5) && near(peaks[2], 0.25), true, "gain follows the volume: " + peaks.join()), eq(k.on, 10, "start"), eq(near(k.off, 10.05) && near(e.off, 10.21), true, "stop"));
    } finally { window.AudioContext = Real; }
  });

  check("volume", () => {
    reset();
    const range = () => { const i = el("input"); i.type = "range"; i.min = 0; i.max = 100; i.step = 10; return i; };
    const c = { ...newControls(), volume: range() };
    I18.init({ root: el("div"), controls: c });
    const p = first(eq(c.volume.value, "50", "default"), eq(I18.getUiState().volume, 50, "state"), eq(I18.applyVolume(140), 100, "upper limit"), eq(I18.applyVolume(-3), 0, "lower limit"));
    if (p) return p;
    const d = once("sk:uichange", () => change(c.volume, "20"));
    const q = first(eq(d && d.volume, 20, "sk:uichange"), eq(JSON.parse(localStorage.getItem(UI_KEY)).volume, 20, "stored"));
    if (q) return q;
    const c2 = { ...newControls(), volume: range() };
    I18.init({ root: el("div"), controls: c2 });
    const r = eq(c2.volume.value, "20", "restored");
    if (r) return r;
    errors.length = 0;
    localStorage.setItem(UI_KEY, '{"schemaVersion":1,"lang":"hr","themeId":"dark","fontId":"sans","fontSizePx":20}');
    I18.init({ root: el("div"), controls: newControls() });
    return first(eq(I18.getUiState().volume, 50, "older stored state"), eq(I18.getUiState().themeId, "dark", "other fields"), eq(codes(), "", "errors"));
  });

  check("formatTime", () => first(...[[0, "0:00"], [999, "0:00"], [65000, "1:05"], [754999, "12:34"], [-5, "0:00"], [NaN, "0:00"]].map(([ms, want]) => eq(TL.formatTime(ms), want, String(ms))),
    eq(TL.formatTime(42390, true), "0:42,3", "tenths"), eq(TL.formatTime(60000, true), "1:00,0", "tenths at a full minute")));

  await checkAsync("stopwatch", async () => {
    let clock = 5000;
    const output = el("span"), w = TL.initStopwatch({ output, now: () => clock });
    const send = (kind, done) => document.dispatchEvent(new CustomEvent("sk:typingchange", { detail: { kind, key: null, session: { done: !!done, typed: [], chars: ["a"], errors: 0 } } }));
    const tick = () => new Promise((ok) => setTimeout(ok, 450));
    const p = first(eq(output.textContent, "0:00", "start"), eq(w.elapsed(), 0, "elapsed at the start"));
    if (p) return p;
    send("new"); clock += 3000; await tick();
    const a = output.textContent;
    send("char"); clock += 2500; await tick();
    const b = output.textContent;
    send("backspace"); send("char"); clock += 60000; await tick();
    const c = output.textContent;
    clock += 400; send("char", true);
    const d = output.textContent;
    clock += 9000; await tick();
    const e = output.textContent, el1 = w.elapsed();
    send("new");
    return first(eq(a, "0:00", "waits for the first character"), eq(b, "0:02", "runs"), eq(c, "1:02", "Backspace does not reset it"), eq(d, "1:02,9", "final time"), eq(e, "1:02,9", "stopped"), eq(el1, 62900, "elapsed"), eq(output.textContent, "0:00", "new text"), eq(w.elapsed(), 0, "elapsed after new"));
  });

  check("cps and formatCps", () => {
    const free = enter(IV.createSession("abcdef", "free"), "abxd"), strict = enter(IV.createSession("abcdef", "strict"), "axb");
    return first(eq(TL.cps(free, 2000), 1.5, "wrong characters do not count"), eq(TL.cps(strict, 500), 4, "strict"), eq(TL.cps(free, 0), 0, "no time"), eq(TL.cps(IV.createSession("ab", "strict"), 1000), 0, "nothing typed"),
      ...[[0, "0,0"], [3.44, "3,4"], [3.46, "3,5"], [12, "12,0"], [-1, "0,0"], [NaN, "0,0"], [Infinity, "0,0"]].map(([v, want]) => eq(TL.formatCps(v), want, String(v))));
  });

  await checkAsync("live CPS", async () => {
    let clock = 0;
    const output = el("span"), cpsOutput = el("span");
    TL.initStopwatch({ output, cpsOutput, now: () => clock });
    const send = (kind, session) => document.dispatchEvent(new CustomEvent("sk:typingchange", { detail: { kind, key: null, session } }));
    const tick = () => new Promise((ok) => setTimeout(ok, 450)), start = IV.createSession("abcdefgh", "free");
    send("new", start);
    const a = cpsOutput.textContent;
    let s = enter(start, "a"); send("char", s);
    clock += 900; s = enter(s, "b"); send("char", s); const b = cpsOutput.textContent;
    clock += 1100; s = enter(s, "cd"); send("char", s); const c = cpsOutput.textContent;
    clock += 2000; await tick(); const d = cpsOutput.textContent;
    s = enter(s, "x"); send("char", s); const e = cpsOutput.textContent;
    s = enter(IV.applyBackspace(s), "efgh"); send("char", s); const f = cpsOutput.textContent;
    clock += 5000; await tick(); const g = cpsOutput.textContent;
    send("new", start);
    return first(eq(a, "0,0", "start"), eq(b, "0,0", "first second"), eq(c, "2,0", "at once after a key"), eq(d, "1,0", "falls during a pause"), eq(e, "1,0", "wrong character does not count"), eq(f, "2,0", "final value"), eq(g, "2,0", "stays after the end"), eq(cpsOutput.textContent, "0,0", "new text"));
  });

  check("wpm and formatWpm", () => {
    const free = enter(IV.createSession("abcdef", "free"), "abxd");
    return first(eq(TL.wpm(free, 2000), 18, "5 correct characters are one word"), eq(TL.wpm(free, 0), 0, "no time"),
      ...[[0, "0"], [41.4, "41"], [41.6, "42"], [-1, "0"], [NaN, "0"], [Infinity, "0"]].map(([v, want]) => eq(TL.formatWpm(v), want, String(v))));
  });

  await checkAsync("live WPM", async () => {
    let clock = 0;
    const output = el("span"), wpmOutput = el("span");
    TL.initStopwatch({ output, wpmOutput, now: () => clock });
    const send = (kind, session) => document.dispatchEvent(new CustomEvent("sk:typingchange", { detail: { kind, key: null, session } }));
    const start = IV.createSession("abcdefgh", "strict");
    send("new", start);
    const a = wpmOutput.textContent;
    let s = enter(start, "a"); send("char", s);
    clock += 900; s = enter(s, "b"); send("char", s); const b = wpmOutput.textContent;
    clock += 1100; s = enter(s, "cd"); send("char", s); const c = wpmOutput.textContent;
    clock += 2000; await new Promise((ok) => setTimeout(ok, 450)); const d = wpmOutput.textContent;
    s = enter(s, "efgh"); send("char", s); const e = wpmOutput.textContent;
    clock += 9000; await new Promise((ok) => setTimeout(ok, 450)); const f = wpmOutput.textContent;
    send("new", start);
    return first(eq(a, "0", "start"), eq(b, "0", "first second"), eq(c, "24", "at once after a key"), eq(d, "12", "falls during a pause"), eq(e, "24", "final value"), eq(f, "24", "stays after the end"), eq(wpmOutput.textContent, "0", "new text"));
  });

  await checkAsync("stopwatch: from the first to the last key", async () => {
    let clock = 0;
    const slow = () => { clock += 70; };  // stands for the drawing done in the same event
    document.addEventListener("sk:typingchange", slow);
    try {
      const output = el("span"), w = TL.initStopwatch({ output, now: () => clock });
      const send = (kind, session) => document.dispatchEvent(new CustomEvent("sk:typingchange", { detail: { kind, key: null, session } }));
      const tick = () => new Promise((ok) => setTimeout(ok, 450));
      const start = IV.createSession("abc", "free");
      send("new", start);
      const t0 = clock;
      let s = enter(start, "x"); send("char", s);
      const late = w.elapsed();
      clock = t0 + 2000; s = enter(s, "bc"); send("char", s);
      const atLast = w.elapsed(), shown = output.textContent;
      clock = t0 + 7000; await tick();
      const waiting = w.elapsed(), still = output.textContent;
      const ended = IV.applyChar(s, "\n"); send("end", ended);
      const p = first(eq(late, 70, "the clock is read before the page draws"), eq(atLast, 2000, "elapsed at the last key"), eq(shown, "0:02,0", "time at the last key"), eq(waiting, 2000, "stands still when all is typed"), eq(still, "0:02,0", "shown while it waits"),
        eq(ended.done, true, "Enter finishes"), eq(w.elapsed(), 2000, "Enter adds no time"), eq(output.textContent, "0:02,0", "final time"));
      if (p) return p;

      send("new", start);
      const t1 = clock;
      s = enter(start, "a"); send("char", s);
      clock = t1 + 1000; s = enter(s, "bx"); send("char", s);
      clock = t1 + 4000; s = IV.applyBackspace(s); send("backspace", s);
      clock = t1 + 5000; await tick();
      const again = w.elapsed(), running = output.textContent;
      clock = t1 + 6000; s = enter(s, "c"); send("char", s);
      return first(eq(again, 5000, "Backspace: runs again since the first key"), eq(running, "0:05", "no tenths while it runs"), eq(s.done, true, "done"), eq(w.elapsed(), 6000, "elapsed after the correction"), eq(output.textContent, "0:06,0", "final time after the correction"));
    } finally { document.removeEventListener("sk:typingchange", slow); }
  });

  check("tooltip.place", () => {
    const view = { width: 1000, height: 600 }, at = (left, top, width, height, w, h) => { const r = TIP.place({ left, top, width, height }, { width: w, height: h }, view); return `${r.left},${r.top}`; };
    return first(eq(at(100, 200, 50, 20, 80, 30), "85,164", "centred above"), eq(at(0, 200, 20, 20, 200, 30), "8,164", "left edge"), eq(at(960, 200, 40, 20, 200, 30), "792,164", "right edge"),
      eq(at(100, 10, 50, 20, 80, 30), "85,36", "below when there is no room above"), eq(at(100, 40, 50, 20, 80, 30), "85,4", "just enough room above"), eq(at(100, 200, 50, 20, 1200, 30), "8,164", "too wide"));
  });

  await checkAsync("tooltip: show and hide", async () => {
    const root = el("div"), tip = el("div"), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const a = root.appendChild(document.createElement("div")), inner = a.appendChild(document.createElement("span")), b = root.appendChild(document.createElement("div")), none = root.appendChild(document.createElement("div"));
    a.setAttribute("data-tip", "prvi"); b.setAttribute("data-tip", "drugi"); none.setAttribute("data-tip", "");
    tip.hidden = true;
    TIP.init({ root: null, tip }); TIP.init({ root });
    TIP.init({ root, tip });
    const fire = (node, type, init) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", relatedTarget: root, ...init }));
    const now = () => (tip.hidden ? "-" : tip.textContent), seen = [];
    const log = async (ms) => { await wait(ms); seen.push(now()); };
    fire(inner, "pointerover"); await log(200); await log(400);
    fire(b, "pointerover"); await log(0); await log(600);
    fire(none, "pointerover"); await log(0);
    fire(a, "pointerover"); await wait(600); fire(a, "pointerdown"); await log(0); fire(a, "pointerup"); fire(inner, "pointerover"); await log(600);
    fire(none, "pointerover"); fire(a, "pointerover"); await log(600);
    document.dispatchEvent(new CustomEvent("sk:typingchange", { detail: { kind: "char", key: null, session: IV.createSession("a", "strict") } })); await log(0);
    fire(b, "pointerover", { pointerType: "touch" }); await log(600);
    fire(none, "pointerover"); fire(b, "pointerover"); await wait(600); fire(b, "pointerout", { relatedTarget: null }); await log(0);
    fire(a, "pointerover"); await wait(100); fire(none, "pointerover"); await log(600);
    return eq(seen.join(), "-,prvi,-,drugi,-,-,-,prvi,-,-,-,-", "after 200 ms, after 600 ms, next at once, next later, no text, press, same element again, back again, typing, touch, window left, only passing");
  });

  check("translations", () => {
    const S = SK.registry.getLanguage("hr").strings;
    const need = ["error.layoutLoad", "error.layoutInvalid", "error.languageLoad", "error.languageInvalid", "error.storageWrite", "error.storageRead", "hint.focus", "hint.finish", "hint.done", "texts.nearest", "texts.loaded", "texts.skipped", "texts.reasonEmpty", "texts.reasonRead", "texts.reasonChars"].filter((k) => !(k in S));
    const idx = KM.buildCharIndex(KM.loadLayout("hr-qwertz-iso"));
    const untypable = [...S["text.sample"]].filter((c) => !KM.findChar(idx, c));
    const warn = console.warn; console.warn = () => {};
    const missing = I18.t("no.such.key"); console.warn = warn;
    let code = ""; try { I18.loadLanguage("xx"); } catch (e) { code = e.code; }
    return first(need.join(), untypable.join(""), eq(missing, "⟦no.such.key⟧", "missing key"), eq(code, "SK-I18N-001", "unknown language"));
  });

  check("blocked localStorage: SK-LS-001 once, state kept in memory", () => {
    reset();
    const c = newControls();
    I18.init({ root: el("div"), controls: c });
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error("blocked"); };
    try { change(c.theme, "dark"); change(c.theme, "light"); change(c.theme, "dark"); } finally { Storage.prototype.setItem = set; }
    return first(eq(codes(), "SK-LS-001", "errors"), eq(I18.getUiState().themeId, "dark", "state"));
  });

  ALL_KEYS.forEach((k, i) => (saved[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, saved[i])));
  const ok = results.filter((r) => r[0]).length;
  document.getElementById("sk-check-result").textContent =
    `${ok === results.length ? "PASS" : "FAIL"} ${ok}/${results.length}\n` + results.map((r) => `${r[0] ? "ok  " : "FAIL"} ${r[1]}${r[2] ? " -- " + r[2] : ""}`).join("\n");
})();
