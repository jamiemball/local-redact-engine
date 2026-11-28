// Restore: put the original values back into an AI tool's answer. Placeholders are matched tolerantly
// ([PERSON_1], PERSON_1, [Person 1], [PERSON-1], [PERSON_1]'s); unknown ones are reported and nothing is guessed.
import { CATEGORIES } from './categories.ts';
import type { Vault } from './vault.ts';

const CAT = new Set(CATEGORIES);
const BRACKETED = /\[\s*([A-Za-z]+(?:[ _-][A-Za-z]+)*?)[ _-]?(\d{1,5})\s*\]/g;
const BARE = new RegExp(`(?<![\\p{L}\\p{N}_])(${CATEGORIES.join('|')})[_-](\\d{1,5})(?![\\p{L}\\p{N}_])`, 'gu');

export interface RestoreResult {
  text: string; restored: number; unknown: string[]; unused: string[];
  marks: { start: number; end: number; kind: 'restored' | 'unknown' }[];   // in `text`: what was put back, and placeholders with no original
}
export function restore(text: string, vault: Vault): RestoreResult {
  const unknown = new Set<string>(), used = new Set<string>(), found: { v: string; kind: 'restored' | 'unknown' }[] = [];
  // Matches become markers first, so the second pattern never sees a value already put back
  const marker = (v: string, kind: 'restored' | 'unknown') => `\uE000${found.push({ v, kind }) - 1}\uE001`;
  const put = (whole: string, cat: string, n: string) => {
    const c = cat.toUpperCase().replace(/[ -]/g, '_');
    if (!CAT.has(c)) return whole;                                         // not one of our placeholders: leave it
    const token = `${c}_${+n}`, e = vault.entries.get(token);
    if (!e) { unknown.add(token); return marker(whole, 'unknown'); }
    used.add(token); return marker(e.value, 'restored');
  };
  // shortcut: private-use characters U+E000/U+E001 in the answer are dropped; they never occur in normal text
  const marked = text.replace(/[\uE000\uE001]/g, '').replace(BRACKETED, (w, c, n) => put(w, c, n)).replace(BARE, (w, c, n) => put(w, c, n));
  let out = '', at = 0; const marks: RestoreResult['marks'] = [];
  for (const m of marked.matchAll(/\uE000(\d+)\uE001/g)) {
    out += marked.slice(at, m.index); const f = found[+m[1]];
    marks.push({ start: out.length, end: out.length + f.v.length, kind: f.kind }); out += f.v; at = m.index! + m[0].length;
  }
  out += marked.slice(at);
  return { text: out, restored: marks.filter(m => m.kind === 'restored').length, unknown: [...unknown], unused: [...vault.entries.keys()].filter(t => !used.has(t)), marks };
}
