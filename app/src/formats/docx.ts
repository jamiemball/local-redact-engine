// Word .docx to Markdown: body, tables (GFM), headers, footers, footnotes and endnotes.
// Dropped: comments, deleted tracked changes, field codes, document properties, embedded images ("[image removed]").
import { tokens, attr, mdTable } from './xml.ts';
import { unzip, text } from './zip.ts';
import type { Extracted } from './index.ts';

interface Ctx { images: number; deleted: number }
function body(xml: string, ctx: Ctx): string {
  // drawings carry their own text boxes and alt text: replace each whole element before tokenizing
  xml = xml.replace(/<w:(drawing|pict|object)\b[\s\S]*?<\/w:\1>/g, () => { ctx.images++; return '<w:r><w:t> [image removed] </w:t></w:r>'; });
  const out: string[] = [], tables: { rows: string[][]; row: string[]; cell: string[] | null }[] = [];
  const emit = (s: string) => { const t = tables[tables.length - 1]; if (t?.cell) t.cell.push(s); else out.push(s); };
  let para = '', style = '', list = false, inText = false, skip = 0, field = 0;
  for (const tk of tokens(xml)) {
    if (tk.t === 'text') { if (inText && !skip && !field) para += tk.text; continue; }
    const n = tk.name, open = tk.t === 'open', close = tk.t === 'close', self = tk.t === 'self';
    if (n === 'w:del' || n === 'w:moveFrom') { if (open) { skip++; ctx.deleted++; } else if (close) skip--; continue; }
    if (skip) continue;
    if (n === 'w:t') inText = open;
    else if (n === 'w:instrText') field += open ? 1 : close ? -1 : 0;
    else if (self && n === 'w:tab') para += '\t';
    else if (self && (n === 'w:br' || n === 'w:cr')) para += '\n';
    else if (self && n === 'w:footnoteReference') para += `[^${attr(tk.attrs, 'w:id')}]`;
    else if (self && n === 'w:endnoteReference') para += `[^e${attr(tk.attrs, 'w:id')}]`;
    else if (self && n === 'w:pStyle') style = attr(tk.attrs, 'w:val') || '';
    else if (open && n === 'w:numPr') list = true;
    else if (open && n === 'w:p') { para = ''; style = ''; list = false; }
    else if (close && n === 'w:p') {
      const h = /^heading\s?(\d)$/i.exec(style)?.[1] ?? (style === 'Title' ? '1' : '');
      const s = para.replace(/[ \t]+\n/g, '\n').trim();
      if (s) emit(h ? '#'.repeat(Math.min(6, +h)) + ' ' + s : list ? '- ' + s : s);
    }
    else if (open && n === 'w:tbl') tables.push({ rows: [], row: [], cell: null });
    else if (open && n === 'w:tr') tables[tables.length - 1].row = [];
    else if (open && n === 'w:tc') tables[tables.length - 1].cell = [];
    else if (close && n === 'w:tc') { const t = tables[tables.length - 1]; t.row.push(t.cell!.join(' ')); t.cell = null; }
    else if (close && n === 'w:tr') { const t = tables[tables.length - 1]; t.rows.push(t.row); }
    else if (close && n === 'w:tbl') emit(mdTable(tables.pop()!.rows));
  }
  return out.join('\n\n');
}

export function docx(data: Uint8Array): Extracted {
  const files = unzip(data, n => /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(n));
  const doc = text(files, 'word/document.xml');
  if (!doc) throw new Error('This Word file has no document body.');
  const ctx: Ctx = { images: 0, deleted: 0 }, notes: string[] = [];
  const parts = [body(doc, ctx)];
  const hf = [...new Set(Object.keys(files).filter(n => /^word\/(header|footer)\d*\.xml$/.test(n)).sort().map(n => body(text(files, n)!, ctx)).filter(Boolean))];
  if (hf.length) { parts.push('## Headers and footers\n\n' + hf.join('\n\n')); notes.push('Headers and footers were included so they get redacted.'); }
  for (const [part, title, prefix] of [['word/footnotes.xml', 'Footnotes', ''], ['word/endnotes.xml', 'Endnotes', 'e']] as const) {
    const x = text(files, part); if (!x) continue;
    const items = [...x.matchAll(/<w:(?:footnote|endnote)\b([^>]*)>([\s\S]*?)<\/w:(?:footnote|endnote)>/g)]
      .filter(m => !/w:type="(?:separator|continuationSeparator|continuationNotice)"/.test(m[1]))
      .map(m => [attr(m[1], 'w:id'), body(m[2], ctx).replace(/\n+/g, ' ')]).filter(([, t]) => t)
      .map(([id, t]) => `[^${prefix}${id}]: ${t}`);
    if (items.length) { parts.push(`## ${title}\n\n` + items.join('\n')); notes.push(`${title} were included.`); }
  }
  if (files['word/comments.xml']) notes.push('Comments were dropped.');
  if (ctx.deleted) notes.push('Deleted tracked changes were dropped.');
  if (ctx.images) notes.push(`${ctx.images} embedded image${ctx.images === 1 ? ' was' : 's were'} removed (images inside Word files are not read).`);
  return { parts: [parts.join('\n\n')], ocr: [], notes };
}
