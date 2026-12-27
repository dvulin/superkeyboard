(function (SK) {
  "use strict";

  /* ---- helpers ---- */

  function isSession(s) {
    return s !== null && typeof s === "object" && Array.isArray(s.chars);
  }

  /** Space as ␣, line feed as ↵, everything else unchanged. */
  function displayTyped(ch) {
    if (ch === " ") {
      return "␣";
    }
    if (ch === "\n") {
      return "↵";
    }
    return String(ch);
  }

  function cells(host) {
    if (host === null || typeof host !== "object" || typeof host.querySelectorAll !== "function") {
      return [];
    }
    return host.querySelectorAll(".sk-cell");
  }

  /* ---- public API ---- */

  /**
   * Replaces the content of `host` with one `<span class="sk-cell">` per
   * entry of `session.chars`, in order. The line feed is shown as ↵
   * followed by a line feed. Indices below `typed.length` are
   * sk-cell--correct or sk-cell--wrong (with data-typed); the index equal
   * to `typed.length` (while not done) is sk-cell--current, and also
   * sk-cell--rejected with data-typed when `rejected` is not null.
   * `host` gets role="img" and an aria-label with the whole text.
   * @param {Object} session frozen Session (SK.inputValidator)
   * @param {Element} host
   */
  function render(session, host) {
    if (host === null || typeof host !== "object") {
      return;
    }
    var chars = isSession(session) ? session.chars : [];
    var typed = isSession(session) && Array.isArray(session.typed) ? session.typed : [];
    var rejected = isSession(session) && session.rejected !== null && session.rejected !== undefined ? session.rejected : null;
    var done = isSession(session) ? session.done === true : false;

    host.textContent = "";
    host.setAttribute("role", "img");
    host.setAttribute("aria-label", chars.join(""));

    for (var i = 0; i < chars.length; i += 1) {
      var ch = chars[i];
      var cell = document.createElement("span");
      cell.className = "sk-cell";
      cell.textContent = ch === "\n" ? "↵\n" : ch;

      if (i < typed.length) {
        if (typed[i] === ch) {
          cell.classList.add("sk-cell--correct");
        } else {
          cell.classList.add("sk-cell--wrong");
          cell.setAttribute("data-typed", displayTyped(typed[i]));
        }
      } else if (i === typed.length && !done) {
        cell.classList.add("sk-cell--current");
        if (rejected !== null) {
          cell.classList.add("sk-cell--rejected");
          cell.setAttribute("data-typed", displayTyped(rejected));
        }
      }

      host.appendChild(cell);
    }
  }

  /**
   * Scrolls `scroller` (only `scroller.scrollTop`, at once) so that the
   * current cell is fully inside the middle half of the visible height:
   * if it is not, it is centred, clamped to the scroll range. Without a
   * current cell it does nothing.
   * @param {Element} host the text host passed to render
   * @param {Element} scroller
   */
  function follow(host, scroller) {
    if (host === null || typeof host !== "object" || scroller === null || typeof scroller !== "object") {
      return;
    }
    var current = cells(host);
    var cell = null;
    for (var i = 0; i < current.length; i += 1) {
      var cls = current[i].classList;
      if (cls !== undefined && typeof cls.contains === "function" && cls.contains("sk-cell--current")) {
        cell = current[i];
      }
    }
    if (cell === null || typeof cell.getBoundingClientRect !== "function" || typeof scroller.getBoundingClientRect !== "function") {
      return;
    }

    var height = scroller.clientHeight;
    if (!(height > 0)) {
      return;
    }

    var scrollerTop = scroller.getBoundingClientRect().top;
    var cellRect = cell.getBoundingClientRect();
    var top = cellRect.top - scrollerTop;
    var bottom = top + cellRect.height;

    // Already fully inside the middle half: nothing to do.
    if (top >= height / 4 && bottom <= (3 * height) / 4) {
      return;
    }

    var target = (scroller.scrollTop || 0) + (top - height / 2);
    var max = scroller.scrollHeight - height;
    if (target < 0) {
      target = 0;
    }
    if (target > max) {
      target = max;
    }
    scroller.scrollTop = target;
  }

  SK.textView = {
    render: render,
    follow: follow
  };
})(window.SK = window.SK || {});
