// PDF to Markdown with pdf.js: the text layer per page; pages with almost no text are rendered for OCR.
// Metadata is dropped. The caller supplies `render` (OffscreenCanvas in the browser worker, @napi-rs/canvas in Node).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { UserError } from './zip.ts';
import type { Extracted } from './index.ts';

export const OCR_MIN_CHARS = 20;
export type RenderPage = (page: any, scale: number) => Promise<Uint8Array>;   // returns image bytes the OCR engine reads (PNG or PGM)

export async function pdf(data: Uint8Array, render?: RenderPage, onPage?: (n: number, total: number) => void, extra: Record<string, unknown> = {}): Promise<Extracted> {
  let doc: any;
  try {
    doc = await pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, useWorkerFetch: false, stopAtErrors: false, verbosity: 0, ...extra }).promise;
  } catch (e: any) {
    if (e?.name === 'PasswordException') throw new UserError('This PDF is password-protected. Remove the password and try again.');
    throw new UserError('This PDF is damaged and could not be opened.');
  }
  const parts: string[] = [], ocr: Extracted['ocr'] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    onPage?.(i, doc.numPages);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const t = tc.items.map((it: any) => it.str + (it.hasEOL ? '\n' : '')).join('').replace(/[ \t]+\n/g, '\n').trim();
    parts.push(t);
    if (t.replace(/\s/g, '').length < OCR_MIN_CHARS && render) ocr.push({ index: i - 1, image: await render(page, 2.5), label: `page ${i} of ${doc.numPages}` });
    page.cleanup();
  }
  const notes = ['Document properties (metadata) were dropped.'];
  await doc.destroy();
  return { parts, ocr, notes, separator: '\n\n---\n\n' };
}
