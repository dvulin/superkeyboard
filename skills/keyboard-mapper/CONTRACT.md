# keyboard-mapper: contract (v0.1)

Extracted from the task spec by tools/pipeline.py.

## 3. Architecture decisions

| ID | Decision | Reason |
|---|---|---|
| AD-1 | The game runs by opening `src/index.html` through `file://`, from the first version on. JS files are classic scripts loaded with `<script defer>`. No ES modules, no `fetch()`, no service worker. | Release rule in `AGENTS.md`. What the owner approves is the final code; no conversion at the end. |
| AD-2 | One global, `SK`. Each JS file is a strict-mode IIFE (wrapper below) that adds exactly one property: `registry`, `errors`, `storage`, `keyboardMapper` or `i18nThemes`. `app.js` adds none. | Module boundaries without a module loader. |
| AD-3 | Data files are JS files that hold one strict-JSON object wrapped in a registration call (§5.3, §10.4). | `file://` cannot load `.json`; the object stays valid JSON for import, export and checking. |
| AD-4 | Each module owns its own `localStorage` key through `SK.storage`. | `scoring-storage` does not exist yet and will reuse the helper. |
| AD-5 | `keyboard-mapper` and `i18n-themes` never use each other and never look up elements by ID. `app.js` passes elements in; modules communicate through DOM events on `document`. | Modules stay replaceable. |

Wrapper for every JS file except the data files:

```js
(function (SK) {
  "use strict";
  // ...
})(window.SK = window.SK || {});
```

## 5. Keyboard layout schema v1

### 5.1 Fields

Layout object:

| Field | Type | Rule |
|---|---|---|
| `schemaVersion` | integer | exactly `1` |
| `id` | string | `^[a-z0-9-]+$`, equals the data file name without extension |
| `name` | string | shown in the keyboard menu |
| `lang` | string | `^[a-z]{2}$` |
| `standard` | string | `ISO`, `ANSI` or `other` |
| `grid` | object | `cols`, `rows`: numbers > 0, in key units |
| `keys` | array | at least one key object |

Key object:

| Field | Required | Type | Rule |
|---|---|---|---|
| `code` | yes | string | `KeyboardEvent.code` (physical position), unique in the layout |
| `x`, `y`, `w`, `h` | yes | number | key units; origin top left; `x`,`y` ≥ 0; `w`,`h` > 0 |
| `role` | yes | string | `char`, `modifier` or `control` |
| `finger` | yes | string | `L5 L4 L3 L2 T R2 R3 R4 R5` (5 = little finger, 2 = index, T = thumb). Data only; not rendered in v0.1 |
| `shape` | no | string | `rect` (default) or `iso-enter` |
| `label` | no | string | fixed legend; overrides legends derived from `levels` |
| `levels` | if `role` is `char` | object | `base` required; `shift`, `altgr` optional; each value is one NFC code point |
| `dead` | no | array | names of levels that are dead keys |
| `homing` | no | boolean | `true` on F and J |

`code` is positional: on this layout `KeyY` types `z` and `KeyZ` types `y`.

### 5.2 Validation rules

| Rule | Check |
|---|---|
| V1 | `schemaVersion` is 1 |
| V2 | layout fields match §5.1 |
| V3 | every `code` is a non-empty string and unique |
| V4 | `x`, `y` ≥ 0; `w`, `h` > 0; `x + w ≤ grid.cols`; `y + h ≤ grid.rows` (tolerance 1e-6) |
| V5 | keys do not overlap (tolerance 1e-6). `iso-enter` counts as two rectangles: `(x, y, w, h/2)` and `(x+0.25, y+h/2, w−0.25, h/2)` |
| V6 | `role`, `finger`, `shape` are allowed values |
| V7 | `role: "char"` has `levels.base` |
| V8 | level names are only `base`, `shift`, `altgr`; every value is exactly one code point and equal to its NFC form |
| V9 | every entry in `dead` names a level that the key has |

### 5.3 Canonical data

Written by the runner; workers do not edit it. Source: Windows layout KBDCR (Croatian/Slovenian). Code points that must not be confused: `đ` U+0111 and `Đ` U+0110 (not `ð` U+00F0 / `Ð` U+00D0).

```js file=src/data/keyboards/hr-qwertz-iso.js
SK.registry.addKeyboard(
{
  "schemaVersion": 1,
  "id": "hr-qwertz-iso",
  "name": "Hrvatska QWERTZ (ISO)",
  "lang": "hr",
  "standard": "ISO",
  "grid": {"cols": 15, "rows": 5},
  "keys": [
    {"code": "Backquote", "x": 0, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "L5", "levels": {"base": "¸", "shift": "¨"}, "dead": ["base", "shift"]},
    {"code": "Digit1", "x": 1, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "L5", "levels": {"base": "1", "shift": "!", "altgr": "~"}},
    {"code": "Digit2", "x": 2, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "L4", "levels": {"base": "2", "shift": "\"", "altgr": "ˇ"}, "dead": ["altgr"]},
    {"code": "Digit3", "x": 3, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "L3", "levels": {"base": "3", "shift": "#", "altgr": "^"}, "dead": ["altgr"]},
    {"code": "Digit4", "x": 4, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "4", "shift": "$", "altgr": "˘"}, "dead": ["altgr"]},
    {"code": "Digit5", "x": 5, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "5", "shift": "%", "altgr": "°"}, "dead": ["altgr"]},
    {"code": "Digit6", "x": 6, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "6", "shift": "&", "altgr": "˛"}, "dead": ["altgr"]},
    {"code": "Digit7", "x": 7, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "7", "shift": "/", "altgr": "`"}},
    {"code": "Digit8", "x": 8, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R3", "levels": {"base": "8", "shift": "(", "altgr": "˙"}, "dead": ["altgr"]},
    {"code": "Digit9", "x": 9, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R4", "levels": {"base": "9", "shift": ")", "altgr": "´"}, "dead": ["altgr"]},
    {"code": "Digit0", "x": 10, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "0", "shift": "=", "altgr": "˝"}, "dead": ["altgr"]},
    {"code": "Minus", "x": 11, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "'", "shift": "?", "altgr": "¨"}, "dead": ["altgr"]},
    {"code": "Equal", "x": 12, "y": 0, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "+", "shift": "*", "altgr": "¸"}, "dead": ["altgr"]},
    {"code": "Backspace", "x": 13, "y": 0, "w": 2, "h": 1, "role": "control", "finger": "R5", "label": "Backspace"},
    {"code": "Tab", "x": 0, "y": 1, "w": 1.5, "h": 1, "role": "control", "finger": "L5", "label": "Tab", "levels": {"base": "\t"}},
    {"code": "KeyQ", "x": 1.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "L5", "levels": {"base": "q", "shift": "Q", "altgr": "\\"}},
    {"code": "KeyW", "x": 2.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "L4", "levels": {"base": "w", "shift": "W", "altgr": "|"}},
    {"code": "KeyE", "x": 3.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "L3", "levels": {"base": "e", "shift": "E", "altgr": "€"}},
    {"code": "KeyR", "x": 4.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "r", "shift": "R"}},
    {"code": "KeyT", "x": 5.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "t", "shift": "T"}},
    {"code": "KeyY", "x": 6.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "z", "shift": "Z"}},
    {"code": "KeyU", "x": 7.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "u", "shift": "U"}},
    {"code": "KeyI", "x": 8.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R3", "levels": {"base": "i", "shift": "I"}},
    {"code": "KeyO", "x": 9.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R4", "levels": {"base": "o", "shift": "O"}},
    {"code": "KeyP", "x": 10.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "p", "shift": "P"}},
    {"code": "BracketLeft", "x": 11.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "š", "shift": "Š", "altgr": "÷"}},
    {"code": "BracketRight", "x": 12.5, "y": 1, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "đ", "shift": "Đ", "altgr": "×"}},
    {"code": "Enter", "x": 13.5, "y": 1, "w": 1.5, "h": 2, "role": "control", "finger": "R5", "shape": "iso-enter", "label": "Enter", "levels": {"base": "\n"}},
    {"code": "CapsLock", "x": 0, "y": 2, "w": 1.75, "h": 1, "role": "control", "finger": "L5", "label": "Caps Lock"},
    {"code": "KeyA", "x": 1.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "L5", "levels": {"base": "a", "shift": "A"}},
    {"code": "KeyS", "x": 2.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "L4", "levels": {"base": "s", "shift": "S"}},
    {"code": "KeyD", "x": 3.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "L3", "levels": {"base": "d", "shift": "D"}},
    {"code": "KeyF", "x": 4.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "f", "shift": "F", "altgr": "["}, "homing": true},
    {"code": "KeyG", "x": 5.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "g", "shift": "G", "altgr": "]"}},
    {"code": "KeyH", "x": 6.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "h", "shift": "H"}},
    {"code": "KeyJ", "x": 7.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "j", "shift": "J"}, "homing": true},
    {"code": "KeyK", "x": 8.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R3", "levels": {"base": "k", "shift": "K", "altgr": "ł"}},
    {"code": "KeyL", "x": 9.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R4", "levels": {"base": "l", "shift": "L", "altgr": "Ł"}},
    {"code": "Semicolon", "x": 10.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "č", "shift": "Č"}},
    {"code": "Quote", "x": 11.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "ć", "shift": "Ć", "altgr": "ß"}},
    {"code": "Backslash", "x": 12.75, "y": 2, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "ž", "shift": "Ž", "altgr": "¤"}},
    {"code": "ShiftLeft", "x": 0, "y": 3, "w": 1.25, "h": 1, "role": "modifier", "finger": "L5", "label": "Shift"},
    {"code": "IntlBackslash", "x": 1.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "L5", "levels": {"base": "<", "shift": ">"}},
    {"code": "KeyZ", "x": 2.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "L5", "levels": {"base": "y", "shift": "Y"}},
    {"code": "KeyX", "x": 3.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "L4", "levels": {"base": "x", "shift": "X"}},
    {"code": "KeyC", "x": 4.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "L3", "levels": {"base": "c", "shift": "C"}},
    {"code": "KeyV", "x": 5.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "v", "shift": "V", "altgr": "@"}},
    {"code": "KeyB", "x": 6.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "L2", "levels": {"base": "b", "shift": "B", "altgr": "{"}},
    {"code": "KeyN", "x": 7.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "n", "shift": "N", "altgr": "}"}},
    {"code": "KeyM", "x": 8.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "R2", "levels": {"base": "m", "shift": "M", "altgr": "§"}},
    {"code": "Comma", "x": 9.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "R3", "levels": {"base": ",", "shift": ";", "altgr": "<"}},
    {"code": "Period", "x": 10.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "R4", "levels": {"base": ".", "shift": ":", "altgr": ">"}},
    {"code": "Slash", "x": 11.25, "y": 3, "w": 1, "h": 1, "role": "char", "finger": "R5", "levels": {"base": "-", "shift": "_"}},
    {"code": "ShiftRight", "x": 12.25, "y": 3, "w": 2.75, "h": 1, "role": "modifier", "finger": "R5", "label": "Shift"},
    {"code": "ControlLeft", "x": 0, "y": 4, "w": 1.25, "h": 1, "role": "modifier", "finger": "L5", "label": "Ctrl"},
    {"code": "MetaLeft", "x": 1.25, "y": 4, "w": 1.25, "h": 1, "role": "modifier", "finger": "L5", "label": "Win"},
    {"code": "AltLeft", "x": 2.5, "y": 4, "w": 1.25, "h": 1, "role": "modifier", "finger": "T", "label": "Alt"},
    {"code": "Space", "x": 3.75, "y": 4, "w": 6.25, "h": 1, "role": "char", "finger": "T", "levels": {"base": " "}},
    {"code": "AltRight", "x": 10.0, "y": 4, "w": 1.25, "h": 1, "role": "modifier", "finger": "T", "label": "AltGr"},
    {"code": "MetaRight", "x": 11.25, "y": 4, "w": 1.25, "h": 1, "role": "modifier", "finger": "R5", "label": "Win"},
    {"code": "ContextMenu", "x": 12.5, "y": 4, "w": 1.25, "h": 1, "role": "control", "finger": "R5", "label": "Menu"},
    {"code": "ControlRight", "x": 13.75, "y": 4, "w": 1.25, "h": 1, "role": "modifier", "finger": "R5", "label": "Ctrl"}
  ]
}
);
```

- 62 keys: 49 `char`, 8 `modifier`, 5 `control`. Total key area 75 square units, no gaps.
- Character index (§9.2) has 114 entries.
- `<` and `>` exist twice. The index must return `IntlBackslash`, not `Comma`/`Period` with AltGr.

## 7. CSS contract

**Classes (prefix `sk-`, BEM)**

| Class | On | Meaning |
|---|---|---|
| `sk-keyboard__svg` | `svg` | generated root |
| `sk-key` | `g` | one key; carries `data-code` and `data-finger` |
| `sk-key--char`, `sk-key--modifier`, `sk-key--control` | `g` | from `role` |
| `sk-key--homing` | `g` | from `homing` |
| `sk-key__homing` | `rect` | short bar at the bottom of a homing key |
| `sk-key__label--word` | `text` | added to `--main` when the text comes from `label`; smaller font |
| `sk-key__cap` | `rect` / `path` | key body |
| `sk-key__label` | `text` | any legend |
| `sk-key__label--main`, `--base`, `--shift`, `--altgr` | `text` | legend position (§9.3) |

Reserved for later modules; do not define or apply now: `sk-key--next-1`, `sk-key--next-2`, `sk-key--next-3`, `sk-key--pressed`, `sk-key--error`.

**Custom properties** (`themes.css`, selector `:root[data-theme="<id>"]`). No colour literals in any other file.

| Property | `light` | `dark` |
|---|---|---|
| `--sk-bg` | `#f5f6f8` | `#14171a` |
| `--sk-fg` | `#1b1f24` | `#e8eaed` |
| `--sk-muted` | `#5a6472` | `#a3acb8` |
| `--sk-accent` | `#0b63ce` | `#6ab0ff` |
| `--sk-panel-bg` | `#ffffff` | `#1d2125` |
| `--sk-border` | `#c9d0d8` | `#3a4149` |
| `--sk-key-bg` | `#ffffff` | `#262b31` |
| `--sk-key-bg-special` | `#e6e9ed` | `#1d2125` |
| `--sk-key-fg` | `#1b1f24` | `#e8eaed` |
| `--sk-key-border` | `#7d8894` | `#77818c` |
| `--sk-error` | `#b3261e` | `#ff8a80` |

Set by JS on `:root`: `--sk-text-font` (font stack) and `--sk-text-size` (px).

## 8. `localStorage` contract

| Key | Owner | Value (JSON) | Default |
|---|---|---|---|
| `superkeyboard.v1.ui` | `i18n-themes` | `{"schemaVersion":1,"lang":string,"themeId":string,"fontId":string,"fontSizePx":integer}` | `hr`, `light`, `mono`, `28` |
| `superkeyboard.v1.keyboard` | `keyboard-mapper` | `{"schemaVersion":1,"layoutId":string}` | `hr-qwertz-iso` |

Reserved, do not create: `superkeyboard.v1.layouts`, `superkeyboard.v1.texts`, `superkeyboard.v1.scores`.

- Key missing: use defaults, write nothing, no error.
- JSON unreadable or wrong `schemaVersion`: use all defaults, report `SK-LS-002`.
- One field missing or invalid (including an ID that is not registered): use the default for that field only, report one `SK-LS-002` whose `detail` names every such field.
- Write the whole object only after a user change. Never overwrite an invalid stored value on load.
- `localStorage` throws: keep state in memory, report `SK-LS-001` once per page load.

`SK.storage` (`core/storage.js`) — neither function throws:

```js
/** @param {Object<string,{default:*, isValid:(v:*)=>boolean}>} fields */
readState(key, fields)   // -> object with every field set; reports SK-LS-001 / SK-LS-002 itself
writeState(key, state)   // adds schemaVersion: 1; -> boolean; reports SK-LS-001 itself
```

## 9. Module contract: `keyboard-mapper`

### 9.1 `SK.keyboardMapper`

```js
loadLayout(layoutId)            // -> validated, deeply frozen Layout; throws SkError
validateLayout(raw)             // -> {ok: boolean, errors: string[]}; pure; never throws, whatever raw is
buildCharIndex(layout)          // -> Map<string, CharTarget>; pure
findChar(index, char)           // -> CharTarget | null; NFC-normalises char
renderKeyboard(layout, host)    // -> SVGSVGElement; replaces host content
getKeyElement(host, code)       // -> SVGGElement | null
init({host, select})            // -> {layout, charIndex}
```

- All functions are synchronous.
- `CharTarget`: `{code: string, level: "base"|"shift"|"altgr", modifiers: [] | ["Shift"] | ["AltGr"]}`.
- Each string in `errors` starts with the rule ID and names the key, e.g. `V3: duplicate code KeyQ`. Report all violations, not just the first.

### 9.2 Character index

1. Go through levels in the order `base`, `shift`, `altgr`; within a level, in `keys` order.
2. Skip levels listed in `dead`.
3. The first entry for a character wins; later ones are ignored.
4. Keys of any role take part, so Enter gives `\n` and Tab gives `\t`.

`findChar` returns `null` for characters the layout cannot type directly, e.g. `„`.

### 9.3 Rendering

- `KEY_UNIT = 60`. `viewBox="0 0 {cols*60} {rows*60}"`, so `0 0 900 300` here. No `width`/`height` attributes. The SVG is `aria-hidden="true"`; the host carries the label.
- Cap inset 2 on each side, corner radius 6. `iso-enter` is a `path` following the two rectangles of V5, notch at the lower left.
- Create nodes with `createElementNS` and `textContent`. No `innerHTML`.
- Legends, first matching rule applies:
  1. `label` present → one `--main` legend.
  2. `base` is whitespace → no legend.
  3. `shift` differs from `base` and equals `base.toLocaleUpperCase(layout.lang)` → one `--main` legend showing `shift`.
  4. Otherwise `--shift` at the upper left and `--base` at the lower left.
  - In addition, if `altgr` exists → `--altgr` at the lower right.
- Expected for the canonical layout: 62 `.sk-key`; legends 44 `--main`, 17 `--base`, 17 `--shift`, 29 `--altgr`.

### 9.4 Behaviour and event

- `init`: read `superkeyboard.v1.keyboard`, fill `select` with one option per registered layout (`value` = `id`, text = `name`), load and render the layout.
- On `change` of `select`: load, render, persist, then dispatch `sk:layoutchange` on `document` with `detail: {layoutId}`. If loading fails, keep the previous keyboard, restore the previous `select` value, report the error.

## 12. Errors

`SK.errors` (`core/errors.js`): `SkError` (class, extends `Error`, constructor `(code, detail)`, both kept as properties) and `reportError(err)`, which dispatches `sk:error` on `document` with `detail: {code, detail}`.

Line format in `#sk-status`: `<translated message> [<code>] <detail>`. While `isReady()` is false: `[<code>] <detail>`. `detail` is a short technical cause.

| Code | Cause | Message key |
|---|---|---|
| `SK-KB-001` | layout is not registered | `error.layoutLoad` |
| `SK-KB-002` | layout breaks V1–V9; `detail` holds the first error and the total count | `error.layoutInvalid` |
| `SK-I18N-001` | language is not registered | `error.languageLoad` |
| `SK-I18N-002` | language pack is invalid (§10.4) | `error.languageInvalid` |
| `SK-LS-001` | `localStorage` is not available; reported once per page load | `error.storageWrite` |
| `SK-LS-002` | stored settings are invalid | `error.storageRead` |
