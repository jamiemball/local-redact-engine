#!/usr/bin/env python3
"""Checks a redacted document against its original: listed values still present, identifiers the rules still find
(emails, phone numbers, ID and account numbers), and text that may have been lost (output much shorter than input).

Usage: python3 scripts/verify.py ORIGINAL.md REDACTED.md [--list LIST.json]
Exit code 0 when clean, 1 when there is something to fix (each problem is printed).
"""
import json
import re
import sys

from _engine import COMMON, OPTIONAL, read_text, rule_spans

PLACEHOLDER = re.compile(r'\[[A-Z_]+_\d+\]')


def check(original, redacted, items=()):
    problems = []
    for it in items:
        v = str(it.get('value', '')).strip()
        if v and re.search(r'(?<![\w@])%s(?![\w@])' % re.escape(v).replace('\\ ', '\\s+'), redacted, re.I):
            problems.append('still present: %r' % v)
    blank = PLACEHOLDER.sub(lambda m: ' ' * len(m.group(0)), redacted)
    for s, e, cat, conf in rule_spans(blank):
        if conf == 'high' and cat not in OPTIONAL: problems.append('%s still present: %r' % (cat, redacted[s:e]))
    # Redaction never removes ordinary lower-case words, so a drop in them means text was lost (not just masked)
    ordinary = lambda t: sum(1 for w in re.findall(r'(?<![\w@./:-])[a-z]+(?![\w@./:-])', PLACEHOLDER.sub(' ', t)) if w in COMMON)
    masked = original
    for it in items:                         # words inside listed values ("back injury") are meant to go
        v = str(it.get('value', '')).strip()
        if v: masked = re.sub(r'(?<![\w@])%s(?![\w@])' % re.escape(v).replace('\\ ', '\\s+'), ' ', masked, flags=re.I)
    before, after = ordinary(masked), ordinary(redacted)
    if after < 0.9 * before and before - after >= 3:   # small differences are noise (a word inside a masked phrase)
        problems.append('text may be lost: %d ordinary words in the original, %d in the output' % (before, after))
    return sorted(set(problems), key=problems.index)


def main(argv):
    args = [a for a in argv[1:] if not a.startswith('--')]
    if len(args) < 2 or '--help' in argv:
        print(__doc__.strip()); return 2
    items = []
    if '--list' in argv:
        with open(argv[argv.index('--list') + 1], encoding='utf-8') as fh: items = json.load(fh)
        args = [a for a in args if a != argv[argv.index('--list') + 1]]
    problems = check(read_text(args[0]), read_text(args[1]), items)
    for p in problems: print('PROBLEM: ' + p)
    print('OK: nothing found.' if not problems else '%d problem(s).' % len(problems))
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
