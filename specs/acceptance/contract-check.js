/* Acceptance test for task v0.1. Owned by the project manager; workers must not edit it. */
(function () {
  "use strict";
  const KB_KEY = "superkeyboard.v1.keyboard", UI_KEY = "superkeyboard.v1.ui";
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

  const saved = [KB_KEY, UI_KEY].map((k) => localStorage.getItem(k));
  const reset = () => { localStorage.removeItem(KB_KEY); localStorage.removeItem(UI_KEY); };
  const SK = window.SK || {};
  const KM = SK.keyboardMapper || {}, I18 = SK.i18nThemes || {};

  check("all scripts load without errors", () => window.__loadErrors.join("; "));

  check("SK has exactly the five contract properties", () =>
    eq(Object.keys(SK).sort().join(), "errors,i18nThemes,keyboardMapper,registry,storage", "keys of SK"));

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

  check("translations", () => {
    const S = SK.registry.getLanguage("hr").strings;
    const need = ["error.layoutLoad", "error.layoutInvalid", "error.languageLoad", "error.languageInvalid", "error.storageWrite", "error.storageRead"].filter((k) => !(k in S));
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

  [KB_KEY, UI_KEY].forEach((k, i) => (saved[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, saved[i])));
  const ok = results.filter((r) => r[0]).length;
  document.getElementById("sk-check-result").textContent =
    `${ok === results.length ? "PASS" : "FAIL"} ${ok}/${results.length}\n` + results.map((r) => `${r[0] ? "ok  " : "FAIL"} ${r[1]}${r[2] ? " -- " + r[2] : ""}`).join("\n");
})();
