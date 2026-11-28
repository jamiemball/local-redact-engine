// The page: compose (text and files), working, result with Review, and Restore. Plain DOM, no framework.
// Documents stay in memory; storage.ts holds the only things saved in the browser.
import { zipSync, strToU8 } from 'fflate';
import { redact, type RedactResult, type Term } from '../core/redact.ts';
import { restore } from '../core/restore.ts';
import { ruleSpans } from '../core/rules.ts';
import { Vault, openKey, KEY_EXT, KEY_DATA_FORMAT } from '../core/vault.ts';
import { noun, listJoin } from '../core/categories.ts';
import type { Extra } from '../core/pipeline.ts';
import { assemble, type OcrPage } from '../formats/assemble.ts';
import { SUPPORTED, extOf } from '../formats/supported.ts';
import type { Lexicon } from '../core/lexicon.ts';
import type { ModelSpan } from '../models/cbx.ts';
import { boot, loadLexicon, parseFile, NerPool, OcrPool } from './engine.ts';
import { $, h, fill, icon, announce, plural, size, download, copy, themeSwitch, type Kid } from './dom.ts';
import { PREFS, LISTS, load, store, readKept, writeKept, clearKept } from './storage.ts';

// ---------- state ----------
type Mode = 'anonymise' | 'pseudonymise';
interface Prefs { mode: Mode; extras: Extra[]; remember: boolean }
interface Doc {
  id: number; name: string; size: number; pasted?: boolean; state: 'reading' | 'detecting' | 'ready' | 'error'; status: string;
  md?: string; dateMoney?: Record<string, number>; notes: string[]; warnings: string[]; model?: ModelSpan[]; result?: RedactResult; cancel?: () => void; words: number;
}
const prefs = load<Prefs>(PREFS, { mode: 'anonymise', extras: [], remember: false });
const lists = prefs.remember ? load(LISTS, { always: [] as Term[], never: [] as string[] }) : { always: [] as Term[], never: [] as string[] };
const review = { terms: [] as Term[], never: [] as string[] };          // Review edits, for this batch
const docs: Doc[] = []; let nextId = 1, view: 'compose' | 'working' | 'result' = 'compose';
let lex: Lexicon | undefined, vault: Vault | undefined, baseVault: Vault | undefined, kept: Vault | undefined, active = 0;
let modelState: 'loading' | 'ready' | 'failed' = 'loading', modelPct = 0;
const ner = new NerPool(), ocr = new OcrPool();
const savePrefs = () => { store(PREFS, prefs); store(LISTS, prefs.remember ? lists : null); };

// ---------- Pseudonymise: the originals are kept in this browser (storage.ts), so Restore needs no key file ----------
let keptSince = '', forgotten = false, keptTimer = 0;
const keptDate = () => new Date(keptSince).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
async function loadKept() { const k = await readKept(); if (k) { kept = k.vault; keptSince = k.since; } }
function saveKept(v: Vault) {
  if (forgotten) return;
  kept = Vault.from(v.toJSON()); keptSince ||= new Date().toISOString();
  clearTimeout(keptTimer);
  keptTimer = setTimeout(() => writeKept(kept!, keptSince).catch(() => announce('This browser won’t store the originals. Save a key file to restore them later.')), 300) as unknown as number;
}
function forgetKept() {
  clearTimeout(keptTimer); kept = undefined; baseVault = undefined; keptSince = ''; forgotten = true; clearKept();
  renderRestore(); if (view === 'result') renderResult();
  announce('The saved originals are forgotten. Text pseudonymised before can no longer be restored in this browser.');
}

// ---------- terms: category inferred, not chosen ----------
const ORG_WORD = /\b(?:Ltd|Limited|plc|PLC|LLP|LLC|Inc|Corp|GmbH|Group|Holdings|Trust|Partners|Associates|Foundation|Council|University|College|School|Academy|Bank|Clinic|Surgery|Hospital|Society|Charity)\.?$/;
function inferCategory(t: string) {
  if (/@/.test(t)) return 'EMAIL';
  if (/^\+?[\d\s()-]{7,}$/.test(t)) return 'PHONE';
  if (/\d/.test(t)) return 'REFERENCE';
  if (ORG_WORD.test(t)) return 'ORGANISATION';
  const first = t.replace(/^(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?\s+/, '').split(/\s+/)[0].toLowerCase();
  if (lex?.first.has(first) || /^(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\b/.test(t)) return 'PERSON';
  return 'PROJECT';
}
const CYCLE = ['PERSON', 'ORGANISATION', 'PROJECT', 'LOCATION', 'REFERENCE'];
const catName = (c: string) => noun(c, 1).replace(/^./, x => x.toUpperCase());

// ---------- redaction ----------
const options = () => ({ extras: new Set(prefs.extras), alwaysRedact: [...lists.always, ...review.terms], neverRedact: [...lists.never, ...review.never] });
const finished = () => docs.filter(d => d.state === 'ready' && d.result);
function recompute() {
  if (!lex) return;
  const o = options();
  vault = prefs.mode === 'pseudonymise' ? (baseVault ? Vault.from(baseVault.toJSON()) : new Vault()) : undefined;
  for (const d of docs) if (d.state === 'ready') d.result = redact(d.md!, d.model || [], lex, o, vault ?? new Vault());
  if (vault?.entries.size) saveKept(vault);
  if (view === 'result') renderResult();
  if ($('#viewer').hasAttribute('open')) renderViewer();
}
const outName = (k: number) => `document-${k}.md`;
const countDateMoney = (md: string) => { const n: Record<string, number> = {}; for (const s of ruleSpans(md, lex)) if (s.label === 'DATE' || s.label === 'MONEY') n[s.label] = (n[s.label] || 0) + 1; return n; };

// ---------- adding ----------
async function addFiles(files: Iterable<File>) {
  for (const f of files) {
    if (f.name.toLowerCase().endsWith(KEY_EXT)) { switchTab('restore'); addKey(f); continue; }
    const d: Doc = { id: nextId++, name: f.name, size: f.size, state: 'reading', status: 'Reading', notes: [], warnings: [], words: 0 };
    docs.push(d); renderChips();
    if (!SUPPORTED.includes(extOf(f.name))) { fail(d, `.${extOf(f.name) || 'This'} files can’t be read. Use PDF, Word, Excel, CSV, PowerPoint, Markdown, text or an image.`); continue; }
    const job = parseFile(f.name, await f.arrayBuffer(), (n, total) => { d.status = `Reading page ${n} of ${total}`; renderChips(); });
    d.cancel = job.cancel;
    job.promise.then(async x => {
      if (!docs.includes(d)) return;
      const pages: OcrPage[] = [];
      for (const [k, p] of x.ocr.entries()) { d.status = `Reading text in images${x.ocr.length > 1 ? ` (${k + 1} of ${x.ocr.length})` : ''}`; renderChips(); pages.push(await ocr.recognize(p.image)); }
      const a = assemble(x, pages);
      Object.assign(d, { md: a.markdown, notes: a.notes, warnings: a.warnings });
      detect(d);
    }).catch((e: any) => { if (docs.includes(d)) fail(d, e.user ? e.message : 'This file couldn’t be read. It may be damaged.', e.detail || String(e?.stack || e)); });
  }
}
function fail(d: Doc, msg: string, detail?: string) { d.state = 'error'; d.status = msg; if (detail) console.warn(detail); renderChips(); progress(); }
/** The model runs as soon as content arrives, so pressing Redact is usually instant. */
function detect(d: Doc) {
  d.state = 'detecting'; d.status = 'Ready'; d.words = (d.md!.match(/\S+/g) || []).length;
  renderChips(); suggestTerms();
  whenModel.then(() => {
    if (d.state !== 'detecting' || !docs.includes(d)) return;
    if (modelState === 'failed') {
      d.model = [];
      d.warnings.push('The detector couldn’t start in this browser, so only the rules and name lists were used. Check this document carefully.');
      return ready(d);
    }
    const job = ner.run(d.md!); d.cancel = job.cancel;
    job.promise.then(spans => { if (d.state === 'detecting' && docs.includes(d)) { d.model = spans; ready(d); } })
      .catch(e => { if (d.state === 'detecting' && docs.includes(d)) fail(d, 'The detector failed on this document. Try again, or split it into smaller files.', String(e)); });
  });
}
function ready(d: Doc) { d.state = 'ready'; recompute(); renderChips(); progress(); }

// The pasted text is one document, re-detected (after a pause) when it changes
let pasteDoc: Doc | undefined, pasteTimer = 0;
function syncPaste() {
  clearTimeout(pasteTimer);
  const text = ($('#paste') as HTMLTextAreaElement).value.replace(/\r\n?/g, '\n');
  if (pasteDoc?.md === text) return;
  if (pasteDoc) { pasteDoc.cancel?.(); docs.splice(docs.indexOf(pasteDoc), 1); pasteDoc = undefined; }
  if (!text.trim()) return;
  pasteDoc = { id: nextId++, name: 'Pasted text', size: text.length, pasted: true, state: 'reading', status: '', md: text, notes: [], warnings: [], words: 0 };
  docs.unshift(pasteDoc); detect(pasteDoc);
}

// ---------- compose view ----------
const phone = matchMedia('(max-width: 760px)');
function renderChips() {
  const files = docs.filter(d => !d.pasted);
  fill($('#chips'), ...files.map(d => h('li', { class: `chip ${d.state}` },
    icon('file'),
    h('button', { class: 'nm', type: 'button', title: `${d.name} · preview the text`, onclick: () => openViewer(d, 'preview') }, d.name),
    d.state === 'reading' ? h('span', { class: 'ring', role: 'img', 'aria-label': 'Reading' }) : null,
    d.state === 'error' ? null : d.state === 'reading' ? h('span', { class: 'st' }, d.status) : h('span', { class: 'st' }, size(d.size)),
    h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${d.name}`, onclick: () => { d.cancel?.(); docs.splice(docs.indexOf(d), 1); renderChips(); suggestTerms(); } }, icon('x')),
    d.state === 'error' ? h('span', { class: 'st' }, d.status) : null)));
  $('#box').classList.toggle('has-files', files.length > 0);
  $('#pick-label').textContent = files.length ? 'Add files' : 'Browse files';
  const text = !!($('#paste') as HTMLTextAreaElement).value.trim(), n = files.filter(d => d.state !== 'error').length;
  if (text || docs.length) $('#ask').textContent = '';
  $('#go').classList.toggle('idle', !text && !docs.length);
  const label = !n ? 'Redact' : text ? `Redact text and ${plural(n, 'file')}` : n > 1 ? `Redact ${plural(n, 'file')}` : 'Redact';
  $('#go').firstChild!.textContent = label !== 'Redact' && phone.matches ? 'Redact all' : label;   // the files are listed just above
}
/** Only shown while it matters: loading (with the line along the top of the box) or failed. Ready says nothing. */
function renderEngine() {
  const e = $('#engine');
  document.documentElement.dataset.model = modelState;
  e.classList.toggle('error', modelState === 'failed');
  e.textContent = modelState === 'failed' ? 'The detector couldn’t start (this browser may be short of memory). Rules and name lists still work.'
    : modelState === 'loading' ? `Getting ready · ${Math.round(modelPct * 100)}%` : '';
  $('#loadline').hidden = modelState !== 'loading';
  ($('#loadline span') as HTMLElement).style.width = `${Math.round(modelPct * 100)}%`;
}
function renderOptsSummary() {
  const parts = [...prefs.extras.map(x => ({ JOB_TITLE: 'Job titles', DATE: 'Dates', MONEY: 'Money' } as Record<string, string>)[x])];
  if (lists.always.length) parts.push(`${lists.always.length} always`);
  if (lists.never.length) parts.push(`${lists.never.length} never`);
  $('#opts-sum').textContent = parts.join(' · ');
}
const MODE_HELP = { anonymise: 'Removes the details for good.', pseudonymise: 'Creates restorable placeholders.' };
function setMode(m: Mode) {
  prefs.mode = m; savePrefs(); $('#mode-help').textContent = MODE_HELP[m];
  for (const b of document.querySelectorAll<HTMLButtonElement>('.mode')) { const on = b.dataset.mode === m; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  recompute();
}
function setExtra(x: Extra, on: boolean) {
  prefs.extras = on ? [...new Set([...prefs.extras, x])] : prefs.extras.filter(e => e !== x); savePrefs();
  for (const b of document.querySelectorAll<HTMLButtonElement>('.toggle')) b.setAttribute('aria-pressed', String(prefs.extras.includes(b.dataset.extra as Extra)));
  renderOptsSummary(); recompute();
}

/** A chip input: Enter adds; pasting a list (commas, semicolons, tabs, new lines) adds every item; Backspace removes. */
function chipInput(box: HTMLElement, id: string, placeholder: string, kind: 'always' | 'never') {
  const input = h('input', { id, placeholder, list: 'suggest', autocomplete: 'off', 'aria-describedby': `${id}-help` }) as HTMLInputElement;
  const help = h('span', { id: `${id}-help`, class: 'sr' }, 'Press Enter to add. Paste a list to add several at once. Backspace removes the last one.');
  const items = () => kind === 'always' ? lists.always.map(t => t.text) : lists.never;
  const add = (raw: string) => {
    const vals = raw.split(/[,;\t\n]+/).map(v => v.trim().replace(/^["“']|["”']$/g, '')).filter(v => v && !items().some(x => x.toLowerCase() === v.toLowerCase()));
    if (!vals.length) return;
    if (kind === 'always') lists.always.push(...vals.map(text => ({ text, category: inferCategory(text) }))); else lists.never.push(...vals);
    savePrefs(); render(); renderOptsSummary(); recompute(); announce(`Added ${listJoin(vals.map(v => `“${v}”`))}.`);
  };
  const remove = (i: number) => {
    const v = items()[i]; if (kind === 'always') lists.always.splice(i, 1); else lists.never.splice(i, 1);
    savePrefs(); render(); renderOptsSummary(); recompute(); announce(`Removed “${v}”.`); input.focus();
  };
  const render = () => fill(box, ...items().map((v, i) => h('span', { class: 'term' }, v,
    kind === 'always' ? h('button', { class: 'cat', type: 'button', title: 'Change the placeholder name', 'aria-label': `${v} is redacted as ${catName(lists.always[i].category)}. Change`,
      onclick: () => {
        const t = lists.always[i]; t.category = CYCLE[(CYCLE.indexOf(t.category) + 1) % CYCLE.length];
        savePrefs(); render(); recompute(); announce(`${v}: ${catName(t.category)}.`);
      } }, catName(lists.always[i].category)) : null,
    h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${v}`, onclick: () => remove(i) }, icon('x')))), input, help);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || (e.key === ',' && input.value.trim())) { e.preventDefault(); add(input.value); input.value = ''; }
    else if (e.key === 'Backspace' && !input.value && items().length) remove(items().length - 1);
  });
  input.addEventListener('paste', e => { const t = e.clipboardData?.getData('text') || ''; if (/[,;\t\n]/.test(t)) { e.preventDefault(); add(t); } });
  input.addEventListener('blur', () => { if (input.value.trim()) { add(input.value); input.value = ''; } });
  render();
  return render;
}
const renderLists: (() => void)[] = [];

// Autocomplete: capitalised phrases, code words and repeated terms from what was added, with how often each appears
let suggestTimer = 0;
function suggestTerms() {
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(() => {
    const counts = new Map<string, number>();
    for (const d of docs) if (d.md) for (const m of d.md.matchAll(/(?<![\p{L}\p{N}])(?:\p{Lu}[\p{L}'’-]+|[A-Z0-9]{2,}[A-Z0-9-]*)(?:[ ](?:\p{Lu}[\p{L}'’-]+|of|and|&)){0,3}(?![\p{L}\p{N}])/gu)) {
      const v = m[0].replace(/\s+(?:of|and|&)$/, ''); if (v.length >= 3) counts.set(v, (counts.get(v) || 0) + 1);
    }
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 300);
    fill($('#suggest'), ...top.map(([v, n]) => h('option', { value: v, label: `${n} ${n === 1 ? 'time' : 'times'}` })));
  }, 300) as unknown as number;
}

// ---------- working: one progress line, stages and an honest estimate ----------
function show(v: typeof view) {
  view = v;
  $('#compose').hidden = v !== 'compose'; $('#working').hidden = v !== 'working'; $('#result').hidden = v !== 'result';
  if (v === 'working') $('#work-docs').replaceChildren();
  if (v === 'result') {                                  // the placeholders settle in once, not on every Review edit
    renderResult(); $('#done-title').focus();
    $('#docs').classList.add('fresh'); setTimeout(() => $('#docs').classList.remove('fresh'), 600);
  }
}
function progress() {
  if (view !== 'working') return;
  const live = docs.filter(d => d.state !== 'error');
  const words = live.reduce((a, d) => a + d.words, 0), done = live.filter(d => d.state === 'ready').reduce((a, d) => a + d.words, 0);
  const reading = live.filter(d => d.state === 'reading').length, detecting = live.filter(d => d.state === 'detecting');
  $('#work-what').textContent = `Redacting ${docs.length === 1 ? (docs[0].pasted ? 'your text' : docs[0].name) : plural(docs.length, 'document')}`;
  ($('#work-line') as HTMLElement).style.width = `${Math.round(100 * (words ? done / words : 0) * (reading ? 0.8 : 1))}%`;
  const left = ner.secondsFor(detecting.reduce((a, d) => a + d.words, 0));
  $('#work-stage').textContent = modelState === 'loading' ? `Getting the detector ready · ${Math.round(modelPct * 100)}%`
    : reading ? `Reading ${plural(reading, 'file')}`
    : detecting.length ? `Finding sensitive details${left > 4 ? ` · about ${left < 60 ? `${Math.ceil(left / 5) * 5} seconds` : `${Math.ceil(left / 60)} minutes`} left` : ''}` : 'Redacting';
  const first = docs.find(d => d.state === 'reading' || d.state === 'detecting');
  fill($('#work-docs'), ...docs.map(d => h('li', { class: d.state === 'ready' ? 'done' : d.state === 'error' ? 'error' : d === first ? 'now' : '' },
    d.state === 'ready' ? icon('check') : d === first ? h('span', { class: 'ring' }) : h('span'),
    h('span', {}, d.name),
    h('span', { class: 'types' }, d.state === 'ready' ? plural(d.result?.entities.length ?? 0, 'detail') + ' found'
      : d.state === 'error' ? 'Couldn’t be read' : d === first ? (d.state === 'reading' ? 'Reading' : 'Finding details') : 'Waiting'))));
  if (!reading && !detecting.length) { show('result'); announce($('#done-title').textContent || 'Done.'); }
}
function start() {
  syncPaste();
  const text = ($('#paste') as HTMLTextAreaElement).value;
  if (!docs.length) { $('#ask').textContent = 'Paste text or add a file first.'; announce('Paste text or add a file first.'); ($('#paste') as HTMLElement).focus(); return; }
  if (!lex) { whenLex.then(start); return; }                    // the name lists take a moment on first load
  forgotten = false; exported = false; baseVault = kept; recompute(); active = 0;
  if (/\[[A-Z_]+_\d+\]/.test(text) && (text.match(/\[[A-Z_]+_\d+\]/g) || []).length >= 2 && !docs.some(d => !d.pasted)) { offerRestore(); return; }
  show('working'); progress();
}

// ---------- result ----------
function renderResult() {
  const ok = finished(), failed = docs.filter(d => d.state === 'error'), all = [...ok, ...failed];
  const byCat = new Map<string, number>(); let total = 0;
  for (const d of ok) for (const e of d.result!.entities) { byCat.set(e.category, (byCat.get(e.category) || 0) + 1); total++; }
  const pseudo = prefs.mode === 'pseudonymise';
  $('#done-title').textContent = !ok.length ? 'Nothing could be read.'
    : total ? `Redacted. ${plural(total, 'detail')} removed from ${plural(ok.length, 'document')}.`
    : `Nothing sensitive found in ${ok.length === 1 ? 'this document' : `${ok.length} documents`}.`;
  $('#done-sub').textContent = total ? listJoin([...byCat].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${n} ${noun(c, n)}`)) + '.'
    : ok.length ? 'Use Review to check, or add terms under Options, Always redact.' : '';
  // Suggestions in context: optional extras the documents have plenty of
  const counts = new Map<string, number>();
  for (const d of ok) for (const [c, n] of Object.entries(d.dateMoney ??= countDateMoney(d.md!))) if (!prefs.extras.includes(c as Extra)) counts.set(c, (counts.get(c) || 0) + n);
  const sugg = [...counts].filter(([, n]) => n >= 3);
  fill($('#suggestions'), ...sugg.map(([c, n]) => h('div', { class: 'card' },
    h('p', {}, `${ok.length === 1 ? 'This document has' : 'These documents have'} ${n} ${noun(c, n)}.`),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => { setExtra(c as Extra, true); announce(`${noun(c, 2)} are now redacted.`); } }, `Redact ${noun(c, 2)}`)))));
  fill($('#keycard'), pseudo && ok.length ? keyCard() : null);
  const side = sugg.length > 0 || (pseudo && ok.length > 0);
  $('#side').hidden = !side; $('.res').classList.toggle('with-side', side);
  for (const id of ['#dl-all', '#copy-all', '#review']) ($(id) as HTMLButtonElement).disabled = !ok.length;
  $('#dl-label').textContent = ok.length > 1 ? 'Download all' : 'Download';
  if (active >= all.length) active = 0;
  const tabs = all.length > 1;
  $('#doc-tabs').hidden = !tabs;
  fill($('#doc-tabs'), ...all.map((d, k) => h('button', { role: 'tab', type: 'button', id: `dt-${k}`, 'aria-selected': String(k === active), 'aria-controls': `dp-${k}`, tabindex: k === active ? 0 : -1,
    class: d.state === 'error' ? 'error' : '', onclick: () => { active = k; renderResult(); ($(`#dt-${k}`) as HTMLElement).focus(); } },
    d.name, h('span', { class: 'n' }, d.state === 'error' ? '!' : String(d.result!.entities.length)))));
  fill($('#docs'), ...all.map((d, k) => h('section', { class: 'docpanel', id: `dp-${k}`, hidden: k !== active, ...(tabs ? { role: 'tabpanel', 'aria-labelledby': `dt-${k}` } : {}) },
    d.state === 'error' ? h('p', { class: 'warn' }, `${d.name}: ${d.status}`) : h('div', {},
      h('div', { class: 'dochead' }, h('span', { title: d.pasted ? null : 'Downloads are numbered: file names often contain names.' }, `${tabs ? '' : `${d.name} · `}Downloads as ${outName(ok.indexOf(d) + 1)}`), h('span', { class: 'grow' }),
        h('button', { class: 'btn ghost icon', type: 'button', title: 'Download', 'aria-label': `Download ${outName(ok.indexOf(d) + 1)}`, onclick: () => { exported = true; download(outName(ok.indexOf(d) + 1), d.result!.text); } }, icon('download')),
        h('button', { class: 'btn ghost icon', type: 'button', title: 'Copy', 'aria-label': `Copy ${d.name}`, onclick: () => { exported = true; copy(d.result!.text); } }, icon('copy'))),
      ...d.warnings.map(w => h('p', { class: 'warn' }, w)),
      ...d.result!.leftovers.slice(0, 3).map(l => h('p', { class: 'warn' }, `Still readable: “${l.value}” (${noun(l.category, 1)}). Add it under Options, Always redact, if it should go.`)),
      d.notes.length ? h('p', { class: 'note' }, d.notes.join(' ')) : null,
      h('div', { class: 'doctext' }, ...preview(d.result!.text))))));
}
/** Redacted text with the placeholders as small solid tokens. */
function preview(t: string): Kid[] {
  const out: Kid[] = []; let at = 0;
  for (const m of t.matchAll(/\[[A-Z_]+_\d+\]/g)) { out.push(t.slice(at, m.index)); out.push(h('span', { class: 'ph' }, m[0].slice(1, -1))); at = m.index! + m[0].length; }
  out.push(t.slice(at)); return out;
}
function downloadAll() {
  const ok = finished(); if (!ok.length) return;
  exported = true;
  if (ok.length === 1) return download(outName(1), ok[0].result!.text);
  const files: Record<string, Uint8Array> = {}; ok.forEach((d, k) => (files[outName(k + 1)] = strToU8(d.result!.text)));
  download('redacted.zip', zipSync(files) as BlobPart, 'application/zip');
}

// The key file is the skill's plain format: no passphrase to lose, as sensitive as the original documents.
let keySaved = false, exported = false;
function keyCard() {
  const file = 'It holds the original details, so keep it with your originals.';
  return h('section', { class: 'card', 'aria-labelledby': 'key-h' },
    h('h3', { id: 'key-h' }, icon('key'), forgotten ? 'Originals forgotten' : 'Originals kept in this browser'),
    h('p', {}, forgotten ? `They are no longer stored here. To restore this text later, save a key file now. ${file}`
      : `${keptSince ? `Kept since ${keptDate()}. ` : ''}Restore puts them back in this browser. To restore on another computer, save a key file. ${file}`),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: () => {
        if (!vault) return;
        download(`redaction-key${KEY_EXT}`, JSON.stringify(vault.toJSON(), null, 1), 'application/json');
        keySaved = true; renderResult(); announce('Key file saved.');
      } }, icon('download'), 'Save key file'),
      keySaved ? h('span', { class: 'ok' }, 'Saved') : null),
    forgotten ? null : h('button', { class: 'btn ghost', type: 'button', onclick: forgetKept }, 'Forget the originals'));
}

// ---------- viewer: Review (click a highlight to keep it, click or select words to redact them) and previews ----------
let vDoc: Doc | undefined, vMode: 'review' | 'preview' = 'review';
function openViewer(d: Doc, mode: typeof vMode) {
  vDoc = d; vMode = mode; $('#viewer-status').replaceChildren(); renderViewer();
  const dlg = $('#viewer') as HTMLDialogElement; if (!dlg.open) dlg.showModal();
}
function renderViewer() {
  const d = vDoc; if (!d) return;
  const list = vMode === 'review' ? finished() : [d], i = list.indexOf(d);
  $('#viewer-title').textContent = d.name;
  $('#v-pos').textContent = list.length > 1 ? `${i + 1} of ${list.length}` : '';
  ($('#v-prev') as HTMLButtonElement).hidden = ($('#v-next') as HTMLButtonElement).hidden = list.length < 2;
  ($('#v-prev') as HTMLButtonElement).onclick = () => { vDoc = list[(i + list.length - 1) % list.length]; renderViewer(); };
  ($('#v-next') as HTMLButtonElement).onclick = () => { vDoc = list[(i + 1) % list.length]; renderViewer(); };
  const body = $('#viewer-body'), t = d.md ?? '';
  $('#viewer-list').hidden = vMode !== 'review';
  if (vMode === 'preview' || !d.result) {
    $('#viewer-help').textContent = d.md ? 'The text read from this file.' : d.status;
    $('#viewer-status').replaceChildren();
    body.textContent = t; return;
  }
  fill($('#viewer-help'), h('mark', {}, 'Redacted'), h('mark', { class: 'unsure' }, 'Less certain'),
    h('span', {}, 'Click a highlight to keep it. Click or select words to redact them. Changes apply to every document.'));
  const frag = document.createDocumentFragment(); let at = 0, first = true;
  for (const g of d.result.regions) {
    if (g.start > at) frag.append(h('span', { class: 'w', 'data-s': at }, t.slice(at, g.start)));
    const v = t.slice(g.start, g.end);
    // one tab stop for all highlights; arrow keys move between them
    frag.append(h('mark', { class: g.uncertain ? 'unsure' : '', tabindex: first ? 0 : -1, role: 'button', title: g.token, 'aria-label': `${v}, redacted as ${g.token}. Keep it`, 'data-v': v }, v));
    at = g.end; first = false;
  }
  frag.append(h('span', { class: 'w', 'data-s': at }, t.slice(at)));
  body.replaceChildren(frag);
  fill($('#removed'), ...d.result.entities.map(e => h('li', {}, h('span', { class: 'ph' }, e.token), ' ', [e.value, ...e.variants].join(' · '))));
}
/** A Review change, shown in the dialog with Undo (which puts the Review lists back as they were). */
function reviewChange(msg: string, change: () => void) {
  const before = { terms: [...review.terms], never: [...review.never] };
  change(); recompute(); announce(msg);
  fill($('#viewer-status'), h('span', {}, msg), h('button', { class: 'btn', type: 'button', onclick: () => {
    Object.assign(review, before); recompute(); $('#viewer-status').replaceChildren(); announce('Undone.');
  } }, 'Undo'));
}
const keep = (v: string) => reviewChange(`Kept “${v}” in every document.`, () => { review.never.push(v); review.terms = review.terms.filter(t => t.text !== v); });
function redactAll(v: string) {
  v = v.trim(); if (!v) return;
  reviewChange(`Redacted “${v}” in every document.`, () => { review.terms.push({ text: v, category: inferCategory(v) }); review.never = review.never.filter(x => x !== v); });
}
function wordAt(e: MouseEvent) {
  const doc = document as any;
  const range = doc.caretPositionFromPoint ? null : doc.caretRangeFromPoint?.(e.clientX, e.clientY);   // WebKit has only the older API
  const pos = doc.caretPositionFromPoint?.(e.clientX, e.clientY) ?? (range && { offsetNode: range.startContainer, offset: range.startOffset });
  const span = pos?.offsetNode?.parentElement; if (!span?.classList.contains('w')) return '';
  const t = vDoc!.md!; let s = +span.dataset.s + pos.offset, en = s;
  while (s > 0 && /[\p{L}\p{N}'’.@_-]/u.test(t[s - 1])) s--;
  while (en < t.length && /[\p{L}\p{N}'’.@_-]/u.test(t[en])) en++;
  while (en > s && /[.'’_-]/.test(t[en - 1])) en--;
  return t.slice(s, en);
}

// ---------- restore: with the originals kept in this browser, or a key file ----------
let rKey: { name: string; vault: Vault } | undefined, rText = '';
async function addKey(f: File, text?: string) {
  try { rKey = { name: f.name, vault: openKey(text ?? await f.text()) }; }
  catch { rKey = undefined; return announce(`${f.name} is not a key file.`); }
  renderRestore(); announce('Key file added.');
}
const restoreVault = () => rKey?.vault ?? kept;
function renderRestore() {
  fill($('#rchips'), rKey ? h('li', { class: 'chip key' },
    icon('key'), h('span', { class: 'nm' }, rKey.name),
    h('span', { class: 'st' }, plural(rKey.vault.entries.size, 'entry', 'entries')),
    h('button', { class: 'x', type: 'button', 'aria-label': 'Remove the key', onclick: () => { rKey = undefined; renderRestore(); } }, icon('x'))) : null);
  const n = kept?.entries.size ?? 0;
  fill($('#rinfo'), rKey ? '' : n ? h('span', {}, `Originals for ${plural(n, 'placeholder')} have been kept in this browser${keptSince ? ` since ${keptDate()}` : ''}. `,
    h('button', { class: 'btn ghost', type: 'button', id: 'forget', onclick: forgetKept }, 'Forget them'))
    : 'Nothing is kept in this browser yet. Pseudonymise first, or add the key file you saved.');
  const can = !!(restoreVault() && ($('#rpaste') as HTMLTextAreaElement).value.trim());
  if (can) $('#rask').textContent = '';
  $('#rgo').classList.toggle('idle', !can);
}
async function restoreFiles(files: Iterable<File>) {
  for (const f of files) {
    const text = await f.text();
    if (f.name.toLowerCase().endsWith(KEY_EXT) || text.includes(`"${KEY_DATA_FORMAT}"`)) await addKey(f, text);
    else { ($('#rpaste') as HTMLTextAreaElement).value = text; renderRestore(); }
  }
}
function doRestore() {
  const v = restoreVault(), answer = ($('#rpaste') as HTMLTextAreaElement).value;
  const ask = !answer.trim() ? 'Paste the AI’s answer first.' : !v ? 'Add the key file you saved first. Nothing is kept in this browser.' : '';
  if (ask) { $('#rask').textContent = ask; announce(ask); if (!answer.trim()) ($('#rpaste') as HTMLElement).focus(); return; }
  const r = restore(answer, v!); rText = r.text;
  const body: Kid[] = []; let at = 0;
  for (const m of r.marks) { body.push(r.text.slice(at, m.start), h('mark', { class: m.kind === 'unknown' ? 'unknown' : '' }, r.text.slice(m.start, m.end))); at = m.end; }
  body.push(r.text.slice(at));
  fill($('#rout'),
    h('h2', { tabindex: -1, id: 'rdone', class: 'title' }, r.restored ? `Restored. ${plural(r.restored, 'placeholder')} put back.` : 'No placeholders were found that can be put back.'),
    r.unknown.length ? h('p', { class: 'lead' }, `Left as they are, because ${rKey ? 'the key file' : 'this browser'} has no original for them: `
      + `${r.unknown.map(t => `[${t}]`).join(', ')}. The AI may have invented these.`) : null,
    r.marks.length ? h('p', { class: 'legend' }, h('mark', {}, 'Put back'), r.unknown.length ? h('span', { class: 'unknown' }, 'No original') : null) : null,
    h('div', { class: 'restored', role: 'region', tabindex: 0, 'aria-label': 'Restored text' }, ...body));
  $('#rcompose').hidden = true; $('#rdone-view').hidden = false; $('#rdone').focus();
}
function offerRestore() {
  const p = $('#offer'); p.hidden = false;
  fill(p, 'This looks like redacted text.', h('button', { class: 'btn', type: 'button', onclick: () => {
    const from = $('#paste') as HTMLTextAreaElement;
    ($('#rpaste') as HTMLTextAreaElement).value = from.value; from.value = '';
    syncPaste(); renderChips(); p.hidden = true; switchTab('restore'); renderRestore();
  } }, 'Restore it instead'), h('button', { class: 'btn ghost', type: 'button', onclick: () => { p.hidden = true; show('working'); progress(); } }, 'Redact it anyway'));
}
function switchTab(id: 'redact' | 'restore') {
  for (const u of document.querySelectorAll<HTMLButtonElement>('.head [role=tab]')) {
    const on = u.getAttribute('aria-controls') === id;
    u.setAttribute('aria-selected', String(on)); u.tabIndex = on ? 0 : -1; $(`#${u.getAttribute('aria-controls')}`).hidden = !on;
  }  if (id === 'restore') renderRestore();   // originals kept during this visit
}

// ---------- wiring ----------
function wire() {
  themeSwitch($('#theme'));
  $('#offline').hidden = location.protocol === 'file:';   // a hosted copy offers itself as a file (a link: no request from code)
  phone.addEventListener('change', renderChips);
  // results nobody has downloaded or copied are lost with the tab: let the browser ask first
  addEventListener('beforeunload', e => { if (view === 'result' && finished().length && !exported) { e.preventDefault(); e.returnValue = ''; } });
  for (const t of document.querySelectorAll<HTMLButtonElement>('.head [role=tab]')) t.addEventListener('click', () => switchTab(t.getAttribute('aria-controls') as 'redact' | 'restore'));
  $('.head [role=tablist]').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('.head [role=tab]')], n = tabs[(tabs.indexOf(document.activeElement as HTMLButtonElement) + 1) % 2];
    n.focus(); n.click();
  });
  $('#doc-tabs').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = $('#doc-tabs').children.length; active = (active + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; renderResult(); ($(`#dt-${active}`) as HTMLElement).focus();
  });
  const setOptions = (open: boolean) => { $('#options').hidden = !open; $('#opts-btn').setAttribute('aria-expanded', String(open)); };
  $('#opts-btn').addEventListener('click', () => { const open = $('#options').hidden; setOptions(open); if (open) ($('#always-in') as HTMLElement).focus(); });
  for (const el of [$('#options'), $('#opts-btn')]) el.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#options').hidden) { e.preventDefault(); setOptions(false); $('#opts-btn').focus(); }
  });
  // input box
  const paste = $('#paste') as HTMLTextAreaElement;
  if (matchMedia('(pointer: coarse)').matches) paste.placeholder = 'Paste text or add files to redact';   // no dragging on touch screens
  paste.addEventListener('input', () => {
    renderChips(); $('#offer').hidden = true;
    clearTimeout(pasteTimer); pasteTimer = setTimeout(syncPaste, 700) as unknown as number;
    if ((paste.value.match(/\[[A-Z_]+_\d+\]/g) || []).length >= 2) offerRestore();
  });
  $('#pick').addEventListener('change', e => { const i = e.target as HTMLInputElement; addFiles([...(i.files || [])]); i.value = ''; });
  $('#rpick').addEventListener('change', e => { const i = e.target as HTMLInputElement; restoreFiles([...(i.files || [])]); i.value = ''; });
  const target = () => $('#restore').hidden ? $('#box') : $('#rbox');
  document.addEventListener('dragover', e => { e.preventDefault(); target().classList.add('over'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) target().classList.remove('over'); });
  document.addEventListener('drop', e => {
    e.preventDefault(); target().classList.remove('over');
    const files = [...(e.dataTransfer?.files || [])]; if (!files.length) return;
    if ($('#restore').hidden) { if (view !== 'compose') show('compose'); addFiles(files); } else restoreFiles(files);
  });
  // modes and extras
  const modes = [...document.querySelectorAll<HTMLButtonElement>('.mode')];
  for (const b of modes) {
    b.addEventListener('click', () => setMode(b.dataset.mode as Mode));
    b.addEventListener('keydown', e => { if (!/^Arrow/.test(e.key)) return; e.preventDefault(); const n = modes[(modes.indexOf(b) + 1) % 2]; n.focus(); setMode(n.dataset.mode as Mode); });
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('.toggle')) b.addEventListener('click', () => setExtra(b.dataset.extra as Extra, b.getAttribute('aria-pressed') !== 'true'));
  renderLists.push(chipInput($('#always'), 'always-in', 'Add a name or term, or paste a list', 'always'), chipInput($('#never'), 'never-in', 'Add a word to keep', 'never'));
  const remember = $('#remember') as HTMLInputElement;
  remember.checked = prefs.remember;
  remember.addEventListener('change', () => {
    prefs.remember = remember.checked; savePrefs();
    announce(remember.checked ? 'Lists will be remembered on this device.' : 'Lists are no longer stored on this device.');
  });
  // go, working, result
  $('#go').addEventListener('click', start);
  $('#work-cancel').addEventListener('click', () => show('compose'));
  $('#dl-all').addEventListener('click', downloadAll);
  $('#copy-all').addEventListener('click', () => { exported = true; copy(finished().map(d => d.result!.text).join('\n\n---\n\n')); });
  $('#review').addEventListener('click', () => { const f = finished()[0]; if (f) openViewer(f, 'review'); });
  $('#edit').addEventListener('click', () => { show('compose'); paste.focus(); });
  $('#again').addEventListener('click', () => {
    docs.forEach(d => d.cancel?.()); docs.length = 0; pasteDoc = undefined; paste.value = '';
    review.terms = []; review.never = []; keySaved = false; active = 0;
    renderChips(); show('compose'); paste.focus(); announce('Cleared. Add the next documents.');
  });
  // viewer
  const body = $('#viewer-body');
  body.addEventListener('click', e => {
    if (vMode !== 'review') return;
    const m = (e.target as HTMLElement).closest('mark'); if (m) return keep(m.dataset.v!);
    if (getSelection()?.toString().trim()) return;
    const w = wordAt(e as MouseEvent); if (w) redactAll(w);
  });
  body.addEventListener('mouseup', () => {
    if (vMode !== 'review') return;
    const s = getSelection()?.toString().trim();
    if (s && s.length <= 120 && !s.includes('\n')) { redactAll(s); getSelection()?.removeAllRanges(); }
  });
  body.addEventListener('keydown', e => {
    const m = (e.target as HTMLElement).closest('mark'); if (!m) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return keep(m.dataset.v!); }
    const marks = [...body.querySelectorAll<HTMLElement>('mark')], i = marks.indexOf(m);
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: marks.length - 1 }[e.key];
    if (to === undefined || !marks[to]) return;
    e.preventDefault(); m.tabIndex = -1; marks[to].tabIndex = 0; marks[to].focus();
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-close]')) b.addEventListener('click', () => (b.closest('dialog') as HTMLDialogElement).close());
  // restore
  $('#rpaste').addEventListener('input', renderRestore);
  $('#rgo').addEventListener('click', doRestore);
  $('#rback').addEventListener('click', () => { $('#rdone-view').hidden = true; $('#rcompose').hidden = false; ($('#rpaste') as HTMLTextAreaElement).focus(); });
  $('#rcopy').addEventListener('click', () => copy(rText));
  $('#rdl').addEventListener('click', () => download('restored.md', rText));
  for (const el of document.querySelectorAll('[data-version]')) el.textContent = boot.version;
  const notice = $('.notices pre'); notice.textContent = notice.textContent!.replace(/^(Copyright )\d{4}/m, `$1${new Date().getFullYear()}`);   // NOTICE's year follows the viewer's clock
  setMode(prefs.mode);
  for (const b of document.querySelectorAll<HTMLButtonElement>('.toggle')) b.setAttribute('aria-pressed', String(prefs.extras.includes(b.dataset.extra as Extra)));
  renderOptsSummary();
}

// ---------- start-up: the interface first, the detector loads in the background ----------
let modelLoaded!: () => void;
const whenModel = new Promise<void>(r => (modelLoaded = r));
wire(); renderChips(); renderEngine(); renderRestore();
loadKept().then(renderRestore);
const whenLex = loadLexicon().then(l => { lex = l; renderLists.forEach(f => f()); renderChips(); recompute(); });
ner.load(f => { modelPct = f; renderEngine(); progress(); }).then(() => { modelState = 'ready'; renderEngine(); modelLoaded(); progress(); })
  .catch(e => { console.error(e); modelState = 'failed'; renderEngine(); modelLoaded(); });
