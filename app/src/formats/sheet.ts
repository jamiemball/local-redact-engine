// Excel .xlsx/.xls/.ods and CSV to Markdown tables with SheetJS 0.20.3 (vendored).
// Every sheet, including hidden sheets, rows and columns, is included and reported. Formulas are never evaluated: the
// cached values are used. Comments and document properties are not output.
import * as XLSX from 'xlsx';
import { mdTable } from './xml.ts';
import { unzip, UserError } from './zip.ts';
import type { Extracted } from './index.ts';

export function sheet(data: Uint8Array, ext: string): Extracted {
  if (ext === 'xlsx' || ext === 'ods') unzip(data, () => false);           // size and zip-bomb checks before SheetJS inflates it
  let wb: XLSX.WorkBook;
  try {
    wb = ext === 'csv'
      ? XLSX.read(new TextDecoder().decode(data).replace(/^\uFEFF/, ''), { type: 'string', raw: true, cellFormula: false, cellHTML: false })
      : XLSX.read(data, { type: 'array', cellFormula: false, cellHTML: false, cellNF: false, cellStyles: true, bookVBA: false, WTF: false });
  } catch (e: any) {
    if (/password|encrypt/i.test(String(e?.message))) throw new UserError('This spreadsheet is password-protected. Remove the password and try again.');
    throw new UserError('This spreadsheet is damaged and could not be opened.');
  }
  const notes: string[] = []; let hiddenSheets = 0, hiddenRows = 0, hiddenCols = 0, rowsTotal = 0;
  const out = wb.SheetNames.map((name, i) => {
    const ws = wb.Sheets[name];
    const hidden = wb.Workbook?.Sheets?.[i]?.Hidden; if (hidden) hiddenSheets++;
    hiddenRows += (ws['!rows'] || []).filter(r => r?.hidden).length;
    hiddenCols += (ws['!cols'] || []).filter(c => c?.hidden).length;
    const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '', blankrows: false }).map(r => r.map(v => String(v ?? '')));
    rowsTotal += rows.length;
    const table = mdTable(rows);
    if (ext === 'csv') return table;
    return `## Sheet: ${name}${hidden ? ' (hidden)' : ''}\n\n${table || '_(empty)_'}`;
  });
  if (hiddenSheets) notes.push(`${hiddenSheets} hidden sheet${hiddenSheets === 1 ? ' was' : 's were'} included.`);
  if (hiddenRows || hiddenCols) notes.push(`Hidden rows and columns were included (${hiddenRows} rows, ${hiddenCols} columns).`);
  if (ext !== 'csv') notes.push(`${wb.SheetNames.length} sheet${wb.SheetNames.length === 1 ? '' : 's'}, ${rowsTotal} rows. Formulas were replaced by their values.`);
  return { parts: [out.join('\n\n')], ocr: [], notes };
}
