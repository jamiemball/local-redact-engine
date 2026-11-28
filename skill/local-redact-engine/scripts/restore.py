#!/usr/bin/env python3
"""Puts the original values back into text that contains placeholders (for example an AI tool's answer), using a key
from pseudonymise mode: the skill's key (JSON) or the app's key file (.lre-key), which are the same format.
Placeholders are matched tolerantly ([PERSON_1], PERSON_1, [Person 1], [PERSON-1]); unknown ones are reported and
left as they are. Nothing is guessed.

Usage: python3 scripts/restore.py KEY TEXT.md [--out OUT.md]
"""
import json
import sys

from _engine import KEY, read_text, restore


def open_key(raw):
    f = json.loads(raw)
    if f.get('format') != KEY['dataFormat']: raise ValueError('This is not a key file.')
    return {e['token']: e['value'] for e in f['entries']}


def main(argv):
    args = [a for a in argv[1:] if not a.startswith('--')]
    if len(args) < 2 or '--help' in argv:
        print(__doc__.strip()); return 2
    out_path = argv[argv.index('--out') + 1] if '--out' in argv else None
    args = [a for a in args if a != out_path]
    try:
        with open(args[0], encoding='utf-8') as fh: entries = open_key(fh.read())
    except (ValueError, KeyError) as e:
        print(str(e), file=sys.stderr); return 1
    text, n, unknown, unused = restore(read_text(args[1]), entries)
    if out_path:
        with open(out_path, 'w', encoding='utf-8') as fh: fh.write(text)
    else: sys.stdout.write(text)
    print('restored %d placeholder(s).' % n, file=sys.stderr)
    if unknown: print('not in the key, left as they are (the AI may have invented them): %s' % ', '.join('[%s]' % t for t in unknown), file=sys.stderr)
    if unused: print('in the key but not in this text: %d' % len(unused), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
