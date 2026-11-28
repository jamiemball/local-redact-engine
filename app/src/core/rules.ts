// Rules v1: UK + US/EU identifier patterns with checksums and context words. Data lives in shared/rules/rules.json.
import RULES from '../../../shared/rules/rules.json' with { type: 'json' };
import type { Lexicon } from './lexicon.ts';

export interface Span { start: number; end: number; label: string; score: number; source: string; rescued?: boolean; value?: string }

const luhn = (s: string) => { const d = s.replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false; let sum = 0, alt = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } sum += n; alt = !alt; } return sum % 10 === 0; };
const iban = (s: string) => { const t = s.replace(/\s/g, '').toUpperCase(); if (t.length < 15 || t.length > 34) return false; const r = (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55)); let m = 0; for (const ch of r) m = (m * 10 + +ch) % 97; return m === 1; };
const aba = (s: string) => { const d = s.replace(/\D/g, ''); if (d.length !== 9) return false; const w = [3, 7, 1]; let t = 0; for (let i = 0; i < 9; i++) t += +d[i] * w[i % 3]; return t % 10 === 0; };
const ssn = (s: string) => { const [a, b, c] = s.split(/[- ]/); return a !== '000' && a !== '666' && a[0] !== '9' && b !== '00' && c !== '0000'; };
export const VALIDATORS: Record<string, (s: string, lex?: Lexicon) => boolean> = {
  luhn, iban, aba, ssn,
  ipv6Like: s => /[a-f]/i.test(s) || s.includes('::'),
  secretLike: s => /[\d\W_]/.test(s) && !/^[a-z]+[.,]?$/i.test(s),
  phoneShape: s => /[\s.()-]/.test(s.trim()) || /^\+|^0/.test(s.trim()),
  hasDigitAndUpper: s => /\d/.test(s) && /[A-Z]/.test(s),
  project: (s, lex) => !lex || !lex.common.has(s.toLowerCase()),
  orgName: (s, lex) => !lex || !s.split(/\s+/).every(w => w === '&' || lex.common.has(w.toLowerCase())),   // not only ordinary words ("Finance - Budget")
};

interface RuleDef { id: string; category: string; pattern: string; flags: string; validate?: string; context?: string; contextPattern?: string; window?: number; minDigits?: number; confidence?: string; trimPunct?: boolean }
const expand = (p: string) => p.replace(/\{\{(\w+)\}\}/g, (_, k) => (RULES.macros as Record<string, string>)[k]);
const compiled = (RULES.rules as RuleDef[]).map(r => ({
  ...r,
  re: new RegExp(expand(r.pattern), r.flags + 'gd'),
  ctx: r.contextPattern ? new RegExp(r.contextPattern, 'i') : r.context ? new RegExp(`(?:${r.context})[^\\n]{0,25}$`, 'i') : null,
}));

/** All rule matches (overlapping allowed). */
export function ruleSpans(text: string, lex?: Lexicon): Span[] {
  const out: Span[] = [];
  for (const r of compiled) {
    for (const m of text.matchAll(r.re)) {
      const g = m.indices?.groups?.v; // value group (pattern also matched context before it)
      let v = g ? m.groups!.v : m[0];
      const s = g ? g[0] : m.index!;
      if (r.trimPunct) v = v.replace(/[.,;:!?]+$/, '');
      if (r.validate && !VALIDATORS[r.validate](v, lex)) continue;
      if (r.minDigits && v.replace(/\D/g, '').length < r.minDigits) continue;
      if (r.ctx && !r.ctx.test(text.slice(Math.max(0, s - (r.window || 40)), s))) continue;
      out.push({ label: r.category, start: s, end: s + v.length, score: r.confidence === 'medium' ? 0.6 : 1, source: 'rule' });
    }
  }
  return out;
}
