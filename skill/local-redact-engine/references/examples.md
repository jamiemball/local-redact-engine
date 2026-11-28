# Worked examples

All examples use ANONYMISE unless marked. Defaults: job titles, dates and money are left readable.

## 1. Email thread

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

## 2. HR note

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

## 3. Board paper extract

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

## 4. Spreadsheet (as a Markdown table)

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

## 5. Pseudonymise and restore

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
