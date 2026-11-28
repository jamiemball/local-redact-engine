# Tables, forms and spreadsheets

Structured data leaks through columns and labels, not sentences. Work column by column and field by field.

## Forms ("Label: value")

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

## Tables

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

## Spreadsheets as CSV or Markdown

* Treat each sheet as a table; keep sheet names unless they contain names (`Raman 2025` → `[PERSON_1] 2025`).
* ID-like columns (employee numbers, account numbers) are `REFERENCE` or `FINANCIAL_ACCOUNT` even without a
  sensitive header, when the values look like identifiers.
* Large sheets: build the list from the sensitive columns first, then scan the free-text columns. With code,
  `scan.py` finds header-based values in Markdown tables automatically.
