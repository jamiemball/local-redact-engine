// Accuracy report: the app's full redaction path with default settings on every evaluation set.
// Usage: NATIVE=.cache/ortnode node eval/run.ts [sets=v2-dev,v1,tab,public,rb-real,rb-synth,clean]
//   v2-test is the locked half: score it only at milestones (pass it explicitly), never list its items.
//   MISSES=1 / WRONG=1 write the missed items / wrong redactions of the non-locked sets to .cache/eval/{misses,wrong}.txt
import fs from 'node:fs';
import { sets, lexicon, type Doc } from './lib/data.ts';
import { predictions } from './lib/model.ts';
import { redact } from '../app/src/core/redact.ts';

const which = (process.argv[2] || 'v2-dev,v1,tab,public,rb-real,rb-synth,clean').split(',');
const S = await sets(which), lex = lexicon();
const preds = await predictions(Object.values(S).flat());
const ALNUM = /[\p{L}\p{N}]/u, MONEY = /^\s*(?:£|\$|€|GBP|USD|EUR)/;
const misses: string[] = [], wrongs: string[] = [];
const pct = (a: number, b: number) => b ? `${(100 * a / b).toFixed(1).padStart(5)}%` : '    -';
console.log(`Local Redact Engine accuracy, ${new Date().toISOString().slice(0, 10)}, default settings\n`);
console.log(`${'set'.padEnd(10)} ${'docs'.padStart(5)} ${'recall'.padStart(7)} ${'leaking'.padStart(8)} ${'wrong/1k'.padStart(9)} ${'wrong %'.padStart(8)} ${'clean untouched'.padStart(16)} ${'public kept'.padStart(12)}`);
for (const [name, docs] of Object.entries(S)) {
  let core = 0, full = 0, leakDocs = 0, pDocs = 0, words = 0, regions = 0, wrong = 0, cleanDocs = 0, untouched = 0, pub = 0, pubKept = 0;
  const byCat: Record<string, [number, number]> = {};
  const locked = name === 'v2-test';
  for (const d of docs as Doc[]) {
    const r = redact(d.text, preds.get(d.id) || [], lex, {});
    const m = new Uint8Array(d.text.length); for (const g of r.regions) m.fill(1, g.start, g.end);
    const gold = new Uint8Array(d.text.length); for (const g of d.gold) if (g.tier === 'core' || g.tier === 'quasi') gold.fill(1, g.start, g.end);
    words += d.text.split(/\s+/).filter(Boolean).length; regions += r.regions.length;
    for (const g of r.regions) {
      let hit = false; for (let i = g.start; i < g.end; i++) if (gold[i]) { hit = true; break; }
      if (!hit) { wrong++; if (!locked) wrongs.push(`${name}\t${d.id}\t${g.category}/${g.source}\t${JSON.stringify(d.text.slice(g.start, g.end))}\t…${d.text.slice(Math.max(0, g.start - 40), g.end + 30).replace(/\s+/g, ' ')}…`); }
    }
    let leak = false, hasCore = false;
    for (const g of d.gold) {
      if (g.tier === 'nomask') { pub++; let masked = false; for (let i = g.start; i < g.end; i++) if (m[i] && ALNUM.test(d.text[i])) masked = true; if (!masked) pubKept++; continue; }
      if (g.tier !== 'core' || MONEY.test(d.text.slice(g.start, g.end))) continue;
      let tot = 0, cov = 0; for (let i = g.start; i < g.end; i++) if (ALNUM.test(d.text[i])) { tot++; if (m[i]) cov++; }
      if (!tot) continue;
      hasCore = true; core++; const c = (byCat[g.label] ??= [0, 0]); c[0]++;
      if (cov === tot) { full++; c[1]++; } else { leak = true; if (!locked) misses.push(`${name}\t${d.id}\t${g.label}\t${cov ? 'partial' : 'MISSED'}\t${JSON.stringify(d.text.slice(g.start, g.end))}\t…${d.text.slice(Math.max(0, g.start - 50), g.end + 30).replace(/\s+/g, ' ')}…`); }
    }
    if (hasCore) { pDocs++; if (leak) leakDocs++; } else { cleanDocs++; if (!r.regions.length) untouched++; }
  }
  console.log(`${name.padEnd(10)} ${String(docs.length).padStart(5)} ${pct(full, core).padStart(7)} ${pct(leakDocs, pDocs).padStart(8)} ${(1000 * wrong / words).toFixed(1).padStart(9)} ${pct(wrong, regions).padStart(8)} ${(cleanDocs ? `${pct(untouched, cleanDocs)} of ${cleanDocs}` : '-').padStart(16)} ${pct(pubKept, pub).padStart(12)}`);
  if (process.env.CATS) console.log('           ' + Object.entries(byCat).sort((a, b) => b[1][0] - a[1][0]).map(([k, [t, f]]) => `${k} ${pct(f, t).trim()}/${t}`).join('  '));
}
console.log('\nrecall: must-redact items with every letter and digit masked. leaking: documents with any item not fully masked.');
console.log('wrong: redactions that cover nothing sensitive (per 1,000 words, and as a share of all redactions).');
console.log('clean untouched: documents with nothing to redact that come out unchanged. public kept: public names, products and links left readable.');
if (process.env.MISSES) fs.writeFileSync('.cache/eval/misses.txt', misses.join('\n') + '\n');
if (process.env.WRONG) fs.writeFileSync('.cache/eval/wrong.txt', wrongs.join('\n') + '\n');
