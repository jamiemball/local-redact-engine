// Builds prompts/local-redact-engine.md: the skill as one paste-in prompt for AI tools without skill support
// (LM Studio, Ollama, other web chats). Same procedure and references; the optional script steps are marked as such.
// Run: node prompts/build-prompt.ts   (--check fails if the committed prompt is out of date)
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), SKILL = path.join(ROOT, 'skill/local-redact-engine');
const read = (f: string) => fs.readFileSync(path.join(SKILL, f), 'utf8').trim();
const body = read('SKILL.md').replace(/^---\n[\s\S]*?\n---\n/, '').trim();
const version = /version: "([^"]+)"/.exec(read('SKILL.md'))![1];
// One heading level down, outside code fences (examples contain Markdown headings that must stay as they are)
const demote = (md: string) => { let code = false; return md.split('\n').map(l => { if (l.startsWith('```')) code = !code; return !code && /^#/.test(l) ? '#' + l : l; }).join('\n'); };
const refs = ['categories.md', 'tables-and-forms.md', 'restore.md', 'examples.md'].map(f => read(`references/${f}`).replace(/^# /, '## Reference: '));
const out = [
  `<!-- Generated from skill/local-redact-engine by prompts/build-prompt.ts (v${version}). Do not edit. -->`,
  '# Paste this whole prompt into your AI tool, then paste or attach the document.',
  '',
  '> You are following the Local Redact Engine procedure below. Steps that say "if you can run code" are optional:',
  '> skip them if you cannot run Python with the skill\'s scripts, and do those steps by hand. Wherever the text',
  '> points to `references/…`, the reference is included at the end of this prompt.',
  '',
  demote(body).replace(/^## Local Redact Engine/m, '# Local Redact Engine'),
  '',
  '---',
  '',
  ...refs.map(r => demote(r).replace(/^### Reference/m, '## Reference') + '\n'),
].join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
const file = path.join(ROOT, 'prompts/local-redact-engine.md');
const tokens = Math.round(out.length / 4);   // shortcut: chars/4 estimate, no tokenizer offline; upgrade if a tool's limit is close
if (process.argv.includes('--check')) {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== out) { console.error('prompts/local-redact-engine.md is out of date: run node prompts/build-prompt.ts'); process.exit(1); }
  console.log(`prompt up to date (about ${tokens.toLocaleString('en-GB')} tokens)`);
} else { fs.writeFileSync(file, out); console.log(`wrote prompts/local-redact-engine.md: ${out.length.toLocaleString('en-GB')} characters, about ${tokens.toLocaleString('en-GB')} tokens`); }
