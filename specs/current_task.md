# Task v0.2.3 — WPM, tooltips, exact stopwatch, still buttons

- **Status:** `ACCEPTED`
- **Branch:** `feat/v0.2-typing`
- **Modules in scope:** `scoring-storage` (WPM, stopwatch), `core/tooltip` (new), page layout
- **Precedence:** `AGENTS.md` > this spec > `tasks/plan.json`

Status values, set only by the project manager after the owner decides: `DRAFT` (nothing runs) → `APPROVED` (Checkpoint A passed, agents run) → `ACCEPTED` (Checkpoint B passed, branch is merged).

## 1. Scope

v0.2.2 is finished on this branch but not merged. This task adds to it:

1. WPM, words per minute, live next to CPS (§5).
2. The stopwatch measures exactly from the first to the last key (§5).
3. Tooltips that explain every option, button and abbreviation (§6, §7).
4. Bug fix: "Ispočetka" and "Novi tekst" ignore the first mouse click (§7.3).

**Out of scope — do not implement, stub, or add dependencies for:** points, records, charts, a moving average, tooltips on the drawn keyboard, a setting that turns tooltips off, changes to any storage key.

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
src/data/i18n/hr.js                      runner, copied from §9; workers do not edit it
src/js/modules/scoring-storage.js        worker, edit: §5
src/js/core/tooltip.js                   worker, new: §6
src/index.html                           worker, edit: §7
src/css/base.css                         worker, edit: §7
src/js/app.js                            worker, edit: §8
```

## 5. `scoring-storage`: WPM and the stopwatch

### 5.1 Functions of `SK.scoringStorage`

```js
wpm(session, ms)                                       // -> number; new; pure
formatWpm(value)                                       // -> string; new; pure
initStopwatch({output, cpsOutput, wpmOutput, now})     // wpmOutput is new and optional
```

- `wpm`: one word is 5 correct characters, so `cps(session, ms) * 60 / 5`.
- `formatWpm`: rounded to a whole number, no unit: `0`, `41`. Negative or not a finite number → `0`.
- `wpmOutput` shows `formatWpm(wpm(session, elapsed))` at exactly the same moments as `cpsOutput` shows CPS, and `0` whenever `cpsOutput` shows `0,0` because of the start, `new` or the first second.

### 5.2 Stopwatch: from the first key to the last key

`full` means: `session.done` is true, or `session.typed.length >= session.chars.length`. This replaces `session.done` as the stop condition:

| Event | Stopwatch |
|---|---|
| `kind` `new` | stop, back to 0, as today |
| `char` while at 0 | start, as today; a wrong first key starts it too |
| after any event the session is `full`, and it runs | stop at this moment; show the final time with tenths, the final CPS and the final WPM |
| after any event the session is `full`, and it is already stopped | the end moment does not change; refresh the outputs. So `Enter` at the end of a `free` text adds no time |
| after a `backspace` the session is not `full` any more | run again, as if it had never stopped: elapsed is again `now` minus the moment of the **first** key; the time is shown without tenths again |

- The final values stay until `new` or until it runs again.
- Register the `sk:typingchange` listener on `document` with `capture` set to `true`. The page draws the text and starts the sound in the same event; with `capture` the stopwatch reads the clock before that work, not after it. Today the first key counts up to 0.1 s too late.

## 6. `core/tooltip.js`: new

Classic script, IIFE, adds `SK.tooltip`. Knows no IDs and no texts. No key events here.

```js
place(anchor, tip, view)     // -> {left, top}; pure
init({root, tip})            // root: Element that contains all anchors; tip: the tooltip element
```

### 6.1 `place`

`anchor` is `{left, top, width, height}` relative to the window, `tip` and `view` are `{width, height}`; all in px.

- `left`: tip centred on the anchor, then limited to the range from `8` to `view.width - tip.width - 8`. If the tip is too wide for that range, `8`.
- `top`: above the anchor, `anchor.top - tip.height - 6`. If that is less than `4`: below the anchor, `anchor.top + anchor.height + 6`.

### 6.2 Behaviour

An *anchor* is the closest element with a non-empty `data-tip`, starting at the event target itself and staying inside `root`. *Show* means: set `tip.textContent` to the `data-tip` of the anchor, remove `hidden`, measure anchor and tip, set `tip.style.left` and `tip.style.top` in px from `place`. *Hide* means: set `hidden` and cancel a show that still waits.

| Event | What happens |
|---|---|
| `pointerover` on `root`, not from touch, anchor differs from the one that was under the pointer | hide; if there is an anchor, show it after 400 ms |
| `pointerover`, same anchor as before | nothing, also when the tooltip was hidden in the meantime |
| `pointerout` with no `relatedTarget` (pointer left the window) | hide; no anchor is under the pointer |
| `pointerdown` | hide |
| `focusin` on an element that matches `:focus-visible`, while no pointer button is down | hide, then show its anchor after 400 ms |
| `focusout`, `scroll` anywhere (listen on `window` with capture), `sk:typingchange` on `document` | hide |

A missing `root` or `tip` → `init` does nothing and does not throw.

## 7. Page: `index.html`, `base.css`

### 7.1 Tooltip element and texts

- `<div id="sk-tooltip" role="tooltip" hidden></div>` at the end of the page content, before `<noscript>`. `<script defer src="js/core/tooltip.js">` directly after `sound.js`.
- CSS: `position: fixed`, `width: max-content`, `max-width: min(20rem, calc(100vw - 16px))`, `pointer-events: none`, above everything else, background `var(--sk-fg)`, text `var(--sk-panel-bg)`, small rounded corners, small padding, font size `0.85rem`. `hidden` really hides it.
- The text comes from the language pack through the existing attribute: `data-i18n-attr="data-tip:tip.language"`. Where `data-i18n-attr` already exists, add the pair with `;`, for example `aria-label:settings.fontDecrease;data-tip:tip.fontDecrease`. Never use `title`.

| Element that gets `data-tip` | Key |
|---|---|
| `#sk-mode-learning`, `#sk-mode-text`, `#sk-mode-computer` | `tip.modeLearning`, `tip.modeText`, `tip.modeComputer` |
| the `sk-field` around `#sk-select-language`, `#sk-select-keyboard`, `#sk-keyboard-size` | `tip.language`, `tip.keyboard`, `tip.keyboardSize` |
| the `sk-field` around `#sk-select-typing-mode`, `#sk-text-length`, `#sk-text-folder` | `tip.typingMode`, `tip.length`, `tip.folder` |
| the `sk-field` around `#sk-select-theme`, `#sk-select-font`, `#sk-volume` | `tip.theme`, `tip.font`, `tip.volume` |
| `#sk-font-size-group`, `#sk-font-decrease`, `#sk-font-increase` | `tip.fontSize`, `tip.fontDecrease`, `tip.fontIncrease` |
| the new `sk-field` around `#sk-time`, `#sk-progress`, `#sk-cps`, `#sk-wpm`, `#sk-errors` (§7.2) | `tip.time`, `tip.progress`, `tip.cps`, `tip.wpm`, `tip.errors` |
| `#sk-restart`, `#sk-new-text`, `#sk-text-info` | `tip.restart`, `tip.newText`, `tip.textInfo` |

### 7.2 Typing bar

- In `#sk-typing-bar` every label and its value stand together in one `div.sk-field`. Order: time, progress, CPS, WPM, errors, then the buttons, `#sk-text-info`, `#sk-hint`.
- `#sk-wpm`: new `output` with the visible label `typing.wpm`; same look and minimum width as `#sk-cps`.
- The label of the time gets an ID, and `#sk-time` points to it with `aria-labelledby`.

### 7.3 Hint: the buttons must not move

Today `#sk-hint` is part of the row. A mouse press on a button takes the focus from the text, the hint appears, the row moves away under the pointer, and the browser reports no click.

- `#sk-hint` stays inside `#sk-typing-bar` but takes no space in the row: `position: absolute`, horizontally centred, directly above the bar (over the lower edge of the text field), `pointer-events: none`, panel background, border and small padding so that it is readable over text. While it is empty nothing of it is visible.
- No hint, whatever its text, changes the position or size of the typing bar, its buttons, the text field or the keyboard.

### 7.4 Clean-up in `base.css`

- `#sk-top` and `#sk-settings`: `width: 100%` instead of `max(100%, 95vw)`.
- Remove the rule `#sk-typing-bar output`, which the rule for the single IDs already covers.

## 8. `app.js`

- Pass `wpmOutput: #sk-wpm` to `SK.scoringStorage.initStopwatch`.
- Call `SK.tooltip.init({root: document.body, tip: #sk-tooltip})` once, after the language has been applied; report an error and continue when it throws, like the other modules.

Nothing else changes.

## 9. Data files

Written by the runner; workers do not edit them.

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
    "typing.wpm": "WPM",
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
    "error.storageRead": "Spremljene postavke nisu ispravne; koriste se zadane.",
    "tip.modeLearning": "Vježbe po prstima i razinama. U pripremi.",
    "tip.modeText": "Prepisuješ zadani tekst i pratiš brzinu i greške.",
    "tip.modeComputer": "Vježbanje prečaca kao što je Ctrl+C. U pripremi.",
    "tip.language": "Jezik svih natpisa u igri.",
    "tip.keyboard": "Raspored tipaka koji je nacrtan i prema kojem vježbaš.",
    "tip.keyboardSize": "Veličina nacrtane tipkovnice.",
    "tip.typingMode": "Strogi: čeka dok ne pritisneš pravu tipku. Slobodni: pišeš dalje, a greška koju ispraviš ne broji se.",
    "tip.length": "Željena duljina teksta, s razmacima i interpunkcijom. Odabire se nasumičan tekst, do 20 % kraći ili dulji.",
    "tip.folder": "Odaberi mapu sa svojim .txt datotekama. Zamijenit će početne tekstove i ostati spremljene u ovom pregledniku.",
    "tip.theme": "Svijetle ili tamne boje.",
    "tip.font": "Vrsta slova u tekstu koji prepisuješ.",
    "tip.fontSize": "Veličina slova u tekstu koji prepisuješ.",
    "tip.fontDecrease": "Manja slova u tekstu.",
    "tip.fontIncrease": "Veća slova u tekstu.",
    "tip.volume": "Glasnoća zvuka tipaka i upozorenja. Skroz lijevo nema zvuka.",
    "tip.time": "Vrijeme od prve do zadnje pritisnute tipke.",
    "tip.progress": "Otipkani znakovi / svi znakovi u tekstu, s razmacima.",
    "tip.cps": "Znakova u sekundi (characters per second). Prosjek točnih znakova od prve tipke.",
    "tip.wpm": "Riječi u minuti (words per minute). Prosjek od prve tipke; jedna riječ je 5 točnih znakova, s razmacima.",
    "tip.errors": "Pogrešno pritisnute tipke. U slobodnom načinu ispravljena greška se ne broji.",
    "tip.restart": "Isti tekst ispočetka. Vrijeme i greške kreću od nule.",
    "tip.newText": "Drugi nasumični tekst zadane duljine.",
    "tip.textInfo": "Datoteka iz koje je tekst i broj znakova u njoj."
  }
}
);
```

## 10. Planner output: `tasks/plan.json`

Replace the old plan completely.

```json
{
  "schemaVersion": 1,
  "taskId": "v0.2.3",
  "steps": [
    {"id": 1, "module": "scoring-storage", "title": "...", "files": ["src/js/modules/scoring-storage.js"], "dependsOn": [], "specRefs": ["3", "5"], "notes": "..."}
  ]
}
```

- `id` counts up from 1; `dependsOn` lists only earlier IDs.
- Every worker file of §4 appears in exactly one step; no other file appears. At most 3 files per step.
- `specRefs` holds top-level section numbers. The worker sees only those sections, so list every section it needs.
- `notes` adds hints, never new contracts.
- Suggested steps: `scoring-storage.js` → `tooltip.js` → `index.html`, `base.css` → `app.js`.

## 11. Acceptance criteria

| ID | Checked by | Criterion |
|---|---|---|
| A1 | runner | every step changed all its files and no other file |
| A2 | runner | every ID in the manifest occurs exactly once in `index.html`; every translation key used there exists in the pack |
| A3 | runner | no forbidden pattern in `src/` (see manifest) |
| A4 | runner, headless browser on `file://` | `contract-check.html`: all earlier and all new unit checks pass |
| A5 | runner, headless browser on `file://` | `app-test.js` inside the real `index.html`: all earlier checks, WPM, stopwatch, tooltips, still buttons |
| A6 | runner, headless browser on `file://` | `index.html` boots with 62 keys and an empty status line |
| A7 | validator | code review against §3 and §5–§8: no contract broken, nothing out of scope added |
| A8 | owner | tooltip texts, WPM and buttons at Checkpoint B |

## 12. Stop conditions

The runner stops, records the reason, and waits for the project manager when:

- the same step or check fails twice;
- a storage key would have to change;
- a contract here, or a test in `specs/acceptance/`, is contradictory or cannot be met as written. An agent signals this by ending its answer with a line `BLOCKED: <reason>`.

After all checks the runner stops at Checkpoint B.

## 13. Runner manifest

```json manifest
{
 "workerFiles": [
  "src/js/modules/scoring-storage.js",
  "src/js/core/tooltip.js",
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
  "8"
 ],
 "extract": {
  "skills/scoring-storage/CONTRACT-v0.2.3.md": [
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
  },
  {
   "files": "src/index.html",
   "pattern": "\\stitle\\s*=|\\btitle:",
   "why": "tooltips use data-tip, not title"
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
   "sk-wpm",
   "sk-errors",
   "sk-restart",
   "sk-new-text",
   "sk-text-info",
   "sk-hint",
   "sk-load-info",
   "sk-keyboard",
   "sk-status",
   "sk-volume",
   "sk-tooltip"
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
