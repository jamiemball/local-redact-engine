// CobuildX PII Extractor runner: ModernBERT/Ettin backbone with a BIO tagging head, exported by
// eval/model/export-cbx.py. Works with onnxruntime-web (the app) and onnxruntime-node (evaluation speed only).
import { Tokenizer } from '@huggingface/tokenizers';

export interface ModelSpan { start: number; end: number; label: string; score: number }

// Model labels to the placeholder categories (categories.ts). Customer, employee, patient and tax IDs are references.
export const LABEL_CATEGORY: Record<string, string> = {
  PERSON: 'PERSON', DATE_OF_BIRTH: 'DATE_OF_BIRTH', EMAIL: 'EMAIL', PHONE: 'PHONE', ADDRESS: 'ADDRESS',
  BANK_ACCOUNT: 'FINANCIAL_ACCOUNT', PAYMENT_CARD: 'FINANCIAL_ACCOUNT', CUSTOMER_ID: 'REFERENCE', NATIONAL_ID: 'NATIONAL_ID',
  PASSPORT: 'NATIONAL_ID', TAX_ID: 'REFERENCE', DRIVERS_LICENSE: 'NATIONAL_ID', USERNAME: 'PERSON', URL: 'URL',
  IP_ADDRESS: 'IP_ADDRESS', SECRET: 'SECRET', EMPLOYEE_ID: 'REFERENCE', PATIENT_ID: 'REFERENCE',
};

// GPT-2 byte-level alphabet: token characters back to bytes, so each token's character offsets can be recovered
// (the tokenizer library returns tokens but not offsets).
const BYTE_OF = (() => {
  const bs: number[] = [];
  for (let b = 33; b <= 126; b++) bs.push(b);
  for (let b = 161; b <= 172; b++) bs.push(b);
  for (let b = 174; b <= 255; b++) bs.push(b);
  const cs = [...bs]; let n = 0;
  for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n++); }
  return new Map(cs.map((c, i) => [String.fromCodePoint(c), bs[i]]));
})();
const utf8 = new TextEncoder();

export class Cbx {
  tok: any; added: Set<string>; cls: number; sep: number; ort: any; session: any; tags: string[];
  constructor(ort: any, session: any, tokenizerJson: any, tokenizerConfig: any, tags: string[]) {
    this.ort = ort; this.session = session; this.tags = tags;
    this.tok = new Tokenizer(tokenizerJson, tokenizerConfig);
    this.added = new Set(tokenizerJson.added_tokens.map((t: any) => t.content));
    this.cls = tokenizerJson.added_tokens.find((t: any) => t.content === '[CLS]').id;
    this.sep = tokenizerJson.added_tokens.find((t: any) => t.content === '[SEP]').id;
  }

  /** Token ids with the character range each token covers in `text`. */
  encode(text: string) {
    const norm = text.normalize('NFC');
    // shortcut: text that NFC changes (decomposed accents) is tokenised as is; rare in office documents, and only
    // the model's input differs, never the offsets.
    const src = norm.length === text.length ? norm : text;
    const enc = this.tok.encode(src, { add_special_tokens: false });
    // byte offset -> character offset
    const charAt: number[] = []; let b = 0;
    for (let i = 0; i < src.length; i++) {
      const cp = src.codePointAt(i)!, n = utf8.encode(String.fromCodePoint(cp)).length;
      for (let k = 0; k < n; k++) charAt[b + k] = i;
      b += n; if (cp > 0xffff) i++;
    }
    charAt[b] = src.length;
    const starts: number[] = [], ends: number[] = []; let pos = 0;
    for (const t of enc.tokens as string[]) {
      let n = 0;
      if (this.added.has(t)) n = utf8.encode(t).length;
      else for (const ch of t) n += BYTE_OF.has(ch) ? 1 : utf8.encode(ch).length;
      starts.push(charAt[pos] ?? src.length); pos += n; ends.push(charAt[pos] ?? src.length);
    }
    return { ids: enc.ids as number[], starts, ends };
  }

  async probs(ids: number[]) {
    const ort = this.ort, x = [this.cls, ...ids, this.sep], T = x.length;
    const big = (a: number[]) => BigInt64Array.from(a, v => BigInt(v));
    const out = await this.session.run({
      input_ids: new ort.Tensor('int64', big(x), [1, T]),
      attention_mask: new ort.Tensor('int64', big(new Array(T).fill(1)), [1, T]),
    });
    return { data: out.probs.data as Float32Array, C: this.tags.length };    // row 0 is [CLS]
  }

  /**
   * Spans whose first token lies in [own.start, own.end) of `text`; the rest of `text` is context. A token is part of
   * an entity when P(not O) >= `minEntity`, and takes the most likely entity tag.
   */
  async predict(text: string, own = { start: 0, end: text.length }, minEntity = 0.5): Promise<ModelSpan[]> {
    const { ids, starts, ends } = this.encode(text);
    if (!ids.length) return [];
    const { data, C } = await this.probs(ids);
    type Cur = { start: number; end: number; lab: string; ps: number[] };
    const spans: Cur[] = []; let cur: Cur | null = null;
    for (let i = 0; i < ids.length; i++) {
      let a = starts[i], e = ends[i];
      while (a < e && /\s/.test(text[a])) a++;
      while (e > a && /\s/.test(text[e - 1])) e--;
      if (a >= e) continue;
      const row = (i + 1) * C, pO = data[row];
      let best = 1; for (let c = 2; c < C; c++) if (data[row + c] > data[row + best]) best = c;
      if (1 - pO < minEntity) { if (cur) spans.push(cur); cur = null; continue; }
      const [pre, lab] = [this.tags[best].slice(0, 1), this.tags[best].slice(2)];
      if (pre === 'B' || !cur || cur.lab !== lab) { if (cur) spans.push(cur); cur = { start: a, end: e, lab, ps: [1 - pO] }; }
      else { cur.end = e; cur.ps.push(1 - pO); }
    }
    if (cur) spans.push(cur);
    // Pieces of one value separated only by non-space characters belong together ("j.smith" + "@" + "example.com")
    const joined: Cur[] = [];
    for (const s of spans) {
      const p = joined[joined.length - 1];
      if (p && p.end <= s.start && s.start - p.end <= 20 && !/\s/.test(text.slice(p.end, s.start))) { p.end = s.end; p.ps.push(...s.ps); continue; }
      joined.push(s);
    }
    return joined.filter(s => s.start >= own.start && s.start < own.end)
      .map(s => ({ label: s.lab, score: +(s.ps.reduce((x, y) => x + y, 0) / s.ps.length).toFixed(3), start: s.start, end: s.end }));
  }
}

/**
 * Windows over `text` for a worker pool: each owns a stretch of about `own` characters (ending at a line break or a
 * space) and sees `context` characters either side. Owned stretches partition the text, so no span is reported twice.
 */
export function windows(text: string, own = 2400, context = 600) {
  const out: { start: number; text: string; own: { start: number; end: number } }[] = [];
  const cut = (i: number) => {
    if (i >= text.length) return text.length;
    const nl = text.lastIndexOf('\n', i); if (nl > i - own / 3) return nl + 1;
    const sp = text.lastIndexOf(' ', i); return sp > i - own / 3 ? sp + 1 : i;
  };
  for (let s = 0; s < text.length;) {
    const e = cut(s + own), a = Math.max(0, s - context), b = Math.min(text.length, e + context);
    out.push({ start: a, text: text.slice(a, b), own: { start: s - a, end: e - a } });
    s = e;
  }
  return out;
}

// The model misses names in ALL-CAPS headings, so mostly upper-case lines are title-cased before prediction.
// Lengths are preserved, so the model's offsets still point into the original text.
export function modelText(text: string) {
  return text.replace(/^.*$/gm, line => {
    const letters = line.match(/\p{L}/gu) || [];
    if (letters.length < 6 || letters.filter(c => c === c.toUpperCase() && c !== c.toLowerCase()).length / letters.length < 0.8) return line;
    return line.replace(/\p{L}+/gu, w => { const t = w[0] + w.slice(1).toLowerCase(); return t.length === w.length && w.length > 2 ? t : w; });
  });
}
