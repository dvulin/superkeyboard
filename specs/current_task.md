# Task v0.1 — Project skeleton, HR QWERTZ layout, UI shell

- **Status:** `DRAFT` — awaiting Checkpoint A. Agents must not start unless this line reads `APPROVED`.
- **Branch:** `feat/v0.1-skeleton` (create from `main`; no merge, no push)
- **Modules in scope:** `keyboard-mapper`, `i18n-themes`
- **Precedence:** `AGENTS.md` > this spec > `tasks/plan.json`

## 1. Scope

**In scope**

1. Folder structure (§4).
2. Keyboard layout JSON schema v1 and the canonical Croatian QWERTZ ISO layout (§5).
3. Static UI shell: header, mode buttons (inactive), settings bar, text panel, SVG keyboard, status line (§6).
4. Contracts and implementation of `keyboard-mapper` (§9) and `i18n-themes` (§10).

**Out of scope — do not implement, stub, or add dependencies for**

- Scoring, WPM/CPS, records; sound and volume; keyboard mapping from an image.
- `input-validator` (no `keydown`/`keyup` listeners anywhere), `lookahead-engine`, `scoring-storage`.
- EN/DE/ES language packs, layout editor, custom colour pickers, text length and scroll speed, hand overlay, service worker.

## 2. Execution rules

- Roles: `planner` → `worker` → `validator`. Model names, providers and endpoints are resolved **only** from `opencode.json` (global OpenCode config, or a repo-root override if one exists). Never copy them into any repo file. No fallback to cloud models.
- Preconditions: status is `APPROVED` and `git status --short` prints nothing. Otherwise stop and report.
- One commit per plan step. Stage explicit paths only; never `git add -A` or `git add .`.
- After each step append `[x] step <n> <sha> <one line>` to `reports/v0.1-handoff.md`.
- All text files: UTF-8 without BOM, LF. Write files with the Edit/Write tool only, never through PowerShell output.
- Runtime code: vanilla HTML/CSS/JS. No npm, no build step, no framework, no CDN, no web fonts, no external request.
- No absolute or user-specific paths in any file.

## 3. Architecture decisions

| ID | Decision | Reason |
|---|---|---|
| AD-1 | Native ES modules plus `fetch()` for JSON, served over `http://127.0.0.1:8137/`. Opening `index.html` through `file://` is not supported. | Browsers block module scripts and `fetch()` on `file://`. Localhost needs no internet and is a secure context, so a later version can add a service worker for installable offline use. |
| AD-2 | All URLs inside `src/` are relative (`new URL(..., import.meta.url)` in JS). | Works from any sub-path, e.g. static hosting. |
| AD-3 | Shared persistence helper `core/storage.js`; each module owns its own `localStorage` key. | `scoring-storage` does not exist yet and will reuse the helper later. |
| AD-4 | Modules never import each other and never look up elements by ID. `app.js` passes elements in; modules communicate through DOM events on `document`. | Modules stay replaceable. |
| AD-5 | Dev server is `tools/serve.py`, run with `uv run --script tools/serve.py`. It has no dependencies and creates no `.venv` in the repo. | `tools/gis`, named in `AGENTS.md`, does not exist in this repo. Do not create it. |

## 4. Folder structure

```text
specs/current_task.md
tasks/plan.json                      planner output (§13)
reports/.gitkeep                     everything else in reports/ is ignored
skills/keyboard-mapper/SKILL.md      copy of §5.1, §5.2, §9
skills/i18n-themes/SKILL.md          copy of §10
tools/serve.py
src/index.html
src/css/base.css                     page layout, controls
src/css/themes.css                   CSS custom properties per theme
src/css/keyboard.css                 SVG key styles
src/js/app.js                        boot and wiring only
src/js/core/errors.js
src/js/core/storage.js
src/js/modules/keyboard-mapper.js
src/js/modules/i18n-themes.js
src/data/keyboards/index.json
src/data/keyboards/hr-qwertz-iso.json
src/data/i18n/index.json
src/data/i18n/hr.json
src/dev/contract-check.html
src/dev/contract-check.js
```

- `skills/` holds one contract file per game module, so a worker loads only the contract it needs. The contracts outlive this spec, which the next task overwrites.
- Append to `.gitignore`: `reports/*` and `!reports/.gitkeep`. Change nothing else in that file.

**`tools/serve.py`** — Python standard library only, with a PEP 723 header (`requires-python = ">=3.11"`, `dependencies = []`).

- Serves `src/`, resolved relative to the script file. Binds to `127.0.0.1` only. Default port 8137, override with `--port`.
- Sets `Content-Type` explicitly for `.html`, `.css`, `.js`, `.json`, `.svg` (with `charset=utf-8`). Do not rely on `mimetypes`: on Windows it reads the registry and can return a type that blocks ES modules.
- Sends `Cache-Control: no-store`.
- If the port is taken: print the reason and exit with code 1. Never switch ports automatically, because `localStorage` is bound to the origin, port included.

## 5. Keyboard layout schema v1

### 5.1 Fields

Layout object:

| Field | Type | Rule |
|---|---|---|
| `schemaVersion` | integer | exactly `1` |
| `id` | string | `^[a-z0-9-]+$`, equals the file name without `.json` |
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

### 5.3 Canonical data: `src/data/keyboards/hr-qwertz-iso.json`

Copy verbatim. Source: Windows layout KBDCR (Croatian/Slovenian). Code points that must not be confused: `đ` U+0111 and `Đ` U+0110 (not `ð` U+00F0 / `Ð` U+00D0).

```json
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
```

Expected facts, used by the contract check:

- 62 keys: 49 `char`, 8 `modifier`, 5 `control`. Total key area 75 square units, no gaps.
- Character index (§9.2) has 114 entries.
- `<` and `>` exist twice. The index must return `IntlBackslash`, not `Comma`/`Period` with AltGr.

### 5.4 Registry: `src/data/keyboards/index.json`

```json
{
  "schemaVersion": 1,
  "default": "hr-qwertz-iso",
  "layouts": [
    {"id": "hr-qwertz-iso", "file": "hr-qwertz-iso.json", "name": "Hrvatska QWERTZ (ISO)", "lang": "hr"}
  ]
}
```

Adding a keyboard later must require only a new JSON file and a registry entry, with no JS change.

## 6. UI shell — DOM contract

Order in the document is the order of the table. IDs are used by `app.js` and CSS only.

| ID | Element | Content / behaviour |
|---|---|---|
| `sk-header` | `header` | app title, `data-i18n="app.title"` |
| `sk-mode-nav` | `nav` | `aria-label` from `modes.region`; holds the three mode buttons |
| `sk-mode-learning`, `sk-mode-text`, `sk-mode-computer` | `button` | labels `mode.learning`, `mode.text`, `mode.computer`; all `disabled` in v0.1 |
| `sk-settings` | `section` | `aria-label` from `settings.region`; every `select` and the font size group has a visible label: `settings.language`, `settings.keyboard`, `settings.theme`, `settings.font`, `settings.fontSize` |
| `sk-select-language` | `select` | filled from the i18n registry |
| `sk-select-keyboard` | `select` | filled from the keyboard registry |
| `sk-select-theme` | `select` | `light`, `dark`; option text `theme.<id>` |
| `sk-select-font` | `select` | `sans`, `serif`, `mono`; option text `font.<id>` |
| `sk-font-decrease`, `sk-font-increase` | `button` | text `A−` / `A+`, `aria-label` from `settings.fontDecrease` / `settings.fontIncrease`; `disabled` at the limit |
| `sk-font-size` | `output` | current size, e.g. `28 px` |
| `sk-text-panel` | `section` | top, centred, 75% of viewport width (94% below 768 px); `aria-label` from `text.region` |
| `sk-text-display` | `p` | `data-i18n="text.sample"`; the only element affected by font and font size |
| `sk-keyboard` | `div` | `role="img"`, `aria-label` from `keyboard.region`; host of the generated SVG; centred, width `min(100% - 2rem, 1100px)` |
| `sk-status` | `div` | `role="status"`; empty when there is no error |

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
| `sk-key--homing` | `g` | from `homing`; short bar at the bottom of the key |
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
- One field missing or invalid (including an ID that is not in the registry): use the default for that field only, report `SK-LS-002` naming the field.
- Write the whole object only after a user change. Never overwrite an invalid stored value on load.
- `localStorage` throws: keep state in memory, report `SK-LS-001` once per page load.

`core/storage.js` — neither function throws:

```js
/** @param {Object<string,{default:*, isValid:(v:*)=>boolean}>} fields */
export function readState(key, fields)   // -> object with every field set
export function writeState(key, state)   // adds schemaVersion: 1; -> boolean
```

## 9. Module contract: `keyboard-mapper`

### 9.1 Exports

```js
export async function loadRegistry()            // -> registry object (§5.4)
export async function loadLayout(layoutId)      // -> validated, frozen Layout; rejects with SkError
export function validateLayout(raw)             // -> {ok: boolean, errors: string[]}; pure; never throws
export function buildCharIndex(layout)          // -> Map<string, CharTarget>; pure
export function findChar(index, char)           // -> CharTarget | null; NFC-normalises char
export function renderKeyboard(layout, host)    // -> SVGSVGElement; replaces host content
export function getKeyElement(host, code)       // -> SVGGElement | null
export async function init({host, select})      // -> {layout, charIndex}
```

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

- `init`: load registry, read `superkeyboard.v1.keyboard`, fill `select`, load and render the layout.
- On `select` change: load, render, persist, then dispatch `sk:layoutchange` on `document` with `detail: {layoutId}`. If loading fails, keep the previous keyboard, restore the previous `select` value, report the error.

## 10. Module contract: `i18n-themes`

### 10.1 Exports

```js
export async function loadLanguage(lang)        // loads the pack and makes it active; rejects with SkError
export function t(key)                          // -> string; missing key -> "⟦key⟧" and console.warn
export function applyTranslations(root)         // applies data-i18n and data-i18n-attr inside root
export function applyTheme(themeId)             // sets <html data-theme>
export function applyFont(fontId)               // sets --sk-text-font
export function applyFontSize(px)               // clamps, sets --sk-text-size; -> applied integer
export function getUiState()                    // -> copy of {lang, themeId, fontId, fontSizePx}
export async function init({root, controls})    // controls: {language, theme, font, fontDecrease, fontIncrease, fontSize}
```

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

### 10.4 Language registry and pack

`src/data/i18n/index.json`:

```json
{
  "schemaVersion": 1,
  "default": "hr",
  "languages": [
    {"id": "hr", "file": "hr.json", "name": "Hrvatski"}
  ]
}
```

`src/data/i18n/hr.json` — copy verbatim:

```json
{
  "schemaVersion": 1,
  "lang": "hr",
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
```

A pack is valid if `schemaVersion` is 1, `lang` equals the requested ID, and `strings` is an object with string values. Keys missing from a pack are not fatal (see `t`).

### 10.5 Behaviour and events

- Every user change applies immediately, persists to `superkeyboard.v1.ui`, then dispatches on `document`:
  - `sk:languagechange` with `detail: {lang}`; `<html lang>` is updated first.
  - `sk:uichange` with `detail: {themeId, fontId, fontSizePx}`.
- The interface language and the keyboard layout are independent settings.

## 11. Boot sequence: `app.js`

1. Add the `sk:error` listener that writes to `#sk-status`.
2. `await i18nThemes.init(...)`. On failure report and continue.
3. `await keyboardMapper.init(...)`. On failure report and continue.
4. Set `<html data-sk-ready="true">`.

`app.js` contains no layout, language or storage logic.

## 12. Errors

`core/errors.js` exports `class SkError extends Error` with `code` and `detail`, and `reportError(err)`, which dispatches `sk:error` on `document` with `detail: {code, detail}`.

Status line format: `<translated message> [<code>] <detail>`. If no language pack is loaded: `[<code>] <detail>`. `detail` is a short technical cause, e.g. `HTTP 404 hr-qwertz-iso.json`.

| Code | Cause | Message key |
|---|---|---|
| `SK-KB-001` | keyboard registry or layout: unknown ID, fetch failed, or invalid JSON | `error.layoutLoad` |
| `SK-KB-002` | layout breaks V1–V9; `detail` holds the first error and the total count | `error.layoutInvalid` |
| `SK-I18N-001` | language registry or pack: unknown ID, fetch failed, or invalid JSON | `error.languageLoad` |
| `SK-I18N-002` | pack is invalid (§10.4) | `error.languageInvalid` |
| `SK-LS-001` | `localStorage` is not available | `error.storageWrite` |
| `SK-LS-002` | stored settings are invalid | `error.storageRead` |

## 13. Planner output: `tasks/plan.json`

```json
{
  "schemaVersion": 1,
  "taskId": "v0.1",
  "specPath": "specs/current_task.md",
  "steps": [
    {"id": 1, "module": "core", "title": "...", "files": ["..."], "dependsOn": [], "specRefs": ["§4"], "acceptance": ["A1"]}
  ]
}
```

- `files` lists every file the step may touch. A worker changes no other file.
- The plan refers to contracts by section number and does not redefine them.
- Suggested order: folders and `.gitignore` → `serve.py` → data files → `core/` → `index.html`, `base.css`, `themes.css` → `i18n-themes` → `keyboard-mapper`, `keyboard.css` → `app.js` → contract check → `skills/`.

## 14. Acceptance criteria

`[S]` = static, checked by `validator`. `[B]` = needs a browser. If `validator` cannot run a browser it reports `[B]` items as `PENDING-OWNER`, never as passed.

| ID | Type | Criterion |
|---|---|---|
| A1 | S | All files of §4 exist; the branch adds no other files and changes no existing file except `.gitignore` |
| A2 | S | All JSON files parse; `hr-qwertz-iso.json`, `hr.json` and both `index.json` files are deep-equal to the blocks in this spec |
| A3 | S | All IDs of §6 occur exactly once in `index.html` |
| A4 | S | No `http://` or `https://` in `src/` except the SVG namespace; no colour literals outside `themes.css`; no `innerHTML`; no `keydown`/`keyup` |
| A5 | S | No reserved class or reserved storage key is used; no model name or model endpoint appears in `src/`, `tools/`, `skills/`, `tasks/` |
| A6 | B | `/dev/contract-check.html` shows `PASS` for all checks below |
| A7 | B | `/` shows the text panel at the top and the keyboard below it, with `Š Đ Č Ć Ž` in the right places and no console errors |
| A8 | B | Theme, font and font size change immediately and survive a reload |
| A9 | B | With the internet disconnected and `serve.py` running, everything still works |
| A10 | B | With `superkeyboard.v1.ui` set to `{`, the page loads with defaults and `#sk-status` shows `SK-LS-002` |

`contract-check.js` imports the real modules and writes `PASS n/n` or `FAIL k/n`, then one line per check, into `<pre id="sk-check-result">`. It saves and restores both storage keys. Checks:

1. Canonical layout is valid; key and role counts match §5.3.
2. One broken copy of the layout per rule V1–V9; `validateLayout` reports that rule ID each time.
3. Index size is 114; every letter of `abcčćdđefghijklmnoprsštuvzž` is found in lower and upper case.
4. `z` → `KeyY`/`base`; `y` → `KeyZ`/`base`; `Đ` → `BracketRight`/`shift`; `@` → `KeyV`/`altgr`; `<` → `IntlBackslash`/`base`; `>` → `IntlBackslash`/`shift`; `„` → `null`; decomposed `c` + U+030C → `Semicolon`/`base`.
5. Every character of `text.sample` is in the index.
6. Rendered key and legend counts match §9.3.
7. Every `data-i18n` and `data-i18n-attr` key in `index.html` and every message key of §12 exists in `hr.json`.
8. `applyFontSize` clamps 10 → 16 and 99 → 64.
9. Storage rules of §8: missing key, unreadable JSON, one invalid field.

## 15. Stop conditions

Stop, write the reason to `reports/checkpoint_summary.md`, and wait for the owner when:

- the same defect fails twice;
- the layout schema (§5) or the storage contract (§8) would have to change;
- a contract in this spec is contradictory or cannot be implemented as written;
- a configured model or endpoint is not reachable.

When all steps are done, `validator` writes `reports/checkpoint_summary.md`: changed files, result per acceptance ID, how to test, open issues. Then stop at Checkpoint B.
