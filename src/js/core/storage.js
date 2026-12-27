(function (SK) {
  "use strict";

  /** In-memory fallback, used while localStorage is not available. */
  var memory = Object.create(null);
  /** SK-LS-001 is reported once per page load. */
  var reportedLS001 = false;

  function reportLS001() {
    if (reportedLS001) {
      return;
    }
    reportedLS001 = true;
    SK.errors.reportError(new SK.errors.SkError("SK-LS-001", "localStorage is not available"));
  }

  function reportLS002(detail) {
    SK.errors.reportError(new SK.errors.SkError("SK-LS-002", detail));
  }

  function fieldSpec(fields, name) {
    var spec = fields[name];
    return spec !== null && typeof spec === "object" ? spec : null;
  }

  function isFieldValid(spec, value) {
    if (spec === null || typeof spec.isValid !== "function") {
      return true;
    }
    try {
      return spec.isValid(value) === true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Reads a stored state object. Neither function throws.
   * Key missing: defaults, no report. Unreadable JSON, wrong schemaVersion:
   * all defaults, one SK-LS-002. Missing field: its default, no report.
   * Present but invalid field: its default, one SK-LS-002 whose detail
   * names every such field. localStorage throws: in-memory fallback,
   * SK-LS-001 once per page load.
   * @param {string} key
   * @param {Object<string,{default:*, isValid:(v:*)=>boolean}>} fields
   * @returns {Object} object with every field set
   */
  function readState(key, fields) {
    var result = {};
    if (fields === null || typeof fields !== "object") {
      return result;
    }

    var name, spec, stored, fromMemory = false;
    try {
      stored = window.localStorage.getItem(key);
    } catch (e) {
      fromMemory = true;
      reportLS001();
      stored = Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
    }

    for (name in fields) {
      if (!Object.prototype.hasOwnProperty.call(fields, name)) {
        continue;
      }
      spec = fieldSpec(fields, name);
      result[name] = spec !== null && "default" in spec ? spec.default : undefined;
    }

    if (stored === null || stored === undefined) {
      return result;
    }

    var parsed;
    try {
      parsed = JSON.parse(stored);
    } catch (e) {
      reportLS002("unreadable JSON");
      return result;
    }

    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      reportLS002("stored value is not an object");
      return result;
    }

    if (parsed.schemaVersion !== 1) {
      reportLS002("schemaVersion is not 1");
      return result;
    }

    var bad = [];
    for (name in fields) {
      if (!Object.prototype.hasOwnProperty.call(fields, name)) {
        continue;
      }
      spec = fieldSpec(fields, name);
      if (!Object.prototype.hasOwnProperty.call(parsed, name)) {
        continue;
      }
      if (!isFieldValid(spec, parsed[name])) {
        bad.push(name);
      } else {
        result[name] = parsed[name];
      }
    }

    if (bad.length > 0) {
      reportLS002("invalid fields: " + bad.join(", "));
    }

    return result;
  }

  /**
   * Writes the whole state object, adding schemaVersion: 1.
   * @param {string} key
   * @param {Object} state
   * @returns {boolean} true when stored, false on failure
   */
  function writeState(key, state) {
    var base = state !== null && typeof state === "object" ? state : {};
    var payload = {};
    for (var name in base) {
      if (Object.prototype.hasOwnProperty.call(base, name)) {
        payload[name] = base[name];
      }
    }
    payload.schemaVersion = 1;

    var json;
    try {
      json = JSON.stringify(payload);
    } catch (e) {
      reportLS001();
      return false;
    }
    if (typeof json !== "string") {
      reportLS001();
      return false;
    }

    try {
      window.localStorage.setItem(key, json);
      return true;
    } catch (e) {
      memory[key] = json;
      reportLS001();
      return false;
    }
  }

  SK.storage = {
    readState: readState,
    writeState: writeState
  };
})(window.SK = window.SK || {});
