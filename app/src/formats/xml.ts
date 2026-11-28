// A small XML tokenizer for Office Open XML parts. DOMParser is not available in workers, and these parts are machine-written.
export type Tok = { t: 'open' | 'close' | 'self'; name: string; attrs: string } | { t: 'text'; text: string };
const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? safeChar(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
const safeChar = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');

export function* tokens(xml: string): Generator<Tok> {
  const re = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][\s\S]*?>|([^<]+)/g;
  for (const m of xml.matchAll(re)) {
    if (m[6] !== undefined) yield { t: 'text', text: decode(m[6]) };
    else if (m[5] !== undefined) yield { t: 'text', text: m[5] };
    else if (m[2]) yield { t: m[1] ? 'close' : m[4] ? 'self' : 'open', name: m[2], attrs: m[3] || '' };
  }
}
export const attr = (attrs: string, name: string) => { const m = attrs.match(new RegExp(`(?:^|\\s)${name.replace(/[.:]/g, '\\$&')}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return m ? decode(m[1] ?? m[2]) : undefined; };

/** Relationship id -> target, from a .rels part. */
export function rels(xml: string | undefined) {
  const out = new Map<string, string>();
  if (xml) for (const t of tokens(xml)) if (t.t !== 'text' && t.name === 'Relationship') out.set(attr(t.attrs, 'Id')!, attr(t.attrs, 'Target')!);
  return out;
}

const cellText = (v: string) => v.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
export function mdTable(rows: string[][]) {
  rows = rows.filter(r => r.some(c => c.trim()));
  if (!rows.length) return '';
  const w = Math.max(...rows.map(r => r.length));
  const line = (r: string[]) => '| ' + Array.from({ length: w }, (_, i) => cellText(r[i] ?? '')).join(' | ') + ' |';
  return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n');
}
