(function (SK) {
  "use strict";

  var LENGTH_KEY = "superkeyboard.v1.textlength";
  var TEXTS_KEY = "superkeyboard.v1.texts";
  var MIN_LENGTH = 20;
  var MAX_LENGTH = 2000;
  var DEFAULT_LENGTH = 100;
  var MAX_REPORTED_CHARS = 10;

  /** Used when no character index is available: nothing is typable. */
  var NO_INDEX = {
    has: function () {
      return false;
    }
  };

  /* ---- state (init and event wiring only; pure API below never touches it) ---- */

  var lastTexts = null;      // Text[] of the last folder, or null
  var lengthValue = DEFAULT_LENGTH;
  var lastNameValue = null;  // name of the last picked text

  var lengthRef = null;
  var folderRef = null;
  var newRef = null;
  var getIndexRef = null;
  var boundLength = null;
  var boundFolder = null;
  var boundNew = null;

  /* ---- helpers ---- */

  function isObject(v) {
    return v !== null && typeof v === "object";
  }

  function isCharacterIndex(index) {
    return index !== null && typeof index === "object" && typeof index.has === "function";
  }

  function isLengthValue(v) {
    return typeof v === "number" && isFinite(v) && v === Math.floor(v) && v >= MIN_LENGTH && v <= MAX_LENGTH;
  }

  function isTextList(v) {
    if (v === null || typeof v !== "object" || !Array.isArray(v)) {
      return false;
    }
    for (var i = 0; i < v.length; i += 1) {
      var t = v[i];
      if (t === null || typeof t !== "object" || typeof t.name !== "string" || typeof t.text !== "string") {
        return false;
      }
    }
    return true;
  }

  function byName(a, b) {
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  }

  /** Two digits, zero padded on the left. */
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function dispatchTextChange(picked) {
    document.dispatchEvent(new CustomEvent("sk:textchange", { detail: picked }));
  }

  function getIndexValue() {
    if (getIndexRef === null) {
      return null;
    }
    var index = null;
    if (typeof getIndexRef === "function") {
      try {
        index = getIndexRef();
      } catch (e) {
        index = null;
      }
    } else {
      index = getIndexRef;
    }
    return isCharacterIndex(index) ? index : null;
  }

  /* ---- public API (pure) ---- */

  /**
   * Number of code points after NFC; letters, digits, spaces and
   * punctuation all count (§12.2).
   * @param {*} text
   * @returns {number}
   */
  function countChars(text) {
    if (typeof text !== "string") {
      return 0;
    }
    return Array.from(text.normalize("NFC")).length;
  }

  /** Maps one special punctuation code point to its plain form (§12.2). */
  function mapPunctuation(ch) {
    var code = ch.charCodeAt(0);
    switch (code) {
      case 0x201E: // „
      case 0x201C: // “
      case 0x201D: // ”
      case 0x00AB: // «
      case 0x00BB: // »
        return '"';
      case 0x2018: // ‘
      case 0x2019: // ’
      case 0x201A: // ‚
        return "'";
      case 0x2013: // –
      case 0x2014: // —
      case 0x2212: // −
        return "-";
      case 0x2026: // …
        return "...";
      default:
        return ch;
    }
  }

  /**
   * NFC; remove U+FEFF, U+00AD, U+200B; map the special punctuation;
   * every run of white space (line breaks and U+00A0 included) to one
   * space; trim (§12.2, in this order).
   * @param {*} raw
   * @returns {string}
   */
  function cleanText(raw) {
    if (typeof raw !== "string") {
      return "";
    }
    var s = raw.normalize("NFC");
    s = s.replace(/[\uFEFF\u00AD\u200B]/g, "");
    s = s.replace(/[\u201E\u201C\u201D\u00AB\u00BB\u2018\u2019\u201A\u2013\u2014\u2212\u2026]/g, mapPunctuation);
    s = s.replace(/\s+/g, " ");
    return s.trim();
  }

  /**
   * Byte order mark FF FE -> utf-16le, FE FF -> utf-16be; otherwise
   * utf-8 with fatal: true, and windows-1250 when that throws (§12.2).
   * @param {ArrayBuffer} buffer
   * @returns {string}
   */
  function decodeText(buffer) {
    if (buffer === null || !(buffer instanceof ArrayBuffer)) {
      return "";
    }
    var bytes = new Uint8Array(buffer);
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
      return new TextDecoder("utf-16le").decode(buffer);
    }
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      return new TextDecoder("utf-16be").decode(buffer);
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch (e) {
      return new TextDecoder("windows-1250").decode(buffer);
    }
  }

  /**
   * Reads one file: read, decode, clean, then classify. Reading fails ->
   * "read"; nothing left after cleaning -> "empty"; not-typable
   * characters -> "chars" with the different characters in order of
   * appearance, at most 10 (§12.2).
   * @param {*} file
   * @param {Object} index character index with has(char)
   * @returns {Promise<{name: string, reason: string|null, chars: string, text: string}>}
   */
  function readOne(file, index) {
    var name = isObject(file) && typeof file.name === "string" ? file.name : "";

    var read;
    try {
      read = isObject(file) && typeof file.arrayBuffer === "function" ? file.arrayBuffer.call(file) : null;
    } catch (e) {
      read = null;
    }
    if (read === null || typeof read.then !== "function") {
      return Promise.resolve({ name: name, reason: "read", chars: "", text: "" });
    }

    return read.then(
      function (buffer) {
        var text = cleanText(decodeText(buffer));
        if (text === "") {
          return { name: name, reason: "empty", chars: "", text: text };
        }
        var bad = [];
        var codePoints = Array.from(text);
        for (var i = 0; i < codePoints.length; i += 1) {
          var ch = codePoints[i];
          if (!index.has(ch) && bad.indexOf(ch) === -1 && bad.length < MAX_REPORTED_CHARS) {
            bad.push(ch);
          }
        }
        if (bad.length > 0) {
          return { name: name, reason: "chars", chars: bad.join(""), text: text };
        }
        return { name: name, reason: null, chars: "", text: text };
      },
      function () {
        return { name: name, reason: "read", chars: "", text: "" };
      }
    );
  }

  /**
   * Only names ending in .txt (upper or lower case); all others are
   * ignored and not reported. name is file.name. texts and skipped are
   * sorted by name. Stores nothing (§12.2).
   * @param {FileList|Array} files
   * @param {Object} index character index of the keyboard
   * @returns {Promise<{texts: Array, skipped: Array}>}
   */
  function readFolder(files, index) {
    var idx = isCharacterIndex(index) ? index : NO_INDEX;

    var list = [];
    if (isObject(files) && typeof files.length === "number") {
      for (var i = 0; i < files.length; i += 1) {
        list.push(files[i]);
      }
    }

    var tasks = [];
    for (var j = 0; j < list.length; j += 1) {
      var file = list[j];
      var name = isObject(file) && typeof file.name === "string" ? file.name : "";
      if (name.length < 4 || name.toLowerCase().slice(-4) !== ".txt") {
        continue;
      }
      tasks.push(readOne(file, idx));
    }

    return Promise.all(tasks).then(function (results) {
      var texts = [];
      var skipped = [];
      for (var k = 0; k < results.length; k += 1) {
        var r = results[k];
        if (r.reason === null) {
          texts.push({ name: r.name, text: r.text });
        } else {
          skipped.push({ name: r.name, reason: r.reason, chars: r.chars });
        }
      }
      texts.sort(byName);
      skipped.sort(byName);
      return { texts: texts, skipped: skipped };
    });
  }

  /**
   * Uses only non-empty texts with only typable characters; none -> null.
   * In range: 0.8 * length <= countChars(text) <= 1.2 * length. With
   * in-range texts: leave out lastName when there is more than one, then
   * index Math.floor(random() * count); inRange: true. If every in-range
   * text is called lastName, choose among all of them instead of returning
   * null (§8.3). Otherwise the text with the smallest difference to length,
   * first on a tie; inRange: false (§12.2). Pure.
   * @param {Array} texts Text[]
   * @param {number} length
   * @param {Object} index character index of the keyboard
   * @param {string|null} lastName name of the previously picked text
   * @param {Function} [random] returns a number in [0, 1)
   * @returns {{name: string, text: string, length: number, inRange: boolean}|null}
   */
  function pickText(texts, length, index, lastName, random) {
    if (random === null || typeof random !== "function") {
      random = Math.random;
    }
    if (texts === null || typeof texts !== "object" || !Array.isArray(texts)) {
      return null;
    }
    if (!isCharacterIndex(index)) {
      return null;
    }
    var target = typeof length === "number" && isFinite(length) ? length : 0;

    var candidates = [];
    for (var i = 0; i < texts.length; i += 1) {
      var t = texts[i];
      if (t === null || typeof t !== "object" || typeof t.name !== "string" || typeof t.text !== "string") {
        continue;
      }
      if (t.text === "") {
        continue;
      }
      var codePoints = Array.from(t.text);
      var ok = true;
      for (var j = 0; j < codePoints.length; j += 1) {
        if (!index.has(codePoints[j])) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        continue;
      }
      candidates.push({ name: t.name, text: t.text, n: countChars(t.text) });
    }
    if (candidates.length === 0) {
      return null;
    }

    var inRange = [];
    for (var a = 0; a < candidates.length; a += 1) {
      var c = candidates[a];
      if (c.n >= 0.8 * target && c.n <= 1.2 * target) {
        inRange.push(c);
      }
    }

    if (inRange.length > 0) {
      // Leave out lastName when there is more than one, unless every
      // in-range text is called lastName (same file name in different
      // subfolders) - then choose among all of them (§8.3).
      if (inRange.length > 1 && typeof lastName === "string" && lastName !== "") {
        var kept = [];
        for (var b = 0; b < inRange.length; b += 1) {
          if (inRange[b].name !== lastName) {
            kept.push(inRange[b]);
          }
        }
        if (kept.length > 0) {
          inRange = kept;
        }
      }
      var pos = Math.floor(random() * inRange.length);
      if (pos < 0 || pos >= inRange.length) {
        pos = 0;
      }
      var picked = inRange[pos];
      return { name: picked.name, text: picked.text, length: picked.n, inRange: true };
    }

    var best = candidates[0];
    var bestDiff = Math.abs(best.n - target);
    for (var d = 1; d < candidates.length; d += 1) {
      var diff = Math.abs(candidates[d].n - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = candidates[d];
      }
    }
    return { name: best.name, text: best.text, length: best.n, inRange: false };
  }

  /**
   * Pure time formatting (§8.1). `m:ss` rounded down, e.g. `0:00`, `1:05`,
   * `12:34`. With `tenths`: `m:ss,d` (comma), also rounded down, e.g.
   * `0:42,3`. Negative, not a number or not finite -> like 0.
   * @param {*} ms milliseconds
   * @param {boolean} [tenths]
   * @returns {string}
   */
  function formatTime(ms, tenths) {
    var value;
    if (typeof ms !== "number" || !isFinite(ms) || ms < 0) {
      value = 0;
    } else {
      value = ms;
    }
    if (tenths) {
      var totalTenths = Math.floor(value / 100);
      var d = totalTenths % 10;
      var totalSec = Math.floor(totalTenths / 10);
      var minT = Math.floor(totalSec / 60);
      var secT = totalSec % 60;
      return minT + ":" + pad2(secT) + "," + d;
    }
    var totalSeconds = Math.floor(value / 1000);
    var min = Math.floor(totalSeconds / 60);
    var sec = totalSeconds % 60;
    return min + ":" + pad2(sec);
  }

  /**
   * Pure CPS (§5.1). Counts the positions i < typed.length with
   * typed[i] === chars[i], divided by the seconds ms / 1000. `0` if `ms`
   * is not greater than 0. In `strict` every entry of typed is correct;
   * in `free` wrong characters do not count until they are corrected.
   * @param {Object} session frozen Session (chars, typed, ...)
   * @param {number} ms elapsed milliseconds
   * @returns {number}
   */
  function cps(session, ms) {
    if (typeof ms !== "number" || !isFinite(ms) || ms <= 0) {
      return 0;
    }
    if (session === null || typeof session !== "object") {
      return 0;
    }
    var typed = Array.isArray(session.typed) ? session.typed : null;
    var chars = Array.isArray(session.chars) ? session.chars : null;
    if (typed === null || chars === null) {
      return 0;
    }
    var correct = 0;
    for (var i = 0; i < typed.length && i < chars.length; i += 1) {
      if (typed[i] === chars[i]) {
        correct += 1;
      }
    }
    return correct / (ms / 1000);
  }

  /**
   * Pure CPS formatting (§5.1): rounded to one decimal, always with one
   * decimal and a comma, e.g. `0,0`, `3,4`, `12,0`. Negative or not a
   * finite number -> `0,0`.
   * @param {*} value
   * @returns {string}
   */
  function formatCps(value) {
    if (typeof value !== "number" || !isFinite(value) || value < 0) {
      value = 0;
    }
    var tenths = Math.round(value * 10);
    var whole = Math.floor(tenths / 10);
    var d = tenths % 10;
    return whole + "," + d;
  }

  /**
   * Pure WPM (§5.1). One word is 5 correct characters, so
   * `cps(session, ms) * 60 / 5`.
   * @param {Object} session frozen Session (chars, typed, ...)
   * @param {number} ms elapsed milliseconds
   * @returns {number}
   */
  function wpm(session, ms) {
    return cps(session, ms) * 60 / 5;
  }

  /**
   * Pure WPM formatting (§5.1): rounded to a whole number, no unit,
   * e.g. `0`, `41`. Negative or not a finite number -> `0`.
   * @param {*} value
   * @returns {string}
   */
  function formatWpm(value) {
    if (typeof value !== "number" || !isFinite(value) || value < 0) {
      return "0";
    }
    return String(Math.round(value));
  }

  /**
   * Texts of the last loaded folder, otherwise the registered texts (§12.1).
   * @returns {Array} Text[]
   */
  function library() {
    if (lastTexts !== null) {
      return lastTexts.slice();
    }
    if (SK.registry !== null && typeof SK.registry.texts === "function") {
      return SK.registry.texts();
    }
    return [];
  }

  /* ---- event wiring (§12.3) ---- */

  /** Picks from library() with the current length and dispatches sk:textchange. */
  function pickAndDispatch() {
    var picked = pickText(library(), lengthValue, getIndexValue(), lastNameValue, Math.random);
    if (picked !== null) {
      lastNameValue = picked.name;
    }
    dispatchTextChange(picked);
    return picked;
  }

  function onLengthChange() {
    if (lengthRef === null) {
      return;
    }
    var raw = typeof lengthRef.value === "string" ? lengthRef.value : String(lengthRef.value);
    var value = Number(raw);
    if (raw.trim() === "" || isNaN(value) || !isFinite(value)) {
      lengthRef.value = String(lengthValue);
      return;
    }
    value = Math.round(value);
    if (value < MIN_LENGTH) {
      value = MIN_LENGTH;
    }
    if (value > MAX_LENGTH) {
      value = MAX_LENGTH;
    }
    lengthValue = value;
    lengthRef.value = String(value);
    SK.storage.writeState(LENGTH_KEY, { length: value });
    pickAndDispatch();
  }

  function onNewText() {
    pickAndDispatch();
  }

  function onFolderChange() {
    if (folderRef === null) {
      return;
    }
    var files = [];
    var list = folderRef.files;
    if (list !== null && list !== undefined && typeof list.length === "number") {
      for (var i = 0; i < list.length; i += 1) {
        files.push(list[i]);
      }
    }
    try {
      folderRef.value = "";
    } catch (e) {
      /* keep the list even if the input cannot be cleared */
    }

    readFolder(files, getIndexValue()).then(function (result) {
      var loaded = result.texts.length;
      if (loaded > 0) {
        lastTexts = result.texts;
        SK.storage.writeState(TEXTS_KEY, { texts: result.texts });
      }
      document.dispatchEvent(new CustomEvent("sk:textsloaded", {
        detail: { loaded: loaded, skipped: result.skipped }
      }));
      if (loaded > 0) {
        pickAndDispatch();
      }
    });
  }

  /**
   * Reads superkeyboard.v1.textlength and superkeyboard.v1.texts, sets
   * lengthInput.value, picks a text from library() and dispatches
   * sk:textchange. Wires lengthInput (change), newText (click) and
   * folderInput (change) (§12.3).
   * @param {{lengthInput: HTMLInputElement, folderInput: HTMLInputElement, newText: Element, getIndex: Function|Object}} options
   */
  function init(options) {
    var opts = isObject(options) ? options : {};
    lengthRef = isObject(opts.lengthInput) ? opts.lengthInput : null;
    folderRef = isObject(opts.folderInput) ? opts.folderInput : null;
    newRef = isObject(opts.newText) ? opts.newText : null;
    getIndexRef = isObject(opts.getIndex) || typeof opts.getIndex === "function" ? opts.getIndex : null;

    var lengthState = SK.storage.readState(LENGTH_KEY, {
      length: { default: DEFAULT_LENGTH, isValid: isLengthValue }
    });
    lengthValue = isLengthValue(lengthState.length) ? lengthState.length : DEFAULT_LENGTH;

    var textsState = SK.storage.readState(TEXTS_KEY, {
      texts: { default: [], isValid: isTextList }
    });
    lastTexts = isTextList(textsState.texts) && textsState.texts.length > 0 ? textsState.texts : null;

    if (lengthRef !== null) {
      lengthRef.value = String(lengthValue);
    }

    if (lengthRef !== null && typeof lengthRef.addEventListener === "function" && boundLength !== lengthRef) {
      lengthRef.addEventListener("change", onLengthChange);
      boundLength = lengthRef;
    }
    if (newRef !== null && typeof newRef.addEventListener === "function" && boundNew !== newRef) {
      newRef.addEventListener("click", onNewText);
      boundNew = newRef;
    }
    if (folderRef !== null && typeof folderRef.addEventListener === "function" && boundFolder !== folderRef) {
      folderRef.addEventListener("change", onFolderChange);
      boundFolder = folderRef;
    }

    pickAndDispatch();
  }

  /**
   * Stopwatch: from the first key to the last key (§5.2, §8.1, §8.2).
   * Shows `0:00` in `output.textContent` and listens to `sk:typingchange`
   * on `document` with capture set to true:
   *   - kind "new": stop, back to 0, as today
   *   - kind "char" while at 0: start (first key, a wrong one too)
   *   - after any event the session is full, and it runs: stop at this
   *     moment; show the final time with tenths, the final CPS and the
   *     final WPM
   *   - after any event the session is full, and it is already stopped:
   *     the end moment does not change; refresh the outputs. So `Enter`
   *     at the end of a `free` text adds no time
   *   - after a backspace the session is not full any more: run again, as
   *     if it had never stopped; elapsed is again `now` minus the moment
   *     of the first key; the time is shown without tenths again
   * `full` means: session.done is true, or session.typed.length >=
   * session.chars.length. The final values stay until "new" or until it
   * runs again.
   * While it runs, `output` is refreshed every 200 ms without tenths; the
   * interval is cleared when it stops. Backspace and settings changes do
   * not stop it; it never pauses on focus loss. Elapsed is the difference
   * of two `now()` values, and `elapsed()` also answers after the end.
   * In addition, when `cpsOutput` is given, `cpsOutput.textContent` shows
   * formatCps(cps(session, elapsed)) with the session of the last
   * sk:typingchange (§5.1): `0,0` at the start and on kind "new",
   * refreshed on every sk:typingchange and every 200 ms refresh while
   * running and showing `0,0` as long as less than 1000 ms have passed;
   * the final value (also below 1000 ms) stays once the session is full,
   * until "new" or until it runs again. When `wpmOutput` is given,
   * `wpmOutput.textContent` shows formatWpm(wpm(session, elapsed)) at
   * exactly the same moments as `cpsOutput` shows CPS, and `0` wherever
   * `cpsOutput` shows `0,0` because of the start, kind "new" or the first
   * second.
   * @param {{output: Element, cpsOutput?: Element, wpmOutput?: Element, now?: Function}} options
   * @returns {{elapsed: () => number}}
   */
  function initStopwatch(options) {
    var opts = (options !== null && typeof options === "object") ? options : {};
    var output = (opts.output !== null && typeof opts.output === "object") ? opts.output : null;
    var cpsOutput = (opts.cpsOutput !== null && typeof opts.cpsOutput === "object") ? opts.cpsOutput : null;
    var wpmOutput = (opts.wpmOutput !== null && typeof opts.wpmOutput === "object") ? opts.wpmOutput : null;
    var nowFn;
    if (typeof opts.now === "function") {
      nowFn = opts.now;
    } else {
      nowFn = function () {
        return performance.now();
      };
    }

    var running = false;
    var startStamp = null; // moment of the first key; kept when it runs again
    var endStamp = null;   // moment the session became full
    var timer = null;
    var lastSession = null; // session of the last sk:typingchange
    var finished = false;   // stopped because full; stays until "new" or run again

    function currentNow() {
      try {
        var v = nowFn();
        return (typeof v === "number" && isFinite(v)) ? v : 0;
      } catch (e) {
        return 0;
      }
    }

    function elapsed() {
      if (startStamp === null) {
        return 0;
      }
      var end = running ? currentNow() : endStamp;
      if (end === null) {
        return 0;
      }
      var ms = end - startStamp;
      return ms > 0 ? ms : 0;
    }

    /** `full` (§5.2): session.done is true, or typed covers all chars. */
    function isFull(session) {
      if (session === null || typeof session !== "object") {
        return false;
      }
      if (session.done === true) {
        return true;
      }
      var typed = Array.isArray(session.typed) ? session.typed : null;
      var chars = Array.isArray(session.chars) ? session.chars : null;
      return typed !== null && chars !== null && typed.length >= chars.length;
    }

    function show(text) {
      if (output === null || typeof output !== "object") {
        return;
      }
      try {
        output.textContent = text;
      } catch (e) {
        /* output does not accept textContent */
      }
    }

    function showCps(text) {
      if (cpsOutput === null || typeof cpsOutput !== "object") {
        return;
      }
      try {
        cpsOutput.textContent = text;
      } catch (e) {
        /* cpsOutput does not accept textContent */
      }
    }

    function showWpm(text) {
      if (wpmOutput === null || typeof wpmOutput !== "object") {
        return;
      }
      try {
        wpmOutput.textContent = text;
      } catch (e) {
        /* wpmOutput does not accept textContent */
      }
    }

    function updateCps() {
      if (finished || elapsed() >= 1000) {
        showCps(formatCps(cps(lastSession, elapsed())));
      } else {
        showCps("0,0");
      }
    }

    function updateWpm() {
      if (finished || elapsed() >= 1000) {
        showWpm(formatWpm(wpm(lastSession, elapsed())));
      } else {
        showWpm("0");
      }
    }

    function refresh() {
      show(formatTime(elapsed(), false));
      updateCps();
      updateWpm();
    }

    function stop() {
      if (running) {
        running = false;
        endStamp = currentNow();
      }
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    }

    function start() {
      if (running) {
        return;
      }
      running = true;
      if (startStamp === null) {
        // first key; when it runs again, the first key's moment is kept
        startStamp = currentNow();
      }
      endStamp = null;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      timer = setInterval(refresh, 200);
      refresh();
    }

    function reset() {
      stop();
      startStamp = null;
      endStamp = null;
      finished = false;
      show("0:00");
      showCps("0,0");
      showWpm("0");
    }

    function onTypingChange(event) {
      var detail = (event !== null && event.detail !== null && typeof event.detail === "object") ? event.detail : null;
      var kind = (detail !== null && typeof detail.kind === "string") ? detail.kind : null;
      var session = (detail !== null && detail.session !== null && typeof detail.session === "object") ? detail.session : null;

      if (session !== null) {
        lastSession = session;
      }

      if (kind === "new") {
        reset();
      } else if (kind === "char") {
        if (elapsed() === 0 && !running) {
          start();
        }
      }

      if (isFull(session)) {
        if (running) {
          // full and it runs: stop at this moment
          stop();
        }
        // full (already stopped too): the end moment does not change
        finished = true;
        show(formatTime(elapsed(), true));
      } else if (finished) {
        // a backspace made the session not full any more: run again
        finished = false;
        start();
      }

      updateCps();
      updateWpm();
    }

    show("0:00");
    showCps("0,0");
    showWpm("0");
    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      document.addEventListener("sk:typingchange", onTypingChange, true);
    }

    return { elapsed: elapsed };
  }

  SK.scoringStorage = {
    countChars: countChars,
    cleanText: cleanText,
    decodeText: decodeText,
    readFolder: readFolder,
    pickText: pickText,
    library: library,
    formatTime: formatTime,
    cps: cps,
    formatCps: formatCps,
    wpm: wpm,
    formatWpm: formatWpm,
    initStopwatch: initStopwatch,
    init: init
  };
})(window.SK = window.SK || {});
