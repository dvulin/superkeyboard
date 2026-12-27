# scoring-storage: contract (v0.2.3)

Extracted from the task spec by tools/pipeline.py.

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
