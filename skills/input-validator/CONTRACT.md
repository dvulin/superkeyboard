# input-validator: contract (v0.2)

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

## 5. Module contract: `input-validator`

### 5.1 `SK.inputValidator`

```js
createSession(text, typingMode)              // -> Session
applyChar(session, char)                     // -> Session
applyBackspace(session)                      // -> Session
readKey(event)                               // -> {type: "char", char} | {type: "backspace"} | {type: "ignore"} | null
init({panel, modeSelect, restart, text})     // -> {getSession(), setText(text)}
```

`Session` (frozen, arrays frozen too):

| Field | Type | Meaning |
|---|---|---|
| `chars` | string[] | the text, NFC-normalised, one code point per entry |
| `typingMode` | string | `strict` or `free`; `createSession` treats anything else as `strict` |
| `typed` | string[] | characters entered so far; `typed.length` is the position |
| `rejected` | string \| null | `strict` only: the wrong character last pressed at this position |
| `errors` | integer | see below |
| `done` | boolean | the text is finished; an empty text is finished at once |

### 5.2 Rules

`applyChar` first normalises `char` to NFC. If `done`, it returns the same session object.

| | `strict` | `free` |
|---|---|---|
| right character | append to `typed`, `rejected = null` | append to `typed` |
| wrong character | position stays, `rejected = char`, `errors + 1` | append to `typed` |
| `errors` | number of wrong key presses; never goes down | number of positions where `typed[i] !== chars[i]`; a corrected error disappears |
| `done` | when `typed.length === chars.length` | when `typed.length === chars.length` and `errors === 0` |

`free`, all characters typed but `errors > 0`: `applyChar(session, "\n")` sets `done = true`; every other character returns the same session object.

`applyBackspace`: in `strict`, when `done`, or at position 0 it returns the same session object. In `free` it removes the last entry of `typed` and recomputes `errors`.

### 5.3 `readKey(event)`

First matching rule applies:

1. `event.isComposing`, or `key` is `Dead`, `Process` or `Unidentified` → `null`.
2. `ctrlKey`, `metaKey` or `altKey` is set and `event.getModifierState("AltGraph")` is false → `null`. Browser shortcuts keep working. On Windows AltGr also sets `ctrlKey` and `altKey`, so the `AltGraph` test is required.
3. `key` is `Backspace` → `{type: "backspace"}`, also when `event.repeat` is true.
4. `key` is `Enter` → character `\n`. `key` is exactly one code point → that character, NFC. If `event.repeat` is true → `{type: "ignore"}`, otherwise `{type: "char", char}`.
5. Anything else (Tab, Shift, arrows, F5, …) → `null`.

### 5.4 Behaviour and event

- `init` reads `superkeyboard.v1.typing`, sets `modeSelect.value`, creates the session, dispatches `sk:typingchange`, and focuses `panel` with `preventScroll: true`.
- `sk:typingchange` on `document`, `detail: {session, key}`. `key` is `{code: event.code, correct: boolean}` when a character key caused the change, otherwise `null`. In `strict`, `correct` means `rejected === null` afterwards; in `free`, that the character just appended equals the expected one. When Enter finishes the text (§5.2), `key` is `null`.
- `keydown` on `panel`: `readKey`; `null` → do nothing. Otherwise call `preventDefault()`, then apply it. Dispatch only if the session object changed.
- `change` on `modeSelect`: persist, start a new session with the same text, dispatch with `key: null`, focus `panel`.
- `click` on `restart`: start a new session, dispatch with `key: null`, focus `panel`.
- `setText(text)`: start a new session with the new text, dispatch with `key: null`. No focus change.

## 8. `localStorage` contract

| Key | Owner | Value (JSON) | Default |
|---|---|---|---|
| `superkeyboard.v1.typing` (new) | `input-validator` | `{"schemaVersion":1,"typingMode":string}`; `strict` or `free` | `strict` |
| `superkeyboard.v1.textlength` (new) | `scoring-storage` | `{"schemaVersion":1,"length":integer}`; 20–2000 | `100` |
| `superkeyboard.v1.texts` (new) | `scoring-storage` | `{"schemaVersion":1,"texts":[{"name":string,"text":string}]}` | `[]` |
| `superkeyboard.v1.keyboard` (extended) | `keyboard-mapper` | `{"schemaVersion":1,"layoutId":string,"scalePercent":integer}`; `scalePercent` is new: 50, 75, 100 or 125 | `hr-qwertz-iso`, `75` |

- Read with `SK.storage.readState`, write the whole object with `SK.storage.writeState`, only after a change by the user.
- `superkeyboard.v1.ui` does not change.

**Changed rule in `SK.storage.readState`** (`core/storage.js`): a field that is missing in an otherwise valid stored object gets its default **without** an error, because older versions did not have it. A field that is present but invalid still gets its default and is named in one `SK-LS-002`. Everything else in that file stays as it is.

## 10. `SK.textView` (`core/text-view.js`)

```js
render(session, host)   // replaces the content of host
follow(host, scroller)  // scrolls scroller so that the current cell is visible
```

- One `<span class="sk-cell">` per entry of `session.chars`, in order, with the character as `textContent`. The line feed is shown as `↵` followed by a line feed.
- Index below `typed.length`: `sk-cell--correct` if `typed[i] === chars[i]`, otherwise `sk-cell--wrong` and `data-typed` with the typed character.
- Index equal to `typed.length` and not `done`: `sk-cell--current`; if `rejected` is not `null`, also `sk-cell--rejected` and `data-typed` with the rejected character.
- In `data-typed` a space is shown as `␣` and a line feed as `↵`.
- `host` gets `role="img"` and `aria-label` with the whole text, so that screen readers do not read single letters.
- `follow` changes only `scroller.scrollTop`, at once. If the cell `sk-cell--current` is not fully inside the middle half of the visible height of `scroller`, scroll so that it is centred, as far as the scroll range allows. Without a current cell it does nothing.
