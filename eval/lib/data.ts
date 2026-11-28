// Evaluation sets, all as {id, source, text, gold spans}. Generated corpora are extracted with the app's
// own readers (OCR included) and their gold values located in the extracted text. Everything is cached in .cache/.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { makeLexicon, type LexiconData } from '../../app/src/core/lexicon.ts';
import { extract, assemble, type OcrPage } from '../../app/src/formats/index.ts';
import { renderNode, ocrNode, closeOcr } from './node-io.ts';

export interface Gold { start: number; end: number; label: string; tier: string }
export interface Doc { id: string; source: string; domain: string; text: string; gold: Gold[]; format?: string; type?: string; pii?: boolean }
export const readJsonl = (f: string) => fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
export const lexiconData = (): LexiconData => JSON.parse(zlib.gunzipSync(fs.readFileSync('shared/names/lexicon.json.gz')).toString());
export const lexicon = () => makeLexicon(lexiconData());
/** Fixed split by a hash of the document id: "dev" for tuning, "test" locked for milestones. */
export const half = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 2 ? 'test' : 'dev'; };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const findAll = (text: string, v: string) => [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${v.trim().split(/\s+/).map(esc).join('\\s+')}(?![\\p{L}\\p{N}])`, 'gu'))].map(m => [m.index!, m.index! + m[0].length] as const);

/** A generated corpus (eval/corpus/generate*.py): files plus value annotations. */
export async function corpus(dir: string, prefix: string): Promise<Doc[]> {
  const ann = readJsonl(`${dir}/annotations.jsonl`), xPath = `${dir}/extracted.jsonl`;
  const x = new Map(fs.existsSync(xPath) ? readJsonl(xPath).map(r => [r.id, r]) : []);
  let opened = false;
  for (const d of ann) if (!x.has(d.id)) {
    opened = true;
    const e = await extract(d.file, new Uint8Array(fs.readFileSync(`${dir}/files/${d.file}`)), { render: renderNode });
    const ocr: OcrPage[] = []; for (const p of e.ocr) ocr.push(await ocrNode(p.image));
    const a = assemble(e, ocr); x.set(d.id, { id: d.id, ...a }); fs.appendFileSync(xPath, JSON.stringify({ id: d.id, ...a }) + '\n');
  }
  if (opened) await closeOcr();
  return ann.map(d => {
    const text: string = x.get(d.id).markdown, gold: Gold[] = [];
    for (const g of d.gold) for (const [s, e] of findAll(text, g.value)) gold.push({ start: s, end: e, label: g.category, tier: g.tier });
    for (const v of d.nomask) for (const [s, e] of findAll(text, v.replace(/^the /, ''))) gold.push({ start: s, end: e, label: 'PUBLIC', tier: 'nomask' });
    return { id: d.id, source: prefix, domain: d.domain, type: d.type, format: d.format, pii: d.pii ?? true, text, gold };
  });
}

/** The research corpus (synthetic Nemotron and Gretel, real TAB court judgments, UK documents). */
export function publicDocs(): Doc[] {
  const docs: Doc[] = ['.cache/corpus.jsonl', '.cache/corpus-uk.jsonl'].flatMap(readJsonl);
  const n = docs.reduce((c, d) => (c[d.id] = (c[d.id] || 0) + 1, c), {} as Record<string, number>);
  return docs.filter(d => n[d.id] === 1);     // a few Nemotron pairs share a truncated id; their gold cannot be attributed
}

export async function sets(which: string[]): Promise<Record<string, Doc[]>> {
  const out: Record<string, Doc[]> = {};
  const want = (k: string) => which.includes(k) || which.includes('all');
  if (want('v2-dev') || want('v2-test')) {
    const v2 = await corpus('.cache/corpus-v2', 'v2');
    if (want('v2-dev')) out['v2-dev'] = v2.filter(d => half(d.id) === 'dev');
    if (want('v2-test')) out['v2-test'] = v2.filter(d => half(d.id) === 'test');
  }
  if (want('v1')) out.v1 = await corpus('.cache/corpus-v1', 'v1');
  if (want('tab') || want('public')) { const p = publicDocs(); if (want('tab')) out.tab = p.filter(d => d.source === 'tab'); if (want('public')) out.public = p.filter(d => d.source !== 'tab'); }
  if (want('rb-real') || want('rb-synth')) { const rb = readJsonl('.cache/eval/rb.jsonl'); if (want('rb-real')) out['rb-real'] = rb.filter(d => d.source === 'rb-real'); if (want('rb-synth')) out['rb-synth'] = rb.filter(d => d.source === 'rb-synth'); }
  if (want('clean')) out.clean = readJsonl('.cache/eval/clean.jsonl');
  return out;
}
