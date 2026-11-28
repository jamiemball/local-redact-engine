#!/usr/bin/env python3
"""Finds sensitive values with the same rules as the Local Redact Engine app (identifier patterns with checksums,
form fields, table columns, name lists). Prints one value per line, or JSON with --json. Add its findings to your list.

Usage: python3 scripts/scan.py FILE.md [--json] [--all]   (FILE may be - for standard input; Markdown or plain text)
--all also lists dates, money and job titles, which are left readable by default.
"""
import json
import sys

from _engine import OPTIONAL, read_text, scan


def findings(text, everything=False):
    spans = sorted((s for s in scan(text) if everything or s[2] not in OPTIONAL), key=lambda s: (s[0], -(s[1] - s[0])))
    merged = []
    for s in spans:                       # overlapping finds: keep the longest, prefer high confidence
        if merged and s[0] < merged[-1][1]:
            last = merged[-1]
            if (s[1] - s[0], s[3] == 'high') > (last[1] - last[0], last[3] == 'high'): merged[-1] = s
            continue
        merged.append(s)
    out = {}
    for s, e, cat, conf in merged:
        v = text[s:e]
        k = (v, cat)
        if k in out: out[k]['count'] += 1
        else: out[k] = {'value': v, 'category': cat, 'count': 1, 'confidence': conf}
    return list(out.values())


def main(argv):
    if len(argv) < 2 or argv[1] in ('-h', '--help'):
        print(__doc__.strip()); return 2
    f = findings(read_text(argv[1]), '--all' in argv)
    if '--json' in argv: print(json.dumps(f, ensure_ascii=False, indent=1))
    else:
        for x in f: print('%-18s %s%s%s' % (x['category'], x['value'], ' (%dx)' % x['count'] if x['count'] > 1 else '', '' if x['confidence'] == 'high' else '  [check]'))
        print('%d values found. Values marked [check] are less certain.' % len(f), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
