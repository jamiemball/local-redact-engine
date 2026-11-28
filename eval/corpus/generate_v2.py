# Corpus v2: a second, independent generator for realistic office documents in real formats.
# Different name, organisation and place pools from corpus v1, more document types, a third of documents with little
# or no personal data, and the hard cases on purpose: organisations made of ordinary words, names that are ordinary
# words, Title Case headings, product and technology names, well-known companies as parties versus as products,
# accented and non-English names, initials, lower-case handles, public web addresses, scans.
# Every person, firm and number is invented. Gold labels come from construction:
#   tier "core"  : must be redacted
#   tier "quasi" : job titles, dates, money (optional extras): neither required nor counted as wrong
#   "nomask"     : must stay readable (public bodies, products, countries, public web addresses, standards)
# Usage: .venv/bin/python eval/corpus/generate_v2.py [count=600]  -> .cache/corpus-v2/{files, annotations.jsonl}
import json, os, random, sys, hashlib
sys.path.insert(0, os.path.dirname(__file__))
from formats import write

N = int(sys.argv[1]) if len(sys.argv) > 1 else 600
OUT = '.cache/corpus-v2'; os.makedirs(f'{OUT}/files', exist_ok=True)
R = random.Random(41_2026)

FIRST = ['Lan', 'Olumide', 'Joaquín', 'Zsófia', 'Dariusz', 'Aaliyah', 'Saoirse', 'Tadhg', 'Hope', 'Rose', 'Faith', 'Summer', 'Mark', 'Will',
         'Bethany', 'Kieran', 'Marguerite', 'Ngozi', 'Hiroshi', 'Ayesha', 'Bronwen', 'Cormac', 'Dagny', 'Emeka', 'Farah', 'Gwilym', 'Henrike',
         'Ishaan', 'Jolene', 'Kamala', 'Lorcan', 'Magdalena', 'Nadia', 'Oisín', 'Perpetua', 'Quentin', 'Rashida', 'Stellan', 'Temitope', 'Ulrike',
         'Valentina', 'Wojciech', 'Ximena', 'Yasmin', 'Zachary', 'Amara', 'Benedict', 'Clemency', 'Duncan', 'Esme', 'Florin', 'Gideon', 'Hana',
         'Iolo', 'Jude', 'Kit', 'Lark', 'Mabel', 'Nico', 'Orla', 'Piers', 'Ruby', 'Sunny', 'Ted', 'Uma', 'Vince', 'Wilf', 'Yara', 'Zeb']
LAST = ['Nguyen', 'Adebayo', 'Herrera', 'Kovács', 'Nowak', 'Baker', 'Wood', 'Hill', 'Mason', 'Young', 'King', 'Shepherd', 'Bird', 'Fox',
        'Ó Súilleabháin', 'MacAulay', 'Featherstone', 'Oyelaran', 'Tanaka', 'Siddiqui', 'Pryce', 'Lindgren', 'Abernethy', 'Ekwueme', 'Qureshi',
        'Vaughan-Lloyd', 'Brennan', 'Castellano', 'Dąbrowski', 'Eriksen', 'Fairbairn', 'Gonçalves', 'Holloway', 'Ibrahim', 'Jankowska', 'Kerr',
        'Lachance', 'Mbatha', 'Nakamura', 'Ogunleye', 'Penrose', 'Quayle', 'Rowntree', 'Szabó', 'Trevelyan', 'Underhill', 'Varga', 'Whitlock',
        'Yeo', 'Zielińska', 'Cross', 'Field', 'Lamb', 'Marsh', 'Moon', 'Park', 'Stone', 'Waters', 'Green', 'Black']
ORG_PLAIN = ['Blue Door Housing', 'The Kitchen Collective', 'Open Road Travel', 'Second Chance Recycling', 'Riverside Community Trust',
             'Northern Light Studio', 'Little Acorns Nursery', 'Bright Futures Academy Trust', 'Fresh Start Lettings', 'Good Hands Home Care',
             'Clear Water Plumbing', 'Daily Bread Bakery', 'Golden Hour Films', 'Safe Harbour Advice', 'Tall Trees Primary School']
ORG_SUFFIX = ['Vantage Lane Ltd', 'Pemberton Hale LLP', 'Corrigan Albers Ltd', 'Ystrad Mineral Water Ltd', 'Hollin & Marr Solicitors',
              'Teversham Engineering plc', 'Quillon Data Ltd', 'Abbotsfield Veterinary Group', 'Marchetti Foods Ltd', 'Saltire Wealth Partners',
              'Kilbride Logistics Ltd', 'Wexcombe Surveyors LLP', 'Danebury Insurance Brokers', 'Fennimore Clinic', 'Carrow Analytics Ltd']
WELLKNOWN = ['Tesco', 'Vodafone', 'Barclays', 'BT', 'Siemens', 'Deloitte', 'Unilever', 'Rolls-Royce', 'Sainsbury’s', 'HSBC']
PRODUCTS = ['Microsoft Teams', 'Excel', 'Google Docs', 'Zoom', 'Slack', 'SharePoint', 'Salesforce', 'Xero', 'Outlook', 'WhatsApp', 'Jira',
            'Confluence', 'macOS', 'Windows 11', 'Python', 'PostgreSQL', 'Kubernetes', 'AWS', 'Azure', 'GitHub', 'Docker', 'iPhone']
PROJECTS = ['Larkspur', 'Sundial', 'Ironbark', 'Peregrine', 'Moonraker', 'Bramble', 'Tidewater', 'Foxglove', 'Hearth', 'Quartz']
TOWNS = [('Huddersfield', 'HD1 3DH'), ('Swansea', 'SA1 5DZ'), ('Dundee', 'DD1 4HN'), ('Exeter', 'EX4 4PY'), ('Derry', 'BT48 6HQ'),
         ('Lancaster', 'LA1 1YW'), ('Hexham', 'NE46 3NH'), ('Bangor', 'LL57 2DG'), ('Kendal', 'LA9 4DL'), ('Stirling', 'FK8 2ET'),
         ('Margate', 'CT9 1XZ'), ('Wolverhampton', 'WV1 1SB'), ('Lyon', '69003'), ('Gdańsk', '80-831'), ('Cork', 'T12 X2K7')]
STREETS = ['Primrose Hill Road', 'Tannery Lane', 'Chapel Walk', 'Ropewalk', 'Albion Street', 'Coronation Avenue', 'Fern Bank', 'Quay Parade', 'Abbey Mews', 'Union Terrace']
COUNTRIES = ['France', 'Poland', 'Ireland', 'Germany', 'Nigeria', 'Japan', 'Spain', 'Hungary', 'Canada', 'India']
PUBLIC = ['HMRC', 'the Information Commissioner’s Office', 'NHS England', 'Ofsted', 'the Charity Commission', 'Companies House', 'the Financial Conduct Authority',
          'Acas', 'the Department for Education', 'the Care Quality Commission']
PUBLIC_URLS = ['https://www.gov.uk/government/publications/data-protection', 'https://ico.org.uk/for-organisations/', 'https://github.com/nodejs/node/releases',
               'https://www.nhs.uk/conditions/', 'https://learn.microsoft.com/en-us/microsoft-365/', 'https://docs.python.org/3/library/hashlib.html']
ROLES = ['Practice Manager', 'Head of Finance', 'SENCo', 'Volunteer Coordinator', 'Lead Developer', 'Customer Service Advisor', 'Clinical Lead',
         'Operations Director', 'Trustee', 'Account Manager', 'Paralegal', 'Head Teacher', 'Support Worker', 'Site Reliability Engineer']
HEALTH = ['asthma', 'bipolar disorder', 'a hip replacement', 'ADHD', 'coeliac disease', 'post-natal depression', 'a slipped disc', 'hearing loss',
          'endometriosis', 'PTSD', 'chronic fatigue syndrome', 'dyslexia']
RELIGION = ['Buddhist', 'Quaker', 'Baptist', 'Muslim', 'Orthodox Jewish', 'Sikh']
UNIONS = ['Unison', 'GMB', 'Unite', 'NEU', 'RCN', 'Prospect']
TECH = ['SHA-256', 'TLS 1.3', 'AES-256-GCM', 'OAuth 2.0', 'ISO 27001', 'UTF-8', 'JSON', 'PDF/A', 'IPv6', 'WCAG 2.2', 'HTTP/2', 'PBKDF2']
STANDARD_HEAD = ['Purpose', 'Scope', 'Roles and Responsibilities', 'Data Retention', 'Key Dates', 'Next Steps', 'Background', 'Summary of Changes',
                 'Known Issues', 'Getting Started', 'Frequently Asked Questions', 'Health and Safety', 'Action Points', 'Risk Register', 'Contact Us']

def luhn(n):
    s = 0
    for i, d in enumerate(reversed(n)): d = int(d); s += (d * 2 - 9 if d * 2 > 9 else d * 2) if i % 2 else d
    return s % 10 == 0
def card():
    while True:
        n = R.choice(['5', '4']) + ''.join(str(R.randint(0, 9)) for _ in range(15))
        if luhn(n): return '-'.join(n[i:i + 4] for i in range(0, 16, 4))
def ni(): return R.choice('ABCEHJKLMNPRSTWYZ') + R.choice('ABCEHJKLMNPRSTWYZ') + f'{R.randint(0, 999999):06d}' + R.choice('ABCD')
def nhs():
    while True:
        d = [R.randint(0, 9) for _ in range(9)]; c = 11 - sum(x * (10 - i) for i, x in enumerate(d)) % 11
        c = 0 if c == 11 else c
        if c != 10: s = ''.join(map(str, d)) + str(c); return f'{s[:3]}-{s[3:6]}-{s[6:]}'
def sort_acct(): return f'{R.randint(10, 99)}-{R.randint(10, 99)}-{R.randint(10, 99)}', f'{R.randint(10000000, 99999999)}'
def phone(): return R.choice([f'07700 900 {R.randint(100, 999)}', f'(0113) 496 {R.randint(1000, 1999)}', f'01632 960{R.randint(100, 999)}', f'+44 (0)20 7946 {R.randint(1000, 1999)}', f'028 9649 {R.randint(6000, 6999)}'])
def date(): return R.choice([f'{R.randint(1, 28)}/{R.randint(1, 12)}/2026', f'{R.choice(["Monday", "Tuesday", "Thursday"])} {R.randint(1, 28)} {R.choice(["March", "May", "August", "October", "December"])}', f'{R.randint(1, 28)} Jan 2027'])
def dob(): return R.choice([f'{R.randint(1, 28)} {R.choice(["April", "July", "November", "February"])} {R.randint(1950, 2012)}', f'{R.randint(1950, 2012)}-{R.randint(1, 12):02d}-{R.randint(1, 28):02d}'])
def money(): return R.choice(['£', '€', '$']) + f'{R.randint(2, 900) * 50:,}' + R.choice(['', '.00'])
def ref(): return R.choice(['REF-', 'CASE ', 'TKT', 'PO-', 'INV-', 'SR']) + str(R.randint(10000, 999999))
def pupil_no(): return f'{R.choice("ABCDEFGHJKLMNPQRSTUVWXYZ")}{R.randint(100000000000, 999999999999)}'
def asciify(s): return s.translate(str.maketrans('áéíóúöőüűñçãąęłńśźżóÓŚŁÉ', 'aeiouoouuncaaelnszzoOSLE')).replace('’', '').replace("'", '').replace(' ', '').lower()

def person():
    f, l = R.choice(FIRST), R.choice(LAST)
    return {'first': f, 'last': l, 'full': f'{f} {l}', 'title': R.choice(['Mr', 'Ms', 'Mrs', 'Dr', 'Mx', 'Prof.']),
            'init': f'{f[0]}. {l}', 'handle': R.choice([f'{asciify(f)}.{asciify(l)}', f'{asciify(f)[0]}{asciify(l)}', f'{asciify(f)}{R.randint(1, 99)}']),
            'email': f'{asciify(f)}.{asciify(l)}@{R.choice(["gmail.com", "hotmail.co.uk", "proton.me", "icloud.com", "yahoo.co.uk"])}'}
def org(): return R.choice(ORG_PLAIN + ORG_SUFFIX)
def domain_of(o): return asciify(o.replace(' Ltd', '').replace(' LLP', '').replace(' plc', '').replace('&', 'and').replace('The ', ''))[:18] + R.choice(['.co.uk', '.org.uk', '.com'])
def address():
    t, pc = R.choice(TOWNS); n = R.choice([str(R.randint(1, 240)), f'Flat {R.randint(1, 30)}, {R.randint(2, 90)}', f'Unit {R.randint(1, 12)}'])
    return f'{n} {R.choice(STREETS)}, {t} {pc}', t

class Doc:
    def __init__(s, kind, domain, pii=True): s.kind, s.domain, s.pii, s.blocks, s.gold, s.nomask = kind, domain, pii, [], [], []
    def core(s, v, cat):   # an article before a health detail is not the detail: 'a hip replacement' -> 'hip replacement'
        s.gold.append({'value': v[2:] if cat == 'HEALTH' and v.startswith('a ') else v, 'category': cat, 'tier': 'core'}); return v
    def quasi(s, v, cat): s.gold.append({'value': v, 'category': cat, 'tier': 'quasi'}); return v
    def pub(s, v): s.nomask.append(v); return v
    def p_(s, p, *forms):
        for f in forms or ('full',): s.core(p.get(f, f), 'PERSON')
        return p
    def h(s, t): s.blocks.append(('h', t))
    def para(s, t): s.blocks.append(('p', t))
    def table(s, rows): s.blocks.append(('t', rows))

# ---------------------------------------------------------------- documents with personal data
def T_sickness():
    d = Doc('sickness absence note', 'hr'); a, m = person(), person(); o = d.core(org(), 'ORGANISATION'); cond = d.core(R.choice(HEALTH), 'HEALTH')
    d.p_(a, 'full', 'first'); d.p_(m, 'full'); d.h('Return to Work Interview'); d.table([['Employee', a['full']], ['Manager', m['full']], ['Payroll no.', d.core(ref(), 'REFERENCE')], ['First day of absence', d.quasi(date(), 'DATE')]])
    d.para(f'{a["first"]} has been absent with {cond}. {a["first"]} has been referred to occupational health and asked for a phased return. Adjustments agreed: a standing desk and later start times.')
    d.para(f'{a["first"]} is a member of {d.core(R.choice(UNIONS), "TRADE_UNION")} and asked for their rep to attend the next meeting. Signed for {o}.'); return d
def T_disciplinary():
    d = Doc('disciplinary outcome letter', 'hr'); a, b = person(), person(); o = d.core(R.choice(ORG_PLAIN), 'ORGANISATION'); ad, t = address()
    d.p_(a, 'full'); d.core(f'{a["title"]} {a["last"]}', 'PERSON'); d.p_(b, 'full'); d.core(ad, 'ADDRESS')
    d.para(a['full']); d.para(ad); d.para(f'Dear {a["title"]} {a["last"]},'); d.h('Outcome of Disciplinary Hearing')
    d.para(f'I write to confirm the outcome of the hearing held on {d.quasi(date(), "DATE")}, chaired by {b["full"]}. The panel found that you shared customer records from {d.pub(R.choice(["Salesforce", "SharePoint"]))} with a personal {d.pub("WhatsApp")} group.')
    d.para(f'You will receive a final written warning, which stays on your file for 12 months. You may appeal within 5 working days by writing to {d.core(f"hr@{domain_of(o)}", "EMAIL")}.')
    d.para(f'Yours sincerely,\n{b["full"]}\n{d.quasi(R.choice(ROLES), "JOB_TITLE")}, {o}'); return d
def T_flexible():
    d = Doc('flexible working request', 'hr'); a = person(); kid = person(); d.p_(a, 'full', 'first'); d.core(kid['first'], 'PERSON')
    d.h('Statutory Flexible Working Request'); d.table([['Name', a['full']], ['Employee number', d.core(ref(), 'REFERENCE')], ['Department', 'Finance'], ['Personal email', d.core(a['email'], 'EMAIL')]])
    d.para(f'I would like to change my hours to 9.30 to 3.00 so I can take my son {kid["first"]} to school. {kid["first"]} has {d.core(R.choice(["autism", "type 1 diabetes", "cerebral palsy"]), "HEALTH")} and needs support in the mornings. I can work from home on Teams on Fridays.'); d.pub('Teams')
    d.para(f'Thank you, {a["first"]}'); return d
def T_payroll():
    d = Doc('payroll extract', 'hr'); o = d.core(org(), 'ORGANISATION'); d.h(f'Payroll Changes – {o}')
    rows = [['Name', 'NI number', 'Sort code', 'Account', 'Tax code', 'Gross pay', 'Role']]
    for _ in range(R.randint(5, 14)):
        p = person(); sc, ac = sort_acct(); d.p_(p)
        rows.append([p['full'], d.core(ni(), 'NATIONAL_ID'), d.core(sc, 'FINANCIAL_ACCOUNT'), d.core(ac, 'FINANCIAL_ACCOUNT'), R.choice(['1257L', 'BR', 'K475']), d.quasi(money(), 'MONEY'), d.quasi(R.choice(ROLES), 'JOB_TITLE')])
    d.table(rows); return d
def T_invoice():
    d = Doc('invoice', 'finance'); s, c = org(), R.choice(ORG_SUFFIX + WELLKNOWN); d.core(s, 'ORGANISATION'); d.core(c, 'ORGANISATION'); ad, t = address(); d.core(ad, 'ADDRESS'); p = person(); d.p_(p)
    sc, ac = sort_acct(); d.h('INVOICE'); d.table([['Invoice number', d.core(ref(), 'REFERENCE')], ['Date', d.quasi(date(), 'DATE')], ['Bill to', c], ['FAO', p['full']], ['Supplier', s], ['Supplier address', ad]])
    d.table([['Description', 'Qty', 'Amount'], ['Consultancy days', str(R.randint(2, 20)), d.quasi(money(), 'MONEY')], [f'{d.pub(R.choice(PRODUCTS))} licences', str(R.randint(5, 50)), d.quasi(money(), 'MONEY')]])
    d.para(f'Please pay to sort code {d.core(sc, "FINANCIAL_ACCOUNT")}, account {d.core(ac, "FINANCIAL_ACCOUNT")}, within 30 days. VAT is charged at the standard rate set by {d.pub("HMRC")}.'); return d
def T_expenses():
    d = Doc('expense claim', 'finance'); p = person(); d.p_(p); d.h(f'Expense claim – {p["full"]}')
    rows = [['Date', 'Description', 'Amount', 'Card']]
    for _ in range(R.randint(3, 8)): rows.append([d.quasi(date(), 'DATE'), R.choice([f'Train to {d.core(R.choice(TOWNS)[0], "LOCATION")}', 'Hotel', 'Client lunch', 'Taxi', 'Parking']), d.quasi(money(), 'MONEY'), d.core(card(), 'FINANCIAL_ACCOUNT')])
    d.table(rows); d.para(f'Approved by {d.p_(person())["full"]}.'); return d
def T_heads():
    d = Doc('heads of terms', 'legal'); a = d.core(R.choice(ORG_SUFFIX), 'ORGANISATION'); b = d.core(R.choice(WELLKNOWN), 'ORGANISATION'); pj = d.core(R.choice(PROJECTS), 'PROJECT')
    s1, s2 = person(), person(); d.p_(s1); d.p_(s2)
    d.h(f'Heads of Terms – Project {pj}'); d.para(f'These heads of terms are between {a} (the Supplier) and {b} (the Customer) and are not legally binding except for the Confidentiality section.')
    d.h('Term and Price'); d.para(f'Initial term of three years from {d.quasi(date(), "DATE")}. Annual fee {d.quasi(money(), "MONEY")}, reviewed in line with CPI. The Supplier will host data in {d.pub(R.choice(["AWS", "Azure"]))} data centres in {d.pub("Ireland")}.')
    d.h('Confidentiality'); d.para(f'Neither party will disclose Project {pj} to anyone outside the deal team.')
    d.table([['Signed for the Supplier', s1['full']], ['Signed for the Customer', s2['full']]]); return d
def T_witness():
    d = Doc('witness statement', 'legal'); w, x = person(), person(); ad, t = address(); d.p_(w, 'full', 'first'); d.p_(x, 'full', 'last'); d.core(ad, 'ADDRESS'); d.core(t, 'LOCATION')
    d.h('Witness Statement'); d.para(f'I, {w["full"]}, of {ad}, will say as follows:')
    d.para(f'1. On {d.quasi(date(), "DATE")} I was working the late shift at the depot in {t}. At about 9pm I saw {x["full"]} leave the warehouse carrying two boxes.')
    d.para(f'2. I have known {x["last"]} for about four years. I have no reason to think {x["last"]} would lie. {x["last"]} told me later that the boxes were returns for {d.core(R.choice(ORG_SUFFIX), "ORGANISATION")}.')
    d.para(f'3. I was born on {d.core(dob(), "DATE_OF_BIRTH")}. I believe the facts in this statement are true.'); d.para(w['first']); return d
def T_referral():
    d = Doc('GP referral letter', 'health'); pt, dr = person(), person(); ad, t = address(); d.p_(pt, 'full'); d.core(f'{pt["title"]} {pt["last"]}', 'PERSON'); d.p_(dr, 'full'); d.core(f'Dr {dr["last"]}', 'PERSON'); d.core(ad, 'ADDRESS')
    cl = d.core(R.choice(['Fennimore Clinic', 'Abbotsfield Medical Practice', 'Quay Parade Surgery']), 'ORGANISATION')
    d.h('Urgent Referral – Rheumatology'); d.table([['Patient', pt['full']], ['NHS number', d.core(nhs(), 'NATIONAL_ID')], ['Date of birth', d.core(dob(), 'DATE_OF_BIRTH')], ['Address', ad], ['Phone', d.core(phone(), 'PHONE')]])
    d.para(f'Dear colleague, I would be grateful if you could see {pt["title"]} {pt["last"]}, who has a six-month history of joint pain and {d.core(R.choice(HEALTH), "HEALTH")}. Current medication: {d.core(R.choice(["methotrexate", "sertraline 50mg", "levothyroxine"]), "HEALTH")}.')
    d.para(f'Yours sincerely,\nDr {dr["last"]}\n{cl}'); return d
def T_careplan():
    d = Doc('care plan notes', 'health'); c, w = person(), person(); d.p_(c, 'first', 'full'); d.p_(w, 'first'); d.h(f'Care Plan Review – {c["full"]}')
    d.para(f'{c["first"]} is {d.core(str(R.randint(70, 96)) + " years old", "AGE")} and lives alone. {c["first"]} is {d.core(R.choice(RELIGION), "RELIGION")} and would like a female carer for personal care. Diagnosis: {d.core(R.choice(["vascular dementia", "Parkinson’s disease", "COPD"]), "HEALTH")}.')
    d.para(f'Carer {w["first"]} visits twice a day. Key safe code {d.core(str(R.randint(1000, 9999)), "SECRET")}. Next of kin: {d.p_(person())["full"]}, {d.core(phone(), "PHONE")}.'); return d
def T_pupil():
    d = Doc('pupil report', 'education'); p, t = person(), person(); sch = d.core(R.choice(['Tall Trees Primary School', 'Bright Futures Academy Trust', 'St Aidan’s CE Primary']), 'ORGANISATION')
    d.p_(p, 'first', 'full'); d.core(f'{t["title"]} {t["last"]}', 'PERSON'); d.h(f'End of Year Report – {p["full"]}')
    d.table([['Unique pupil number', d.core(pupil_no(), 'NATIONAL_ID')], ['Class', 'Willow'], ['Attendance', '94%']])
    d.para(f'{p["first"]} has worked hard this year in English and Science. {p["first"]} receives support for {d.core(R.choice(["dyslexia", "ADHD", "a speech and language need"]), "HEALTH")} and has a learning mentor.')
    d.para(f'Class teacher: {t["title"]} {t["last"]}. {sch} follows the reporting guidance from {d.pub("the Department for Education")}.'); return d
def T_exclusion():
    d = Doc('exclusion letter', 'education'); p, par, hd = person(), person(), person(); d.p_(p, 'first', 'full'); d.core(f'{par["title"]} {par["last"]}', 'PERSON'); d.p_(hd, 'full')
    ad, t = address(); d.core(ad, 'ADDRESS'); d.para(ad); d.para(f'Dear {par["title"]} {par["last"]},'); d.h('Suspension')
    d.para(f'I am writing to tell you that {p["full"]} has been suspended for three days following an incident on {d.quasi(date(), "DATE")}. {p["first"]} may return on {d.quasi(date(), "DATE")}. You can ask the governing board to consider the decision; guidance is at {d.pub("https://www.gov.uk/school-discipline-exclusions")}.')
    d.para(f'Yours sincerely,\n{hd["full"]}\n{d.quasi("Head Teacher", "JOB_TITLE")}'); return d
def T_donor():
    d = Doc('donor letter', 'charity'); dn = person(); ch = d.core(R.choice(['Riverside Community Trust', 'Safe Harbour Advice', 'Second Chance Recycling']), 'ORGANISATION'); d.p_(dn, 'first', 'full')
    d.para(f'Dear {dn["first"]},'); d.para(f'Thank you so much for your gift of {d.quasi(money(), "MONEY")} to {ch}. With Gift Aid, which {d.pub("HMRC")} adds at no cost to you, it is worth even more. Your supporter number is {d.core(ref(), "REFERENCE")}.')
    d.para(f'If you would rather not hear from us, email {d.core("supporters@" + domain_of(ch), "EMAIL")}. We are registered with {d.pub("the Charity Commission")}.'); d.para(f'With thanks,\n{d.p_(person())["full"]}'); return d
def T_volunteers():
    d = Doc('volunteer list', 'charity'); d.h('Volunteer Rota – Winter Shelter'); rows = [['Volunteer', 'Mobile', 'DBS certificate', 'Emergency contact', 'Notes']]
    for _ in range(R.randint(4, 10)):
        p, e = person(), person(); d.p_(p); d.p_(e)
        note = R.choice(['Driver', 'Speaks Polish', f'Has {R.choice(HEALTH)}', 'Kitchen', 'First aider'])
        if note.startswith('Has '): d.core(note[4:], 'HEALTH')
        rows.append([p['full'], d.core(phone(), 'PHONE'), d.core(f'00{R.randint(1000000000, 9999999999)}', 'NATIONAL_ID'), e['full'], note])
    d.table(rows); return d
def T_safeguarding():
    d = Doc('safeguarding concern', 'charity'); c, s = person(), person(); d.p_(c, 'first', 'full'); d.p_(s, 'full'); d.h('Safeguarding Concern Form')
    d.para(f'Name of young person: {c["full"]}. Age: {d.core(str(R.randint(11, 17)), "AGE")}. Reported by: {s["full"]}.')
    d.para(f'{c["first"]} said that an adult had contacted them on Instagram as @{d.core(person()["handle"], "PERSON")} and asked to meet at the bus station in {d.core(R.choice(TOWNS)[0], "LOCATION")}. {c["first"]} has a social worker and a history of {d.core("self-harm", "HEALTH")}.')
    d.pub('Instagram'); return d
def T_incident():
    d = Doc('IT incident report', 'technical'); p = person(); d.p_(p, 'full'); host = d.core(f'{R.choice(["hr", "finance", "build"])}-{R.choice(["db", "fs", "vpn"])}{R.randint(1, 9):02d}.{R.choice(["corp.local", "int.example-lan"])}', 'INTERNAL_HOST')
    ip = d.core(f'192.168.{R.randint(0, 255)}.{R.randint(2, 254)}', 'IP_ADDRESS'); h = d.core(p['handle'], 'PERSON')
    d.h(f'Post-Incident Review {d.core("PIR-" + str(R.randint(100, 999)), "REFERENCE")}'); d.h('Summary')
    d.para(f'On {d.quasi(date(), "DATE")} the account {h} signed in to {host} ({ip}) from an unusual location. The password had been reused from a breached site. Credentials found in a script: {d.core("ghp_" + hashlib.sha1(str(R.random()).encode()).hexdigest()[:30], "SECRET")}.')
    d.h('Root Cause'); d.para(f'Multi-factor authentication was not enforced for {d.pub("PostgreSQL")} admin accounts. Connections now require {d.pub("TLS 1.3")}, and keys are stored with {d.pub("AES-256-GCM")}.')
    d.para(f'Report prepared by {p["full"]} ({d.quasi(R.choice(ROLES), "JOB_TITLE")}).'); return d
def T_crm():
    d = Doc('CRM export', 'sales'); d.h('Leads – Q3'); rows = [['Contact', 'Company', 'Email', 'Phone', 'Town', 'Stage']]
    for _ in range(R.randint(5, 15)):
        p = person(); o = R.choice(ORG_PLAIN + ORG_SUFFIX + WELLKNOWN); d.p_(p); d.core(o, 'ORGANISATION'); t = d.core(R.choice(TOWNS)[0], 'LOCATION')
        rows.append([p['full'], o, d.core(f'{asciify(p["first"])}.{asciify(p["last"])}@{domain_of(o)}', 'EMAIL'), d.core(phone(), 'PHONE'), t, R.choice(['New', 'Qualified', 'Proposal', 'Won', 'Lost'])])
    d.table(rows); return d
def T_proposal():
    d = Doc('sales proposal', 'sales'); cl = d.core(R.choice(WELLKNOWN + ORG_SUFFIX), 'ORGANISATION'); us = d.core(R.choice(ORG_SUFFIX), 'ORGANISATION'); p = person(); d.p_(p, 'full', 'first')
    d.h(f'Proposal for {cl}'); d.h('Executive Summary')
    d.para(f'{us} is pleased to propose a twelve-week discovery to move {cl}’s customer service from email to {d.pub(R.choice(["Salesforce", "Zendesk"]))}. Our team has delivered similar work for public bodies regulated by {d.pub("the Financial Conduct Authority")}.')
    d.h('Pricing'); d.table([['Phase', 'Fee'], ['Discovery', d.quasi(money(), 'MONEY')], ['Build', d.quasi(money(), 'MONEY')]])
    d.para(f'Contact {p["first"]} on {d.core(phone(), "PHONE")} with any questions.'); return d
def T_meeting():
    d = Doc('meeting notes', 'sales'); ps = [person() for _ in range(3)]; o = d.core(R.choice(ORG_PLAIN + WELLKNOWN), 'ORGANISATION')
    for p in ps: d.p_(p, 'first', 'full')
    d.h(f'Call with {o}'); d.para(f'Attendees: {", ".join(p["full"] for p in ps)}')
    d.para(f'- {ps[0]["first"]} walked through the renewal. {o} want to move to annual billing.\n- {ps[1]["first"]} to send the revised quote by Friday.\n- {ps[2]["first"]} raised that their {d.quasi(R.choice(ROLES), "JOB_TITLE")} is leaving; new contact to follow.')
    d.para(f'Next call booked in {d.pub("Zoom")}.'); return d
def T_complaint():
    d = Doc('customer complaint', 'customer service'); c, a = person(), person(); d.p_(c, 'full', 'first'); d.p_(a, 'first'); ad, t = address(); d.core(ad, 'ADDRESS')
    o = d.core(R.choice(ORG_PLAIN + ORG_SUFFIX), 'ORGANISATION')
    d.para(f'From: {c["full"]} <{d.core(c["email"], "EMAIL")}>'); d.para(f'Subject: Complaint – order {d.core(ref(), "REFERENCE")}')
    d.para(f'Hello, I have been waiting three weeks for a refund from {o}. I spoke to {a["first"]} on the phone, who promised a call back. My address is {ad} and my card ending {d.core(str(R.randint(1000, 9999)), "FINANCIAL_ACCOUNT")} was charged twice.')
    d.para(f'If this is not resolved I will contact the ombudsman.\n{c["first"]}'); return d
def T_transcript():
    d = Doc('call transcript', 'customer service'); c, a = person(), person(); d.p_(c, 'full', 'first'); d.p_(a, 'first')
    d.para(f'AGENT ({a["first"]}): Thank you for calling, can I take your name?')
    d.para(f'CUSTOMER: It’s {c["full"]}. My account number is {d.core(str(R.randint(10000000, 99999999)), "FINANCIAL_ACCOUNT")}.')
    d.para(f'AGENT: Thanks {c["first"]}. For security, can you confirm your date of birth?'); d.para(f'CUSTOMER: {d.core(dob(), "DATE_OF_BIRTH")}.')
    d.para(f'AGENT: Lovely. I can see the direct debit failed. Shall I send a link to {d.core(c["email"], "EMAIL")}?'); d.para('CUSTOMER: Yes please, I’m on the bus in {}.'.format(d.core(R.choice(TOWNS)[0], 'LOCATION'))); return d
def T_minutes():
    d = Doc('trustee minutes', 'board'); ps = [person() for _ in range(5)]; o = d.core(R.choice(ORG_PLAIN), 'ORGANISATION')
    for p in ps: d.p_(p, 'full', 'init')
    d.h(f'{o.upper()}'); d.core(o.upper(), 'ORGANISATION'); d.h('Minutes of the Trustee Meeting')
    d.para(f'Present: {", ".join(p["init"] for p in ps[:4])} (Chair). Apologies: {ps[4]["init"]}.')
    d.para(f'1. Declarations of interest: {ps[1]["init"]} declared that a family member works for {d.core(R.choice(ORG_SUFFIX), "ORGANISATION")}.')
    d.para(f'2. Finance: reserves stand at {d.quasi(money(), "MONEY")}. The annual return was filed with {d.pub("the Charity Commission")} on time.')
    d.para(f'3. Safeguarding: no new cases. {ps[2]["full"]} will attend training run by {d.pub("NHS England")}.'); return d
def T_board():
    d = Doc('board paper', 'board'); o = d.core(R.choice(ORG_SUFFIX), 'ORGANISATION'); t = d.core(R.choice(ORG_SUFFIX + ORG_PLAIN), 'ORGANISATION'); pj = d.core(R.choice(PROJECTS), 'PROJECT'); a = person(); d.p_(a, 'full', 'last')
    d.h(f'Board Paper: Project {pj}'); d.h('Recommendation')
    d.para(f'The board is asked to approve the acquisition of {t} for {d.quasi(money(), "MONEY")}. {a["last"]} will lead integration. The target uses {d.pub("Xero")} and {d.pub("Microsoft Teams")}; migration to our systems takes about six weeks.')
    d.h('Risks'); d.table([['Risk', 'Owner', 'Rating'], ['Key staff leave', a['full'], 'Amber'], ['Data migration', a['full'], 'Red']]); return d

# ---------------------------------------------------------------- documents with little or no personal data
def P_policy():
    d = Doc('data retention policy', 'policy', pii=False); d.h(f'{R.choice(["Data Retention", "Information Security", "Acceptable Use", "Remote Working"])} Policy')
    for hd in R.sample(STANDARD_HEAD, 4):
        d.h(hd); d.para(f'This policy applies to all staff, contractors and volunteers. Records are kept in line with {d.pub("UK GDPR")} and guidance from {d.pub(R.choice(PUBLIC))}. Personal data must not be stored in {d.pub(R.choice(PRODUCTS))} or {d.pub(R.choice(PRODUCTS))} unless the Data Protection Officer has approved it.')
    d.para(f'Further guidance: {d.pub(R.choice(PUBLIC_URLS))}. Review date: {d.quasi(date(), "DATE")}.'); return d
def P_guide():
    d = Doc('how-to guide', 'guide', pii=False); prod = d.pub(R.choice(PRODUCTS)); d.h(f'Getting Started with {prod}')
    d.para(f'This guide explains how to set up {prod} on a work laptop running {d.pub(R.choice(["macOS", "Windows 11"]))}. You will need an account from the Service Desk.')
    for i, step in enumerate(['Install the App', 'Sign In', 'Turn On Two-Step Verification', 'Share a File'], 1):
        d.h(f'Step {i}: {step}'); d.para(f'Open {prod} and choose Settings. Files are encrypted with {d.pub(R.choice(TECH))} in transit. If you see an error, restart the app and try again.')
    d.para(f'More help: {d.pub(R.choice(PUBLIC_URLS))}'); return d
def P_release():
    d = Doc('release notes', 'technical', pii=False); v = f'{R.randint(1, 9)}.{R.randint(0, 20)}.{R.randint(0, 9)}'; d.h(f'Release {v}')
    d.h('New Features'); d.para(f'- Support for {d.pub(R.choice(TECH))} and {d.pub(R.choice(TECH))}.\n- Exports are now {d.pub("PDF/A")} by default.\n- Faster start-up on {d.pub(R.choice(["Kubernetes", "Docker", "AWS"]))}.')
    d.h('Fixes'); d.para(f'- Fixed a crash when a {d.pub("JSON")} file was empty (issue #{R.randint(100, 9999)}).\n- Upgraded {d.pub("Python")} to 3.{R.randint(10, 13)}.')
    d.h('Checksums'); d.para(f'{d.pub("SHA-256")}: {hashlib.sha256(v.encode()).hexdigest()}\nDownload from {d.pub("https://github.com/nodejs/node/releases")}'); return d
def P_technote():
    d = Doc('technical note', 'technical', pii=False); d.h('Architecture Decision Record: Message Queue')
    d.h('Context'); d.para(f'Services currently call each other over {d.pub("HTTP/2")}. Under load, retries cause duplicate orders. We considered {d.pub("PostgreSQL")} LISTEN/NOTIFY, a managed queue on {d.pub("Azure")}, and {d.pub("Kubernetes")} jobs.')
    d.h('Decision'); d.para(f'Use the managed queue. Messages are signed with HMAC using {d.pub("SHA-256")} and keys are rotated every 90 days. Payloads are {d.pub("UTF-8")} encoded {d.pub("JSON")}.')
    d.h('Consequences'); d.para('Teams must make every consumer idempotent. Monitoring dashboards will be updated in Sprint 14.'); return d
def P_newsletter():
    d = Doc('staff newsletter', 'internal', pii=False); d.h(f'{R.choice(["The Monthly Round-Up", "Inside Story", "Team Talk"])}')
    d.h('Office Move'); d.para(f'The office move is going well. From {d.quasi(date(), "DATE")} the kitchen on the second floor will be closed for refurbishment. Please use the café on the ground floor.')
    d.h('Wellbeing Week'); d.para(f'Wellbeing Week starts on {d.quasi(date(), "DATE")}, with yoga, a walking challenge and talks on sleep and stress. Sign up on {d.pub("SharePoint")}.')
    d.h('Charity of the Year'); d.para(f'Staff raised {d.quasi(money(), "MONEY")} for {d.pub(R.choice(["Macmillan Cancer Support", "Shelter", "Mind"]))}. Thank you to everyone who took part!'); return d
def P_faq():
    d = Doc('FAQ', 'guide', pii=False); d.h('Frequently Asked Questions')
    for q, a in [('How do I reset my password?', f'Go to the Self-Service Portal and choose Forgot Password. Passwords must be at least 14 characters.'),
                 ('Can I use my own phone?', f'Yes, if it runs a supported version of iOS or Android and you install {d.pub("Microsoft Authenticator")}.'),
                 ('Where do I report a data breach?', f'Tell the Data Protection Officer straight away. Serious breaches are reported to {d.pub("the Information Commissioner’s Office")} within 72 hours.'),
                 ('Which countries can I work from?', f'Short trips to {d.pub(R.choice(COUNTRIES))} and {d.pub(R.choice(COUNTRIES))} are allowed with approval.')]:
        d.h(q); d.para(a)
    return d
def P_publicminutes():
    d = Doc('public consultation summary', 'public', pii=False); d.h('Consultation Summary: Bus Network Review')
    d.para(f'The consultation ran for twelve weeks and received {R.randint(400, 3000)} responses. Most respondents supported more frequent services on weekday evenings.')
    d.h('Main Themes'); d.table([['Theme', 'Share of responses'], ['Frequency', f'{R.randint(30, 60)}%'], ['Fares', f'{R.randint(10, 30)}%'], ['Accessibility', f'{R.randint(5, 20)}%']])
    d.h('Next Steps'); d.para(f'The final plan goes to Cabinet in {d.quasi(R.choice(["March", "June", "September"]), "DATE")}. Funding comes partly from {d.pub("the Department for Transport")}.'); return d
def P_training():
    d = Doc('training handout', 'guide', pii=False); d.h('Spotting Phishing Emails')
    d.para(f'Phishing emails often pretend to come from {d.pub("HMRC")}, {d.pub("Royal Mail")} or your bank. Check the sender’s address and hover over links before clicking.')
    d.h('Red Flags'); d.para('- Urgent requests to pay or log in\n- Spelling mistakes and generic greetings\n- Attachments you were not expecting')
    d.h('What To Do'); d.para(f'Forward suspicious emails to the Security Team and delete them. You can also report them to {d.pub("report@phishing.gov.uk")}.'); return d
def P_comparison():
    d = Doc('product comparison', 'technical', pii=False); a, b = R.sample(['Microsoft 365', 'Google Workspace', 'Zoho Workplace', 'Slack', 'Microsoft Teams'], 2); d.pub(a); d.pub(b)
    d.h(f'{a} vs {b}'); d.table([['Feature', a, b], ['Price per user', d.quasi(money(), 'MONEY'), d.quasi(money(), 'MONEY')], ['Encryption', 'AES-256', 'AES-256'], ['UK data residency', 'Yes', 'Optional']])
    d.para(f'Both meet {d.pub("ISO 27001")}. {a} integrates better with {d.pub("Excel")} and {d.pub("Outlook")}; {b} is simpler to manage for small teams.'); return d

PII = [(T_sickness, ['docx', 'pdf', 'scan']), (T_disciplinary, ['docx', 'pdf']), (T_flexible, ['docx', 'md']), (T_payroll, ['xlsx']), (T_invoice, ['pdf', 'docx', 'scan']),
       (T_expenses, ['xlsx', 'docx']), (T_heads, ['docx', 'pdf']), (T_witness, ['docx', 'pdf', 'scan']), (T_referral, ['pdf', 'docx', 'scan']), (T_careplan, ['docx', 'md']),
       (T_pupil, ['pdf', 'docx']), (T_exclusion, ['docx', 'pdf']), (T_donor, ['docx', 'txt']), (T_volunteers, ['xlsx', 'docx']), (T_safeguarding, ['docx', 'pdf']),
       (T_incident, ['md', 'docx']), (T_crm, ['xlsx']), (T_proposal, ['pptx', 'docx', 'pdf']), (T_meeting, ['md', 'docx']), (T_complaint, ['txt', 'md']),
       (T_transcript, ['txt', 'docx']), (T_minutes, ['docx', 'pdf']), (T_board, ['pptx', 'docx'])]
LOW = [(P_policy, ['docx', 'pdf']), (P_guide, ['md', 'docx']), (P_release, ['md']), (P_technote, ['md', 'docx']), (P_newsletter, ['docx', 'pdf']),
       (P_faq, ['docx', 'md', 'pdf']), (P_publicminutes, ['pdf', 'docx']), (P_training, ['pptx', 'docx']), (P_comparison, ['xlsx', 'docx', 'pptx'])]

with open(f'{OUT}/annotations.jsonl', 'w') as f:
    for i in range(N):
        fn, fmts = (LOW[(i // 3) % len(LOW)] if i % 3 == 2 else PII[(i - i // 3) % len(PII)])
        d = fn(); fmt = R.choice(fmts)
        name = f'{i:03d}-{d.kind.replace(" ", "-")}.{"pdf" if fmt == "scan" else fmt}'
        write(d, fmt, f'{OUT}/files/{name}', R)
        gold = [g for g in {(g['value'], g['category'], g['tier']): g for g in d.gold if g['value']}.values()]
        f.write(json.dumps({'id': f'v2-{i:03d}', 'file': name, 'type': d.kind, 'domain': d.domain, 'format': fmt, 'pii': d.pii, 'gold': gold, 'nomask': sorted(set(d.nomask))}, ensure_ascii=False) + '\n')
print(N, 'documents in', OUT)
