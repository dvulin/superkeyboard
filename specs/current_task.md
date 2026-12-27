# Task v0.2.2 — Live CPS, logo, wide settings bar

- **Status:** `APPROVED`
- **Branch:** `feat/v0.2-typing`
- **Modules in scope:** `scoring-storage` (CPS), page layout
- **Precedence:** `AGENTS.md` > this spec > `tasks/plan.json`

Status values, set only by the project manager after the owner decides: `DRAFT` (nothing runs) → `APPROVED` (Checkpoint A passed, agents run) → `ACCEPTED` (Checkpoint B passed, branch is merged).

## 1. Scope

v0.2.1 is finished on this branch but not merged. This task adds to it:

1. CPS, correct characters per second, live while typing (§5).
2. The logo in the page header and as the browser tab icon (§6).
3. A settings bar that is almost as wide as the window and wraps cleanly on every screen size (§6).

**Out of scope — do not implement, stub, or add dependencies for:** WPM, points, records, charts, a moving average, a logo per theme, new settings, changes to any storage key.

## 2. Execution rules

- Roles: `planner` → `worker` → `validator`, defined in the repo-root `opencode.json`. Never copy model names or endpoints into any other file. No fallback to cloud models.
- `tools/pipeline.py` (the runner) starts the agents, runs all checks, and does all git work, commits and `reports/` entries.
- A worker edits only the files listed in its step. Existing files are edited in place: keep everything this spec does not change.
- Text files: UTF-8 without BOM, LF. Vanilla HTML/CSS/JS. No npm, no build step, no framework, no external request. No absolute paths.

## 3. Architecture

- The game runs by opening `src/index.html` through `file://`. Classic scripts with `<script defer>`; no ES modules, no `fetch()`, no service worker.
- One global, `SK`. Modules never use each other and never look up elements by ID. `app.js` passes elements in and connects everything through DOM events on `document`.
- Only `scoring-storage` measures time. Colour literals only in `themes.css` and in the logo file. No `innerHTML`.

## 4. Files

```text
src/img/logo.svg                         runner, copied from §8; workers do not edit it
src/data/i18n/hr.js                      runner, copied from §8; workers do not edit it
src/js/modules/scoring-storage.js        worker, edit: §5
src/index.html                           worker, edit: §6
src/css/base.css                         worker, edit: §6
src/js/app.js                            worker, edit: §7
```

## 5. `scoring-storage`: CPS

### 5.1 Functions of `SK.scoringStorage`

```js
cps(session, ms)                            // -> number; new; pure
formatCps(value)                            // -> string; new; pure
initStopwatch({output, cpsOutput, now})     // cpsOutput is new and optional
```

- `cps`: number of positions `i < typed.length` with `typed[i] === chars[i]`, divided by the seconds `ms / 1000`. `0` if `ms` is not greater than 0. In `strict` every entry of `typed` is correct; in `free` wrong characters do not count until they are corrected.
- `formatCps`: rounded to one decimal, always with one decimal and a comma: `0,0`, `3,4`, `12,0`. Negative or not a finite number → `0,0`.

### 5.2 Behaviour in `initStopwatch`

The stopwatch itself does not change. In addition, `cpsOutput.textContent` shows `formatCps(cps(session, elapsed))`, with the session of the last `sk:typingchange`:

| When | `cpsOutput` |
|---|---|
| at the start and on `kind` `new` | `0,0` |
| while it runs | refreshed on every `sk:typingchange` and at every 200 ms refresh of the time; `0,0` as long as less than 1000 ms have passed, because the value jumps too much before that |
| when `session.done` becomes true | the final value, also below 1000 ms; it stays until `new` |

It is the average since the first key, so it falls while the player pauses.

## 6. Page: `index.html`, `base.css`

### 6.1 Logo

- In `<head>`: `<link rel="icon" type="image/svg+xml" href="img/logo.svg">`.
- `#sk-top`: left a new `div.sk-brand` with `<img id="sk-logo" src="img/logo.svg" alt="">` and the existing `#sk-header` next to it, vertically centred; right the mode buttons, as today. Logo height 36px, width automatic. `alt` is empty because the title stands next to it.
- `#sk-top` is as wide as `#sk-settings`.

### 6.2 Settings bar

- `#sk-settings` fills at least 95% of the window width at every window size, without a maximum width and without a horizontal scrollbar.
- Every direct child of `#sk-settings` is either a `div.sk-field` or `#sk-font-size-group`. A `sk-field` holds exactly one label and its control; for the folder it holds the hidden input and its label. Order, IDs, labels and attributes of all controls stay as they are.
- `sk-field` never breaks inside; the bar wraps only between fields. Column gap `clamp(0.75rem, 1.5vw, 2rem)`, small row gap, content centred.
- On wide screens the fields use one row if they fit, otherwise as few rows as possible.

### 6.3 Typing bar

| ID | Element | Content / behaviour |
|---|---|---|
| `sk-cps` | `output` | new, directly after `#sk-progress`; e.g. `3,4`; after a visible label `typing.cps`; same size and weight as `#sk-time`, `#sk-progress`, `#sk-errors`, with a minimum width so that the row does not jump |

All labels in `#sk-typing-bar` look the same. Today the label of the time is darker than the others.

## 7. `app.js`

Pass `cpsOutput: #sk-cps` to `SK.scoringStorage.initStopwatch`. Nothing else changes.

## 8. Data files

Written by the runner; workers do not edit them.

```svg file=src/img/logo.svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect x="50" y="6" width="44" height="44" rx="10" fill="#4c97f0" opacity="0.4"/>
  <rect x="30" y="18" width="52" height="52" rx="12" fill="#4c97f0" opacity="0.7"/>
  <rect x="6" y="32" width="62" height="62" rx="14" fill="#0b63ce"/>
  <path d="M50 50C46 44 26 43 26 54C26 65 50 60 50 72C50 83 29 83 24 75" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
</svg>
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
    "typing.cps": "CPS",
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

## 9. Planner output: `tasks/plan.json`

Replace the old plan completely.

```json
{
  "schemaVersion": 1,
  "taskId": "v0.2.2",
  "steps": [
    {"id": 1, "module": "scoring-storage", "title": "...", "files": ["src/js/modules/scoring-storage.js"], "dependsOn": [], "specRefs": ["3", "5"], "notes": "..."}
  ]
}
```

- `id` counts up from 1; `dependsOn` lists only earlier IDs.
- Every worker file of §4 appears in exactly one step; no other file appears. At most 3 files per step.
- `specRefs` holds top-level section numbers. The worker sees only those sections, so list every section it needs.
- `notes` adds hints, never new contracts.
- Suggested steps: `scoring-storage.js` → `index.html`, `base.css` → `app.js`.

## 10. Acceptance criteria

| ID | Checked by | Criterion |
|---|---|---|
| A1 | runner | every step changed all its files and no other file |
| A2 | runner | every ID in the manifest occurs exactly once in `index.html`; every translation key used there exists in the pack |
| A3 | runner | no forbidden pattern in `src/` (see manifest) |
| A4 | runner, headless browser on `file://` | `contract-check.html`: all earlier and all new unit checks pass |
| A5 | runner, headless browser on `file://` | `app-test.js` inside the real `index.html`: all earlier checks, CPS, logo, settings bar |
| A6 | runner, headless browser on `file://` | `index.html` boots with 62 keys and an empty status line |
| A7 | validator | code review against §3 and §5–§7: no contract broken, nothing out of scope added |
| A8 | owner | look and CPS at Checkpoint B |

## 11. Stop conditions

The runner stops, records the reason, and waits for the project manager when:

- the same step or check fails twice;
- a storage key would have to change;
- a contract here, or a test in `specs/acceptance/`, is contradictory or cannot be met as written. An agent signals this by ending its answer with a line `BLOCKED: <reason>`.

After all checks the runner stops at Checkpoint B.

## 12. Runner manifest

```json manifest
{
 "workerFiles": [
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
  "7"
 ],
 "extract": {
  "skills/scoring-storage/CONTRACT-v0.2.2.md": [
   "5"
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
   "sk-logo",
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
   "sk-cps",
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
