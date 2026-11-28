// Generates skill/local-redact-engine/assets from shared/ (rules, field keys, name lists) so the skill and the app use
// the same data, and tests/parity.json: the app's rule and field matches on sample texts, which the skill's tests
// compare with its own. Run: node skill/build-assets.ts   (--check fails if the committed files are out of date)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { CATEGORIES } from '../app/src/core/categories.ts';
import { KEY_DATA_FORMAT } from '../app/src/core/vault.ts';
import { ruleSpans } from '../app/src/core/rules.ts';
import { fieldSpans } from '../app/src/core/fields.ts';
import { makeLexicon } from '../app/src/core/lexicon.ts';
const ROOT = path.resolve(import.meta.dirname, '..'), A = path.join(ROOT, 'skill/local-redact-engine/assets');
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/rules/rules.json'), 'utf8'));
const fields = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/rules/fields.json'), 'utf8'));
const lex = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'shared/names/lexicon.json.gz'))).toString());
const common = new Set<string>(lex.common);
const GOLDEN = path.join(ROOT, 'app/test/fixtures/golden');
const TRICKY = [   // differences between JavaScript and Python regexes found on the evaluation sets
  'Can withdraw without penalty at age 59½.',
  'Address: 〒150-0002 東京都渋谷区渋谷2-24-12',
  'BENEFICIARY ACCOUNT NUMBER:\n5639032797\n\nSWIFT/BIC:\nBOFAUS3N\n',
  '5. Date of birth\n08/09/2001\n\nunder policy\n554892130. We will notify you',
  '| Employee name | Benedict Kovács |\n| --- | --- |\n| Department | Finance |\n| Phone | 028 9649 6878 |\n| NHS number | 854-701-2419 |',
  'Card Number: **** 1234 (Last 4 digits)\nName of Organization: Maryland Office - Consumer Protection',
  '| Last Name | Notes |\n| --- | --- |\n| Okafor | fine |',
];
const lexicon = makeLexicon(lex);
const samples = [...fs.readdirSync(GOLDEN).sort().map(f => fs.readFileSync(path.join(GOLDEN, f), 'utf8')), ...TRICKY];
const pairs = (t: string, spans: { label: string; start: number; end: number }[]) => spans.map(s => [s.label, t.slice(s.start, s.end)]);
const parity = samples.map(text => ({ text, rules: pairs(text, ruleSpans(text, lexicon)), fields: pairs(text, fieldSpans(text)) }));
const out: Record<string, Buffer> = {
  'rules.json': Buffer.from(JSON.stringify({ about: 'Generated from shared/rules by skill/build-assets.ts. Do not edit.', categories: CATEGORIES, key: { dataFormat: KEY_DATA_FORMAT }, macros: rules.macros, rules: rules.rules, fields: { keys: fields.keys, placeholderValue: fields.placeholderValue, fieldLine: fields.fieldLine } }, null, 1) + '\n'),
  'names.txt.gz': zlib.gzipSync([...lex.first].filter((n: string) => !common.has(n)).sort().join('\n') + '\n', { level: 9, mtime: 0 } as any),
  'common.txt.gz': zlib.gzipSync([...common].sort().join('\n') + '\n', { level: 9, mtime: 0 } as any),
  '../tests/parity.json': Buffer.from(JSON.stringify(parity, null, 1) + '\n'),
};
let stale = false;
for (const [f, b] of Object.entries(out)) {
  const p = path.join(A, f), same = fs.existsSync(p) && (f.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(p)).equals(zlib.gunzipSync(b)) : fs.readFileSync(p).equals(b));
  if (process.argv.includes('--check')) { if (!same) { console.error(`${f} is out of date: run node skill/build-assets.ts`); stale = true; } }
  else if (!same) { fs.writeFileSync(p, b); console.log(`wrote ${f} (${(b.length / 1024).toFixed(0)} KB)`); }
}
if (stale) process.exit(1);
