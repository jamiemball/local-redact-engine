// Builds dist/local-redact-engine.html: one page with every script, WebAssembly file, name list and the model embedded,
// so it opens from disk and never touches the network. Runs the security checks and writes dist/SHA256SUMS.
// Usage: node app/build/build.ts [--update-pins] [--private-check]      MODEL=path/to/model.onnx  REPO_URL=https://github.com/owner/repo
// --private-check also writes dist/private-check.html, for checking your own documents; never published.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import * as esbuild from 'esbuild';
import { checkSources, checkPage, checkPins } from './checks.ts';

const ROOT = path.resolve(import.meta.dirname, '../..'), OUT = path.join(ROOT, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION: string = pkg.version, REPO: string = (process.env.REPO_URL || pkg.config.repo).replace(/\/$/, '');
const AUTHOR: string = pkg.config.author;   // the footer name's link
const MODEL = path.resolve(ROOT, process.env.MODEL || '.cache/models/cbx-68m/model_int8w.onnx');   // eval/model/export-cbx.py
const CHUNK_B64 = 16 * 1024 * 1024;                               // the model in chunks, decoded as they arrive (progress, peak memory)
const nm = (p: string) => path.join(ROOT, 'node_modules', p);
const read = (p: string) => fs.readFileSync(p);
const sha256 = (b: string | Uint8Array, enc: 'hex' | 'base64' = 'hex') => crypto.createHash('sha256').update(b).digest(enc);
if (!process.env.MODEL && !fs.existsSync(MODEL)) {                 // first build: fetch the detector (eval/model/fetch-model.sh)
  (await import('node:child_process')).execFileSync('sh', [path.join(ROOT, 'eval/model/fetch-model.sh')], { stdio: 'inherit' });
}
if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(REPO)) throw new Error(`REPO_URL must be a https://github.com/owner/repo address, got ${REPO}`);

// ---- 1. Vendored inputs, pinned by SHA-256 ----
const vendored: Record<string, string> = {
  'ort-wasm': nm('onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
  'openjpeg': nm('pdfjs-dist/wasm/openjpeg.wasm'),
  'tesseract': nm('tesseract.js/dist/tesseract.min.js'),
  'tess-worker': nm('tesseract.js/dist/worker.min.js'),
  'tess-core': nm('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  'tess-lang': nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  'xlsx': path.join(ROOT, 'vendor/xlsx-0.20.3.tgz'),
  'lexicon': path.join(ROOT, 'shared/names/lexicon.json.gz'),
  'model': MODEL,
};
checkPins(path.join(ROOT, 'app/build/pins.json'), Object.fromEntries(Object.entries(vendored).map(([k, f]) => [k, sha256(read(f))])), process.argv.includes('--update-pins'));
checkSources(path.join(ROOT, 'app/src'));

// ---- 2. Our code, bundled as classic scripts ----
async function bundle(entry: string) {
  const r = await esbuild.build({
    entryPoints: [path.join(ROOT, entry)], bundle: true, format: 'iife', platform: 'browser', minify: true, write: false, legalComments: 'none',
    target: ['chrome111', 'firefox115', 'safari16.4'], logLevel: 'error',
    // import.meta.url becomes a same-origin placeholder (never fetched), so ONNX Runtime uses its built-in loader
    banner: { js: 'var __lreBase=(self.location.origin&&self.location.origin!=="null"?self.location.origin:"lre://offline")+"/lre-offline/";' },
    define: { 'import.meta.url': '__lreBase', 'process.env.NODE_ENV': '"production"' },
  });
  return r.outputFiles[0].text;
}
const PRIVATE_CHECK = process.argv.includes('--private-check');
const [main, parseWorker, nerWorker, check] = await Promise.all(['app/src/ui/main.ts', 'app/src/workers/parse.ts', 'app/src/workers/ner.ts', ...(PRIVATE_CHECK ? ['app/src/ui/check.ts'] : [])].map(bundle));

// ---- 3. Payloads: each is a script that hands its data to __lre (defined by the boot script) ----
const js = (s: string) => JSON.stringify(s).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const raw = (code: string) => code.replace(/<\/(script)/gi, '<\\/$1');
const put = (id: string, value: string) => `__lre.put(${JSON.stringify(id)},${js(value)});`;
const b64 = (f: string) => read(f).toString('base64');
const modelDir = path.dirname(MODEL), mjson = (f: string) => JSON.parse(fs.readFileSync(path.join(modelDir, f), 'utf8'));
const gz = zlib.gzipSync(read(MODEL), { level: 9 }), gzB64 = gz.toString('base64');
const chunks: string[] = []; for (let i = 0; i < gzB64.length; i += CHUNK_B64) chunks.push(gzB64.slice(i, i + CHUNK_B64));
const meta = { tokenizer: mjson('tokenizer.json'), tokenizerConfig: mjson('tokenizer_config.json'), tags: mjson('pii_config.json').tags,
  gzBytes: gz.length, chunkBytes: CHUNK_B64 / 4 * 3, file: path.basename(MODEL) };

const payloads: { name: string; code: string }[] = [
  { name: 'main', code: main },
  { name: 'lexicon', code: put('lexicon', b64(vendored.lexicon)) },
  { name: 'parse-worker', code: put('parse-worker', parseWorker) },
  { name: 'openjpeg', code: put('openjpeg', b64(vendored.openjpeg)) },
  { name: 'ner-worker', code: put('ner-worker', nerWorker) },
  { name: 'ort-wasm', code: put('ort-wasm', b64(vendored['ort-wasm'])) },
  { name: 'tesseract', code: read(vendored.tesseract).toString() + `\n;__lre.put("tesseract","1");` },
  { name: 'tess-worker', code: put('tess-worker', read(vendored['tess-worker']).toString()) },
  { name: 'tess-core', code: put('tess-core', read(vendored['tess-core']).toString()) },
  { name: 'tess-lang', code: put('tess-lang', b64(vendored['tess-lang'])) },
  { name: 'model-meta', code: put('model-meta', JSON.stringify(meta)) },
  ...chunks.map((c, i) => ({ name: `model-${i}`, code: `__lre.chunk(${i},${chunks.length},${js(c)});` })),
];
const BUILD = sha256(payloads.map(p => sha256(p.code)).join('')).slice(0, 12);
const boot = `window.__lre={version:${JSON.stringify(VERSION)},repo:${JSON.stringify(REPO)},build:${JSON.stringify(BUILD)},` +
  `s:{},w:{},chunks:[],put:function(k,v){this.s[k]=v;var f=this.w[k]||[];delete this.w[k];f.forEach(function(g){g(v)})},` +
  `get:function(k){var t=this;return k in t.s?Promise.resolve(t.s[k]):new Promise(function(r){(t.w[k]=t.w[k]||[]).push(r)})},` +
  `chunk:function(i,n,b){this.chunks[i]=b;this.n=n;if(this.onchunk)this.onchunk()}};`;

// ---- 4. The page ----
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fill = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')
  .replace('{{CSS}}', () => fs.readFileSync(path.join(ROOT, 'app/src/ui/style.css'), 'utf8'))
  .replace('{{NOTICE}}', () => esc(fs.readFileSync(path.join(ROOT, 'NOTICE'), 'utf8')))
  .replaceAll('{{REPO}}', REPO).replaceAll('{{AUTHOR}}', AUTHOR);
const template = fill('app/src/ui/page.html');
const hash = (code: string) => `'sha256-${sha256(code, 'base64')}'`;
const COMMON = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; manifest-src 'none'";
// In <head>, before the first paint: a theme chosen on this device (otherwise the CSS follows the system)
const theme = `try{var t=localStorage.getItem('local-redact-engine:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;
function page(tpl = template, list = payloads) {
  const inline = [boot, ...list.map(p => raw(p.code))];
  const csp = `${COMMON}; script-src ${[theme, ...inline].map(hash).join(' ')} 'wasm-unsafe-eval' blob:; worker-src blob:`;
  const out = tpl.replace('{{CSP}}', () => csp).replace('{{THEME}}', `<script>${theme}</script>`)
    .replace('{{SCRIPTS}}', () => inline.map(c => `<script>${c}</script>`).join('\n'));   // functions: code contains $ patterns
  return out.replace('{{SIZE}}', String(Math.round(Buffer.byteLength(out) / 1e6)));   // the download link's size
}

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
const html = page();
checkPage(html, REPO, AUTHOR, payloads.map(p => p.code));
fs.writeFileSync(path.join(OUT, 'local-redact-engine.html'), html);
if (PRIVATE_CHECK) {   // a local tool: not in SHA256SUMS
  const pc = page(fill('app/src/ui/check.html'), [{ name: 'check', code: check }, ...payloads.slice(1)]);
  checkPage(pc, REPO, AUTHOR, [check, ...payloads.slice(1).map(p => p.code)]);
  fs.writeFileSync(path.join(OUT, 'private-check.html'), pc);
}
fs.writeFileSync(path.join(OUT, 'SHA256SUMS'), `# Local Redact Engine ${VERSION}, build ${BUILD}\n${sha256(html)}  local-redact-engine.html\n`);

const mb = (n: number) => (n / 1e6).toFixed(1) + ' MB';
console.log(`Local Redact Engine ${VERSION}, build ${BUILD}, model ${meta.file}, repo ${REPO}`);
console.log(`  dist/local-redact-engine.html  ${mb(Buffer.byteLength(html))}`);
for (const p of payloads.filter(p => !p.name.startsWith('model-'))) console.log(`    ${p.name.padEnd(14)} ${mb(Buffer.byteLength(p.code))}`);
console.log(`    model          ${mb(chunks.reduce((a, c) => a + c.length, 0))} in ${chunks.length} chunks`);
