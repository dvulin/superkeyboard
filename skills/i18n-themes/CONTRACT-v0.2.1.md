# i18n-themes: contract (v0.2.1)

Extracted from the task spec by tools/pipeline.py.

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
