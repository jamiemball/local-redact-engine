// Loading the embedded payloads and running the worker pools.
// Every payload arrives as an embedded <script> calling __lre.put / __lre.chunk, so nothing is ever fetched.
import { makeLexicon, type Lexicon } from '../core/lexicon.ts';
import { windows, modelText, type ModelSpan } from '../models/cbx.ts';
import { fromTesseract, type OcrPage } from '../formats/assemble.ts';
import type { Extracted } from '../formats/index.ts';

interface Boot {
  version: string; repo: string; build: string;
  s: Record<string, string>; get(k: string): Promise<string>; chunks: (string | null)[]; n?: number; onchunk?: () => void;
}
export const boot = (globalThis as any).__lre as Boot;

export function b64(s: string, into?: Uint8Array, at = 0) {
  const bin = atob(s), out = into ?? new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[at + i] = bin.charCodeAt(i);
  return out.subarray(at, at + bin.length);
}
export const gunzip = async (u: Uint8Array) => new Uint8Array(await new Response(new Blob([u as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
// One blob: URL per worker type, reused (a URL per worker would keep a copy of its source alive for every file)
const urls: Record<string, Promise<string>> = {};
const workerFor = async (name: string) => new Worker(await (urls[name] ??= boot.get(name).then(src => URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))));

export async function loadLexicon(): Promise<Lexicon> {
  return makeLexicon(JSON.parse(new TextDecoder().decode(await gunzip(b64(await boot.get('lexicon'))))));
}

// ---- Parse: a fresh worker per file, so a hostile file cannot affect the next one, and Cancel can terminate it ----
export function parseFile(name: string, data: ArrayBuffer, onPage: (n: number, total: number) => void) {
  let w: Worker | undefined, cancelled = false;
  const promise = (async () => {
    const jpx = await boot.get('openjpeg');
    if (cancelled) throw new Error('cancelled');
    w = await workerFor('parse-worker');
    if (cancelled) { w.terminate(); throw new Error('cancelled'); }
    return await new Promise<Extracted>((resolve, reject) => {
      w!.onmessage = ev => {
        const m = ev.data;
        if (m?.type === 'page') onPage(m.n, m.total);
        else if (m?.type === 'done' || m?.type === 'error') { w!.terminate(); m.type === 'done' ? resolve(m.result) : reject(Object.assign(new Error(m.message), { user: m.user, detail: m.detail })); }
        // anything else is pdf.js's own in-worker handler announcing itself; ignore it
      };
      w!.onerror = e => { w!.terminate(); reject(Object.assign(new Error('This file could not be read.'), { detail: e.message })); };
      w!.postMessage({ name, data, wasm: b64(jpx).buffer }, [data]);
    });
  })();
  return { promise, cancel: () => { cancelled = true; w?.terminate(); } };
}

// ---- NER pool ----
export interface ModelMeta { tokenizer: any; tokenizerConfig: any; tags: string[]; gzBytes: number; chunkBytes: number; file: string }
type Task = { text: string; own: { start: number; end: number }; resolve: (s: ModelSpan[]) => void; reject: (e: Error) => void; cancelled?: boolean };
export class NerPool {
  meta!: ModelMeta; workers: Worker[] = []; idle: Worker[] = []; queue: Task[] = []; size = poolSize(); wordsPerSec = 150;
  private wasm!: ArrayBuffer; private model!: ArrayBuffer;
  /** Decodes the model chunks as they arrive (progress 0-0.8), then starts the first worker (0.8-1). */
  async load(progress: (f: number) => void) {
    this.meta = JSON.parse(await boot.get('model-meta'));
    const gz = new Uint8Array(this.meta.gzBytes); let done = 0;
    await new Promise<void>(resolve => {
      boot.onchunk = () => {
        boot.chunks.forEach((c, i) => { if (c) { b64(c, gz, i * this.meta.chunkBytes); boot.chunks[i] = null; done++; } });
        progress(0.75 * done / (boot.n || 1));
        if (boot.n && done === boot.n) resolve();
      };
      boot.onchunk();
    });
    this.model = (await gunzip(gz)).buffer as ArrayBuffer;
    this.wasm = b64(await boot.get('ort-wasm')).buffer as ArrayBuffer;
    progress(0.8);
    await this.start();
    progress(1);
    for (let i = 1; i < this.size; i++) this.start().catch(() => {});   // the rest start in the background
  }
  private async start() {
    const w = await workerFor('ner-worker');
    await new Promise<void>((resolve, reject) => {
      w.onmessage = ev => ev.data.type === 'ready' ? resolve() : reject(new Error(ev.data.message));
      w.onerror = e => reject(new Error(e.message));
      w.postMessage({ type: 'init', wasm: this.wasm, model: this.model, tokenizer: this.meta.tokenizer, tokenizerConfig: this.meta.tokenizerConfig, tags: this.meta.tags });
    }).catch(e => { w.terminate(); this.size = Math.max(1, this.size - 1); throw e; });   // e.g. out of memory: run with fewer workers
    this.workers.push(w); this.idle.push(w); this.pump();
  }
  private pump() {
    while (this.idle.length && this.queue.length) {
      const t = this.queue.shift()!; if (t.cancelled) continue;
      const w = this.idle.pop()!, t0 = performance.now(), words = t.text.slice(t.own.start, t.own.end).split(/\s+/).length;
      w.onmessage = ev => {
        this.idle.push(w);
        if (ev.data.type === 'result') { this.wordsPerSec = 0.7 * this.wordsPerSec + 0.3 * words / Math.max(0.05, (performance.now() - t0) / 1000); t.resolve(ev.data.spans); }
        else t.reject(new Error(ev.data.message));
        this.pump();
      };
      w.postMessage({ type: 'predict', id: 0, text: t.text, own: t.own });
    }
  }
  /** The model's spans over the whole text. Each window is its own task, so a single page uses every worker. */
  run(text: string) {
    const tasks: Task[] = [];
    const promise = Promise.all(windows(modelText(text)).map(s => new Promise<ModelSpan[]>((resolve, reject) => {
      const t: Task = { text: s.text, own: s.own, resolve, reject }; tasks.push(t); this.queue.push(t);
    }).then(spans => spans.map(x => ({ ...x, start: x.start + s.start, end: x.end + s.start }))))).then(a => a.flat());
    this.pump();
    return { promise, cancel: () => tasks.forEach(t => { t.cancelled = true; t.reject(new Error('cancelled')); }) };
  }
  secondsFor(words: number) { return words / (this.wordsPerSec * Math.max(1, Math.min(this.workers.length || 1, Math.ceil(words / 400)))); }
}
export function poolSize() {
  const cores = navigator.hardwareConcurrency || 2, mem = (navigator as any).deviceMemory as number | undefined;
  let n = Math.max(1, Math.min(4, cores - 1));
  if (mem && mem <= 2) n = 1; else if (mem && mem <= 4) n = Math.min(n, 2);
  return n;
}

// ---- OCR: tesseract.js workers with the engine and English model embedded (the "prelude" serves them, no network) ----
// The engine source is placed before tesseract's worker code in one blob, and its importScripts() call for the engine
// becomes a no-op (WebKit refuses nested blob: loads on file:// pages). The English model is served from memory.
const PRELUDE = `
const __is = self.importScripts.bind(self);
self.importScripts = (...u) => u.forEach(x => { if (!/tesseract-core/.test(String(x))) __is(x); });
const __LANG = Uint8Array.from(atob(self.__LANG_B64), c => c.charCodeAt(0));
self.fetch = async (u) => { if (/traineddata/.test(String(u))) return new Response(__LANG); throw new Error('network disabled'); };
`;
export class OcrPool {
  private workers: Promise<any>[] = []; private next = 0; size = Math.min(2, poolSize());
  private async make() {
    const [lib, worker, core, lang] = await Promise.all(['tesseract', 'tess-worker', 'tess-core', 'tess-lang'].map(k => boot.get(k)));
    void lib;
    const src = `${core}\n;self.TesseractCore = TesseractCore;\nself.__LANG_B64 = ${JSON.stringify(lang)};\n${PRELUDE}\n${worker}`;
    const workerPath = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    return (globalThis as any).Tesseract.createWorker('eng', 1, { workerPath, corePath: 'tesseract-core-simd-lstm.wasm.js', langPath: 'embedded', cacheMethod: 'none', gzip: true, workerBlobURL: false });
  }
  async recognize(png: Uint8Array): Promise<OcrPage> {
    if (this.workers.length < this.size) this.workers.push(this.make());
    const w = await this.workers[this.next++ % this.workers.length];
    const r = await w.recognize(png, {}, { blocks: true, text: true });
    return fromTesseract(r.data);
  }
}
