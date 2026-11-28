// DOM helpers for the page: build elements, icons from the inline sprite, announcements, download and copy.
export const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
export type Kid = Node | string | null | undefined | false;
export function h(tag: string, attrs: Record<string, any> = {}, ...kids: Kid[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el && k !== 'list' && (typeof v !== 'string' || k === 'value')) (el as any)[k] = v; else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(c);
  return el;
}
export const fill = (el: HTMLElement, ...kids: Kid[]) => el.replaceChildren(...kids.filter((k): k is Node | string => k != null && k !== false));
export const announce = (msg: string) => { const a = $('#announce'); a.textContent = ''; setTimeout(() => (a.textContent = msg), 30); };
export const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export const size = (n: number) => n < 1e3 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(1)} MB`;
export function download(name: string, data: BlobPart, type = 'text/markdown') {
  const a = h('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }) as HTMLAnchorElement;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = h('textarea', { value: text }) as HTMLTextAreaElement; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
  announce('Copied.');
}
// The namespace is read from the page's sprite: the build forbids web addresses in our code
const SVG_NS = document.querySelector('svg')!.namespaceURI!;
export const icon = (id: string, cls = 'i') => { const svg = document.createElementNS(SVG_NS, 'svg'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true'); const u = document.createElementNS(SVG_NS, 'use'); u.setAttribute('href', `#i-${id}`); svg.append(u); return svg; };

/** The footer's theme switch. The CSS follows the system; a choice that differs from it is stored (and applied in <head>
 *  before the first paint), and switching back to the system's own theme forgets it. */
export function themeSwitch(btn: HTMLElement) {
  const KEY = 'local-redact-engine:theme', media = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const system = () => media.matches ? 'dark' : 'light', now = () => root.dataset.theme || system();
  const label = () => btn.setAttribute('aria-label', `Switch to ${now() === 'dark' ? 'light' : 'dark'} theme`);
  btn.addEventListener('click', () => {
    const t = now() === 'dark' ? 'light' : 'dark';
    if (t === system()) delete root.dataset.theme; else root.dataset.theme = t;
    try { if (root.dataset.theme) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* this visit only */ }
    label();
  });
  media.addEventListener('change', label);
  label();
}
