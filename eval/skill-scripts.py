"""Skill evaluation, scripts layer: what the skill's deterministic scripts do on corpus v1.

1. scan.py alone: share of must-redact (core) gold values it fully removes when its findings are applied.
2. With the full gold list (standing in for a model's inventory): apply.py, then verify.py must be clean,
   and restore.py must put every placeholder back with nothing unknown.

Run: python3 eval/skill-scripts.py      (needs .cache/corpus-v1 from eval/corpus/generate.py and the app's extraction)
"""
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'skill/local-redact-engine/scripts'))
import apply  # noqa: E402
import scan  # noqa: E402
import verify  # noqa: E402
from _engine import OPTIONAL, restore  # noqa: E402

C = os.path.join(ROOT, '.cache/corpus-v1')
gold = {r['id']: r for r in map(json.loads, open(os.path.join(C, 'annotations.jsonl')))}
docs = {r['id']: r['markdown'] for r in map(json.loads, open(os.path.join(C, 'extracted.jsonl')))}


def remains(value, text):
    return re.search(r'(?<![\w@])%s(?![\w@])' % re.escape(value).replace('\\ ', '\\s+'), text, re.I) is not None


found = total = 0
by_cat, miss_cat = Counter(), Counter()
clean = restored_ok = refused_docs = 0
for i, text in docs.items():
    core = [g for g in gold[i]['gold'] if g['tier'] == 'core' and g['category'] not in OPTIONAL and remains(g['value'], text)]
    tokens, _, _ = apply.plan(text, scan.findings(text), force=True)
    out, _ = apply.apply(text, tokens)
    for g in core:
        total += 1; by_cat[g['category']] += 1
        if remains(g['value'], out): miss_cat[g['category']] += 1
        else: found += 1
    items = [{'value': g['value'], 'category': g['category']} for g in core]
    tokens, vault, refused = apply.plan(text, items)
    refused_docs += bool(refused)
    out, _ = apply.apply(text, tokens)
    clean += not verify.check(text, out, items)
    back, n, unknown, unused = restore(out, {t: e['value'] for t, e in vault.items()})
    restored_ok += not unknown and not re.search(r'\[[A-Z_]+_\d+\]', back)

print('Skill scripts on corpus v1 (%d documents, %d must-redact values present in the extracted text)' % (len(docs), total))
print('scan.py alone fully removes %.1f%% (%d/%d)' % (100 * found / total, found, total))
for c, n in by_cat.most_common():
    print('  %-18s %5.1f%%  (%d)' % (c, 100 * (n - miss_cat[c]) / n, n))
print('With the full list: verify.py clean on %d/%d documents; restore complete on %d/%d; apply refused an item in %d' % (clean, len(docs), restored_ok, len(docs), refused_docs))
