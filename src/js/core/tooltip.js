(function (SK) {
  "use strict";

  /** Delay before a tooltip appears, in ms. */
  var DELAY = 400;

  var root = null;
  var tip = null;
  /** The anchor under the pointer (or of the focused element); null when there is none. */
  var current = null;
  /** True while a pointer button is down. */
  var pressed = false;
  /** The pending show, or null. */
  var timer = null;

  /* ---- helpers ---- */

  function isUsable(x) {
    return x !== null && x !== undefined && typeof x === "object" && typeof x.addEventListener === "function";
  }

  /**
   * The closest element with a non-empty data-tip, starting at `start`
   * and staying inside `root`; null when there is none.
   * @param {Element} start
   * @returns {Element|null}
   */
  function findAnchor(start) {
    var el = start;
    while (el !== null && el !== undefined) {
      if (typeof el.getAttribute === "function" && el.getAttribute("data-tip")) {
        return el;
      }
      if (el === root) {
        return null;
      }
      el = el.parentElement;
    }
    return null;
  }

  /** Hide: set hidden and cancel a show that still waits. */
  function hide() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    tip.hidden = true;
  }

  /** Schedule the show of `anchor` after DELAY ms. */
  function scheduleShow(anchor) {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    timer = setTimeout(function () {
      timer = null;
      show(anchor);
    }, DELAY);
  }

  /** Show: text from the anchor, unhide, then position with place. */
  function show(anchor) {
    if (typeof anchor.getBoundingClientRect !== "function" || typeof tip.getBoundingClientRect !== "function") {
      return;
    }
    tip.textContent = anchor.getAttribute("data-tip");
    tip.hidden = false;
    var anchorRect = anchor.getBoundingClientRect();
    var tipRect = tip.getBoundingClientRect();
    var pos = place(
      { left: anchorRect.left, top: anchorRect.top, width: anchorRect.width, height: anchorRect.height },
      { width: tipRect.width, height: tipRect.height },
      { width: window.innerWidth, height: window.innerHeight }
    );
    tip.style.left = pos.left + "px";
    tip.style.top = pos.top + "px";
  }

  /* ---- public API ---- */

  /**
   * Position of a tooltip, in px relative to the window: centred on the
   * anchor, limited to 8..view.width - tip.width - 8 (8 when the tip is
   * too wide for that range); above the anchor with a 6 px gap, or below
   * it when there is less than 4 px above.
   * @param {Object} anchor {left, top, width, height} relative to the window
   * @param {Object} tip {width, height}
   * @param {Object} view {width, height}
   * @returns {{left: number, top: number}}
   */
  function place(anchor, tip, view) {
    var left = anchor.left + anchor.width / 2 - tip.width / 2;
    var maxLeft = view.width - tip.width - 8;
    if (maxLeft < 8) {
      left = 8;
    } else {
      left = Math.min(Math.max(left, 8), maxLeft);
    }
    var top = anchor.top - tip.height - 6;
    if (top < 4) {
      top = anchor.top + anchor.height + 6;
    }
    return { left: left, top: top };
  }

  /* ---- event handlers ---- */

  function onPointerOver(event) {
    if (event.pointerType === "touch") {
      return;
    }
    var anchor = findAnchor(event.target);
    if (anchor === current) {
      return;
    }
    current = anchor;
    hide();
    if (anchor !== null) {
      scheduleShow(anchor);
    }
  }

  function onPointerOut(event) {
    if (event.relatedTarget === null) {
      current = null;
      hide();
    }
  }

  function onPointerDown() {
    pressed = true;
    hide();
  }

  function clearPressed() {
    pressed = false;
  }

  function onFocusIn(event) {
    if (pressed) {
      return;
    }
    var el = event.target;
    if (el === null || el === undefined || typeof el.matches !== "function") {
      return;
    }
    var visible = false;
    try {
      visible = el.matches(":focus-visible");
    } catch (ignored) {
      return;
    }
    if (!visible) {
      return;
    }
    var anchor = findAnchor(el);
    current = anchor;
    hide();
    if (anchor !== null) {
      scheduleShow(anchor);
    }
  }

  /**
   * Wires the tooltip events of `root` (the element that contains all
   * anchors) to `tip`. A missing root or tip does nothing and does not
   * throw.
   * @param {Object} options {root: Element, tip: Element}
   */
  function init(options) {
    var givenRoot = options !== null && typeof options === "object" ? options.root : null;
    var givenTip = options !== null && typeof options === "object" ? options.tip : null;
    if (!isUsable(givenRoot) || !isUsable(givenTip)) {
      return;
    }
    root = givenRoot;
    tip = givenTip;
    current = null;
    pressed = false;

    root.addEventListener("pointerover", onPointerOver);
    root.addEventListener("pointerout", onPointerOut);
    root.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", hide);
    window.addEventListener("pointerup", clearPressed);
    window.addEventListener("pointercancel", clearPressed);
    window.addEventListener("scroll", hide, true);
    document.addEventListener("sk:typingchange", hide);
  }

  SK.tooltip = {
    place: place,
    init: init
  };
})(window.SK = window.SK || {});
