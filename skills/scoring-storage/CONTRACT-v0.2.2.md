# scoring-storage: contract (v0.2.2)

Extracted from the task spec by tools/pipeline.py.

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
