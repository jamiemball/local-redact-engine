// Joins extracted parts and OCR results into one Markdown document (no parsers imported, so the page can use it).
import type { Extracted } from './index.ts';
export interface OcrPage { text: string; confidence: number; words: { text: string; confidence: number }[] }
export const POOR_SCAN = 70;
export interface Assembled { markdown: string; notes: string[]; warnings: string[]; ocrWords: { text: string; confidence: number }[]; ocrPages: number }
export function assemble(x: Extracted, ocr: (OcrPage | null)[]): Assembled {
  const parts = [...x.parts], warnings: string[] = [], ocrWords: Assembled['ocrWords'] = [];
  x.ocr.forEach((p, k) => {
    const r = ocr[k]; if (!r) return;
    parts[p.index] = r.text.trim();
    ocrWords.push(...r.words);
    if (r.confidence < POOR_SCAN) warnings.push(`Poor-quality scan (${p.label}, ${Math.round(r.confidence)}% confidence): some text may be missing or wrong. Check this page or use a better scan.`);
  });
  const notes = [...x.notes];
  if (x.ocr.length) notes.unshift(x.ocr.length === 1 && x.ocr[0].label === 'image' ? 'Text read by OCR.' : `Scanned page${x.ocr.length === 1 ? '' : 's'}: text read by OCR (${x.ocr.length}).`);
  const markdown = parts.join(x.separator ?? '\n\n').trim();
  if (!markdown) warnings.push('No text was found in this file.');
  return { markdown, notes, warnings, ocrWords, ocrPages: x.ocr.length };
}

/** A tesseract.js result as page text, mean confidence and per-word confidences. */
export function fromTesseract(data: any): OcrPage {
  const words: OcrPage['words'] = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) words.push({ text: w.text, confidence: w.confidence });
  return { text: data.text || '', confidence: data.confidence ?? 0, words };
}
