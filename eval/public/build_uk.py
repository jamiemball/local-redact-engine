# Run: cd eval/public && ../../.venv/bin/python build_corpus.py
# Small hand-written UK set (all people, firms and numbers are invented; phones use Ofcom drama ranges).
# Gold = strings; every occurrence of each string is a gold span. tier: core | quasi
import json, re
DOCS = [
("uk-hr-grievance", "hr", """Subject: Grievance - confidential

Dear Rebecca,

I am writing on behalf of Callum Ferguson (employee no. EMP-20417), who works as a Senior Analyst in our Manchester team. Callum has raised a formal grievance about comments made by his line manager, Simon Achterberg, during the team meeting on 3 September 2026. Callum says Simon mocked his stammer and referred to his Catholic faith in front of colleagues.

Callum is currently signed off by his GP with work-related stress until 30 September. His NHS number is 943 476 5919 and his home address is 14 Rosemary Gardens, Didsbury, Manchester M20 6RT. Please use his personal email, callum.f88@gmail.com, or mobile 07700 900452, rather than his work account.

I would be grateful if Grace from Employee Relations could arrange an investigation meeting.

Kind regards,
Anita Bhogal
HR Business Partner, Northline Logistics Ltd
""", [("Rebecca","core"),("Callum Ferguson","core"),("EMP-20417","core"),("Senior Analyst","quasi"),("Manchester","quasi"),("Callum","core"),("Simon Achterberg","core"),("3 September 2026","quasi"),("Simon","core"),("stammer","core"),("Catholic","core"),("work-related stress","core"),("30 September","quasi"),("943 476 5919","core"),("14 Rosemary Gardens","core"),("Didsbury","core"),("M20 6RT","core"),("callum.f88@gmail.com","core"),("07700 900452","core"),("Grace","core"),("Anita Bhogal","core"),("HR Business Partner","quasi"),("Northline Logistics Ltd","core")]),
("uk-payroll", "hr", """| Employee | NI number | Sort code | Account | Salary | Start date |
| --- | --- | --- | --- | --- | --- |
| Priya Venkataraman | JG 10 37 86 A | 40-11-62 | 31926819 | £54,000 | 01/04/2021 |
| Owen Llewellyn | NM 40 21 35 C | 20-00-35 | 12345678 | £38,500 | 15/11/2023 |
| Hannah O'Brien | TB 62 77 10 D | 30-96-26 | 77001234 | £71,250 | 02/01/2019 |

Prepared by J. Okafor, Payroll, 21 October 2026.
""", [("Priya Venkataraman","core"),("JG 10 37 86 A","core"),("40-11-62","core"),("31926819","core"),("£54,000","core"),("01/04/2021","quasi"),("Owen Llewellyn","core"),("NM 40 21 35 C","core"),("20-00-35","core"),("12345678","core"),("£38,500","core"),("15/11/2023","quasi"),("Hannah O'Brien","core"),("TB 62 77 10 D","core"),("30-96-26","core"),("77001234","core"),("£71,250","core"),("02/01/2019","quasi"),("J. Okafor","core"),("21 October 2026","quasi")]),
("uk-board-minutes", "finance", """MINUTES OF A MEETING OF THE BOARD OF DIRECTORS OF HARTWELL & PRYCE PLC (company number 09876543)

Held at 1 Canada Square, London E14 5AB on 12 November 2026.

Present: Margaret Ashdown (Chair), Daniel Okonkwo (CEO), Fiona Strachan (CFO), Raj Malhotra (Non-Executive).

1. Project Nightjar. The CFO reported that due diligence on the proposed acquisition of Bellbrook Dairies Limited was substantially complete. The board approved an offer of £126 million, representing a 34% premium to the undisturbed share price. Fiona noted that the information is inside information and must not be shared until the announcement planned for 4 December 2026.

2. Remuneration. Daniel's bonus for FY2026 was approved at £410,000. Raj abstained.

3. Any other business. Margaret reminded directors that the dealing window is closed.
""", [("HARTWELL & PRYCE PLC","core"),("09876543","core"),("1 Canada Square","core"),("E14 5AB","core"),("London","quasi"),("12 November 2026","quasi"),("Margaret Ashdown","core"),("Daniel Okonkwo","core"),("Fiona Strachan","core"),("Raj Malhotra","core"),("CEO","quasi"),("CFO","quasi"),("Project Nightjar","core"),("Bellbrook Dairies Limited","core"),("£126 million","core"),("34%","quasi"),("Fiona","core"),("4 December 2026","quasi"),("Daniel","core"),("£410,000","core"),("Raj","core"),("Margaret","core")]),
("uk-payment-instruction", "finance", """From: treasury@calderbrook-estates.co.uk
To: payments@kestonbank.co.uk

Please release the completion monies today.

Payee: Whitmore Holt LLP client account
IBAN: GB29NWBK60161331926819
BIC: NWBKGB2L
Amount: GBP 2,450,000.00
Reference: CALD/0927/COMP

Our VAT number is GB 123 4567 89 and our UTR is 8765432109. If you need to call, Lucy Thornbury is on 020 7946 0321 (ext. 214).

Thanks,
Treasury Operations
Calderbrook Estates
""", [("treasury@calderbrook-estates.co.uk","core"),("payments@kestonbank.co.uk","core"),("Whitmore Holt LLP","core"),("GB29NWBK60161331926819","core"),("NWBKGB2L","core"),("GBP 2,450,000.00","core"),("CALD/0927/COMP","core"),("GB 123 4567 89","core"),("8765432109","core"),("Lucy Thornbury","core"),("020 7946 0321","core"),("Calderbrook Estates","core")]),
("uk-tenancy-reference", "legal", """TENANT REFERENCE

Re: Mr Kwame Asante, date of birth 17/06/1990, of Flat 3, 22 Marlborough Road, Bristol BS6 5QE.

Mr Asante has rented this property since March 2022 at £1,150 per calendar month. Rent has always been paid on time from his Monzo account. He holds UK passport number 532817469 and driving licence ASANT906170K99LY, which we checked at the start of the tenancy.

He works as a paramedic for the South Western Ambulance Service. We would happily rent to him again.

Signed: Eleanor Pritchard-Hughes, Pritchard Lettings, 0117 496 0758
""", [("Kwame Asante","core"),("17/06/1990","core"),("Flat 3, 22 Marlborough Road","core"),("Bristol","quasi"),("BS6 5QE","core"),("Asante","core"),("March 2022","quasi"),("£1,150","core"),("532817469","core"),("ASANT906170K99LY","core"),("paramedic","quasi"),("South Western Ambulance Service","core"),("Eleanor Pritchard-Hughes","core"),("Pritchard Lettings","core"),("0117 496 0758","core")]),
("uk-solicitor-letter", "legal", """PRIVATE AND CONFIDENTIAL
Our ref: AMB/SH/4471-2 | Your ref: CL-88213

Dear Ms Delacroix,

Re: Your client Mrs Joanne Whitcombe v Brennan Fabrications Ltd (Claim No. KB-2026-001873)

We act for Brennan Fabrications Ltd. We note your client alleges she injured her lower back while lifting at our client's Wolverhampton site on 9 January 2026 and that she has since been diagnosed with a herniated disc. Our client denies liability.

Without prejudice, our client is prepared to offer £18,500 in full and final settlement. This offer remains open for 21 days.

Yours sincerely,

Aidan Mulvaney
Partner, Mulvaney Brook Solicitors
""", [("AMB/SH/4471-2","core"),("CL-88213","core"),("Delacroix","core"),("Joanne Whitcombe","core"),("Brennan Fabrications Ltd","core"),("KB-2026-001873","core"),("Wolverhampton","quasi"),("9 January 2026","quasi"),("herniated disc","core"),("lower back","quasi"),("£18,500","core"),("Aidan Mulvaney","core"),("Mulvaney Brook Solicitors","core"),("Partner","quasi")]),
("uk-recruitment", "hr", """Shortlist - Head of Data Protection (req. 2026-114)

1. Siobhan Kearney - currently DPO at Lindqvist Retail Group. Asked for £95k. Mentioned she is pregnant and would need to start after maternity leave.
2. Tomasz Wiśniewski - consultant, lives in Reading. LinkedIn: linkedin.com/in/tomasz-wisniewski-dpo. Strong candidate; he is a Unite union rep.
3. Grace Oduya - internal candidate (staff ID 44817), Legal team. Grace has asked that her application is not shared with her manager, Peter.

Interviews: 2 and 3 December. Panel: Mark Hollins, Ruth Abernethy.
""", [("2026-114","core"),("Siobhan Kearney","core"),("Lindqvist Retail Group","core"),("£95k","core"),("pregnant","core"),("maternity leave","core"),("Tomasz Wiśniewski","core"),("Reading","quasi"),("linkedin.com/in/tomasz-wisniewski-dpo","core"),("Unite union rep","core"),("Grace Oduya","core"),("44817","core"),("Grace","core"),("Peter","core"),("2 and 3 December","quasi"),("Mark Hollins","core"),("Ruth Abernethy","core"),("DPO","quasi")]),
("uk-it-incident", "finance", """Incident INC0048213 - suspected credential leak

At 14:32 on 18 November 2026, the SOC detected that a developer, Ben Castellano (bcastellano), pushed a config file to the public repo. It contained the database connection string postgres://svc_reporting:Tr0ub4dor&3@10.24.6.18:5432/finance_dw and an API key sk-live-4f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c.

The affected host is fin-dw-prod-02.internal.harlowmutual.com. The key has been rotated. Ben's laptop (asset tag HM-LT-07731, MAC 3C:22:FB:9A:41:0E) has been quarantined.
""", [("INC0048213","core"),("14:32","quasi"),("18 November 2026","quasi"),("Ben Castellano","core"),("bcastellano","core"),("postgres://svc_reporting:Tr0ub4dor&3@10.24.6.18:5432/finance_dw","core"),("sk-live-4f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c","core"),("fin-dw-prod-02.internal.harlowmutual.com","core"),("Ben","core"),("HM-LT-07731","core"),("3C:22:FB:9A:41:0E","core")]),
]
out = []
for did, dom, text, gold in DOCS:
    spans = []
    for s, tier in gold:
        n = 0
        for m in re.finditer(r'(?<![\w])' + re.escape(s) + r'(?![\w])', text):
            spans.append({'start': m.start(), 'end': m.end(), 'label': 'uk', 'tier': tier}); n += 1
        assert n, (did, s)
    # drop spans nested inside longer spans of the same tier (e.g. "Callum" inside "Callum Ferguson")
    spans.sort(key=lambda x: (x['start'], -(x['end'] - x['start'])))
    keep = []
    for sp in spans:
        if any(k['start'] <= sp['start'] and sp['end'] <= k['end'] for k in keep): continue
        keep.append(sp)
    out.append({'id': did, 'source': 'uk', 'domain': dom, 'doc_type': did, 'locale': 'uk', 'text': text, 'gold': keep})
with open('../../.cache/corpus-uk.jsonl', 'w') as f:
    for d in out: f.write(json.dumps(d) + '\n')
print(len(out), 'docs', sum(len(d['text'].split()) for d in out), 'words', sum(1 for d in out for g in d['gold'] if g['tier']=='core'), 'core', sum(1 for d in out for g in d['gold'] if g['tier']=='quasi'), 'quasi')
