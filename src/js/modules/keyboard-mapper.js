(function (SK) {
  "use strict";

  var STORAGE_KEY = "superkeyboard.v1.keyboard";
  var DEFAULT_LAYOUT_ID = "hr-qwertz-iso";
  var DEFAULT_SCALE_PERCENT = 75;
  var SIZES = [50, 75, 100, 125];
  var SVG_NS = "http://www.w3.org/2000/svg";
  var KEY_UNIT = 60;
  var INSET = 2;
  var RADIUS = 6;
  var TOL = 1e-6;

  var ROLES = ["char", "modifier", "control"];
  var FINGERS = ["L5", "L4", "L3", "L2", "T", "R2", "R3", "R4", "R5"];
  var SHAPES = ["rect", "iso-enter"];
  var LEVEL_NAMES = ["base", "shift", "altgr"];
  var LEVEL_MODIFIERS = { base: [], shift: ["Shift"], altgr: ["AltGr"] };

  var currentLayoutId = null;
  var currentScalePercent = null;
  var persistedLayoutId = null;
  var hostRef = null;
  var selectRef = null;
  var boundSelects = [];
  var boundSizeSelects = [];

  /* ---- small helpers ---- */

  function has(obj, name) {
    return obj !== null && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, name);
  }

  function isFiniteNumber(v) {
    return typeof v === "number" && isFinite(v);
  }

  function inList(list, v) {
    return typeof v === "string" && list.indexOf(v) !== -1;
  }

  function num(v) {
    return isFiniteNumber(v) ? v : 0;
  }

  function isRegisteredLayoutId(v) {
    return typeof v === "string" && v !== "" && SK.registry.getKeyboard(v) !== null;
  }

  function isScalePercent(v) {
    return SIZES.indexOf(v) !== -1;
  }

  /* ---- deep clone / deep freeze ---- */

  function clone(value) {
    if (Array.isArray(value)) {
      var arr = [];
      for (var i = 0; i < value.length; i += 1) {
        arr.push(clone(value[i]));
      }
      return arr;
    }
    if (value !== null && typeof value === "object") {
      var obj = {};
      for (var name in value) {
        if (Object.prototype.hasOwnProperty.call(value, name)) {
          obj[name] = clone(value[name]);
        }
      }
      return obj;
    }
    return value;
  }

  function deepFreeze(value) {
    if (value !== null && typeof value === "object") {
      var props = Object.getOwnPropertyNames(value);
      for (var i = 0; i < props.length; i += 1) {
        deepFreeze(value[props[i]]);
      }
      Object.freeze(value);
    }
    return value;
  }

  /* ---- validation (V1-V9) ---- */

  function keyName(key, index) {
    if (has(key, "code") && typeof key.code === "string" && key.code !== "") {
      return key.code;
    }
    return "key at index " + index;
  }

  /**
   * Validates a raw layout against the schema v1 rules V1-V9.
   * Pure and never throws, whatever raw is. Reports every violation.
   * @param {*} raw
   * @returns {{ok: boolean, errors: string[]}}
   */
  function validateLayout(raw) {
    var errors = [];
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, errors: ["V2: layout is not an object"] };
    }

    try {
      // V1
      if (raw.schemaVersion !== 1) {
        errors.push("V1: schemaVersion is not 1");
      }

      // V2 layout fields
      if (!has(raw, "id") || typeof raw.id !== "string" || !/^[a-z0-9-]+$/.test(raw.id)) {
        errors.push("V2: id is missing or does not match ^[a-z0-9-]+$");
      }
      if (!has(raw, "name") || typeof raw.name !== "string") {
        errors.push("V2: name is missing or not a string");
      }
      if (!has(raw, "lang") || typeof raw.lang !== "string" || !/^[a-z]{2}$/.test(raw.lang)) {
        errors.push("V2: lang is missing or does not match ^[a-z]{2}$");
      }
      if (!inList(["ISO", "ANSI", "other"], raw.standard)) {
        errors.push("V2: standard must be ISO, ANSI or other");
      }

      var gridOk = false;
      var cols = 0;
      var rows = 0;
      if (
        has(raw, "grid") && raw.grid !== null && typeof raw.grid === "object" && !Array.isArray(raw.grid) &&
        isFiniteNumber(raw.grid.cols) && raw.grid.cols > 0 &&
        isFiniteNumber(raw.grid.rows) && raw.grid.rows > 0
      ) {
        gridOk = true;
        cols = raw.grid.cols;
        rows = raw.grid.rows;
      } else {
        errors.push("V2: grid.cols and grid.rows must be numbers > 0");
      }

      var keys = [];
      if (has(raw, "keys") && Array.isArray(raw.keys) && raw.keys.length > 0) {
        keys = raw.keys;
      } else {
        errors.push("V2: keys must be an array with at least one key");
      }
      for (var gi = 0; gi < keys.length; gi += 1) {
        if (keys[gi] === null || typeof keys[gi] !== "object" || Array.isArray(keys[gi])) {
          errors.push("V2: keys[" + gi + "] is not a key object");
        }
      }

      // per-key rules
      var seenCodes = Object.create(null);
      var geoms = [];

      for (var i = 0; i < keys.length; i += 1) {
        var key = keys[i];
        if (key === null || typeof key !== "object" || Array.isArray(key)) {
          continue;
        }
        var name = keyName(key, i);

        // V3 code
        if (!has(key, "code") || typeof key.code !== "string" || key.code.length === 0) {
          errors.push("V3: " + name + " has a missing, non-string or empty code");
        } else {
          if (seenCodes[key.code]) {
            errors.push("V3: duplicate code " + key.code);
          }
          seenCodes[key.code] = true;
        }

        // V4 geometry and bounds
        var x = has(key, "x") ? key.x : NaN;
        var y = has(key, "y") ? key.y : NaN;
        var w = has(key, "w") ? key.w : NaN;
        var h = has(key, "h") ? key.h : NaN;
        if (!isFiniteNumber(x)) {
          errors.push("V4: " + name + " x must be a number");
        } else if (x < 0) {
          errors.push("V4: " + name + " x must be >= 0");
        }
        if (!isFiniteNumber(y)) {
          errors.push("V4: " + name + " y must be a number");
        } else if (y < 0) {
          errors.push("V4: " + name + " y must be >= 0");
        }
        if (!isFiniteNumber(w)) {
          errors.push("V4: " + name + " w must be a number");
        } else if (w <= 0) {
          errors.push("V4: " + name + " w must be > 0");
        }
        if (!isFiniteNumber(h)) {
          errors.push("V4: " + name + " h must be a number");
        } else if (h <= 0) {
          errors.push("V4: " + name + " h must be > 0");
        }
        if (gridOk && isFiniteNumber(x) && isFiniteNumber(w) && x + w > cols + TOL) {
          errors.push("V4: " + name + " x + w exceeds grid.cols");
        }
        if (gridOk && isFiniteNumber(y) && isFiniteNumber(h) && y + h > rows + TOL) {
          errors.push("V4: " + name + " y + h exceeds grid.rows");
        }

        // V6 allowed values
        if (!inList(ROLES, key.role)) {
          errors.push("V6: " + name + " role must be char, modifier or control");
        }
        if (!inList(FINGERS, key.finger)) {
          errors.push("V6: " + name + " finger must be one of L5 L4 L3 L2 T R2 R3 R4 R5");
        }
        if (has(key, "shape") && !inList(SHAPES, key.shape)) {
          errors.push("V6: " + name + " shape must be rect or iso-enter");
        }

        var levelsOk = has(key, "levels") && key.levels !== null && typeof key.levels === "object" && !Array.isArray(key.levels);

        // V7 char needs levels.base
        if (key.role === "char" && !(levelsOk && has(key.levels, "base"))) {
          errors.push("V7: " + name + " has role char but no levels.base");
        }

        // V8 level names and values
        if (has(key, "levels")) {
          if (!levelsOk) {
            errors.push("V8: " + name + " levels is not an object");
          } else {
            for (var ln in key.levels) {
              if (!Object.prototype.hasOwnProperty.call(key.levels, ln)) {
                continue;
              }
              if (LEVEL_NAMES.indexOf(ln) === -1) {
                errors.push("V8: " + name + " unknown level name " + String(ln));
                continue;
              }
              var lv = key.levels[ln];
              if (typeof lv !== "string" || lv.length === 0 || Array.from(lv).length !== 1) {
                errors.push("V8: " + name + " level " + String(ln) + " is not exactly one code point");
              } else if (lv.normalize("NFC") !== lv) {
                errors.push("V8: " + name + " level " + String(ln) + " is not NFC-normalized");
              }
            }
          }
        }

        // V9 dead levels must exist on the key
        if (has(key, "dead")) {
          var dead = key.dead;
          if (!Array.isArray(dead)) {
            errors.push("V9: " + name + " dead is not an array");
          } else {
            for (var d = 0; d < dead.length; d += 1) {
              var dn = dead[d];
              if (typeof dn !== "string" || !(levelsOk && has(key.levels, dn))) {
                errors.push("V9: " + name + " dead names a level the key does not have: " + String(dn));
              }
            }
          }
        }

        // V5 no overlap (iso-enter counts as two rectangles)
        if (isFiniteNumber(x) && isFiniteNumber(y) && isFiniteNumber(w) && isFiniteNumber(h) && w > 0 && h > 0) {
          var rects;
          if (key.shape === "iso-enter") {
            rects = [
              { x: x, y: y, w: w, h: h / 2 },
              { x: x + 0.25, y: y + h / 2, w: w - 0.25, h: h / 2 }
            ];
          } else {
            rects = [{ x: x, y: y, w: w, h: h }];
          }
          for (var g = 0; g < geoms.length; g += 1) {
            for (var a = 0; a < rects.length; a += 1) {
              for (var b = 0; b < geoms[g].rects.length; b += 1) {
                var p = rects[a];
                var q = geoms[g].rects[b];
                var overlapX = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
                var overlapY = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
                if (overlapX > TOL && overlapY > TOL) {
                  errors.push("V5: " + name + " overlaps " + geoms[g].name);
                }
              }
            }
          }
          geoms.push({ name: name, rects: rects });
        }
      }
    } catch (e) {
      errors.push("V2: validation could not complete");
    }

    return { ok: errors.length === 0, errors: errors };
  }

  /* ---- public API ---- */

  /**
   * Loads a registered layout, validates it and returns a deeply frozen copy.
   * @param {string} layoutId
   * @returns {Object} validated, deeply frozen layout
   * @throws {SkError} SK-KB-001 when not registered, SK-KB-002 when invalid
   */
  function loadLayout(layoutId) {
    var layout = SK.registry.getKeyboard(layoutId);
    if (layout === null) {
      throw new SK.errors.SkError("SK-KB-001", "layout not registered: " + String(layoutId));
    }
    var result = validateLayout(layout);
    if (!result.ok) {
      throw new SK.errors.SkError("SK-KB-002", result.errors[0] + " (" + result.errors.length + " error(s) total)");
    }
    return deepFreeze(clone(layout));
  }

  /**
   * Builds the character index: levels in the order base, shift, altgr;
   * within a level, keys in layout order; dead levels skipped; first entry
   * for a character wins; keys of any role take part.
   * @param {Object} layout
   * @returns {Map<string, {code: string, level: string, modifiers: string[]}>}
   */
  function buildCharIndex(layout) {
    var index = new Map();
    if (layout === null || typeof layout !== "object" || !Array.isArray(layout.keys)) {
      return index;
    }
    for (var li = 0; li < LEVEL_NAMES.length; li += 1) {
      var level = LEVEL_NAMES[li];
      var keys = layout.keys;
      for (var ki = 0; ki < keys.length; ki += 1) {
        var key = keys[ki];
        if (key === null || typeof key !== "object" || Array.isArray(key)) {
          continue;
        }
        if (!has(key, "levels") || key.levels === null || typeof key.levels !== "object" || Array.isArray(key.levels)) {
          continue;
        }
        if (!has(key.levels, level)) {
          continue;
        }
        var value = key.levels[level];
        if (typeof value !== "string" || value === "") {
          continue;
        }
        if (Array.isArray(key.dead) && key.dead.indexOf(level) !== -1) {
          continue;
        }
        var charNfc = value.normalize("NFC");
        if (index.has(charNfc)) {
          continue;
        }
        var modifiers = [];
        for (var m = 0; m < LEVEL_MODIFIERS[level].length; m += 1) {
          modifiers.push(LEVEL_MODIFIERS[level][m]);
        }
        index.set(charNfc, {
          code: has(key, "code") && typeof key.code === "string" ? key.code : "",
          level: level,
          modifiers: modifiers
        });
      }
    }
    return index;
  }

  /**
   * Finds the target that types char (NFC-normalised) directly.
   * @param {Map} index
   * @param {string} char
   * @returns {{code: string, level: string, modifiers: string[]} | null}
   */
  function findChar(index, char) {
    if (index === null || typeof index !== "object" || typeof index.get !== "function" || typeof index.has !== "function") {
      return null;
    }
    if (typeof char !== "string") {
      return null;
    }
    var charNfc = char.normalize("NFC");
    return index.has(charNfc) ? index.get(charNfc) : null;
  }

  /* ---- rendering ---- */

  function upper(text, lang) {
    try {
      if (typeof lang === "string" && /^[a-z]{2}$/i.test(lang)) {
        return text.toLocaleUpperCase(lang);
      }
      return text.toUpperCase();
    } catch (e) {
      return text.toUpperCase();
    }
  }

  function makeCap(X, Y, W, H) {
    var cap = document.createElementNS(SVG_NS, "rect");
    cap.setAttribute("class", "sk-key__cap");
    cap.setAttribute("x", X + INSET);
    cap.setAttribute("y", Y + INSET);
    cap.setAttribute("width", Math.max(W - 2 * INSET, 0));
    cap.setAttribute("height", Math.max(H - 2 * INSET, 0));
    cap.setAttribute("rx", RADIUS);
    cap.setAttribute("ry", RADIUS);
    return cap;
  }

  /** iso-enter: one path following the two V5 rectangles, notch at the lower left.
      The notch edges get the same 2-unit inset as every other edge (§7). */
  function makeEnterCap(X, Y, W, H) {
    var cap = document.createElementNS(SVG_NS, "path");
    cap.setAttribute("class", "sk-key__cap");
    var x0 = X + INSET;
    var y0 = Y + INSET;
    var x1 = X + W - INSET;
    var y1 = Y + H - INSET;
    var notchY = Y + H / 2 - INSET;
    var notchX = X + 0.25 * KEY_UNIT + INSET;
    var d =
      "M " + (x0 + RADIUS) + " " + y0 +
      " L " + (x1 - RADIUS) + " " + y0 +
      " Q " + x1 + " " + y0 + " " + x1 + " " + (y0 + RADIUS) +
      " L " + x1 + " " + (y1 - RADIUS) +
      " Q " + x1 + " " + y1 + " " + (x1 - RADIUS) + " " + y1 +
      " L " + notchX + " " + y1 +
      " L " + notchX + " " + notchY +
      " L " + x0 + " " + notchY +
      " L " + x0 + " " + (y0 + RADIUS) +
      " Q " + x0 + " " + y0 + " " + (x0 + RADIUS) + " " + y0 +
      " Z";
    cap.setAttribute("d", d);
    return cap;
  }

  function makeHomingBar(X, Y, W, H) {
    var bar = document.createElementNS(SVG_NS, "rect");
    bar.setAttribute("class", "sk-key__homing");
    var bw = 14;
    var bh = 3;
    bar.setAttribute("x", X + W / 2 - bw / 2);
    bar.setAttribute("y", Y + H - INSET - 4 - bh);
    bar.setAttribute("width", bw);
    bar.setAttribute("height", bh);
    bar.setAttribute("rx", bh / 2);
    bar.setAttribute("ry", bh / 2);
    return bar;
  }

  function legendPosition(mod, X, Y, W, H) {
    if (mod === "main") {
      return { x: X + W / 2, y: Y + H / 2 };
    }
    if (mod === "shift") {
      return { x: X + INSET + 5, y: Y + INSET + 12 };
    }
    if (mod === "altgr") {
      return { x: X + W - INSET - 5, y: Y + H - INSET - 5 };
    }
    return { x: X + INSET + 5, y: Y + H - INSET - 5 };
  }

  function addLegend(parent, text, mod, word, X, Y, W, H) {
    var pos = legendPosition(mod, X, Y, W, H);
    var el = document.createElementNS(SVG_NS, "text");
    var cls = "sk-key__label sk-key__label--" + mod;
    if (word) {
      cls += " sk-key__label--word";
    }
    el.setAttribute("class", cls);
    el.setAttribute("x", pos.x);
    el.setAttribute("y", pos.y);
    el.textContent = text;
    parent.appendChild(el);
  }

  /** First matching rule applies (§9.3). */
  function keyLegends(key, lang) {
    var out = [];
    if (has(key, "label") && typeof key.label === "string" && key.label.length > 0) {
      out.push({ text: key.label, mod: "main", word: true });
      return out;
    }
    var levels = has(key, "levels") && key.levels !== null && typeof key.levels === "object" && !Array.isArray(key.levels) ? key.levels : null;
    var base = levels !== null && has(levels, "base") && typeof levels.base === "string" ? levels.base : null;
    if (base === null || /^\s*$/.test(base)) {
      return out;
    }
    var shift = levels !== null && has(levels, "shift") && typeof levels.shift === "string" ? levels.shift : null;
    if (shift !== null && shift !== base && shift === upper(base, lang)) {
      out.push({ text: shift, mod: "main", word: false });
    } else {
      if (shift !== null) {
        out.push({ text: shift, mod: "shift", word: false });
      }
      out.push({ text: base, mod: "base", word: false });
    }
    var altgr = levels !== null && has(levels, "altgr") && typeof levels.altgr === "string" && levels.altgr.length > 0 ? levels.altgr : null;
    if (altgr !== null) {
      out.push({ text: altgr, mod: "altgr", word: false });
    }
    return out;
  }

  /**
   * Renders the layout into host, replacing host content.
   * @param {Object} layout
   * @param {Element} host
   * @returns {SVGSVGElement}
   */
  function renderKeyboard(layout, host) {
    if (host === null || host === undefined || typeof host.appendChild !== "function") {
      throw new Error("renderKeyboard: host is not an element");
    }
    if (
      layout === null || typeof layout !== "object" ||
      layout.grid === null || typeof layout.grid !== "object" ||
      !isFiniteNumber(layout.grid.cols) || !isFiniteNumber(layout.grid.rows) ||
      !Array.isArray(layout.keys)
    ) {
      throw new Error("renderKeyboard: layout has no grid or keys");
    }

    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "sk-keyboard__svg");
    svg.setAttribute("viewBox", "0 0 " + (layout.grid.cols * KEY_UNIT) + " " + (layout.grid.rows * KEY_UNIT));
    svg.setAttribute("aria-hidden", "true");

    var lang = typeof layout.lang === "string" ? layout.lang : undefined;
    for (var i = 0; i < layout.keys.length; i += 1) {
      var key = layout.keys[i];
      if (key === null || typeof key !== "object" || Array.isArray(key)) {
        continue;
      }

      var g = document.createElementNS(SVG_NS, "g");
      var cls = ["sk-key"];
      if (key.role === "char" || key.role === "modifier" || key.role === "control") {
        cls.push("sk-key--" + key.role);
      }
      if (key.homing === true) {
        cls.push("sk-key--homing");
      }
      g.setAttribute("class", cls.join(" "));
      if (typeof key.code === "string") {
        g.setAttribute("data-code", key.code);
      }
      if (typeof key.finger === "string") {
        g.setAttribute("data-finger", key.finger);
      }

      var X = num(key.x) * KEY_UNIT;
      var Y = num(key.y) * KEY_UNIT;
      var W = num(key.w) * KEY_UNIT;
      var H = num(key.h) * KEY_UNIT;

      g.appendChild(key.shape === "iso-enter" ? makeEnterCap(X, Y, W, H) : makeCap(X, Y, W, H));
      if (key.homing === true) {
        g.appendChild(makeHomingBar(X, Y, W, H));
      }

      var legends = keyLegends(key, lang);
      for (var li = 0; li < legends.length; li += 1) {
        var legend = legends[li];
        addLegend(g, legend.text, legend.mod, legend.word, X, Y, W, H);
      }

      svg.appendChild(g);
    }

    while (host.firstChild !== null) {
      host.removeChild(host.firstChild);
    }
    host.appendChild(svg);
    return svg;
  }

  /**
   * @param {Element} host
   * @param {string} code
   * @returns {SVGGElement | null}
   */
  function getKeyElement(host, code) {
    if (host === null || host === undefined || typeof host.querySelector !== "function") {
      return null;
    }
    if (typeof code !== "string" || code === "") {
      return null;
    }
    var escaped = code.replace(/["\\]/g, function (ch) {
      return "\\" + ch;
    });
    var el = host.querySelector('.sk-key[data-code="' + escaped + '"]');
    return el !== null ? el : null;
  }

  /* ---- init and select wiring ---- */

  function bindChange(select) {
    for (var i = 0; i < boundSelects.length; i += 1) {
      if (boundSelects[i].select === select) {
        return;
      }
    }
    var handler = function () {
      onLayoutChange(select);
    };
    select.addEventListener("change", handler);
    boundSelects.push({ select: select, handler: handler });
  }

  function fillSelect(select, wantedId) {
    select.length = 0;
    var layouts = SK.registry.keyboards();
    for (var i = 0; i < layouts.length; i += 1) {
      var layout = layouts[i];
      if (layout === null || typeof layout !== "object") {
        continue;
      }
      var opt = document.createElement("option");
      opt.value = typeof layout.id === "string" ? layout.id : "";
      opt.textContent = typeof layout.name === "string" && layout.name !== "" ? layout.name : opt.value;
      select.appendChild(opt);
    }
    if (typeof wantedId === "string" && wantedId !== "") {
      select.value = wantedId;
    }
  }

  function fillSizeSelect(sizeSelect, wantedPercent) {
    sizeSelect.length = 0;
    for (var i = 0; i < SIZES.length; i += 1) {
      var opt = document.createElement("option");
      opt.value = String(SIZES[i]);
      opt.textContent = SIZES[i] + " %";
      sizeSelect.appendChild(opt);
    }
    if (isScalePercent(wantedPercent)) {
      sizeSelect.value = String(wantedPercent);
    }
  }

  function applyScale(host, percent) {
    if (host === null || host === undefined || typeof host.style === "undefined" || typeof host.style.setProperty !== "function") {
      return;
    }
    host.style.setProperty("--sk-keyboard-scale", String(percent / 100));
  }

  function onSizeChange(sizeSelect) {
    var percent = parseInt(sizeSelect.value, 10);
    if (!isScalePercent(percent)) {
      return;
    }
    currentScalePercent = percent;
    applyScale(hostRef, percent);
    SK.storage.writeState(STORAGE_KEY, { layoutId: persistedLayoutId, scalePercent: percent });
  }

  function bindSizeChange(sizeSelect) {
    for (var i = 0; i < boundSizeSelects.length; i += 1) {
      if (boundSizeSelects[i].select === sizeSelect) {
        return;
      }
    }
    var handler = function () {
      onSizeChange(sizeSelect);
    };
    sizeSelect.addEventListener("change", handler);
    boundSizeSelects.push({ select: sizeSelect, handler: handler });
  }

  function onLayoutChange(select) {
    var id = typeof select.value === "string" ? select.value : "";
    var prevId = currentLayoutId;

    var layout;
    try {
      layout = loadLayout(id);
    } catch (err) {
      SK.errors.reportError(err);
      if (prevId !== null) {
        select.value = prevId;
      }
      return;
    }

    try {
      if (hostRef !== null) {
        renderKeyboard(layout, hostRef);
      }
    } catch (err) {
      SK.errors.reportError(err);
      return;
    }

    SK.storage.writeState(STORAGE_KEY, { layoutId: id, scalePercent: currentScalePercent });
    persistedLayoutId = id;
    currentLayoutId = id;
    document.dispatchEvent(new CustomEvent("sk:layoutchange", { detail: { layoutId: id } }));
  }

  /**
   * Reads superkeyboard.v1.keyboard, fills the selects, loads and renders
   * the layout and wires the change handlers.
   * @param {{host: Element, select: HTMLSelectElement, sizeSelect?: HTMLSelectElement}} options
   * @returns {{layout: Object | null, charIndex: Map | null}}
   */
  function init(options) {
    var opts = options !== null && typeof options === "object" ? options : {};
    hostRef = has(opts, "host") ? opts.host : null;
    selectRef = has(opts, "select") ? opts.select : null;
    var sizeSelect = has(opts, "sizeSelect") && opts.sizeSelect !== null ? opts.sizeSelect : null;

    var state = SK.storage.readState(STORAGE_KEY, {
      layoutId: { default: DEFAULT_LAYOUT_ID, isValid: isRegisteredLayoutId },
      scalePercent: { default: DEFAULT_SCALE_PERCENT, isValid: isScalePercent }
    });
    var layoutId = state.layoutId;
    currentScalePercent = state.scalePercent;
    persistedLayoutId = layoutId;

    if (selectRef !== null && typeof selectRef.length === "number" && typeof selectRef.appendChild === "function") {
      fillSelect(selectRef, layoutId);
    }
    if (sizeSelect !== null && typeof sizeSelect.length === "number" && typeof sizeSelect.appendChild === "function") {
      fillSizeSelect(sizeSelect, currentScalePercent);
    }
    applyScale(hostRef, currentScalePercent);

    var layout = null;
    var charIndex = null;
    try {
      layout = loadLayout(layoutId);
      charIndex = buildCharIndex(layout);
      if (hostRef !== null) {
        renderKeyboard(layout, hostRef);
      }
    } catch (err) {
      SK.errors.reportError(err);
      layout = null;
      charIndex = null;
    }

    currentLayoutId = layout !== null ? layoutId : null;

    if (selectRef !== null && typeof selectRef.addEventListener === "function") {
      bindChange(selectRef);
    }
    if (sizeSelect !== null && typeof sizeSelect.addEventListener === "function") {
      bindSizeChange(sizeSelect);
    }

    return { layout: layout, charIndex: charIndex };
  }

  SK.keyboardMapper = {
    loadLayout: loadLayout,
    validateLayout: validateLayout,
    buildCharIndex: buildCharIndex,
    findChar: findChar,
    renderKeyboard: renderKeyboard,
    getKeyElement: getKeyElement,
    init: init
  };
})(window.SK = window.SK || {});
