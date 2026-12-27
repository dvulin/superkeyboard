# Task v0.2 — First real typing: two typing modes, lookahead, own texts

- **Status:** `APPROVED`
- **Branch:** `feat/v0.2-typing`
- **Modules in scope:** `input-validator` (new), `lookahead-engine` (new), `scoring-storage` (new, text library only), `keyboard-mapper` (keyboard size)
- **Precedence:** `AGENTS.md` > this spec > `tasks/plan.json`

Status values, set only by the project manager after the owner decides: `DRAFT` (nothing runs) → `APPROVED` (Checkpoint A passed, agents run) → `ACCEPTED` (Checkpoint B passed, branch is merged).

## 1. Scope

**In scope**

1. Typing a text in the mode "Prepisivanje", with two typing modes, `strict` and `free` (§5).
2. Marks on the given text: typed, wrong, current (§10). No separate box for typed text.
3. Lookahead: the next three keys on the keyboard at 100%, 50% and 25%, plus a mark on a wrongly pressed key (§9).
4. Progress, error count, restart button, one-line hint (§6).
5. Texts: 14 built-in texts, own `.txt` files read from a folder the player chooses, random choice by number of characters ±20% (§12).
6. New page layout: large text field, smaller keyboard at the bottom, adjustable keyboard size (§6, §9.2).
7. Layout fixes: larger AltGr legends, a gap between Enter and its neighbour, font size controls that stay on one line (§6, §7).

**Out of scope — do not implement, stub, or add dependencies for**

- Time, speed (WPM/CPS), records, sound, editing texts in the game, choosing one text by name.
- The modes "Učenje" and "Prečaci" (their buttons stay `disabled`), the hand overlay, a setting for the number of lookahead keys.

## 2. Execution rules

- Roles: `planner` → `worker` → `validator`, defined in the repo-root `opencode.json`. Never copy model names or endpoints into any other file. No fallback to cloud models.
- `tools/pipeline.py` (the runner) starts the agents, runs all checks, and does all git work, commits and `reports/` entries.
- A worker edits only the files listed in its step. Existing files are edited in place: keep everything this spec does not change.
- Text files: UTF-8 without BOM, LF. Vanilla HTML/CSS/JS. No npm, no build step, no framework, no external request. No absolute paths.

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

## 4. Files

```text
src/data/i18n/hr.js                      runner, copied from §13; workers do not edit it
src/data/texts/hr.js                     runner, copied from §13; workers do not edit it
src/texts/primjer-*.txt                  the same built-in texts as files; workers do not edit them
src/index.html                           worker, edit: §6
src/css/themes.css                       worker, edit: §7
src/css/base.css                         worker, edit: §6, §7
src/css/keyboard.css                     worker, edit: §7
src/js/core/registry.js                  worker, edit: two functions, below
src/js/core/storage.js                   worker, edit: one rule, §8
src/js/core/text-view.js                 worker, new: §10
src/js/modules/input-validator.js        worker, new: §5, §8
src/js/modules/lookahead-engine.js       worker, new: §9
src/js/modules/scoring-storage.js        worker, new: §8, §12
src/js/modules/keyboard-mapper.js        worker, edit: Enter key path §7, keyboard size §8, §9.2
src/js/app.js                            worker, edit: §11
```

Script order in `index.html`: `registry.js`, `errors.js`, `storage.js`, `text-view.js`, data files (keyboard, language, texts), `keyboard-mapper.js`, `i18n-themes.js`, `input-validator.js`, `lookahead-engine.js`, `scoring-storage.js`, `app.js`.

New in `SK.registry`:

```js
addTexts(list)   // called by data files with an array of {name, text}; never throws
texts()          // -> array of all registered {name, text} in registration order
```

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

## 6. UI — page layout and DOM changes

### 6.1 Page layout

The body is a column as high as the window (`height: 100dvh`), in this order: `#sk-top`, `#sk-settings`, `#sk-text-panel`, `#sk-typing-bar`, `#sk-load-info`, `#sk-keyboard`, `#sk-status`.

- `#sk-top` is one row with the title and the mode buttons; `#sk-settings` and `#sk-typing-bar` are compact, so that the text field gets the space.
- `#sk-text-panel` takes all free height (`flex: 1 1 0`, `min-height: 12rem`), 75% of the window width (94% below 768 px). It looks like a field: background `--sk-panel-bg`, border, padding. The text is vertically centred while it fits; a longer text scrolls inside the panel (`overflow-y: auto`).
- `#sk-keyboard` stands at the bottom of the window. Width: `min(100% - 2rem, calc(1100px * var(--sk-keyboard-scale, 0.75)))`.
- If the window is too low for everything, the page scrolls. No horizontal scrollbar at widths from 360 px up.

### 6.2 Elements

| ID | Element | Content / behaviour |
|---|---|---|
| `sk-top` | `div` | new; holds the existing `#sk-header` and `#sk-mode-nav` |
| `sk-mode-text` | `button` | no longer `disabled`; `aria-pressed="true"`, visibly active. The other two mode buttons stay `disabled` |
| `sk-keyboard-size` | `select` | new, after the keyboard select; label `settings.keyboardSize`; filled by `keyboard-mapper` |
| `sk-select-typing-mode` | `select` | new; label `typing.mode`; static options `strict`, `free` with `data-i18n` `typing.strict`, `typing.free` |
| `sk-text-length` | `input` | new; `type="number"`, `min="20"`, `max="2000"`, `step="10"`; label `texts.length` |
| `sk-text-folder` | `input` | new; `type="file"`, `webkitdirectory`, `multiple`; visually hidden but focusable. Its `<label>` with `texts.folder` follows it, looks like a button and shows the focus outline of the input |
| `sk-font-size-group` | `div` | `role="group"`, `aria-labelledby="sk-font-size-label"`; holds the label, both buttons and `#sk-font-size`; never wraps inside |
| `sk-font-size-label` | `span` | `data-i18n="settings.fontSize"`; replaces the old `<label>` |
| `sk-text-panel` | `section` | add `tabindex="0"`; visible focus outline |
| `sk-text-display` | `p` | remove `data-i18n`; filled by `SK.textView` |
| `sk-typing-bar` | `div` | new, not inside the panel; holds the next six; keeps its height when hint and text info are empty |
| `sk-progress` | `output` | e.g. `12 / 117`, after a visible label `typing.progress` |
| `sk-errors` | `output` | e.g. `1`, after a visible label `typing.errors` |
| `sk-restart` | `button` | `data-i18n="typing.restart"` |
| `sk-new-text` | `button` | `data-i18n="texts.new"` |
| `sk-text-info` | `span` | name and length of the text, §11 |
| `sk-hint` | `span` | `role="status"`; one hint or empty |
| `sk-load-info` | `p` | new; `role="status"`; result of reading a folder; takes no space when empty |

All other elements, IDs and attributes of `index.html` stay as they are.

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

## 11. `app.js` changes

Keep the existing boot steps 1–3; pass `sizeSelect: #sk-keyboard-size` to the keyboard. Then, before the final error list and `data-sk-ready`:

1. Keep the character index from `SK.keyboardMapper.init`; use an empty `Map` if it is `null`. Keep the current text in a variable.
2. Add the listeners of the table below.
3. Call `SK.scoringStorage.init` with `#sk-text-length`, `#sk-text-folder`, `#sk-new-text` and `getIndex: () => index`. It dispatches the first `sk:textchange`.
4. Call `SK.inputValidator.init` with `#sk-text-panel`, `#sk-select-typing-mode`, `#sk-restart` and the current text.
5. If step 3 or 4 throws, report the error and continue.

| Event on `document` | Reaction |
|---|---|
| `sk:typingchange` | text: `SK.textView.render(session, #sk-text-display)`, then `follow(#sk-text-display, #sk-text-panel)` |
| | `#sk-progress`: `<typed.length> / <chars.length>`; `#sk-errors`: `errors` |
| | lookahead: `apply(#sk-keyboard, session.done ? [] : compute(chars, typed.length, index))` |
| | wrong key: `markKey(#sk-keyboard, key && !key.correct ? key.code : null)`; hint, see below |
| `sk:textchange` | current text = `detail.text`, or `t("text.sample")` if `detail` is `null`; `setText` if step 4 is done. `#sk-text-info`: `<name> (<length>)`, plus a space and `t("texts.nearest")` if `inRange` is false; empty if `detail` is `null` |
| `sk:textsloaded` | `#sk-load-info`: `<texts.loaded> <loaded>`; if something was skipped, then ` <texts.skipped> <count> (<name>: <reason>; …)` with at most three names. Reason: `texts.reasonEmpty`, `texts.reasonRead`, or `texts.reasonChars` followed by a space and the characters. If `loaded` > 0, focus the panel |
| `sk:layoutchange` | rebuild the index with `loadLayout` and `buildCharIndex`, then apply the lookahead again |

- Hint, first matching rule: `done` → `hint.done`; `free` and `typed.length === chars.length` → `hint.finish`; `#sk-text-panel` is not focused → `hint.focus`; otherwise empty. Update it also on `focus` and `blur` of the panel.
- After a click on `#sk-new-text`, focus the panel. A change of `#sk-text-length` does not move the focus.

`app.js` contains no typing, layout, language, text or storage logic.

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

## 13. Data files

Written by the runner; workers do not edit them.

```js file=src/data/texts/hr.js
SK.registry.addTexts(
[
  {"name": "primjer-01.txt", "text": "Mačka spava na prozoru, a kiša lagano kuca po staklu."},
  {"name": "primjer-02.txt", "text": "Čamac se ljulja, more šumi, a galeb strpljivo čeka ribu."},
  {"name": "primjer-03.txt", "text": "U subotu smo rano krenuli na Sljeme. Magla je skrivala grad, ali na vrhu nas je dočekalo sunce i miris svježeg kruha."},
  {"name": "primjer-04.txt", "text": "Baka čuva recepte u limenoj kutiji. Najdraži mi je onaj za štrudlu, jer na rubu piše: dodaj još malo cimeta."},
  {"name": "primjer-05.txt", "text": "Đak je zaboravio bilježnicu u tramvaju broj 14. Vozač ju je vratio i poručio mu da bolje pazi."},
  {"name": "primjer-06.txt", "text": "Kad puše bura, u Senju se hoda nagnuto. Domaći se tome smiju, a gosti čvrsto drže kape i traže prvu otvorenu kavanu."},
  {"name": "primjer-07.txt", "text": "Zašto je nebo plavo? Sunčeva svjetlost sudara se s česticama zraka, a plavi se dio pritom raspršuje jače od crvenoga."},
  {"name": "primjer-08.txt", "text": "Račun iznosi 48,60 eura. Platite ga do 15. siječnja ili pišite na podrska@example.com."},
  {"name": "primjer-09.txt", "text": "Stari sat na trgu kasni točno sedam minuta. Nitko ga ne želi popraviti, jer su se svi navikli. Pekar zbog njega otvara ranije, a zaljubljeni uvijek imaju dobru ispriku. Kažu da je to jedini sat u gradu koji nikoga ne požuruje."},
  {"name": "primjer-10.txt", "text": "Vapnenac pamti more. U sivom kamenu uz cestu lako je pronaći školjke stare milijunima godina. Voda polako otapa stijenu, stvara pukotine i špilje, a zatim nestaje u podzemlju. Zato na kršu ima toliko jama, a tako malo rijeka."},
  {"name": "primjer-11.txt", "text": "Brzo tipkanje ne počinje brzinom, nego točnošću. Prsti se vraćaju na početni red, pogled ostaje na tekstu, a ruke su opuštene. Tko žuri, taj griješi i briše. Tko tipka mirno, nakon nekoliko tjedana primijeti da je postao brz."},
  {"name": "primjer-12.txt", "text": "Noćni vlak za Split krenuo je s malim zakašnjenjem. U kupeu su sjedili student s gitarom, umirovljena učiteljica i dječak koji je prvi put putovao na more. Do Karlovca su šutjeli, do Ogulina su podijelili sendviče, a kod Knina su već pjevali. Ujutro ih je dočekalo svjetlo iznad luke. Dječak je pritisnuo nos o staklo i šapnuo da je more veće nego na slikama."},
  {"name": "primjer-13.txt", "text": "Na otoku živi čovjek koji popravlja barke. Radionica mu miriše na smolu, a na zidu visi alat njegova djeda. Svaku dasku najprije dugo gleda i tek onda uzme pilu. Kad ga pitaju zašto ne kupi strojeve, nasmije se i kaže da se drvu ne žuri. Ljeti mu dolaze djeca i skupljaju strugotine, a on im usput priča koje je drvo raslo na buri, a koje u hladu."},
  {"name": "primjer-14.txt", "text": "Kravata se u našoj obitelji veže pred starim ogledalom u hodniku. Djed je prvi pokazao ocu, otac je pokazao meni, a ja sam tu lekciju zaboravio već sutradan. Prije mature vježbao sam cijelo popodne i svaki je čvor bio drukčiji: jedan predug, drugi krivi, treći nalik na zavezanu cipelu. Onda je djed sjeo pokraj mene i rekao da ne gledam u ruke, nego u ogledalo. Polako smo ponavljali iste pokrete dok ih prsti nisu zapamtili. Tako je i s tipkanjem: najprije sporo i s mnogo pogrešaka, a zatim odjednom ide samo od sebe."}
]
);
```

```js file=src/data/i18n/hr.js
SK.registry.addLanguage(
{
  "schemaVersion": 1,
  "lang": "hr",
  "name": "Hrvatski",
  "strings": {
    "app.title": "superkeyboard",
    "modes.region": "Način rada",
    "mode.learning": "Učenje",
    "mode.text": "Prepisivanje",
    "mode.computer": "Prečaci",
    "settings.region": "Postavke",
    "settings.language": "Jezik",
    "settings.keyboard": "Tipkovnica",
    "settings.theme": "Tema",
    "settings.font": "Font",
    "settings.fontSize": "Veličina slova",
    "settings.fontDecrease": "Smanji slova",
    "settings.fontIncrease": "Povećaj slova",
    "theme.light": "Svijetla",
    "theme.dark": "Tamna",
    "font.sans": "Bez serifa",
    "font.serif": "Sa serifima",
    "font.mono": "Jednaka širina znakova",
    "text.region": "Tekst za tipkanje",
    "text.sample": "Gojazni đačić s biciklom drži hmelj i finu vatu u džepu nošnje. Đurđa i Šime u 14:35 čekaju vlak za Čakovec, a Željka im piše s adrese zeljka@example.com.",
    "keyboard.region": "Prikaz tipkovnice",
    "typing.mode": "Način tipkanja",
    "typing.strict": "Strogi",
    "typing.free": "Slobodni",
    "typing.progress": "Napredak",
    "typing.errors": "Greške",
    "typing.restart": "Ispočetka",
    "hint.focus": "Klikni na tekst za nastavak tipkanja.",
    "hint.finish": "Ispravi crvene znakove ili pritisni Enter za kraj.",
    "hint.done": "Gotovo!",
    "settings.keyboardSize": "Veličina tipkovnice",
    "texts.length": "Broj znakova",
    "texts.folder": "Učitaj mapu s tekstovima",
    "texts.new": "Novi tekst",
    "texts.nearest": "Nema teksta te duljine, odabran je najbliži.",
    "texts.loaded": "Učitano tekstova:",
    "texts.skipped": "Preskočeno:",
    "texts.reasonEmpty": "datoteka je prazna",
    "texts.reasonRead": "ne može se pročitati",
    "texts.reasonChars": "znakovi kojih nema na tipkovnici:",
    "error.layoutLoad": "Tipkovnica se ne može učitati.",
    "error.layoutInvalid": "Definicija tipkovnice nije ispravna.",
    "error.languageLoad": "Jezični paket se ne može učitati.",
    "error.languageInvalid": "Jezični paket nije ispravan.",
    "error.storageWrite": "Postavke se ne mogu spremiti.",
    "error.storageRead": "Spremljene postavke nisu ispravne; koriste se zadane."
  }
}
);
```

## 14. Planner output: `tasks/plan.json`

Replace the old plan completely.

```json
{
  "schemaVersion": 1,
  "taskId": "v0.2",
  "steps": [
    {"id": 1, "module": "core", "title": "...", "files": ["src/js/core/text-view.js"], "dependsOn": [], "specRefs": ["3", "10"], "notes": "..."}
  ]
}
```

- `id` counts up from 1; `dependsOn` lists only earlier IDs.
- Every worker file of §4 appears in exactly one step; no other file appears. At most 3 files per step.
- `specRefs` holds top-level section numbers. The worker sees only those sections, so list every section it needs.
- `notes` adds hints, never new contracts.
- Suggested steps: `registry.js`, `storage.js` → `input-validator.js` → `text-view.js`, `lookahead-engine.js` → `scoring-storage.js` → `keyboard-mapper.js`, `keyboard.css` → `index.html`, `themes.css`, `base.css` → `app.js`.

## 15. Acceptance criteria

| ID | Checked by | Criterion |
|---|---|---|
| A1 | runner | every step changed all its files and no other file |
| A2 | runner | every ID in the manifest occurs exactly once in `index.html`; every translation key used there exists in the pack |
| A3 | runner | no forbidden pattern in `src/` (see manifest) |
| A4 | runner, headless browser on `file://` | `contract-check.html`: all v0.1 checks and the new unit checks pass |
| A5 | runner, headless browser on `file://` | `app-test.js` runs inside the real `index.html` and types with simulated keys in both modes, reads a folder of test files; all checks pass |
| A6 | runner, headless browser on `file://` | `index.html` boots with 62 keys and an empty status line |
| A7 | validator | code review against §3 and §5–§12: no contract broken, nothing out of scope added |
| A8 | owner | real typing, look and usability at Checkpoint B |

## 16. Stop conditions

The runner stops, records the reason, and waits for the project manager when:

- the same step or check fails twice;
- the keyboard layout schema would have to change, or a storage key in a way that §8 does not describe;
- a contract here, or a test in `specs/acceptance/`, is contradictory or cannot be met as written. An agent signals this by ending its answer with a line `BLOCKED: <reason>`.

After all checks the runner stops at Checkpoint B.

## 17. Runner manifest

```json manifest
{
 "workerFiles": [
  "src/index.html",
  "src/css/themes.css",
  "src/css/base.css",
  "src/css/keyboard.css",
  "src/js/core/registry.js",
  "src/js/core/storage.js",
  "src/js/core/text-view.js",
  "src/js/modules/input-validator.js",
  "src/js/modules/lookahead-engine.js",
  "src/js/modules/scoring-storage.js",
  "src/js/modules/keyboard-mapper.js",
  "src/js/app.js"
 ],
 "contracts": [
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12"
 ],
 "extract": {
  "skills/input-validator/CONTRACT.md": [
   "3",
   "5",
   "8",
   "10"
  ],
  "skills/lookahead-engine/CONTRACT.md": [
   "3",
   "7",
   "9"
  ],
  "skills/scoring-storage/CONTRACT.md": [
   "3",
   "8",
   "12"
  ]
 },
 "forbidden": [
  {
   "files": [
    "src/**/*.html",
    "src/**/*.css",
    "src/**/*.js"
   ],
   "pattern": "https?://(?!www\\.w3\\.org/2000/svg)",
   "why": "external URL"
  },
  {
   "files": "src/**/*.js",
   "pattern": "innerHTML|insertAdjacentHTML|document\\.write",
   "why": "HTML injection"
  },
  {
   "files": [
    "src/js/app.js",
    "src/js/core/*.js",
    "src/js/modules/[!i]*.js",
    "src/js/modules/i1*.js"
   ],
   "pattern": "keydown|keyup|keypress",
   "why": "only input-validator handles keys"
  },
  {
   "files": "src/js/**/*.js",
   "pattern": "^\\s*(import|export)\\s|\\bimport\\s*\\(|\\bfetch\\s*\\(|XMLHttpRequest|serviceWorker",
   "why": "does not work on file://"
  },
  {
   "files": "src/js/**/*.js",
   "pattern": "Date\\.now|performance\\.now|new Date|\\bAudio\\b|AudioContext",
   "why": "timing and sound are out of scope"
  },
  {
   "files": "src/index.html",
   "pattern": "type\\s*=\\s*[\"']module[\"']",
   "why": "does not work on file://"
  },
  {
   "files": "src/css/[bk]*.css",
   "pattern": "#[0-9a-fA-F]{3,8}\\b(?=[^{}]*[;}])|\\b(rgb|hsl)a?\\(",
   "why": "colour literal outside themes.css"
  },
  {
   "files": [
    "src/**/*.html",
    "src/**/*.css",
    "src/**/*.js"
   ],
   "pattern": "sk-key--pressed|superkeyboard\\.v1\\.(layouts|scores)",
   "why": "reserved name"
  }
 ],
 "html": {
  "file": "src/index.html",
  "pack": "src/data/i18n/hr.js",
  "ids": [
   "sk-top",
   "sk-header",
   "sk-mode-nav",
   "sk-mode-learning",
   "sk-mode-text",
   "sk-mode-computer",
   "sk-settings",
   "sk-select-language",
   "sk-select-keyboard",
   "sk-keyboard-size",
   "sk-select-typing-mode",
   "sk-text-length",
   "sk-text-folder",
   "sk-select-theme",
   "sk-select-font",
   "sk-font-size-group",
   "sk-font-size-label",
   "sk-font-decrease",
   "sk-font-increase",
   "sk-font-size",
   "sk-text-panel",
   "sk-text-display",
   "sk-typing-bar",
   "sk-progress",
   "sk-errors",
   "sk-restart",
   "sk-new-text",
   "sk-text-info",
   "sk-hint",
   "sk-load-info",
   "sk-keyboard",
   "sk-status"
  ]
 },
 "contractCheck": "specs/acceptance/contract-check.html",
 "appTest": {
  "page": "src/index.html",
  "script": "specs/acceptance/app-test.js"
 },
 "boot": {
  "page": "src/index.html",
  "contains": [
   "data-sk-ready=\"true\""
  ],
  "count": {
   "data-code=\"": 62,
   "[SK-": 0
  }
 }
}
```
