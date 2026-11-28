// Detector predictions for the evaluation, cached per document (id and text hash) in eval/preds/<name>.jsonl. Uses the app's runner and
// windows; NATIVE=<dir with onnxruntime-node> runs the native runtime for speed (same results as onnxruntime-web).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Cbx, windows, type ModelSpan } from '../../app/src/models/cbx.ts';
import { readJsonl, type Doc } from './data.ts';

export async function predictions(docs: Doc[], name = 'cbx68', dir = '.cache/models/cbx-68m') {
  const file = `eval/preds/${name}.jsonl`;
  const key = (d: Doc) => `${d.id}:${createHash('sha256').update(d.text).digest('hex').slice(0, 16)}`;
  const cached = new Map<string, ModelSpan[]>(fs.existsSync(file) ? readJsonl(file).map(r => [r.key, r.spans]) : []);
  const preds = new Map<string, ModelSpan[]>(); for (const d of docs) if (cached.has(key(d))) preds.set(d.id, cached.get(key(d))!);
  const todo = docs.filter(d => !preds.has(d.id));
  if (!todo.length) return preds;
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), model = path.join(dir, 'model_int8w.onnx');
  let ort: any, session: any;
  if (process.env.NATIVE) { ort = createRequire(path.resolve(process.env.NATIVE, 'package.json'))('onnxruntime-node'); session = await ort.InferenceSession.create(model, { intraOpNumThreads: 8 }); }
  else { ort = await import('onnxruntime-web'); ort.env.wasm.numThreads = 8; session = await ort.InferenceSession.create(fs.readFileSync(model)); }
  const m = new Cbx(ort, session, read('tokenizer.json'), read('tokenizer_config.json'), read('pii_config.json').tags);
  const t0 = performance.now();
  for (const [i, d] of todo.entries()) {
    const spans: ModelSpan[] = [];
    for (const w of windows(d.text)) for (const s of await m.predict(w.text, w.own)) spans.push({ ...s, start: s.start + w.start, end: s.end + w.start });
    preds.set(d.id, spans); fs.appendFileSync(file, JSON.stringify({ key: key(d), spans }) + '\n');
    if (i % 50 === 0) console.error(`predicting ${i}/${todo.length} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  }
  return preds;
}
