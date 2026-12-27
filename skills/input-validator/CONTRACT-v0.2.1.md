# input-validator: contract (v0.2.1)

Extracted from the task spec by tools/pipeline.py.

## 5. `input-validator`: new field `kind`

The `detail` of `sk:typingchange` gets one more field, `kind`. `session` and `key` stay as they are.

| `kind` | When |
|---|---|
| `new` | after `init`, restart, mode change and `setText` |
| `char` | a character was typed, right or wrong (`key` is not `null`) |
| `backspace` | Backspace removed a character |
| `end` | Enter finished a text that still has errors |
