# Task v0.1 — Project skeleton, HR QWERTZ layout, UI shell

- **Status:** `ACCEPTED`
- **Branch:** `feat/v0.1-skeleton`
- **Modules in scope:** `keyboard-mapper`, `i18n-themes`
- **Precedence:** `AGENTS.md` > this spec > `tasks/plan.json`

Status values, set only by the project manager after the owner decides: `DRAFT` (nothing runs) → `APPROVED` (Checkpoint A passed, agents run) → `ACCEPTED` (Checkpoint B passed, branch is merged).

## 1. Scope

**In scope**

1. Folder structure (§4).
2. Keyboard layout JSON schema v1 and the canonical Croatian QWERTZ ISO layout (§5).
3. Static UI shell: header, mode buttons (inactive), settings bar, text panel, SVG keyboard, status line (§6).
4. Contracts and implementation of `keyboard-mapper` (§9) and `i18n-themes` (§10).

**Out of scope — do not implement, stub, or add dependencies for**

- Scoring, WPM/CPS, records; sound and volume; keyboard mapping from an image.
- `input-validator` (no `keydown`/`keyup` listeners anywhere), `lookahead-engine`, `scoring-storage`.
- EN/DE/ES language packs, layout editor, custom colour pickers, text length and scroll speed, hand overlay.

## 2. Execution rules

- Roles: `planner` → `worker` → `validator`, defined in the repo-root `opencode.json`. Providers and endpoints come from the global OpenCode config. Never copy model names or endpoints into any other file. No fallback to cloud models.
- `tools/pipeline.py` (the runner) starts the agents, runs all checks, and does all git work, commits and `reports/` entries. Agents never run git and never write to `reports/`, except the validator's summary.
- A worker edits only the files listed in its step.
- Text files: UTF-8 without BOM, LF.
- Runtime code: vanilla HTML/CSS/JS. No npm, no build step, no framework, no CDN, no web fonts, no external request.
- No absolute or user-specific paths in any file.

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

## 4. Folder structure

```text
specs/current_task.md                    this file
specs/acceptance/contract-check.html     acceptance test, read-only for agents
specs/acceptance/contract-check.js       acceptance test, read-only for agents
tasks/plan.json                          planner
reports/                                 runner and validator output, not in git
skills/keyboard-mapper/CONTRACT.md       runner, extracted from this spec
skills/i18n-themes/CONTRACT.md           runner, extracted from this spec
tools/                                   runner and agent prompts, read-only for agents
src/data/keyboards/hr-qwertz-iso.js      runner, copied from §5.3
src/data/i18n/hr.js                      runner, copied from §10.4
src/index.html                           worker
src/css/themes.css                       worker: custom properties per theme
src/css/base.css                         worker: page layout, controls
src/css/keyboard.css                     worker: SVG key styles
src/js/core/registry.js                  worker
src/js/core/errors.js                    worker
src/js/core/storage.js                   worker
src/js/modules/keyboard-mapper.js        worker
src/js/modules/i18n-themes.js            worker
src/js/app.js                            worker: boot and wiring only
```

`src/` alone is the shippable game.

Script order in `index.html`: `registry.js`, `errors.js`, `storage.js`, data files, `keyboard-mapper.js`, `i18n-themes.js`, `app.js`.

`SK.registry` (`core/registry.js`):

```js
addKeyboard(layout)   // called by data files; never throws; no validation here
addLanguage(pack)     // called by data files; never throws; no validation here
keyboards()           // -> array of layouts in registration order
languages()           // -> array of packs in registration order
getKeyboard(id)       // -> layout | null
getLanguage(lang)     // -> pack | null
```

Adding a keyboard or a language later takes one data file and one `<script>` tag, with no change to a module.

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

## 6. UI shell — DOM contract

Order in the document is the order of the table. IDs are used by `app.js` and CSS only.

| ID | Element | Content / behaviour |
|---|---|---|
| `sk-header` | `header` | app title, `data-i18n="app.title"` |
| `sk-mode-nav` | `nav` | `aria-label` from `modes.region`; holds the three mode buttons |
| `sk-mode-learning`, `sk-mode-text`, `sk-mode-computer` | `button` | labels `mode.learning`, `mode.text`, `mode.computer`; all `disabled` in v0.1 |
| `sk-settings` | `section` | `aria-label` from `settings.region`; every `select` and the font size group has a visible label: `settings.language`, `settings.keyboard`, `settings.theme`, `settings.font`, `settings.fontSize` |
| `sk-select-language` | `select` | filled from the registered language packs |
| `sk-select-keyboard` | `select` | filled from the registered layouts |
| `sk-select-theme` | `select` | `light`, `dark`; option text `theme.<id>` |
| `sk-select-font` | `select` | `sans`, `serif`, `mono`; option text `font.<id>` |
| `sk-font-decrease`, `sk-font-increase` | `button` | text `A−` / `A+`, `aria-label` from `settings.fontDecrease` / `settings.fontIncrease`; `disabled` at the limit |
| `sk-font-size` | `output` | current size, e.g. `28 px` |
| `sk-text-panel` | `section` | top, centred, 75% of viewport width (94% below 768 px); `aria-label` from `text.region` |
| `sk-text-display` | `p` | `data-i18n="text.sample"`; the only element affected by font and font size |
| `sk-keyboard` | `div` | `role="img"`, `aria-label` from `keyboard.region`; host of the generated SVG; centred, width `min(100% - 2rem, 1100px)` |
| `sk-status` | `div` | `role="status"`; empty when there is no error, otherwise one `<p>` per error |

- `<html lang="hr" data-theme="light">` in the file; JS updates both attributes. `<html data-sk-ready="true">` is set when boot finishes.
- Visible text comes from language packs only. Exceptions: `<title>`, `<noscript>`, `A−`, `A+`, and error codes.
- No horizontal scrollbar at viewport widths from 360 px up. At 1366×768 everything is visible without vertical scrolling.
- Every control is reachable with Tab and has a visible focus outline.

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

## 10. Module contract: `i18n-themes`

### 10.1 `SK.i18nThemes`

```js
loadLanguage(lang)              // makes a registered pack active, updates <html lang>; throws SkError
isReady()                       // -> boolean; true once a pack is active
t(key)                          // -> string; missing key -> "⟦key⟧" and console.warn
applyTranslations(root)         // applies data-i18n and data-i18n-attr to the descendants of root
applyTheme(themeId)             // sets <html data-theme>
applyFont(fontId)               // sets --sk-text-font
applyFontSize(px)               // clamps, sets --sk-text-size; -> applied integer
getUiState()                    // -> copy of {lang, themeId, fontId, fontSizePx}
init({root, controls})          // controls: {language, theme, font, fontDecrease, fontIncrease, fontSize}
```

- All functions are synchronous. `applyTheme`, `applyFont` and `applyFontSize` update the UI state but do not persist it.
- `init` applies theme, font and size before it loads the language, so they work even if the language pack fails. It fills the three `select` elements and also translates the options inside them.

### 10.2 Markup hooks

- `data-i18n="key"` → sets `textContent`.
- `data-i18n-attr="attr:key"`, several separated by `;` → sets attributes, e.g. `data-i18n-attr="aria-label:keyboard.region"`.
- `<option>` elements for theme and font use `data-i18n`, so a language change updates them.

### 10.3 Values

- Themes: `light`, `dark`. Font size: 16–64 px, step 4.
- Fonts, system stacks only:
  - `sans`: `system-ui, "Segoe UI", Roboto, Arial, sans-serif`
  - `serif`: `Georgia, "Times New Roman", serif`
  - `mono`: `Consolas, "Cascadia Mono", "DejaVu Sans Mono", monospace`

### 10.4 Language pack

Written by the runner; workers do not edit it.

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
    "text.sample": "Gojazni đačić s biciklom drži hmelj i finu vatu u džepu nošnje.",
    "keyboard.region": "Prikaz tipkovnice",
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

A pack is valid if `schemaVersion` is 1 and `strings` is an object with string values only. Keys missing from a pack are not fatal (see `t`).

### 10.5 Behaviour and events

- A user change applies immediately, persists the whole state to `superkeyboard.v1.ui`, then dispatches on `document`:
  - `sk:languagechange` with `detail: {lang}`.
  - `sk:uichange` with `detail: {themeId, fontId, fontSizePx}`.
- The interface language and the keyboard layout are independent settings.

## 11. Boot sequence: `app.js`

1. Add the `sk:error` listener. It keeps every error received and renders the list into `#sk-status`. Render again on `sk:languagechange`.
2. Call `SK.i18nThemes.init(...)` with `root: document.body`. If it throws, report and continue.
3. Call `SK.keyboardMapper.init(...)`. If it throws, report and continue.
4. Render the error list once more, then set `<html data-sk-ready="true">`.

`app.js` contains no layout, language or storage logic.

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

## 13. Planner output: `tasks/plan.json`

```json
{
  "schemaVersion": 1,
  "taskId": "v0.1",
  "steps": [
    {"id": 1, "module": "core", "title": "...", "files": ["src/js/core/registry.js"], "dependsOn": [], "specRefs": ["3", "4"], "notes": "..."}
  ]
}
```

- `id` counts up from 1; `dependsOn` lists only earlier IDs.
- Every worker file of §4 appears in exactly one step; no other file appears. At most 3 files per step.
- `specRefs` holds top-level section numbers. The worker sees only those sections, so list every section it needs.
- `notes` adds hints, never new contracts.
- Suggested steps: `core/` → `themes.css`, `base.css`, `index.html` → `i18n-themes.js` → `keyboard-mapper.js`, `keyboard.css` → `app.js`.

## 14. Acceptance criteria

| ID | Checked by | Criterion |
|---|---|---|
| A1 | runner | every worker file exists; no step changed a file outside its list |
| A2 | runner | data files match §5.3 and §10.4 exactly |
| A3 | runner | every ID of §6 occurs exactly once in `index.html`; every translation key used there exists in the pack |
| A4 | runner | no forbidden pattern in `src/` (see manifest) |
| A5 | runner, headless browser on `file://` | `contract-check.html` reports `PASS` |
| A6 | runner, headless browser on `file://` | `index.html` boots, shows 62 keys and an empty status line |
| A7 | validator | code review against §3 and §6–§12: no contract broken, nothing out of scope added |
| A8 | owner | look and usability at Checkpoint B |

## 15. Stop conditions

The runner stops, records the reason, and waits for the project manager when:

- the same step or check fails twice;
- the layout schema (§5) or the storage contract (§8) would have to change;
- a contract here is contradictory or cannot be implemented as written. An agent signals this by ending its answer with a line `BLOCKED: <reason>`.

After all checks the runner stops at Checkpoint B.

## 16. Runner manifest

```json manifest
{
 "workerFiles": [
  "src/index.html",
  "src/css/themes.css",
  "src/css/base.css",
  "src/css/keyboard.css",
  "src/js/core/registry.js",
  "src/js/core/errors.js",
  "src/js/core/storage.js",
  "src/js/modules/keyboard-mapper.js",
  "src/js/modules/i18n-themes.js",
  "src/js/app.js"
 ],
 "extract": {
  "skills/keyboard-mapper/CONTRACT.md": [
   "3",
   "5",
   "7",
   "8",
   "9",
   "12"
  ],
  "skills/i18n-themes/CONTRACT.md": [
   "3",
   "7",
   "8",
   "10",
   "12"
  ]
 },
 "forbidden": [
  {
   "files": "src/**/*",
   "pattern": "https?://(?!www\\.w3\\.org/2000/svg)",
   "why": "external URL"
  },
  {
   "files": "src/**/*.js",
   "pattern": "innerHTML|insertAdjacentHTML|document\\.write",
   "why": "HTML injection"
  },
  {
   "files": "src/**/*.js",
   "pattern": "keydown|keyup|keypress",
   "why": "input-validator is out of scope"
  },
  {
   "files": "src/js/**/*.js",
   "pattern": "^\\s*(import|export)\\s|\\bimport\\s*\\(|\\bfetch\\s*\\(|XMLHttpRequest|serviceWorker",
   "why": "does not work on file://"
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
   "files": "src/**/*",
   "pattern": "sk-key--(next|pressed|error)|superkeyboard\\.v1\\.(layouts|texts|scores)",
   "why": "reserved name"
  }
 ],
 "html": {
  "file": "src/index.html",
  "pack": "src/data/i18n/hr.js",
  "ids": [
   "sk-header",
   "sk-mode-nav",
   "sk-mode-learning",
   "sk-mode-text",
   "sk-mode-computer",
   "sk-settings",
   "sk-select-language",
   "sk-select-keyboard",
   "sk-select-theme",
   "sk-select-font",
   "sk-font-decrease",
   "sk-font-increase",
   "sk-font-size",
   "sk-text-panel",
   "sk-text-display",
   "sk-keyboard",
   "sk-status"
  ]
 },
 "contractCheck": "specs/acceptance/contract-check.html",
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
