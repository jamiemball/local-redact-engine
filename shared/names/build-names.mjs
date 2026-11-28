// Builds shared/names/lexicon.json.gz: first names, surnames, ordinary English words and country names.
// Sources (all permissive or public domain; credited in NOTICE):
//  - first names: US Census 1990 (public domain), ONS baby names England and Wales 2025 (OGL v3), Wikidata given names (CC0)
//  - surnames: US Census 1990 top 50,000 (public domain), Wikidata family names with a Wikipedia article (CC0)
//  - ordinary words: SCOWL sizes 10-35 via npm `wordlist-english` (SCOWL licence)
//  - countries: Intl.DisplayNames (built into Node)
//  - towns: GeoNames (CC BY 4.0): every populated place in the UK and Ireland, and cities of 15,000+ people worldwide
// Faker is deliberately not used: the synthetic evaluation data was probably generated with it.
// Inputs are downloaded into .cache/names by fetch-names.sh. Run: node shared/names/build-names.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as XLSX from 'xlsx';
const C = '.cache/names', W = '.cache/tools/node_modules/wordlist-english';
const common = new Set();
for (const n of [10, 20, 35]) for (const w of JSON.parse(fs.readFileSync(`${W}/english-words-${n}.json`))) if (w === w.toLowerCase()) common.add(w);
const first = new Set(), last = new Set();
const ok = n => /^[\p{L}][\p{L}'’-]{1,}$/u.test(n);
for (const f of ['dist.female.first', 'dist.male.first']) for (const l of fs.readFileSync(`${C}/${f}`, 'utf8').split('\n')) { const n = l.split(/\s+/)[0]; if (n) first.add(n.toLowerCase()); }
for (const l of fs.readFileSync(`${C}/dist.all.last`, 'utf8').split('\n').slice(0, 50000)) { const n = l.split(/\s+/)[0]; if (n) last.add(n.toLowerCase()); }
for (const f of fs.readdirSync(C).filter(f => f.startsWith('ons-'))) {
  const wb = XLSX.read(fs.readFileSync(`${C}/${f}`));
  for (const s of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1 });
    const h = rows.findIndex(r => r.includes('Name')); if (h < 0) continue;   // only the "Name" column: other columns hold regions and months
    const col = rows[h].indexOf('Name');
    for (const r of rows.slice(h + 1)) { const v = r[col]; if (typeof v === 'string' && ok(v) && v !== 'All Names') first.add(v.toLowerCase()); }
  }
}
for (const f of fs.readdirSync(C).filter(f => f.startsWith('wd-'))) for (const s of fs.readFileSync(`${C}/${f}`, 'utf8').split('\n').slice(1)) {
  const n = s.replace(/^"|"$/g, '').trim(); if (ok(n)) (f.includes('family') ? last : first).add(n.toLowerCase());
}
const dn = new Intl.DisplayNames(['en'], { type: 'region' }); const countries = new Set();
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b); try { const n = dn.of(c); if (n && n !== c) countries.add(n.toLowerCase()); } catch {} }
['united kingdom of great britain and northern ireland', 'republic of turkey', 'great britain', 'england', 'scotland', 'wales', 'northern ireland', 'europe', 'usa', 'u.s.', 'uk', 'eu', 'european union', 'united states of america'].forEach(x => countries.add(x));
const towns = new Set();
for (const f of ['GB', 'IE', 'cities15000']) for (const l of fs.readFileSync(`${C}/${f}.txt`, 'utf8').split('\n')) {
  const c = l.split('\t'); if (c[6] !== 'P') continue;
  for (const n of [c[1], c[2]]) if (n && /^\p{Lu}[\p{L}'’. -]{1,40}$/u.test(n) && !countries.has(n.toLowerCase())) towns.add(n.toLowerCase());
}
const sorted = s => [...s].sort();
const out = JSON.stringify({ sources: 'US Census 1990; ONS baby names 2025 (OGL v3); Wikidata (CC0); SCOWL; Intl.DisplayNames; GeoNames (CC BY 4.0)', first: sorted(first), last: sorted(last), common: sorted(common), countries: sorted(countries), towns: sorted(towns) });
const gz = zlib.gzipSync(out, { level: 9, mtime: 0 });
fs.writeFileSync('shared/names/lexicon.json.gz', gz);
console.log({ first: first.size, last: last.size, common: common.size, countries: countries.size, towns: towns.size, gzipKB: Math.round(gz.length / 1024) });
