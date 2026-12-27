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
            fontSize: byId("sk-font-size")
          }
        });
      } catch (err) {
        reportSafe(err);
      }
    }

    // 3. keyboard-mapper init; report and continue when it throws.
    if (SK.keyboardMapper !== null && typeof SK.keyboardMapper.init === "function") {
      try {
        SK.keyboardMapper.init({
          host: byId("sk-keyboard"),
          select: byId("sk-select-keyboard")
        });
      } catch (err) {
        reportSafe(err);
      }
    }

    // 4. Render the error list once more, then mark the app as ready.
    renderStatus();
    document.documentElement.setAttribute("data-sk-ready", "true");
  }

  boot();
})(window.SK = window.SK || {});
