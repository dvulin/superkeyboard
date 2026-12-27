# i18n-themes: contract (v0.1)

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
