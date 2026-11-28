// Redact one text file with the full pipeline and print the model spans and the result: node eval/try.ts <file>
import fs from 'node:fs';
import { lexicon } from './lib/data.ts';
import { predictions } from './lib/model.ts';
import { redact } from '../app/src/core/redact.ts';
const text = fs.readFileSync(process.argv[2], 'utf8');
const preds = await predictions([{ id: 'try', text } as any], 'try');
const spans = preds.get('try') || [];
console.log('MODEL:', spans.map(s => `${text.slice(s.start, s.end)}=${s.label}${s.score ? '@' + s.score.toFixed(2) : ''}`).join(' | '));
const r = redact(text, spans, lexicon(), {});
console.log(r.text);
if (process.env.DEBUG) { const { policySpans } = await import('../app/src/core/redact.ts') as any;
  for (const s of policySpans(text, spans, lexicon(), {})) console.log(JSON.stringify(text.slice(s.start, s.end)), s.label, s.source ?? '', s.unsure ? 'unsure' : ''); }
