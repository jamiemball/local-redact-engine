# Restore: putting the originals back

Use RESTORE when the user gives text containing placeholders (often an AI tool's answer about a pseudonymised
document) together with the key from PSEUDONYMISE mode.

## Keys

* **From this skill:** the `=== PRIVATE KEY ===` block (`PERSON_1 = Priya Raman (also: Priya, Ms Raman)`), or the
  `KEY.json` written by `apply.py --key`.
* **From the Local Redact Engine app:** a `.lre-key` file, the same plain JSON as `apply.py --key` writes:
  `{ "format": "local-redact-engine-key-data", "version": 1, "entries": [{ "token", "category", "value",
  "variants" }] }`. Restore with `python3 scripts/restore.py KEY.lre-key ANSWER.md`, or read the entries directly.

## Procedure

1. Find every placeholder. Accept the forms AI tools produce: `[PERSON_1]`, `PERSON_1`, `[Person 1]`,
   `[PERSON-1]`, `[ PERSON_1 ]`.
2. Replace each with the key's `value` (the full form, e.g. "Priya Raman" even where the original said "Priya").
3. **Never guess.** A placeholder that is not in the key (an AI tool may invent `[PERSON_9]`) stays exactly as it
   is, and you list it for the user.
4. Copy everything else exactly.

## Output

```
=== RESTORED TEXT ===
<text>
=== END ===

Restored 12 placeholders. Not in the key, left as they are: [PERSON_9].
```
