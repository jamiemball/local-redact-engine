// The private check: redact your own documents with the current version, mark what is wrong (click a highlight) and
// what was missed (select text), and save a results file with counts only. Answers are kept in this browser as
// hashes and positions, never text, so a later version shows only the redactions that changed.
import { redact, type RedactResult } from '../core/redact.ts';
import { assemble, type OcrPage } from '../formats/assemble.ts';
import { SUPPORTED, extOf } from '../formats/supported.ts';
import type { Lexicon } from '../core/lexicon.ts';
import { boot, loadLexicon, parseFile, NerPool, OcrPool } from './engine.ts';
import { $, announce, themeSwitch } from './dom.ts';

const TYPES = ['letter', 'email', 'HR', 'finance', 'legal', 'minutes', 'spreadsheet', 'other'];
const STORE = 'local-redact-engine:private-check';
// shortcut: 32-bit FNV-1a, enough to recognise a document or a region again on this machine; not a security hash
const fnv = (s: string) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; } return x.toString(16).padStart(8, '0'); };
interface Saved { type: string; seen: string[]; wrong: string[]; missed: [number, number][] }
interface Doc { name: string; key: string; md: string; words: number; result?: RedactResult; state: string; ans: Saved; prevSeen: Set<string> }
const store: Record<string, Saved> = (() => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } })();
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch { /* this visit only */ } };
const docs: Doc[] = [];
const lexicon: Promise<Lexicon> = loadLexicon();
const ner = new NerPool(), ocr = new OcrPool();
const regionKey = (d: Doc, r: { start: number; end: number }) => fnv(`${r.start}:${r.end}:${d.md.slice(r.start, r.end)}`);

themeSwitch($('#theme'));

async function add(files: File[]) {
  for (const f of files) {
    if (!SUPPORTED.includes(extOf(f.name))) continue;
    const li = document.createElement('li'); li.className = 'chip st'; li.textContent = `${f.name} · reading`; $('#chips').append(li);
    try {
      const x = await parseFile(f.name, await f.arrayBuffer(), () => {}).promise;
      const pages: OcrPage[] = []; for (const p of x.ocr) pages.push(await ocr.recognize(p.image));
      const md = assemble(x, pages).markdown, key = fnv(md) + md.length.toString(16);
      const ans = store[key] ?? { type: 'other', seen: [], wrong: [], missed: [] };
      const d: Doc = { name: f.name, key, md, words: (md.match(/\S+/g) || []).length, state: 'detecting', ans, prevSeen: new Set(ans.seen) };
      docs.push(d); li.textContent = `${f.name} · detecting`;
      const spans = await ner.run(md).promise;
      d.result = redact(md, spans, await lexicon, {}); d.state = 'ready'; li.textContent = f.name;
      render();
    } catch (e: any) { li.textContent = `${f.name} · ${e?.message || 'could not be read'}`; li.classList.add('error'); }
  }
}

function render() {
  const box = $('#docs'); box.replaceChildren();
  for (const d of docs.filter(d => d.result)) {
    const r = d.result!, keys = r.regions.map(g => regionKey(d, g)), wrong = new Set(d.ans.wrong);
    const art = document.createElement('section'); art.className = 'ck-doc';
    const head = document.createElement('div'); head.className = 'ck-head';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = d.name;
    const sel = document.createElement('select'); sel.setAttribute('aria-label', `Type of ${d.name}`);
    for (const t of TYPES) sel.add(new Option(t, t, false, t === d.ans.type));
    sel.onchange = () => { d.ans.type = sel.value; save(d); };
    const changed = d.prevSeen.size ? keys.filter(k => !d.prevSeen.has(k)).length : 0;
    const st = document.createElement('span'); st.className = 'types';
    st.textContent = `${d.words} words · ${r.regions.length} redactions · ${keys.filter(k => wrong.has(k)).length} wrong · ${d.ans.missed.length} missed${d.prevSeen.size ? ` · ${changed} new since the last check` : ''}`;
    head.append(nm, sel, st);
    const body = document.createElement('div'); body.className = 'reader'; body.style.maxHeight = '50vh';
    // segments: regions (marks) and missed selections, in text order
    const segs = [...r.regions.map((g, i) => ({ s: g.start, e: g.end, kind: 'mark', i })), ...d.ans.missed.map(([s, e]) => ({ s, e, kind: 'missed', i: -1 }))].sort((a, b) => a.s - b.s);
    let at = 0;
    const text = (s: number, e: number) => { if (e > s) { const sp = document.createElement('span'); sp.dataset.s = String(s); sp.textContent = d.md.slice(s, e); body.append(sp); } };
    for (const g of segs) {
      if (g.s < at) continue;
      text(at, g.s);
      const el = document.createElement(g.kind === 'mark' ? 'mark' : 'span'); el.textContent = d.md.slice(g.s, g.e); el.dataset.s = String(g.s);
      if (g.kind === 'mark') {
        const k = keys[g.i]; el.className = (wrong.has(k) ? 'wrong ' : '') + (d.prevSeen.size && !d.prevSeen.has(k) ? 'new' : '');
        el.tabIndex = 0; el.title = r.regions[g.i].token;
        const toggle = () => { d.ans.wrong = wrong.has(k) ? d.ans.wrong.filter(x => x !== k) : [...d.ans.wrong, k]; save(d); announce(wrong.has(k) ? 'Marked correct.' : 'Marked wrong.'); render(); };
        el.onclick = toggle; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
      } else { el.className = 'missed'; el.title = 'Missed. Click to undo'; el.onclick = () => { d.ans.missed = d.ans.missed.filter(([s, e]) => s !== g.s || e !== g.e); save(d); render(); }; }
      body.append(el); at = g.e;
    }
    text(at, d.md.length);
    body.onmouseup = () => {
      const s = getSelection(); if (!s || s.isCollapsed) return;
      const off = (n: Node, o: number) => { const el = (n.nodeType === 3 ? n.parentElement : n) as HTMLElement; return el?.dataset.s != null ? +el.dataset.s + o : -1; };
      let a = off(s.anchorNode!, s.anchorOffset), b = off(s.focusNode!, s.focusOffset); if (a < 0 || b < 0) return;
      if (a > b) [a, b] = [b, a];
      while (a < b && /\s/.test(d.md[a])) a++; while (b > a && /\s/.test(d.md[b - 1])) b--;
      if (b > a) { d.ans.missed.push([a, b]); save(d); s.removeAllRanges(); announce('Marked missed.'); render(); }
    };
    art.append(head, body); box.append(art);
  }
  totals();
}
function save(d: Doc) { d.ans.seen = d.result!.regions.map(g => regionKey(d, g)); store[d.key] = d.ans; persist(); totals(); }

function counts() {
  const c = { version: boot.version, build: boot.build, date: new Date().toISOString().slice(0, 10), documents: 0, words: 0, redactions: 0, wrong: 0, missed: 0,
    byCategory: {} as Record<string, { redactions: number; wrong: number }>, byType: {} as Record<string, { documents: number; words: number; redactions: number; wrong: number; missed: number }> };
  for (const d of docs.filter(d => d.result)) {
    const wrong = new Set(d.ans.wrong), t = (c.byType[d.ans.type] ??= { documents: 0, words: 0, redactions: 0, wrong: 0, missed: 0 });
    c.documents++; c.words += d.words; c.missed += d.ans.missed.length; t.documents++; t.words += d.words; t.missed += d.ans.missed.length;
    for (const g of d.result!.regions) {
      const w = wrong.has(regionKey(d, g)) ? 1 : 0, k = (c.byCategory[g.category] ??= { redactions: 0, wrong: 0 });
      c.redactions++; c.wrong += w; k.redactions++; k.wrong += w; t.redactions++; t.wrong += w;
    }
  }
  return c;
}
function totals() {
  const c = counts(), right = c.redactions - c.wrong;
  const cell = (label: string, v: string) => { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = v; d.append(b, label); return d; };
  $('#totals').replaceChildren(...(c.documents ? [cell('documents', String(c.documents)), cell('words', c.words.toLocaleString('en-GB')),
    cell('recall (approx.)', right + c.missed ? `${(100 * right / (right + c.missed)).toFixed(1)}%` : '–'),
    cell('wrong per 1,000 words', (1000 * c.wrong / Math.max(1, c.words)).toFixed(1)), cell('missed', String(c.missed))] : []));
  ($('#save') as HTMLButtonElement).disabled = !c.documents;
  $('#next').hidden = !document.querySelector('mark.new');
}

$('#pick').onchange = e => { const i = e.target as HTMLInputElement; add([...(i.files || [])]); i.value = ''; };
document.addEventListener('dragover', e => { e.preventDefault(); $('#box').classList.add('over'); });
document.addEventListener('drop', e => { e.preventDefault(); $('#box').classList.remove('over'); add([...(e.dataTransfer?.files || [])]); });
$('#save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(counts(), null, 1)], { type: 'application/json' })); a.download = `private-check-${boot.version}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
let nextAt = 0;
$('#next').onclick = () => { const all = [...document.querySelectorAll<HTMLElement>('mark.new')]; if (!all.length) return; const m = all[nextAt++ % all.length]; m.scrollIntoView({ block: 'center' }); m.focus(); };
$('#forget').onclick = () => { try { localStorage.removeItem(STORE); } catch { /* nothing stored */ } for (const k of Object.keys(store)) delete store[k]; for (const d of docs) { d.ans = { type: 'other', seen: [], wrong: [], missed: [] }; d.prevSeen = new Set(); } render(); announce('Forgotten.'); };

$('#engine').textContent = 'Getting the detector ready…';
ner.load(() => {}).then(() => ($('#engine').textContent = 'Detector ready.')).catch(() => ($('#engine').textContent = 'The detector could not start.'));
