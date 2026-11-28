// From detected spans to the redacted Markdown: the user's lists, overlaps, entity linking and
// [CATEGORY_N] placeholders, the per-document summary and the leftover-risk check. No flags: every call is made here;
// the less certain ones are marked so the optional Review can show them.
import WORDS from '../../../shared/rules/words.json' with { type: 'json' };
import { detect, esc, type Extra } from './pipeline.ts';
import { ruleSpans, type Span } from './rules.ts';
import { noun, listJoin } from './categories.ts';
import { Vault, normKey, TITLE_RE, type Entry } from './vault.ts';
import type { Lexicon } from './lexicon.ts';
import type { ModelSpan } from '../models/cbx.ts';

export interface Term { text: string; category: string }
export interface RedactOptions {
  extras?: Set<Extra>;       // job titles, dates, money: off unless asked for
  alwaysRedact?: Term[];
  neverRedact?: string[];
}
export interface Region { start: number; end: number; category: string; token: string; source: string; uncertain?: boolean }
export interface RedactResult { text: string; regions: Region[]; entities: Entry[]; summary: string; leftovers: { category: string; value: string }[] }

const TRADE_UNION = new RegExp(WORDS.TRADE_UNION, 'i'), ORG_SUFFIX = new RegExp(WORDS.ORG_SUFFIX);
const SOURCE_RANK: Record<string, number> = { term: 9, field: 8, table: 8, rule: 7, model: 6, 'org-legal': 5, 'org-domain': 5, title: 5, 'org-type': 4, special: 4, place: 4, role: 4, 'org-context': 3, propagation: 2, initials: 2, lexicon: 1 };
const WEAK = new Set(['org-context', 'org-type', 'place', 'initials', 'lexicon', 'special', 'role']);
const words = (v: string) => v.replace(TITLE_RE, '').toLowerCase().split(/[\s,]+/).filter(Boolean);

// detect() depends only on its inputs and is the costly step; the page re-runs redact() for every document whenever any
// document finishes or Review changes something, so its result is kept per model output (one array per document).
const detected = new WeakMap<ModelSpan[], Map<string, { lex: Lexicon; spans: Span[] }>>();
function detectOnce(text: string, modelSpans: ModelSpan[], lex: Lexicon, extras?: Set<Extra>) {
  const byKey = detected.get(modelSpans) ?? new Map(), key = [...extras || []].sort().join() + '\0' + text, hit = byKey.get(key);
  if (hit?.lex === lex) return hit.spans;
  const spans = detect(text, modelSpans, lex, extras);
  byKey.set(key, { lex, spans }); detected.set(modelSpans, byKey);
  return spans;
}

/** Spans after the user's lists. Pseudonymise: values already in the key are found again, so numbering stays consistent. */
export function policySpans(text: string, modelSpans: ModelSpan[], lex: Lexicon, o: RedactOptions, vault?: Vault) {
  const raw = detectOnce(text, modelSpans, lex, o.extras);
  const never = new Set((o.neverRedact || []).map(t => t.trim().toLowerCase()).filter(Boolean));
  // Never redact also protects the parts of a listed phrase ("Halcyon Robotics" inside "Halcyon Robotics Ltd")
  const protect = new Uint8Array(text.length);
  for (const v of never) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc(v).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu'))) protect.fill(1, m.index!, m.index! + m[0].length);
  const kept: Span[] = [];
  for (const s of raw) {
    let cat = s.label;
    if (cat === 'HEALTH' && TRADE_UNION.test(text.slice(s.start, s.end))) cat = 'TRADE_UNION';
    if (never.has(text.slice(s.start, s.end).replace(/\s+/g, ' ').trim().toLowerCase())) continue;
    if (protect[s.start] && protect[s.end - 1] && protect.subarray(s.start, s.end).every(Boolean)) continue;
    kept.push({ ...s, label: cat });
  }
  const find = (v: string, label: string, source: string, flags = 'giu') => {
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc(v).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, flags))) kept.push({ start: m.index!, end: m.index! + m[0].length, label, score: 1, source });
  };
  for (const t of o.alwaysRedact || []) { const v = t.text.trim(); if (v.length >= 2) find(v, t.category, 'term'); }
  if (vault) for (const e of vault.list()) {
    if (never.has(e.value.toLowerCase())) continue;
    const forms = new Set([e.value, ...e.variants]);
    if (e.category === 'PERSON') for (const w of e.value.replace(TITLE_RE, '').split(/[\s,]+/)) if (w.length >= 3 && /^\p{Lu}/u.test(w) && !lex.common.has(w.toLowerCase())) forms.add(w);
    for (const f of forms) if (f.length >= 3) find(f, e.category, 'propagation', /\s/.test(f) ? 'giu' : 'gu');
  }
  return kept;
}

/** Overlapping spans become one region; its category comes from the most reliable member (ties: the longest). */
export function toRegions(text: string, spans: Span[]) {
  const sorted = [...spans].filter(s => s.end > s.start).sort((a, b) => a.start - b.start || b.end - a.end);
  const out: { start: number; end: number; category: string; source: string; uncertain?: boolean }[] = [];
  let cur: (typeof out)[0] | null = null, best: Span | null = null;
  const better = (a: Span, b: Span) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source] || (a.end - a.start) - (b.end - b.start);
  for (const s of sorted) {
    if (cur && s.start < cur.end) { cur.end = Math.max(cur.end, s.end); if (better(s, best!) > 0) { best = s; cur.category = s.label; cur.source = s.source; } continue; }
    cur = { start: s.start, end: s.end, category: s.label, source: s.source }; best = s; out.push(cur);
  }
  for (const r of out) if (WEAK.has(r.source)) r.uncertain = true;
  for (const r of out) if (['PERSON', 'ORGANISATION', 'PROJECT'].includes(r.category) && r.source !== 'table' && r.source !== 'field' && /[’']s$/.test(text.slice(r.start, r.end))) r.end -= 2; // keep "[ORGANISATION_1]'s"
  return out;
}

/** Links each region to an entity (all variants of a name share one token) and numbers new ones in order of appearance. */
function link(text: string, regions: ReturnType<typeof toRegions>, vault: Vault): Region[] {
  type Pending = { category: string; value: string; variants: Set<string>; entry?: Entry };
  const pending: Pending[] = [];
  const ref = new Map<number, Entry | Pending>();
  const order = regions.map((r, i) => i).sort((a, b) => words(text.slice(regions[b].start, regions[b].end)).length - words(text.slice(regions[a].start, regions[a].end)).length || a - b);
  const candidates = (cat: string) => [...vault.list(cat), ...pending.filter(p => p.category === cat)];
  for (const i of order) {
    const r = regions[i], v = text.slice(r.start, r.end).replace(/\s+/g, ' ').trim();
    let hit: Entry | Pending | undefined = vault.find(r.category, v) ?? pending.find(p => p.category === r.category && [...p.variants].some(x => normKey(r.category, x) === normKey(r.category, v)));
    if (!hit && (r.category === 'PERSON' || r.category === 'ORGANISATION')) {
      const w = words(v);
      const matches = candidates(r.category).filter(e => {
        const ew = words(e.value);
        if (r.category === 'PERSON') return ew.length > w.length && w.every(x => ew.includes(x));
        const core = e.value.replace(ORG_SUFFIX, '').toLowerCase(), lv = v.replace(ORG_SUFFIX, '').toLowerCase();
        return core === lv || core.startsWith(lv + ' ');
      });
      if (matches.length === 1) hit = matches[0];                       // ambiguous short forms get their own token
    }
    if (!hit) { hit = { category: r.category, value: v, variants: new Set([v]) }; pending.push(hit); }
    else if ('token' in hit) vault.variant(hit, v);
    else hit.variants.add(v);
    ref.set(i, hit);
  }
  return regions.map((r, i) => {
    let e = ref.get(i)!;
    if (!('token' in e)) { const p = e as Pending; if (!p.entry) { p.entry = vault.add(p.category, p.value); for (const x of p.variants) vault.variant(p.entry, x); } e = p.entry; }
    return { ...r, token: (e as Entry).token };
  });
}

export function redact(text: string, modelSpans: ModelSpan[], lex: Lexicon, o: RedactOptions = {}, vault = new Vault()): RedactResult {
  const spans = policySpans(text, modelSpans, lex, o, vault.entries.size ? vault : undefined);
  const regions = link(text, toRegions(text, spans), vault);
  const pieces: string[] = []; let at = 0;   // regions are sorted and never overlap (toRegions)
  for (const r of regions) { pieces.push(text.slice(at, r.start), `[${r.token}]`); at = r.end; }
  const out = pieces.join('') + text.slice(at);
  const tokens = new Map<string, string>(); for (const r of regions) tokens.set(r.token, r.category);
  const byCat = new Map<string, number>(); for (const c of tokens.values()) byCat.set(c, (byCat.get(c) || 0) + 1);
  const parts = [...byCat].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${n} ${noun(c, n)}`);
  const summary = parts.length ? listJoin(parts) : 'Nothing to redact';
  // Leftover-risk check: the high-confidence rules re-run on the output (placeholders excluded)
  const optional = new Set(['DATE', 'MONEY', 'JOB_TITLE'].filter(c => !o.extras?.has(c as Extra)));
  const leftovers = ruleSpans(out.replace(/\[[A-Z_]+_\d+\]/g, m => ' '.repeat(m.length)), lex)
    .filter(s => s.score === 1 && !optional.has(s.label) && !['URL', 'EMAIL'].includes(s.label)).map(s => ({ category: s.label, value: out.slice(s.start, s.end) }));
  return { text: out, regions, entities: [...tokens.keys()].map(t => vault.entries.get(t)!), summary, leftovers };
}
