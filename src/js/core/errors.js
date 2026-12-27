(function (SK) {
  "use strict";

  /**
   * Error with a stable code and a short technical cause.
   * @param {string} code
   * @param {*} detail
   */
  class SkError extends Error {
    constructor(code, detail) {
      super(detail === null || detail === undefined ? "" : String(detail));
      this.name = "SkError";
      this.code = code;
      this.detail = detail;
    }
  }

  /** Dispatches sk:error on document with detail {code, detail}. */
  function reportError(err) {
    var code = err === null || err === undefined ? undefined : err.code;
    var detail = err === null || err === undefined ? undefined : err.detail;
    var event = new CustomEvent("sk:error", { detail: { code: code, detail: detail } });
    document.dispatchEvent(event);
  }

  SK.errors = {
    SkError: SkError,
    reportError: reportError
  };
})(window.SK = window.SK || {});
