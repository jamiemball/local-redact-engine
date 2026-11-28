"""Shared code for the skill's scripts: the same rules, form-field and table rules, and name lists as the app.

Python 3.9+ standard library only. No network. The data comes from ../assets (generated from shared/rules).
"""
import gzip
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'assets')

# Unicode classes used by the shared (JavaScript) patterns, as ranges Python's re understands.
_L = ('a-zA-Z\u00aa\u00b5\u00ba\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02ff\u0370-\u03ff\u0400-\u052f\u0531-\u0587'
      '\u05d0-\u05ea\u0620-\u064a\u0900-\u0963\u1e00-\u1fff\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af')
_CLASSES = {'L': _L, 'Lu': 'A-Z\u00c0-\u00d6\u00d8-\u00de\u0100-\u017f', 'Ll': 'a-z\u00df-\u00f6\u00f8-\u00ff', 'N': '0-9'}
# JavaScript's \d \w \b are ASCII-only (Python's are Unicode: "age 59\u00bd", "\u6e0b\u8c372-24-12"), and its $ is the very end
# unless the m flag is set (Python's $ also matches before a final newline).
_W = 'A-Za-z0-9_'
_ESC = {'d': '[0-9]', 'D': '[^0-9]', 'w': '[%s]' % _W, 'W': '[^%s]' % _W,
        'b': '(?:(?<=[{0}])(?![{0}])|(?<![{0}])(?=[{0}]))'.format(_W), 'B': '(?:(?<=[{0}])(?=[{0}])|(?<![{0}])(?![{0}]))'.format(_W)}


def js_to_py(p, multiline=False):
    """Translates a JavaScript regex to Python: named groups, \\p{...} classes, and JavaScript's \\d \\w \\b and $."""
    out, i, in_class = [], 0, False
    while i < len(p):
        c = p[i]
        if c == '\\':
            m = re.match(r'\\[pP]\{(\w+)\}', p[i:])
            if m:
                ranges = _CLASSES[m.group(1)]
                neg = p[i + 1] == 'P'
                if in_class:
                    if neg:
                        raise ValueError('negated class inside [] is not supported: ' + p)
                    out.append(ranges)
                else:
                    out.append(('[^%s]' if neg else '[%s]') % ranges)
                i += len(m.group(0))
                continue
            e = p[i + 1:i + 2]
            if e in _ESC and not in_class:
                out.append(_ESC[e]); i += 2; continue
            if e in ('d', 'w') and in_class:
                out.append(_ESC[e][1:-1]); i += 2; continue
            if e in ('D', 'W') and in_class:
                raise ValueError('\\D or \\W inside [] is not supported: ' + p)
            out.append(p[i:i + 2]); i += 2; continue
        if c == '$' and not in_class and not multiline:
            out.append(r'\Z'); i += 1; continue
        if c == '[' and not in_class:
            in_class = True
        elif c == ']' and in_class:
            in_class = False
        elif c == '(' and not in_class and p.startswith('(?<', i) and p[i + 3] not in '=!':
            out.append('(?P<'); i += 3; continue
        out.append(c); i += 1
    return ''.join(out)


def _flags(js):
    f = 0
    if 'i' in js: f |= re.IGNORECASE
    if 'm' in js: f |= re.MULTILINE
    return f


def _load(name):
    with open(os.path.join(ASSETS, name), encoding='utf-8') as fh:
        return json.load(fh)


def _lines(name):
    with gzip.open(os.path.join(ASSETS, name), 'rt', encoding='utf-8') as fh:
        return set(line.strip() for line in fh if line.strip())


DATA = _load('rules.json')
FIRST, COMMON = _lines('names.txt.gz'), _lines('common.txt.gz')


def _expand(p):
    return re.sub(r'\{\{(\w+)\}\}', lambda m: DATA['macros'][m.group(1)], p)


def luhn(s):
    d = re.sub(r'\D', '', s)
    if not 13 <= len(d) <= 19: return False
    total, alt = 0, False
    for ch in reversed(d):
        n = int(ch)
        if alt:
            n *= 2
            if n > 9: n -= 9
        total += n; alt = not alt
    return total % 10 == 0


def iban(s):
    t = re.sub(r'\s', '', s).upper()
    if not 15 <= len(t) <= 34: return False
    r = ''.join(str(ord(c) - 55) if c.isalpha() else c for c in t[4:] + t[:4])
    return r.isdigit() and int(r) % 97 == 1


def aba(s):
    d = re.sub(r'\D', '', s)
    return len(d) == 9 and sum(int(d[i]) * (3, 7, 1)[i % 3] for i in range(9)) % 10 == 0


def ssn(s):
    a, b, c = (re.split(r'[- ]', s) + ['', ''])[:3]
    return a not in ('000', '666') and not a.startswith('9') and b != '00' and c != '0000'


VALIDATORS = {
    'luhn': luhn, 'iban': iban, 'aba': aba, 'ssn': ssn,
    'ipv6Like': lambda s: bool(re.search(r'[a-f]', s, re.I)) or '::' in s,
    'secretLike': lambda s: bool(re.search(r'[\d\W_]', s)) and not re.match(r'^[a-z]+[.,]?$', s, re.I),
    'phoneShape': lambda s: bool(re.search(r'[\s.()-]', s.strip())) or bool(re.match(r'^\+|^0', s.strip())),
    'hasDigitAndUpper': lambda s: bool(re.search(r'\d', s)) and bool(re.search(r'[A-Z]', s)),
    'project': lambda s: s.lower() not in COMMON,
    'orgName': lambda s: not all(w == '&' or w.lower() in COMMON for w in s.split()),
}

RULES = []
for r in DATA['rules']:
    ctx = None
    if r.get('contextPattern'):
        ctx = re.compile(js_to_py(r['contextPattern']), re.I)
    elif r.get('context'):
        ctx = re.compile(js_to_py('(?:%s)[^\\n]{0,25}$' % r['context']), re.I)
    RULES.append(dict(r, re=re.compile(js_to_py(_expand(r['pattern']), 'm' in r.get('flags', '')), _flags(r.get('flags', ''))), ctx=ctx))


def rule_spans(text):
    """Every rule match: (start, end, category, confidence)."""
    out = []
    for r in RULES:
        for m in r['re'].finditer(text):
            if 'v' in r['re'].groupindex and m.group('v') is not None:
                s, v = m.start('v'), m.group('v')
            else:
                s, v = m.start(), m.group(0)
            if r.get('trimPunct'): v = re.sub(r'[.,;:!?]+$', '', v)
            if r.get('validate') and not VALIDATORS[r['validate']](v): continue
            if r.get('minDigits') and len(re.sub(r'\D', '', v)) < r['minDigits']: continue
            if r['ctx'] and not r['ctx'].search(text[max(0, s - r.get('window', 40)):s]): continue
            if v: out.append((s, s + len(v), r['category'], 'medium' if r.get('confidence') == 'medium' else 'high'))
    return out


F = DATA['fields']
KEYS = [(k['category'], re.compile(js_to_py(k['pattern']), re.I)) for k in F['keys']]
PLACEHOLDER = re.compile(js_to_py(F['placeholderValue']), re.I)
LINE = re.compile(js_to_py(F['fieldLine'], True), re.M)


def classify_key(key):
    k = re.sub(r'[:\-\u2013]+$', '', re.sub(r'\s+', ' ', re.sub(r'[*_`#]', '', key)).strip()).strip()
    for cat, rx in KEYS:
        if rx.search(k): return cat
    return None


def _cut(v):
    """The value ends at a double space, a " - " or "|" separator, or bold markers (as fields.ts cut())."""
    for p in (r'\s{2,}.*', r'\s[-\u2013\u2022|]\s.*', r'\*\*.*'): v = re.sub(p, '', v, flags=re.S)
    return re.sub(r'[ \t]+\Z', '', v)


def field_spans(text):
    """Values next to sensitive labels ("Employee Name: ...") and under sensitive table headers."""
    out = []

    def add(s, raw, cat):
        v = raw.strip()
        if not v or PLACEHOLDER.search(v) or re.match(r'^[\[(]?\s*[xX ]?\s*[\])]?$', v): return
        s += raw.index(v); out.append((s, s + len(v), cat, 'high'))

    for m in LINE.finditer(text):
        cat = classify_key(m.group(1))
        if cat: add(m.start(2), _cut(m.group(2)), cat)
    lines, starts, off = text.split('\n'), [], 0
    for line in lines: starts.append(off); off += len(line) + 1

    def cells(line):
        res, pos = [], line.find('|') + 1
        while True:
            nx = line.find('|', pos)
            if nx < 0: return res
            res.append((pos, nx)); pos = nx + 1

    def is_row(l): return re.match(r'^\s*\|.*\|\s*$', l)
    def is_sep(l): return re.match(r'^\s*\|[\s:|-]+\|\s*$', l)

    # Same as the app (fields.ts, step 3): two-column key/value tables, else cells under a sensitive header row.
    i = 0
    while i < len(lines):
        if not is_row(lines[i]) or (i > 0 and is_row(lines[i - 1])): i += 1; continue
        end = i
        while end < len(lines) and is_row(lines[end]): end += 1
        rows = [j for j in range(i, end) if not is_sep(lines[j])]
        cand = []
        for j in rows:
            cs = [(a, b) for a, b in cells(lines[j]) if lines[j][a:b].strip()]
            label = len(cs) == 2 and classify_key(lines[j][cs[0][0]:cs[0][1]])
            if label and not classify_key(lines[j][cs[1][0]:cs[1][1]]): cand.append((j, label, cs[1]))
        kv_table = len(cand) >= 2 and len(cand) * 2 >= len(rows)
        kv = set()
        for j, label, (a, b) in cand:
            if not kv_table and j + 1 < end and is_sep(lines[j + 1]): continue
            kv.add(j); add(starts[j] + a, lines[j][a:b], label)
        if not kv_table:
            hi = next((j for j in rows[:5] if j not in kv and any(classify_key(lines[j][a:b]) for a, b in cells(lines[j]))), None)
            if hi is not None:
                head = [classify_key(lines[hi][a:b]) for a, b in cells(lines[hi])]
                for j in rows:
                    if j <= hi or j in kv: continue
                    for c, (a, b) in enumerate(cells(lines[j])):
                        if c < len(head) and head[c]: add(starts[j] + a, lines[j][a:b], head[c])
        i = end
    return out


NAME = re.compile(r"(?<![\w@.])([A-Z][a-z\u00e0-\u00ff'\u2019-]{1,})(?:\s+((?:Mc|Mac|O')?[A-Z][a-z\u00e0-\u00ff'\u2019-]+))?(?![\w@])")


def name_spans(text):
    """A capitalised first name from the name lists that is not an ordinary word, plus an optional surname."""
    out = []
    for m in NAME.finditer(text):
        f = m.group(1)
        if f.lower() not in FIRST or f.lower() in COMMON: continue
        end = m.end(2) if m.group(2) and m.group(2).lower() not in COMMON else m.end(1)
        out.append((m.start(1), end, 'PERSON', 'medium'))
    return out


def scan(text):
    return rule_spans(text) + field_spans(text) + name_spans(text)


# ---- placeholders, keys and restore (same rules as the app: app/src/core/vault.ts and restore.ts) ----
CATEGORIES = DATA['categories']
KEY = DATA['key']
OPTIONAL = {'DATE', 'MONEY', 'JOB_TITLE'}   # left readable unless the user asks (same defaults as the app)
ID_LIKE = {'NATIONAL_ID', 'FINANCIAL_ACCOUNT', 'REFERENCE', 'PHONE'}
TITLE = re.compile(r'^(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sir|Dame|Lord|Lady)\.?\s+', re.I)


def norm_key(category, value):
    s = re.sub(r'\s+', ' ', value).strip()
    if category in ID_LIKE:
        return category + ':' + re.sub(r'[\W_]', '', s).upper()
    if category == 'PERSON':
        s = TITLE.sub('', s)
    return category + ':' + re.sub(r'[.,;:]+$', '', re.sub(r"[’']s$", '', s)).lower()


BRACKETED = re.compile(r'\[\s*([A-Za-z]+(?:[ _-][A-Za-z]+)*?)[ _-]?(\d{1,5})\s*\]')
BARE = re.compile(r'(?<![\w])(%s)[_-](\d{1,5})(?![\w])' % '|'.join(CATEGORIES))


def restore(text, entries):
    """entries: {token: value}. Returns (text, restored count, unknown tokens, unused tokens). Nothing is guessed."""
    unknown, used, count, found = [], set(), [0], []

    def put(m):
        cat = re.sub(r'[ -]', '_', m.group(1).upper())
        if cat not in CATEGORIES: return m.group(0)
        token = '%s_%d' % (cat, int(m.group(2)))
        if token not in entries:
            if token not in unknown: unknown.append(token)
            return m.group(0)
        used.add(token); count[0] += 1; found.append(entries[token])
        return '\ue000%d\ue001' % (len(found) - 1)   # a marker, so the second pattern never sees a value put back
    out = BARE.sub(put, BRACKETED.sub(put, re.sub('[\ue000\ue001]', '', text)))
    out = re.sub('\ue000(\\d+)\ue001', lambda m: found[int(m.group(1))], out)
    return out, count[0], unknown, [t for t in entries if t not in used]


def read_text(path):
    import sys
    if path == '-': return sys.stdin.read()
    with open(path, encoding='utf-8-sig') as fh:
        return fh.read().replace('\r\n', '\n')
