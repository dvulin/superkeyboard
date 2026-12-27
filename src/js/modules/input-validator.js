(function (SK) {
  "use strict";

  var STORAGE_KEY = "superkeyboard.v1.typing";

  var session = null;
  var text = "";
  var panelRef = null;
  var modeSelectRef = null;
  var restartRef = null;
  var boundPanel = null;
  var boundModeSelect = null;
  var boundRestart = null;

  /* ---- helpers ---- */

  function isTypingMode(v) {
    return v === "strict" || v === "free";
  }

  /** Builds a fresh, frozen Session; arrays are frozen too. */
  function makeSession(chars, typingMode, typed, rejected, errors, done) {
    var s = {
      chars: chars.slice(),
      typingMode: typingMode,
      typed: typed.slice(),
      rejected: rejected,
      errors: errors,
      done: done
    };
    Object.freeze(s.chars);
    Object.freeze(s.typed);
    return Object.freeze(s);
  }

  /** Number of positions where typed[i] !== chars[i] (free mode). */
  function countErrors(chars, typed) {
    var count = 0;
    var limit = typed.length < chars.length ? typed.length : chars.length;
    for (var i = 0; i < limit; i += 1) {
      if (typed[i] !== chars[i]) {
        count += 1;
      }
    }
    return count;
  }

  function dispatchTyping(key, kind) {
    document.dispatchEvent(new CustomEvent("sk:typingchange", { detail: { session: session, key: key, kind: kind } }));
  }

  function focusPanel() {
    if (panelRef !== null && typeof panelRef.focus === "function") {
      panelRef.focus({ preventScroll: true });
    }
  }

  function currentMode() {
    return session !== null ? session.typingMode : "strict";
  }

  /* ---- public API (pure session functions) ---- */

  /**
   * Creates a new session. Text is NFC-normalised, one code point per entry.
   * Any typingMode other than "free" is treated as "strict".
   * @param {string} textInput
   * @param {string} typingMode
   * @returns {Object} frozen Session
   */
  function createSession(textInput, typingMode) {
    var chars = [];
    if (typeof textInput === "string") {
      var codePoints = Array.from(textInput.normalize("NFC"));
      for (var i = 0; i < codePoints.length; i += 1) {
        chars.push(codePoints[i]);
      }
    }
    var mode = typingMode === "free" ? "free" : "strict";
    return makeSession(chars, mode, [], null, 0, chars.length === 0);
  }

  /**
   * Pure: returns a new frozen session, never changes the input (§5.2).
   * @param {Object} s Session
   * @param {string} char
   * @returns {Object} Session
   */
  function applyChar(s, char) {
    if (s === null || typeof s !== "object") {
      return s;
    }
    var ch = typeof char === "string" ? char.normalize("NFC") : "";
    if (s.done) {
      return s;
    }

    var chars = s.chars;
    var typed = s.typed;

    if (s.typingMode === "free") {
      if (typed.length === chars.length) {
        // All characters typed but errors > 0: Enter finishes, every
        // other character returns the same session object.
        if (ch === "\n") {
          return makeSession(chars, "free", typed, null, s.errors, true);
        }
        return s;
      }
      var freeTyped = typed.slice();
      freeTyped.push(ch);
      var freeErrors = countErrors(chars, freeTyped);
      var freeDone = freeTyped.length === chars.length && freeErrors === 0;
      return makeSession(chars, "free", freeTyped, null, freeErrors, freeDone);
    }

    // strict
    if (ch === chars[typed.length]) {
      var strictTyped = typed.slice();
      strictTyped.push(ch);
      return makeSession(chars, "strict", strictTyped, null, s.errors, strictTyped.length === chars.length);
    }
    return makeSession(chars, "strict", typed, ch, s.errors + 1, false);
  }

  /**
   * Pure: returns a new frozen session, never changes the input (§5.2).
   * @param {Object} s Session
   * @returns {Object} Session
   */
  function applyBackspace(s) {
    if (s === null || typeof s !== "object") {
      return s;
    }
    if (s.typingMode !== "free" || s.done || s.typed.length === 0) {
      return s;
    }
    var typed = s.typed.slice(0, -1);
    return makeSession(s.chars, "free", typed, null, countErrors(s.chars, typed), false);
  }

  /**
   * Maps a keydown event to an action (§5.3). First matching rule applies.
   * @param {*} event
   * @returns {{type: "char", char: string} | {type: "backspace"} | {type: "ignore"} | null}
   */
  function readKey(event) {
    if (event === null || typeof event !== "object") {
      return null;
    }
    var key = event.key;

    // 1. IME composition and unidentifiable keys.
    if (event.isComposing === true || key === "Dead" || key === "Process" || key === "Unidentified") {
      return null;
    }

    // 2. Modifier shortcuts keep working; AltGr also sets ctrlKey/altKey
    //    on Windows, so the AltGraph test is required.
    var altGraph = typeof event.getModifierState === "function" && event.getModifierState("AltGraph") === true;
    if ((event.ctrlKey === true || event.metaKey === true || event.altKey === true) && !altGraph) {
      return null;
    }

    // 3. Backspace, also when event.repeat is true.
    if (key === "Backspace") {
      return { type: "backspace" };
    }

    // 4. Enter maps to "\n"; a key of exactly one code point is that character.
    var char = null;
    if (key === "Enter") {
      char = "\n";
    } else if (typeof key === "string" && key.length > 0) {
      var codePoints = Array.from(key);
      if (codePoints.length === 1) {
        char = codePoints[0].normalize("NFC");
      }
    }
    if (char === null) {
      // 5. Anything else (Tab, Shift, arrows, F5, ...).
      return null;
    }
    if (event.repeat === true) {
      return { type: "ignore" };
    }
    return { type: "char", char: char };
  }

  /* ---- init and event wiring (§5.4) ---- */

  function onKeydown(event) {
    if (session === null) {
      return;
    }
    var action = readKey(event);
    if (action === null) {
      return;
    }
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }

    var old = session;

    if (action.type === "backspace") {
      session = applyBackspace(session);
      if (session !== old) {
        dispatchTyping(null, "backspace");
      }
      return;
    }

    if (action.type === "ignore") {
      return;
    }

    // type === "char"
    var expected = session.chars[session.typed.length];
    var finishByEnter =
      session.typingMode === "free" &&
      session.typed.length === session.chars.length &&
      action.char === "\n";
    var next = applyChar(session, action.char);
    if (next === old) {
      return;
    }
    var key = null;
    if (!finishByEnter) {
      var correct = session.typingMode === "strict" ? next.rejected === null : action.char === expected;
      key = { code: event.code, correct: correct };
    }
    session = next;
    dispatchTyping(key, finishByEnter ? "end" : "char");
  }

  function onModeChange() {
    if (modeSelectRef === null) {
      return;
    }
    var mode = isTypingMode(modeSelectRef.value) ? modeSelectRef.value : "strict";
    SK.storage.writeState(STORAGE_KEY, { typingMode: mode });
    session = createSession(text, mode);
    dispatchTyping(null, "new");
    focusPanel();
  }

  function onRestart() {
    session = createSession(text, currentMode());
    dispatchTyping(null, "new");
    focusPanel();
  }

  /** Starts a new session with the new text; no focus change. */
  function setText(newText) {
    text = typeof newText === "string" ? newText : "";
    session = createSession(text, currentMode());
    dispatchTyping(null, "new");
  }

  /**
   * Reads superkeyboard.v1.typing, sets modeSelect.value, creates the
   * session, dispatches sk:typingchange and focuses the panel.
   * @param {{panel: Element, modeSelect: HTMLSelectElement, restart: Element, text: string}} options
   * @returns {{getSession: () => Object, setText: (text: string) => void}}
   */
  function init(options) {
    var opts = options !== null && typeof options === "object" ? options : {};
    panelRef = opts.panel !== null && typeof opts.panel === "object" ? opts.panel : null;
    modeSelectRef = opts.modeSelect !== null && typeof opts.modeSelect === "object" ? opts.modeSelect : null;
    restartRef = opts.restart !== null && typeof opts.restart === "object" ? opts.restart : null;
    text = typeof opts.text === "string" ? opts.text : "";

    var state = SK.storage.readState(STORAGE_KEY, {
      typingMode: { default: "strict", isValid: isTypingMode }
    });
    var mode = isTypingMode(state.typingMode) ? state.typingMode : "strict";

    if (modeSelectRef !== null) {
      modeSelectRef.value = mode;
    }

    session = createSession(text, mode);

    if (panelRef !== null && typeof panelRef.addEventListener === "function" && boundPanel !== panelRef) {
      panelRef.addEventListener("keydown", onKeydown);
      boundPanel = panelRef;
    }
    if (modeSelectRef !== null && typeof modeSelectRef.addEventListener === "function" && boundModeSelect !== modeSelectRef) {
      modeSelectRef.addEventListener("change", onModeChange);
      boundModeSelect = modeSelectRef;
    }
    if (restartRef !== null && typeof restartRef.addEventListener === "function" && boundRestart !== restartRef) {
      restartRef.addEventListener("click", onRestart);
      boundRestart = restartRef;
    }

    dispatchTyping(null, "new");
    focusPanel();

    return {
      getSession: function () {
        return session;
      },
      setText: setText
    };
  }

  SK.inputValidator = {
    createSession: createSession,
    applyChar: applyChar,
    applyBackspace: applyBackspace,
    readKey: readKey,
    init: init
  };
})(window.SK = window.SK || {});
