"""Tests for the skill's scripts. Run: python3 -m unittest discover -s skill/local-redact-engine/tests"""
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = os.path.join(HERE, '..', 'scripts')
sys.path.insert(0, SCRIPTS)

import _engine  # noqa: E402
import apply  # noqa: E402
import restore  # noqa: E402
import scan  # noqa: E402
import verify  # noqa: E402

DOC = """# Supervision notes

Employee Name: Harriet Okonjo
NI number QQ 12 34 56 C, email h.okonjo@example.co.uk, phone 07700 900452.
Card 4111 1111 1111 1111. Priya Raman joined the call.

| Last Name | Notes |
| --- | --- |
| Okafor | fine |
"""


class Scan(unittest.TestCase):
    def test_finds_identifiers_fields_tables_names(self):
        found = {(f['category'], f['value']) for f in scan.findings(DOC)}
        for want in [('PERSON', 'Harriet Okonjo'), ('NATIONAL_ID', 'QQ 12 34 56 C'), ('EMAIL', 'h.okonjo@example.co.uk'),
                     ('PHONE', '07700 900452'), ('FINANCIAL_ACCOUNT', '4111 1111 1111 1111'), ('PERSON', 'Priya Raman'), ('PERSON', 'Okafor')]:
            self.assertIn(want, found)

    def test_checksums_reject(self):
        vals = {f['value'] for f in scan.findings('Card 4111 1111 1111 1112 and IBAN GB82 WEST 1234 5698 7654 33.')}
        self.assertNotIn('4111 1111 1111 1112', vals)

    def test_all_rules_compile(self):
        self.assertEqual(len(_engine.RULES), len(_engine.DATA['rules']))

    def test_same_matches_as_the_app(self):
        # parity.json holds the app's matches (skill/build-assets.ts). Rules must agree exactly; the app finds more
        # fields (mid-line "his number is ...", flattened tables), so the skill's must be among them.
        with open(os.path.join(HERE, 'parity.json'), encoding='utf-8') as fh:
            samples = json.load(fh)
        from collections import Counter
        for d in samples:
            t = d['text']
            self.assertEqual(Counter((c, t[s:e]) for s, e, c, _ in _engine.rule_spans(t)), Counter(map(tuple, d['rules'])), t[:60])
            self.assertFalse(Counter((c, t[s:e]) for s, e, c, _ in _engine.field_spans(t)) - Counter(map(tuple, d['fields'])), t[:60])


class Apply(unittest.TestCase):
    def test_numbering_variants_and_guards(self):
        text = 'Ms Raman met Priya Raman. Priya emailed priya@example.com. The meeting was long.'
        items = [{'value': 'Priya Raman', 'category': 'PERSON'}, {'value': 'Ms Raman', 'category': 'PERSON'}, {'value': 'Priya', 'category': 'PERSON'},
                 {'value': 'priya@example.com', 'category': 'EMAIL'}, {'value': 'meeting', 'category': 'PERSON'}]
        tokens, vault, refused = apply.plan(text, items)
        out, _ = apply.apply(text, tokens)
        self.assertEqual(out, '[PERSON_1] met [PERSON_1]. [PERSON_1] emailed [EMAIL_1]. The meeting was long.')
        self.assertEqual([r[0] for r in refused], ['meeting'])
        self.assertEqual(sorted(vault['PERSON_1']['variants']), ['Priya', 'Priya Raman'])

    def test_runaway_stops(self):
        with tempfile.TemporaryDirectory() as d:
            doc, lst = os.path.join(d, 'a.md'), os.path.join(d, 'l.json')
            open(doc, 'w').write('Zorblax Quentaro Vexmoor said hello. ' * 30)
            json.dump([{'value': 'Zorblax Quentaro Vexmoor', 'category': 'PERSON'}], open(lst, 'w'))
            r = subprocess.run([sys.executable, os.path.join(SCRIPTS, 'apply.py'), doc, lst], capture_output=True, text=True)
            self.assertEqual(r.returncode, 1); self.assertIn('stopped', r.stderr)


class Verify(unittest.TestCase):
    def test_leftovers_and_loss(self):
        items = [{'value': 'Harriet Okonjo', 'category': 'PERSON'}]
        bad = DOC.replace('Harriet Okonjo', '[PERSON_1]')
        problems = verify.check(DOC, bad, items)
        self.assertTrue(any('EMAIL' in p for p in problems))
        self.assertTrue(any('lost' in p for p in verify.check(DOC, '[PERSON_1]', items)))
        tokens, _, _ = apply.plan(DOC, [{'value': f['value'], 'category': f['category']} for f in scan.findings(DOC)])
        good, _ = apply.apply(DOC, tokens)
        self.assertEqual(verify.check(DOC, good, items), [])


class Restore(unittest.TestCase):
    def test_app_key_file(self):
        with open(os.path.join(HERE, 'app-key.lre-key')) as fh:
            entries = restore.open_key(fh.read())
        out, n, unknown, unused = _engine.restore('[Person 1] (PERSON_1) at [ORGANISATION-1] wrote [EMAIL_1]; [PERSON_9] too.', entries)
        self.assertEqual(out, 'Priya Raman (Priya Raman) at Halcyon Robotics Ltd wrote priya.raman@example.com; [PERSON_9] too.')
        self.assertEqual((n, unknown, unused), (4, ['PERSON_9'], []))
        with self.assertRaises(ValueError):
            restore.open_key('{"format": "something-else"}')

    def test_restore_puts_each_value_back_once(self):
        out, n, unknown, _ = _engine.restore('[REFERENCE_1] and PERSON_1', {'REFERENCE_1': 'see PERSON_1', 'PERSON_1': 'Priya Raman'})
        self.assertEqual((out, n, unknown), ('see PERSON_1 and Priya Raman', 2, []))

    def test_skill_key_round_trip(self):
        tokens, vault, _ = apply.plan(DOC, [{'value': 'Harriet Okonjo', 'category': 'PERSON'}])
        out, _ = apply.apply(DOC, tokens)
        key = json.dumps({'format': _engine.KEY['dataFormat'], 'version': 1, 'entries': list(vault.values())})
        self.assertEqual(_engine.restore(out, restore.open_key(key))[0], DOC)


class Frontmatter(unittest.TestCase):
    # The Agent Skills spec's rules (agentskills.io/specification): only standard keys, name = folder name.
    def test_spec(self):
        root = os.path.dirname(HERE)
        with open(os.path.join(root, 'SKILL.md'), encoding='utf-8') as fh:
            text = fh.read()
        head = text.split('---\n')[1]
        keys = [l.split(':')[0] for l in head.splitlines() if l and not l.startswith(' ')]
        self.assertTrue(set(keys) <= {'name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'}, keys)
        name = re.search(r'^name: (.+)$', head, re.M).group(1)
        self.assertEqual(name, os.path.basename(root))
        self.assertRegex(name, r'^[a-z0-9]+(-[a-z0-9]+)*$')
        desc = ' '.join(l.strip() for l in head.split('description:')[1].split('\nlicense:')[0].splitlines()).replace('>-', '').strip()
        self.assertTrue(0 < len(desc) <= 1024)
        self.assertLess(len(text.splitlines()), 300)
        for ref in re.findall(r'`((?:references|scripts|assets)/[\w./-]+)`', text):
            self.assertTrue(os.path.exists(os.path.join(root, ref)), ref)


if __name__ == '__main__':
    unittest.main()
