// Entities, their placeholder tokens, and the key file (the vault as JSON).
// Anonymise: a fresh Vault per document. Pseudonymise: one Vault for the batch (and across sessions when a key is loaded).
export interface Entry { token: string; category: string; value: string; variants: string[] }
export const KEY_DATA_FORMAT = 'local-redact-engine-key-data', KEY_EXT = '.lre-key';

export class Vault {
  entries = new Map<string, Entry>();       // token -> entry
  index = new Map<string, string>();        // normalised key -> token
  counters = new Map<string, number>();
  add(category: string, value: string): Entry {
    const n = (this.counters.get(category) || 0) + 1; this.counters.set(category, n);
    const e: Entry = { token: `${category}_${n}`, category, value, variants: [] };
    this.entries.set(e.token, e); this.index.set(normKey(category, value), e.token);
    return e;
  }
  variant(e: Entry, v: string) { if (v !== e.value && !e.variants.includes(v)) e.variants.push(v); this.index.set(normKey(e.category, v), e.token); }
  find(category: string, value: string) { const t = this.index.get(normKey(category, value)); return t ? this.entries.get(t) : undefined; }
  list(category?: string) { return [...this.entries.values()].filter(e => !category || e.category === category); }
  toJSON() { return { format: KEY_DATA_FORMAT, version: 1, created: new Date().toISOString(), entries: [...this.entries.values()] }; }
  static from(data: { entries: Entry[] }) {
    const v = new Vault();
    for (const e of data.entries) {
      if (!/^[A-Z_]+_\d+$/.test(e.token) || typeof e.value !== 'string') throw new Error('This key file is not valid.');
      const entry = { token: e.token, category: e.category, value: e.value, variants: [...(e.variants || [])] };
      v.entries.set(e.token, entry);
      for (const x of [e.value, ...entry.variants]) v.index.set(normKey(e.category, x), e.token);
      const n = +e.token.slice(e.token.lastIndexOf('_') + 1); if (n > (v.counters.get(e.category) || 0)) v.counters.set(e.category, n);
    }
    return v;
  }
}

const ID_LIKE = new Set(['NATIONAL_ID', 'FINANCIAL_ACCOUNT', 'REFERENCE', 'PHONE']);
export const TITLES = 'Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sir|Dame|Lord|Lady';
export const TITLE_RE = new RegExp(`^(?:${TITLES})\\.?\\s+`, 'i');
export function normKey(category: string, v: string) {
  let s = v.replace(/\s+/g, ' ').trim();
  if (ID_LIKE.has(category)) return category + ':' + s.replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  if (category === 'PERSON') s = s.replace(TITLE_RE, '');
  return category + ':' + s.replace(/[’']s$/, '').replace(/[.,;:]+$/, '').toLowerCase();
}

/** A key file: the vault as JSON, the same format the skill writes. */
export function openKey(fileText: string): Vault {
  let f: any;
  try { f = JSON.parse(fileText.trim()); } catch { throw new Error('This is not a key file.'); }
  if (f?.format !== KEY_DATA_FORMAT || !Array.isArray(f.entries)) throw new Error('This is not a key file.');
  return Vault.from(f);
}
