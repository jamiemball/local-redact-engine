# Corpus v1: realistic UK office documents in real formats, with exact annotations.
# Every person, firm and number is invented: phones use Ofcom drama ranges, NI/NHS/IBAN numbers have valid formats and
# checksums, and names are drawn from a deliberately mixed pool that was written before looking at the app's name lists.
# Annotations are strings (gold values) because extraction changes offsets; the scorer finds every occurrence.
#   tier "core"  : must be redacted with the recommended ticks
#   tier "quasi" : job titles, dates, money (optional categories): excluded from both recall and over-redaction
#   "nomask"     : public bodies and generic terms that should stay readable
# Usage: .venv/bin/python eval/corpus/generate.py [count=150]  -> .cache/corpus-v1/{files, annotations.jsonl}
import json, os, random, sys, io, textwrap, hashlib
from formats import write as _write

N = int(sys.argv[1]) if len(sys.argv) > 1 else 150
OUT = '.cache/corpus-v1'; os.makedirs(f'{OUT}/files', exist_ok=True)
R = random.Random(20261127)

FIRST = ['Priya', 'Callum', 'Siobhán', 'Nnamdi', 'Adel', 'Harriet', 'Tomasz', 'Aoife', 'Rhys', 'Fatima', 'Oluwaseun', 'Eilidh', 'Dominic', 'Mei', 'Kwame',
         'Ffion', 'Gareth', 'Zainab', 'Lukas', 'Bethan', 'Imran', 'Niamh', 'Declan', 'Anjali', 'Hamish', 'Chiara', 'Tariq', 'Rosalind', 'Bartosz', 'Yusuf',
         'Morwenna', 'Jaspreet', 'Euan', 'Leila', 'Ciarán', 'Precious', 'Ifeoma', 'Kofi', 'Seren', 'Mehmet', 'Grace', 'Oliver', 'Amelia', 'George', 'Isla',
         'Jack', 'Freya', 'Arjun', 'Sophie', 'Ewan', 'Rukhsana', 'Agnieszka', 'Desmond', 'Winifred', 'Thandiwe', 'Hollis', 'Wren', 'Tegan', 'Ravi', 'Ines']
LAST = ['Raman', 'Ferguson', 'Ní Bhriain', 'Okafor', 'Haddad', 'Okonjo', 'Wiśniewski', 'Gallagher', 'Pritchard', 'Begum', 'Adeyemi', 'MacLeod', 'Ashworth',
        'Zhang', 'Mensah', 'Llewellyn', 'Hughes', 'Hussain', 'Becker', 'Morgan', 'Chaudhry', 'Byrne', "O'Sullivan", 'Mehta', 'Strachan', 'Ricci', 'Aziz',
        'Fairweather', 'Kowalczyk', 'Demir', 'Penhaligon', 'Sandhu', 'Munro', 'Karimi', 'Doherty', 'Nwosu', 'Eze', 'Boateng', 'Rees', 'Yilmaz', 'Smith',
        'Patel', 'Taylor', 'Brown', 'Wilson', 'Evans', 'Thomas', 'Roberts', 'Walker', 'Wright', 'Achterberg', 'Thistlethwaite', 'Ramsbottom', 'Vasquez']
ORGS = ['Halcyon Robotics Ltd', 'Calloway & Pike LLP', 'Arden Vale Capital', 'Brookfield Lettings', 'Northgate Logistics plc', 'Bluebell Care Homes Ltd',
        'Kestrel Point Advisory', 'Greystone Fabrication Ltd', 'Marlow Street Partners', 'Thornbury Analytics', 'Pennine Water Services', 'Oakmere Dental Group',
        'Bank of the Pacific', 'Green Leaf Partners', 'First Light Foods Ltd', 'Silver Birch Insurance', 'Harbour & Quay Ltd', 'Copperfield Media',
        'Westbrook Estates', 'Fenwick Hargreaves LLP', 'Quantock Renewables', 'Lindqvist Shipping AB', 'Severn Bridge Finance', 'Moorland Bakeries']
PROJECTS = ['Kestrel', 'Bluebird', 'Granite', 'Nightjar', 'Saffron', 'Halberd', 'Juniper', 'Osprey', 'Tamarisk', 'Cobalt']
TOWNS = [('Manchester', 'M20 6RT'), ('Leeds', 'LS6 2QW'), ('Cardiff', 'CF10 1EP'), ('Glasgow', 'G12 8QQ'), ('Bristol', 'BS8 1TH'), ('Norwich', 'NR2 4SF'),
         ('Belfast', 'BT9 6AW'), ('Didsbury', 'M20 2RN'), ('Harrogate', 'HG1 2RL'), ('Truro', 'TR1 2HE'), ('Aberystwyth', 'SY23 1PB'), ('Inverness', 'IV2 3UJ')]
STREETS = ['Rosemary Gardens', 'Larch Close', 'Victoria Road', 'Mill Lane', 'Hawthorn Avenue', 'Castle Street', 'Orchard Way', 'Kingfisher Drive', 'Elm Terrace', 'Station Road']
ROLES = ['Senior Analyst', 'HR Business Partner', 'Finance Director', 'Head of Operations', 'Payroll Manager', 'Associate Solicitor', 'Chief Executive',
         'Data Protection Officer', 'Team Leader', 'Credit Controller', 'Site Manager', 'Senior Associate']
HEALTH = ['type 2 diabetes', 'depression', 'back injury', 'long COVID', 'epilepsy', 'anxiety', 'Crohn\'s disease', 'stammer', 'migraines', 'multiple sclerosis']
RELIGION = ['Muslim', 'Catholic', 'Sikh', 'Jewish', 'Hindu', 'Methodist']
PUBLIC = ['the Information Commissioner\'s Office', 'HM Revenue and Customs', 'the Employment Tribunal', 'the Home Office', 'the High Court', 'Companies House']

def luhn_ok(n):
    s, alt = 0, False
    for d in reversed(n):
        d = int(d)
        if alt: d = d * 2 - 9 if d * 2 > 9 else d * 2
        s += d; alt = not alt
    return s % 10 == 0
def card():
    while True:
        n = '4' + ''.join(str(R.randint(0, 9)) for _ in range(15))
        if luhn_ok(n): return ' '.join(n[i:i + 4] for i in range(0, 16, 4))
def ni(): return R.choice('ABCEGHJKLMNPRSTWXYZ') + R.choice('ABCEGHJKLMNPRSTWXYZ') + ' ' + ' '.join(f'{R.randint(0, 99):02d}' for _ in range(3)) + ' ' + R.choice('ABCD')
def nhs():
    while True:
        d = [R.randint(0, 9) for _ in range(9)]; c = 11 - sum(x * (10 - i) for i, x in enumerate(d)) % 11
        if c == 11: c = 0
        if c != 10: s = ''.join(map(str, d)) + str(c); return f'{s[:3]} {s[3:6]} {s[6:]}'
def iban():
    acct = ''.join(str(R.randint(0, 9)) for _ in range(8)); sort = ''.join(str(R.randint(0, 9)) for _ in range(6)); bank = R.choice(['NWBK', 'BARC', 'LOYD', 'HBUK', 'MIDL'])
    body = bank + sort + acct; num = int(''.join(str(int(c, 36)) for c in body + 'GB00')); chk = 98 - num % 97
    s = f'GB{chk:02d}{body}'; return ' '.join(s[i:i + 4] for i in range(0, len(s), 4)), f'{sort[:2]}-{sort[2:4]}-{sort[4:]}', acct
def phone(): return R.choice([f'07700 900{R.randint(0, 999):03d}', f'020 7946 0{R.randint(0, 999):03d}', f'0161 496 0{R.randint(0, 999):03d}', f'0113 496 0{R.randint(0, 999):03d}', f'+44 7700 900{R.randint(0, 999):03d}'])
def ch(): return f'{R.randint(1000000, 15999999):08d}'
def vat(): return f'GB {R.randint(100, 999)} {R.randint(1000, 9999)} {R.randint(10, 99)}'
def utr(): return ''.join(str(R.randint(0, 9)) for _ in range(10))
def passport(): return ''.join(str(R.randint(0, 9)) for _ in range(9))
def emp(): return R.choice(['EMP-', 'E', 'HR']) + str(R.randint(10000, 99999))
def case_ref(): return R.choice(['CL/', 'MAT-', 'INC-', 'POL']) + str(R.randint(100000, 999999))
def date(y0=2025, y1=2026): return f'{R.randint(1, 28)} {R.choice(["January", "February", "March", "April", "June", "July", "September", "October", "November"])} {R.randint(y0, y1)}'
def dob(): return f'{R.randint(1, 28):02d}/{R.randint(1, 12):02d}/{R.randint(1958, 2001)}'
def money(): return '£' + f'{R.randint(18, 950) * 1000:,}'
def person():
    f, l = R.choice(FIRST), R.choice(LAST); return {'first': f, 'last': l, 'full': f'{f} {l}', 'title': R.choice(['Mr', 'Ms', 'Mrs', 'Dr']),
            'email': f'{f.lower().replace("á", "a").replace("ś", "s")}.{l.lower().replace(" ", "").replace(chr(39), "").replace("ś", "s").replace("í", "i")}@{R.choice(["gmail.com", "outlook.com", "btinternet.com"])}'}
def address():
    t, pc = R.choice(TOWNS); return f'{R.randint(2, 180)} {R.choice(STREETS)}, {t} {pc}', t, pc
def org_email(p, org):
    dom = org.split(' ')[0].lower().replace('&', '').replace(',', '') + '-' + org.split(' ')[1].lower().replace('&', 'and') if len(org.split(' ')) > 1 else org.lower()
    return f'{p["first"].lower()[0]}.{p["last"].lower().replace(" ", "").replace(chr(39), "")}@{dom}.co.uk'.replace('ś', 's').replace('í', 'i').replace('á', 'a')

class Doc:
    def __init__(self, kind, domain): self.kind, self.domain, self.blocks, self.gold, self.nomask = kind, domain, [], [], []
    def core(self, v, cat): self.gold.append({'value': v, 'category': cat, 'tier': 'core'}); return v
    def quasi(self, v, cat): self.gold.append({'value': v, 'category': cat, 'tier': 'quasi'}); return v
    def pub(self, v): self.nomask.append(v); return v
    def person(self, p, *forms):
        for f in forms or ('full',): self.core(p[f] if f in p else f, 'PERSON')
        return p
    def h(self, t): self.blocks.append(('h', t))
    def para(self, t): self.blocks.append(('p', t))
    def table(self, rows): self.blocks.append(('t', rows))

def T_grievance():
    d = Doc('grievance letter', 'hr'); a, b, c = person(), person(), person(); org = R.choice(ORGS); ad, town, pc = address(); cond = R.choice(HEALTH); rel = R.choice(RELIGION)
    d.person(a, 'full', 'first'); d.person(b, 'full', 'first'); d.person(c, 'first'); d.core(org, 'ORGANISATION'); d.core(ad, 'ADDRESS'); d.core(cond, 'HEALTH'); d.core(rel, 'RELIGION')
    e = d.core(emp(), 'REFERENCE'); n = d.core(nhs(), 'NATIONAL_ID'); em = d.core(a['email'], 'EMAIL'); ph = d.core(phone(), 'PHONE'); role = d.quasi(R.choice(ROLES), 'JOB_TITLE'); dt = d.quasi(date(), 'DATE')
    d.h('Grievance - confidential'); d.para(f'Dear {c["first"]},')
    d.para(f'I am writing on behalf of {a["full"]} (employee no. {e}), who works as a {role} at {org}. {a["first"]} has raised a formal grievance about comments made by their line manager, {b["full"]}, during a team meeting on {dt}. {a["first"]} says {b["first"]} mocked their {cond} and referred to their {rel} faith in front of colleagues.')
    d.para(f'{a["first"]} is currently {d.core("signed off sick", "HEALTH")}. Their NHS number is {n} and their home address is {ad}. Please use their personal email, {em}, or mobile {ph}, rather than their work account.')
    d.para(f'If the matter is not resolved internally, {a["first"]} may contact ACAS or bring a claim at {d.pub("the Employment Tribunal")}.'); d.para('Kind regards,'); d.para(c['full'] if d.person(c, 'full') else '')
    return d
def T_payroll():
    d = Doc('payroll extract', 'hr'); org = d.core(R.choice(ORGS), 'ORGANISATION'); d.h(f'{org} - payroll changes {d.quasi(date(), "DATE")}')
    rows = [['Employee Name', 'Employee ID', 'NI number', 'Sort code', 'Account number', 'Salary', 'Job title']]
    for _ in range(R.randint(4, 12)):
        p = person(); _, sc, ac = iban(); d.person(p)
        rows.append([p['full'], d.core(emp(), 'REFERENCE'), d.core(ni(), 'NATIONAL_ID'), d.core(sc, 'FINANCIAL_ACCOUNT'), d.core(ac, 'FINANCIAL_ACCOUNT'), d.quasi(money(), 'MONEY'), d.quasi(R.choice(ROLES), 'JOB_TITLE')])
    d.table(rows); d.para(f'Approved by: {d.person(person())["full"]}'.replace('Approved by: ', 'Approved by: ')); return d
def T_board():
    d = Doc('board paper', 'finance'); org = d.core(R.choice(ORGS), 'ORGANISATION'); tgt = d.core(R.choice([o for o in ORGS if o != org]), 'ORGANISATION'); pj = R.choice(PROJECTS); d.core(pj, 'PROJECT')
    a, b = person(), person(); d.person(a, 'full', 'last'); d.person(b, 'full'); d.core(f'{a["title"]} {a["last"]}', 'PERSON')
    d.h(f'Project {pj}: proposed acquisition of {tgt}'); d.para(f'Prepared by {a["full"]} ({d.quasi(R.choice(ROLES), "JOB_TITLE")}) for the board of {org}, {d.quasi(date(), "DATE")}.')
    d.para(f'Project {pj} is the proposed purchase of the entire share capital of {tgt} (company number {d.core(ch(), "REFERENCE")}) for {d.quasi(money(), "MONEY")} in cash. {a["title"]} {a["last"]} will lead negotiations with {b["full"]}, the founder of {tgt.split(" ")[0]}.')
    d.core(tgt.split(' ')[0], 'ORGANISATION')
    d.para(f'The deal requires clearance from {d.pub("the Competition and Markets Authority")}. Advisers: {d.core(R.choice(ORGS), "ORGANISATION")}. Do not discuss Project {pj} outside the deal team.')
    d.table([['Workstream', 'Owner', 'Status'], ['Due diligence', a['full'], 'In progress'], ['Financing', b['full'], 'Not started']]); return d
def T_payment():
    d = Doc('payment instruction', 'finance'); p = person(); ib, sc, ac = iban(); d.person(p, 'full'); org = d.core(R.choice(ORGS), 'ORGANISATION')
    d.h('Payment instruction'); d.para(f'Payee: {p["full"]}'); d.para(f'IBAN: {d.core(ib, "FINANCIAL_ACCOUNT")}'); d.para(f'Sort code: {d.core(sc, "FINANCIAL_ACCOUNT")}  Account: {d.core(ac, "FINANCIAL_ACCOUNT")}')
    d.para(f'Amount: {d.quasi(money(), "MONEY")} on {d.quasi(date(), "DATE")}'); d.para(f'Reference: {d.core(case_ref(), "REFERENCE")}')
    d.para(f'Please call {p["first"]} on {d.core(phone(), "PHONE")} to confirm before releasing funds from the {org} client account. Card on file: {d.core(card(), "FINANCIAL_ACCOUNT")}.'); d.core(p['first'], 'PERSON'); return d
def T_solicitor():
    d = Doc('solicitor letter', 'legal'); firm = d.core(R.choice([o for o in ORGS if 'LLP' in o] or ORGS), 'ORGANISATION'); cl, op = person(), person(); ad, town, pc = address()
    d.person(cl, 'full'); d.core(f'{cl["title"]} {cl["last"]}', 'PERSON'); d.core(ad, 'ADDRESS')   # op appears only as title + surname
    d.h(f'Our ref: {d.core(case_ref(), "REFERENCE")}'); d.para(f'Dear {op["title"]} {op["last"]},'); d.core(f'{op["title"]} {op["last"]}', 'PERSON'); d.core(op['last'], 'PERSON')
    d.para(f'We act for {cl["full"]} of {ad} in connection with the dispute over the boundary at that property. Our client\'s passport number is {d.core(passport(), "NATIONAL_ID")} and their date of birth is {d.core(dob(), "DATE_OF_BIRTH")}.')
    d.para(f'Unless we hear from you by {d.quasi(date(), "DATE")}, {cl["title"]} {cl["last"]} intends to issue proceedings in {d.pub("the County Court")}. Please reply to {d.core(org_email(person() if False else cl, firm), "EMAIL")}.')
    d.para(f'Yours sincerely,'); d.para(f'{firm}'); return d
def T_incident():
    d = Doc('IT incident report', 'finance'); p = person(); d.person(p, 'full', 'first'); host = d.core(f'{R.choice(["fs01", "payroll-db", "hr-app"])}.{R.choice(["corp", "internal"])}', 'INTERNAL_HOST')
    ip = d.core(f'10.{R.randint(0, 255)}.{R.randint(0, 255)}.{R.randint(1, 254)}', 'IP_ADDRESS'); user = d.core(f'{p["first"][0].lower()}{p["last"].lower().replace(" ", "").replace(chr(39), "")}', 'PERSON')
    d.h(f'Incident {d.core("INC-" + str(R.randint(100000, 999999)), "REFERENCE")}'); d.para(f'Reported by {p["full"]} at {d.quasi(f"{R.randint(8, 18):02d}:{R.randint(0, 59):02d}", "DATE")}.')
    d.para(f'User {user} reported that the shared folder on {host} ({ip}) was readable by all staff. A config file contained password: {d.core("Tr0ub4dor&" + str(R.randint(10, 99)), "SECRET")} and an API key {d.core("sk-live-" + hashlib.md5(str(R.random()).encode()).hexdigest()[:24], "SECRET")}.')
    d.para(f'{p["first"]} rotated the credentials. The breach was not reportable to {d.pub("the Information Commissioner")}.'); return d
def T_reference():
    d = Doc('tenancy reference', 'legal'); p = person(); ad, town, pc = address(); ag = d.core(R.choice(ORGS), 'ORGANISATION'); d.person(p, 'first'); d.core(f'{p["title"]} {p["last"]}', 'PERSON'); d.core(ad, 'ADDRESS')
    d.h('Tenant reference'); d.para(f'Tenant: {p["title"]} {p["last"]}'); d.para(f'Current address: {ad}'); d.para(f'Date of birth: {d.core(dob(), "DATE_OF_BIRTH")}')
    d.para(f'{p["first"]} has rented from {ag} since {d.quasi(date(2019, 2022), "DATE")} and paid {d.quasi(money(), "MONEY")} a month on time. {p["first"]} is {d.core(str(R.randint(24, 68)) + " years old", "AGE")} and works for {d.core(R.choice(ORGS), "ORGANISATION")}.')
    d.para(f'Contact {p["first"]} on {d.core(phone(), "PHONE")} or {d.core(p["email"], "EMAIL")}.'); return d
def T_shortlist():
    d = Doc('recruitment shortlist', 'hr'); org = d.core(R.choice(ORGS), 'ORGANISATION'); role = d.quasi(R.choice(ROLES), 'JOB_TITLE'); d.h(f'Shortlist: {role}, {org}')
    rows = [['Candidate', 'Email', 'Phone', 'Current employer', 'Notes']]
    for _ in range(R.randint(3, 8)):
        p = person(); d.person(p)
        cond = R.choice(HEALTH)       # drawn first, as before, so the corpus text is unchanged; gold only for the note used
        note = R.choice(['Strong interview', f'Needs adjustments for {cond}', 'Second interview', 'Member of Unite', 'Withdrew'])
        if cond in note: d.core(cond, 'HEALTH')
        if 'Unite' in note: d.core('Unite', 'TRADE_UNION')
        rows.append([p['full'], d.core(p['email'], 'EMAIL'), d.core(phone(), 'PHONE'), d.core(R.choice(ORGS), 'ORGANISATION'), note])
    d.table(rows); d.para(f'Panel: {", ".join(d.person(person())["full"] for _ in range(2))}'); return d
def T_kyc():
    d = Doc('client onboarding form', 'finance'); p = person(); ad, town, pc = address(); d.person(p, 'full'); d.core(ad, 'ADDRESS')
    d.h('Client due diligence'); d.table([['Field', 'Value'], ['Full name', p['full']], ['Date of birth', d.core(dob(), 'DATE_OF_BIRTH')], ['National Insurance number', d.core(ni(), 'NATIONAL_ID')],
             ['Passport number', d.core(passport(), 'NATIONAL_ID')], ['Home address', ad], ['UTR', d.core(utr(), 'NATIONAL_ID')], ['Email', d.core(p['email'], 'EMAIL')], ['Mobile', d.core(phone(), 'PHONE')]])
    d.para(f'Source of funds: sale of shares in {d.core(R.choice(ORGS), "ORGANISATION")} (VAT {d.core(vat(), "REFERENCE")}). Checked against {d.pub("HM Treasury")} sanctions list.'); return d
def T_minutes():
    d = Doc('board minutes', 'finance'); org = R.choice(ORGS); ps = [person() for _ in range(4)]   # org appears only in capitals
    for p in ps: d.person(p, 'full')
    for p in ps[:2]: d.person(p, 'last')
    d.h(f'{org.upper()} - MINUTES OF THE BOARD MEETING'); d.core(org.upper(), 'ORGANISATION')
    d.para(f'Present: {", ".join(p["full"] for p in ps[:3])}. Apologies: {ps[3]["full"]}.')
    d.para(f'1. {ps[0]["last"]} reported that revenue for the quarter was {d.quasi(money(), "MONEY")}. {ps[1]["last"]} noted that the {d.core(R.choice(ORGS), "ORGANISATION")} contract renews on {d.quasi(date(), "DATE")}.')
    d.para(f'2. The board noted that {ps[2]["first"]} will be on maternity leave from {d.quasi(date(), "DATE")}.'); d.core(ps[2]['first'], 'PERSON'); d.core('maternity leave', 'HEALTH')
    d.para(f'3. {ps[1]["last"]} confirmed the filing with {d.pub("Companies House")}.'); return d
def T_email():
    d = Doc('email', 'hr'); a, b = person(), person(); org = R.choice(ORGS); d.person(a, 'full', 'first'); d.person(b, 'first'); d.core(org, 'ORGANISATION')
    ea = d.core(org_email(a, org), 'EMAIL'); eb = d.core(org_email(b, org), 'EMAIL')
    d.para(f'From: {a["full"]} <{ea}>'); d.para(f'To: {eb}'); d.para(f'Subject: {b["first"]} - return to work')
    d.para(f'Hi {b["first"]},'); d.para(f'Following your absence with {d.core(R.choice(HEALTH), "HEALTH")}, occupational health recommend a phased return. I have copied {d.person(person(), "full")["full"]} from {org}.')
    d.para(f'Thanks, {a["first"]}'); d.para(f'{d.quasi(R.choice(ROLES), "JOB_TITLE")} | {org} | {d.core(phone(), "PHONE")}'); return d
TEMPLATES = [(T_grievance, ['docx', 'pdf', 'scan']), (T_payroll, ['xlsx', 'docx']), (T_board, ['pptx', 'docx', 'pdf']), (T_payment, ['pdf', 'docx', 'scan']),
             (T_solicitor, ['docx', 'pdf', 'scan']), (T_incident, ['docx', 'md']), (T_reference, ['pdf', 'docx']), (T_shortlist, ['xlsx', 'docx']),
             (T_kyc, ['docx', 'xlsx', 'pdf']), (T_minutes, ['docx', 'pdf', 'pptx']), (T_email, ['md', 'txt', 'pdf'])]

with open(f'{OUT}/annotations.jsonl', 'w') as f:
    for i in range(N):
        fn, fmts = TEMPLATES[i % len(TEMPLATES)]; d = fn(); fmt = R.choice(fmts)
        name = f'{i:03d}-{d.kind.replace(" ", "-")}.{"pdf" if fmt == "scan" else fmt}'
        _write(d, fmt, f'{OUT}/files/{name}', R)
        gold = [g for g in {(g['value'], g['category'], g['tier']): g for g in d.gold if g['value']}.values()]
        f.write(json.dumps({'id': f'v1-{i:03d}', 'file': name, 'type': d.kind, 'domain': d.domain, 'format': fmt, 'gold': gold, 'nomask': sorted(set(d.nomask))}) + '\n')
print(N, 'documents in', OUT)
