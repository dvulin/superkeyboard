# scoring-storage: contract (v0.2.1)

Extracted from the task spec by tools/pipeline.py.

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
