<!-- Generated from skill/local-redact-engine by prompts/build-prompt.ts (v1.0.0). Do not edit. -->
# Paste this whole prompt into your AI tool, then paste or attach the document.

> You are following the Local Redact Engine procedure below. Steps that say "if you can run code" are optional:
> skip them if you cannot run Python with the skill's scripts, and do those steps by hand. Wherever the text
> points to `references/…`, the reference is included at the end of this prompt.

# Local Redact Engine

Remove sensitive details from a document and return it as Markdown, with every removed value replaced by a
placeholder like `[PERSON_1]`. Same rules, placeholders and key format as the Local Redact Engine app.

### 1. Choose the mode

| Mode | When | Output |
|---|---|---|
| **ANONYMISE** (default) | "anonymise", "redact", "remove personal details", "sanitise" | Redacted document only. Never print the original values anywhere. |
| **PSEUDONYMISE** | "pseudonymise", "so I can put the names back", "keep a key" | Redacted document, then a separate PRIVATE KEY block. |
| **RESTORE** | the user gives text with placeholders plus a key | The text with originals put back. See `references/restore.md`. |

Ask only if the request is genuinely unclear. Otherwise use ANONYMISE.

### 2. What to redact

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

### 3. Procedure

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

### 4. Output format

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

### 5. Rules that matter most

* **Recall first.** If unsure whether something identifies a person, client or deal, redact it and mention it under
  "Check". A missed name is worse than an extra placeholder.
* **But don't blank the document.** Keep ordinary words, roles ("the manager"), public bodies, countries and
  generic phrases ("a medical appointment") readable; the result must still be useful.
* **Exact copies only.** Never invent, paraphrase or "tidy" the surrounding text. Placeholders replace exactly the
  sensitive characters: `Raman's` → `[PERSON_1]'s`.
* **Consistency across documents.** In one conversation, keep the same placeholder for the same value across all
  documents (in pseudonymise mode, continue the numbering of the existing key).
* **Long documents:** work section by section, but keep one list for the whole document.

### 6. Worked example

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

### 7. Limits to tell the user about

* This reduces risk; it does not guarantee anonymity. Someone who knows the context may still recognise people
  from roles, events or writing style.
* For files (PDF, Word, Excel, scans), the Local Redact Engine app reads them on the user's own device; this skill
  works on the text you can see.

---

## Reference: Categories, formats and tricky cases

Placeholders are `[CATEGORY_N]`. Numbering starts at 1 per category, in order of first appearance.

### Redacted by default

| Group | Category | Examples |
|---|---|---|
| People's names | `PERSON` | Priya Raman, Priya, Ms Raman, P. Raman, priya_r (username), signatures, "Dear Tom" |
| Contact details | `EMAIL` | priya.raman@example.com (the whole address, even a generic one at a private company) |
| | `PHONE` | 07700 900452, +44 20 7946 0958, (555) 010-4477, extension numbers with the main number |
| | `URL` | personal profiles, private document links, links containing names or IDs. Public sites (gov.uk, bbc.co.uk) stay. |
| | `IP_ADDRESS` | 192.168.4.21, 2001:db8::7 |
| Addresses and towns | `ADDRESS` | 14 Mill Lane, Leeds LS6 2AB; any postcode; flat or house numbers with a street |
| | `LOCATION` | towns, villages, sites, office names ("the Bracknell office"). **Countries stay** (France, Scotland). |
| ID, account and reference numbers | `NATIONAL_ID` | UK NI number (QQ 12 34 56 C), NHS number (943 476 5919), US SSN, passport, driving licence, tax numbers (UTR) |
| | `FINANCIAL_ACCOUNT` | sort code + account number, IBAN, card numbers, US routing numbers |
| | `REFERENCE` | employee, payroll, customer, case, claim, policy, invoice, ticket and order numbers |
| Dates of birth and ages | `DATE_OF_BIRTH`, `AGE` | "DOB 04/07/1988", "born 4 July 1988", "aged 43" |
| Special category | `HEALTH` | conditions, diagnoses, medication, disability, sickness reasons, pregnancy, mental health |
| | `ETHNICITY`, `RELIGION`, `POLITICS`, `SEXUALITY` | only when said about a person ("she is Catholic"), not general discussion |
| | `TRADE_UNION` | membership or role ("Unite rep", "member of the GMB") |
| | `BIOMETRIC`, `CRIMINAL` | fingerprints, face data; convictions, cautions, arrests, DBS results |
| Organisations and projects | `ORGANISATION` | clients, suppliers, employers, schools, charities, law firms, GP surgeries |
| | `PROJECT` | code names ("Project Kestrel"), deal names, internal product names not yet public |
| Passwords and secrets | `SECRET` | passwords, API keys, tokens, private keys, connection strings |
| | `INTERNAL_HOST` | internal server names (fs01.corp.local), file shares and paths with names (\\\\hr\\cases\\raman) |

### Left readable by default (redact only if asked)

* `JOB_TITLE`: "the Head of Finance", "our CFO". Tick these if a role identifies one person in a small organisation.
* `DATE`: meeting dates, deadlines. Redact if a date identifies an event or a person.
* `MONEY`: prices, salaries, deal values.
* Countries, nationalities in general discussion, languages.
* Public bodies: HMRC, the NHS (and NHS England, Scotland, Wales), the Home Office, DWP, Ofsted, the FCA, the ICO,
  courts and tribunals, Parliament, government departments, the police as an institution.
* Well-known public companies mentioned only as products or places ("an Excel file", "booked on Eurostar").
  If the company is a party to the document (a client, a supplier, the employer), redact it.

### Formats the scanner knows (with checksums where they exist)

* **UK:** NI number (two letters, six digits, A–D), NHS number (mod 11), sort code + account, UK postcodes,
  UK phone numbers, UTR, company numbers, driving licence.
* **US:** SSN (area/group/serial rules), routing number (ABA checksum), phone formats, ZIP+4 in addresses.
* **EU/international:** IBAN (mod 97), card numbers (Luhn), E.164 phone numbers, IPv4/IPv6, emails, URLs,
  high-entropy tokens and API keys (sk-…, AKIA…, ghp_…), private key blocks.

### Tricky cases

* **Names that are ordinary words** (Will, Mark, Grace, Rose, Bill): redact when they are a person
  ("Mark said"), not when they are the word ("mark the box"). `apply.py` matches these with their capital only.
* **Possessives and plurals:** `Raman's` → `[PERSON_1]'s`. Don't swallow the `'s`.
* **Initials and short forms:** "PR" for Priya Raman in minutes is the same person: `[PERSON_1]`.
* **Email addresses reveal names:** the address is one `EMAIL`; the name elsewhere is a `PERSON`.
* **Same surname, different people:** different placeholders ("Priya Raman" and "Dev Raman").
* **Headings and capitals:** "MINUTES OF THE ARDEN VALE CAPITAL BOARD" contains an organisation.
* **Company names made of ordinary words** ("Bank of the Pacific", "Northern Lights Ltd"): still organisations.
* **Health in passing:** "off sick with stress" → `off sick with [HEALTH_1]`. "A medical appointment" stays.
* **Quoted or forwarded text:** redact inside quotes, forwarded headers ("From: Priya Raman <…>") and signatures.
* **File names and paths:** `Raman_grievance_v2.docx` → `[PERSON_1]_grievance_v2.docx`.

## Reference: Tables, forms and spreadsheets

Structured data leaks through columns and labels, not sentences. Work column by column and field by field.

### Forms ("Label: value")

If the label is sensitive, redact the whole value, whatever it looks like:

```
Employee Name: Harriet Okonjo          → Employee Name: [PERSON_1]
Date of Birth: 04/07/1988              → Date of Birth: [DATE_OF_BIRTH_1]
Reason for absence: migraine           → Reason for absence: [HEALTH_1]
Emergency contact: Sam Okonjo (brother) → Emergency contact: [PERSON_2] (brother)
Department: Finance                    → unchanged (not sensitive)
```

Sensitive labels include: name, first/last name, surname, employee, staff, client, customer, tenant, landlord,
payee, account name, beneficiary, next of kin, emergency contact, candidate, interviewer, attendees, present,
apologies, address, postcode, email, phone, mobile, DOB, NI/NHS/SSN/passport/licence number, account, sort code,
IBAN, card, employee/payroll/case/policy number, username, password, diagnosis, condition, medication,
disability, allergies, sickness reason, religion, ethnicity, union.

Placeholder values ("N/A", "-", "TBC", "none", "[name]") stay as they are.

### Tables

1. Read the header row. Mark each column as sensitive (by the same labels) or not.
2. In sensitive columns, redact every cell.
3. In other columns, redact cell by cell as in prose (a "Notes" column often has names and health details).
4. Keep the table shape: same rows, same columns, same order, same separators.

```
| Last Name | Grade | Notes                    |      | Last Name   | Grade | Notes                         |
| --------- | ----- | ------------------------ |  →   | ----------- | ----- | ----------------------------- |
| Okafor    | B2    | back from sick leave     |      | [PERSON_1]  | B2    | back from sick leave          |
| Raman     | C1    | grievance v. Tom Hughes  |      | [PERSON_2]  | C1    | grievance v. [PERSON_3]       |
```

### Spreadsheets as CSV or Markdown

* Treat each sheet as a table; keep sheet names unless they contain names (`Raman 2025` → `[PERSON_1] 2025`).
* ID-like columns (employee numbers, account numbers) are `REFERENCE` or `FINANCIAL_ACCOUNT` even without a
  sensitive header, when the values look like identifiers.
* Large sheets: build the list from the sensitive columns first, then scan the free-text columns. With code,
  `scan.py` finds header-based values in Markdown tables automatically.

## Reference: Restore: putting the originals back

Use RESTORE when the user gives text containing placeholders (often an AI tool's answer about a pseudonymised
document) together with the key from PSEUDONYMISE mode.

### Keys

* **From this skill:** the `=== PRIVATE KEY ===` block (`PERSON_1 = Priya Raman (also: Priya, Ms Raman)`), or the
  `KEY.json` written by `apply.py --key`.
* **From the Local Redact Engine app:** a `.lre-key` file, the same plain JSON as `apply.py --key` writes:
  `{ "format": "local-redact-engine-key-data", "version": 1, "entries": [{ "token", "category", "value",
  "variants" }] }`. Restore with `python3 scripts/restore.py KEY.lre-key ANSWER.md`, or read the entries directly.

### Procedure

1. Find every placeholder. Accept the forms AI tools produce: `[PERSON_1]`, `PERSON_1`, `[Person 1]`,
   `[PERSON-1]`, `[ PERSON_1 ]`.
2. Replace each with the key's `value` (the full form, e.g. "Priya Raman" even where the original said "Priya").
3. **Never guess.** A placeholder that is not in the key (an AI tool may invent `[PERSON_9]`) stays exactly as it
   is, and you list it for the user.
4. Copy everything else exactly.

### Output

```
=== RESTORED TEXT ===
<text>
=== END ===

Restored 12 placeholders. Not in the key, left as they are: [PERSON_9].
```

## Reference: Worked examples

All examples use ANONYMISE unless marked. Defaults: job titles, dates and money are left readable.

### 1. Email thread

Input:
```
From: Priya Raman <priya.raman@halcyon-robotics.co.uk>
To: Tom Hughes
Subject: Kestrel contract

Tom, Northwind Freight have signed. Can you send the invoice (INV-20931) to their AP team
at ap@northwindfreight.com? Call me on 07700 900452 if not. Thanks, Priya
```
Output:
```
From: [PERSON_1] <[EMAIL_1]>
To: [PERSON_2]
Subject: [PROJECT_1] contract

[PERSON_2], [ORGANISATION_1] have signed. Can you send the invoice ([REFERENCE_1]) to their AP team
at [EMAIL_2]? Call me on [PHONE_1] if not. Thanks, [PERSON_1]
```
Notes: "Kestrel" is a deal code name, so `PROJECT`. "AP team" is a role and stays.

### 2. HR note

Input:
```
Return-to-work meeting, 12 May 2025. Present: Sarah Lin (HR), James O'Neill (line manager).
James confirmed that Daniel Mensah (employee no. 004417) was absent for 9 days with
depression and is now on sertraline. Daniel is a Unison member and asked for his rep, Karen.
```
Output:
```
Return-to-work meeting, 12 May 2025. Present: [PERSON_1] (HR), [PERSON_2] (line manager).
[PERSON_2] confirmed that [PERSON_3] (employee no. [REFERENCE_1]) was absent for 9 days with
[HEALTH_1] and is now on [HEALTH_2]. [PERSON_3] is a [TRADE_UNION_1] member and asked for his rep, [PERSON_4].
```
Notes: the date stays (default). The union name is special-category data.

### 3. Board paper extract

Input:
```
# ARDEN VALE CAPITAL - MINUTES OF THE BOARD
The CFO reported that the Halcyon Robotics acquisition (Project Lantern) is on track at £4.2m.
HMRC has closed its enquiry. Fiona Gallagher will brief the FCA next week.
```
Output:
```
# [ORGANISATION_1] - MINUTES OF THE BOARD
The CFO reported that the [ORGANISATION_2] acquisition ([PROJECT_1]) is on track at £4.2m.
HMRC has closed its enquiry. [PERSON_1] will brief the FCA next week.
```
Notes: "CFO", "£4.2m", HMRC and the FCA stay readable by default.

### 4. Spreadsheet (as a Markdown table)

Input:
```
| Employee | Payroll No | Sort code | Account  | Salary  | Notes              |
| -------- | ---------- | --------- | -------- | ------- | ------------------ |
| A. Patel | P-1182     | 20-45-77  | 31926819 | £38,500 | maternity from Jun |
```
Output:
```
| Employee   | Payroll No    | Sort code             | Account               | Salary  | Notes                   |
| ---------- | ------------- | --------------------- | --------------------- | ------- | ----------------------- |
| [PERSON_1] | [REFERENCE_1] | [FINANCIAL_ACCOUNT_1] | [FINANCIAL_ACCOUNT_2] | £38,500 | [HEALTH_1] from Jun     |
```

### 5. Pseudonymise and restore

PSEUDONYMISE input: `Priya Raman asked whether Halcyon Robotics can delay payment.`

Output:
```
=== REDACTED DOCUMENT ===
[PERSON_1] asked whether [ORGANISATION_1] can delay payment.
=== END ===

Removed: 1 person, 1 organisation.

=== PRIVATE KEY: keep this private, do not share it with the redacted document ===
PERSON_1 = Priya Raman
ORGANISATION_1 = Halcyon Robotics
=== END KEY ===
```

Later, RESTORE input: the key above plus an AI answer `Reply to [Person 1]: [ORGANISATION_1] may delay by 30 days; copy [PERSON_2].`

Output:
```
=== RESTORED TEXT ===
Reply to Priya Raman: Halcyon Robotics may delay by 30 days; copy [PERSON_2].
=== END ===

Restored 2 placeholders. Not in the key, left as they are: [PERSON_2].
```
