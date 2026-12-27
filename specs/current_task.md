# Task v0.2.1 — Key sounds, stopwatch, character count

- **Status:** `APPROVED`
- **Branch:** `feat/v0.2-typing`
- **Modules in scope:** `i18n-themes` (volume), `scoring-storage` (stopwatch), `input-validator` (event detail)
- **Precedence:** `AGENTS.md` > this spec > `tasks/plan.json`

Status values, set only by the project manager after the owner decides: `DRAFT` (nothing runs) → `APPROVED` (Checkpoint A passed, agents run) → `ACCEPTED` (Checkpoint B passed, branch is merged).

## 1. Scope

v0.2 is finished on this branch but not merged. This task adds to it:

1. A short, quiet sound for every typing key and a different warning sound for a wrong key; a volume control, 0 = off (§6, §7).
2. A stopwatch (§8).
3. The character count, typed and total, under the label "Znakovi" (§9).
4. Fixes: the keyboard fits into low windows (§9), long texts scroll less often (§10), two texts with the same name (§8.3).

**Out of scope — do not implement, stub, or add dependencies for:** speed (WPM/CPS), points, records, sound files, other sounds, pausing the stopwatch by hand.

## 2. Execution rules

- Roles: `planner` → `worker` → `validator`, defined in the repo-root `opencode.json`. Never copy model names or endpoints into any other file. No fallback to cloud models.
- `tools/pipeline.py` (the runner) starts the agents, runs all checks, and does all git work, commits and `reports/` entries.
- A worker edits only the files listed in its step. Existing files are edited in place: keep everything this spec does not change.
- Text files: UTF-8 without BOM, LF. Vanilla HTML/CSS/JS. No npm, no build step, no framework, no external request. No absolute paths.

## 3. Architecture

- The game runs by opening `src/index.html` through `file://`. Classic scripts with `<script defer>`; no ES modules, no `fetch()`, no service worker.
- One global, `SK`. Each JS file is a strict-mode IIFE that adds exactly one property. New in this task: `SK.sound`. `app.js` adds none.

```js
(function (SK) {
  "use strict";
  // ...
})(window.SK = window.SK || {});
```

- Modules never use each other and never look up elements by ID. They may use `SK.storage`, `SK.registry` and `SK.errors`. `app.js` passes elements in and connects everything through DOM events on `document`.
- Only `core/sound.js` uses the Web Audio API. Only `scoring-storage` measures time. Colour literals only in `themes.css`. No `innerHTML`.

## 4. Files

```text
src/data/i18n/hr.js                      runner, copied from §11; workers do not edit it
src/js/modules/input-validator.js        worker, edit: §5
src/js/core/sound.js                     worker, new: §6
src/js/modules/i18n-themes.js            worker, edit: §7
src/js/modules/scoring-storage.js        worker, edit: §8
src/index.html                           worker, edit: §9
src/css/base.css                         worker, edit: §9
src/js/core/text-view.js                 worker, edit: §10.1
src/js/app.js                            worker, edit: §10.2
```

In `index.html`, `sound.js` is loaded directly after `text-view.js`.

## 5. `input-validator`: new field `kind`

The `detail` of `sk:typingchange` gets one more field, `kind`. `session` and `key` stay as they are.

| `kind` | When |
|---|---|
| `new` | after `init`, restart, mode change and `setText` |
| `char` | a character was typed, right or wrong (`key` is not `null`) |
| `backspace` | Backspace removed a character |
| `end` | Enter finished a text that still has errors |

## 6. `SK.sound` (`core/sound.js`)

```js
setVolume(percent)   // 0–100; anything that is not a number is ignored; start value 50
play(name)           // "key" | "error"
```

- `play` never throws. It does nothing at volume 0, for an unknown name, or without `window.AudioContext`.
- Create one `new window.AudioContext()` at the first audible `play` and keep it. Browsers allow this only after a key press or click, so never create it earlier. If `state` is `suspended`, call `resume()` and catch a rejected promise.
- A sound is one oscillator into one gain node into `destination`, with new nodes for every call. Fast typing plays overlapping sounds; do not wait for the previous one.
- With `t = context.currentTime` and `v = volume / 100`, use exactly these values:

| | `key` | `error` |
|---|---|---|
| `oscillator.type` | `triangle` | `triangle` |
| `frequency.setValueAtTime(…, t)` | 1400 | 220 |
| `frequency.exponentialRampToValueAtTime(…)` | 700 at `t + 0.03` | 150 at `t + 0.18` |
| `gain.setValueAtTime(…, t)` | 0.0001 | 0.0001 |
| `gain.exponentialRampToValueAtTime(…)`, attack | `0.25 * v` at `t + 0.003` | `0.5 * v` at `t + 0.003` |
| `gain.exponentialRampToValueAtTime(…)`, decay | 0.0001 at `t + 0.04` | 0.0001 at `t + 0.2` |
| `start(t)`, `stop(…)` | `t + 0.05` | `t + 0.21` |

## 7. `i18n-themes`: volume

- `superkeyboard.v1.ui` gets one more field: `volume`, integer 0–100, default 50. Stored objects without it stay valid; `SK.storage.readState` already gives a missing field its default without an error.
- New function `applyVolume(percent)`: rounds and clamps to 0–100, updates the UI state, does not persist, returns the applied integer. It makes no sound.
- `getUiState()` and the `detail` of `sk:uichange` also contain `volume`.
- `init`: `controls.volume` is an `<input type="range">` and may be missing. Set its `value` from the state. On its `change` event: `applyVolume`, persist, dispatch `sk:uichange`.

## 8. `scoring-storage`: stopwatch

Everything about texts stays as it is, except §8.3.

### 8.1 New functions of `SK.scoringStorage`

```js
formatTime(ms, tenths = false)      // -> string; pure
initStopwatch({output, now})        // -> {elapsed()}; now is optional, default () => performance.now()
```

- `formatTime`: `m:ss`, rounded down, e.g. `0:00`, `1:05`, `12:34`. With `tenths`: `0:42,3`, also rounded down. Negative or not a number → like 0.
- `elapsed()`: milliseconds, also after the end.

### 8.2 Behaviour

`initStopwatch` shows `0:00` in `output.textContent` and listens to `sk:typingchange` on `document`:

| `detail.kind` | Reaction |
|---|---|
| `new` | stop, set to 0, show `0:00` |
| `char` | if the stopwatch is at 0 and not running: start. The first typed character starts it, right or wrong |
| any | after the row above: if `session.done` is true, stop and show the final time with tenths |

- While it runs, refresh `output` every 200 ms with `setInterval`, without tenths. Clear the interval when it stops.
- Backspace and changes of settings do not stop it. It does not pause when the text field loses the focus.
- Measure with the difference of two `now()` values, not by counting intervals.

### 8.3 Fix in `pickText`

If more than one text is in range but all of them are called `lastName` (same file name in different subfolders), choose among all of them instead of returning `null`.

## 9. Page: `index.html`, `base.css`

| ID | Element | Content / behaviour |
|---|---|---|
| `sk-volume` | `input` | new, in `#sk-settings`, last control; `type="range"`, `min="0"`, `max="100"`, `step="10"`; visible label `settings.volume`; about 6rem wide |
| `sk-time` | `span` | new, first in `#sk-typing-bar`; `role="timer"`; after a visible label `typing.time` (a `span`, not a `<label>`) |

- `#sk-time`, `#sk-progress` and `#sk-errors` are the most important values of `#sk-typing-bar`: about 1.25rem, weight 600, `font-variant-numeric: tabular-nums`, with a minimum width so that the row does not jump while numbers change.
- `#sk-keyboard` also fits into low windows. New width: `min(100% - 2rem, calc(1100px * var(--sk-keyboard-scale, 0.75)), max(30rem, calc((100dvh - 425px) * 3)))`.
- All other elements, IDs and rules stay as they are.

## 10. Core and wiring

### 10.1 Fix in `SK.textView.follow`

The comparison with the middle half of `scroller` must use the position of the current cell relative to the visible area of `scroller`: `cellRect.top - scrollerRect.top`, without adding `scrollTop`. Today `scrollTop` is included, so the text moves at every new line. After the fix it moves only when the cell leaves the middle half. The new `scrollTop` is the old one plus the distance of the cell from the centre, limited to the scroll range.

### 10.2 `app.js`

1. After `SK.i18nThemes.init`: `SK.sound.setVolume(getUiState().volume)`. Pass `volume: #sk-volume` in its `controls`.
2. Before `SK.inputValidator.init`: `SK.scoringStorage.initStopwatch({output: #sk-time})`; if it throws, report the error and continue.
3. `sk:typingchange`: `kind` `char` → `play(key.correct ? "key" : "error")`; `kind` `backspace` or `end` → `play("key")`; `new` → no sound.
4. `sk:uichange`: if `detail.volume` differs from the last volume, `setVolume(detail.volume)` and `play("key")` as a sample.

`app.js` contains no sound, time, typing, text or storage logic.

## 11. Language pack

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
    "settings.volume": "Glasnoća",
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
    "typing.time": "Vrijeme",
    "typing.progress": "Znakovi",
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

## 12. Planner output: `tasks/plan.json`

Replace the old plan completely.

```json
{
  "schemaVersion": 1,
  "taskId": "v0.2.1",
  "steps": [
    {"id": 1, "module": "core", "title": "...", "files": ["src/js/core/sound.js"], "dependsOn": [], "specRefs": ["3", "6"], "notes": "..."}
  ]
}
```

- `id` counts up from 1; `dependsOn` lists only earlier IDs.
- Every worker file of §4 appears in exactly one step; no other file appears. At most 3 files per step.
- `specRefs` holds top-level section numbers. The worker sees only those sections, so list every section it needs.
- `notes` adds hints, never new contracts.
- Suggested steps: `sound.js` → `input-validator.js`, `text-view.js` → `i18n-themes.js` → `scoring-storage.js` → `index.html`, `base.css` → `app.js`.

## 13. Acceptance criteria

| ID | Checked by | Criterion |
|---|---|---|
| A1 | runner | every step changed all its files and no other file |
| A2 | runner | every ID in the manifest occurs exactly once in `index.html`; every translation key used there exists in the pack |
| A3 | runner | no forbidden pattern in `src/` (see manifest) |
| A4 | runner, headless browser on `file://` | `contract-check.html`: all earlier and all new unit checks pass |
| A5 | runner, headless browser on `file://` | `app-test.js` inside the real `index.html`: all earlier checks, sounds, stopwatch |
| A6 | runner, headless browser on `file://` | `index.html` boots with 62 keys and an empty status line |
| A7 | validator | code review against §3 and §5–§10: no contract broken, nothing out of scope added |
| A8 | owner | sound, volume, stopwatch and look at Checkpoint B |

## 14. Stop conditions

The runner stops, records the reason, and waits for the project manager when:

- the same step or check fails twice;
- a storage key would have to change in a way that §7 does not describe;
- a contract here, or a test in `specs/acceptance/`, is contradictory or cannot be met as written. An agent signals this by ending its answer with a line `BLOCKED: <reason>`.

After all checks the runner stops at Checkpoint B.

## 15. Runner manifest

```json manifest
{
 "workerFiles": [
  "src/js/modules/input-validator.js",
  "src/js/core/text-view.js",
  "src/js/core/sound.js",
  "src/js/modules/i18n-themes.js",
  "src/js/modules/scoring-storage.js",
  "src/index.html",
  "src/css/base.css",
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
  "10"
 ],
 "extract": {
  "skills/input-validator/CONTRACT-v0.2.1.md": [
   "5"
  ],
  "skills/i18n-themes/CONTRACT-v0.2.1.md": [
   "6",
   "7"
  ],
  "skills/scoring-storage/CONTRACT-v0.2.1.md": [
   "8"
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
  },
  {
   "files": "src/js/**/*.js",
   "pattern": "Date\\.now|new Date|new Audio\\b",
   "why": "use performance.now() and SK.sound"
  },
  {
   "files": [
    "src/js/app.js",
    "src/js/core/*.js",
    "src/js/modules/[!s]*.js"
   ],
   "pattern": "performance\\.now|setInterval",
   "why": "only scoring-storage measures time"
  },
  {
   "files": [
    "src/js/app.js",
    "src/js/core/[!s]*.js",
    "src/js/core/storage.js",
    "src/js/modules/*.js"
   ],
   "pattern": "AudioContext|createOscillator",
   "why": "only core/sound.js makes sound"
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
   "sk-time",
   "sk-progress",
   "sk-errors",
   "sk-restart",
   "sk-new-text",
   "sk-text-info",
   "sk-hint",
   "sk-load-info",
   "sk-keyboard",
   "sk-status",
   "sk-volume"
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
