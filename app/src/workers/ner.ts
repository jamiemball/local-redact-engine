// Model worker: ONNX Runtime (WebAssembly, one thread) running CobuildX PII Extractor 68M. The page
// sends the WebAssembly binary and the model bytes, so nothing is fetched. Several of these run side by side as a pool.
import * as ort from 'onnxruntime-web/wasm';
import { Cbx } from '../models/cbx.ts';

const ctx = self as any;
let m: Cbx | undefined;
ctx.onmessage = async (ev: MessageEvent) => {
  const d = ev.data;
  try {
    if (d.type === 'init') {
      ort.env.wasm.wasmBinary = d.wasm;
      ort.env.wasm.numThreads = 1;              // shortcut: one thread per worker; the pool gives the parallelism. Threads need cross-origin isolation, which file:// lacks.
      ort.env.wasm.proxy = false;
      const session = await ort.InferenceSession.create(new Uint8Array(d.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      m = new Cbx(ort, session, d.tokenizer, d.tokenizerConfig, d.tags);
      ctx.postMessage({ type: 'ready' });
    } else if (d.type === 'predict') {
      ctx.postMessage({ type: 'result', id: d.id, spans: await m!.predict(d.text, d.own) });
    }
  } catch (e: any) {
    ctx.postMessage({ type: 'error', id: d.id, message: String(e?.message || e) });
  }
};
