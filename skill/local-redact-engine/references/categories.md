# Categories, formats and tricky cases

Placeholders are `[CATEGORY_N]`. Numbering starts at 1 per category, in order of first appearance.

## Redacted by default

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

## Left readable by default (redact only if asked)

* `JOB_TITLE`: "the Head of Finance", "our CFO". Tick these if a role identifies one person in a small organisation.
* `DATE`: meeting dates, deadlines. Redact if a date identifies an event or a person.
* `MONEY`: prices, salaries, deal values.
* Countries, nationalities in general discussion, languages.
* Public bodies: HMRC, the NHS (and NHS England, Scotland, Wales), the Home Office, DWP, Ofsted, the FCA, the ICO,
  courts and tribunals, Parliament, government departments, the police as an institution.
* Well-known public companies mentioned only as products or places ("an Excel file", "booked on Eurostar").
  If the company is a party to the document (a client, a supplier, the employer), redact it.

## Formats the scanner knows (with checksums where they exist)

* **UK:** NI number (two letters, six digits, A–D), NHS number (mod 11), sort code + account, UK postcodes,
  UK phone numbers, UTR, company numbers, driving licence.
* **US:** SSN (area/group/serial rules), routing number (ABA checksum), phone formats, ZIP+4 in addresses.
* **EU/international:** IBAN (mod 97), card numbers (Luhn), E.164 phone numbers, IPv4/IPv6, emails, URLs,
  high-entropy tokens and API keys (sk-…, AKIA…, ghp_…), private key blocks.

## Tricky cases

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
