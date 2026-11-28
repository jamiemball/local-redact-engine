// PowerPoint .pptx to Markdown: slides in presentation order, tables, and speaker notes after each slide.
// Hidden slides are included (and reported). Images are dropped.
import { tokens, attr, rels, mdTable } from './xml.ts';
import { unzip, text } from './zip.ts';
import type { Extracted } from './index.ts';

function shapes(xml: string) {
  const out: string[] = [], tables: { rows: string[][]; row: string[]; cell: string[] | null }[] = [];
  let para: string | null = null, inText = false;
  const emit = (s: string) => { const t = tables[tables.length - 1]; if (t?.cell) t.cell.push(s); else out.push(s); };
  for (const tk of tokens(xml)) {
    if (tk.t === 'text') { if (inText && para !== null) para += tk.text; continue; }
    const n = tk.name, open = tk.t === 'open', close = tk.t === 'close';
    if (n === 'a:t') inText = open;
    else if (tk.t === 'self' && n === 'a:br') { if (para !== null) para += '\n'; }
    else if (open && n === 'a:p') para = '';
    else if (close && n === 'a:p') { const s = (para || '').trim(); if (s) emit(s); para = null; }
    else if (open && n === 'a:tbl') tables.push({ rows: [], row: [], cell: null });
    else if (open && n === 'a:tr') tables[tables.length - 1].row = [];
    else if (open && n === 'a:tc') tables[tables.length - 1].cell = [];
    else if (close && n === 'a:tc') { const t = tables[tables.length - 1]; t.row.push(t.cell!.join(' ')); t.cell = null; }
    else if (close && n === 'a:tr') { const t = tables[tables.length - 1]; t.rows.push(t.row); }
    else if (close && n === 'a:tbl') emit(mdTable(tables.pop()!.rows));
  }
  return out;
}
const resolve = (base: string, target: string) => { const p = base.split('/').slice(0, -1); for (const s of target.split('/')) s === '..' ? p.pop() : s !== '.' && p.push(s); return p.join('/'); };

export function pptx(data: Uint8Array): Extracted {
  const files = unzip(data, n => /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/(_rels\/)?slide\d+\.xml(\.rels)?|notesSlides\/notesSlide\d+\.xml)$/.test(n));
  const pres = text(files, 'ppt/presentation.xml');
  if (!pres) throw new Error('This PowerPoint file has no slides.');
  const prels = rels(text(files, 'ppt/_rels/presentation.xml.rels'));
  const order = [...pres.matchAll(/<p:sldId\b([^>]*)\/?>/g)].map(m => resolve('ppt/presentation.xml', prels.get(attr(m[1], 'r:id')!) || '')).filter(p => files[p]);
  const notes: string[] = []; let hidden = 0, images = 0, withNotes = 0;
  const out = order.map((p, i) => {
    const xml = text(files, p)!;
    if (/<p:sld\b[^>]*\bshow="0"/.test(xml)) hidden++;
    images += (xml.match(/<p:pic\b/g) || []).length;
    let md = `## Slide ${i + 1}\n\n` + shapes(xml).join('\n\n');
    const srels = rels(text(files, p.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels')));
    const notesPath = [...srels.values()].map(t => resolve(p, t)).find(t => /notesSlide\d+\.xml$/.test(t));
    const nx = notesPath && text(files, notesPath);
    // the notes page repeats the slide number in a placeholder; keep only real notes text
    const nt = nx ? shapes(nx).filter(s => !/^\d+$/.test(s)) : [];
    if (nt.length) { md += '\n\n**Speaker notes:**\n\n' + nt.join('\n\n'); withNotes++; }
    return md;
  });
  if (withNotes) notes.push(`Speaker notes on ${withNotes} slide${withNotes === 1 ? '' : 's'} were included so they get redacted.`);
  if (hidden) notes.push(`${hidden} hidden slide${hidden === 1 ? ' was' : 's were'} included.`);
  if (images) notes.push(`${images} image${images === 1 ? ' was' : 's were'} removed (images inside PowerPoint files are not read).`);
  return { parts: [out.join('\n\n')], ocr: [], notes };
}
