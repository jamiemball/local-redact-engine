// Parse worker: one per file, created from a blob: URL. Turns a file into Markdown parts; pages that need
// OCR come back as PNG images. pdf.js runs as a "fake worker" inside this worker, and renders with OffscreenCanvas.
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { extract, UserError } from '../formats/index.ts';
import type { RenderPage } from '../formats/pdf.ts';

(globalThis as any).pdfjsWorker = pdfjsWorker;          // makes pdf.js use its in-thread worker: no second worker, no URL

const ctx = self as any;
let openjpeg: Uint8Array | undefined;                   // pdf.js's JPEG 2000 decoder (scans), sent by the page
class CanvasFactory {
  constructor(_: unknown) {}
  create(w: number, h: number) { const canvas = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)); return { canvas, context: canvas.getContext('2d') }; }
  reset(c: any, w: number, h: number) { c.canvas.width = w; c.canvas.height = h; }
  destroy(c: any) { c.canvas.width = 0; c.canvas.height = 0; c.canvas = null; c.context = null; }
}
class FilterFactory { constructor(_: unknown) {} addFilter() { return 'none'; } addHCMFilter() { return 'none'; } addAlphaFilter() { return 'none'; } addLuminosityFilter() { return 'none'; } addHighlightHCMFilter() { return 'none'; } destroy() {} }
class WasmFactory {
  constructor(_: unknown) {}
  async fetch({ filename }: { filename: string }) { if (filename === 'openjpeg.wasm' && openjpeg) return openjpeg; throw new Error('not available offline: ' + filename); }
}
const render: RenderPage = async (page, scale) => {
  const vp = page.getViewport({ scale });
  const canvas = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport: vp, canvas }).promise;
  return toPgm(context.getImageData(0, 0, canvas.width, canvas.height));
};
/** Greyscale PGM, which the OCR engine reads directly. Avoids Blob reads, which WebKit refuses in file:// workers. */
function toPgm({ width, height, data }: ImageData) {
  const head = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`), out = new Uint8Array(head.length + width * height);
  out.set(head);
  for (let i = 0, o = head.length; i < data.length; i += 4, o++) out[o] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  return out;
}

ctx.onmessage = async (ev: MessageEvent) => {
  const { name, data, wasm } = ev.data as { name: string; data: ArrayBuffer; wasm?: ArrayBuffer };
  if (wasm) openjpeg = new Uint8Array(wasm);
  try {
    const pdfOptions = { CanvasFactory, FilterFactory, WasmFactory, useWasm: !!openjpeg, isOffscreenCanvasSupported: true };
    const x = await extract(name, new Uint8Array(data), { render, onPage: (n, total) => ctx.postMessage({ type: 'page', n, total }), pdfOptions } as any);
    ctx.postMessage({ type: 'done', result: x }, x.ocr.map(o => o.image.buffer));
  } catch (e: any) {
    ctx.postMessage({ type: 'error', user: e instanceof UserError, message: e instanceof UserError ? e.message : 'This file could not be read. It may be damaged.', detail: String(e?.stack || e) });
  }
};
