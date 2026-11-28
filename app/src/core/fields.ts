// Form fields and table columns: the value next to a sensitive label ("Key: value", also mid-line and
// "key is value"), in a two-column key/value table, or under a sensitive table header (which may sit below title rows).
import FIELDS from '../../../shared/rules/fields.json' with { type: 'json' };
import type { Span } from './rules.ts';

const KEYS = FIELDS.keys.map(k => [k.category, new RegExp(k.pattern, 'i')] as const);
const PLACEHOLDER = new RegExp(FIELDS.placeholderValue, 'i');
const LINE = new RegExp(FIELDS.fieldLine, 'gm');
const INLINE = FIELDS.inline.map(k => ({
  category: k.category,
  re: new RegExp(String.raw`\b(?:${k.keys})\b(?:\*\*|__)?` + (k.value === 'id' ? String.raw`(?:\s+(?:is|was|of|number|no\.?|#))?(?:,?\s+which is)?\s*[:#]?\s*` : String.raw`(?:\s*:|\s+(?:is|was))`) + String.raw`(?:\*\*|__)?\s*` +
    (k.value === 'id' ? String.raw`(?<v>(?=[A-Z0-9/.#-]*\d)[A-Z0-9][A-Z0-9/.#-]{2,30}|\d{3,8})(?![\p{L}\p{N}])` : String.raw`(?<v>[\p{L}][\p{L}'’ /-]{1,60}?)(?=\s*(?:[.,;)|\n]|\*\*|\s[-–•]\s|\s+\p{Lu}[\p{L}'’ ]{0,30}:|$))`), 'giud'),
}));
export const classifyKey = (key: string) => { const k = key.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().replace(/[:\-–]+$/, '').trim(); for (const [label, re] of KEYS) if (re.test(k)) return label; return null; };
const cut = (v: string) => v.replace(/\s{2,}.*$/s, '').replace(/\s[-–•|]\s.*$/s, '').replace(/\*\*.*$/s, '').replace(/[ \t]+$/, '');

export function fieldSpans(text: string): Span[] {
  const out: Span[] = [];
  const add = (start: number, v: string, label: string, source = 'field') => {
    const t = v.trim(); if (!t || PLACEHOLDER.test(t) || /^[[(]?\s*[xX ]?\s*[\])]?$/.test(t)) return;
    const s = start + v.indexOf(t); out.push({ start: s, end: s + t.length, label, score: 0.95, source });
  };
  // 1. "Key: value" on a line (also **Key:** value and - Key: value)
  for (const m of text.matchAll(LINE)) {
    const label = classifyKey(m[1]); if (!label) continue;
    add(m.index! + m[0].length - m[2].length, cut(m[2]), label);
  }
  // 1b. "Key | value" lines (tables flattened to text)
  for (const m of text.matchAll(/^[ \t]*([^|\n]{2,40}?)[ \t]+\|[ \t]+([^|\n]+?)[ \t]*$/gm)) {
    const label = classifyKey(m[1]); if (label) add(m.index! + m[0].lastIndexOf(m[2]), m[2], label, 'table');
  }
  // 2. "Key: value" and "key is value" in the middle of a line, for identifiers and special-category data
  for (const k of INLINE) for (const m of text.matchAll(k.re)) {
    const g = m.indices!.groups!.v; let v = m.groups!.v;
    if (k.category !== 'SECRET' && k.category !== 'REFERENCE' && k.category !== 'NATIONAL_ID') { v = v.replace(/\s+(?:and|or|but|which|who|that|as|in|at|for|with)\b.*$/s, ''); if (v.split(/\s+/).length > 5) continue; }
    add(g[0], v.replace(/[.,;:]+$/, ''), k.category);
  }
  // 3. Markdown tables: cells under a sensitive header (the header is the first row, among the first five, with a sensitive
  //    label), and two-column key/value tables
  const lines = text.split('\n'); let offset = 0; const starts = lines.map(l => { const s = offset; offset += l.length + 1; return s; });
  const cells = (l: string) => { const res: [number, number][] = []; let pos = l.indexOf('|') + 1; for (;;) { const nx = l.indexOf('|', pos); if (nx < 0) break; res.push([pos, nx]); pos = nx + 1; } return res; };
  const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l), isSep = (l: string) => /^\s*\|[\s:|-]+\|\s*$/.test(l);
  for (let i = 0; i < lines.length; i++) {
    if (!isRow(lines[i]) || (i > 0 && isRow(lines[i - 1]))) continue;
    let end = i; while (end < lines.length && isRow(lines[end])) end++;
    const rows: number[] = []; for (let j = i; j < end; j++) if (!isSep(lines[j])) rows.push(j);
    // key/value rows: first non-empty cell is a sensitive label, the next its value. A first row followed by a separator
    // is a header unless the table is mostly key/value rows ("| Employee | Benedict Kovács |" then "| --- | --- |").
    const cand = rows.map(j => {
      const cs = cells(lines[j]).filter(([a, b]) => lines[j].slice(a, b).trim());
      const label = cs.length === 2 && classifyKey(lines[j].slice(cs[0][0], cs[0][1]));
      return label && !classifyKey(lines[j].slice(cs[1][0], cs[1][1])) ? { j, label, v: cs[1] } : null;
    }).filter(c => c !== null);
    const kvTable = cand.length >= 2 && cand.length * 2 >= rows.length;
    const kv = new Set<number>();
    for (const c of cand) {
      if (!kvTable && c.j + 1 < end && isSep(lines[c.j + 1])) continue;
      kv.add(c.j); add(starts[c.j] + c.v[0], lines[c.j].slice(c.v[0], c.v[1]), c.label, 'table');
    }
    if (kvTable) { i = end - 1; continue; }
    const hi = rows.slice(0, 5).find(j => !kv.has(j) && cells(lines[j]).some(([a, b]) => classifyKey(lines[j].slice(a, b))));
    if (hi === undefined) continue;
    const head = cells(lines[hi]).map(([a, b]) => classifyKey(lines[hi].slice(a, b)));
    for (const j of rows) {
      if (j <= hi || kv.has(j)) continue;
      cells(lines[j]).forEach(([a, b], c) => { const label = head[c]; if (label) add(starts[j] + a, lines[j].slice(a, b), label, 'table'); });
    }
    i = end - 1;
  }
  return out;
}
