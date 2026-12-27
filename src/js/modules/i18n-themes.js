(function (SK) {
  "use strict";

  var STORAGE_KEY = "superkeyboard.v1.ui";
  var FONT_MIN = 16;
  var FONT_MAX = 64;
  var FONT_STEP = 4;
  var THEMES = ["light", "dark"];
  var FONTS = ["sans", "serif", "mono"];
  var FONT_STACKS = {
    sans: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    mono: 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", monospace'
  };

  var VOLUME_MIN = 0;
  var VOLUME_MAX = 100;

  var state = { lang: "hr", themeId: "light", fontId: "mono", fontSizePx: 28, volume: 50 };
  var activePack = null;
  var rootRef = null;
  var controlsRef = {
    language: null,
    theme: null,
    font: null,
    fontDecrease: null,
    fontIncrease: null,
    fontSize: null,
    volume: null
  };

  /* ---- helpers ---- */

  function has(obj, name) {
    return obj !== null && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, name);
  }

  function isRegisteredLanguage(v) {
    return typeof v === "string" && SK.registry.getLanguage(v) !== null;
  }

  function isTheme(v) {
    return THEMES.indexOf(v) !== -1;
  }

  function isFont(v) {
    return FONTS.indexOf(v) !== -1;
  }

  function isFontSize(v) {
    return typeof v === "number" && Math.floor(v) === v && v >= FONT_MIN && v <= FONT_MAX && (v - FONT_MIN) % FONT_STEP === 0;
  }

  function isVolume(v) {
    return typeof v === "number" && Math.floor(v) === v && v >= VOLUME_MIN && v <= VOLUME_MAX;
  }

  /** @returns {string|null} null when the pack is valid, else a short technical cause */
  function packProblem(pack) {
    if (pack === null || typeof pack !== "object" || pack.schemaVersion !== 1) {
      return "pack.schemaVersion is not 1";
    }
    if (pack.strings === null || typeof pack.strings !== "object" || Array.isArray(pack.strings)) {
      return "pack.strings is not an object";
    }
    for (var key in pack.strings) {
      if (!has(pack.strings, key)) {
        continue;
      }
      if (typeof pack.strings[key] !== "string") {
        return "pack.strings contains a non-string value";
      }
    }
    return null;
  }

  function persistState() {
    SK.storage.writeState(STORAGE_KEY, getUiState());
  }

  function dispatch(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail: detail }));
  }

  /* ---- public API ---- */

  /**
   * Makes a registered language pack active and updates <html lang>.
   * Throws SkError SK-I18N-001 / SK-I18N-002.
   * @param {string} lang
   * @returns {Object} the active pack
   */
  function loadLanguage(lang) {
    var pack = SK.registry.getLanguage(lang);
    if (pack === null) {
      throw new SK.errors.SkError("SK-I18N-001", "language not registered: " + String(lang));
    }
    var problem = packProblem(pack);
    if (problem !== null) {
      throw new SK.errors.SkError("SK-I18N-002", problem);
    }
    activePack = pack;
    state.lang = lang;
    document.documentElement.setAttribute("lang", pack.lang);
    return pack;
  }

  /** @returns {boolean} true once a pack is active */
  function isReady() {
    return activePack !== null;
  }

  /** @returns {string} the translation, or "⟦key⟧" (with console.warn) when missing */
  function t(key) {
    if (activePack !== null && typeof key === "string" && has(activePack.strings, key)) {
      return activePack.strings[key];
    }
    console.warn("superkeyboard: missing translation key: " + String(key));
    return "\u27E6" + String(key) + "\u27E7";
  }

  /**
   * Applies data-i18n (textContent) and data-i18n-attr (attributes,
   * "attr:key" pairs separated by ";") to the descendants of root.
   * @param {Element} root
   */
  function applyTranslations(root) {
    if (root === null || typeof root.querySelectorAll !== "function") {
      return;
    }
    var nodes = root.querySelectorAll("[data-i18n], [data-i18n-attr]");
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (el.hasAttribute("data-i18n")) {
        el.textContent = t(el.getAttribute("data-i18n"));
      }
      if (el.hasAttribute("data-i18n-attr")) {
        var pairs = el.getAttribute("data-i18n-attr").split(";");
        for (var p = 0; p < pairs.length; p += 1) {
          var pair = pairs[p];
          var idx = pair.indexOf(":");
          if (idx < 1) {
            continue;
          }
          var attr = pair.slice(0, idx).trim();
          var key = pair.slice(idx + 1).trim();
          if (attr !== "" && key !== "") {
            el.setAttribute(attr, t(key));
          }
        }
      }
    }
  }

  /** Sets <html data-theme>. Updates the UI state, does not persist. */
  function applyTheme(themeId) {
    document.documentElement.setAttribute("data-theme", String(themeId));
    state.themeId = themeId;
  }

  /** Sets --sk-text-font on :root. Updates the UI state, does not persist. */
  function applyFont(fontId) {
    var stack = isFont(fontId) ? FONT_STACKS[fontId] : FONT_STACKS.mono;
    document.documentElement.style.setProperty("--sk-text-font", stack);
    state.fontId = fontId;
  }

  /**
   * Clamps to 16-64 px (step 4), sets --sk-text-size on :root.
   * Updates the UI state, does not persist.
   * @returns {number} the applied integer size in px
   */
  function applyFontSize(px) {
    var v = (typeof px === "number" && isFinite(px)) ? px : state.fontSizePx;
    if (v < FONT_MIN) { v = FONT_MIN; }
    if (v > FONT_MAX) { v = FONT_MAX; }
    v = Math.round((v - FONT_MIN) / FONT_STEP) * FONT_STEP + FONT_MIN;
    document.documentElement.style.setProperty("--sk-text-size", v + "px");
    state.fontSizePx = v;
    return v;
  }

  /**
   * Rounds and clamps to 0-100. Updates the UI state, does not persist,
   * makes no sound.
   * @returns {number} the applied integer volume
   */
  function applyVolume(percent) {
    var v = (typeof percent === "number" && isFinite(percent)) ? percent : state.volume;
    v = Math.round(v);
    if (v < VOLUME_MIN) { v = VOLUME_MIN; }
    if (v > VOLUME_MAX) { v = VOLUME_MAX; }
    state.volume = v;
    return v;
  }

  /** @returns {Object} copy of {lang, themeId, fontId, fontSizePx, volume} */
  function getUiState() {
    return {
      lang: state.lang,
      themeId: state.themeId,
      fontId: state.fontId,
      fontSizePx: state.fontSizePx,
      volume: state.volume
    };
  }

  /* ---- select filling ---- */

  function optionByValue(select, value) {
    var options = select.options;
    for (var i = 0; i < options.length; i += 1) {
      if (options[i].value === value) {
        return options[i];
      }
    }
    return null;
  }

  function fillLanguageSelect(select) {
    if (select === null) {
      return;
    }
    select.length = 0;
    var packs = SK.registry.languages();
    for (var i = 0; i < packs.length; i += 1) {
      var pack = packs[i];
      var opt = document.createElement("option");
      opt.value = pack.lang;
      opt.textContent = typeof pack.name === "string" ? pack.name : String(pack.lang);
      select.appendChild(opt);
    }
    if (optionByValue(select, state.lang) === null) {
      select.selectedIndex = 0;
    } else {
      select.value = state.lang;
    }
  }

  function fillStaticSelect(select, ids, prefix, wanted) {
    if (select === null) {
      return;
    }
    for (var i = 0; i < ids.length; i += 1) {
      var id = ids[i];
      var key = prefix + id;
      var existing = optionByValue(select, id);
      if (existing === null) {
        existing = document.createElement("option");
        existing.value = id;
        existing.setAttribute("data-i18n", key);
        select.appendChild(existing);
      }
      if (!existing.hasAttribute("data-i18n")) {
        existing.setAttribute("data-i18n", key);
      }
      existing.textContent = t(key);
    }
    if (optionByValue(select, wanted) !== null) {
      select.value = wanted;
    }
  }

  function updateFontSizeOutput() {
    if (controlsRef.fontSize !== null) {
      controlsRef.fontSize.textContent = state.fontSizePx + " px";
    }
  }

  function updateFontButtons() {
    if (controlsRef.fontDecrease !== null) {
      controlsRef.fontDecrease.disabled = state.fontSizePx <= FONT_MIN;
    }
    if (controlsRef.fontIncrease !== null) {
      controlsRef.fontIncrease.disabled = state.fontSizePx >= FONT_MAX;
    }
  }

  /* ---- user change handlers ---- */

  function onLanguageChange() {
    var select = controlsRef.language;
    if (select === null) {
      return;
    }
    var lang = select.value;
    try {
      loadLanguage(lang);
    } catch (err) {
      SK.errors.reportError(err);
      if (optionByValue(select, state.lang) !== null) {
        select.value = state.lang;
      }
      return;
    }
    if (rootRef !== null) {
      applyTranslations(rootRef);
    }
    persistState();
    dispatch("sk:languagechange", { lang: state.lang });
  }

  function onThemeChange() {
    var select = controlsRef.theme;
    if (select === null) {
      return;
    }
    applyTheme(select.value);
    persistState();
    dispatch("sk:uichange", { themeId: state.themeId, fontId: state.fontId, fontSizePx: state.fontSizePx, volume: state.volume });
  }

  function onFontChange() {
    var select = controlsRef.font;
    if (select === null) {
      return;
    }
    applyFont(select.value);
    persistState();
    dispatch("sk:uichange", { themeId: state.themeId, fontId: state.fontId, fontSizePx: state.fontSizePx, volume: state.volume });
  }

  function onFontStep(delta) {
    applyFontSize(state.fontSizePx + delta);
    updateFontSizeOutput();
    updateFontButtons();
    persistState();
    dispatch("sk:uichange", { themeId: state.themeId, fontId: state.fontId, fontSizePx: state.fontSizePx, volume: state.volume });
  }

  function onVolumeChange() {
    var input = controlsRef.volume;
    if (input === null) {
      return;
    }
    var v = applyVolume(Number(input.value));
    input.value = String(v);
    persistState();
    dispatch("sk:uichange", { themeId: state.themeId, fontId: state.fontId, fontSizePx: state.fontSizePx, volume: state.volume });
  }

  /* ---- init ---- */

  /**
   * Applies theme, font and size, then loads the language; fills the
   * language, theme and font selects and translates the options;
   * wires the user-change handlers on the passed controls.
   * @param {{root: Element, controls: Object}} options
   */
  function init(options) {
    var opts = has(options, "root") || has(options, "controls") ? options : {};
    var controls = has(opts, "controls") && opts.controls !== null ? opts.controls : {};
    rootRef = has(opts, "root") ? opts.root : null;
    controlsRef.language = has(controls, "language") ? controls.language : null;
    controlsRef.theme = has(controls, "theme") ? controls.theme : null;
    controlsRef.font = has(controls, "font") ? controls.font : null;
    controlsRef.fontDecrease = has(controls, "fontDecrease") ? controls.fontDecrease : null;
    controlsRef.fontIncrease = has(controls, "fontIncrease") ? controls.fontIncrease : null;
    controlsRef.fontSize = has(controls, "fontSize") ? controls.fontSize : null;
    controlsRef.volume = has(controls, "volume") ? controls.volume : null;

    state = SK.storage.readState(STORAGE_KEY, {
      lang: { default: "hr", isValid: isRegisteredLanguage },
      themeId: { default: "light", isValid: isTheme },
      fontId: { default: "mono", isValid: isFont },
      fontSizePx: { default: 28, isValid: isFontSize },
      volume: { default: 50, isValid: isVolume }
    });

    // Theme, font and size first, so they work even if the language pack fails.
    applyTheme(state.themeId);
    applyFont(state.fontId);
    applyFontSize(state.fontSizePx);

    try {
      loadLanguage(state.lang);
    } catch (err) {
      SK.errors.reportError(err);
    }

    fillLanguageSelect(controlsRef.language);
    fillStaticSelect(controlsRef.theme, THEMES, "theme.", state.themeId);
    fillStaticSelect(controlsRef.font, FONTS, "font.", state.fontId);

    if (rootRef !== null) {
      applyTranslations(rootRef);
    }

    updateFontSizeOutput();
    updateFontButtons();

    if (controlsRef.volume !== null) {
      controlsRef.volume.value = String(state.volume);
    }

    if (controlsRef.language !== null) {
      controlsRef.language.addEventListener("change", onLanguageChange);
    }
    if (controlsRef.theme !== null) {
      controlsRef.theme.addEventListener("change", onThemeChange);
    }
    if (controlsRef.font !== null) {
      controlsRef.font.addEventListener("change", onFontChange);
    }
    if (controlsRef.fontDecrease !== null) {
      controlsRef.fontDecrease.addEventListener("click", function () { onFontStep(-FONT_STEP); });
    }
    if (controlsRef.fontIncrease !== null) {
      controlsRef.fontIncrease.addEventListener("click", function () { onFontStep(FONT_STEP); });
    }
    if (controlsRef.volume !== null) {
      controlsRef.volume.addEventListener("change", onVolumeChange);
    }
  }

  SK.i18nThemes = {
    loadLanguage: loadLanguage,
    isReady: isReady,
    t: t,
    applyTranslations: applyTranslations,
    applyTheme: applyTheme,
    applyFont: applyFont,
    applyFontSize: applyFontSize,
    applyVolume: applyVolume,
    getUiState: getUiState,
    init: init
  };
})(window.SK = window.SK || {});
