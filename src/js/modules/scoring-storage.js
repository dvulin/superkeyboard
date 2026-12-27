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
   * index Math.floor(random() * count); inRange: true. Otherwise the
   * text with the smallest difference to length, first on a tie;
   * inRange: false (§12.2). Pure.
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
      if (inRange.length > 1 && typeof lastName === "string" && lastName !== "") {
        var kept = [];
        for (var b = 0; b < inRange.length; b += 1) {
          if (inRange[b].name !== lastName) {
            kept.push(inRange[b]);
          }
        }
        inRange = kept;
      }
      if (inRange.length === 0) {
        return null;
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

  SK.scoringStorage = {
    countChars: countChars,
    cleanText: cleanText,
    decodeText: decodeText,
    readFolder: readFolder,
    pickText: pickText,
    library: library,
    init: init
  };
})(window.SK = window.SK || {});
