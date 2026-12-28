(function (SK) {
  "use strict";

  /* Code -> language pack message key (§12). app.js adds nothing to SK. */
  var CODE_TO_KEY = {
    "SK-KB-001": "error.layoutLoad",
    "SK-KB-002": "error.layoutInvalid",
    "SK-I18N-001": "error.languageLoad",
    "SK-I18N-002": "error.languageInvalid",
    "SK-LS-001": "error.storageWrite",
    "SK-LS-002": "error.storageRead"
  };

  var errorList = [];
  var statusRef = null;

  /* Wiring state (§11): character index, current text, last session and
     the input-validator API; all elements are looked up once in boot. */
  var index = null;
  var currentText = "";
  var lastSession = null;
  var validatorApi = null;

  var lastVolume = null;

  var panelRef = null;
  var textDisplayRef = null;
  var progressRef = null;
  var errorsRef = null;
  var hintRef = null;
  var textInfoRef = null;
  var loadInfoRef = null;
  var keyboardRef = null;
  var newTextRef = null;

  function textOf(value) {
    return value === null || value === undefined ? "" : String(value);
  }

  /** §12 line format: "<translated message> [<code>] <detail>", or "[<code>] <detail>" while isReady() is false. */
  function lineFor(err) {
    var code = textOf(err.code);
    var detail = textOf(err.detail);
    var tail = "[" + code + "]";
    if (detail !== "") {
      tail += " " + detail;
    }
    if (SK.i18nThemes !== null && typeof SK.i18nThemes.isReady === "function" && typeof SK.i18nThemes.t === "function" && SK.i18nThemes.isReady()) {
      var key = Object.prototype.hasOwnProperty.call(CODE_TO_KEY, code) ? CODE_TO_KEY[code] : code;
      return SK.i18nThemes.t(key) + " " + tail;
    }
    return tail;
  }

  /** Renders the kept errors into #sk-status; empty when there is no error, otherwise one <p> per error. */
  function renderStatus() {
    if (statusRef === null || typeof statusRef.removeChild !== "function") {
      return;
    }
    while (statusRef.firstChild !== null) {
      statusRef.removeChild(statusRef.firstChild);
    }
    for (var i = 0; i < errorList.length; i += 1) {
      var p = document.createElement("p");
      p.textContent = lineFor(errorList[i]);
      statusRef.appendChild(p);
    }
  }

  function onSkError(event) {
    var detail = (event !== null && event.detail !== null && typeof event.detail === "object") ? event.detail : {};
    errorList.push({ code: detail.code, detail: detail.detail });
    renderStatus();
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function reportSafe(err) {
    if (SK.errors !== null && typeof SK.errors.reportError === "function") {
      SK.errors.reportError(err);
    }
  }

  function t(key) {
    return (SK.i18nThemes !== null && typeof SK.i18nThemes.t === "function") ? SK.i18nThemes.t(key) : key;
  }

  function detailOf(event) {
    return (event !== null && event.detail !== null && typeof event.detail === "object") ? event.detail : null;
  }

  function focusPanel() {
    if (panelRef !== null && typeof panelRef.focus === "function") {
      panelRef.focus({ preventScroll: true });
    }
  }

  /** `apply(#sk-keyboard, session.done ? [] : compute(chars, typed.length, index))`. */
  function applyLookahead(session) {
    if (SK.lookaheadEngine === null || typeof SK.lookaheadEngine.apply !== "function") {
      return;
    }
    var targets = [];
    if (session !== null && session.done !== true && typeof SK.lookaheadEngine.compute === "function") {
      var computed = SK.lookaheadEngine.compute(session.chars, session.typed.length, index);
      if (computed !== null && typeof computed === "object") {
        targets = computed;
      }
    }
    SK.lookaheadEngine.apply(keyboardRef, targets);
  }

  /** First matching rule: done -> hint.done; free and all typed -> hint.finish;
      panel not focused -> hint.focus; otherwise empty (§11). */
  function updateHint() {
    if (hintRef === null) {
      return;
    }
    var key = null;
    var session = lastSession;
    if (session !== null) {
      if (session.done === true) {
        key = "hint.done";
      } else if (session.typingMode === "free" && session.typed.length === session.chars.length) {
        key = "hint.finish";
      }
    }
    if (key === null && panelRef !== null && document.activeElement !== panelRef) {
      key = "hint.focus";
    }
    hintRef.textContent = key !== null ? t(key) : "";
  }

  function onTypingChange(event) {
    var detail = detailOf(event);
    var session = (detail !== null && detail.session !== null && typeof detail.session === "object") ? detail.session : null;
    var key = detail !== null ? detail.key : null;
    lastSession = session;

    /* §10.2: char -> key or error per key.correct; backspace/end -> key; new -> nothing. */
    if (SK.sound !== null && typeof SK.sound.play === "function" && detail !== null) {
      var kind = typeof detail.kind === "string" ? detail.kind : null;
      if (kind === "char") {
        if (key !== null && key !== undefined) {
          SK.sound.play(key.correct ? "key" : "error");
        }
      } else if (kind === "backspace" || kind === "end") {
        SK.sound.play("key");
      }
    }

    if (SK.textView !== null && typeof SK.textView.render === "function" && textDisplayRef !== null && session !== null) {
      SK.textView.render(session, textDisplayRef);
      if (typeof SK.textView.follow === "function") {
        SK.textView.follow(textDisplayRef, panelRef);
      }
    }

    if (session !== null) {
      if (progressRef !== null) {
        progressRef.textContent = session.typed.length + " / " + session.chars.length;
      }
      if (errorsRef !== null) {
        errorsRef.textContent = String(session.errors);
      }
    }

    applyLookahead(session);

    if (SK.lookaheadEngine !== null && typeof SK.lookaheadEngine.markKey === "function") {
      SK.lookaheadEngine.markKey(keyboardRef, (key !== null && key !== undefined && key.correct === false) ? key.code : null);
    }

    updateHint();
  }

  /** §10.2: on sk:uichange, when detail.volume differs from the last volume,
      setVolume and play a "key" sample. */
  function onUiChange(event) {
    var detail = detailOf(event);
    if (detail === null || typeof detail.volume !== "number" || detail.volume === lastVolume) {
      return;
    }
    lastVolume = detail.volume;
    if (SK.sound !== null && typeof SK.sound.setVolume === "function" && typeof SK.sound.play === "function") {
      SK.sound.setVolume(detail.volume);
      SK.sound.play("key");
    }
  }

  function onTextChange(event) {
    var detail = detailOf(event);
    if (detail !== null) {
      currentText = typeof detail.text === "string" ? detail.text : "";
      if (textInfoRef !== null) {
        var info = String(detail.name) + " (" + String(detail.length) + ")";
        if (detail.inRange === false) {
          info += " " + t("texts.nearest");
        }
        textInfoRef.textContent = info;
      }
    } else {
      currentText = t("text.sample");
      if (textInfoRef !== null) {
        textInfoRef.textContent = "";
      }
    }

    if (validatorApi !== null && typeof validatorApi.setText === "function") {
      validatorApi.setText(currentText);
    }
  }

  function onTextsLoaded(event) {
    var detail = detailOf(event) || {};
    var loaded = typeof detail.loaded === "number" ? detail.loaded : 0;
    var skipped = Array.isArray(detail.skipped) ? detail.skipped : [];

    var message = t("texts.loaded") + " " + loaded;
    if (skipped.length > 0) {
      var parts = [];
      for (var i = 0; i < skipped.length && parts.length < 3; i += 1) {
        var s = skipped[i];
        if (s === null || typeof s !== "object") {
          continue;
        }
        var name = typeof s.name === "string" ? s.name : "";
        var reason = "";
        if (s.reason === "empty") {
          reason = t("texts.reasonEmpty");
        } else if (s.reason === "read") {
          reason = t("texts.reasonRead");
        } else if (s.reason === "chars") {
          reason = t("texts.reasonChars") + " " + String(s.chars);
        }
        parts.push(name + ": " + reason);
      }
      message += " " + t("texts.skipped") + " " + skipped.length + " (" + parts.join("; ") + ")";
    }
    if (loadInfoRef !== null) {
      loadInfoRef.textContent = message;
    }

    if (loaded > 0) {
      focusPanel();
    }
  }

  function onLayoutChange(event) {
    var detail = detailOf(event);
    var layoutId = (detail !== null && typeof detail.layoutId === "string") ? detail.layoutId : null;
    if (layoutId === null) {
      return;
    }
    if (
      SK.keyboardMapper === null ||
      typeof SK.keyboardMapper.loadLayout !== "function" ||
      typeof SK.keyboardMapper.buildCharIndex !== "function"
    ) {
      return;
    }
    try {
      index = SK.keyboardMapper.buildCharIndex(SK.keyboardMapper.loadLayout(layoutId));
    } catch (err) {
      reportSafe(err);
      return;
    }
    applyLookahead(lastSession);
  }

  function boot() {
    // 1. Error list: keep every error received, render on sk:error and sk:languagechange.
    statusRef = byId("sk-status");
    document.addEventListener("sk:error", onSkError);
    document.addEventListener("sk:languagechange", renderStatus);

    // 2. i18n-themes init; report and continue when it throws.
    if (SK.i18nThemes !== null && typeof SK.i18nThemes.init === "function") {
      try {
        SK.i18nThemes.init({
          root: document.body,
          controls: {
            language: byId("sk-select-language"),
            theme: byId("sk-select-theme"),
            font: byId("sk-select-font"),
            fontDecrease: byId("sk-font-decrease"),
            fontIncrease: byId("sk-font-increase"),
            fontSize: byId("sk-font-size"),
            volume: byId("sk-volume")
          }
        });
        /* §10.2: seed the sound volume from the UI state right after init. */
        if (
          SK.sound !== null && typeof SK.sound.setVolume === "function" &&
          SK.i18nThemes !== null && typeof SK.i18nThemes.getUiState === "function"
        ) {
          var uiState = SK.i18nThemes.getUiState();
          SK.sound.setVolume(uiState.volume);
          lastVolume = uiState.volume;
        }
      } catch (err) {
        reportSafe(err);
      }
    }

    // Tooltip: attach after the language has been applied; report and continue when it throws.
    if (SK.tooltip !== null && typeof SK.tooltip.init === "function") {
      try {
        SK.tooltip.init({ root: document.body, tip: byId("sk-tooltip") });
      } catch (err) {
        reportSafe(err);
      }
    }

    // 3. keyboard-mapper init; report and continue when it throws.
    //    Keeps the character index (empty Map when null, §11).
    index = new Map();
    if (SK.keyboardMapper !== null && typeof SK.keyboardMapper.init === "function") {
      try {
        var kb = SK.keyboardMapper.init({
          host: byId("sk-keyboard"),
          select: byId("sk-select-keyboard"),
          sizeSelect: byId("sk-keyboard-size")
        });
        if (kb !== null && kb.charIndex !== null) {
          index = kb.charIndex;
        }
      } catch (err) {
        reportSafe(err);
      }
    }

    // §11: elements for the wiring, looked up once.
    panelRef = byId("sk-text-panel");
    textDisplayRef = byId("sk-text-display");
    progressRef = byId("sk-progress");
    errorsRef = byId("sk-errors");
    hintRef = byId("sk-hint");
    textInfoRef = byId("sk-text-info");
    loadInfoRef = byId("sk-load-info");
    keyboardRef = byId("sk-keyboard");
    newTextRef = byId("sk-new-text");

    // §11.2: add the listeners of the table.
    document.addEventListener("sk:typingchange", onTypingChange);
    document.addEventListener("sk:textchange", onTextChange);
    document.addEventListener("sk:textsloaded", onTextsLoaded);
    document.addEventListener("sk:layoutchange", onLayoutChange);
    document.addEventListener("sk:uichange", onUiChange);
    if (panelRef !== null) {
      panelRef.addEventListener("focus", updateHint);
      panelRef.addEventListener("blur", updateHint);
    }
    if (newTextRef !== null) {
      newTextRef.addEventListener("click", focusPanel);
    }

    // §11.3: scoring-storage init; report and continue when it throws.
    if (SK.scoringStorage !== null && typeof SK.scoringStorage.init === "function") {
      try {
        SK.scoringStorage.init({
          lengthInput: byId("sk-text-length"),
          folderInput: byId("sk-text-folder"),
          newText: newTextRef,
          getIndex: function () {
            return index;
          }
        });
      } catch (err) {
        reportSafe(err);
      }
    }

    // §10.2: stopwatch on #sk-time, before input-validator init; report and continue when it throws.
    if (SK.scoringStorage !== null && typeof SK.scoringStorage.initStopwatch === "function") {
      try {
        SK.scoringStorage.initStopwatch({ output: byId("sk-time"), cpsOutput: byId("sk-cps"), wpmOutput: byId("sk-wpm") });
      } catch (err) {
        reportSafe(err);
      }
    }

    // §11.4: input-validator init; report and continue when it throws.
    if (SK.inputValidator !== null && typeof SK.inputValidator.init === "function") {
      try {
        var api = SK.inputValidator.init({
          panel: panelRef,
          modeSelect: byId("sk-select-typing-mode"),
          restart: byId("sk-restart"),
          text: currentText
        });
        validatorApi = (api !== null && typeof api === "object") ? api : null;
      } catch (err) {
        validatorApi = null;
        reportSafe(err);
      }
    }

    // 4. Render the error list once more, then mark the app as ready.
    renderStatus();
    document.documentElement.setAttribute("data-sk-ready", "true");
  }

  boot();
})(window.SK = window.SK || {});
