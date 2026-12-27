# lookahead-engine: contract (v0.2)

Extracted from the task spec by tools/pipeline.py.

## 3. Architecture

These rules hold for all code:

- The game runs by opening `src/index.html` through `file://`. Classic scripts with `<script defer>`; no ES modules, no `fetch()`, no service worker.
- One global, `SK`. Each JS file is a strict-mode IIFE that adds exactly one property. New in this task: `SK.textView`, `SK.inputValidator`, `SK.lookaheadEngine`, `SK.scoringStorage`. `app.js` adds none.

```js
(function (SK) {
  "use strict";
  // ...
})(window.SK = window.SK || {});
```

- Modules never use each other and never look up elements by ID. They may use `SK.storage`, `SK.registry` and `SK.errors`. `app.js` passes elements in and connects everything through DOM events on `document`.
- A page on `file://` cannot read files by itself. Own texts come only through a file input that the player uses.
- Session functions (§5.2) are pure: they return a new frozen object and never change their input.
- Only `input-validator` listens to keyboard events.
- Create DOM nodes with `createElement` and `textContent`. No `innerHTML`.

Existing APIs that `app.js` uses:

```js
SK.i18nThemes.init({root, controls})             // unchanged
SK.i18nThemes.t(key)                             // -> string
SK.keyboardMapper.init({host, select, sizeSelect})  // -> {layout, charIndex}; both null if loading failed; sizeSelect is new (§9.2)
SK.keyboardMapper.loadLayout(id)                 // -> layout; throws SkError
SK.keyboardMapper.buildCharIndex(layout)         // -> Map<char, {code, level, modifiers}>; modifiers: [] | ["Shift"] | ["AltGr"]
SK.storage.readState(key, fields)                // fields: {name: {default, isValid}} -> object with every field set
SK.storage.writeState(key, state)                // adds schemaVersion: 1 -> boolean
SK.errors.reportError(err)
```

Existing events on `document`: `sk:languagechange` `{lang}`, `sk:uichange`, `sk:layoutchange` `{layoutId}`, `sk:error`. After `sk:layoutchange` the keyboard SVG is a new one, without any marks.

## 7. CSS changes

New custom properties in `themes.css`. No colour literals in any other file.

| Property | `light` | `dark` |
|---|---|---|
| `--sk-next` | `#0b63ce` | `#5fa6f5` |
| `--sk-next-fg` | `#ffffff` | `#14171a` |
| `--sk-wrong-bg` | `#f8d0cc` | `#5c1f1b` |
| `--sk-wrong-fg` | `#8c1d18` | `#ffdad6` |

On `:root`, same for both themes: `--sk-next-1: 100%`, `--sk-next-2: 50%`, `--sk-next-3: 25%`.

Marks on keys and characters change at once: no transitions and no animations.

**Keyboard** (`keyboard.css`)

| Selector | Rule |
|---|---|
| `.sk-key--next-N .sk-key__cap`, N = 1, 2, 3 | `fill: color-mix(in srgb, var(--sk-next) var(--sk-next-N), var(--sk-key-bg))`; must win over the fill of modifier and control keys |
| `.sk-key--next-1` legends and homing bar | `fill: var(--sk-next-fg)` |
| `.sk-key--error .sk-key__cap` | `fill: var(--sk-wrong-bg)`, `stroke: var(--sk-error)`, `stroke-width: 3`; must win over `--next-N` |
| `.sk-key--error` legends and homing bar | `fill: var(--sk-wrong-fg)` |
| `.sk-key__label--altgr` | `font-size: 14px` (was 11px) |

**Enter key** (`keyboard-mapper.js`, only the path of `iso-enter`): the notch gets the same 2-unit inset as every other edge. For a key at `(X, Y)` with size `(W, H)` in SVG units, the upper part ends at `Y + H/2 − 2` and the lower part starts at `X + 15 + 2`.

**Text** (`base.css`)

| Selector | Rule |
|---|---|
| `#sk-text-display` | `line-height` at least 1.9, room for the small characters above; `white-space: pre-wrap` |
| `.sk-cell` | `position: relative`; stays `display: inline`, so that lines break only between words |
| `.sk-cell--correct` | `color: var(--sk-muted)` |
| `.sk-cell--current` | clearly visible cursor in `--sk-accent` that does not move the text |
| `.sk-cell--wrong`, `.sk-cell--rejected` | `background: var(--sk-wrong-bg)`, `color: var(--sk-wrong-fg)` |
| `.sk-cell[data-typed]::before` | `content: attr(data-typed)`, absolutely positioned centred above the character, about 0.6em, `color: var(--sk-error)`; does not move the text |

## 9. Module contracts: `lookahead-engine`, `keyboard-mapper`

### 9.1 Lookahead

`SK.lookaheadEngine`:

```js
compute(chars, position, charIndex, count = 3)   // -> Target[]; pure; fewer than count at the end of the text
apply(host, targets)                             // marks the keys inside host; [] removes all marks
markKey(host, code)                              // marks one wrongly pressed key; null removes the mark
```

- `Target`: `{rank: 1..count, char: string, code: string | null, modifiers: string[]}`, in rank order, for `chars[position]`, `chars[position + 1]`, … `code` is `null` and `modifiers` empty if `charIndex` does not have the character.
- `apply` first removes every `sk-key--next-1`, `--next-2`, `--next-3` inside `host`, then adds `sk-key--next-<rank>` to the element `.sk-key[data-code="<code>"]`.
- A key gets at most one of these classes: the lowest rank wins, e.g. for `ss`.
- Modifier keys are marked only for rank 1, also with `sk-key--next-1`. `Shift`: the hand that does not press the key, so `ShiftRight` if the `data-finger` of the key starts with `L`, otherwise `ShiftLeft`. `AltGr`: `AltRight`.
- `markKey` first removes `sk-key--error` everywhere inside `host`, then adds it to the key with this `code`.
- Codes without an element in `host` are skipped without an error.

### 9.2 `keyboard-mapper`: keyboard size

`SK.keyboardMapper.init({host, select, sizeSelect})`; `sizeSelect` may be missing, then only the stored or default size is applied.

- Fill `sizeSelect` with the options `50`, `75`, `100`, `125`, text `50 %` and so on; select the stored value.
- Apply a size with `host.style.setProperty("--sk-keyboard-scale", "0.75")` (percent / 100), at `init` and on `change` of `sizeSelect`.
- Every user change, of layout or size, persists both `layoutId` and `scalePercent`.
