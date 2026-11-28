---
name: local-redact-engine
description: >-
  Removes personal, confidential and commercially sensitive information from text or
  documents before they are shared or used with other AI tools. Replaces names, contact
  details, ID and account numbers, client and project names, health and other
  special-category data, and secrets with consistent placeholders such as [PERSON_1], and
  returns clean Markdown. Can pseudonymise and later restore originals from a key. Use when
  asked to anonymise, pseudonymise, redact, sanitise, de-identify or scrub content, or to
  restore placeholders.
license: Apache-2.0
compatibility: Works without code. Optional scripts need Python 3.9+ (standard library only, no network).
metadata:
  version: "1.0.0"
  placeholder-grammar: "[CATEGORY_N]"
  app: "Local Redact Engine (same rules, placeholders and key format)"
---

# Local Redact Engine

Remove sensitive details from a document and return it as Markdown, with every removed value replaced by a
placeholder like `[PERSON_1]`. Same rules, placeholders and key format as the Local Redact Engine app.

## 1. Choose the mode

| Mode | When | Output |
|---|---|---|
| **ANONYMISE** (default) | "anonymise", "redact", "remove personal details", "sanitise" | Redacted document only. Never print the original values anywhere. |
| **PSEUDONYMISE** | "pseudonymise", "so I can put the names back", "keep a key" | Redacted document, then a separate PRIVATE KEY block. |
| **RESTORE** | the user gives text with placeholders plus a key | The text with originals put back. See `references/restore.md`. |

Ask only if the request is genuinely unclear. Otherwise use ANONYMISE.

## 2. What to redact

Default: everything in these groups (details and tricky cases in `references/categories.md`):

* **People:** names, including first names alone, surnames alone, initials with a surname, usernames. `PERSON`
* **Contact:** `EMAIL`, `PHONE`, `URL` (personal or internal links), `IP_ADDRESS`
* **Addresses and towns:** `ADDRESS` (street addresses, postcodes), `LOCATION` (towns, villages, sites). Countries stay.
* **Numbers:** `NATIONAL_ID` (NI, NHS, SSN, passport, driving licence), `FINANCIAL_ACCOUNT` (bank, sort code, IBAN, card), `REFERENCE` (employee, case, customer, policy, invoice numbers)
* **Dates of birth and ages:** `DATE_OF_BIRTH`, `AGE`
* **Special category:** `HEALTH`, `ETHNICITY`, `RELIGION`, `POLITICS`, `SEXUALITY`, `TRADE_UNION`, `BIOMETRIC`, `CRIMINAL`
* **Organisations and projects:** `ORGANISATION` (companies, clients, suppliers, schools, charities), `PROJECT` (code names)
* **Secrets:** `SECRET` (passwords, API keys, tokens), `INTERNAL_HOST` (internal server names, file paths)

**Leave readable unless the user asks:** job titles (`JOB_TITLE`), ordinary dates (`DATE`), money (`MONEY`),
countries, and public bodies (HMRC, NHS, the Home Office, courts, regulators, government departments).

**The user's own lists win:** anything the user says to always redact is redacted everywhere; anything they say
to keep stays, even if it looks sensitive.

## 3. Procedure

Work in this order. Do not skip the list: rewriting without a list is how values are missed.

1. **Read the whole document first.** Note who the people are and which names refer to the same person.
2. **If you can run code**, run the scanner and add its findings to your list (it knows identifier formats,
   checksums, form fields and table columns, and a large first-name list):
   ```
   python3 scripts/scan.py DOCUMENT.md
   ```
   It finds patterns, not meaning: it will miss company names and unusual names, and items marked `[check]`
   need your judgement.
3. **Build the list.** Every sensitive string exactly as written, its category, and its placeholder:
   * Number each category from 1 in order of first appearance: `[PERSON_1]`, `[PERSON_2]`, `[ORGANISATION_1]`.
   * **All variants of one value share a placeholder:** "Priya Raman", "Priya", "Ms Raman", "P. Raman",
     "Raman's" → `[PERSON_1]`. Different people get different numbers even if they share a surname.
   * Include values inside email addresses, headings, tables, signatures, file names and quoted text.
   * Forms and tables: if a label or column is sensitive ("Employee Name", "DOB", "Diagnosis"), redact every value
     under it. See `references/tables-and-forms.md`.
4. **Rewrite.** Replace each listed string with its placeholder. Copy everything else exactly: wording, order,
   headings, tables, lists, line breaks and punctuation. Do not summarise, shorten, fix or reword anything.
   If you can run code, do this mechanically instead:
   ```
   python3 scripts/apply.py DOCUMENT.md LIST.json --out REDACTED.md          # anonymise
   python3 scripts/apply.py DOCUMENT.md LIST.json --out REDACTED.md --key KEY.json   # pseudonymise
   ```
   `LIST.json` is `[{"value": "Priya Raman", "category": "PERSON"}, ...]`. It refuses single ordinary words and
   stops if more than 30% of the text would be masked; fix the list rather than forcing it.
5. **Check.** Go through the output and confirm:
   * no listed string remains (search for each, including first names and surnames on their own);
   * no `@`, no runs of 6 or more digits, no postcodes, no card or account numbers remain outside placeholders;
   * nothing was lost: same headings, same paragraphs, same table rows.

   If you can run code: `python3 scripts/verify.py DOCUMENT.md REDACTED.md --list LIST.json` (exit code 0 = clean).
   Fix anything it reports and check again.
6. **Report** in the output format below.

## 4. Output format

```
=== REDACTED DOCUMENT ===
<the full redacted document in Markdown>
=== END ===

Removed: 3 people, 2 email addresses, 1 organisation, 1 ID number.
Left readable: job titles, dates and money (say if you want these removed too).
Check: <anything uncertain, e.g. "Is 'Kestrel' a project name? I left it.">
```

In **PSEUDONYMISE** mode add, after the summary:

```
=== PRIVATE KEY: keep this private, do not share it with the redacted document ===
PERSON_1 = Priya Raman (also: Priya, Ms Raman)
EMAIL_1 = priya.raman@example.com
=== END KEY ===
```

Tell the user to save the key separately (or use the `KEY.json` written by `apply.py`), and that anyone with the
key can undo the redaction. In ANONYMISE mode never print a key or list of original values, not even in a summary.

## 5. Rules that matter most

* **Recall first.** If unsure whether something identifies a person, client or deal, redact it and mention it under
  "Check". A missed name is worse than an extra placeholder.
* **But don't blank the document.** Keep ordinary words, roles ("the manager"), public bodies, countries and
  generic phrases ("a medical appointment") readable; the result must still be useful.
* **Exact copies only.** Never invent, paraphrase or "tidy" the surrounding text. Placeholders replace exactly the
  sensitive characters: `Raman's` → `[PERSON_1]'s`.
* **Consistency across documents.** In one conversation, keep the same placeholder for the same value across all
  documents (in pseudonymise mode, continue the numbering of the existing key).
* **Long documents:** work section by section, but keep one list for the whole document.

## 6. Worked example

Input:

```
Hi Tom, Priya Raman (priya.raman@halcyon-robotics.co.uk, 07700 900452) from Halcyon Robotics
starts on 3 March. Her NI number is QQ 12 34 56 C and she has asked for adjustments for her
dyslexia. Salary £48,000. Priya will report to the Head of Finance.
```

List: Tom → PERSON_1; Priya Raman, Priya → PERSON_2; priya.raman@halcyon-robotics.co.uk → EMAIL_1;
07700 900452 → PHONE_1; Halcyon Robotics → ORGANISATION_1; QQ 12 34 56 C → NATIONAL_ID_1; dyslexia → HEALTH_1.

Output:

```
=== REDACTED DOCUMENT ===
Hi [PERSON_1], [PERSON_2] ([EMAIL_1], [PHONE_1]) from [ORGANISATION_1]
starts on 3 March. Her NI number is [NATIONAL_ID_1] and she has asked for adjustments for her
[HEALTH_1]. Salary £48,000. [PERSON_2] will report to the Head of Finance.
=== END ===

Removed: 2 people, 1 email address, 1 phone number, 1 organisation, 1 ID number, 1 health detail.
Left readable: job titles, dates and money (say if you want these removed too).
```

More examples (HR note, board paper, spreadsheet, email thread): `references/examples.md`.

## 7. Limits to tell the user about

* This reduces risk; it does not guarantee anonymity. Someone who knows the context may still recognise people
  from roles, events or writing style.
* For files (PDF, Word, Excel, scans), the Local Redact Engine app reads them on the user's own device; this skill
  works on the text you can see.
