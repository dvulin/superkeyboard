# scoring-storage: contract (v0.2)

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

## 12. Module contract: `scoring-storage` (text library)

Only the text library in this task; scoring follows later in the same module. `Text` is `{name: string, text: string}`.

### 12.1 `SK.scoringStorage`

```js
countChars(text)                                      // -> integer; pure
cleanText(raw)                                        // -> string; pure
decodeText(buffer)                                    // ArrayBuffer -> string; pure
readFolder(files, index)                              // -> Promise<{texts: Text[], skipped: Skipped[]}>; stores nothing
pickText(texts, length, index, lastName, random = Math.random)    // -> Picked | null; pure
library()                                             // -> Text[]: texts of the last folder, otherwise SK.registry.texts()
init({lengthInput, folderInput, newText, getIndex})
```

- `Skipped`: `{name, reason: "empty" | "chars" | "read", chars: string}`; `chars` is empty unless `reason` is `chars`.
- `Picked`: `{name, text, length, inRange: boolean}`; `length` is `countChars(text)`.
- `index` is the character index of the keyboard; a character is typable if `index.has(char)`.

### 12.2 Rules

- **`countChars`**: number of code points after NFC. Everything counts: letters, digits, spaces, punctuation.
- **`decodeText`**: byte order mark `FF FE` → `utf-16le`, `FE FF` → `utf-16be`. Otherwise `utf-8` with `fatal: true`; if that throws → `windows-1250` (older Croatian text files).
- **`cleanText`**, in this order: NFC; remove U+FEFF, U+00AD, U+200B; `„ “ ” « »` → `"`; `‘ ’ ‚` → `'`; `– — −` → `-`; `…` → `...`; every run of white space, including line breaks and U+00A0 → one space; trim.
- **`readFolder`**: only names that end in `.txt`, upper or lower case; all others are ignored and not reported. `name` is `file.name`. For each file: read, decode, clean. Reading fails → `read`. Nothing left after cleaning → `empty`. Characters that are not typable → `chars`, with the different characters in order of appearance, at most 10. `texts` and `skipped` are sorted by name.
- **`pickText`**: use only non-empty texts with only typable characters; none → `null`. With `n = countChars(text)`, in range means `0.8 * length ≤ n ≤ 1.2 * length`. If texts are in range: leave out `lastName` when there is more than one, then take index `Math.floor(random() * count)`; `inRange: true`. Otherwise take the text with the smallest difference to `length`, the first one on a tie; `inRange: false`.

### 12.3 Behaviour and events

- `init`: read both keys, set `lengthInput.value`, pick a text from `library()` and dispatch `sk:textchange`.
- `sk:textchange` on `document`, `detail`: `Picked` or `null`.
- `change` on `lengthInput`: not a number → restore the previous value and stop. Otherwise round, clamp to 20–2000, write the value back, persist, pick, dispatch `sk:textchange`.
- `click` on `newText`: pick, dispatch `sk:textchange`.
- `change` on `folderInput`: copy the file list, set `folderInput.value = ""` so that the same folder can be chosen again, `readFolder`. If at least one text was found, the found texts replace the texts of the previous folder and are persisted. Then dispatch `sk:textsloaded` with `detail: {loaded: integer, skipped}`, and after it, if `loaded` > 0, pick and dispatch `sk:textchange`.
- If no text was found, the old library stays. If persisting fails, the texts stay usable until the page is closed.
