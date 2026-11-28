// Golden-file tests for the format readers and OCR. UPDATE=1 rewrites the golden files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zipSync } from 'fflate';
import { extract, assemble, UserError, type OcrPage } from '../src/formats/index.ts';
import { renderNode, ocrNode, closeOcr } from '../../eval/lib/node-io.ts';

const F = 'app/test/fixtures';
const read = (f: string) => new Uint8Array(fs.readFileSync(`${F}/${f}`));
async function md(f: string, ocr = false) {
  const x = await extract(f, read(f), { render: renderNode });
  const pages: (OcrPage | null)[] = []; for (const p of x.ocr) pages.push(ocr ? await ocrNode(p.image) : null);
  return assemble(x, pages);
}
for (const f of ['memo.docx', 'staff.xlsx', 'board.pptx', 'letter.pdf', 'clients.csv', 'notes.md']) {
  test(`golden: ${f}`, async () => {
    const a = await md(f), golden = `${F}/golden/${f}.md`;
    const out = a.markdown + '\n\n<!-- notes: ' + JSON.stringify(a.notes) + ' -->\n';
    if (process.env.UPDATE || !fs.existsSync(golden)) { fs.mkdirSync(`${F}/golden`, { recursive: true }); fs.writeFileSync(golden, out); }
    assert.equal(out, fs.readFileSync(golden, 'utf8'));
    for (const bad of ['SHOULD-NOT-APPEAR', 'DELETED-SECRET', 'field-code.example', '=1+1']) assert.ok(!a.markdown.includes(bad), `${f} leaks ${bad}`);
  });
}

test('docx: headers, footers, footnotes, tables kept; comments, deletions, field codes, images dropped', async () => {
  const a = await md('memo.docx');
  for (const s of ['Calloway & Pike LLP', '020 7946 0321', 'harriet.okonjo@example.co.uk', '| Harriet Okonjo | QQ 12 34 56 C |', '[image removed]', '- Bring your union']) assert.ok(a.markdown.includes(s), s);
});
test('xlsx: hidden sheets and rows are included and reported', async () => {
  const a = await md('staff.xlsx');
  assert.ok(a.markdown.includes('## Sheet: Payroll (hidden)') && a.markdown.includes('Hidden Rowperson') && a.markdown.includes('20-45-67'));
  assert.ok(a.notes.some(n => /hidden sheet/.test(n)) && a.notes.some(n => /Hidden rows/.test(n)));
});
test('csv keeps leading zeros and quoted commas', async () => { const a = await md('clients.csv'); assert.ok(a.markdown.includes('| Hughes, Gareth | 00098765 |')); });
test('pptx: speaker notes included, slide order kept', async () => {
  const a = await md('board.pptx');
  assert.ok(a.markdown.indexOf('## Slide 1') < a.markdown.indexOf('## Slide 2') && a.markdown.includes('Maeve prefers 07700 900123'));
});

test('scanned PDF and image are read by OCR', { timeout: 120000 }, async () => {
  for (const f of ['scan.pdf', 'scan.png']) {
    const a = await md(f, true);
    assert.ok(a.markdown.includes('943 476 5919') && a.markdown.includes('Eleanor Whitcombe'), f);
    assert.equal(a.warnings.length, 0); assert.equal(a.ocrPages, 1);
  }
  const poor = await md('poor-scan.pdf', true);
  assert.ok(poor.warnings.some(w => /Poor-quality scan/.test(w)));
  await closeOcr();
});

test('unsafe or unsupported files give plain messages', async () => {
  const bomb = zipSync({ '[Content_Types].xml': new Uint8Array(10), 'word/document.xml': new Uint8Array(300 * 1024 * 1024) }, { level: 9 });
  await assert.rejects(extract('bomb.docx', bomb), (e: Error) => e instanceof UserError && /unsafe size/.test(e.message));
  await assert.rejects(extract('x.docx', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2])), /password-protected/);
  await assert.rejects(extract('x.pdf', new TextEncoder().encode('not a pdf')), /damaged/);
  await assert.rejects(extract('x.exe', new Uint8Array(4)), /not supported/);
  await assert.rejects(extract('x.doc', new Uint8Array(4)), /Save it as \.docx/);
});
