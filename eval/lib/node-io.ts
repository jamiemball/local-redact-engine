// Node versions of the two platform hooks the format readers need: rendering a PDF page to PNG and OCR.
import path from 'node:path';
import { createRequire } from 'node:module';
import { createWorker } from 'tesseract.js';
import { fromTesseract } from '../../app/src/formats/assemble.ts';
import type { RenderPage } from '../../app/src/formats/pdf.ts';

const require = createRequire(import.meta.url);
export const renderNode: RenderPage = async (page, scale) => {
  const vp = page.getViewport({ scale });
  const { createCanvas } = require('@napi-rs/canvas');
  const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, canvas }).promise;
  return new Uint8Array(canvas.toBuffer('image/png'));
};
let worker: any;
export async function ocrNode(image: Uint8Array) {
  worker ??= await createWorker('eng', 1, { langPath: path.dirname(require.resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')), cacheMethod: 'none', gzip: true });
  const r = await worker.recognize(Buffer.from(image), {}, { blocks: true, text: true });
  return fromTesseract(r.data);
}
export const closeOcr = async () => { await worker?.terminate(); worker = null; };
