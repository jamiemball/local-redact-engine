// Every input becomes Markdown. Pages that need OCR are returned as images; the caller OCRs them and
// calls assemble(). Keeping OCR outside lets the browser run it in its own worker pool and Node run it directly.
import { docx } from './docx.ts';
import { pptx } from './pptx.ts';
import { sheet } from './sheet.ts';
import { LIMITS, UserError } from './zip.ts';
import type { RenderPage } from './pdf.ts';

export interface Extracted { parts: string[]; ocr: { index: number; image: Uint8Array; label: string }[]; notes: string[]; separator?: string }
export { UserError };
import { extOf } from './supported.ts';
export { SUPPORTED, extOf } from './supported.ts';
export { assemble, POOR_SCAN, type OcrPage, type Assembled } from './assemble.ts';

export async function extract(name: string, data: Uint8Array, opt: { render?: RenderPage; onPage?: (n: number, total: number) => void; pdfOptions?: Record<string, unknown> } = {}): Promise<Extracted> {
  const ext = extOf(name);
  if (data.length > LIMITS.fileBytes) throw new UserError(`This file is larger than ${LIMITS.fileBytes / 1024 / 1024} MB. Split it into smaller files.`);
  switch (ext) {
    case 'pdf': { const { pdf } = await import('./pdf.ts'); return pdf(data, opt.render, opt.onPage, opt.pdfOptions); }
    case 'docx': return docx(data);
    case 'pptx': return pptx(data);
    case 'xlsx': case 'xls': case 'ods': case 'csv': return sheet(data, ext);
    case 'md': case 'markdown': case 'txt': case 'text': return { parts: [new TextDecoder().decode(data).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')], ocr: [], notes: [] };
    case 'png': case 'jpg': case 'jpeg': return { parts: [''], ocr: [{ index: 0, image: data, label: 'image' }], notes: [] };
    case 'doc': case 'ppt': throw new UserError(`Old .${ext} files are not supported. Save it as .${ext}x and try again.`);
    default: throw new UserError(`.${ext || name} files are not supported. Use PDF, Word, Excel, CSV, PowerPoint, Markdown, text or an image.`);
  }
}

