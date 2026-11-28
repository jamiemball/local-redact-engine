#!/usr/bin/env python3
"""Applies a list of sensitive values to a document, replacing each with a [CATEGORY_N] placeholder, exactly as the
Local Redact Engine app numbers them (by first appearance; every variant of a value shares its placeholder).

Usage: python3 scripts/apply.py DOC.md LIST.json [--out OUT.md] [--key KEY.json] [--force]

LIST.json is a JSON array of {"value": "...", "category": "PERSON"} (numbered for you), or with "placeholder":
"PERSON_1" to group variants yourself. Categories: see references/categories.md.
--key writes the pseudonymisation key (PRIVATE: it holds the original values). Without it, nothing is kept.
Runaway guards (override with --force): single ordinary words are refused, and the run stops if it would mask
more than 30% of the text.
"""
import json
import re
import sys

from _engine import COMMON, CATEGORIES, KEY, norm_key, read_text, TITLE

MAX_SHARE = 0.30
MIN_LETTERS = 500   # below this a short, dense note can legitimately be mostly masked
# Categories whose values are often ordinary words ("dyslexia", "Catholic", a password): not refused
WORDY = {'HEALTH', 'ETHNICITY', 'RELIGION', 'POLITICS', 'SEXUALITY', 'TRADE_UNION', 'BIOMETRIC', 'CRIMINAL', 'SECRET', 'JOB_TITLE'}
NAMED = {'PERSON', 'ORGANISATION', 'PROJECT', 'LOCATION'}   # "Will" or "Kestrel" as a name: matched with its capital only


def plan(text, items, force=False):
    refused, entries, by_key, tokens = [], [], {}, {}
    for it in items:
        v, cat = str(it.get('value', '')).strip(), str(it.get('category') or '').upper()
        ph = it.get('placeholder')
        if ph:
            ph = ph.strip('[] ').upper(); cat = cat or ph.rsplit('_', 1)[0]
        if cat not in CATEGORIES: refused.append((v, 'unknown category %r' % cat)); continue
        if len(re.sub(r'\W', '', v)) < 2: refused.append((v, 'too short')); continue
        if not force and ' ' not in v and v.lower() in COMMON and not re.search(r'\d', v) and cat not in WORDY and not (v[:1].isupper() and cat in NAMED):
            refused.append((v, 'an ordinary word (would be replaced everywhere); use the whole phrase, or --force')); continue
        entries.append((v, cat, ph))
    # Order of first appearance decides numbering
    def first_pos(v):
        m = re.search(r'(?<!\w)%s(?!\w)' % re.escape(v), text, re.I); return m.start() if m else len(text) + 1
    entries.sort(key=lambda e: first_pos(e[0]))
    # "Priya" and "Ms Raman" share the placeholder of "Priya Raman" (the longest listed name starting or ending with them)
    full = {}
    for v, cat, ph in entries:
        words = TITLE.sub('', v).split()
        if cat == 'PERSON' and len(words) > 1:
            for w in (words[0], words[-1]):
                if len(v) > len(full.get(norm_key(cat, w), '')): full[norm_key(cat, w)] = v
    counters, vault = {}, {}
    for v, cat, ph in entries:
        k = norm_key(cat, v)
        if cat == 'PERSON' and len(TITLE.sub('', v).split()) == 1 and k in full: k = norm_key(cat, full[k])
        if ph: tok = ph
        elif k in by_key: tok = by_key[k]
        else:
            counters[cat] = counters.get(cat, 0) + 1
            while '%s_%d' % (cat, counters[cat]) in vault: counters[cat] += 1
            tok = '%s_%d' % (cat, counters[cat])
        by_key[k] = tok
        e = vault.setdefault(tok, {'token': tok, 'category': cat, 'value': v, 'variants': []})
        if v != e['value'] and v not in e['variants']: e['variants'].append(v)
        tokens[v] = tok
    return tokens, vault, refused


def apply(text, tokens):
    if not tokens: return text, 0
    alts = sorted(tokens, key=len, reverse=True)
    pat = lambda v: re.escape(v).replace('\\ ', '\\s+')
    rx = re.compile('(?<![\\w@])(%s)(?![\\w@])' % '|'.join('(?-i:%s)' % pat(v) if ' ' not in v and v.lower() in COMMON else pat(v) for v in alts), re.I)
    lower = {re.sub(r'\s+', ' ', v.lower()): t for v, t in tokens.items()}
    masked = [0]

    def sub(m):
        masked[0] += len(re.sub(r'\W', '', m.group(0)))
        return '[%s]' % lower[re.sub(r'\s+', ' ', m.group(0).lower())]
    return rx.sub(sub, text), masked[0]


def main(argv):
    args = [a for a in argv[1:] if not a.startswith('--')]
    opts = dict(zip(argv[1:], argv[2:] + ['']))
    if len(args) < 2 or '--help' in argv:
        print(__doc__.strip()); return 2
    text = read_text(args[0])
    with open(args[1], encoding='utf-8') as fh:
        items = json.load(fh)
    force = '--force' in argv
    tokens, vault, refused = plan(text, items, force)
    for v, why in refused: print('refused %r: %s' % (v, why), file=sys.stderr)
    out, masked = apply(text, tokens)
    letters = len(re.sub(r'\W', '', text)); share = masked / max(1, letters)
    if share > MAX_SHARE and letters >= MIN_LETTERS and not force:
        print('stopped: this would mask %.0f%% of the text, which suggests the list is too broad. Check it, or use --force.' % (100 * share), file=sys.stderr)
        return 1
    if '--out' in opts:
        with open(opts['--out'], 'w', encoding='utf-8') as fh: fh.write(out)
    else: sys.stdout.write(out)
    if '--key' in opts:
        with open(opts['--key'], 'w', encoding='utf-8') as fh:
            json.dump({'format': KEY['dataFormat'], 'version': 1, 'entries': list(vault.values())}, fh, ensure_ascii=False, indent=1)
        print('key written to %s: it contains the original values; keep it private.' % opts['--key'], file=sys.stderr)
    used = {t for t in tokens.values() if '[%s]' % t in out}
    print('%d placeholders, %d values not found in the text, %.0f%% of the text masked.' % (len(used), len([v for v in tokens if '[%s]' % tokens[v] not in out]), 100 * share), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
