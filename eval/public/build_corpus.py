# Run: cd eval/public && ../../.venv/bin/python build_corpus.py
# Builds corpus.jsonl: English HR / finance / legal documents with gold spans in one schema.
# tier: "core" = must redact (direct identifiers, contact, IDs, accounts, secrets, DOB, special-category, organisations)
#       "quasi" = quasi-identifiers (dates, times, places, occupations, demographics)
import json, ast, random, sys
import pandas as pd
random.seed(7)
out = []
CORE_N = {'first_name','last_name','email','phone_number','fax_number','street_address','customer_id','account_number','user_name',
          'date_of_birth','medical_record_number','credit_debit_card','biometric_identifier','health_plan_beneficiary_number','employee_id',
          'bank_routing_number','ssn','password','pin','swift_bic','certificate_license_number','api_key','http_cookie','cvv','license_plate',
          'vehicle_identifier','mac_address','ipv4','ipv6','device_identifier','unique_id','tax_id','url','coordinate','company_name','postcode',
          'race_ethnicity','religious_belief','political_view','sexuality','blood_type','national_id','passport_number','driver_license_number'}
QUASI_N = {'date','time','date_time','occupation','state','country','city','county','age','gender','employment_status','education_level','language'}
df = pd.read_parquet('../../.cache/data/nemotron_test.parquet')
HR = ['Human Resources']; FIN = ['Banking','Brokerage','Investment','Credit','Mortgage','Consulting']
for dom_set, n, tag in ((HR, 110, 'hr'), (FIN, 110, 'finance')):
    sub = df[df.domain.isin(dom_set)].sample(n=n, random_state=7)
    for _, r in sub.iterrows():
        gold = []
        for s in ast.literal_eval(r.spans):
            tier = 'core' if s['label'] in CORE_N else 'quasi' if s['label'] in QUASI_N else 'other'
            gold.append({'start': s['start'], 'end': s['end'], 'label': s['label'], 'tier': tier})
        out.append({'id': 'nem-' + r.uid, 'source': 'nemotron', 'domain': tag, 'doc_type': r.document_type, 'locale': r.locale, 'text': r.text, 'gold': gold})
g = pd.read_parquet('../../.cache/data/gretel_en_test.parquet')
MACHINE = {'SWIFT Message','BAI Format','FIX Protocol','XBRL','MT940','FpML','EDI','CSV','ISDA Definition','Bill of Lading','Safety Data Sheet'}
CORE_G = {'name','company','street_address','phone_number','email','first_name','date_of_birth','employee_id','swift_bic_code','customer_id','bban','ssn',
          'credit_card_number','last_name','bank_routing_number','account_pin','credit_card_security_code','passport_number','iban','driver_license_number',
          'ipv4','ipv6','local_latlng','api_key','password','user_name'}
gs = g[~g.document_type.isin(MACHINE) & (g.generated_text.str.split().str.len() >= 40)].sample(n=120, random_state=7)
for i, r in gs.iterrows():
    gold = []
    for s in json.loads(r.pii_spans):
        tier = 'core' if s['label'] in CORE_G else 'quasi' if s['label'] in ('date','time','date_time') else 'other'
        gold.append({'start': s['start'], 'end': s['end'], 'label': s['label'], 'tier': tier})
    dom = 'legal' if any(k in r.document_type for k in ('Agreement','Contract','Policy','Prospectus','Notice','Will','Lease','Deed')) else 'finance'
    out.append({'id': f'gre-{i}', 'source': 'gretel', 'domain': dom, 'doc_type': r.document_type, 'locale': 'en', 'text': r.generated_text, 'gold': gold})
tab = json.load(open('../../.cache/data/tab/echr_test.json'))
seen = set(); tdocs = []
for x in tab:
    if x['doc_id'] in seen or x['annotator_id'] not in (x.get('quality_checked') or []): continue
    seen.add(x['doc_id']); tdocs.append(x)
random.shuffle(tdocs)
for x in tdocs[:40]:
    gold = []
    for m in x['entity_mentions']:
        it = m['identifier_type']
        tier = 'core' if it == 'DIRECT' else 'quasi' if it == 'QUASI' else 'nomask'
        gold.append({'start': m['start_offset'], 'end': m['end_offset'], 'label': 'TAB_' + m['entity_type'], 'tier': tier})
    out.append({'id': 'tab-' + x['doc_id'], 'source': 'tab', 'domain': 'legal', 'doc_type': 'ECHR judgment', 'locale': 'en', 'text': x['text'], 'gold': gold})
# sanity: gold offsets valid
bad = 0
for d in out:
    for s in d['gold']:
        if not (0 <= s['start'] < s['end'] <= len(d['text'])): bad += 1
with open('../../.cache/corpus.jsonl', 'w') as f:
    for d in out: f.write(json.dumps(d) + '\n')
import collections
c = collections.Counter((d['source'], d['domain']) for d in out)
w = collections.Counter(); g2 = collections.Counter()
for d in out: w[d['source']] += len(d['text'].split()); g2[(d['source'], 'core')] += sum(s['tier']=='core' for s in d['gold']); g2[(d['source'], 'quasi')] += sum(s['tier']=='quasi' for s in d['gold'])
print(c, dict(w), dict(g2), 'bad offsets', bad, 'docs', len(out))
