# Builds the evaluation sets that come from outside this repository, into .cache/eval/:
#   rb.jsonl     RedactionBench (A10Networks, CC BY 4.0): 101 real public forms filled with synthetic details and 99 synthetic
#                documents. Download first: hf download A10Networks/RedactionBench --repo-type dataset --local-dir .cache/data/redactionbench
#   clean.jsonl  about 100 real technical documents with no private personal data: this machine's manual pages (credits
#                sections removed) and package READMEs from node_modules (credit lines removed). Scored only for wrong redactions.
# Usage: python3 eval/sets/build.py
import glob, json, os, random, re, subprocess
os.makedirs('.cache/eval', exist_ok=True)
tier = {'mandatory': 'core', 'contextual': 'quasi', 'benign': 'nomask'}
with open('.cache/eval/rb.jsonl', 'w') as out:
    for n, l in enumerate(open('.cache/data/redactionbench/data/documents.ndjson')):
        r = json.loads(l); md = r['source_metadata']
        gold = [{'start': s['start'], 'end': s['end'], 'label': e['policy_class'], 'tier': tier[e['policy_class']]} for e in r['entities'] for s in e['content_spans'] if e['policy_class'] in tier]
        out.write(json.dumps({'id': 'rb-%03d' % n, 'source': 'rb-synth' if md.get('is_synthetic') else 'rb-real', 'domain': md.get('category'), 'text': r['text'], 'gold': gold}) + '\n')

CREDIT = re.compile(r'(@|©|\(c\)|copyright|author|maintain|contributor|thanks|sponsor|backers|license|licence|created by|written by|twitter|mailto:)', re.I)
def readme(f):
    t = open(f, encoding='utf-8', errors='ignore').read()
    t = re.sub(r'\n#+\s*(Authors?|Contributors?|Maintainers?|Credits|License|Licence|Sponsors?|Backers|Thanks|Acknowledg\w*|Team)\b.*?(?=\n#+\s|\Z)', '\n', t, flags=re.S | re.I)
    return '\n'.join(l for l in t.split('\n') if not CREDIT.search(l))
def manpage(name):
    t = subprocess.run(['sh', '-c', f'man -P cat {name} 2>/dev/null | col -b'], capture_output=True, text=True).stdout
    t = re.sub(r'\n(AUTHORS?|HISTORY|BUGS|REPORTING BUGS|COPYRIGHT|SEE ALSO|ACKNOWLEDGE?MENTS|CONTRIBUTORS|THANKS|CREDITS)\n.*?(?=\n[A-Z][A-Z ]+\n|\Z)', '\n', t, flags=re.S)
    return '\n'.join(l for l in t.split('\n') if not CREDIT.search(l))
docs = []
for f in sorted(glob.glob('node_modules/*/README.md') + glob.glob('node_modules/@*/*/README.md')):
    t = readme(f)
    if 300 <= len(t.split()) <= 3000 and not re.search(r'[一-鿿]', t): docs.append((f, t))
R = random.Random(7)
pages = sorted(n for n in (os.path.basename(p).split('.')[0] for p in glob.glob('/usr/share/man/man1/*.1')) if not n.startswith('perl'))   # perl pages list contributors by name
for name in R.sample(pages, 160):
    t = manpage(name)
    if 300 <= len(t.split()) <= 3000: docs.append(('man ' + name, t))
    if len(docs) >= 100: break
with open('.cache/eval/clean.jsonl', 'w') as out:
    for i, (src, t) in enumerate(docs[:100]):
        out.write(json.dumps({'id': 'clean-%03d' % i, 'source': 'clean', 'domain': src, 'text': t, 'gold': []}) + '\n')
print('rb', n + 1, 'clean', min(100, len(docs)), sum(len(t.split()) for _, t in docs[:100]), 'words')
