// Fingerprint of every redacted output on the development sets: a refactor must leave it unchanged.
// Usage: NATIVE=.cache/ortnode node eval/fingerprint.ts > before.txt   (then again after, and diff)
import { createHash } from 'node:crypto';
import { sets, lexicon, type Doc } from './lib/data.ts';
import { predictions } from './lib/model.ts';
import { redact } from '../app/src/core/redact.ts';
import { Vault } from '../app/src/core/vault.ts';

const S = await sets((process.argv[2] || 'v2-dev,v1,tab,public,rb-real,rb-synth,clean').split(',')), lex = lexicon();
const preds = await predictions(Object.values(S).flat());
const all = createHash('sha256');
for (const [name, docs] of Object.entries(S)) {
  const h = createHash('sha256'), extras = new Set(['DATE', 'MONEY', 'JOB_TITLE'] as const), vault = new Vault();
  for (const d of docs as Doc[]) {
    for (const r of [redact(d.text, preds.get(d.id) || [], lex, {}), redact(d.text, preds.get(d.id) || [], lex, { extras }, vault)])
      h.update(r.text + JSON.stringify(r.regions) + r.summary + JSON.stringify(r.leftovers));
  }
  const x = h.digest('hex'); all.update(x); console.log(name.padEnd(9), x.slice(0, 16));
}
console.log('all      ', all.digest('hex').slice(0, 16));
