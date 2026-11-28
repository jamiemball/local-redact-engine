// Build-time security checks. Any failure stops the build.
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED = path.join(import.meta.dirname, 'allowed-urls.json');

/** Our own code may not touch the network or navigate, and may not contain web addresses. */
export function checkSources(dir: string) {
  const bad: string[] = [];
  const RULES: [RegExp, string][] = [
    [/(?<!async )\bfetch\s*\(/, 'fetch()'], [/XMLHttpRequest/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'], [/sendBeacon/, 'sendBeacon'],
    [/\bEventSource\b/, 'EventSource'], [/window\.open\s*\(/, 'window.open'], [/\blocation\s*\.\s*(?:href|assign|replace)\b|\blocation\s*=/, 'navigation'],
    [/document\.cookie/, 'cookies'], [/\bimport\s*\(\s*[^'"\s]/, 'dynamic import of a computed path'], [/https?:\/\//, 'web address'],
  ];
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(dir).filter(f => /\.(ts|html|css)$/.test(f))) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const [re, what] of RULES) if (re.test(line) && !(what === 'web address' && /\{\{(REPO|AUTHOR)\}\}/.test(line))) bad.push(`${path.relative(dir, f)}:${i + 1}: ${what}`);
    });
  }
  if (bad.length) throw new Error('Network or navigation code in app/src:\n  ' + bad.join('\n  '));
}

/** CSP first in <head>; the only links out are the GitHub links and the author's page; every address inside scripts is a reviewed one. */
export function checkPage(html: string, repo: string, author: string, scripts: string[]) {
  if (!/^<!doctype html>\s*<html[^>]*>\s*<head>\s*<meta http-equiv="Content-Security-Policy" content="[^"]*connect-src 'none'/i.test(html))
    throw new Error('The CSP <meta> (with connect-src \'none\') must be the first element in <head>.');
  const outside = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  for (const m of outside.matchAll(/https?:\/\/[^\s"'<>)]+/g)) if (!(m[0] === repo || m[0].startsWith(repo + '/') || m[0] === author)) throw new Error(`Web address outside the allowed links: ${m[0]}`);
  for (const m of outside.matchAll(/<a\b[^>]*>/g)) if (/href="https?:/.test(m[0]) && !/target="_blank" rel="noopener noreferrer"/.test(m[0])) throw new Error(`External link without target/rel: ${m[0]}`);
  if (/<(?:link|iframe|object|embed|img|base)\b|<form\b(?![^>]*method="dialog")/i.test(outside)) throw new Error('The page may not use link, iframe, object, embed, img or base elements, or forms other than dialog forms.');
  if (/<script\b[^>]*\bsrc=/.test(html)) throw new Error('Scripts must be inline: the page loads nothing.');
  const allowed: { url: string; why: string; exact?: boolean }[] = JSON.parse(fs.readFileSync(ALLOWED, 'utf8'));
  const unknown = new Set<string>();
  for (const s of scripts) for (const m of s.matchAll(/https?:\/\/[^\s"'`)\\<>,;]+/g)) if (!allowed.some(a => a.exact ? m[0] === a.url : m[0].startsWith(a.url))) unknown.add(m[0]);
  if (unknown.size) throw new Error(`Unreviewed web addresses in bundled code (review, then add to app/build/allowed-urls.json with a reason):\n  ${[...unknown].join('\n  ')}`);
}

/** Every vendored file must match its pinned SHA-256 (update deliberately with --update-pins). */
export function checkPins(file: string, actual: Record<string, string>, update: boolean) {
  if (update || !fs.existsSync(file)) { fs.writeFileSync(file, JSON.stringify(actual, null, 1) + '\n'); console.log(`Pinned ${Object.keys(actual).length} vendored files in ${path.basename(file)}.`); return; }
  const pins = JSON.parse(fs.readFileSync(file, 'utf8'));
  const diff = Object.keys(actual).filter(k => pins[k] !== actual[k]);
  if (diff.length) throw new Error(`Vendored files changed since they were pinned: ${diff.join(', ')}. Review the change, then run with --update-pins.`);
}
