(function (SK) {
  "use strict";

  var NEXT_CLASSES = ["sk-key--next-1", "sk-key--next-2", "sk-key--next-3"];
  var ERROR_CLASS = "sk-key--error";

  /* ---- helpers ---- */

  function keyElements(host) {
    if (host === null || typeof host !== "object" || typeof host.querySelectorAll !== "function") {
      return [];
    }
    return host.querySelectorAll(".sk-key");
  }

  function removeClass(el, cls) {
    if (el === null || el === undefined) {
      return;
    }
    if (typeof el.classList === "object" && typeof el.classList.remove === "function") {
      el.classList.remove(cls);
    } else if (typeof el.className === "string") {
      var parts = el.className.split(/\s+/);
      var out = [];
      for (var i = 0; i < parts.length; i += 1) {
        if (parts[i] !== "" && parts[i] !== cls) {
          out.push(parts[i]);
        }
      }
      el.setAttribute("class", out.join(" "));
    }
  }

  function addClass(el, cls) {
    if (el === null || el === undefined) {
      return;
    }
    if (typeof el.classList === "object" && typeof el.classList.add === "function") {
      el.classList.add(cls);
    } else if (typeof el.className === "string") {
      var parts = el.className.split(/\s+/);
      for (var i = 0; i < parts.length; i += 1) {
        if (parts[i] === cls) {
          return;
        }
      }
      el.setAttribute("class", (parts.join(" ").replace(/\s+$/, "") + " " + cls).replace(/^\s+/, ""));
    }
  }

  /** -> key element with this data-code inside host, or null. */
  function findKey(host, code) {
    if (code === null || typeof code !== "string" || code === "") {
      return null;
    }
    var keys = keyElements(host);
    for (var i = 0; i < keys.length; i += 1) {
      if (keys[i].getAttribute("data-code") === code) {
        return keys[i];
      }
    }
    return null;
  }

  function clearNext(host) {
    var keys = keyElements(host);
    for (var i = 0; i < keys.length; i += 1) {
      for (var j = 0; j < NEXT_CLASSES.length; j += 1) {
        removeClass(keys[i], NEXT_CLASSES[j]);
      }
    }
  }

  function isTarget(t) {
    return t !== null && typeof t === "object" && Array.isArray(t.modifiers);
  }

  /* ---- public API ---- */

  /**
   * Pure: looks ahead from `position` in `chars` and returns Target[] in
   * rank order (1..count). Fewer than `count` at the end of the text.
   * `charIndex` is a Map<char, {code, level, modifiers}> (see
   * SK.keyboardMapper.buildCharIndex). A character without an entry gets
   * code `null` and empty modifiers.
   * @param {string[]} chars
   * @param {number} position
   * @param {Map} charIndex
   * @param {number} [count=3]
   * @returns {Object[]} Target[]
   */
  function compute(chars, position, charIndex, count) {
    var targets = [];
    if (chars === null || typeof chars !== "object" || !Array.isArray(chars)) {
      return targets;
    }
    var pos = typeof position === "number" && position >= 0 ? Math.floor(position) : 0;
    var n = typeof count === "number" && count >= 1 ? Math.floor(count) : 3;
    for (var i = pos; i < chars.length && i < pos + n; i += 1) {
      var ch = chars[i];
      var entry =
        charIndex !== null &&
        typeof charIndex === "object" &&
        typeof charIndex.get === "function"
          ? charIndex.get(ch)
          : undefined;
      if (entry !== null && entry !== undefined && typeof entry === "object") {
        var modifiers = Array.isArray(entry.modifiers) ? entry.modifiers.slice() : [];
        targets.push({
          rank: i - pos + 1,
          char: ch,
          code: entry.code === null ? null : String(entry.code),
          modifiers: modifiers
        });
      } else {
        targets.push({
          rank: i - pos + 1,
          char: ch,
          code: null,
          modifiers: []
        });
      }
    }
    return targets;
  }

  /**
   * Marks the target keys inside `host`. Removes every existing
   * sk-key--next-1/2/3 first, then adds sk-key--next-<rank>. A key gets at
   * most one of these classes: the lowest rank wins. Modifier keys are
   * marked only for rank 1 (Shift on the opposite hand, AltRight for
   * AltGr). An empty `targets` removes all marks. Codes without an element
   * are skipped without an error.
   * @param {Element} host
   * @param {Object[]} targets Target[]
   */
  function apply(host, targets) {
    clearNext(host);
    if (targets === null || typeof targets !== "object" || !Array.isArray(targets)) {
      return;
    }

    var ranks = {};
    var order = [];

    function assign(code, rank) {
      if (code === null || typeof code !== "string" || code === "" || ranks[code] !== undefined) {
        return;
      }
      ranks[code] = rank;
      order.push(code);
    }

    for (var i = 0; i < targets.length; i += 1) {
      var t = targets[i];
      if (!isTarget(t)) {
        continue;
      }
      assign(t.code, t.rank);
    }

    // Modifier keys: only the rank 1 target.
    var first = targets.length > 0 && isTarget(targets[0]) ? targets[0] : null;
    if (first !== null && first.rank === 1 && first.modifiers.indexOf("Shift") !== -1) {
      var shiftCode = "ShiftLeft";
      var keyEl = findKey(host, first.code);
      if (keyEl !== null) {
        var finger = keyEl.getAttribute("data-finger");
        if (typeof finger === "string" && finger.charAt(0) === "L") {
          shiftCode = "ShiftRight";
        }
      }
      assign(shiftCode, 1);
    }
    if (first !== null && first.rank === 1 && first.modifiers.indexOf("AltGr") !== -1) {
      assign("AltRight", 1);
    }

    for (var j = 0; j < order.length; j += 1) {
      var el = findKey(host, order[j]);
      if (el !== null) {
        addClass(el, "sk-key--next-" + ranks[order[j]]);
      }
    }
  }

  /**
   * Marks one wrongly pressed key inside `host`. Removes every existing
   * sk-key--error first, then adds it to the key with this `code`.
   * A `null` code only removes the mark. Codes without an element are
   * skipped without an error.
   * @param {Element} host
   * @param {string|null} code
   */
  function markKey(host, code) {
    var keys = keyElements(host);
    for (var i = 0; i < keys.length; i += 1) {
      removeClass(keys[i], ERROR_CLASS);
    }
    if (code === null) {
      return;
    }
    var el = findKey(host, code);
    if (el !== null) {
      addClass(el, ERROR_CLASS);
    }
  }

  SK.lookaheadEngine = {
    compute: compute,
    apply: apply,
    markKey: markKey
  };
})(window.SK = window.SK || {});
